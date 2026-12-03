import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SECURITY_CONFIG,
  PERMISSION_PRESETS,
  TAB_PERMISSION_DEFINITIONS,
  sanitizeSecurityConfig,
  hashPin,
  verifyPinHash,
  canAccessTab,
  canPerformRule,
  getFirstAllowedTab
} from '../src/utils/securityPermissions.js';

describe('Security, Cashier Mode & Granular Permissions', () => {
  it('hashes and verifies PINs deterministically without storing plaintext', () => {
    const h1 = hashPin('4829');
    const h2 = hashPin('4829');
    expect(h1).toBeTruthy();
    expect(h1).toBe(h2);
    expect(h1).not.toContain('4829');
    expect(h1.length).toBe(64);
    expect(verifyPinHash('4829', h1)).toBe(true);
    expect(verifyPinHash('0000', h1)).toBe(false);
    expect(verifyPinHash('4829', '')).toBe(false);
  });

  it('defaults Cashier Mode to strict lock on all sensitive tabs, numbers, and destructive actions', () => {
    const cfg = sanitizeSecurityConfig(DEFAULT_SECURITY_CONFIG);

    // Sensitive tabs blocked by default
    expect(canAccessTab('reports', true, cfg)).toBe(false);
    expect(canAccessTab('capital', true, cfg)).toBe(false);
    expect(canAccessTab('purchases', true, cfg)).toBe(false);
    expect(canAccessTab('suppliers', true, cfg)).toBe(false);
    expect(canAccessTab('supplierAccounts', true, cfg)).toBe(false);
    expect(canAccessTab('trash', true, cfg)).toBe(false);
    expect(canAccessTab('permissions', true, cfg)).toBe(false);

    // Daily operational tabs allowed by default
    expect(canAccessTab('clients', true, cfg)).toBe(true);
    expect(canAccessTab('accounts', true, cfg)).toBe(true);
    expect(canAccessTab('daily', true, cfg)).toBe(true);
    expect(canAccessTab('inventory', true, cfg)).toBe(true);
    expect(canAccessTab('matrix', true, cfg)).toBe(true);
    expect(canAccessTab('inbound', true, cfg)).toBe(true);

    // Sensitive data & actions locked by default
    expect(canPerformRule('viewProfits', true, cfg)).toBe(false);
    expect(canPerformRule('viewCostPrices', true, cfg)).toBe(false);
    expect(canPerformRule('viewCapitalTotals', true, cfg)).toBe(false);
    expect(canPerformRule('viewPastDays', true, cfg)).toBe(false);
    expect(canPerformRule('allowDelete', true, cfg)).toBe(false);
    expect(canPerformRule('allowEdit', true, cfg)).toBe(false);
    expect(canPerformRule('allowPurchasesAndSuppliers', true, cfg)).toBe(false);
    expect(canPerformRule('allowManageWalletsAndTreasury', true, cfg)).toBe(false);
    expect(canPerformRule('allowBackupAndCloud', true, cfg)).toBe(false);

    // Daily operational actions allowed by default
    expect(canPerformRule('allowNewTransfer', true, cfg)).toBe(true);
    expect(canPerformRule('allowProductSale', true, cfg)).toBe(true);
    expect(canPerformRule('allowClientPayment', true, cfg)).toBe(true);
  });

  it('grants full access to every tab and rule in Owner Mode regardless of cashier toggles', () => {
    const lockedCfg = sanitizeSecurityConfig({
      cashierTabs: Object.fromEntries(TAB_PERMISSION_DEFINITIONS.map((t) => [t.id, false])),
      cashierRules: { allowDelete: false, viewProfits: false, allowBackupAndCloud: false }
    });

    expect(canAccessTab('permissions', false, lockedCfg)).toBe(true);
    expect(canAccessTab('reports', false, lockedCfg)).toBe(true);
    expect(canAccessTab('trash', false, lockedCfg)).toBe(true);
    expect(canPerformRule('allowDelete', false, lockedCfg)).toBe(true);
    expect(canPerformRule('viewProfits', false, lockedCfg)).toBe(true);
    expect(canPerformRule('allowBackupAndCloud', false, lockedCfg)).toBe(true);
  });

  it('respects custom manager toggles & picks a safe fallback tab if clients is disabled', () => {
    const customCfg = sanitizeSecurityConfig({
      autoLockMinutes: 15,
      cashierTabs: {
        ...PERMISSION_PRESETS.strict.tabs,
        clients: false,
        daily: true,
        reports: true
      },
      cashierRules: {
        ...PERMISSION_PRESETS.strict.rules,
        viewProfits: true
      }
    });

    expect(customCfg.autoLockMinutes).toBe(15);
    expect(canAccessTab('clients', true, customCfg)).toBe(false);
    expect(canAccessTab('reports', true, customCfg)).toBe(true);
    expect(canAccessTab('permissions', true, customCfg)).toBe(false); // Never allowed in cashier mode
    expect(canPerformRule('viewProfits', true, customCfg)).toBe(true);
    expect(getFirstAllowedTab(true, customCfg)).toBe('accounts');
  });

  it('sanitizes invalid autoLockMinutes and empty employee profiles safely', () => {
    const cleaned = sanitizeSecurityConfig({
      autoLockMinutes: 999,
      cashiers: []
    });
    expect(cleaned.autoLockMinutes).toBe(0);
    expect(cleaned.cashiers.length).toBeGreaterThanOrEqual(1);
    expect(cleaned.cashiers[0].name).toBe('موظف المحل');
    expect(Object.keys(PERMISSION_PRESETS)).toEqual(['strict', 'standard']);
  });
});
