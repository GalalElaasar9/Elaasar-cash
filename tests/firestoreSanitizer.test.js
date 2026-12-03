import { describe, it, expect } from 'vitest';
import {
  sanitizeForFirestore,
  shouldApplyRemoteSlice
} from '../src/utils/firestoreSanitizer.js';

describe('sanitizeForFirestore', () => {
  it('strips undefined fields from deferred client recharge transactions while keeping valid values', () => {
    const rawTransactions = [
      {
        id: 'tx-rc-1796340000',
        walletId: 'wallet-1',
        walletPhone: '01232659878',
        walletLabel: undefined,
        customerId: 'client-1',
        customerName: 'محمود السيد',
        type: 'recharge',
        isShopWallet: false,
        amount: 5000,
        paymentType: 'deferred',
        paidImmediately: false,
        paymentMethod: undefined,
        rechargeSource: 'shop_balances',
        sourceChannel: 'vodafone_cash',
        isSettled: false
      }
    ];

    const sanitized = sanitizeForFirestore(rawTransactions);
    expect(sanitized).toHaveLength(1);
    expect('paymentMethod' in sanitized[0]).toBe(false);
    expect('walletLabel' in sanitized[0]).toBe(false);
    expect(sanitized[0]).toMatchObject({
      id: 'tx-rc-1796340000',
      walletId: 'wallet-1',
      amount: 5000,
      paymentType: 'deferred',
      paidImmediately: false,
      isShopWallet: false,
      isSettled: false,
      rechargeSource: 'shop_balances',
      sourceChannel: 'vodafone_cash'
    });
  });

  it('handles nested objects, arrays with undefined items, Dates, and non-finite numbers', () => {
    const dt = new Date('2026-12-03T22:00:00.000Z');
    const input = {
      a: 0,
      b: '',
      c: false,
      d: null,
      e: undefined,
      f: Number.NaN,
      g: Infinity,
      createdAt: dt,
      nested: { keep: 1, drop: undefined },
      list: [{ id: 1, bad: undefined }, undefined, 'ok']
    };

    expect(sanitizeForFirestore(input)).toEqual({
      a: 0,
      b: '',
      c: false,
      d: null,
      f: null,
      g: null,
      createdAt: '2026-12-03T22:00:00.000Z',
      nested: { keep: 1 },
      list: [{ id: 1 }, null, 'ok']
    });
  });
});

describe('shouldApplyRemoteSlice', () => {
  it('always applies cloud slices during initial hydration', () => {
    expect(shouldApplyRemoteSlice({
      isHydrated: false,
      cloudSerialized: '[{"id":1}]',
      lastSyncedSerialized: undefined
    })).toBe(true);
  });

  it('skips unchanged cloud slice after hydration so pending local edits are never reverted', () => {
    const serverSnapshot = '[{"id":"old-tx"}]';
    expect(shouldApplyRemoteSlice({
      isHydrated: true,
      cloudSerialized: serverSnapshot,
      lastSyncedSerialized: serverSnapshot
    })).toBe(false);
  });

  it('applies genuine remote updates when cloud slice differs from last synced JSON', () => {
    expect(shouldApplyRemoteSlice({
      isHydrated: true,
      cloudSerialized: '[{"id":"remote-tx"},{"id":"old-tx"}]',
      lastSyncedSerialized: '[{"id":"old-tx"}]'
    })).toBe(true);
  });
});
