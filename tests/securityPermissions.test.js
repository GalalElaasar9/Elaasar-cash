import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SECURITY_CONFIG,
  PERMISSION_PRESETS,
  TAB_PERMISSION_DEFINITIONS,
  DATA_VISIBILITY_DEFINITIONS,
  ACTION_PERMISSION_DEFINITIONS,
  sanitizeSecurityConfig,
  hashPin,
  verifyPinHash,
  canAccessTab,
  canPerformRule,
  getFirstAllowedTab,
  findCashierByPin,
  validateEmployeePin,
  authenticateRoleGate,
  shouldRequireRoleGate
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
    expect(canPerformRule('allowRerouteRecharge', true, cfg)).toBe(false);
    expect(canPerformRule('allowReopenAndMoveShifts', true, cfg)).toBe(false);

    // Daily operational actions allowed by default
    expect(canPerformRule('allowNewTransfer', true, cfg)).toBe(true);
    expect(canPerformRule('allowProductSale', true, cfg)).toBe(true);
    expect(canPerformRule('allowClientPayment', true, cfg)).toBe(true);
    expect(canPerformRule('allowDailyShifts', true, cfg)).toBe(true);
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

  it('keeps cashiers empty by default when no employees have been added by manager', () => {
    const cleaned = sanitizeSecurityConfig({
      autoLockMinutes: 999,
      cashiers: []
    });
    expect(cleaned.autoLockMinutes).toBe(0);
    expect(cleaned.cashiers).toEqual([]);
    expect(Object.keys(PERMISSION_PRESETS)).toEqual(['strict', 'standard']);

    const ownerOnlyCfg = sanitizeSecurityConfig({ ownerPinHash: hashPin('9999'), cashiers: [] });
    expect(authenticateRoleGate({ role: 'employee', cashierId: 'auto', pin: '1111', securityConfig: ownerOnlyCfg }).ok).toBe(false);
  });

  it('supports distinct PINs per employee without collisions against owner or peers', () => {
    const ownerHash = hashPin('9999');
    const cashiers = [
      { id: 'emp-1', name: 'أحمد', pinHash: hashPin('1111') },
      { id: 'emp-2', name: 'محمد', pinHash: hashPin('2222') }
    ];

    expect(findCashierByPin('1111', cashiers)?.id).toBe('emp-1');
    expect(findCashierByPin('2222', cashiers)?.id).toBe('emp-2');
    expect(findCashierByPin('7777', cashiers)).toBeNull();

    expect(validateEmployeePin('12', cashiers, ownerHash).ok).toBe(false);
    expect(validateEmployeePin('9999', cashiers, ownerHash).ok).toBe(false);
    expect(validateEmployeePin('1111', cashiers, ownerHash, 'emp-2').ok).toBe(false);
    expect(validateEmployeePin('1111', cashiers, ownerHash, 'emp-1').ok).toBe(true);
    expect(validateEmployeePin('3333', cashiers, ownerHash, 'emp-2').ok).toBe(true);
  });

  it('authenticates post-login role gate accurately for manager PIN and multi-employee PINs', () => {
    const ownerHash = hashPin('9999');
    const cfg = sanitizeSecurityConfig({
      ownerPinHash: ownerHash,
      cashiers: [
        { id: 'emp-1', name: 'أحمد', pinHash: hashPin('1111') },
        { id: 'emp-2', name: 'محمد', pinHash: hashPin('2222') }
      ]
    });

    expect(authenticateRoleGate({ role: 'owner', pin: '0000', securityConfig: cfg }).ok).toBe(false);
    expect(authenticateRoleGate({ role: 'owner', pin: '9999', securityConfig: cfg })).toEqual({
      ok: true,
      isCashierMode: false,
      setupOwnerPinHash: null
    });

    const emp1Login = authenticateRoleGate({
      role: 'employee',
      cashierId: 'auto',
      pin: '1111',
      securityConfig: cfg
    });
    expect(emp1Login.ok).toBe(true);
    expect(emp1Login.isCashierMode).toBe(true);
    expect(emp1Login.cashier.name).toBe('أحمد');

    const emp2Login = authenticateRoleGate({
      role: 'employee',
      cashierId: 'auto',
      pin: '2222',
      securityConfig: cfg
    });
    expect(emp2Login.ok).toBe(true);
    expect(emp2Login.isCashierMode).toBe(true);
    expect(emp2Login.cashier.name).toBe('محمد');

    const mismatch = authenticateRoleGate({
      role: 'employee',
      cashierId: 'emp-2',
      pin: '1111',
      securityConfig: cfg
    });
    expect(mismatch.ok).toBe(false);

    expect(authenticateRoleGate({ role: 'employee', cashierId: 'auto', pin: '9999', securityConfig: cfg }).ok).toBe(false);

    const freshCfg = sanitizeSecurityConfig(DEFAULT_SECURITY_CONFIG);
    expect(authenticateRoleGate({ role: 'employee', cashierId: 'auto', pin: '1111', securityConfig: freshCfg }).ok).toBe(false);

    expect(authenticateRoleGate({ role: 'owner', pin: '1234', confirmPin: '9999', securityConfig: freshCfg }).ok).toBe(false);
    const setupRes = authenticateRoleGate({ role: 'owner', pin: '5678', confirmPin: '5678', securityConfig: freshCfg });
    expect(setupRes.ok).toBe(true);
    expect(setupRes.isCashierMode).toBe(false);
    expect(setupRes.setupOwnerPinHash).toBe(hashPin('5678'));
  });

  it('bypasses post-login role gate until manager creates an owner PIN', () => {
    const withoutPin = sanitizeSecurityConfig(DEFAULT_SECURITY_CONFIG);
    expect(shouldRequireRoleGate({ securityConfig: withoutPin, isRoleVerified: false })).toBe(false);

    const withPin = sanitizeSecurityConfig({ ownerPinHash: hashPin('4321') });
    expect(shouldRequireRoleGate({ securityConfig: withPin, isRoleVerified: false })).toBe(true);
    expect(shouldRequireRoleGate({ securityConfig: withPin, isRoleVerified: true })).toBe(false);
  });

  it('keeps presets synchronized with all defined tabs and action rules and upgrades legacy configs safely', () => {
    const allTabIds = TAB_PERMISSION_DEFINITIONS.map((t) => t.id).sort();
    const allRuleIds = [...DATA_VISIBILITY_DEFINITIONS, ...ACTION_PERMISSION_DEFINITIONS]
      .map((r) => r.id)
      .sort();

    for (const preset of Object.values(PERMISSION_PRESETS)) {
      expect(Object.keys(preset.tabs).sort()).toEqual(allTabIds);
      expect(Object.keys(preset.rules).sort()).toEqual(allRuleIds);
    }

    const legacyCfg = sanitizeSecurityConfig({
      cashierRules: { allowNewTransfer: true, allowEdit: true }
    });
    expect(legacyCfg.cashierRules.allowDailyShifts).toBe(true);
    expect(legacyCfg.cashierRules.allowRerouteRecharge).toBe(false);
    expect(legacyCfg.cashierRules.allowReopenAndMoveShifts).toBe(false);
  });
});
