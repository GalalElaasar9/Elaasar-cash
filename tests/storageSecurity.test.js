import { describe, it, expect, beforeEach } from 'vitest';
import { storage } from '../src/utils/storage.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(index) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    clear() {
      map.clear();
    }
  };
}

describe('Sensitive data protection in localStorage', () => {
  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
    globalThis.sessionStorage = createMemoryStorage();
    storage.setActiveUserScope('user-sec-1');
  });

  it('never writes sensitive financial slices or securityConfig/session into localStorage', () => {
    storage.saveClients([{ id: 'c1', name: 'عميل سري', wallets: [] }]);
    storage.saveTransactions([{ id: 'tx1', amount: 50000 }]);
    storage.saveTreasury({ drawerCash: 100000, vodafoneCash: 25000, history: [{ id: 'm1', amount: 1000 }] });
    storage.saveSuppliers([{ id: 's1', name: 'مورد' }]);
    storage.saveSecurityConfig({ ownerPinHash: 'secret-hash-123', cashiers: [{ id: 'k1', pinHash: 'abc' }] });
    storage.saveSecuritySession({ isCashierMode: true, activeCashierId: 'k1', activeCashierName: 'موظف' });
    storage.markPendingSyncSlices([{ key: 'transactions', allowEmpty: false }]);

    expect(globalThis.localStorage.length).toBe(0);
    // Session lives only in sessionStorage for tab reload persistence
    expect(storage.getSecuritySession()).toEqual({
      isCashierMode: true,
      activeCashierId: 'k1',
      activeCashierName: 'موظف'
    });
    expect(storage.getPendingSyncSlices().transactions).toBeTruthy();
  });

  it('reads legacy pre-migration client metadata and purges only sensitive localStorage keys while preserving UI preferences', () => {
    const uid = 'user-sec-1';
    // Simulate legacy data from before upgrade
    globalThis.localStorage.setItem(`elaasar_u_${uid}_elaasar_cash_clients_v3`, JSON.stringify([{ id: 'c1', name: 'عميل قديم', wallets: [] }]));
    globalThis.localStorage.setItem(`elaasar_u_${uid}_elaasar_cash_transactions_v3`, JSON.stringify([{ id: 'tx-old', amount: 1200 }]));
    globalThis.localStorage.setItem(`elaasar_u_${uid}_elaasar_cash_security_config_v1`, JSON.stringify({ ownerPinHash: 'old-hash' }));
    globalThis.localStorage.setItem('elaasar_client_type_c1', 'مدين');
    globalThis.localStorage.setItem('elaasar_client_excess_debt_c1', '5400');
    globalThis.localStorage.setItem('elaasar_client_archive_cleared_c1', '1796900000000');

    // UI preferences that MUST survive purge
    globalThis.localStorage.setItem('elaasar_cash_theme_v3', 'dark');
    globalThis.localStorage.setItem('elaasar_active_tab', 'accounts');
    globalThis.localStorage.setItem('elaasar_client_timerange_c1', 'month');
    globalThis.localStorage.setItem('elaasar_firebase_config', '{"projectId":"elaasar-cash-app"}');

    expect(storage.hasSensitiveLocalStorageData(uid)).toBe(true);
    expect(storage.getClients()).toHaveLength(1);
    expect(storage.getTransactions()).toHaveLength(1);
    expect(storage.readLegacyClientMeta('c1')).toMatchObject({
      clientType: 'مدين',
      excessDebt: 5400,
      archiveClearedAt: 1796900000000
    });

    storage.purgeSensitiveLocalStorage(uid);

    expect(storage.hasSensitiveLocalStorageData(uid)).toBe(false);
    expect(globalThis.localStorage.getItem('elaasar_cash_theme_v3')).toBe('dark');
    expect(globalThis.localStorage.getItem('elaasar_active_tab')).toBe('accounts');
    expect(globalThis.localStorage.getItem('elaasar_client_timerange_c1')).toBe('month');
    expect(globalThis.localStorage.getItem('elaasar_firebase_config')).toBe('{"projectId":"elaasar-cash-app"}');
  });
});
