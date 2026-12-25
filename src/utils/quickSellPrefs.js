import { storage } from './storage.js';

export const PINNED_QUICK_PRODUCTS_KEY = 'elaasar_pinned_quick_products_v1';
export const PINNED_QUICK_BALANCES_KEY = 'elaasar_pinned_quick_balances_v1';
export const HIDDEN_QUICK_PRODUCTS_KEY = 'elaasar_hidden_quick_products_v1';

function readScopedArray(key) {
  try {
    const raw = storage.getScopedMeta(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

function writeScopedArray(key, arr) {
  const unique = Array.from(new Set((arr || []).filter(Boolean)));
  storage.setScopedMeta(key, JSON.stringify(unique));
  return unique;
}

export function buildQuickBalanceKey(balanceKind, accountId, balanceTarget = 'main') {
  return `${balanceKind}:::${accountId}:::${balanceTarget || 'main'}`;
}

export function readPinnedQuickProductIds() {
  return readScopedArray(PINNED_QUICK_PRODUCTS_KEY);
}

export function readHiddenQuickProductIds() {
  return readScopedArray(HIDDEN_QUICK_PRODUCTS_KEY);
}

export function readPinnedQuickBalanceKeys() {
  return readScopedArray(PINNED_QUICK_BALANCES_KEY);
}

export function togglePinnedQuickProductId(productId) {
  if (!productId) return { nextIds: readPinnedQuickProductIds(), added: false };
  const current = readPinnedQuickProductIds();
  const exists = current.includes(productId);
  const nextIds = exists
    ? writeScopedArray(PINNED_QUICK_PRODUCTS_KEY, current.filter((id) => id !== productId))
    : writeScopedArray(PINNED_QUICK_PRODUCTS_KEY, [productId, ...current]);
  if (!exists) {
    const hidden = readHiddenQuickProductIds();
    if (hidden.includes(productId)) {
      writeScopedArray(HIDDEN_QUICK_PRODUCTS_KEY, hidden.filter((id) => id !== productId));
    }
  }
  return { nextIds, added: !exists };
}

export function togglePinnedQuickBalanceKey(balanceKey) {
  if (!balanceKey) return { nextKeys: readPinnedQuickBalanceKeys(), added: false };
  const current = readPinnedQuickBalanceKeys();
  const exists = current.includes(balanceKey);
  const nextKeys = exists
    ? writeScopedArray(PINNED_QUICK_BALANCES_KEY, current.filter((k) => k !== balanceKey))
    : writeScopedArray(PINNED_QUICK_BALANCES_KEY, [balanceKey, ...current]);
  return { nextKeys, added: !exists };
}

export function hideQuickProductId(productId) {
  if (!productId) return readHiddenQuickProductIds();
  const current = readHiddenQuickProductIds();
  return writeScopedArray(HIDDEN_QUICK_PRODUCTS_KEY, [...current, productId]);
}
