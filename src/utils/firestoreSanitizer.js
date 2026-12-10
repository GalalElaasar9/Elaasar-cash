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
