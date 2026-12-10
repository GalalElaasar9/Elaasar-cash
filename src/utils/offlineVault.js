/**
 * Encrypted IndexedDB vault for temporarily persisting un-acknowledged local slice
 * mutations until Cloud Firestore confirms receipt. Keeps sensitive financial data
 * completely out of plaintext localStorage without risking loss on tab close or reload.
 */

const VAULT_DB_NAME = 'elaasar_secure_vault_v1';
const VAULT_DB_VERSION = 1;
const KEYS_STORE = 'keys';
const PENDING_STORE = 'pending_slices';

function hasIndexedDbSupport() {
  return typeof indexedDB !== 'undefined';
}

function hasWebCryptoSupport() {
  return typeof crypto !== 'undefined' && Boolean(crypto.subtle);
}

function openVaultDb() {
  if (!hasIndexedDbSupport()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KEYS_STORE)) {
          db.createObjectStore(KEYS_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(PENDING_STORE)) {
          db.createObjectStore(PENDING_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGet(db, storeName, key) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGetAll(db, storeName) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function idbPutAll(db, storeName, records) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const rec of records) {
        store.put(rec);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function idbDeleteKeys(db, storeName, keys) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const k of keys) {
        store.delete(k);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function getOrCreateUserCryptoKey(db, uid) {
  if (!hasWebCryptoSupport() || !db || !uid) return null;
  const keyId = `vault_key_${uid}`;
  try {
    const existing = await idbGet(db, KEYS_STORE, keyId);
    if (existing?.key) return existing.key;
    const generated = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // non-extractable key inside IndexedDB
      ['encrypt', 'decrypt']
    );
    await idbPutAll(db, KEYS_STORE, [{ id: keyId, key: generated, createdAt: Date.now() }]);
    return generated;
  } catch {
    return null;
  }
}

async function encryptPayload(cryptoKey, dataObj) {
  const encoded = new TextEncoder().encode(JSON.stringify(dataObj));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, encoded);
  return {
    encrypted: true,
    iv: Array.from(iv),
    cipher: new Uint8Array(cipherBuffer)
  };
}

async function decryptPayload(cryptoKey, record) {
  if (!record || !record.encrypted || !record.cipher || !record.iv) return null;
  try {
    const iv = new Uint8Array(record.iv);
    const cipherBytes = record.cipher instanceof Uint8Array ? record.cipher : new Uint8Array(record.cipher);
    const plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cryptoKey, cipherBytes);
    const json = new TextDecoder().decode(plainBuffer);
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Persists un-acknowledged slice snapshots in IndexedDB (AES-GCM encrypted when Web Crypto is active).
 */
export async function savePendingSlicesToVault(uid, entries = []) {
  if (!uid || !Array.isArray(entries) || entries.length === 0) return false;
  const db = await openVaultDb();
  if (!db) return false;

  try {
    const cryptoKey = await getOrCreateUserCryptoKey(db, uid);
    if (!cryptoKey) {
      // If Web Crypto is unavailable (e.g. non-HTTPS LAN IP), rely on Firestore persistentLocalCache rather than plaintext storage
      return false;
    }

    const now = Date.now();
    const records = [];
    for (const item of entries) {
      if (!item?.key) continue;
      const sealed = await encryptPayload(cryptoKey, {
        value: item.value,
        allowEmpty: Boolean(item.allowEmpty),
        updatedAt: now
      });
      records.push({
        id: `${uid}:${item.key}`,
        uid,
        sliceKey: item.key,
        updatedAt: now,
        ...sealed
      });
    }

    if (records.length === 0) return true;
    return await idbPutAll(db, PENDING_STORE, records);
  } catch {
    return false;
  } finally {
    try {
      db.close();
    } catch {}
  }
}

/**
 * Loads and decrypts all pending slice snapshots stored for this user.
 */
export async function loadPendingSlicesFromVault(uid) {
  if (!uid) return {};
  const db = await openVaultDb();
  if (!db) return {};

  try {
    const cryptoKey = await getOrCreateUserCryptoKey(db, uid);
    if (!cryptoKey) return {};
    const all = await idbGetAll(db, PENDING_STORE);
    const out = {};
    for (const rec of all) {
      if (!rec || rec.uid !== uid || !rec.sliceKey) continue;
      const decrypted = await decryptPayload(cryptoKey, rec);
      if (decrypted && decrypted.value !== undefined) {
        out[rec.sliceKey] = decrypted;
      }
    }
    return out;
  } catch {
    return {};
  } finally {
    try {
      db.close();
    } catch {}
  }
}

/**
 * Removes confirmed-synced pending slice records for a user.
 */
export async function clearPendingSlicesFromVault(uid, keys = []) {
  if (!uid || !Array.isArray(keys) || keys.length === 0) return true;
  const db = await openVaultDb();
  if (!db) return false;

  try {
    return await idbDeleteKeys(
      db,
      PENDING_STORE,
      keys.filter(Boolean).map(k => `${uid}:${k}`)
    );
  } catch {
    return false;
  } finally {
    try {
      db.close();
    } catch {}
  }
}

export async function clearAllVaultForUser(uid) {
  if (!uid) return true;
  const db = await openVaultDb();
  if (!db) return false;
  try {
    const all = await idbGetAll(db, PENDING_STORE);
    const ids = all.filter(r => r?.uid === uid).map(r => r.id);
    if (ids.length === 0) return true;
    return await idbDeleteKeys(db, PENDING_STORE, ids);
  } catch {
    return false;
  } finally {
    try {
      db.close();
    } catch {}
  }
}
