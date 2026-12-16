/**
 * Pure rapid-duplicate-operation guard & collision-safe transaction ID helper.
 * Prevents double-click / double-Enter / event-bounce from recording the same
 * operation twice within a short window while keeping multi-tab / sequential
 * operations with different inputs unaffected.
 */

export const DEFAULT_DUPLICATE_WINDOW_MS = 5000;

/**
 * Normalizes a value for deterministic operation signature generation.
 */
function normalizeSigPart(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '0';
    return String(Math.round(value * 100) / 100);
  }
  return String(value).trim().toLowerCase();
}

/**
 * Builds a compact deterministic signature string from arbitrary operation fields.
 */
export function buildOperationSignature(kind, parts = []) {
  const normalizedKind = normalizeSigPart(kind);
  const normalizedParts = parts.map(normalizeSigPart);
  return `${normalizedKind}:${normalizedParts.join(':')}`;
}

/**
 * Checks whether an operation signature is a duplicate within `windowMs`,
 * pruning expired entries from `guardMap` and recording `now` when claimed.
 *
 * @param {Map<string, number>} guardMap Mutable map storing signature -> lastTimestampMs
 * @param {string} signature Deterministic operation signature
 * @param {number} [now=Date.now()] Current timestamp in ms
 * @param {number} [windowMs=DEFAULT_DUPLICATE_WINDOW_MS] Dedup window in ms
 * @returns {boolean} true if operation is allowed (claimed), false if duplicate
 */
export function tryClaimOperation(
  guardMap,
  signature,
  now = Date.now(),
  windowMs = DEFAULT_DUPLICATE_WINDOW_MS
) {
  if (!guardMap || !signature) return true;

  // Prune stale signatures to keep map bounded
  for (const [key, ts] of guardMap.entries()) {
    if (now - ts >= windowMs) {
      guardMap.delete(key);
    }
  }

  const prevTs = guardMap.get(signature);
  if (typeof prevTs === 'number' && now - prevTs < windowMs) {
    return false;
  }

  guardMap.set(signature, now);
  return true;
}

/**
 * Generates a collision-safe transaction / operation ID combining millisecond
 * timestamp and a short random base36 suffix.
 */
export function createUniqueId(prefix = 'tx') {
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${Date.now()}-${rand}`;
}
