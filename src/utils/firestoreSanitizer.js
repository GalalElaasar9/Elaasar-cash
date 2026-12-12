/**
 * Recursively strips `undefined` properties (and non-finite numbers) before
 * writing payloads to Cloud Firestore so `setDoc` / `writeBatch` never fails
 * with `Unsupported field value: undefined`.
 */
export function sanitizeForFirestore(value) {
  if (value === undefined) return undefined;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      const cleaned = sanitizeForFirestore(item);
      return cleaned === undefined ? null : cleaned;
    });
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      const cleaned = sanitizeForFirestore(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return value;
}

/**
 * Deterministic key-sorted JSON serializer matching `sanitizeForFirestore` semantics
 * (`undefined` object keys omitted, non-finite numbers -> `null`, `Date` -> ISO string,
 * object keys sorted alphabetically) so Firestore's lexicographical map key ordering never
 * triggers false diffs or prevents pending-sync cleanup.
 */
export function stableCanonicalStringify(value) {
  if (value === undefined || value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value ?? null);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'null' : JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    const parts = [];
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      parts.push(item === undefined ? 'null' : stableCanonicalStringify(item));
    }
    return `[${parts.join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = value[k];
      if (v === undefined) continue;
      parts.push(`${JSON.stringify(k)}:${stableCanonicalStringify(v)}`);
    }
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * Decides whether a Firestore collection-snapshot slice should overwrite the
 * current React state. If this client still has pending unsynced local changes
 * for this slice (`hasPendingLocalSync`), never overwrite them with older server data
 * (even during initial hydration after a refresh or interrupted save).
 */
export function shouldApplyRemoteSlice({
  isHydrated,
  cloudSerialized,
  lastSyncedSerialized,
  hasPendingLocalSync = false
}) {
  if (hasPendingLocalSync) return false;
  if (!isHydrated) return true;
  if (!cloudSerialized) return false;
  return cloudSerialized !== lastSyncedSerialized;
}

export const DEFAULT_SHARD_TRIGGER_BYTES = 150 * 1024;
export const DEFAULT_SHARD_MAX_BYTES = 200 * 1024;
export const DEFAULT_SHARD_HYSTERESIS_BYTES = 100 * 1024;
export const DEFAULT_MAX_BATCH_OPS = 400;
export const DEFAULT_MAX_BATCH_BYTES = 4 * 1024 * 1024; // Keep well below Firestore's 10 MiB WriteBatch limit
const MAX_ITEMS_PER_SHARD = 15000;

/**
 * Splits ordered Firestore batch operations (`{ type: 'set', op } | { type: 'delete', docId }`)
 * into chunks bounded by both operation count and total UTF-8 payload bytes.
 */
export function buildSyncBatchChunks(orderedOps = [], options = {}) {
  const {
    maxBatchOps = DEFAULT_MAX_BATCH_OPS,
    maxBatchBytes = DEFAULT_MAX_BATCH_BYTES
  } = options;

  if (!Array.isArray(orderedOps) || orderedOps.length === 0) return [];

  const chunks = [];
  let currentChunk = [];
  let currentBytes = 0;

  for (const item of orderedOps) {
    let opBytes = 256; // metadata overhead (uid, updatedAt, doc path)
    if (item?.type === 'set' && item.op) {
      try {
        opBytes += getUtf8ByteLength(JSON.stringify(item.op.value));
      } catch {
        opBytes += 1024;
      }
    }

    const hitsOpsLimit = currentChunk.length >= maxBatchOps;
    const hitsBytesLimit = currentChunk.length > 0 && currentBytes + opBytes > maxBatchBytes;

    if (hitsOpsLimit || hitsBytesLimit) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentBytes = 0;
    }

    currentChunk.push(item);
    currentBytes += opBytes;
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

/**
 * Computes UTF-8 byte size of a string without requiring Node-only Buffer.
 */
export function getUtf8ByteLength(str) {
  if (!str) return 0;
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return unescape(encodeURIComponent(str)).length;
}

/**
 * Matches generated child shard document IDs like `transactions__s0` or `treasury__h1`.
 */
export function isShardStoreDocId(docId) {
  return typeof docId === 'string' && /__(?:s|h)\d+$/.test(docId);
}

/**
 * Splits a sanitized array from tail (oldest) to head (newest) so each shard stays
 * within byte & item caps while keeping exact [0..N-1] array ordering intact.
 * Tail shards remain stable when new entries are prepended at index 0.
 */
function chunkArrayTailAnchored(items, shardPrefix, maxShardBytes) {
  const safeCap = Math.max(256, Number(maxShardBytes) || DEFAULT_SHARD_MAX_BYTES);
  const baseWrapperBytes = 80; // accounts for { uid, items: [...], updatedAt }
  const shardsFromTail = [];
  let currentGroup = [];
  let currentBytes = baseWrapperBytes;

  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    const itemBytes = getUtf8ByteLength(JSON.stringify(item)) + 2;
    const wouldExceedBytes = currentGroup.length > 0 && (currentBytes + itemBytes > safeCap);
    const wouldExceedCount = currentGroup.length >= MAX_ITEMS_PER_SHARD;

    if (wouldExceedBytes || wouldExceedCount) {
      shardsFromTail.push(currentGroup.reverse());
      currentGroup = [];
      currentBytes = baseWrapperBytes;
    }

    currentGroup.push(item);
    currentBytes += itemBytes;
  }

  if (currentGroup.length > 0) {
    shardsFromTail.push(currentGroup.reverse());
  }

  // Assign stable IDs from oldest (`s0`) to newest (`s{k}`), then list head-to-tail in manifest
  const tagged = shardsFromTail.map((chunkItems, tailIdx) => ({
    docId: `${shardPrefix}${tailIdx}`,
    items: chunkItems
  }));
  return tagged.reverse();
}

/**
 * Builds an atomic Firestore write plan for a store slice (`transactions`, `clients`, `treasury`, etc.).
 * Leaves small slices as single legacy docs and automatically shards slices approaching
 * Firestore's 1 MB document limit without losing order or altering client state.
 */
export function buildStoreWritePlan(docId, payload, options = {}) {
  const {
    triggerBytes = DEFAULT_SHARD_TRIGGER_BYTES,
    maxShardBytes = DEFAULT_SHARD_MAX_BYTES,
    hysteresisBytes = DEFAULT_SHARD_HYSTERESIS_BYTES,
    keepSharded = false
  } = options;

  const sanitized = sanitizeForFirestore(payload);
  const activeLimit = keepSharded ? Math.min(triggerBytes, hysteresisBytes) : triggerBytes;
  const serializedFull = JSON.stringify(sanitized);
  const fullBytes = getUtf8ByteLength(serializedFull);

  // 1. Array slice -> auto-shard when exceeding size threshold
  if (Array.isArray(sanitized)) {
    if (sanitized.length === 0 || fullBytes < activeLimit) {
      return {
        isSharded: false,
        activeShardIds: [],
        writes: [{ docId, kind: 'items', value: sanitized }]
      };
    }

    const headToTailShards = chunkArrayTailAnchored(sanitized, `${docId}__s`, maxShardBytes);
    const shardIds = headToTailShards.map(s => s.docId);
    const manifest = {
      __sharded: true,
      slice: docId,
      shardCount: shardIds.length,
      shardIds,
      totalItems: sanitized.length
    };

    return {
      isSharded: true,
      activeShardIds: shardIds,
      writes: [
        ...headToTailShards.map(s => ({ docId: s.docId, kind: 'items', value: s.items })),
        { docId, kind: 'data', value: manifest }
      ]
    };
  }

  // 2. Map slice with large nested `history` array (e.g. `treasury`) -> shard `history`
  if (
    sanitized &&
    typeof sanitized === 'object' &&
    Array.isArray(sanitized.history) &&
    sanitized.history.length > 0 &&
    fullBytes >= activeLimit
  ) {
    const { history, ...restProps } = sanitized;
    const headToTailShards = chunkArrayTailAnchored(history, `${docId}__h`, maxShardBytes);
    const historyShardIds = headToTailShards.map(s => s.docId);
    const manifest = {
      ...restProps,
      __shardedHistory: true,
      slice: docId,
      historyShardIds,
      totalHistoryItems: history.length
    };

    return {
      isSharded: true,
      activeShardIds: historyShardIds,
      writes: [
        ...headToTailShards.map(s => ({ docId: s.docId, kind: 'items', value: s.items })),
        { docId, kind: 'data', value: manifest }
      ]
    };
  }

  // 3. Regular small map or primitive payload -> single doc
  return {
    isSharded: false,
    activeShardIds: [],
    writes: [{ docId, kind: 'data', value: sanitized }]
  };
}

/**
 * Reassembles a raw `users/{uid}/store` Firestore doc map (supporting both legacy
 * single-document slices and sharded slices) into plain application slices.
 * Skips emitting any sharded slice whose child shard docs are not all present yet.
 */
export function reassembleStoreDocs(rawDocMap = {}) {
  const storeMap = {};

  for (const [docId, docData] of Object.entries(rawDocMap || {})) {
    if (!docData || isShardStoreDocId(docId)) continue;

    if (docData.data && typeof docData.data === 'object' && docData.data.__sharded === true && Array.isArray(docData.data.shardIds)) {
      const shardIds = docData.data.shardIds;
      const merged = [];
      let allPresent = true;
      for (const sid of shardIds) {
        const shardDoc = rawDocMap[sid];
        if (!shardDoc || !Array.isArray(shardDoc.items)) {
          allPresent = false;
          break;
        }
        merged.push(...shardDoc.items);
      }
      if (allPresent) {
        storeMap[docId] = merged;
      }
      continue;
    }

    if (docData.data && typeof docData.data === 'object' && docData.data.__shardedHistory === true && Array.isArray(docData.data.historyShardIds)) {
      const shardIds = docData.data.historyShardIds;
      const mergedHistory = [];
      let allPresent = true;
      for (const sid of shardIds) {
        const shardDoc = rawDocMap[sid];
        if (!shardDoc || !Array.isArray(shardDoc.items)) {
          allPresent = false;
          break;
        }
        mergedHistory.push(...shardDoc.items);
      }
      if (allPresent) {
        const { __shardedHistory, slice, historyShardIds, totalHistoryItems, ...restProps } = docData.data;
        storeMap[docId] = { ...restProps, history: mergedHistory };
      }
      continue;
    }

    if (Array.isArray(docData.items)) {
      storeMap[docId] = docData.items;
    } else if (docData.data !== undefined) {
      storeMap[docId] = docData.data;
    }
  }

  return storeMap;
}

export function isBackupPartDocId(docId = '') {
  return /__p\d+$/.test(String(docId));
}

/**
 * Splits a UTF-8 JSON string into chunks strictly bounded by `maxChunkBytes`
 * without breaking UTF-16 surrogate pairs.
 */
function splitStringByUtf8Bytes(str, maxChunkBytes = DEFAULT_SHARD_MAX_BYTES) {
  if (!str) return [''];
  const chunks = [];
  let start = 0;
  const totalLen = str.length;

  while (start < totalLen) {
    // Upper bound on JS chars: worst-case 4 bytes per UTF-16 unit, start optimistically at maxChunkBytes
    let end = Math.min(totalLen, start + maxChunkBytes);
    if (end < totalLen) {
      const prevCode = str.charCodeAt(end - 1);
      if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
        end -= 1;
      }
    }

    let slice = str.slice(start, end);
    let byteLen = getUtf8ByteLength(slice);
    while (byteLen > maxChunkBytes && end > start + 1) {
      // Scale step proportionally so Arabic-heavy strings converge in 1-2 iterations
      const ratio = maxChunkBytes / byteLen;
      let nextEnd = start + Math.max(1, Math.floor((end - start) * ratio * 0.95));
      if (nextEnd >= end) nextEnd = end - 1;
      const code = str.charCodeAt(nextEnd - 1);
      if (code >= 0xd800 && code <= 0xdbff && nextEnd > start + 1) {
        nextEnd -= 1;
      }
      end = nextEnd;
      slice = str.slice(start, end);
      byteLen = getUtf8ByteLength(slice);
    }

    chunks.push(slice);
    start = end;
  }

  return chunks;
}

function uint8ArrayToBase64(bytes) {
  if (!bytes || bytes.length === 0) return '';
  let binary = '';
  const step = 16384;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function compressTextGzipBase64(plainText) {
  if (typeof CompressionStream === 'undefined' || typeof Response === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }
  try {
    const stream = new Blob([plainText]).stream().pipeThrough(new CompressionStream('gzip'));
    const ab = await new Response(stream).arrayBuffer();
    return uint8ArrayToBase64(new Uint8Array(ab));
  } catch {
    return null;
  }
}

export async function decompressTextGzipBase64(base64Str) {
  if (typeof DecompressionStream === 'undefined' || typeof Response === 'undefined' || typeof Blob === 'undefined') {
    return null;
  }
  try {
    const bytes = base64ToUint8Array(base64Str);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  } catch {
    return null;
  }
}

/**
 * Builds a size-safe sharded Firestore backup plan under `users/{uid}/backups/{dateKey}`.
 */
export function buildBackupSnapshotPlan(dateKey, backupPayload, summary = {}, options = {}) {
  const {
    maxChunkBytes = 160 * 1024,
    preEncodedPayload = null,
    encoding = 'plain',
    originalBytes = null,
    version = null
  } = options;
  const sanitized = preEncodedPayload === null ? sanitizeForFirestore(backupPayload || {}) : null;
  const payloadStr = preEncodedPayload !== null ? String(preEncodedPayload) : JSON.stringify(sanitized);
  const totalBytes = getUtf8ByteLength(payloadStr);
  const rawChunks = splitStringByUtf8Bytes(payloadStr, maxChunkBytes);

  const parts = rawChunks.map((chunk, idx) => ({
    docId: `${dateKey}__p${idx}`,
    partIndex: idx,
    dateKey,
    chunk
  }));
  const partIds = parts.map(p => p.docId);

  return {
    dateKey,
    totalBytes,
    originalBytes: originalBytes ?? totalBytes,
    encoding,
    partIds,
    manifest: {
      __backupManifest: true,
      dateKey,
      version: version || sanitized?.version || '4.3',
      encoding,
      originalBytes: originalBytes ?? totalBytes,
      partCount: parts.length,
      partIds,
      totalBytes,
      summary: sanitizeForFirestore(summary || {})
    },
    parts
  };
}

/**
 * Compresses backup JSON via gzip when available (typically ~75-85% smaller) before chunking.
 */
export async function prepareBackupSnapshotPlan(dateKey, backupPayload, summary = {}, options = {}) {
  const sanitized = sanitizeForFirestore(backupPayload || {});
  const json = JSON.stringify(sanitized);
  const originalBytes = getUtf8ByteLength(json);
  const gzipped = await compressTextGzipBase64(json);

  if (gzipped && getUtf8ByteLength(gzipped) < originalBytes * 0.92) {
    return buildBackupSnapshotPlan(dateKey, null, summary, {
      ...options,
      preEncodedPayload: gzipped,
      encoding: 'gzip-base64',
      originalBytes,
      version: sanitized?.version || '4.3'
    });
  }

  return buildBackupSnapshotPlan(dateKey, null, summary, {
    ...options,
    preEncodedPayload: json,
    encoding: 'plain',
    originalBytes,
    version: sanitized?.version || '4.3'
  });
}

function extractJoinedBackupPayload(dateKey, rawDocMap = {}) {
  const manifestDoc = rawDocMap?.[dateKey];
  const manifest = manifestDoc?.data;
  if (!manifest || manifest.__backupManifest !== true || !Array.isArray(manifest.partIds)) {
    return null;
  }

  const joinedChunks = [];
  for (const partId of manifest.partIds) {
    const partDoc = rawDocMap[partId];
    const chunk = partDoc?.data?.chunk;
    if (typeof chunk !== 'string') {
      return null;
    }
    joinedChunks.push(chunk);
  }

  return {
    manifest,
    joined: joinedChunks.join('')
  };
}

/**
 * Reassembles a sharded daily cloud backup from raw `users/{uid}/backups` documents (uncompressed).
 * Returns null if any chunk is missing or invalid so partial snapshots are never restored.
 */
export function reassembleBackupSnapshot(dateKey, rawDocMap = {}) {
  const extracted = extractJoinedBackupPayload(dateKey, rawDocMap);
  if (!extracted || extracted.manifest.encoding === 'gzip-base64') return null;

  try {
    return JSON.parse(extracted.joined);
  } catch {
    return null;
  }
}

/**
 * Reassembles both plain and gzip-compressed sharded daily cloud backups.
 */
export async function reassembleBackupSnapshotAsync(dateKey, rawDocMap = {}) {
  const extracted = extractJoinedBackupPayload(dateKey, rawDocMap);
  if (!extracted) return null;

  try {
    const jsonText = extracted.manifest.encoding === 'gzip-base64'
      ? await decompressTextGzipBase64(extracted.joined)
      : extracted.joined;
    if (!jsonText) return null;
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
}

/**
 * Computes which backup manifest and part doc IDs should be deleted to retain only `keepDays` days.
 */
export function computeBackupRetentionDeletes(rawDocMap = {}, keepDays = 5) {
  const entries = Object.entries(rawDocMap || {});
  const manifests = entries
    .filter(([docId, docData]) => !isBackupPartDocId(docId) && docData?.data?.__backupManifest === true)
    .sort((a, b) => b[0].localeCompare(a[0]));

  const keptDateKeys = new Set(manifests.slice(0, Math.max(1, keepDays)).map(([docId]) => docId));
  const deleteDocIds = [];

  for (const [docId, docData] of entries) {
    if (!isBackupPartDocId(docId)) {
      if (!keptDateKeys.has(docId)) {
        deleteDocIds.push(docId);
      }
      continue;
    }

    const parentKey = docData?.data?.dateKey || docId.replace(/__p\d+$/, '');
    if (!keptDateKeys.has(parentKey)) {
      deleteDocIds.push(docId);
    }
  }

  return {
    keptDateKeys: Array.from(keptDateKeys),
    deleteDocIds
  };
}
