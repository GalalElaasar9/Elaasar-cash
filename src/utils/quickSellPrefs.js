import { storage } from './storage.js';

export const PINNED_QUICK_PRODUCTS_KEY = 'elaasar_pinned_quick_products_v1';
export const PINNED_QUICK_BALANCES_KEY = 'elaasar_pinned_quick_balances_v1';
export const HIDDEN_QUICK_PRODUCTS_KEY = 'elaasar_hidden_quick_products_v1';
export const PINNED_QUICK_PURCHASE_PRODUCTS_KEY = 'elaasar_pinned_quick_purchase_products_v1';
export const HIDDEN_QUICK_PURCHASE_PRODUCTS_KEY = 'elaasar_hidden_quick_purchase_products_v1';
export const PINNED_QUICK_PURCHASE_BALANCES_KEY = 'elaasar_pinned_quick_purchase_balances_v1';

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

function togglePinnedIdWithHidden(pinKey, hiddenKey, itemId) {
  if (!itemId) return { nextIds: readScopedArray(pinKey), added: false };
  const current = readScopedArray(pinKey);
  const exists = current.includes(itemId);
  const nextIds = exists
    ? writeScopedArray(pinKey, current.filter((id) => id !== itemId))
    : writeScopedArray(pinKey, [itemId, ...current]);
  if (!exists && hiddenKey) {
    const hidden = readScopedArray(hiddenKey);
    if (hidden.includes(itemId)) {
      writeScopedArray(hiddenKey, hidden.filter((id) => id !== itemId));
    }
  }
  return { nextIds, added: !exists };
}

function appendHiddenId(hiddenKey, itemId) {
  if (!itemId) return readScopedArray(hiddenKey);
  const current = readScopedArray(hiddenKey);
  return writeScopedArray(hiddenKey, [...current, itemId]);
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
  return togglePinnedIdWithHidden(PINNED_QUICK_PRODUCTS_KEY, HIDDEN_QUICK_PRODUCTS_KEY, productId);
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
  return appendHiddenId(HIDDEN_QUICK_PRODUCTS_KEY, productId);
}

export function readPinnedQuickPurchaseProductIds() {
  return readScopedArray(PINNED_QUICK_PURCHASE_PRODUCTS_KEY);
}

export function readHiddenQuickPurchaseProductIds() {
  return readScopedArray(HIDDEN_QUICK_PURCHASE_PRODUCTS_KEY);
}

export function togglePinnedQuickPurchaseProductId(productId) {
  return togglePinnedIdWithHidden(
    PINNED_QUICK_PURCHASE_PRODUCTS_KEY,
    HIDDEN_QUICK_PURCHASE_PRODUCTS_KEY,
    productId
  );
}

export function hideQuickPurchaseProductId(productId) {
  return appendHiddenId(HIDDEN_QUICK_PURCHASE_PRODUCTS_KEY, productId);
}

export function readPinnedQuickPurchaseBalanceKeys() {
  return readScopedArray(PINNED_QUICK_PURCHASE_BALANCES_KEY);
}

export function togglePinnedQuickPurchaseBalanceKey(balanceKey) {
  return togglePinnedIdWithHidden(PINNED_QUICK_PURCHASE_BALANCES_KEY, null, balanceKey);
}
