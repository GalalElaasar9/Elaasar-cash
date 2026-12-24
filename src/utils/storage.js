/**
 * Storage manager with localStorage persistence and backup/restore
 */

const STORAGE_KEYS = {
  CLIENTS: 'elaasar_cash_clients_v3',
  TRANSACTIONS: 'elaasar_cash_transactions_v3',
  SETTINGS: 'elaasar_cash_settings_v3',
  THEME: 'elaasar_cash_theme_v3',
  INVENTORY: 'elaasar_cash_inventory_v3',
  TRASH: 'elaasar_cash_trash_v1',
  SHOP_WALLETS: 'elaasar_cash_shop_wallets_v1',
  CLIENT_ARCHIVES: 'elaasar_cash_client_archives_v1',
  DISMISSED_ARCHIVE_IDS: 'elaasar_cash_dismissed_archive_ids_v1',
  PURCHASES: 'elaasar_cash_purchases_v1',
  SALES_INVOICES: 'elaasar_cash_sales_invoices_v1',
  TREASURY: 'elaasar_cash_treasury_v1',
  INSTAPAY_ACCOUNTS: 'elaasar_cash_instapay_accounts_v1',
  BANK_ACCOUNTS: 'elaasar_cash_bank_accounts_v1',
  INSTANT_BALANCE_ACCOUNTS: 'elaasar_cash_instant_balance_accounts_v1',
  DAILY_AUDITS: 'elaasar_cash_daily_audits_v1',
  DAILY_OPENING_BALANCES: 'elaasar_cash_daily_opening_balances_v1',
  SUPPLIERS: 'elaasar_cash_suppliers_v1',
  SECURITY_CONFIG: 'elaasar_cash_security_config_v1',
  SECURITY_SESSION: 'elaasar_cash_security_session_v1',
};

function getLocalDateOnly(dateObj = new Date()) {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const EMPTY_TREASURY = {
  drawerCash: 0,
  vodafoneCash: 0,
  instapay: 0,
  bankAccounts: 0,
  walletsBreakdown: [],
  history: []
};

// Active authenticated user namespace for strict local per-account isolation
let activeUserId = null;

function getScopedStorageKey(baseKey) {
  if (!activeUserId) return `elaasar_guest_${baseKey}`;
  return `elaasar_u_${activeUserId}_${baseKey}`;
}

const PENDING_SYNC_META_KEY = 'elaasar_pending_sync_slices_v1';
const pendingSyncMemoryByUser = new Map(); // uid -> { [sliceKey]: { updatedAt, allowEmpty? } }

const SENSITIVE_SCOPED_META_KEYS = [
  'elaasar_cash_inbound_items_v2',
  'elaasar_cash_inbound_config_v2',
  'elaasar_cash_inbound_shift_session_v2',
  'elaasar_cash_inbound_days_archive_v2',
  PENDING_SYNC_META_KEY
];

const SENSITIVE_CLIENT_META_PREFIXES = [
  'elaasar_client_type_',
  'elaasar_client_settled_at_',
  'elaasar_client_excess_debt_',
  'elaasar_client_excess_debt_date_',
  'elaasar_client_excess_credit_',
  'elaasar_client_excess_credit_date_',
  'elaasar_client_commission_',
  'elaasar_client_commission_mode_',
  'elaasar_client_archive_cleared_'
];

// Sensitive business & security slices must NOT be persisted as plaintext in localStorage.
// Runtime persistence is handled via Cloud Firestore (multi-tab IndexedDB cache) and encrypted offlineVault.
function safeSetScopedJson() {
  return Boolean(activeUserId);
}

const SCOPED_DATA_KEYS = [
  STORAGE_KEYS.CLIENTS,
  STORAGE_KEYS.TRANSACTIONS,
  STORAGE_KEYS.INVENTORY,
  STORAGE_KEYS.TRASH,
  STORAGE_KEYS.SHOP_WALLETS,
  STORAGE_KEYS.CLIENT_ARCHIVES,
  STORAGE_KEYS.DISMISSED_ARCHIVE_IDS,
  STORAGE_KEYS.PURCHASES,
  STORAGE_KEYS.SALES_INVOICES,
  STORAGE_KEYS.TREASURY,
  STORAGE_KEYS.INSTAPAY_ACCOUNTS,
  STORAGE_KEYS.BANK_ACCOUNTS,
  STORAGE_KEYS.INSTANT_BALANCE_ACCOUNTS,
  STORAGE_KEYS.DAILY_AUDITS,
  STORAGE_KEYS.DAILY_OPENING_BALANCES,
  STORAGE_KEYS.SUPPLIERS
];

export const storage = {
  setActiveUserScope(uid, _email) {
    activeUserId = uid ? String(uid) : null;
  },

  getActiveUserScope() {
    return activeUserId;
  },

  /**
   * Migrates pre-auth legacy localStorage data ONCE into the first signed-in owner account
   * (specifically preferring the shop owner's email or first unclaimed browser session)
   * while guaranteeing any subsequent accounts start completely clean and isolated.
   */
  migrateLegacyDataIfNeeded(uid, email = '') {
    if (!uid) return false;
    try {
      const legacyOwnerKey = 'elaasar_legacy_migrated_uid';
      const alreadyClaimed = localStorage.getItem(legacyOwnerKey);
      if (alreadyClaimed) return false;

      const hasLegacyData = localStorage.getItem(STORAGE_KEYS.CLIENTS) !== null;
      if (!hasLegacyData) {
        localStorage.setItem(legacyOwnerKey, uid);
        return false;
      }

      // If an explicit owner email exists on this machine, prefer claiming for owner
      const normalizedEmail = String(email || '').toLowerCase();
      if (normalizedEmail && normalizedEmail !== 'galalelaaser101@gmail.com') {
        // Leave unclaimed for the owner on first login, or only migrate if user explicitly imports
        return false;
      }

      SCOPED_DATA_KEYS.forEach((baseKey) => {
        const scoped = `elaasar_u_${uid}_${baseKey}`;
        if (localStorage.getItem(scoped) === null) {
          const val = localStorage.getItem(baseKey);
          if (val !== null) {
            localStorage.setItem(scoped, val);
          }
        }
      });

      localStorage.setItem(legacyOwnerKey, uid);
      return true;
    } catch (e) {
      console.warn('Legacy storage migration skipped:', e);
      return false;
    }
  },

  hasAnyUserData(uid = activeUserId) {
    if (!uid) return false;
    try {
      return SCOPED_DATA_KEYS.some((k) => localStorage.getItem(`elaasar_u_${uid}_${k}`) !== null);
    } catch {
      return false;
    }
  },

  getClients() {
    try {
      const key = getScopedStorageKey(STORAGE_KEYS.CLIENTS);
      const data = localStorage.getItem(key);
      if (data === null) {
        return [];
      }
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      const updated = parsed.map(c => ({
        ...c,
        wallets: (c.wallets || []).map(w => {
          if (!w.totalLimit || w.totalLimit === 60000) {
            return { ...w, totalLimit: 200000 };
          }
          return w;
        })
      }));
      return updated;
    } catch (e) {
      console.error('Error reading clients from storage:', e);
      return [];
    }
  },

  saveClients(clients) {
    return safeSetScopedJson(STORAGE_KEYS.CLIENTS, clients || [], 'clients');
  },

  getTransactions() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.TRANSACTIONS));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading transactions from storage:', e);
      return [];
    }
  },

  saveTransactions(transactions) {
    return safeSetScopedJson(STORAGE_KEYS.TRANSACTIONS, transactions || [], 'transactions');
  },

  getInventory() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.INVENTORY));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading inventory from storage:', e);
      return [];
    }
  },

  saveInventory(inventory) {
    return safeSetScopedJson(STORAGE_KEYS.INVENTORY, inventory || [], 'inventory');
  },

  getShopWallets() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.SHOP_WALLETS));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading shop wallets from storage:', e);
      return [];
    }
  },

  saveShopWallets(wallets) {
    return safeSetScopedJson(STORAGE_KEYS.SHOP_WALLETS, wallets || [], 'shopWallets');
  },

  getTheme() {
    return localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
  },

  saveTheme(theme) {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
  },

  getTrash() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.TRASH));
      if (!data) return { wallets: [], clients: [], products: [] };
      const parsed = JSON.parse(data);
      return {
        wallets: Array.isArray(parsed.wallets) ? parsed.wallets : [],
        clients: Array.isArray(parsed.clients) ? parsed.clients : [],
        products: Array.isArray(parsed.products) ? parsed.products : []
      };
    } catch (e) {
      console.error('Error reading trash from storage:', e);
      return { wallets: [], clients: [], products: [] };
    }
  },

  saveTrash(trash) {
    return safeSetScopedJson(STORAGE_KEYS.TRASH, trash || { wallets: [], clients: [], products: [] }, 'trash');
  },

  getClientArchives() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.CLIENT_ARCHIVES));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading client archives from storage:', e);
      return [];
    }
  },

  saveClientArchives(archives) {
    return safeSetScopedJson(STORAGE_KEYS.CLIENT_ARCHIVES, archives || [], 'clientArchives');
  },

  getDismissedArchiveIds() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.DISMISSED_ARCHIVE_IDS));
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading dismissed archive ids:', e);
      return [];
    }
  },

  saveDismissedArchiveIds(ids) {
    return safeSetScopedJson(STORAGE_KEYS.DISMISSED_ARCHIVE_IDS, ids || [], 'dismissedArchiveIds');
  },

  getPurchases() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.PURCHASES));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading purchases from storage:', e);
      return [];
    }
  },

  savePurchases(purchases) {
    return safeSetScopedJson(STORAGE_KEYS.PURCHASES, purchases || [], 'purchases');
  },

  getSalesInvoices() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.SALES_INVOICES));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading sales invoices from storage:', e);
      return [];
    }
  },

  saveSalesInvoices(invoices) {
    return safeSetScopedJson(STORAGE_KEYS.SALES_INVOICES, invoices || [], 'salesInvoices');
  },

  getTreasury() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.TREASURY));
      if (data === null) return EMPTY_TREASURY;
      const parsed = JSON.parse(data);
      return parsed && typeof parsed === 'object' ? parsed : EMPTY_TREASURY;
    } catch (e) {
      console.error('Error reading treasury from storage:', e);
      return EMPTY_TREASURY;
    }
  },

  saveTreasury(treasury) {
    return safeSetScopedJson(STORAGE_KEYS.TREASURY, treasury || EMPTY_TREASURY, 'treasury');
  },

  getInstapayAccounts() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.INSTAPAY_ACCOUNTS));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading instapay accounts from storage:', e);
      return [];
    }
  },

  saveInstapayAccounts(accounts) {
    return safeSetScopedJson(STORAGE_KEYS.INSTAPAY_ACCOUNTS, accounts || [], 'instapayAccounts');
  },

  getBankAccounts() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.BANK_ACCOUNTS));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading bank accounts from storage:', e);
      return [];
    }
  },

  saveBankAccounts(accounts) {
    return safeSetScopedJson(STORAGE_KEYS.BANK_ACCOUNTS, accounts || [], 'bankAccountsList');
  },

  getInstantBalanceAccounts() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.INSTANT_BALANCE_ACCOUNTS));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading instant balance accounts from storage:', e);
      return [];
    }
  },

  saveInstantBalanceAccounts(accounts) {
    return safeSetScopedJson(STORAGE_KEYS.INSTANT_BALANCE_ACCOUNTS, accounts || [], 'instantBalanceAccounts');
  },

  // ===================== SUPPLIERS =====================
  getSuppliers() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.SUPPLIERS));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading suppliers from storage:', e);
      return [];
    }
  },

  saveSuppliers(suppliers) {
    return safeSetScopedJson(STORAGE_KEYS.SUPPLIERS, suppliers || [], 'suppliers');
  },

  getDailyAudits() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.DAILY_AUDITS));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading daily audits from storage:', e);
      return [];
    }
  },

  saveDailyAudits(audits) {
    return safeSetScopedJson(STORAGE_KEYS.DAILY_AUDITS, audits || [], 'dailyAudits');
  },

  getDailyOpeningBalances() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.DAILY_OPENING_BALANCES));
      if (data === null) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Error reading daily opening balances from storage:', e);
      return [];
    }
  },

  saveDailyOpeningBalances(balances) {
    return safeSetScopedJson(STORAGE_KEYS.DAILY_OPENING_BALANCES, balances || [], 'dailyOpeningBalances');
  },

  getSecurityConfig() {
    try {
      const data = localStorage.getItem(getScopedStorageKey(STORAGE_KEYS.SECURITY_CONFIG));
      if (!data) return null;
      const parsed = JSON.parse(data);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  },

  saveSecurityConfig() {
    // Security PIN hashes and cashier permissions stay strictly in memory + Firestore, never in localStorage
    return Boolean(activeUserId);
  },

  getSecuritySession() {
    try {
      const scopedKey = getScopedStorageKey(STORAGE_KEYS.SECURITY_SESSION);
      const data = sessionStorage.getItem(scopedKey) ?? localStorage.getItem(scopedKey);
      if (!data) return { isCashierMode: false, activeCashierId: '', activeCashierName: '' };
      const parsed = JSON.parse(data);
      return parsed && typeof parsed === 'object'
        ? {
            isCashierMode: Boolean(parsed.isCashierMode),
            activeCashierId: String(parsed.activeCashierId || ''),
            activeCashierName: String(parsed.activeCashierName === 'كاشير المحل' ? 'موظف المحل' : (parsed.activeCashierName || ''))
          }
        : { isCashierMode: false, activeCashierId: '', activeCashierName: '' };
    } catch {
      return { isCashierMode: false, activeCashierId: '', activeCashierName: '' };
    }
  },

  saveSecuritySession(session) {
    if (!activeUserId) return;
    try {
      sessionStorage.setItem(getScopedStorageKey(STORAGE_KEYS.SECURITY_SESSION), JSON.stringify(session || {}));
    } catch (e) {
      console.error('Error saving security session:', e);
    }
  },

  clearSecuritySession() {
    if (!activeUserId) return;
    try {
      const scopedKey = getScopedStorageKey(STORAGE_KEYS.SECURITY_SESSION);
      sessionStorage.removeItem(scopedKey);
      localStorage.removeItem(scopedKey);
    } catch (e) {
      console.error('Error clearing security session:', e);
    }
  },

  getRoleGateVerified() {
    if (!activeUserId) return false;
    try {
      return sessionStorage.getItem(getScopedStorageKey('elaasar_role_gate_verified_v1')) === 'true';
    } catch {
      return false;
    }
  },

  setRoleGateVerified(verified) {
    if (!activeUserId) return;
    try {
      const key = getScopedStorageKey('elaasar_role_gate_verified_v1');
      if (verified) {
        sessionStorage.setItem(key, 'true');
      } else {
        sessionStorage.removeItem(key);
      }
    } catch (e) {
      console.error('Error saving role gate session:', e);
    }
  },

  // User-scoped lightweight metadata helpers (never shared across Firebase accounts)
  getScopedMeta(key, defaultValue = null) {
    try {
      const val = localStorage.getItem(getScopedStorageKey(key));
      return val !== null ? val : defaultValue;
    } catch {
      return defaultValue;
    }
  },

  setScopedMeta(key, value) {
    if (!activeUserId) return;
    try {
      localStorage.setItem(getScopedStorageKey(key), String(value));
    } catch (e) {
      console.error('Error saving scoped meta:', e);
    }
  },

  removeScopedMeta(key) {
    if (!activeUserId) return;
    try {
      localStorage.removeItem(getScopedStorageKey(key));
    } catch (e) {
      console.error('Error removing scoped meta:', e);
    }
  },

  getPendingSyncSlices() {
    if (!activeUserId) return {};
    const mem = pendingSyncMemoryByUser.get(activeUserId);
    if (mem && typeof mem === 'object') return mem;
    try {
      const raw = this.getScopedMeta(PENDING_SYNC_META_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      const safe = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      pendingSyncMemoryByUser.set(activeUserId, safe);
      return safe;
    } catch {
      return {};
    }
  },

  markPendingSyncSlices(entries = []) {
    if (!activeUserId || !Array.isArray(entries) || entries.length === 0) return {};
    const cur = { ...this.getPendingSyncSlices() };
    const now = Date.now();
    let changed = false;
    for (const item of entries) {
      const key = typeof item === 'string' ? item : item?.key;
      const allowEmpty = Boolean(typeof item === 'object' && item?.allowEmpty);
      if (!key) continue;
      if (!cur[key] || cur[key].allowEmpty !== allowEmpty) {
        cur[key] = { updatedAt: now, ...(allowEmpty ? { allowEmpty: true } : {}) };
        changed = true;
      }
    }
    if (changed) {
      pendingSyncMemoryByUser.set(activeUserId, cur);
    }
    return cur;
  },

  clearPendingSyncSlices(keys = []) {
    if (!activeUserId || !Array.isArray(keys) || keys.length === 0) return {};
    const cur = { ...this.getPendingSyncSlices() };
    let changed = false;
    for (const key of keys) {
      if (key && cur[key] !== undefined) {
        delete cur[key];
        changed = true;
      }
    }
    if (changed) {
      if (Object.keys(cur).length === 0) {
        pendingSyncMemoryByUser.delete(activeUserId);
        this.removeScopedMeta(PENDING_SYNC_META_KEY);
      } else {
        pendingSyncMemoryByUser.set(activeUserId, cur);
      }
    }
    return cur;
  },

  hasSensitiveLocalStorageData(uid = activeUserId) {
    if (!uid) return false;
    try {
      const scopedPrefix = `elaasar_u_${uid}_`;
      const allSensitiveKeys = [
        ...SCOPED_DATA_KEYS,
        STORAGE_KEYS.SECURITY_CONFIG,
        STORAGE_KEYS.SECURITY_SESSION,
        ...SENSITIVE_SCOPED_META_KEYS
      ];
      if (allSensitiveKeys.some((k) => localStorage.getItem(`${scopedPrefix}${k}`) !== null)) {
        return true;
      }
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && SENSITIVE_CLIENT_META_PREFIXES.some((prefix) => k.startsWith(prefix))) {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  },

  readLegacyClientMeta(clientId) {
    if (!clientId) return {};
    const out = {};
    try {
      const clientType = localStorage.getItem(`elaasar_client_type_${clientId}`);
      if (clientType) out.clientType = clientType;
      const settledAt = localStorage.getItem(`elaasar_client_settled_at_${clientId}`);
      if (settledAt) out.settledAt = settledAt;
      const excessDebt = localStorage.getItem(`elaasar_client_excess_debt_${clientId}`);
      if (excessDebt !== null && excessDebt !== '') out.excessDebt = Number(excessDebt) || 0;
      const excessDebtDate = localStorage.getItem(`elaasar_client_excess_debt_date_${clientId}`);
      if (excessDebtDate) out.excessDebtDate = excessDebtDate;
      const excessCredit = localStorage.getItem(`elaasar_client_excess_credit_${clientId}`);
      if (excessCredit !== null && excessCredit !== '') out.excessCredit = Number(excessCredit) || 0;
      const excessCreditDate = localStorage.getItem(`elaasar_client_excess_credit_date_${clientId}`);
      if (excessCreditDate) out.excessCreditDate = excessCreditDate;
      const commissionPercent = localStorage.getItem(`elaasar_client_commission_${clientId}`);
      if (commissionPercent !== null && commissionPercent !== '') out.commissionPercent = Number(commissionPercent);
      const commissionMode = localStorage.getItem(`elaasar_client_commission_mode_${clientId}`);
      if (commissionMode) out.commissionMode = commissionMode;
      const archiveClearedAt = localStorage.getItem(`elaasar_client_archive_cleared_${clientId}`);
      if (archiveClearedAt !== null && archiveClearedAt !== '') out.archiveClearedAt = Number(archiveClearedAt) || 0;
    } catch {
      // Ignore storage read errors
    }
    return out;
  },

  purgeSensitiveLocalStorage(uid = activeUserId) {
    if (!uid) return;
    try {
      const scopedPrefix = `elaasar_u_${uid}_`;
      const allSensitiveKeys = [
        ...SCOPED_DATA_KEYS,
        STORAGE_KEYS.SECURITY_CONFIG,
        STORAGE_KEYS.SECURITY_SESSION,
        ...SENSITIVE_SCOPED_META_KEYS
      ];
      allSensitiveKeys.forEach((baseKey) => {
        localStorage.removeItem(`${scopedPrefix}${baseKey}`);
      });

      const dynamicKeysToRemove = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (!k) continue;
        if (
          SENSITIVE_CLIENT_META_PREFIXES.some((prefix) => k.startsWith(prefix)) ||
          k.startsWith(`${scopedPrefix}elaasar_client_`)
        ) {
          dynamicKeysToRemove.push(k);
        }
      }
      dynamicKeysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.warn('Could not purge legacy localStorage keys:', e);
    }
  },

  getLedger() {
    try {
      const data = localStorage.getItem(getScopedStorageKey('elaasar_cash_inbound_items_v2'));
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveLedger() {
    return Boolean(activeUserId);
  },

  getDefaultInboundConfig() {
    return {
      commissionType: 'percentage',
      commissionRate: 0.5,
      commissionMode: 'deduct',
      targetAmount: 0
    };
  },

  getDefaultInboundSession() {
    const now = new Date();
    const dateKey = getLocalDateOnly(now);
    const formatArDate = (d) => d.toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const formatArTime = (d) => d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    return {
      items: [],
      config: this.getDefaultInboundConfig(),
      shiftSession: {
        isActive: true,
        shiftId: `shift-${dateKey}-${now.getTime()}`,
        businessDate: dateKey,
        businessDateLabel: formatArDate(now),
        startedAt: now.toISOString(),
        startedAtTimeStr: formatArTime(now)
      }
    };
  },

  getInboundArchive() {
    try {
      const raw = this.getScopedMeta('elaasar_cash_inbound_days_archive_v2');
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
      }
      if (activeUserId && localStorage.getItem('elaasar_legacy_migrated_uid') === activeUserId) {
        const legacy = localStorage.getItem('elaasar_cash_inbound_days_archive_v2');
        if (legacy) {
          const parsed = JSON.parse(legacy);
          if (Array.isArray(parsed)) return parsed.filter(Boolean);
        }
      }
      return [];
    } catch {
      return [];
    }
  },

  saveInboundArchive() {
    return Boolean(activeUserId);
  },

  getInboundSession() {
    const defaults = this.getDefaultInboundSession();
    try {
      const readField = (key, fallbackVal) => {
        const raw = this.getScopedMeta(key);
        if (raw !== null) return JSON.parse(raw);
        if (activeUserId && localStorage.getItem('elaasar_legacy_migrated_uid') === activeUserId) {
          const legacy = localStorage.getItem(key);
          if (legacy) return JSON.parse(legacy);
        }
        return fallbackVal;
      };
      const items = readField('elaasar_cash_inbound_items_v2', defaults.items);
      const config = readField('elaasar_cash_inbound_config_v2', defaults.config);
      const shiftSession = readField('elaasar_cash_inbound_shift_session_v2', defaults.shiftSession);
      return {
        items: Array.isArray(items) ? items : [],
        config: config && typeof config === 'object' ? { ...defaults.config, ...config } : defaults.config,
        shiftSession: shiftSession && typeof shiftSession === 'object' ? shiftSession : defaults.shiftSession
      };
    } catch {
      return defaults;
    }
  },

  saveInboundSession() {
    return Boolean(activeUserId);
  },

  exportFullBackup(clients, transactions, inventory, trash, shopWallets, clientArchives = [], purchases = [], treasury = null, instapayAccounts = [], dailyAudits = [], dailyOpeningBalances = [], suppliers = [], instantBalanceAccounts = [], extra = {}) {
    const backup = {
      version: '4.3',
      system: 'Elaasar Cash & Mobile Shop Management System',
      exportDate: new Date().toISOString(),
      clients,
      transactions,
      inventory: inventory || [],
      trash: trash || { wallets: [], clients: [], products: [] },
      shopWallets: shopWallets || [],
      clientArchives: clientArchives || [],
      purchases: purchases || [],
      treasury: treasury || EMPTY_TREASURY,
      instapayAccounts: instapayAccounts || [],
      instantBalanceAccounts: instantBalanceAccounts || [],
      ...(Array.isArray(extra?.bankAccountsList) ? { bankAccountsList: extra.bankAccountsList } : {}),
      ...(Array.isArray(extra?.salesInvoices) ? { salesInvoices: extra.salesInvoices } : {}),
      dailyAudits: dailyAudits || [],
      dailyOpeningBalances: dailyOpeningBalances || [],
      suppliers: suppliers || [],
      ...(Array.isArray(extra?.inboundArchive) ? { inboundArchive: extra.inboundArchive } : {}),
      ...(extra?.inboundSession && typeof extra.inboundSession === 'object' ? { inboundSession: extra.inboundSession } : {}),
      ...(extra?.securitySettings && typeof extra.securitySettings === 'object' ? { securitySettings: extra.securitySettings } : {}),
      ...(Array.isArray(extra?.dismissedArchiveIds) ? { dismissedArchiveIds: extra.dismissedArchiveIds } : {})
    };
    
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `elaasar-cash-inventory-backup-${getLocalDateOnly()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  },

  clearAll() {
    SCOPED_DATA_KEYS.forEach((baseKey) => {
      localStorage.removeItem(getScopedStorageKey(baseKey));
    });
    [
      'elaasar_cash_inbound_items_v2',
      'elaasar_cash_inbound_config_v2',
      'elaasar_cash_inbound_shift_session_v2',
      'elaasar_cash_inbound_days_archive_v2'
    ].forEach((k) => {
      localStorage.removeItem(getScopedStorageKey(k));
    });
    return {
      clients: [],
      transactions: [],
      inventory: [],
      shopWallets: [],
      trash: { wallets: [], clients: [], products: [] },
      clientArchives: [],
      purchases: [],
      salesInvoices: [],
      treasury: EMPTY_TREASURY,
      instapayAccounts: [],
      bankAccountsList: [],
      instantBalanceAccounts: [],
      dailyAudits: [],
      dailyOpeningBalances: [],
      suppliers: []
    };
  }
};

export function getPersistedNavValue(key, defaultValue, allowedValues = null) {
  try {
    const val = localStorage.getItem(key);
    if (val && (!allowedValues || allowedValues.includes(val))) return val;
  } catch {
    // ignore storage errors
  }
  return defaultValue;
}

export function setPersistedNavValue(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function removePersistedNavValue(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}
