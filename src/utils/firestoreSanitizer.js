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
 * current React state. Before initial hydration, all remote slices apply.
 * After hydration, a slice that equals the last-known server JSON on this
 * client did not change remotely and must NOT overwrite pending local edits.
 */
export function shouldApplyRemoteSlice({ isHydrated, cloudSerialized, lastSyncedSerialized }) {
  if (!isHydrated) return true;
  if (!cloudSerialized) return false;
  return cloudSerialized !== lastSyncedSerialized;
}
