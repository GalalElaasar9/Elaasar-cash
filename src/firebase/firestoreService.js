import { db } from './config';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch
} from 'firebase/firestore';
import {
  sanitizeForFirestore,
  stableCanonicalStringify,
  buildStoreWritePlan,
  reassembleStoreDocs,
  isShardStoreDocId,
  buildSyncBatchChunks,
  isBackupPartDocId,
  prepareBackupSnapshotPlan,
  reassembleBackupSnapshotAsync,
  computeBackupRetentionDeletes
} from '../utils/firestoreSanitizer';

// Per-user runtime caches so incremental updates only write modified shards
const knownShardsByUserSlice = new Map(); // `${uid}:${docId}` -> Set<string>
const lastDocPayloadByUserDoc = new Map(); // `${uid}:${docId}` -> string
const existingDocMetaByUserDoc = new Map(); // `${uid}:${docId}` -> { hasUid, createdAt, ownerId, userId }
const writeQueueByUser = new Map(); // uid -> Promise<void>

/**
 * Serializes store writes per user so overlapping edits never race on shard pointers or manifests.
 */
function enqueueUserStoreWrite(uid, taskFn) {
  const key = String(uid || '__anon__');
  const prev = writeQueueByUser.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(taskFn);
  const cleanup = next.then(
    () => {
      if (writeQueueByUser.get(key) === cleanup) writeQueueByUser.delete(key);
    },
    () => {
      if (writeQueueByUser.get(key) === cleanup) writeQueueByUser.delete(key);
    }
  );
  writeQueueByUser.set(key, cleanup);
  return next;
}

function makeBodyFromWriteItem(uid, writeItem, nowIso) {
  const meta = existingDocMetaByUserDoc.get(`${uid}:${writeItem.docId}`);
  const body = writeItem.kind === 'items'
    ? { items: writeItem.value, updatedAt: nowIso }
    : { data: writeItem.value, updatedAt: nowIso };

  if (!meta) {
    body.uid = uid;
  } else {
    if (meta.hasUid) body.uid = uid;
    if (meta.ownerId !== undefined) body.ownerId = meta.ownerId;
    if (meta.userId !== undefined) body.userId = meta.userId;
    if (meta.createdAt !== undefined) body.createdAt = meta.createdAt;
  }
  return body;
}

function stableWriteSignature(writeItem) {
  return stableCanonicalStringify({ kind: writeItem.kind, value: writeItem.value });
}

async function commitStoreOperations(dbInstance, uid, setOps, deleteIds) {
  const nowIso = new Date().toISOString();

  // Separate child shards from manifests so shards always land before manifest pointers
  const childWrites = setOps.filter(op => isShardStoreDocId(op.docId));
  const manifestWrites = setOps.filter(op => !isShardStoreDocId(op.docId));
  const orderedOps = [
    ...childWrites.map(op => ({ type: 'set', op })),
    ...manifestWrites.map(op => ({ type: 'set', op })),
    ...deleteIds.map(id => ({ type: 'delete', docId: id }))
  ];

  const batches = buildSyncBatchChunks(orderedOps);
  for (const slice of batches) {
    const batch = writeBatch(dbInstance);
    for (const item of slice) {
      if (item.type === 'set') {
        const ref = doc(dbInstance, 'users', uid, 'store', String(item.op.docId));
        batch.set(ref, makeBodyFromWriteItem(uid, item.op, nowIso));
      } else {
        const ref = doc(dbInstance, 'users', uid, 'store', String(item.docId));
        batch.delete(ref);
      }
    }
    await batch.commit();
  }
}

/**
 * Sync User Profile Metadata under users/{uid}
 */
export async function syncUserProfile(user) {
  if (!db || !user?.uid) return;
  try {
    const nowIso = new Date().toISOString();
    const providerId = user.providerData?.[0]?.providerId || 'password';
    const docRef = doc(db, 'users', user.uid);
    const payload = {
      uid: user.uid,
      displayName: (user.displayName || '').slice(0, 120),
      photoURL: user.photoURL || '',
      provider: providerId,
      updatedAt: nowIso,
      lastLoginAt: nowIso
    };
    if (user.email && user.email.includes('@')) {
      payload.email = user.email;
    }
    await setDoc(docRef, sanitizeForFirestore(payload), { merge: true });
  } catch (err) {
    // Non-fatal if Firestore API is still being enabled by project owner
    console.warn('User profile sync skipped:', err?.code || err?.message);
  }
}

function parseSnapshotStoreDocs(uid, snapshot) {
  const rawDocMap = {};
  const observedShards = new Map();
  const sliceUpdatedAtByKey = {};

  for (const k of Array.from(existingDocMetaByUserDoc.keys())) {
    if (k.startsWith(`${uid}:`)) existingDocMetaByUserDoc.delete(k);
  }

  snapshot.docs.forEach((docSnap) => {
    const d = docSnap.data();
    if (!d) return;
    rawDocMap[docSnap.id] = d;
    existingDocMetaByUserDoc.set(`${uid}:${docSnap.id}`, {
      hasUid: 'uid' in d,
      ownerId: d.ownerId,
      userId: d.userId,
      createdAt: d.createdAt
    });

    if (Array.isArray(d.items)) {
      lastDocPayloadByUserDoc.set(`${uid}:${docSnap.id}`, stableWriteSignature({ kind: 'items', value: d.items }));
    } else if (d.data !== undefined) {
      lastDocPayloadByUserDoc.set(`${uid}:${docSnap.id}`, stableWriteSignature({ kind: 'data', value: d.data }));
    }

    const parsedMs = d.updatedAt
      ? (typeof d.updatedAt === 'string'
          ? Date.parse(d.updatedAt)
          : typeof d.updatedAt?.toMillis === 'function'
          ? d.updatedAt.toMillis()
          : Number(d.updatedAt) || 0)
      : 0;

    const shardMatch = docSnap.id.match(/^(.+?)__(?:s|h)\d+$/);
    if (shardMatch) {
      const sliceKey = shardMatch[1];
      if (!observedShards.has(sliceKey)) observedShards.set(sliceKey, new Set());
      observedShards.get(sliceKey).add(docSnap.id);
      if (Number.isFinite(parsedMs) && parsedMs > 0) {
        sliceUpdatedAtByKey[sliceKey] = Math.max(sliceUpdatedAtByKey[sliceKey] || 0, parsedMs);
      }
    } else if (Number.isFinite(parsedMs) && parsedMs > 0) {
      sliceUpdatedAtByKey[docSnap.id] = Math.max(sliceUpdatedAtByKey[docSnap.id] || 0, parsedMs);
    }
  });

  for (const cacheKey of Array.from(knownShardsByUserSlice.keys())) {
    if (cacheKey.startsWith(`${uid}:`)) {
      knownShardsByUserSlice.delete(cacheKey);
    }
  }
  observedShards.forEach((shardSet, sliceKey) => {
    knownShardsByUserSlice.set(`${uid}:${sliceKey}`, shardSet);
  });

  return {
    storeMap: reassembleStoreDocs(rawDocMap),
    sliceUpdatedAtByKey
  };
}

/**
 * Subscribe to ALL account-private data documents under users/{uid}/store.
 * Transparently reassembles both legacy single-doc slices and sharded multi-doc slices.
 */
export function subscribeToUserStore(uid, onUpdate, onError) {
  if (!db || !uid) return () => {};
  const colRef = collection(db, 'users', uid, 'store');
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (snapshot) => {
      const { storeMap, sliceUpdatedAtByKey } = parseSnapshotStoreDocs(uid, snapshot);
      onUpdate(storeMap, {
        hasPendingWrites: Boolean(snapshot.metadata?.hasPendingWrites),
        fromCache: Boolean(snapshot.metadata?.fromCache),
        sliceUpdatedAtByKey
      });
    },
    (err) => {
      console.warn('Firestore user store listener error:', err?.code || err?.message);
      if (onError) onError(err);
    }
  );
}

/**
 * Forces a fresh read directly from the Cloud Firestore server (bypassing stalled
 * mobile background WebChannel listeners or stale local cache).
 */
export async function fetchUserStoreFromServer(uid) {
  if (!db || !uid) return null;
  const colRef = collection(db, 'users', uid, 'store');
  const snap = await getDocsFromServer(colRef);
  return parseSnapshotStoreDocs(uid, snap);
}

/**
 * Writes multiple changed slices under users/{uid}/store atomically together
 * (in a single WriteBatch whenever within Firestore batch bounds), preventing partial
 * cross-slice desync such as `treasury` saving without paired `transactions`.
 */
export async function saveUserStoreSlices(uid, sliceEntries = []) {
  if (!db || !uid || !Array.isArray(sliceEntries) || sliceEntries.length === 0) return;

  return enqueueUserStoreWrite(uid, async () => {
    const allDirtyWrites = [];
    const allStaleIds = [];
    const nextShardMap = new Map();

    for (const entry of sliceEntries) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const [docId, payload] = entry;
      if (!docId || payload === undefined) continue;

      const sliceKey = String(docId);
      const cacheKey = `${uid}:${sliceKey}`;
      const prevShards = knownShardsByUserSlice.get(cacheKey) || new Set();

      const plan = buildStoreWritePlan(sliceKey, payload, {
        keepSharded: prevShards.size > 0
      });

      const dirtyWrites = plan.writes.filter((w) => {
        const sig = stableWriteSignature(w);
        return lastDocPayloadByUserDoc.get(`${uid}:${w.docId}`) !== sig;
      });
      const activeSet = new Set(plan.activeShardIds);
      const staleShardIds = Array.from(prevShards).filter(id => !activeSet.has(id));

      nextShardMap.set(cacheKey, activeSet);
      allDirtyWrites.push(...dirtyWrites);
      allStaleIds.push(...staleShardIds);
    }

    if (allDirtyWrites.length === 0 && allStaleIds.length === 0) return;

    // Snapshot previous state so we can rollback cache pointers on rejection without blocking offline queues
    const prevShardsBackup = new Map();
    const dispatchedSigByDoc = new Map();
    const prevDocSigBackup = new Map();

    nextShardMap.forEach((activeSet, cacheKey) => {
      prevShardsBackup.set(cacheKey, knownShardsByUserSlice.get(cacheKey));
      knownShardsByUserSlice.set(cacheKey, activeSet);
    });
    for (const w of allDirtyWrites) {
      const docKey = `${uid}:${w.docId}`;
      const sig = stableWriteSignature(w);
      prevDocSigBackup.set(docKey, lastDocPayloadByUserDoc.get(docKey));
      dispatchedSigByDoc.set(docKey, sig);
      lastDocPayloadByUserDoc.set(docKey, sig);
    }
    for (const oldId of allStaleIds) {
      const docKey = `${uid}:${oldId}`;
      prevDocSigBackup.set(docKey, lastDocPayloadByUserDoc.get(docKey));
      dispatchedSigByDoc.set(docKey, '__DELETED__');
      lastDocPayloadByUserDoc.delete(docKey);
    }

    try {
      await commitStoreOperations(db, uid, allDirtyWrites, allStaleIds);
    } catch (err) {
      dispatchedSigByDoc.forEach((sig, docKey) => {
        const cur = lastDocPayloadByUserDoc.get(docKey);
        const isSameDispatch = sig === '__DELETED__' ? cur === undefined : cur === sig;
        if (isSameDispatch) {
          const prev = prevDocSigBackup.get(docKey);
          if (prev === undefined) {
            lastDocPayloadByUserDoc.delete(docKey);
          } else {
            lastDocPayloadByUserDoc.set(docKey, prev);
          }
        }
      });
      prevShardsBackup.forEach((prevSet, cacheKey) => {
        if (knownShardsByUserSlice.get(cacheKey) === nextShardMap.get(cacheKey)) {
          if (prevSet === undefined) {
            knownShardsByUserSlice.delete(cacheKey);
          } else {
            knownShardsByUserSlice.set(cacheKey, prevSet);
          }
        }
      });
      throw err;
    }
  });
}

/**
 * Writes a store slice under users/{uid}/store/{docId}, automatically sharding
 * large arrays or nested histories across multiple bounded docs and skipping unchanged shards.
 */
export async function saveUserStoreDoc(uid, docId, payload) {
  if (!db || !uid || !docId) return;
  return saveUserStoreSlices(uid, [[docId, payload]]);
}

/**
 * Atomically pushes all store slices for a user account to Cloud Firestore,
 * using the same size-safe sharding plan so full manual uploads never exceed 1 MB per doc.
 */
export async function uploadAllUserStoreData(uid, storeBundle) {
  if (!db || !uid) return;
  return enqueueUserStoreWrite(uid, async () => {
    const allWrites = [];
    const allStaleIds = [];
    const nextShardMap = new Map();

    for (const [docId, payload] of Object.entries(storeBundle || {})) {
      if (payload === undefined) continue;
      const sliceKey = String(docId);
      const cacheKey = `${uid}:${sliceKey}`;
      const prevShards = knownShardsByUserSlice.get(cacheKey) || new Set();
      const plan = buildStoreWritePlan(sliceKey, payload, {
        keepSharded: prevShards.size > 0
      });
      const activeSet = new Set(plan.activeShardIds);
      nextShardMap.set(cacheKey, activeSet);

      allWrites.push(...plan.writes);
      for (const oldId of prevShards) {
        if (!activeSet.has(oldId)) allStaleIds.push(oldId);
      }
    }

    if (allWrites.length === 0 && allStaleIds.length === 0) return;

    await commitStoreOperations(db, uid, allWrites, allStaleIds);

    nextShardMap.forEach((activeSet, cacheKey) => {
      knownShardsByUserSlice.set(cacheKey, activeSet);
    });
    for (const w of allWrites) {
      lastDocPayloadByUserDoc.set(`${uid}:${w.docId}`, stableWriteSignature(w));
    }
    for (const oldId of allStaleIds) {
      lastDocPayloadByUserDoc.delete(`${uid}:${oldId}`);
    }
  });
}

// =========================================================================
// Legacy / Shop-scoped helpers preserved for backward compatibility
// =========================================================================

export function subscribeToClients(shopId, onUpdate, onError) {
  if (!db || !shopId) return () => {};
  const colRef = collection(db, 'shops', shopId, 'clients');
  return onSnapshot(colRef, (snapshot) => {
    const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    onUpdate(list);
  }, (err) => {
    if (onError) onError(err);
  });
}

export function subscribeToTransactions(shopId, onUpdate, onError) {
  if (!db || !shopId) return () => {};
  const colRef = collection(db, 'shops', shopId, 'transactions');
  return onSnapshot(colRef, (snapshot) => {
    const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    list.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
    onUpdate(list);
  }, (err) => {
    if (onError) onError(err);
  });
}

export function subscribeToInventory(shopId, onUpdate, onError) {
  if (!db || !shopId) return () => {};
  const colRef = collection(db, 'shops', shopId, 'inventory');
  return onSnapshot(colRef, (snapshot) => {
    const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    onUpdate(list);
  }, (err) => {
    if (onError) onError(err);
  });
}

export async function syncClientToCloud(shopId, client) {
  if (!db || !shopId || !client?.id) return;
  const docRef = doc(db, 'shops', shopId, 'clients', String(client.id));
  await setDoc(docRef, sanitizeForFirestore({ ...client, updatedAt: new Date().toISOString() }), { merge: true });
}

export async function deleteClientFromCloud(shopId, clientId) {
  if (!db || !shopId || !clientId) return;
  const docRef = doc(db, 'shops', shopId, 'clients', String(clientId));
  await deleteDoc(docRef);
}

export async function syncTransactionToCloud(shopId, tx) {
  if (!db || !shopId || !tx?.id) return;
  const docRef = doc(db, 'shops', shopId, 'transactions', String(tx.id));
  await setDoc(docRef, sanitizeForFirestore({ ...tx, updatedAt: new Date().toISOString() }), { merge: true });
}

export async function deleteTransactionFromCloud(shopId, txId) {
  if (!db || !shopId || !txId) return;
  const docRef = doc(db, 'shops', shopId, 'transactions', String(txId));
  await deleteDoc(docRef);
}

export async function syncProductToCloud(shopId, product) {
  if (!db || !shopId || !product?.id) return;
  const docRef = doc(db, 'shops', shopId, 'inventory', String(product.id));
  await setDoc(docRef, sanitizeForFirestore({ ...product, updatedAt: new Date().toISOString() }), { merge: true });
}

export async function deleteProductFromCloud(shopId, productId) {
  if (!db || !shopId || !productId) return;
  const docRef = doc(db, 'shops', shopId, 'inventory', String(productId));
  await deleteDoc(docRef);
}

export async function uploadAllLocalDataToCloud(uidOrShopId, dataBundle) {
  return uploadAllUserStoreData(uidOrShopId, dataBundle);
}

/**
 * Saves an automatic (or manual) daily rolling backup snapshot under `users/{uid}/backups`
 * in chunked size-safe documents (<= 160 KB per doc), retaining only the newest `keepDays` days.
 */
export async function saveDailyCloudBackup(uid, dateKey, backupPayload, summary = {}, keepDays = 5) {
  if (!db || !uid || !dateKey || !backupPayload) return null;

  const colRef = collection(db, 'users', uid, 'backups');
  const existingSnap = await getDocs(colRef);
  const existingMap = {};
  existingSnap.docs.forEach((d) => {
    existingMap[d.id] = d.data();
  });

  const nowIso = new Date().toISOString();
  const plan = await prepareBackupSnapshotPlan(dateKey, backupPayload, summary);

  // Clean up any leftover excess part docs for this dateKey if snapshot shrunk
  const activePartSet = new Set(plan.partIds);
  const staleSameDayParts = Object.keys(existingMap).filter(
    (docId) => docId.startsWith(`${dateKey}__p`) && !activePartSet.has(docId)
  );

  // Order parts before manifest pointer, then compute retention cleanup across all backup docs
  const orderedOps = [
    ...plan.parts.map((part) => ({
      type: 'set',
      op: {
        docId: part.docId,
        kind: 'data',
        value: {
          dateKey: part.dateKey,
          partIndex: part.partIndex,
          chunk: part.chunk
        }
      }
    })),
    {
      type: 'set',
      op: {
        docId: dateKey,
        kind: 'data',
        value: plan.manifest,
        timestamp: nowIso
      }
    },
    ...staleSameDayParts.map((docId) => ({ type: 'delete', docId }))
  ];

  // Add today's manifest into map for retention calculation so we keep newest `keepDays`
  const simulatedMap = {
    ...existingMap,
    [dateKey]: { uid, id: dateKey, data: plan.manifest }
  };
  const { deleteDocIds } = computeBackupRetentionDeletes(simulatedMap, keepDays);
  for (const oldId of deleteDocIds) {
    if (!staleSameDayParts.includes(oldId)) {
      orderedOps.push({ type: 'delete', docId: oldId });
    }
  }

  const batches = buildSyncBatchChunks(orderedOps);
  for (const slice of batches) {
    const batch = writeBatch(db);
    for (const item of slice) {
      if (item.type === 'set') {
        const docIdStr = String(item.op.docId);
        const existingDoc = existingMap[docIdStr];
        const ref = doc(db, 'users', uid, 'backups', docIdStr);
        const body = {
          id: docIdStr,
          updatedAt: nowIso,
          data: item.op.value
        };
        if (!existingDoc || 'uid' in existingDoc) {
          body.uid = uid;
        }
        if (existingDoc?.createdAt !== undefined) {
          body.createdAt = existingDoc.createdAt;
        }
        if (item.op.timestamp) {
          body.timestamp = item.op.timestamp;
        }
        batch.set(ref, body);
      } else {
        const ref = doc(db, 'users', uid, 'backups', String(item.docId));
        batch.delete(ref);
      }
    }
    await batch.commit();
  }

  return {
    dateKey,
    updatedAt: nowIso,
    timestamp: nowIso,
    totalBytes: plan.totalBytes,
    partCount: plan.parts.length,
    summary: plan.manifest.summary
  };
}

/**
 * Lists metadata of available daily cloud backups under `users/{uid}/backups`, newest first.
 */
export async function listDailyCloudBackups(uid) {
  if (!db || !uid) return [];
  const colRef = collection(db, 'users', uid, 'backups');
  const snap = await getDocs(colRef);
  const items = [];
  snap.docs.forEach((docSnap) => {
    if (isBackupPartDocId(docSnap.id)) return;
    const d = docSnap.data();
    const manifest = d?.data;
    if (!manifest || manifest.__backupManifest !== true) return;
    items.push({
      dateKey: manifest.dateKey || docSnap.id,
      updatedAt: d.updatedAt || d.timestamp || null,
      timestamp: d.timestamp || d.updatedAt || null,
      totalBytes: manifest.totalBytes || 0,
      partCount: manifest.partCount || (manifest.partIds?.length || 0),
      summary: manifest.summary || {}
    });
  });
  items.sort((a, b) => String(b.dateKey).localeCompare(String(a.dateKey)));
  return items;
}

/**
 * Loads and reassembles a full daily cloud backup snapshot for `dateKey`.
 */
export async function loadDailyCloudBackup(uid, dateKey) {
  if (!db || !uid || !dateKey) return null;
  const manifestRef = doc(db, 'users', uid, 'backups', String(dateKey));
  const manifestSnap = await getDoc(manifestRef);
  if (!manifestSnap.exists()) return null;

  const manifestData = manifestSnap.data();
  const partIds = manifestData?.data?.partIds;
  if (!Array.isArray(partIds) || partIds.length === 0) return null;

  const rawDocMap = { [dateKey]: manifestData };
  const partSnaps = await Promise.all(
    partIds.map((pid) => getDoc(doc(db, 'users', uid, 'backups', String(pid))))
  );
  partSnaps.forEach((ps, idx) => {
    if (ps.exists()) {
      rawDocMap[partIds[idx]] = ps.data();
    }
  });

  return await reassembleBackupSnapshotAsync(dateKey, rawDocMap);
}
