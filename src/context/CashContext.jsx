import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  storage,
  EMPTY_TREASURY
} from '../utils/storage';
import { 
  calculateWalletStats, 
  getTodayString, 
  getLocalDateString,
  getCurrentMonthKey,
  formatCurrency,
  formatTimeArabic,
  formatDateArabic,
  cleanEgyptianPhone,
  cleanInstantAccountNumber,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  CLIENT_WALLET_TYPES,
  normalizeClientWalletType,
  getClientWalletTypeMeta,
  hasWalletLimit,
  cleanClientWalletNumber,
  isValidClientWalletNumber,
  getClientWalletNumberError,
  getPaymentMethodLabel,
  calculateClientCycleTotals,
  isNoCommissionInstantTx,
  resolveActiveEntityShiftMeta,
  createDailyShiftSession,
  closeDailyShiftSession,
  reopenClosedDailyShiftSession,
  findShopDuplicateWallet,
  findClientSameShiftDuplicateWallet,
  isWalletInSameClientShift,
  getShopWalletCostRate,
  INSTAPAY_SINGLE_TX_LIMIT,
  INSTAPAY_DAILY_TRANSFER_LIMIT,
  calculateInstapayServiceFee,
  calculateInstapayAccountStats,
  computeSalesInvoiceSettlement
} from '../utils/formatters';
import {
  isValidInstantType,
  getInstantProvider,
  getDefaultInstantType,
  creditInstantAccountBalance,
  rollbackInstantAccountPurchase,
  creditInstapayAccountBalance,
  rollbackInstapayAccountPurchase,
  debitAccountWithCostBasis,
  restoreAccountWithCostBasis,
  getInstantAccountTotalBalance,
  transferFawryMainToCardAirBalance,
  healInstantBalanceAccountsCostBasis
} from '../utils/instantBalance';
import { computeTotalSupplierDebt } from '../utils/supplierAccounting';
import {
  buildRegisteredClientPurchaseCredit,
  buildRegisteredClientDeletePatch,
  resolveClientLedgerSnapshot,
  reconcileCorruptedClientCycles
} from '../utils/purchaseClientCredit';
import { mergePurchaseItemIntoInventoryVariants } from '../utils/purchaseVariants';
import {
  sanitizeForFirestore,
  shouldApplyRemoteSlice,
  stableCanonicalStringify
} from '../utils/firestoreSanitizer';
import {
  buildOperationSignature,
  tryClaimOperation,
  createUniqueId
} from '../utils/operationGuard';
import {
  resolveRechargeCurrentSource,
  resolveRerouteTargetWallet,
  reconcileCrossShiftRechargeWallets,
  findLinkedSupplierPayWalletTx,
  applyRerouteToClientArchives,
  removeRechargeFromClientArchives
} from '../utils/rechargeReroute';
import {
  getClientShiftOperations,
  getSupplierShiftOperations,
  applyMoveClientClosedShift,
  applyMoveSupplierClosedShift,
  applyDeleteClientDailyShift,
  applyDeleteSupplierDailyShift,
  applyRemoveOperationFromClientClosings,
  applyRemoveOperationFromSupplierClosings,
  applyRerouteToClientClosings,
  rebaseInboundArchiveShift,
  normalizePinnedClientsOrder,
  toggleClientPinInList,
  moveClientOrderInList,
  compactShiftOpsSnapshot,
  boundEntityClosingsSize
} from '../utils/entityDetails';
import {
  DEFAULT_SECURITY_CONFIG,
  sanitizeSecurityConfig,
  hashPin,
  verifyPinHash,
  authenticateRoleGate,
  canAccessTab,
  canPerformRule,
  getRuleLabel
} from '../utils/securityPermissions';
import confetti from 'canvas-confetti';
import { useAuth } from './AuthContext';
import { realtime } from '../services/realtimeService';
import { 
  subscribeToUserStore,
  fetchUserStoreFromServer,
  saveUserStoreSlices,
  uploadAllUserStoreData,
  saveDailyCloudBackup,
  listDailyCloudBackups,
  loadDailyCloudBackup
} from '../firebase/firestoreService';
import {
  savePendingSlicesToVault,
  loadPendingSlicesFromVault,
  clearPendingSlicesFromVault
} from '../utils/offlineVault';

const CashContext = createContext();

function stampNewListRecords(prevArr, nextArr, actorMeta) {
  if (!Array.isArray(nextArr)) return nextArr;
  const prevIds = new Set((Array.isArray(prevArr) ? prevArr : []).map(item => item?.id).filter(Boolean));
  return nextArr.map(item => {
    if (!item || typeof item !== 'object') return item;
    const isNew = !item.id || !prevIds.has(item.id);
    if (!isNew) return item;
    if (!item.performedBy) {
      return {
        ...item,
        performedBy: actorMeta.performedBy,
        performedById: item.performedById || actorMeta.performedById,
        actorRole: item.actorRole || actorMeta.actorRole
      };
    }
    if (!item.actorRole || !item.performedById) {
      return {
        ...item,
        performedById: item.performedById || actorMeta.performedById,
        actorRole: item.actorRole || actorMeta.actorRole
      };
    }
    return item;
  });
}

function stampNewTreasuryRecords(prevTreasury, nextTreasury, actorMeta) {
  if (!nextTreasury || typeof nextTreasury !== 'object') return nextTreasury;
  const prevHist = Array.isArray(prevTreasury?.history) ? prevTreasury.history : [];
  const nextHist = Array.isArray(nextTreasury.history) ? nextTreasury.history : [];
  if (nextHist.length === 0) return nextTreasury;
  const stampedHist = stampNewListRecords(prevHist, nextHist, actorMeta);
  if (stampedHist === nextHist) return nextTreasury;
  return { ...nextTreasury, history: stampedHist };
}

function stampNewSupplierSubRecords(prevSuppliers, nextSuppliers, actorMeta) {
  if (!Array.isArray(nextSuppliers)) return nextSuppliers;
  const prevMap = new Map((Array.isArray(prevSuppliers) ? prevSuppliers : []).map(s => [s?.id, s]));
  return nextSuppliers.map(sup => {
    if (!sup || typeof sup !== 'object') return sup;
    const prevSup = prevMap.get(sup.id);
    const stampedTransfers = Array.isArray(sup.transfers)
      ? stampNewListRecords(prevSup?.transfers, sup.transfers, actorMeta)
      : sup.transfers;
    const stampedPayments = Array.isArray(sup.payments)
      ? stampNewListRecords(prevSup?.payments, sup.payments, actorMeta)
      : sup.payments;
    const baseSup = !prevSup && !sup.performedBy
      ? { ...sup, performedBy: actorMeta.performedBy, performedById: actorMeta.performedById, actorRole: actorMeta.actorRole }
      : sup;
    return {
      ...baseSup,
      ...(Array.isArray(stampedTransfers) ? { transfers: stampedTransfers } : {}),
      ...(Array.isArray(stampedPayments) ? { payments: stampedPayments } : {})
    };
  });
}

export function CashProvider({ children }) {
  const { currentUser, shopId, setSyncStatus } = useAuth();

  const actorMetaRef = useRef({
    performedBy: 'صاحب المحل',
    performedById: 'owner',
    actorRole: 'owner'
  });

  const [clients, setClients] = useState(() => storage.getClients());
  const [transactions, setTransactionsRaw] = useState(() => storage.getTransactions());
  const [inventory, setInventory] = useState(() => storage.getInventory());
  const [shopWallets, setShopWallets] = useState(() => {
    const loaded = storage.getShopWallets();
    return (loaded || []).map((w, idx) => ({
      ...w,
      isShopWallet: true,
      balance: w.balance !== undefined ? Number(w.balance) || 0 : (idx === 0 ? 30000 : idx === 1 ? 20000 : idx === 2 ? 15000 : 5000)
    }));
  });
  const [purchases, setPurchasesRaw] = useState(() => storage.getPurchases());
  const [salesInvoices, setSalesInvoices] = useState(() => storage.getSalesInvoices());
  const [salesInvoiceDraft, setSalesInvoiceDraft] = useState(null);
  const [purchaseDraft, setPurchaseDraft] = useState(null);
  const [treasury, setTreasuryRaw] = useState(() => storage.getTreasury());
  const [instapayAccounts, setInstapayAccounts] = useState(() => storage.getInstapayAccounts());
  const [bankAccountsList, setBankAccountsList] = useState(() => storage.getBankAccounts());
  const [instantBalanceAccounts, setInstantBalanceAccounts] = useState(() =>
    healInstantBalanceAccountsCostBasis(storage.getInstantBalanceAccounts())
  );
  const [dailyAudits, setDailyAuditsRaw] = useState(() => storage.getDailyAudits());
  const [dailyOpeningBalances, setDailyOpeningBalances] = useState(() => storage.getDailyOpeningBalances());
  const [suppliers, setSuppliersRaw] = useState(() => storage.getSuppliers());
  const [inboundArchive, setInboundArchive] = useState(() => storage.getInboundArchive());
  const [inboundSession, setInboundSession] = useState(() => storage.getInboundSession());

  // Actor-aware setters: automatically stamp newly created live operations with active cashier or owner
  const setTransactions = (updater) => {
    setTransactionsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return stampNewListRecords(prev, next, actorMetaRef.current);
    });
  };
  const setPurchases = (updater) => {
    setPurchasesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return stampNewListRecords(prev, next, actorMetaRef.current);
    });
  };
  const setTreasury = (updater) => {
    setTreasuryRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return stampNewTreasuryRecords(prev, next, actorMetaRef.current);
    });
  };
  const setDailyAudits = (updater) => {
    setDailyAuditsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return stampNewListRecords(prev, next, actorMetaRef.current);
    });
  };
  const setSuppliers = (updater) => {
    setSuppliersRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return stampNewSupplierSubRecords(prev, next, actorMetaRef.current);
    });
  };
  const recentOpGuardRef = useRef(new Map());
  const claimUniqueOperation = (kind, parts = [], windowMs) => {
    const sig = buildOperationSignature(kind, parts);
    const allowed = tryClaimOperation(recentOpGuardRef.current, sig, Date.now(), windowMs);
    if (!allowed) {
      showToast('تم تسجيل هذه العملية بالفعل — تم منع التكرار', 'info');
    }
    return allowed;
  };
  const [theme, setTheme] = useState(() => storage.getTheme());
  const [securityConfig, setSecurityConfig] = useState(() =>
    sanitizeSecurityConfig(storage.getSecurityConfig() || DEFAULT_SECURITY_CONFIG)
  );
  const [securitySession, setSecuritySession] = useState(() => storage.getSecuritySession());
  const [isRoleVerified, setIsRoleVerified] = useState(() =>
    currentUser?.uid ? storage.getRoleGateVerified() : false
  );
  const [pinModalState, setPinModalState] = useState({
    isOpen: false,
    mode: 'unlock', // 'unlock' | 'setup_and_lock'
    pendingCashier: null,
    reason: ''
  });

  // ✅ Per-user data isolation: reload all state from scoped storage when user switches
  // This fires AFTER AuthContext sets the active scope, so storage.getX() returns the
  // correct user's data. Without this, switching accounts would show the previous user's data.
  useEffect(() => {
    if (!currentUser?.uid) return;
    // Storage scope is already set by AuthContext before this fires
    setClients(storage.getClients());
    setTransactionsRaw(storage.getTransactions());
    setInventory(storage.getInventory());
    setShopWallets((storage.getShopWallets() || []).map((w, idx) => ({
      ...w,
      isShopWallet: true,
      balance: w.balance !== undefined ? Number(w.balance) || 0 : (idx === 0 ? 30000 : idx === 1 ? 20000 : idx === 2 ? 15000 : 5000)
    })));
    setPurchasesRaw(storage.getPurchases());
    setTreasuryRaw(storage.getTreasury());
    setInstapayAccounts(storage.getInstapayAccounts());
    setBankAccountsList(storage.getBankAccounts());
    setInstantBalanceAccounts(healInstantBalanceAccountsCostBasis(storage.getInstantBalanceAccounts()));
    setDailyAuditsRaw(storage.getDailyAudits());
    setDailyOpeningBalances(storage.getDailyOpeningBalances());
    setSuppliersRaw(storage.getSuppliers());
    setInboundArchive(storage.getInboundArchive());
    setInboundSession(storage.getInboundSession());
    setSecurityConfig(sanitizeSecurityConfig(storage.getSecurityConfig() || DEFAULT_SECURITY_CONFIG));
    setSecuritySession(storage.getSecuritySession());
    setIsRoleVerified(storage.getRoleGateVerified());
    setPendingSyncCount(Object.keys(storage.getPendingSyncSlices()).length);
    setSyncError(null);
    retryAttemptRef.current = 0;
    setCloudBackups([]);
    setLastAutoBackupAt(null);
    cloudBackupsFetchedRef.current = false;
    lastAutoBackupSigByDayRef.current = {};
  }, [currentUser?.uid]);
  const [selectedDate, setSelectedDate] = useState(getTodayString());
  const [toast, setToast] = useState(null);
  const [backendStatus, setBackendStatus] = useState('disconnected'); // 'connected' | 'connecting' | 'disconnected'
  const cloudHydratedRef = useRef(false);
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const lastSyncedJsonRef = useRef({});
  const lastDispatchedJsonRef = useRef({});
  const latestSlicesRef = useRef({});
  const latestSerializedBySliceRef = useRef({});
  const pendingServerCommitsRef = useRef(0);
  const snapshotPendingWritesRef = useRef(false);
  const legacyStoragePurgedRef = useRef(false);
  const retryTimerRef = useRef(null);
  const retryAttemptRef = useRef(0);
  const flushPendingSyncRef = useRef(null);
  const [syncRetryTick, setSyncRetryTick] = useState(0);
  const listenerErrorRef = useRef(false);
  const listenerRetryTimerRef = useRef(null);
  const listenerRetryAttemptRef = useRef(0);
  const [listenerRestartTick, setListenerRestartTick] = useState(0);
  const vaultRestoredUpdatedAtRef = useRef({});
  const serverSyncedOnceRef = useRef(false);
  const vaultWaitTimerRef = useRef(null);
  const applyRemoteSnapshotRef = useRef(null);
  const lastServerPullAtRef = useRef(0);
  const serverPullInFlightRef = useRef(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(() =>
    Object.keys(storage.getPendingSyncSlices()).length
  );
  const [syncError, setSyncError] = useState(null);
  const [cloudBackups, setCloudBackups] = useState([]);
  const [cloudBackupsLoading, setCloudBackupsLoading] = useState(false);
  const [lastAutoBackupAt, setLastAutoBackupAt] = useState(null);
  const autoBackupInFlightRef = useRef(false);
  const lastAutoBackupSigByDayRef = useRef({});
  const cloudBackupsFetchedRef = useRef(false);
  const autoLinkedSupplierTransfersRef = useRef(new Set());

  // Connect to local Node.js WebSocket backend ONLY when no Firebase account is active
  // (Prevents local server db.json from leaking one email's data into another email)
  useEffect(() => {
    if (currentUser?.uid) {
      setBackendStatus('disconnected');
      return;
    }

    realtime.connect();

    const unsubStatus = realtime.onStatusChange((status) => {
      setBackendStatus(status);
      if (status === 'connected') {
        setSyncStatus('live');
      }
    });

    const unsubMessage = realtime.onMessage((msg) => {
      const { type, payload } = msg;

      if (type === 'INITIAL_STATE' && payload) {
        if (Array.isArray(payload.clients) && payload.clients.length > 0) {
          setClients(payload.clients);
        }
        if (Array.isArray(payload.transactions) && payload.transactions.length > 0) {
          setTransactionsRaw(payload.transactions);
        }
        if (Array.isArray(payload.inventory) && payload.inventory.length > 0) {
          setInventory(payload.inventory);
        }
      }

      if (type === 'DATABASE_UPDATED' && payload) {
        if (payload.clients) setClients(payload.clients);
        if (payload.transactions) setTransactionsRaw(payload.transactions);
        if (payload.inventory) setInventory(payload.inventory);
      }

      if (type === 'CLIENT_UPDATED' && payload) {
        setClients(prev => {
          const idx = prev.findIndex(c => c.id === payload.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], ...payload };
            return next;
          }
          return [payload, ...prev];
        });
      }

      if (type === 'CLIENT_DELETED' && payload) {
        setClients(prev => prev.filter(c => c.id !== payload.id));
      }

      if (type === 'TRANSACTION_ADDED' && payload) {
        setTransactionsRaw(prev => {
          if (prev.some(t => t.id === payload.id)) return prev;
          return [payload, ...prev];
        });
      }

      if (type === 'TRANSACTION_DELETED' && payload) {
        setTransactionsRaw(prev => prev.filter(t => t.id !== payload.id));
      }

      if (type === 'PRODUCT_UPDATED' && payload) {
        setInventory(prev => {
          const idx = prev.findIndex(p => p.id === payload.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = { ...next[idx], ...payload };
            return next;
          }
          return [payload, ...prev];
        });
      }

      if (type === 'PRODUCT_DELETED' && payload) {
        setInventory(prev => prev.filter(p => p.id !== payload.id));
      }
    });

    return () => {
      unsubStatus();
      unsubMessage();
    };
  }, [currentUser?.uid]);

  // Real-time Per-User Firestore Subscriptions (strictly isolated under users/{uid}/store)
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid) {
      cloudHydratedRef.current = false;
      setCloudHydrated(false);
      lastSyncedJsonRef.current = {};
      lastDispatchedJsonRef.current = {};
      latestSerializedBySliceRef.current = {};
      listenerErrorRef.current = false;
      return;
    }

    cloudHydratedRef.current = false;
    setCloudHydrated(false);
    lastSyncedJsonRef.current = {};
    lastDispatchedJsonRef.current = {};
    latestSerializedBySliceRef.current = {};
    pendingServerCommitsRef.current = 0;
    snapshotPendingWritesRef.current = false;
    legacyStoragePurgedRef.current = false;
    listenerErrorRef.current = false;
    vaultRestoredUpdatedAtRef.current = {};
    serverSyncedOnceRef.current = false;
    if (vaultWaitTimerRef.current) {
      clearTimeout(vaultWaitTimerRef.current);
      vaultWaitTimerRef.current = null;
    }
    applyRemoteSnapshotRef.current = null;
    lastServerPullAtRef.current = 0;
    setSyncError(null);
    setSyncStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'syncing');

    let disposed = false;
    let unsub = () => {};

    const startSubscription = async () => {
      // Restore any encrypted offline/un-ACKed edits from IndexedDB BEFORE subscribing
      const vaultPending = await loadPendingSlicesFromVault(uid);
      if (disposed) return;

      const restoreSetters = {
        clients: setClients,
        transactions: setTransactionsRaw,
        inventory: setInventory,
        shopWallets: (list) => setShopWallets((list || []).map(w => ({ ...w, isShopWallet: true }))),
        purchases: setPurchasesRaw,
        salesInvoices: setSalesInvoices,
        treasury: setTreasuryRaw,
        instapayAccounts: setInstapayAccounts,
        bankAccountsList: setBankAccountsList,
        instantBalanceAccounts: setInstantBalanceAccounts,
        dailyAudits: setDailyAuditsRaw,
        dailyOpeningBalances: setDailyOpeningBalances,
        clientArchives: setClientArchivesRaw,
        dismissedArchiveIds: (arr) => setDismissedArchiveIds(new Set(arr || [])),
        trash: setTrash,
        suppliers: setSuppliersRaw,
        inboundArchive: setInboundArchive,
        inboundSession: setInboundSession,
        securitySettings: (val) => setSecurityConfig(sanitizeSecurityConfig(val))
      };

      const restoredEntries = [];
      for (const [key, entry] of Object.entries(vaultPending || {})) {
        if (!entry || entry.value === undefined) continue;
        const setter = restoreSetters[key];
        if (setter) {
          setter(entry.value);
          latestSlicesRef.current[key] = entry.value;
          vaultRestoredUpdatedAtRef.current[key] = Number(entry.updatedAt) || 0;
          try {
            latestSerializedBySliceRef.current[key] = stableCanonicalStringify(entry.value);
          } catch {}
          restoredEntries.push({ key, allowEmpty: Boolean(entry.allowEmpty) });
        }
      }
      if (restoredEntries.length > 0) {
        const nextP = storage.markPendingSyncSlices(restoredEntries);
        setPendingSyncCount(Object.keys(nextP).length);
      }

      const processRemoteSnapshot = (storeMap, snapshotMeta = {}) => {
          const hasPendingWrites = Boolean(
            typeof snapshotMeta === 'boolean' ? snapshotMeta : snapshotMeta?.hasPendingWrites
          );
          const fromCache = Boolean(typeof snapshotMeta === 'object' && snapshotMeta?.fromCache);
          const forceAcceptServer = Boolean(typeof snapshotMeta === 'object' && snapshotMeta?.forceAcceptServer);
          const sliceUpdatedAtByKey =
            (typeof snapshotMeta === 'object' && snapshotMeta?.sliceUpdatedAtByKey) || {};
          snapshotPendingWritesRef.current = hasPendingWrites;
          const pendingMap = storage.getPendingSyncSlices();

          const applyCloudSlice = (key, rawVal, setter, normalize) => {
            const finalVal = normalize ? normalize(rawVal) : rawVal;
            let serialized = '';
            try {
              serialized = stableCanonicalStringify(finalVal);
            } catch {
              return;
            }

            const localVal = latestSlicesRef.current[key];
            let localSerialized = '';
            try {
              localSerialized = stableCanonicalStringify(localVal);
            } catch {
              localSerialized = '';
            }

            // Explicit user-confirmed pull OR stale un-edited vault snapshot retired by strictly newer server data
            const vaultTs = Number(vaultRestoredUpdatedAtRef.current[key]) || 0;
            const remoteTs = Number(sliceUpdatedAtByKey[key]) || 0;
            if (
              forceAcceptServer ||
              (
                pendingMap[key] &&
                !hasPendingWrites &&
                !fromCache &&
                vaultTs > 0 &&
                remoteTs > vaultTs + 2000 &&
                (!lastDispatchedJsonRef.current[key] || lastDispatchedJsonRef.current[key] === localSerialized)
              )
            ) {
              storage.clearPendingSyncSlices([key]);
              clearPendingSlicesFromVault(uid, [key]);
              delete pendingMap[key];
              delete vaultRestoredUpdatedAtRef.current[key];
            }

            // If this client had a pending change that is already confirmed on server (not only queued locally)
            if (pendingMap[key] && localSerialized && localSerialized === serialized && !hasPendingWrites) {
              storage.clearPendingSyncSlices([key]);
              clearPendingSlicesFromVault(uid, [key]);
              delete pendingMap[key];
              delete vaultRestoredUpdatedAtRef.current[key];
            }

            const isEmptyArrayLocallyVsNonEmptyRemote =
              Array.isArray(localVal) &&
              localVal.length === 0 &&
              Array.isArray(finalVal) &&
              finalVal.length > 0;
            const hasPendingInStore =
              !forceAcceptServer &&
              Boolean(pendingMap[key]) &&
              (!isEmptyArrayLocallyVsNonEmptyRemote || Boolean(pendingMap[key]?.allowEmpty));
            const hasUndispatchedLocalEdit =
              !forceAcceptServer &&
              Boolean(
                cloudHydratedRef.current &&
                latestSerializedBySliceRef.current[key] &&
                latestSerializedBySliceRef.current[key] !== lastDispatchedJsonRef.current[key]
              );
            const hasPendingLocalSync = hasPendingInStore || hasUndispatchedLocalEdit;

            if (!shouldApplyRemoteSlice({
              isHydrated: cloudHydratedRef.current,
              cloudSerialized: serialized,
              lastSyncedSerialized: lastSyncedJsonRef.current[key],
              hasPendingLocalSync
            })) {
              // Preserve Firestore baseline JSON so auto-sync detects the local diff and uploads it immediately
              if (hasPendingLocalSync) {
                lastSyncedJsonRef.current[key] = serialized;
              }
              return;
            }
            lastSyncedJsonRef.current[key] = serialized;
            lastDispatchedJsonRef.current[key] = serialized;
            latestSerializedBySliceRef.current[key] = serialized;
            setter(finalVal);
          };

          const sliceBindings = [
            ['clients', Array.isArray(storeMap.clients), storeMap.clients, setClients],
            ['transactions', Array.isArray(storeMap.transactions), storeMap.transactions, setTransactionsRaw],
            ['inventory', Array.isArray(storeMap.inventory), storeMap.inventory, setInventory],
            [
              'shopWallets',
              Array.isArray(storeMap.shopWallets),
              storeMap.shopWallets,
              setShopWallets,
              (list) => list.map(w => ({ ...w, isShopWallet: true }))
            ],
            ['purchases', Array.isArray(storeMap.purchases), storeMap.purchases, setPurchasesRaw],
            ['salesInvoices', Array.isArray(storeMap.salesInvoices), storeMap.salesInvoices, setSalesInvoices],
            ['treasury', Boolean(storeMap.treasury && typeof storeMap.treasury === 'object'), storeMap.treasury, setTreasuryRaw],
            ['instapayAccounts', Array.isArray(storeMap.instapayAccounts), storeMap.instapayAccounts, setInstapayAccounts],
            ['bankAccountsList', Array.isArray(storeMap.bankAccountsList), storeMap.bankAccountsList, setBankAccountsList],
            ['instantBalanceAccounts', Array.isArray(storeMap.instantBalanceAccounts), storeMap.instantBalanceAccounts, setInstantBalanceAccounts, healInstantBalanceAccountsCostBasis],
            ['dailyAudits', Array.isArray(storeMap.dailyAudits), storeMap.dailyAudits, setDailyAuditsRaw],
            ['dailyOpeningBalances', Array.isArray(storeMap.dailyOpeningBalances), storeMap.dailyOpeningBalances, setDailyOpeningBalances],
            ['clientArchives', Array.isArray(storeMap.clientArchives), storeMap.clientArchives, setClientArchivesRaw],
            [
              'dismissedArchiveIds',
              Array.isArray(storeMap.dismissedArchiveIds),
              storeMap.dismissedArchiveIds,
              (arr) => setDismissedArchiveIds(new Set(arr))
            ],
            ['trash', Boolean(storeMap.trash && typeof storeMap.trash === 'object'), storeMap.trash, setTrash],
            ['suppliers', Array.isArray(storeMap.suppliers), storeMap.suppliers, setSuppliersRaw],
            ['inboundArchive', Array.isArray(storeMap.inboundArchive), storeMap.inboundArchive, setInboundArchive],
            [
              'inboundSession',
              Boolean(storeMap.inboundSession && typeof storeMap.inboundSession === 'object'),
              storeMap.inboundSession,
              setInboundSession,
              (val) => {
                const def = storage.getDefaultInboundSession();
                return {
                  items: Array.isArray(val?.items) ? val.items : [],
                  config: val?.config && typeof val.config === 'object' ? { ...def.config, ...val.config } : def.config,
                  shiftSession: val?.shiftSession && typeof val.shiftSession === 'object' ? val.shiftSession : def.shiftSession
                };
              }
            ],
            [
              'securitySettings',
              Boolean(storeMap.securitySettings && typeof storeMap.securitySettings === 'object'),
              storeMap.securitySettings,
              setSecurityConfig,
              sanitizeSecurityConfig
            ]
          ];

          for (const [key, isValid, rawVal, setter, normalize] of sliceBindings) {
            if (isValid) {
              applyCloudSlice(key, rawVal, setter, normalize);
            }
          }

          listenerErrorRef.current = false;
          listenerRetryAttemptRef.current = 0;
          if (listenerRetryTimerRef.current) {
            clearTimeout(listenerRetryTimerRef.current);
            listenerRetryTimerRef.current = null;
          }
          cloudHydratedRef.current = true;
          setCloudHydrated(true);
          const remainingPending = Object.keys(storage.getPendingSyncSlices()).length;
          setPendingSyncCount(remainingPending);
          const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          if (remainingPending > 0 || hasPendingWrites || pendingServerCommitsRef.current > 0) {
            setSyncStatus(isOffline ? 'offline' : 'syncing');
          } else {
            setSyncError(null);
            setSyncStatus('live');
          }
          if (!fromCache && !hasPendingWrites) {
            lastServerPullAtRef.current = Date.now();
          }
          if (!fromCache && !serverSyncedOnceRef.current) {
            serverSyncedOnceRef.current = true;
            if (vaultWaitTimerRef.current) {
              clearTimeout(vaultWaitTimerRef.current);
              vaultWaitTimerRef.current = null;
            }
            if (Object.keys(vaultRestoredUpdatedAtRef.current).length > 0) {
              setSyncRetryTick(t => t + 1);
            }
          }

          // Safe one-time cleanup of old plaintext sensitive localStorage keys AFTER server confirmation:
          // Only runs when no pending local edits exist and server has confirmed everything synced.
          if (
            !legacyStoragePurgedRef.current &&
            !hasPendingWrites &&
            remainingPending === 0 &&
            pendingServerCommitsRef.current === 0 &&
            storage.hasSensitiveLocalStorageData(uid)
          ) {
            // Preserve any legacy per-client metadata fields onto Firestore client records first
            const currentClients = Array.isArray(latestSlicesRef.current.clients)
              ? latestSlicesRef.current.clients
              : [];
            let hasLegacyClientUpdates = false;
            const migratedClients = currentClients.map((c) => {
              if (!c?.id) return c;
              const legacy = storage.readLegacyClientMeta(c.id);
              const patch = {};
              if (legacy.clientType && !c.clientType) patch.clientType = legacy.clientType;
              if (legacy.settledAt && !c.settledAt) patch.settledAt = legacy.settledAt;
              if (legacy.excessDebt !== undefined && c.excessDebt === undefined) patch.excessDebt = legacy.excessDebt;
              if (legacy.excessDebtDate && !c.excessDebtDate) patch.excessDebtDate = legacy.excessDebtDate;
              if (legacy.excessCredit !== undefined && c.excessCredit === undefined) patch.excessCredit = legacy.excessCredit;
              if (legacy.excessCreditDate && !c.excessCreditDate) patch.excessCreditDate = legacy.excessCreditDate;
              if (legacy.commissionPercent !== undefined && c.commissionPercent === undefined) patch.commissionPercent = legacy.commissionPercent;
              if (legacy.commissionMode && !c.commissionMode) patch.commissionMode = legacy.commissionMode;
              if (legacy.archiveClearedAt && !c.archiveClearedAt) patch.archiveClearedAt = legacy.archiveClearedAt;
              if (Object.keys(patch).length > 0) {
                hasLegacyClientUpdates = true;
                return { ...c, ...patch };
              }
              return c;
            });

            if (hasLegacyClientUpdates) {
              setClients(migratedClients);
            } else {
              legacyStoragePurgedRef.current = true;
              storage.purgeSensitiveLocalStorage(uid);
            }
          }
      };

      applyRemoteSnapshotRef.current = processRemoteSnapshot;

      unsub = subscribeToUserStore(
        uid,
        processRemoteSnapshot,
        (err) => {
          // Still allow local work if Firestore API is disabled or offline, and auto-resubscribe with backoff
          cloudHydratedRef.current = true;
          setCloudHydrated(true);
          listenerErrorRef.current = true;
          setSyncError(err?.code || err?.message || 'تعذر الاتصال بالسحابة');
          setSyncStatus('offline');

          if (!disposed && !listenerRetryTimerRef.current) {
            const delays = [4000, 8000, 15000, 30000];
            const delayMs = delays[Math.min(listenerRetryAttemptRef.current, delays.length - 1)];
            listenerRetryAttemptRef.current += 1;
            listenerRetryTimerRef.current = setTimeout(() => {
              listenerRetryTimerRef.current = null;
              if (!disposed) {
                setListenerRestartTick(t => t + 1);
              }
            }, delayMs);
          }
        }
      );
    };

    startSubscription();

    return () => {
      disposed = true;
      if (listenerRetryTimerRef.current) {
        clearTimeout(listenerRetryTimerRef.current);
        listenerRetryTimerRef.current = null;
      }
      if (vaultWaitTimerRef.current) {
        clearTimeout(vaultWaitTimerRef.current);
        vaultWaitTimerRef.current = null;
      }
      unsub();
    };
  }, [currentUser?.uid, listenerRestartTick]);

  const uploadToCloud = async () => {
    if (!requirePermission('allowBackupAndCloud', 'رفع البيانات للسحابة')) return;
    if (!currentUser?.uid) throw new Error('لم يتم تسجيل الدخول');
    await uploadAllUserStoreData(currentUser.uid, {
      clients,
      transactions,
      inventory,
      shopWallets,
      purchases,
      salesInvoices,
      treasury,
      instapayAccounts,
      bankAccountsList,
      instantBalanceAccounts,
      dailyAudits,
      dailyOpeningBalances,
      clientArchives,
      dismissedArchiveIds: Array.from(dismissedArchiveIds || []),
      trash,
      suppliers,
      inboundArchive,
      inboundSession,
      securitySettings: securityConfig,
      inboundLedger: inboundSession?.items || storage.getLedger()
    });
    const pendingKeys = Object.keys(storage.getPendingSyncSlices());
    if (pendingKeys.length > 0) {
      storage.clearPendingSyncSlices(pendingKeys);
    }
    await clearPendingSlicesFromVault(currentUser.uid, Object.keys(latestSlicesRef.current));
    pendingServerCommitsRef.current = 0;
    setPendingSyncCount(0);
    setSyncError(null);
    setSyncStatus('live');
  };
  
  // Custom interactive Confirmation & Alert Popup State
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    details: '',
    type: 'danger', // 'danger' | 'warning' | 'info' | 'success'
    confirmText: 'تأكيد',
    cancelText: 'إلغاء',
    resolve: null
  });

  // Active modals state
  const [activeModal, setActiveModalState] = useState(null); // 'transfer', 'addClient', 'addWallet', 'editLimit', 'receipt', 'backup', 'addProduct', 'sellProduct', 'restockProduct'
  const [modalData, setModalData] = useState(null);

  const isCashierMode = Boolean(securitySession?.isCashierMode && securityConfig?.ownerPinHash);
  const isOwnerMode = !isCashierMode;
  const activeActorName = isCashierMode
    ? (securitySession?.activeCashierName || 'موظف')
    : (currentUser?.displayName || 'صاحب المحل');

  actorMetaRef.current = {
    performedBy: activeActorName,
    performedById: isCashierMode ? (securitySession?.activeCashierId || 'cashier') : (currentUser?.uid || 'owner'),
    actorRole: isCashierMode ? 'cashier' : 'owner'
  };

  const hasPermission = (ruleId) => canPerformRule(ruleId, isCashierMode, securityConfig);
  const hasTabAccess = (tabId) => canAccessTab(tabId, isCashierMode, securityConfig);

  const requirePermission = (ruleId, customLabel = null) => {
    if (hasPermission(ruleId)) return true;
    const label = customLabel || getRuleLabel(ruleId);
    showToast(`🔒 غير مسموح في وضع الموظف: ${label}`, 'warning');
    return false;
  };

  const MODAL_PERMISSION_MAP = {
    transfer: 'allowNewTransfer',
    rechargeWallet: 'allowNewTransfer',
    addClient: 'allowAddClient',
    addWallet: 'allowAddClient',
    editLimit: 'allowEdit',
    sellProduct: 'allowProductSale',
    restockProduct: 'allowPurchasesAndSuppliers',
    addPurchase: 'allowPurchasesAndSuppliers',
    addCashLiquidity: 'allowPurchasesAndSuppliers',
    supplierPayment: 'allowPurchasesAndSuppliers',
    adjustCapital: 'allowManageWalletsAndTreasury',
    addInstapayAccount: 'allowManageWalletsAndTreasury',
    editInstapayAccount: 'allowManageWalletsAndTreasury',
    addBankAccount: 'allowManageWalletsAndTreasury',
    editBankAccount: 'allowManageWalletsAndTreasury',
    addInstantBalance: 'allowManageWalletsAndTreasury',
    editInstantBalance: 'allowManageWalletsAndTreasury',
    backup: 'allowBackupAndCloud',
    cloudSync: 'allowBackupAndCloud',
    clientPayment: 'allowClientPayment',
    dailyAudit: 'allowDailyAudit',
    recordOpeningCapital: 'allowDailyAudit'
  };

  const setActiveModal = (nextModal) => {
    if (!nextModal) {
      setActiveModalState(null);
      return;
    }
    const requiredRule = MODAL_PERMISSION_MAP[nextModal];
    if (requiredRule && !requirePermission(requiredRule)) {
      return;
    }
    if (nextModal === 'addProduct') {
      const isEditExisting = Boolean(modalData?.id && !modalData?.initialShopWallet);
      if (isEditExisting && !requirePermission('allowEdit', 'تعديل بيانات الصنف')) return;
      if (!isEditExisting && !requirePermission('allowPurchasesAndSuppliers', 'إضافة صنف جديد للمخزون')) return;
    }
    setActiveModalState(nextModal);
  };

  const updateSecurityConfig = (updater) => {
    if (isCashierMode) {
      showToast('🔒 تعديل الصلاحيات متاح للمدير فقط بعد فتح القفل بالرمز السري', 'warning');
      return false;
    }
    setSecurityConfig(prev => {
      const rawNext = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      const sanitized = sanitizeSecurityConfig(rawNext);
      if (sanitized.ownerPinHash && !prev?.ownerPinHash) {
        // Keep the current Manager session inside the app right after setting the PIN for the first time
        storage.setRoleGateVerified(true);
        setIsRoleVerified(true);
      }
      return sanitized;
    });
    return true;
  };

  const openPinUnlockModal = (reason = '') => {
    setPinModalState({
      isOpen: true,
      mode: 'unlock',
      pendingCashier: null,
      reason: reason || ''
    });
  };

  const lockToCashierMode = (cashierObj = null) => {
    const chosenCashier = cashierObj || securityConfig.cashiers?.[0] || null;
    if (!chosenCashier) {
      showToast('أضف موظفاً واحداً على الأقل من صفحة «التحكم والصلاحيات» قبل تفعيل وضع الموظف', 'warning');
      return false;
    }
    if (!securityConfig.ownerPinHash) {
      setPinModalState({
        isOpen: true,
        mode: 'setup_and_lock',
        pendingCashier: chosenCashier,
        reason: 'قم بإنشاء رمز أمان للمدير (PIN) أولاً لتأمين الرجوع من وضع الموظف'
      });
      return false;
    }
    setSecuritySession({
      isCashierMode: true,
      activeCashierId: chosenCashier.id,
      activeCashierName: chosenCashier.name
    });
    storage.setRoleGateVerified(true);
    setIsRoleVerified(true);
    setActiveModalState(null);
    showToast(`🔒 تم تفعيل وضع الموظف (${chosenCashier.name})`, 'info');
    return true;
  };

  const setupOwnerPinAndLock = (newPin, cashierObj = null) => {
    const cleanPin = String(newPin || '').trim();
    if (cleanPin.length < 4) {
      return { ok: false, error: 'يجب أن يتكون الرمز السري من 4 أرقام على الأقل' };
    }
    const pinHash = hashPin(cleanPin);
    const chosen = cashierObj || pinModalState.pendingCashier || securityConfig.cashiers?.[0] || null;
    setSecurityConfig(prev => sanitizeSecurityConfig({ ...prev, ownerPinHash: pinHash }));
    if (chosen) {
      setSecuritySession({
        isCashierMode: true,
        activeCashierId: chosen.id,
        activeCashierName: chosen.name
      });
      showToast(`🔒 تم حفظ رمز المدير وتفعيل وضع الموظف (${chosen.name})`, 'success');
    } else {
      showToast('🔓 تم حفظ رمز المدير بنجاح', 'success');
    }
    storage.setRoleGateVerified(true);
    setIsRoleVerified(true);
    setPinModalState({ isOpen: false, mode: 'unlock', pendingCashier: null, reason: '' });
    setActiveModalState(null);
    return { ok: true };
  };

  const unlockOwnerMode = (enteredPin) => {
    const cleanPin = String(enteredPin || '').trim();
    if (!securityConfig.ownerPinHash) {
      setSecuritySession(prev => ({ ...prev, isCashierMode: false }));
      storage.setRoleGateVerified(true);
      setIsRoleVerified(true);
      setPinModalState({ isOpen: false, mode: 'unlock', pendingCashier: null, reason: '' });
      return { ok: true };
    }
    if (!verifyPinHash(cleanPin, securityConfig.ownerPinHash)) {
      return { ok: false, error: 'الرمز السري غير صحيح، حاول مرة أخرى' };
    }
    setSecuritySession(prev => ({ ...prev, isCashierMode: false }));
    storage.setRoleGateVerified(true);
    setIsRoleVerified(true);
    setPinModalState({ isOpen: false, mode: 'unlock', pendingCashier: null, reason: '' });
    showToast('🔓 تم فتح وضع المدير بكامل الصلاحيات', 'success');
    return { ok: true };
  };

  const switchCashierProfile = (cashierObj, enteredCashierPin = '') => {
    if (!cashierObj) return { ok: false, error: 'اختر اسم الموظف' };
    if (cashierObj.pinHash && !verifyPinHash(enteredCashierPin, cashierObj.pinHash)) {
      return { ok: false, error: 'الرمز السري الخاص بالموظف غير صحيح' };
    }
    setSecuritySession({
      isCashierMode: true,
      activeCashierId: cashierObj.id,
      activeCashierName: cashierObj.name
    });
    storage.setRoleGateVerified(true);
    setIsRoleVerified(true);
    showToast(`تم تسجيل شفت الموظف: ${cashierObj.name}`, 'info');
    return { ok: true };
  };

  const completeRoleGateLogin = ({
    role = 'owner',
    pin = '',
    confirmPin = '',
    cashierId = 'auto',
    allowSkipInitialOwnerSetup = false
  } = {}) => {
    const res = authenticateRoleGate({
      role,
      pin,
      confirmPin,
      cashierId,
      allowSkipInitialOwnerSetup,
      securityConfig
    });
    if (!res.ok) return res;

    if (res.setupOwnerPinHash) {
      setSecurityConfig(prev => sanitizeSecurityConfig({ ...prev, ownerPinHash: res.setupOwnerPinHash }));
    }

    if (res.isCashierMode && res.cashier) {
      setSecuritySession({
        isCashierMode: true,
        activeCashierId: res.cashier.id,
        activeCashierName: res.cashier.name
      });
      showToast(`🔒 تم الدخول بوضع الموظف (${res.cashier.name})`, 'info');
    } else {
      setSecuritySession(prev => ({ ...prev, isCashierMode: false }));
      showToast(
        res.setupOwnerPinHash
          ? '🔓 تم تعيين رمز المدير والدخول بكامل الصلاحيات'
          : '🔓 أهلاً بك أيها المدير — الصلاحيات الكاملة مفعّلة',
        'success'
      );
    }

    storage.setRoleGateVerified(true);
    setIsRoleVerified(true);
    setActiveModalState(null);
    return { ok: true, isCashierMode: res.isCashierMode, cashier: res.cashier || null };
  };

  const lockToRoleGate = () => {
    if (!securityConfig?.ownerPinHash) {
      showToast('قم بتعيين رمز أمان المدير (PIN) أولاً لتفعيل شاشة التحقق', 'info');
      return false;
    }
    storage.setRoleGateVerified(false);
    setIsRoleVerified(false);
    setActiveModalState(null);
    return true;
  };

  // Trash & Recycle Bin State
  const [trash, setTrash] = useState(() => storage.getTrash());

  // Client Accounts Archive State (أرشيف حسابات العملاء والتسويات المقفلة)
  const [clientArchives, setClientArchivesRaw] = useState(() => storage.getClientArchives());
  const setClientArchives = (updater) => {
    setClientArchivesRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return stampNewListRecords(prev, next, actorMetaRef.current);
    });
  };

  // Dismissed Archive IDs (سجلات الأرشيف التي تم حذفها دون حذف المعاملة الأصلية من المبيعات أو الخط)
  const [dismissedArchiveIds, setDismissedArchiveIds] = useState(() => new Set(storage.getDismissedArchiveIds()));

  // Always keep live snapshot of all slices for hydration conflict protection
  latestSlicesRef.current = {
    clients,
    transactions,
    inventory,
    shopWallets,
    purchases,
    salesInvoices,
    treasury,
    instapayAccounts,
    bankAccountsList,
    instantBalanceAccounts,
    dailyAudits,
    dailyOpeningBalances,
    clientArchives,
    dismissedArchiveIds: Array.from(dismissedArchiveIds || []),
    trash,
    suppliers,
    inboundArchive,
    inboundSession,
    securitySettings: securityConfig
  };

  // Sync clients to localStorage
  useEffect(() => {
    storage.saveClients(clients);
  }, [clients]);

  // Sync transactions to localStorage
  useEffect(() => {
    storage.saveTransactions(transactions);
  }, [transactions]);

  // Self-heal any stale pre-settlement client transactions / double-subtracted excessDebt on load & hydration
  useEffect(() => {
    const healed = reconcileCorruptedClientCycles({
      clients,
      transactions,
      clientArchives,
      dismissedArchiveIds,
      useLocalFallback: true
    });
    if (healed.changed) {
      if (healed.txChanged) {
        setTransactionsRaw(healed.transactions);
      }
      if (healed.clientChanged) {
        healed.clients.forEach((c) => {
          try {
            if (Number(c.excessDebt) <= 0) {
              localStorage.removeItem(`elaasar_client_excess_debt_${c.id}`);
              localStorage.removeItem(`elaasar_client_excess_debt_date_${c.id}`);
            }
            if (Number(c.excessCredit) <= 0) {
              localStorage.removeItem(`elaasar_client_excess_credit_${c.id}`);
              localStorage.removeItem(`elaasar_client_excess_credit_date_${c.id}`);
            }
            if (c.settledAt) {
              localStorage.setItem(`elaasar_client_settled_at_${c.id}`, c.settledAt);
            }
          } catch {
            // ignore storage errors
          }
        });
        setClients(healed.clients);
      }
    }
  }, [clients, transactions, clientArchives, dismissedArchiveIds]);

  // Sync inventory to localStorage
  useEffect(() => {
    storage.saveInventory(inventory);
  }, [inventory]);

  // Sync shopWallets to localStorage
  useEffect(() => {
    storage.saveShopWallets(shopWallets);
  }, [shopWallets]);

  // Sync trash to localStorage
  useEffect(() => {
    storage.saveTrash(trash);
  }, [trash]);

  // Sync clientArchives to localStorage
  useEffect(() => {
    storage.saveClientArchives(clientArchives);
  }, [clientArchives]);

  // Sync purchases to localStorage
  useEffect(() => {
    storage.savePurchases(purchases);
  }, [purchases]);

  // Sync salesInvoices to localStorage
  useEffect(() => {
    storage.saveSalesInvoices(salesInvoices);
  }, [salesInvoices]);

  // Sync treasury to localStorage
  useEffect(() => {
    storage.saveTreasury(treasury);
  }, [treasury]);

  // Sync instapayAccounts to localStorage
  useEffect(() => {
    storage.saveInstapayAccounts(instapayAccounts);
  }, [instapayAccounts]);

  // Sync bankAccountsList to localStorage
  useEffect(() => {
    storage.saveBankAccounts(bankAccountsList);
  }, [bankAccountsList]);

  // Sync instantBalanceAccounts to localStorage
  useEffect(() => {
    storage.saveInstantBalanceAccounts(instantBalanceAccounts);
  }, [instantBalanceAccounts]);

  // Keep treasury.vodafoneCash & treasury.instapay strictly synchronized with linked sub-accounts
  useEffect(() => {
    const hasWallets = Array.isArray(shopWallets) && shopWallets.length > 0;
    const hasInsta = Array.isArray(instapayAccounts) && instapayAccounts.length > 0;
    if (!hasWallets && !hasInsta) return;

    const walletsSum = hasWallets
      ? shopWallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0)
      : Number(treasury?.vodafoneCash) || 0;
    const instaSum = hasInsta
      ? instapayAccounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0)
      : Number(treasury?.instapay) || 0;

    const curVf = Number(treasury?.vodafoneCash) || 0;
    const curInsta = Number(treasury?.instapay) || 0;

    if ((hasWallets && Math.abs(curVf - walletsSum) > 0.001) || (hasInsta && Math.abs(curInsta - instaSum) > 0.001)) {
      setTreasury(prev => ({
        ...prev,
        vodafoneCash: hasWallets ? walletsSum : prev.vodafoneCash,
        instapay: hasInsta ? instaSum : prev.instapay,
        lastUpdated: new Date().toISOString()
      }));
    }
  }, [shopWallets, instapayAccounts, treasury?.vodafoneCash, treasury?.instapay]);

  // Sync dailyAudits to localStorage
  useEffect(() => {
    storage.saveDailyAudits(dailyAudits);
  }, [dailyAudits]);

  // Sync dailyOpeningBalances to localStorage
  useEffect(() => {
    storage.saveDailyOpeningBalances(dailyOpeningBalances);
  }, [dailyOpeningBalances]);

  // Sync suppliers to localStorage
  useEffect(() => {
    storage.saveSuppliers(suppliers);
  }, [suppliers]);

  // Sync inbound calculator archive & active shift session to localStorage
  useEffect(() => {
    storage.saveInboundArchive(inboundArchive);
  }, [inboundArchive]);

  useEffect(() => {
    storage.saveInboundSession(inboundSession);
  }, [inboundSession]);

  // Sync security config & session to localStorage
  useEffect(() => {
    storage.saveSecurityConfig(securityConfig);
  }, [securityConfig]);

  useEffect(() => {
    storage.saveSecuritySession(securitySession);
  }, [securitySession]);

  // Clamp selectedDate to today if Cashier lacks viewPastDays permission
  useEffect(() => {
    if (!hasPermission('viewPastDays')) {
      const today = getTodayString();
      if (selectedDate !== today) {
        setSelectedDate(today);
      }
    }
  }, [isCashierMode, securityConfig, selectedDate]);

  // Idle Auto-Lock back into Cashier Mode when configured by Owner
  useEffect(() => {
    if (!currentUser?.uid) return;
    if (isCashierMode) return;
    if (!securityConfig?.ownerPinHash) return;
    const mins = Number(securityConfig?.autoLockMinutes) || 0;
    if (mins <= 0) return;

    const timeoutMs = mins * 60 * 1000;
    let timer = null;
    let lastReset = 0;

    const resetTimer = () => {
      const now = Date.now();
      if (now - lastReset < 1000 && timer) return;
      lastReset = now;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const chosenCashier = securityConfig.cashiers?.[0] || null;
        if (chosenCashier) {
          setSecuritySession({
            isCashierMode: true,
            activeCashierId: chosenCashier.id,
            activeCashierName: chosenCashier.name
          });
          setActiveModalState(null);
          showToast(`🔒 تم التحويل التلقائي لوضع الموظف (${chosenCashier.name}) بعد فترة عدم نشاط`, 'info');
        } else {
          storage.setRoleGateVerified(false);
          setIsRoleVerified(false);
          setActiveModalState(null);
          showToast('🔒 تم قفل الشاشة تلقائياً بعد فترة عدم نشاط', 'info');
        }
      }, timeoutMs);
    };

    resetTimer();
    const events = ['mousemove', 'keydown', 'touchstart', 'click'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [currentUser?.uid, isCashierMode, securityConfig?.ownerPinHash, securityConfig?.autoLockMinutes, securityConfig?.cashiers]);

  // ✅ Automatic per-user Cloud Firestore sync (non-blocking dispatch, atomic batches, encrypted IndexedDB safety net)
  // Dispatches sequential edits immediately into Firestore's multi-tab IndexedDB queue without blocking behind offline ACKs.
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid || !cloudHydratedRef.current) return;

    const slices = {
      clients,
      transactions,
      inventory,
      shopWallets,
      purchases,
      salesInvoices,
      treasury,
      instapayAccounts,
      bankAccountsList,
      instantBalanceAccounts,
      dailyAudits,
      dailyOpeningBalances,
      clientArchives,
      dismissedArchiveIds: Array.from(dismissedArchiveIds || []),
      trash,
      suppliers,
      inboundArchive,
      inboundSession,
      securitySettings: securityConfig
    };

    const existingPendingMap = storage.getPendingSyncSlices();

    const isNonEmpty = (key, val) => {
      if (lastSyncedJsonRef.current[key] !== undefined) return true; // already in cloud -> sync updates even if emptied
      if (lastDispatchedJsonRef.current[key] !== undefined) return true;
      if (existingPendingMap[key]) return true; // persisted local dirty marker from prior session / vault
      if (Array.isArray(val)) return val.length > 0;
      if (key === 'inboundSession') {
        return (val?.items?.length || 0) > 0 ||
          Boolean(val?.shiftSession?.isActive) ||
          Boolean(val?.shiftSession?.lastClosedDate) ||
          Boolean(val?.shiftSession?.lastEndedAt) ||
          (Number(val?.config?.targetAmount) || 0) > 0 ||
          Number(val?.config?.commissionRate) !== 0.5;
      }
      if (key === 'securitySettings') {
        return Boolean(val?.ownerPinHash) || (val?.cashiers?.length || 0) > 1 || Number(val?.autoLockMinutes) > 0;
      }
      if (key === 'trash') return (val.clients?.length || val.wallets?.length || val.products?.length) > 0;
      if (key === 'treasury') {
        return (Number(val.drawerCash) || 0) !== 0 ||
          (Number(val.vodafoneCash) || 0) !== 0 ||
          (Number(val.instapay) || 0) !== 0 ||
          (Number(val.bankAccounts) || 0) !== 0 ||
          (val.history?.length || 0) > 0;
      }
      return false;
    };

    const toDispatch = [];
    const deferredVaultKeys = [];
    const stalePendingKeysToClear = [];
    const isBrowserOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    for (const [key, val] of Object.entries(slices)) {
      let serialized = '';
      try {
        serialized = stableCanonicalStringify(val);
      } catch {
        continue;
      }
      latestSerializedBySliceRef.current[key] = serialized;
      if (serialized !== lastDispatchedJsonRef.current[key] && isNonEmpty(key, val)) {
        const isHeldVaultSlice =
          Boolean(vaultRestoredUpdatedAtRef.current[key]) &&
          !serverSyncedOnceRef.current &&
          isBrowserOnline;
        if (isHeldVaultSlice) {
          deferredVaultKeys.push(key);
        } else {
          toDispatch.push([key, val, serialized]);
        }
      } else if (
        existingPendingMap[key] &&
        serialized === lastSyncedJsonRef.current[key] &&
        !snapshotPendingWritesRef.current &&
        pendingServerCommitsRef.current === 0
      ) {
        stalePendingKeysToClear.push(key);
      }
    }

    if (deferredVaultKeys.length > 0 && !vaultWaitTimerRef.current) {
      vaultWaitTimerRef.current = setTimeout(() => {
        vaultWaitTimerRef.current = null;
        if (!serverSyncedOnceRef.current) {
          serverSyncedOnceRef.current = true;
          setSyncRetryTick(t => t + 1);
        }
      }, 4000);
    }

    if (stalePendingKeysToClear.length > 0) {
      storage.clearPendingSyncSlices(stalePendingKeysToClear);
      clearPendingSlicesFromVault(uid, stalePendingKeysToClear);
    }

    if (toDispatch.length === 0) {
      flushPendingSyncRef.current = null;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      retryAttemptRef.current = 0;
      const remaining = Object.keys(storage.getPendingSyncSlices()).length;
      setPendingSyncCount(remaining);
      if (remaining === 0 && pendingServerCommitsRef.current === 0 && !snapshotPendingWritesRef.current) {
        setSyncError(null);
        setSyncStatus('live');
      }
      return;
    }

    // Persist dirty snapshots immediately into encrypted IndexedDB vault BEFORE debounce
    // so tab close/crash inside 200ms never loses sensitive edits (zero plaintext localStorage writes).
    for (const [key] of toDispatch) {
      delete vaultRestoredUpdatedAtRef.current[key];
    }
    const nextPending = storage.markPendingSyncSlices(
      toDispatch.map(([key, val]) => ({
        key,
        allowEmpty: Array.isArray(val) && val.length === 0
      }))
    );
    setPendingSyncCount(Object.keys(nextPending).length);
    savePendingSlicesToVault(
      uid,
      toDispatch.map(([key, val]) => ({
        key,
        value: val,
        allowEmpty: Array.isArray(val) && val.length === 0
      }))
    );

    let timer = null;
    let dispatched = false;

    const dispatchNow = () => {
      if (dispatched) return;
      dispatched = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      // Mark dispatched synchronously BEFORE await so subsequent offline edits are NEVER blocked behind server ACK
      for (const [key, , serialized] of toDispatch) {
        lastDispatchedJsonRef.current[key] = serialized;
      }

      pendingServerCommitsRef.current += 1;
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setSyncStatus(isOffline ? 'offline' : 'syncing');

      saveUserStoreSlices(
        uid,
        toDispatch.map(([key, val]) => [key, val])
      )
        .then(() => {
          pendingServerCommitsRef.current = Math.max(0, pendingServerCommitsRef.current - 1);
          const ackedKeys = [];
          for (const [key, , serialized] of toDispatch) {
            lastSyncedJsonRef.current[key] = serialized;
            if (latestSerializedBySliceRef.current[key] === serialized) {
              ackedKeys.push(key);
            }
          }

          if (ackedKeys.length > 0) {
            storage.clearPendingSyncSlices(ackedKeys);
            clearPendingSlicesFromVault(uid, ackedKeys);
          }

          const remainingCount = Object.keys(storage.getPendingSyncSlices()).length;
          setPendingSyncCount(remainingCount);
          retryAttemptRef.current = 0;
          setSyncError(null);

          if (
            remainingCount === 0 &&
            pendingServerCommitsRef.current === 0 &&
            !snapshotPendingWritesRef.current
          ) {
            setSyncStatus('live');
          }
        })
        .catch((err) => {
          pendingServerCommitsRef.current = Math.max(0, pendingServerCommitsRef.current - 1);
          // Revert dispatch baseline only for keys not already superseded by a newer edit
          for (const [key, , serialized] of toDispatch) {
            if (lastDispatchedJsonRef.current[key] === serialized) {
              if (lastSyncedJsonRef.current[key] !== undefined) {
                lastDispatchedJsonRef.current[key] = lastSyncedJsonRef.current[key];
              } else {
                delete lastDispatchedJsonRef.current[key];
              }
            }
          }

          const msg = err?.code || err?.message || 'تعذر المزامنة مع السحابة';
          console.warn('Auto Firestore batch sync failed:', msg);
          setSyncError(msg);
          setSyncStatus('offline');

          const retryDelays = [4000, 8000, 15000, 30000];
          const delayMs = retryDelays[Math.min(retryAttemptRef.current, retryDelays.length - 1)];
          retryAttemptRef.current += 1;
          retryTimerRef.current = setTimeout(() => {
            setSyncRetryTick(t => t + 1);
          }, delayMs);
        });
    };

    flushPendingSyncRef.current = dispatchNow;
    timer = setTimeout(dispatchNow, 200);

    return () => {
      if (timer) clearTimeout(timer);
      if (flushPendingSyncRef.current === dispatchNow) {
        flushPendingSyncRef.current = null;
      }
    };
  }, [
    currentUser?.uid,
    cloudHydrated,
    syncRetryTick,
    clients,
    transactions,
    inventory,
    shopWallets,
    purchases,
    salesInvoices,
    treasury,
    instapayAccounts,
    bankAccountsList,
    instantBalanceAccounts,
    dailyAudits,
    dailyOpeningBalances,
    clientArchives,
    dismissedArchiveIds,
    trash,
    suppliers,
    inboundArchive,
    inboundSession,
    securityConfig
  ]);

  const syncFromCloudNow = async ({ force = false, overwriteLocalPending = false } = {}) => {
    const uid = currentUser?.uid;
    if (!uid || !applyRemoteSnapshotRef.current) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    const now = Date.now();
    if (!force && (serverPullInFlightRef.current || now - lastServerPullAtRef.current < 4000)) {
      return false;
    }
    serverPullInFlightRef.current = true;
    try {
      const serverData = await fetchUserStoreFromServer(uid);
      if (serverData && applyRemoteSnapshotRef.current) {
        if (overwriteLocalPending) {
          const allKeys = Object.keys(latestSlicesRef.current || {});
          storage.clearPendingSyncSlices(allKeys);
          await clearPendingSlicesFromVault(uid, allKeys);
          vaultRestoredUpdatedAtRef.current = {};
          lastSyncedJsonRef.current = {};
        }
        applyRemoteSnapshotRef.current(serverData.storeMap, {
          hasPendingWrites: false,
          fromCache: false,
          forceAcceptServer: overwriteLocalPending,
          sliceUpdatedAtByKey: serverData.sliceUpdatedAtByKey
        });
      }
      return true;
    } catch (err) {
      console.warn('Manual/resume server sync skipped:', err?.code || err?.message);
      return false;
    } finally {
      serverPullInFlightRef.current = false;
    }
  };

  // Network reconnect, tab-hide flush, resume server refresh, unload guard
  useEffect(() => {
    const handleOnline = () => {
      if (!currentUser?.uid) return;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      retryAttemptRef.current = 0;
      if (listenerErrorRef.current) {
        listenerRetryAttemptRef.current = 0;
        setListenerRestartTick(t => t + 1);
      }
      if (pendingServerCommitsRef.current === 0 && !snapshotPendingWritesRef.current && Object.keys(storage.getPendingSyncSlices()).length === 0) {
        setSyncError(null);
        setSyncStatus('live');
      } else {
        setSyncStatus('syncing');
      }
      setSyncRetryTick(t => t + 1);
      syncFromCloudNow({ force: true });
    };

    const handleOffline = () => {
      if (!currentUser?.uid) return;
      setSyncStatus('offline');
    };

    const handleVisibilityOrHide = () => {
      if (!currentUser?.uid) return;
      if (document.visibilityState === 'hidden' && flushPendingSyncRef.current) {
        flushPendingSyncRef.current();
      } else if (document.visibilityState === 'visible') {
        syncFromCloudNow({ force: false });
      }
    };

    const handleWindowFocus = () => {
      if (!currentUser?.uid) return;
      syncFromCloudNow({ force: false });
    };

    const handleBeforeUnload = (e) => {
      if (!currentUser?.uid) return;
      if (flushPendingSyncRef.current) {
        flushPendingSyncRef.current();
      }
      const hasPending = Object.keys(storage.getPendingSyncSlices()).length > 0;
      if (
        hasPending ||
        pendingServerCommitsRef.current > 0 ||
        snapshotPendingWritesRef.current ||
        Boolean(syncError)
      ) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('pagehide', handleVisibilityOrHide);
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('pagehide', handleVisibilityOrHide);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUser?.uid, syncError]);

  const retrySyncNow = async () => {
    if (!currentUser?.uid) return;
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (listenerRetryTimerRef.current) {
      clearTimeout(listenerRetryTimerRef.current);
      listenerRetryTimerRef.current = null;
    }
    retryAttemptRef.current = 0;
    listenerRetryAttemptRef.current = 0;
    if (listenerErrorRef.current) {
      listenerErrorRef.current = false;
      setListenerRestartTick(t => t + 1);
    }
    if (flushPendingSyncRef.current) {
      flushPendingSyncRef.current();
    }
    // Reset dispatched baseline for any pending slice that isn't confirmed on server so retry re-sends it
    if (pendingServerCommitsRef.current === 0) {
      const pendingKeys = Object.keys(storage.getPendingSyncSlices());
      for (const k of pendingKeys) {
        if (lastSyncedJsonRef.current[k] !== undefined) {
          lastDispatchedJsonRef.current[k] = lastSyncedJsonRef.current[k];
        } else {
          delete lastDispatchedJsonRef.current[k];
        }
      }
    }
    setSyncRetryTick(t => t + 1);
    await syncFromCloudNow({ force: true });
  };

  // ✅ Automatic Daily Rolling Cloud Backup (last 7 days under users/{uid}/backups)
  const buildCurrentBackupBundle = () => {
    const s = latestSlicesRef.current || {};
    const clientsList = Array.isArray(s.clients) ? s.clients : [];
    const txList = Array.isArray(s.transactions) ? s.transactions : [];
    const supList = Array.isArray(s.suppliers) ? s.suppliers : [];
    const tr = s.treasury && typeof s.treasury === 'object' ? s.treasury : {};
    const bundle = {
      version: '4.3',
      system: 'Elaasar Cash & Mobile Shop Management System',
      exportDate: new Date().toISOString(),
      clients: clientsList,
      transactions: txList,
      inventory: Array.isArray(s.inventory) ? s.inventory : [],
      trash: s.trash || { wallets: [], clients: [], products: [] },
      shopWallets: Array.isArray(s.shopWallets) ? s.shopWallets : [],
      clientArchives: Array.isArray(s.clientArchives) ? s.clientArchives : [],
      purchases: Array.isArray(s.purchases) ? s.purchases : [],
      salesInvoices: Array.isArray(s.salesInvoices) ? s.salesInvoices : [],
      treasury: tr,
      instapayAccounts: Array.isArray(s.instapayAccounts) ? s.instapayAccounts : [],
      instantBalanceAccounts: Array.isArray(s.instantBalanceAccounts) ? s.instantBalanceAccounts : [],
      dailyAudits: Array.isArray(s.dailyAudits) ? s.dailyAudits : [],
      dailyOpeningBalances: Array.isArray(s.dailyOpeningBalances) ? s.dailyOpeningBalances : [],
      suppliers: supList,
      inboundArchive: Array.isArray(s.inboundArchive) ? s.inboundArchive : [],
      inboundSession: s.inboundSession || storage.getDefaultInboundSession(),
      securitySettings: s.securitySettings || DEFAULT_SECURITY_CONFIG,
      dismissedArchiveIds: Array.isArray(s.dismissedArchiveIds) ? s.dismissedArchiveIds : []
    };
    const summary = {
      clientsCount: clientsList.length,
      transactionsCount: txList.length,
      suppliersCount: supList.length,
      drawerCash: Number(tr.drawerCash) || 0,
      vodafoneCash: Number(tr.vodafoneCash) || 0
    };
    return { bundle, summary };
  };

  const refreshCloudBackups = async () => {
    const uid = currentUser?.uid;
    if (!uid) return [];
    setCloudBackupsLoading(true);
    try {
      const list = await listDailyCloudBackups(uid);
      cloudBackupsFetchedRef.current = true;
      setCloudBackups(list);
      const todayKey = getTodayString();
      const todayEntry = list.find(b => b.dateKey === todayKey);
      if (todayEntry?.updatedAt) {
        setLastAutoBackupAt(todayEntry.updatedAt);
      }
      return list;
    } catch (err) {
      console.warn('Could not list cloud backups:', err?.code || err?.message);
      return [];
    } finally {
      setCloudBackupsLoading(false);
    }
  };

  const runAutoBackupNow = async ({ force = false } = {}) => {
    const uid = currentUser?.uid;
    if (!uid || !cloudHydratedRef.current || autoBackupInFlightRef.current) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

    const { bundle, summary } = buildCurrentBackupBundle();
    const hasMeaningfulData =
      summary.clientsCount > 0 ||
      summary.transactionsCount > 0 ||
      summary.suppliersCount > 0 ||
      (bundle.treasury?.history?.length || 0) > 0;
    if (!hasMeaningfulData && !force) return null;

    const dateKey = getTodayString();
    let sig = '';
    try {
      sig = JSON.stringify({
        clients: bundle.clients,
        transactions: bundle.transactions,
        treasury: bundle.treasury,
        suppliers: bundle.suppliers,
        clientArchives: bundle.clientArchives,
        purchases: bundle.purchases
      });
    } catch {
      sig = String(Date.now());
    }

    autoBackupInFlightRef.current = true;
    try {
      if (!force) {
        const list = cloudBackupsFetchedRef.current ? cloudBackups : await refreshCloudBackups();
        const todayItem = (list || []).find(b => b.dateKey === dateKey);
        const ageMs = todayItem?.updatedAt ? (Date.now() - new Date(todayItem.updatedAt).getTime()) : Infinity;
        if (todayItem && ageMs < 2 * 60 * 60 * 1000) {
          return todayItem;
        }
        if (lastAutoBackupSigByDayRef.current[dateKey] === sig) {
          return todayItem || null;
        }
      }

      const saved = await saveDailyCloudBackup(uid, dateKey, bundle, summary, 5);
      if (saved) {
        lastAutoBackupSigByDayRef.current[dateKey] = sig;
        setLastAutoBackupAt(saved.updatedAt);
        const refreshed = await listDailyCloudBackups(uid);
        cloudBackupsFetchedRef.current = true;
        setCloudBackups(refreshed);
      }
      return saved;
    } catch (err) {
      console.warn('Auto daily cloud backup skipped:', err?.code || err?.message);
      return null;
    } finally {
      autoBackupInFlightRef.current = false;
    }
  };

  useEffect(() => {
    if (!currentUser?.uid || !cloudHydrated) return;
    const startupTimer = setTimeout(() => {
      runAutoBackupNow({ force: false });
    }, 6000);
    const intervalId = setInterval(() => {
      runAutoBackupNow({ force: false });
    }, 30 * 60 * 1000);
    return () => {
      clearTimeout(startupTimer);
      clearInterval(intervalId);
    };
  }, [currentUser?.uid, cloudHydrated]);

  const createCloudBackupNow = async () => {
    if (!requirePermission('allowBackupAndCloud', 'حفظ لقطة احتياطية على السحابة')) return null;
    const res = await runAutoBackupNow({ force: true });
    if (res) {
      showToast('تم حفظ لقطة احتياطية كاملة على السحابة بنجاح!');
    } else {
      showToast('تعذر حفظ اللقطة الاحتياطية الآن — تأكد من اتصال الإنترنت', 'warning');
    }
    return res;
  };

  const restoreCloudBackup = async (dateKey) => {
    if (!requirePermission('allowBackupAndCloud', 'استعادة نسخة احتياطية من السحابة')) return false;
    if (!currentUser?.uid || !dateKey) return false;
    try {
      const snapshot = await loadDailyCloudBackup(currentUser.uid, dateKey);
      if (!snapshot) {
        showToast('تعذر تحميل النسخة الاحتياطية المطلوبة من السحابة', 'error');
        return false;
      }
      const ok = handleImport(snapshot);
      if (ok) {
        showToast(`تمت استعادة نسخة يوم ${dateKey} بنجاح ومزامنتها!`);
      }
      return ok;
    } catch (err) {
      console.error('Restore cloud backup failed:', err);
      showToast('حدث خطأ أثناء استعادة النسخة السحابية', 'error');
      return false;
    }
  };

  const downloadCloudBackup = async (dateKey) => {
    if (!requirePermission('allowBackupAndCloud', 'تنزيل نسخة احتياطية')) return false;
    if (!currentUser?.uid || !dateKey) return false;
    try {
      const snapshot = await loadDailyCloudBackup(currentUser.uid, dateKey);
      if (!snapshot) {
        showToast('تعذر تحميل النسخة المطلوبة', 'error');
        return false;
      }
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `elaasar-cloud-backup-${dateKey}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`تم تنزيل نسخة يوم ${dateKey} بنجاح`);
      return true;
    } catch {
      showToast('تعذر تنزيل النسخة الاحتياطية', 'error');
      return false;
    }
  };

  // Sync theme
  useEffect(() => {
    storage.saveTheme(theme);
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message, type = 'success') => {
    setToast({ id: Date.now(), message, type });
  };

  /**
   * Universal Promise-based In-App Confirm Popup (replaces window.confirm)
   */
  const askConfirm = ({
    title = 'تأكيد العملية',
    message = 'هل أنت متأكد من رغبتك في المتابعة؟',
    details = '',
    type = 'danger',
    confirmText = 'تأكيد',
    cancelText = 'إلغاء'
  }) => {
    return new Promise((resolve) => {
      setConfirmModal({
        isOpen: true,
        title,
        message,
        details,
        type,
        confirmText,
        cancelText,
        resolve
      });
    });
  };

  /**
   * Universal In-App Alert Popup (replaces window.alert)
   */
  const showAlert = ({
    title = 'تنبيه',
    message = '',
    details = '',
    type = 'info'
  }) => {
    return askConfirm({
      title,
      message,
      details,
      type,
      confirmText: 'حسناً',
      cancelText: ''
    });
  };

  const handleConfirmClose = (result) => {
    if (confirmModal.resolve) {
      confirmModal.resolve(result);
    }
    setConfirmModal(prev => ({ ...prev, isOpen: false, resolve: null }));
  };

  // Toggle dark/light theme
  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Confetti celebration
  const triggerConfetti = () => {
    try {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.8 },
        colors: ['#e60000', '#22c55e', '#3b82f6', '#f59e0b']
      });
    } catch {
      // Fallback if canvas is not available
    }
  };

  // Helper to find wallet & client by walletId (supports shop wallets & client wallets)
  const findWalletAndClient = (walletId) => {
    // 1. Check shop personal wallets
    const shopWallet = (shopWallets || []).find(w => w.id === walletId);
    if (shopWallet) {
      return {
        client: { id: 'shop', name: 'أرقام وخطوط المحل' },
        wallet: { ...shopWallet, isShopWallet: true },
        isShopWallet: true
      };
    }

    // 2. Check client wallets
    for (const client of clients) {
      const wallet = (client.wallets || []).find(w => w.id === walletId);
      if (wallet) {
        return { client, wallet: { ...wallet, isShopWallet: false }, isShopWallet: false };
      }
    }
    return { client: null, wallet: null, isShopWallet: false };
  };

  // Client Management
  const addClient = ({
    name,
    notes = '',
    clientType = 'عادي',
    whatsappPhone = '',
    initialPhoneNumber,
    initialWalletLabel = 'المحفظة الأساسية',
    initialLimit = 200000,
    wallets = [],
    commissionMode = 'none',
    commissionPercent = 1
  }) => {
    if (!requirePermission('allowAddClient')) return null;
    if (!claimUniqueOperation('add_client', [name, whatsappPhone, initialPhoneNumber || wallets?.[0]?.phoneNumber || ''])) {
      return null;
    }
    const finalType = clientType || 'عادي';
    const cleanWhatsapp = whatsappPhone ? cleanEgyptianPhone(whatsappPhone) : '';
    const resolvedCommMode = commissionMode || 'none';
    const resolvedCommPercent = resolvedCommMode === 'none'
      ? 1
      : (Number(commissionPercent) || 0.995);
    const newClient = {
      id: `client-${Date.now()}`,
      name: name.trim(),
      notes: notes.trim(),
      clientType: finalType,
      whatsappPhone: cleanWhatsapp,
      commissionMode: resolvedCommMode,
      commissionPercent: resolvedCommPercent,
      createdAt: new Date().toISOString(),
      wallets: []
    };

    if (Array.isArray(wallets) && wallets.length > 0) {
      wallets.forEach((w, idx) => {
        const resolvedType = normalizeClientWalletType(w.walletType);
        const typeMeta = getClientWalletTypeMeta(resolvedType);
        const usesLimit = hasWalletLimit(resolvedType);
        const clean = cleanClientWalletNumber(w.phoneNumber, resolvedType, { trim: true });
        if (clean && isValidClientWalletNumber(clean, resolvedType)) {
          newClient.wallets.push({
            id: `wallet-${Date.now()}-${idx}`,
            phoneNumber: clean,
            walletType: resolvedType,
            carrier: resolvedType === 'vodafone_cash' ? (w.carrier || getEgyptianCarrier(clean)?.id || '') : resolvedType,
            label: (w.label || (resolvedType === 'vodafone_cash' ? `محفظة ${idx + 1}` : typeMeta.name)).trim(),
            totalLimit: usesLimit ? (Number(w.totalLimit) || 200000) : 0,
            shiftId: null,
            shiftBusinessDate: getTodayString(),
            createdAt: new Date().toISOString()
          });
        }
      });
    } else if (initialPhoneNumber) {
      const clean = cleanEgyptianPhone(initialPhoneNumber);
      if (clean && isValidEgyptianPhone(clean)) {
        newClient.wallets.push({
          id: `wallet-${Date.now()}`,
          phoneNumber: clean,
          walletType: 'vodafone_cash',
          carrier: getEgyptianCarrier(clean)?.id || '',
          label: initialWalletLabel.trim() || 'المحفظة الأساسية',
          totalLimit: Number(initialLimit) || 200000,
          shiftId: null,
          shiftBusinessDate: getTodayString(),
          createdAt: new Date().toISOString()
        });
      }
    }

    setClients(prev => normalizePinnedClientsOrder([newClient, ...prev]));
    realtime.saveClient(newClient);
    showToast(`تمت إضافة العميل "${newClient.name}" بنجاح!`);
    return newClient;
  };

  const toggleClientPin = (clientId) => {
    let toggledMeta = { toggledClient: null, isPinned: false };
    setClients(prev => {
      const res = toggleClientPinInList(prev, clientId);
      toggledMeta = res;
      if (res.toggledClient) {
        realtime.saveClient(res.toggledClient);
      }
      return res.updatedClients;
    });
    if (toggledMeta.toggledClient) {
      showToast(
        toggledMeta.isPinned
          ? `تم تثبيت العميل "${toggledMeta.toggledClient.name}" في أول القائمة`
          : `تم إلغاء تثبيت العميل "${toggledMeta.toggledClient.name}"`,
        toggledMeta.isPinned ? 'success' : 'info'
      );
    }
    return Boolean(toggledMeta.toggledClient);
  };

  const moveClientOrder = (clientId, direction = 'up', visibleClientIds = null) => {
    setClients(prev => moveClientOrderInList(prev, clientId, direction, visibleClientIds));
    return true;
  };

  const updateClient = (clientId, updatedFields, options = {}) => {
    if (!options?.internal && !requirePermission('allowEdit')) return false;
    try {
      if (Object.prototype.hasOwnProperty.call(updatedFields, 'clientType')) {
        if (updatedFields.clientType) localStorage.setItem(`elaasar_client_type_${clientId}`, updatedFields.clientType);
        else localStorage.removeItem(`elaasar_client_type_${clientId}`);
      }
      if (Object.prototype.hasOwnProperty.call(updatedFields, 'settledAt')) {
        if (updatedFields.settledAt) localStorage.setItem(`elaasar_client_settled_at_${clientId}`, updatedFields.settledAt);
        else localStorage.removeItem(`elaasar_client_settled_at_${clientId}`);
      }
      if (Object.prototype.hasOwnProperty.call(updatedFields, 'excessDebt')) {
        if (Number(updatedFields.excessDebt) > 0) localStorage.setItem(`elaasar_client_excess_debt_${clientId}`, String(updatedFields.excessDebt));
        else localStorage.removeItem(`elaasar_client_excess_debt_${clientId}`);
      }
      if (Object.prototype.hasOwnProperty.call(updatedFields, 'excessDebtDate')) {
        if (updatedFields.excessDebtDate) localStorage.setItem(`elaasar_client_excess_debt_date_${clientId}`, updatedFields.excessDebtDate);
        else localStorage.removeItem(`elaasar_client_excess_debt_date_${clientId}`);
      }
      if (Object.prototype.hasOwnProperty.call(updatedFields, 'excessCredit')) {
        if (Number(updatedFields.excessCredit) > 0) localStorage.setItem(`elaasar_client_excess_credit_${clientId}`, String(updatedFields.excessCredit));
        else localStorage.removeItem(`elaasar_client_excess_credit_${clientId}`);
      }
      if (Object.prototype.hasOwnProperty.call(updatedFields, 'excessCreditDate')) {
        if (updatedFields.excessCreditDate) localStorage.setItem(`elaasar_client_excess_credit_date_${clientId}`, updatedFields.excessCreditDate);
        else localStorage.removeItem(`elaasar_client_excess_credit_date_${clientId}`);
      }
    } catch {
      // ignore localStorage errors
    }
    setClients(prev => {
      const next = prev.map(c => (c.id === clientId ? { ...c, ...updatedFields } : c));
      const updated = next.find(c => c.id === clientId);
      if (updated) realtime.saveClient(updated);
      return next;
    });
    if (!options?.silentToast) {
      showToast('تم تحديث بيانات العميل بنجاح');
    }
    return true;
  };

  const resolveActiveClientShiftMeta = (targetClient, explicitDate = null) =>
    resolveActiveEntityShiftMeta(targetClient, explicitDate);

  const startClientDailyShift = (clientId) => {
    if (!requirePermission('allowDailyShifts', 'فتح يومية عميل')) return null;
    const targetClient = clients.find(c => c.id === clientId);
    if (!targetClient) return null;
    const nextShift = createDailyShiftSession(clientId, 'cshift', new Date(), targetClient.dailyClosings || []);
    updateClient(clientId, { dailyShift: nextShift }, { internal: true, silentToast: true });
    showToast(`تم بدء ${nextShift.title} للعميل "${targetClient.name}" بتاريخ (${nextShift.businessDateLabel})`, 'success');
    return nextShift;
  };

  const closeClientDailyShift = (clientId, summary = {}) => {
    if (!requirePermission('allowDailyShifts', 'تقفيل يومية العميل')) return null;
    const targetClient = clients.find(c => c.id === clientId);
    if (!targetClient) return null;
    const activeShift = targetClient.dailyShift;
    if (!activeShift?.isActive) {
      showToast('لا توجد يومية مفتوحة حالياً لهذا العميل', 'info');
      return null;
    }

    const commMode = targetClient.commissionMode || storage.getScopedMeta(`elaasar_client_commission_mode_${clientId}`) || 'deduct';
    const commFactor = targetClient.commissionPercent || storage.getScopedMeta(`elaasar_client_commission_${clientId}`) || '0.995';
    const shiftOps = getClientShiftOperations({
      client: targetClient,
      transactions,
      activeShift,
      commissionMode: commMode,
      commissionPercent: commFactor
    });
    const opsSnapshot = compactShiftOpsSnapshot(
      Array.isArray(summary?.operationsSnapshot)
        ? summary.operationsSnapshot
        : shiftOps.items
    );

    const { closedEntry, nextShiftState } = closeDailyShiftSession({
      activeShift,
      existingClosings: targetClient.dailyClosings || [],
      idPrefix: 'cdclose',
      closedBy: activeActorName,
      summary: {
        dayRechargesCount: summary?.dayRechargesCount !== undefined ? Number(summary.dayRechargesCount) || 0 : shiftOps.rechargesCount,
        dayRechargesAmount: summary?.dayRechargesAmount !== undefined ? Number(summary.dayRechargesAmount) || 0 : shiftOps.netRechargesAmount,
        dayRawRechargesAmount: summary?.dayRawRechargesAmount !== undefined ? Number(summary.dayRawRechargesAmount) || 0 : shiftOps.rawRechargesAmount,
        dayPaymentsAmount: summary?.dayPaymentsAmount !== undefined ? Number(summary.dayPaymentsAmount) || 0 : shiftOps.paymentsAmount,
        closingRemainingDebt: Number(summary?.closingRemainingDebt) || 0,
        closingCreditExcess: Number(summary?.closingCreditExcess) || 0,
        commissionMode: commMode,
        commissionPercent: commFactor,
        operationsSnapshot: opsSnapshot
      }
    });

    const nextClosings = boundEntityClosingsSize([closedEntry, ...(targetClient.dailyClosings || [])].slice(0, 90));
    updateClient(
      clientId,
      { dailyShift: nextShiftState, dailyClosings: nextClosings },
      { internal: true, silentToast: true }
    );
    triggerConfetti();
    showToast(
      `تم تقفيل "${closedEntry.title}" للعميل "${targetClient.name}" لحساب يوم (${closedEntry.businessDateLabel})${closedEntry.closingRemainingDebt > 0 ? ` — المتبقي المرحّل: ${formatCurrency(closedEntry.closingRemainingDebt)}` : ''}`,
      'success'
    );
    return closedEntry;
  };

  const renameClientDailyShiftOrClosing = (clientId, targetId, newTitle, isOpen = false) => {
    if (!requirePermission('allowDailyShifts', 'تعديل اسم يومية العميل')) return false;
    const cleanTitle = String(newTitle || '').trim();
    if (!cleanTitle) {
      showToast('يرجى كتابة اسم صحيح لليومية', 'error');
      return false;
    }
    const targetClient = clients.find(c => c.id === clientId);
    if (!targetClient) return false;
    if (isOpen && targetClient.dailyShift?.isActive) {
      updateClient(
        clientId,
        { dailyShift: { ...targetClient.dailyShift, title: cleanTitle } },
        { internal: true, silentToast: true }
      );
      showToast(`تم تعديل اسم اليومية إلى "${cleanTitle}"`, 'success');
      return true;
    }
    const nextClosings = (targetClient.dailyClosings || []).map(c =>
      c.id === targetId || c.shiftId === targetId ? { ...c, title: cleanTitle } : c
    );
    updateClient(clientId, { dailyClosings: nextClosings }, { internal: true, silentToast: true });
    showToast(`تم تعديل اسم اليومية إلى "${cleanTitle}"`, 'success');
    return true;
  };

  const reopenClientDailyShift = (clientId, closingId) => {
    if (!requirePermission('allowReopenAndMoveShifts', 'إعادة فتح يومية مغلقة')) return null;
    const targetClient = clients.find(c => c.id === clientId);
    if (!targetClient) return null;
    if (targetClient.dailyShift?.isActive) {
      showToast(
        `يوجد "${targetClient.dailyShift.title || 'يومية مفتوحة'}" حالياً للعميل "${targetClient.name}" — قم بتقفيلها أولاً قبل إعادة فتح يومية أخرى`,
        'warning'
      );
      return null;
    }
    const targetClosing = (targetClient.dailyClosings || []).find(
      c => c.id === closingId || c.shiftId === closingId
    );
    if (!targetClosing) {
      showToast('لم يتم العثور على اليومية المطلوب فتحها', 'error');
      return null;
    }

    const reopenedShift = reopenClosedDailyShiftSession(clientId, targetClosing, 'cshift', new Date());
    if (!reopenedShift) return null;

    const remainingClosings = (targetClient.dailyClosings || []).filter(
      c => c.id !== targetClosing.id && (!targetClosing.shiftId || c.shiftId !== targetClosing.shiftId)
    );

    updateClient(
      clientId,
      { dailyShift: reopenedShift, dailyClosings: remainingClosings },
      { internal: true, silentToast: true }
    );
    showToast(
      `تم إعادة فتح "${reopenedShift.title}" (${reopenedShift.businessDateLabel}) — يمكنك الآن إضافة عمليات جديدة إليها`,
      'success'
    );
    return reopenedShift;
  };

  const moveClientClosedDailyShift = (clientId, closingId, targetDateKey) => {
    if (!requirePermission('allowReopenAndMoveShifts', 'نقل تاريخ اليومية')) return null;
    const targetClient = clients.find(c => c.id === clientId);
    if (!targetClient) {
      showToast('لم يتم العثور على العميل', 'error');
      return null;
    }
    const result = applyMoveClientClosedShift({
      client: targetClient,
      transactions,
      clientArchives,
      closingId,
      targetDateKey
    });
    if (!result.ok) {
      showToast(result.error || 'تعذر نقل اليومية إلى هذا التاريخ', 'error');
      return null;
    }

    updateClient(
      clientId,
      {
        wallets: result.updatedClient.wallets,
        dailyClosings: result.updatedClient.dailyClosings
      },
      { internal: true, silentToast: true }
    );
    if (result.movedTransactionsCount > 0) {
      setTransactions(prev => {
        const movedById = new Map(result.movedTransactions.map(tx => [tx.id, tx]));
        return prev.map(tx => movedById.get(tx.id) || tx);
      });
      setClientArchives(prev => {
        const archiveMap = new Map(result.updatedArchives.map(a => [a.id, a]));
        return (prev || []).map(a => (a?.id && archiveMap.has(a.id) ? archiveMap.get(a.id) : a));
      });
    }

    const detailsParts = [];
    if (result.movedTransactionsCount > 0) detailsParts.push(`${result.movedTransactionsCount} عملية`);
    if (result.movedWalletsCount > 0) detailsParts.push(`${result.movedWalletsCount} رقم`);
    const detailsSuffix = detailsParts.length > 0 ? ` (${detailsParts.join(' و ')})` : '';
    showToast(
      `تم نقل "${result.movedClosing.title}" للعميل "${targetClient.name}" إلى يوم (${result.movedClosing.businessDateLabel})${detailsSuffix}`,
      'success'
    );
    return result.movedClosing;
  };

  const deleteClientDailyShift = (clientId, targetId, isOpen = false) => {
    if (!requirePermission('allowDelete', 'حذف اليومية')) return null;
    const targetClient = clients.find(c => c.id === clientId);
    if (!targetClient) {
      showToast('لم يتم العثور على العميل', 'error');
      return null;
    }
    const result = applyDeleteClientDailyShift({
      client: targetClient,
      transactions,
      targetId,
      isOpen
    });
    if (!result.ok) {
      showToast(result.error || 'تعذر حذف اليومية', 'error');
      return null;
    }

    const nowIso = new Date().toISOString();
    const {
      shopWalletDeltas,
      instapayDeltas,
      instantDeltas,
      treasuryDeltas,
      newTreasuryHistory,
      txIdsToRemove,
      addShopDelta,
      addInstapayDelta,
      addInstantDelta,
      addTreasuryDelta
    } = createBalanceDeltaAccumulator();

    const supplierTransferIdsToRemove = new Set();
    const supplierTransferIdsToDismiss = new Set();
    const rechargesToRemoveFromArchives = [];
    const processedAssignedDebtIds = new Set();
    const excessDebtReductionByClient = {};
    const actionLabel = `حذف ${result.deletedMeta.title}`;

    for (const tx of result.deletedTransactions || []) {
      if (!tx) continue;

      if (tx.supplierTransferId) {
        autoLinkedSupplierTransfersRef.current.add(tx.supplierTransferId);
      }

      if (tx.type === 'assigned_debt' || (tx.type === 'client_payment' && (tx.payToClientId || tx.linkedAssignedDebtId))) {
        const linkedIds = [tx.id, tx.linkedAssignedDebtId, tx.linkedPaymentId].filter(Boolean);
        const related = transactions.filter(t =>
          linkedIds.includes(t.id) ||
          t.linkedAssignedDebtId === tx.id ||
          t.linkedPaymentId === tx.id
        );
        const allRelated = related.some(t => t.id === tx.id) ? related : [tx, ...related];
        allRelated.forEach(rel => {
          if (rel?.id) txIdsToRemove.add(rel.id);
        });

        const debtTx = allRelated.find(t => t.type === 'assigned_debt') || (tx.type === 'assigned_debt' ? tx : null);
        if (debtTx?.id && debtTx.clientId && !processedAssignedDebtIds.has(debtTx.id)) {
          processedAssignedDebtIds.add(debtTx.id);
          excessDebtReductionByClient[debtTx.clientId] =
            (excessDebtReductionByClient[debtTx.clientId] || 0) + (Number(debtTx.amount) || 0);
        }
        continue;
      }

      if (tx.type === 'recharge' && !tx.isShopWallet) {
        txIdsToRemove.add(tx.id);
        rechargesToRemoveFromArchives.push(tx);
        const currentInfo = resolveRechargeCurrentSource(tx, {
          transactions,
          suppliers,
          shopWallets,
          instapayAccounts,
          instantBalanceAccounts
        });
        const rawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
        const {
          refundShopWalletId,
          refundInstapayId,
          refundInstantId,
          refundTreasuryKey
        } = resolveRechargeRefundRouting(currentInfo, null);

        appendSourceReversalMutations({
          currentInfo,
          tx,
          rawAmt,
          clientLabel: targetClient.name || tx.customerName || '',
          nowIso,
          actionLabel,
          refundShopWalletId,
          refundInstapayId,
          refundInstantId,
          refundTreasuryKey,
          addShopDelta,
          addInstapayDelta,
          addInstantDelta,
          addTreasuryDelta,
          txIdsToRemove,
          newTreasuryHistory
        });

        const oldTransferId = currentInfo.supplierTransferRecord?.id || tx.supplierTransferId || null;
        if (oldTransferId) {
          autoLinkedSupplierTransfersRef.current.add(oldTransferId);
          supplierTransferIdsToRemove.add(oldTransferId);
        }
        continue;
      }

      if (tx.type === 'client_payment') {
        txIdsToRemove.add(tx.id);
        if (tx.supplierTransferId) {
          supplierTransferIdsToDismiss.add(tx.supplierTransferId);
        }
        const treasuryAmt = Number(tx.rawAmount) || Number(tx.amount) || 0;
        const ch = tx.paidChannel || methodToTreasuryKeyMap[tx.paymentMethod] || 'drawerCash';
        const deltaAmt = tx.isCreditorPayout ? treasuryAmt : -treasuryAmt;
        if (treasuryAmt > 0 && ch) {
          if (ch === 'vodafoneCash' && tx.shopWalletId) {
            addShopDelta(tx.shopWalletId, deltaAmt, 0);
          }
          if (ch === 'instapay' && tx.instapayAccountId) {
            addInstapayDelta(tx.instapayAccountId, deltaAmt);
          }
          if (ch === 'instantBalance' && tx.instantBalanceAccountId) {
            addInstantDelta(tx.instantBalanceAccountId, deltaAmt);
          }
          if (ch !== 'instantBalance') {
            addTreasuryDelta(ch, deltaAmt);
          }
          newTreasuryHistory.push({
            id: `mov-${Date.now()}-revcpay`,
            date: nowIso,
            type: 'client_payment_reversal',
            channel: ch,
            amount: treasuryAmt,
            isIncrease: Boolean(tx.isCreditorPayout),
            notes: `${actionLabel} (${targetClient.name}) — عكس ${tx.isCreditorPayout ? 'صرف مستحقات' : 'سداد عميل'} بقيمة ${formatCurrency(treasuryAmt)}`
          });
        }
        continue;
      }

      // Any other shift-linked transaction (e.g. limit_reset, etc.)
      txIdsToRemove.add(tx.id);
      if (tx.supplierTransferId) {
        supplierTransferIdsToDismiss.add(tx.supplierTransferId);
      }
    }

    const uniqueHistory = newTreasuryHistory.map((h, i) => ({ ...h, id: `${h.id}-${i}` }));
    commitRechargeBalanceDeltas({
      shopWalletDeltas,
      instapayDeltas,
      instantDeltas,
      treasuryDeltas,
      newTreasuryHistory: uniqueHistory,
      nowIso
    });

    if (supplierTransferIdsToRemove.size > 0 || supplierTransferIdsToDismiss.size > 0) {
      setSuppliers(prev => prev.map(s => {
        const hasMatch = (s.transfers || []).some(
          t => supplierTransferIdsToRemove.has(t.id) || supplierTransferIdsToDismiss.has(t.id)
        );
        if (!hasMatch) return s;
        return {
          ...s,
          transfers: (s.transfers || [])
            .filter(t => !supplierTransferIdsToRemove.has(t.id))
            .map(t => (supplierTransferIdsToDismiss.has(t.id)
              ? { ...t, clientSyncDismissed: true, alsoRecordedOnClient: false }
              : t))
        };
      }));
      if (supplierTransferIdsToDismiss.size > 0) {
        setDismissedArchiveIds(prev => {
          const next = new Set(prev);
          supplierTransferIdsToDismiss.forEach(id => next.add(id));
          storage.saveDismissedArchiveIds(Array.from(next));
          return next;
        });
      }
    }

    if (txIdsToRemove.size > 0) {
      txIdsToRemove.forEach(id => realtime.deleteTransaction(id));
      setTransactions(prev => prev.filter(t => !txIdsToRemove.has(t.id)));
    }

    if (rechargesToRemoveFromArchives.length > 0) {
      setClientArchives(prev => {
        let next = prev;
        for (const rtx of rechargesToRemoveFromArchives) {
          next = removeRechargeFromClientArchives(next, rtx);
        }
        return next;
      });
    }

    // Apply shift removal + any assigned_debt reductions + revert clientType to 'عادي' if settled
    const nextClientPatch = {
      dailyShift: result.updatedClient.dailyShift,
      dailyClosings: result.updatedClient.dailyClosings,
      wallets: result.updatedClient.wallets
    };
    const walletIdsSet = new Set((result.updatedClient.wallets || []).map(w => w.id));
    const settledTs = targetClient.settledAt ? new Date(targetClient.settledAt).getTime() : 0;
    const selfDebtReduction = excessDebtReductionByClient[clientId] || 0;
    const exDebt = Math.max(0, (Number(targetClient.excessDebt) || 0) - selfDebtReduction);
    const exCredit = Number(targetClient.excessCredit) || 0;
    if (selfDebtReduction > 0) {
      nextClientPatch.excessDebt = exDebt;
    }
    let cutoff = settledTs;
    if (exCredit > 0 && targetClient.excessCreditDate) cutoff = new Date(targetClient.excessCreditDate).getTime();
    else if (exDebt > 0 && targetClient.excessDebtDate) cutoff = new Date(targetClient.excessDebtDate).getTime();

    const remainingClientTxs = transactions.filter(t => {
      if (!t || txIdsToRemove.has(t.id) || t.isSettled || t.isShopWallet) return false;
      const belongs =
        walletIdsSet.has(t.walletId) ||
        t.clientId === targetClient.id ||
        t.customerId === targetClient.id;
      if (!belongs) return false;
      if (cutoff === 0) return true;
      return new Date(t.date).getTime() > cutoff;
    });
    const remRecharges = remainingClientTxs.filter(t => t.type === 'recharge' || t.type === 'limit_reset');
    const remPayments = remainingClientTxs.filter(t => t.type === 'client_payment');
    const remAssigned = remainingClientTxs.filter(t => t.type === 'assigned_debt');
    const cMode = targetClient.commissionMode || storage.getScopedMeta(`elaasar_client_commission_mode_${targetClient.id}`) || 'deduct';
    const cFactor = targetClient.commissionPercent || storage.getScopedMeta(`elaasar_client_commission_${targetClient.id}`) || '0.995';
    const remTot = calculateClientCycleTotals(remRecharges, cMode, cFactor, {
      clientWallets: targetClient.wallets
    });
    const remInPaid = remPayments.reduce((s, p) => s + (!p.isCreditorPayout ? (Number(p.amount) || 0) : 0), 0);
    const remOutPaid = remPayments.reduce((s, p) => s + (p.isCreditorPayout ? (Number(p.amount) || 0) : 0), 0);
    const remPaid = remInPaid - remOutPaid;
    const remAssignAmt = remAssigned.reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const remNet = exDebt > 0
      ? Math.max(0, exDebt + remRecharges.reduce((s, r) => s + (Number(r.amount) || 0), 0) + remAssignAmt - remPaid)
      : exCredit > 0
      ? (exCredit - remRecharges.reduce((s, r) => s + (Number(r.amount) || 0), 0) - remOutPaid + remInPaid)
      : (remTot.finalAmount + remAssignAmt - remPaid);
    if (Math.abs(remNet) <= 0.009) {
      nextClientPatch.clientType = 'عادي';
    }

    updateClient(clientId, nextClientPatch, { internal: true, silentToast: true });

    // Reduce excessDebt on any OTHER clients that received assigned_debt from payments in this deleted shift
    const otherDebtEntries = Object.entries(excessDebtReductionByClient).filter(([cid, amt]) => cid !== clientId && amt > 0);
    if (otherDebtEntries.length > 0) {
      const debtMap = new Map(otherDebtEntries);
      setClients(prev => prev.map(c => {
        const reduceAmt = debtMap.get(c.id);
        if (!reduceAmt) return c;
        const nextDebt = Math.max(0, (Number(c.excessDebt) || 0) - reduceAmt);
        const updatedOther = { ...c, excessDebt: nextDebt };
        realtime.saveClient(updatedOther);
        return updatedOther;
      }));
    }

    const removedOpsCount = result.deletedTransactionsCount || 0;
    const summarySuffix = removedOpsCount > 0
      ? ` — وتم حذف وعكس ${removedOpsCount} عملية مالية بالكامل من الحسابات والأرصدة`
      : '';
    showToast(
      `تم حذف "${result.deletedMeta.title}" للعميل "${targetClient.name}"${summarySuffix}`,
      'success'
    );
    return result.deletedMeta;
  };

  const deleteClient = (clientId) => {
    if (!requirePermission('allowDelete')) return false;
    const client = clients.find(c => c.id === clientId);
    if (!client) return;

    // Move to Trash
    const trashedClient = {
      ...client,
      deletedAt: new Date().toISOString()
    };
    setTrash(prev => ({
      ...prev,
      clients: [trashedClient, ...(prev.clients || []).filter(c => c.id !== clientId)]
    }));

    setClients(prev => prev.filter(c => c.id !== clientId));
    realtime.deleteClient(clientId);
    showToast(`تم نقل العميل "${client.name}" إلى سلة المحذوفات`, 'info');
  };

  // Wallet Management
  const addWallet = (clientId, { phoneNumber, label = '', totalLimit = 200000, carrier = '', walletType = 'vodafone_cash' }) => {
    if (!requirePermission('allowAddClient')) return null;
    const resolvedType = normalizeClientWalletType(walletType);
    const typeMeta = getClientWalletTypeMeta(resolvedType);
    const usesLimit = hasWalletLimit(resolvedType);
    const cleanPhone = cleanClientWalletNumber(phoneNumber, resolvedType, { trim: true });
    if (!isValidClientWalletNumber(cleanPhone, resolvedType)) {
      showToast(
        getClientWalletNumberError(cleanPhone, resolvedType) ||
          'رقم المحفظة غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً',
        'error'
      );
      return null;
    }

    // ✅ Allow client numbers to repeat across DIFFERENT daily shifts, but block duplicates in the SAME shift
    const targetClient = clients.find(c => c.id === clientId);
    const sameShiftDup = findClientSameShiftDuplicateWallet(targetClient, cleanPhone, null, new Date(), resolvedType);
    if (sameShiftDup) {
      showToast(`⚠️ تنبيه: ${typeMeta.isNameAccount ? 'الاسم' : 'الرقم'} (${cleanPhone}) مكرر ومسجل بالفعل لنفس العميل "${targetClient?.name || ''}" في نفس اليومية الحالية!`, 'error');
      return null;
    }

    const cleanLimit = usesLimit ? (Number(totalLimit) || 200000) : 0;
    const activeShift = targetClient?.dailyShift?.isActive ? targetClient.dailyShift : null;

    const newWallet = {
      id: `wallet-${Date.now()}`,
      phoneNumber: cleanPhone,
      walletType: resolvedType,
      carrier: resolvedType === 'vodafone_cash' ? (carrier || getEgyptianCarrier(cleanPhone)?.id || '') : resolvedType,
      label: (label || '').trim() || (resolvedType === 'vodafone_cash' ? 'محفظة جديدة' : typeMeta.name),
      totalLimit: cleanLimit,
      shiftId: activeShift?.shiftId || null,
      shiftBusinessDate: activeShift?.businessDate || getTodayString(),
      createdAt: new Date().toISOString()
    };

    setClients(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          return {
            ...c,
            wallets: [...(c.wallets || []), newWallet]
          };
        }
        return c;
      });
      const updated = next.find(c => c.id === clientId);
      if (updated) realtime.saveClient(updated);
      return next;
    });

    showToast(
      usesLimit
        ? `تمت إضافة رقم ${typeMeta.name} (${cleanPhone}) بليميت ${formatCurrency(cleanLimit)}`
        : `تمت إضافة ${typeMeta.isNameAccount ? 'حساب' : 'رقم'} ${typeMeta.name} (${cleanPhone})`
    );
    return newWallet;
  };

  const updateWallet = (clientId, walletId, updatedFields) => {
    if (!requirePermission('allowEdit')) return false;
    const fieldsToUpdate = { ...updatedFields };
    const targetClient = clients.find(c => c.id === clientId);
    const existingWallet = targetClient?.wallets?.find(w => w.id === walletId);
    const resolvedType = normalizeClientWalletType(fieldsToUpdate.walletType ?? existingWallet?.walletType ?? 'vodafone_cash');
    const typeMeta = getClientWalletTypeMeta(resolvedType);
    const usesLimit = hasWalletLimit(resolvedType);

    if (!usesLimit) {
      fieldsToUpdate.totalLimit = 0;
    }

    if (fieldsToUpdate.phoneNumber !== undefined || fieldsToUpdate.walletType !== undefined) {
      const rawPhone = fieldsToUpdate.phoneNumber !== undefined ? fieldsToUpdate.phoneNumber : (existingWallet?.phoneNumber || '');
      const cleanPhone = cleanClientWalletNumber(rawPhone, resolvedType, { trim: true });
      if (!isValidClientWalletNumber(cleanPhone, resolvedType)) {
        showToast(
          getClientWalletNumberError(cleanPhone, resolvedType) ||
            'رقم المحفظة غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً',
          'error'
        );
        return false;
      }

      const sameShiftDup = findClientSameShiftDuplicateWallet(targetClient, cleanPhone, walletId, new Date(), resolvedType);
      if (sameShiftDup) {
        showToast(`⚠️ تنبيه: ${typeMeta.isNameAccount ? 'الاسم' : 'الرقم'} (${cleanPhone}) مكرر ومسجل بالفعل لنفس العميل "${targetClient?.name || ''}" في نفس اليومية!`, 'error');
        return false;
      }

      fieldsToUpdate.phoneNumber = cleanPhone;
      fieldsToUpdate.walletType = resolvedType;
      fieldsToUpdate.carrier = resolvedType === 'vodafone_cash'
        ? (fieldsToUpdate.carrier ?? existingWallet?.carrier ?? getEgyptianCarrier(cleanPhone)?.id ?? '')
        : resolvedType;
    }

    setClients(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          return {
            ...c,
            wallets: (c.wallets || []).map(w =>
              w.id === walletId ? { ...w, ...fieldsToUpdate } : w
            )
          };
        }
        return c;
      });
      const updated = next.find(c => c.id === clientId);
      if (updated) realtime.saveClient(updated);
      return next;
    });
    showToast('تم تحديث بيانات المحفظة والليميت');
    return true;
  };

  const deleteWallet = (clientId, walletId) => {
    if (!requirePermission('allowDelete')) return false;
    const client = clients.find(c => c.id === clientId);
    const wallet = client?.wallets?.find(w => w.id === walletId);
    if (!wallet) return;

    // Move to Trash
    const trashedWallet = {
      ...wallet,
      clientId,
      clientName: client?.name || 'عميل',
      deletedAt: new Date().toISOString()
    };
    setTrash(prev => ({
      ...prev,
      wallets: [trashedWallet, ...(prev.wallets || []).filter(w => w.id !== walletId)]
    }));

    setClients(prev => {
      const next = prev.map(c => {
        if (c.id === clientId) {
          return {
            ...c,
            wallets: (c.wallets || []).filter(w => w.id !== walletId)
          };
        }
        return c;
      });
      const updated = next.find(c => c.id === clientId);
      if (updated) realtime.saveClient(updated);
      return next;
    });
    showToast(`تم نقل المحفظة (${wallet.phoneNumber}) إلى سلة المحذوفات`, 'info');
  };

  // ==========================================
  // SHOP WALLETS MANAGEMENT (أرقام وخطوط المحل الشخصية)
  // ==========================================
  const addShopWallet = ({ phoneNumber, label = 'خط المحل', totalLimit = 200000, initialBalance = 0, carrier = '' }) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return null;
    const cleanPhone = cleanEgyptianPhone(phoneNumber);
    if (!isValidEgyptianPhone(cleanPhone)) {
      showToast(getEgyptianPhoneError(cleanPhone) || 'رقم الخط غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً', 'error');
      return null;
    }
    const dupShopWallet = findShopDuplicateWallet(shopWallets, cleanPhone);
    if (dupShopWallet) {
      showToast(`⚠️ تنبيه: رقم خط المحل (${cleanPhone}) مكرر ومسجل بالفعل باسم "${dupShopWallet.label}"!`, 'error');
      return null;
    }
    const cleanLimit = Number(totalLimit) || 200000;
    const initBal = Math.max(0, Number(initialBalance) || 0);
    const isInitOverCap = initBal > cleanLimit;

    const newWallet = {
      id: `shop-wallet-${Date.now()}`,
      phoneNumber: cleanPhone,
      carrier: carrier || getEgyptianCarrier(cleanPhone)?.id || '',
      label: label.trim() || 'خط المحل',
      totalLimit: cleanLimit,
      balance: initBal,
      costBalance: initBal,
      lastCostRate: 1,
      hasTrackedCostBasis: false,
      monthlyInflowMonth: getCurrentMonthKey(),
      monthlyInflowExtra: initBal,
      isShopWallet: true,
      createdAt: new Date().toISOString()
    };

    setShopWallets(prev => [newWallet, ...prev]);

    if (initBal > 0) {
      setTreasury(prev => ({
        ...prev,
        vodafoneCash: (Number(prev.vodafoneCash) || 0) + initBal,
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-init-vf`,
            date: new Date().toISOString(),
            type: 'deposit',
            channel: 'vodafoneCash',
            amount: initBal,
            notes: `رصيد افتتاحي عند إضافة خط المحل: ${newWallet.label} (${cleanPhone})`
          },
          ...(prev.history || [])
        ]
      }));
    }

    if (isInitOverCap) {
      showToast(
        `تمت إضافة خط المحل (${cleanPhone}) — ⚠️ تنبيه: رصيد السيولة (${formatCurrency(initBal)}) يتجاوز ${formatCurrency(cleanLimit)}!`,
        'warning'
      );
    } else {
      showToast(`تمت إضافة خط المحل (${cleanPhone}) بليميت ${formatCurrency(cleanLimit)}`);
    }
    return newWallet;
  };

  const updateShopWallet = (walletId, updatedFields) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const existingWallet = shopWallets.find(w => w.id === walletId);
    const fieldsToUpdate = { ...updatedFields };
    if (fieldsToUpdate.phoneNumber) {
      const cleanPhone = cleanEgyptianPhone(fieldsToUpdate.phoneNumber);
      if (!isValidEgyptianPhone(cleanPhone)) {
        showToast(getEgyptianPhoneError(cleanPhone) || 'رقم الخط غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً', 'error');
        return false;
      }
      const dupShopWallet = findShopDuplicateWallet(shopWallets, cleanPhone, walletId);
      if (dupShopWallet) {
        showToast(`⚠️ تنبيه: رقم خط المحل (${cleanPhone}) مكرر ومسجل بالفعل باسم "${dupShopWallet.label}"!`, 'error');
        return false;
      }
      fieldsToUpdate.phoneNumber = cleanPhone;
    }

    let shopLiquidityOverWarning = false;
    if (fieldsToUpdate.balance !== undefined && existingWallet) {
      const newBal = Math.max(0, Number(fieldsToUpdate.balance) || 0);
      const oldBal = Number(existingWallet.balance) || 0;
      const diff = newBal - oldBal;

      const capLimit = fieldsToUpdate.totalLimit !== undefined ? (Number(fieldsToUpdate.totalLimit) || 200000) : (Number(existingWallet.totalLimit) || 200000);
      if (newBal > capLimit) {
        shopLiquidityOverWarning = true;
      }

      if (diff > 0) {
        const previewWallet = {
          ...existingWallet,
          totalLimit: capLimit,
          isShopWallet: true
        };
        const wStats = calculateWalletStats(previewWallet, transactions);
        if (diff > wStats.remainingIncomingLimit) {
          shopLiquidityOverWarning = true;
        }
        const curMonth = getCurrentMonthKey();
        const prevExtra = existingWallet.monthlyInflowMonth === curMonth ? (Number(existingWallet.monthlyInflowExtra) || 0) : 0;
        fieldsToUpdate.monthlyInflowMonth = curMonth;
        fieldsToUpdate.monthlyInflowExtra = prevExtra + diff;
      }

      fieldsToUpdate.balance = newBal;

      if (diff !== 0) {
        setTreasury(prev => ({
          ...prev,
          vodafoneCash: Math.max(0, (Number(prev.vodafoneCash) || 0) + diff),
          lastUpdated: new Date().toISOString(),
          history: [
            {
              id: `mov-${Date.now()}-adj-vf`,
              date: new Date().toISOString(),
              type: 'adjustment',
              channel: 'vodafoneCash',
              amount: Math.abs(diff),
              isIncrease: diff >= 0,
              notes: `تعديل رصيد خط فودافون كاش (${fieldsToUpdate.label || existingWallet.label}): الفرق ${diff >= 0 ? '+' : ''}${formatCurrency(diff)}`
            },
            ...(prev.history || [])
          ]
        }));
      }
    }

    setShopWallets(prev => prev.map(w =>
      w.id === walletId ? { ...w, ...fieldsToUpdate } : w
    ));
    if (shopLiquidityOverWarning) {
      showToast('تم حفظ بيانات الخط — ⚠️ تنبيه: رصيد السيولة يتجاوز حد الـ 200,000 ج.م!', 'warning');
    } else {
      showToast('تم تحديث بيانات خط المحل بنجاح');
    }
  };

  const deleteShopWallet = (walletId) => {
    if (!requirePermission('allowDelete')) return false;
    const wallet = shopWallets.find(w => w.id === walletId);
    if (!wallet) return;

    // Move to Trash
    const trashedWallet = {
      ...wallet,
      isShopWallet: true,
      clientName: 'أرقام وخطوط المحل',
      deletedAt: new Date().toISOString()
    };
    setTrash(prev => ({
      ...prev,
      wallets: [trashedWallet, ...(prev.wallets || []).filter(w => w.id !== walletId)]
    }));

    const bal = Number(wallet.balance) || 0;
    if (bal > 0) {
      setTreasury(prev => ({
        ...prev,
        vodafoneCash: Math.max(0, (Number(prev.vodafoneCash) || 0) - bal),
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-del-vf`,
            date: new Date().toISOString(),
            type: 'withdraw',
            channel: 'vodafoneCash',
            amount: bal,
            notes: `خصم رصيد خط المحل المحذوف: ${wallet.label} (${wallet.phoneNumber})`
          },
          ...(prev.history || [])
        ]
      }));
    }

    setShopWallets(prev => prev.filter(w => w.id !== walletId));
    showToast(`تم نقل خط المحل (${wallet.phoneNumber}) إلى سلة المحذوفات`, 'info');
  };

  // ==========================================
  // SHOP INSTAPAY ACCOUNTS MANAGEMENT (حسابات إنستاباي المحل)
  // ==========================================
  const addInstapayAccount = ({
    accountName,
    handle = '',
    phone = '',
    bankName = '',
    initialBalance = 0,
    notes = '',
    isDefault = false
  }) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return null;
    const cleanHandle = (handle || '').trim();
    const cleanBank = (bankName || '').trim() || 'إنستاباي';

    const initBal = Math.max(0, Number(initialBalance) || 0);

    const newAccount = {
      id: `insta-${Date.now()}`,
      accountName: accountName?.trim() || (cleanHandle ? `حساب إنستاباي (${cleanHandle})` : `حساب إنستاباي (${cleanBank})`),
      handle: cleanHandle,
      phone: phone?.trim() || (cleanHandle ? (cleanEgyptianPhone(cleanHandle) || '') : ''),
      bankName: cleanBank,
      balance: initBal,
      costBalance: initBal,
      lastCostRate: 1,
      hasTrackedCostBasis: false,
      isDefault: Boolean(isDefault),
      notes: notes?.trim() || '',
      createdAt: new Date().toISOString()
    };

    setInstapayAccounts(prev => {
      let updated = prev;
      if (newAccount.isDefault) {
        updated = prev.map(a => ({ ...a, isDefault: false }));
      }
      return [newAccount, ...updated];
    });

    if (initBal > 0) {
      setTreasury(prev => ({
        ...prev,
        instapay: (Number(prev.instapay) || 0) + initBal,
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-init-insta`,
            date: new Date().toISOString(),
            type: 'deposit',
            channel: 'instapay',
            amount: initBal,
            notes: `رصيد افتتاحي عند إضافة حساب إنستاباي: ${newAccount.accountName}`
          },
          ...(prev.history || [])
        ]
      }));
    }

    showToast(`تمت إضافة حساب إنستاباي (${newAccount.accountName}) بنجاح!`, 'success');
    return newAccount;
  };

  const updateInstapayAccount = (id, updatedFields, options = {}) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const existingAcc = instapayAccounts.find(a => a.id === id);
    const fieldsToUpdate = { ...updatedFields };

    // Balance edits are strictly disallowed from profile editing; only allowed via treasury reconciliation
    if (!options?.allowBalanceChange) {
      delete fieldsToUpdate.balance;
    } else if (fieldsToUpdate.balance !== undefined && existingAcc) {
      const newBal = Math.max(0, Number(fieldsToUpdate.balance) || 0);
      const oldBal = Number(existingAcc.balance) || 0;
      const diff = newBal - oldBal;
      fieldsToUpdate.balance = newBal;

      if (diff !== 0) {
        setTreasury(prev => ({
          ...prev,
          instapay: Math.max(0, (Number(prev.instapay) || 0) + diff),
          lastUpdated: new Date().toISOString(),
          history: [
            {
              id: `mov-${Date.now()}-adj-insta`,
              date: new Date().toISOString(),
              type: 'adjustment',
              channel: 'instapay',
              amount: Math.abs(diff),
              isIncrease: diff >= 0,
              notes: `تعديل رصيد حساب إنستاباي (${fieldsToUpdate.accountName || existingAcc.accountName}): الفرق ${diff >= 0 ? '+' : ''}${formatCurrency(diff)}`
            },
            ...(prev.history || [])
          ]
        }));
      }
    }

    setInstapayAccounts(prev => {
      return prev.map(a => {
        if (a.id === id) {
          return { ...a, ...fieldsToUpdate };
        }
        if (fieldsToUpdate.isDefault && a.id !== id) {
          return { ...a, isDefault: false };
        }
        return a;
      });
    });
    showToast('تم تحديث بيانات حساب إنستاباي بنجاح');
  };

  const deleteInstapayAccount = (id) => {
    if (!requirePermission('allowDelete')) return false;
    const acc = instapayAccounts.find(a => a.id === id);
    if (!acc) return;

    const bal = Number(acc.balance) || 0;
    if (bal > 0) {
      setTreasury(prev => ({
        ...prev,
        instapay: Math.max(0, (Number(prev.instapay) || 0) - bal),
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-del-insta`,
            date: new Date().toISOString(),
            type: 'withdraw',
            channel: 'instapay',
            amount: bal,
            notes: `خصم رصيد حساب إنستاباي المحذوف: ${acc.accountName}`
          },
          ...(prev.history || [])
        ]
      }));
    }

    setInstapayAccounts(prev => prev.filter(a => a.id !== id));
    showToast(`تم حذف حساب إنستاباي (${acc.accountName})`, 'info');
  };

  // ==========================================
  // SHOP BANK ACCOUNTS MANAGEMENT (الحسابات البنكية للمحل)
  // ==========================================
  const addBankAccount = ({
    accountName,
    bankName = '',
    accountNumber = '',
    initialBalance = 0,
    notes = '',
    isDefault = false
  }) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return null;
    const cleanBank = (bankName || '').trim() || 'حساب بنكي';
    const cleanAccNum = (accountNumber || '').trim();
    const initBal = Math.max(0, Number(initialBalance) || 0);

    const newAccount = {
      id: `bank-${Date.now()}`,
      accountName: accountName?.trim() || `حساب - ${cleanBank}`,
      bankName: cleanBank,
      accountNumber: cleanAccNum,
      balance: initBal,
      isDefault: Boolean(isDefault),
      notes: notes?.trim() || '',
      createdAt: new Date().toISOString()
    };

    setBankAccountsList(prev => {
      let updated = prev;
      if (newAccount.isDefault) {
        updated = prev.map(a => ({ ...a, isDefault: false }));
      }
      return [newAccount, ...updated];
    });

    if (initBal > 0) {
      setTreasury(prev => ({
        ...prev,
        bankAccounts: (Number(prev.bankAccounts) || 0) + initBal,
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-init-bank`,
            date: new Date().toISOString(),
            type: 'deposit',
            channel: 'bankAccounts',
            amount: initBal,
            notes: `رصيد افتتاحي عند إضافة حساب بنكي: ${newAccount.accountName}`
          },
          ...(prev.history || [])
        ]
      }));
    }

    showToast(`تمت إضافة الحساب البنكي (${newAccount.accountName}) بنجاح!`, 'success');
    return newAccount;
  };

  const updateBankAccount = (id, updatedFields, options = {}) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const existingAcc = bankAccountsList.find(a => a.id === id);
    if (!existingAcc) return false;
    const fieldsToUpdate = { ...updatedFields };

    // Balance edits are strictly disallowed from profile editing; only allowed via treasury reconciliation
    if (!options?.allowBalanceChange) {
      delete fieldsToUpdate.balance;
    } else if (fieldsToUpdate.balance !== undefined) {
      const newBal = Math.max(0, Number(fieldsToUpdate.balance) || 0);
      const oldBal = Number(existingAcc.balance) || 0;
      const diff = newBal - oldBal;
      fieldsToUpdate.balance = newBal;

      if (diff !== 0) {
        setTreasury(prev => ({
          ...prev,
          bankAccounts: Math.max(0, (Number(prev.bankAccounts) || 0) + diff),
          lastUpdated: new Date().toISOString(),
          history: [
            {
              id: `mov-${Date.now()}-adj-bank`,
              date: new Date().toISOString(),
              type: 'adjustment',
              channel: 'bankAccounts',
              amount: Math.abs(diff),
              isIncrease: diff >= 0,
              notes: `تعديل رصيد الحساب البنكي (${fieldsToUpdate.accountName || existingAcc.accountName}): الفرق ${diff >= 0 ? '+' : ''}${formatCurrency(diff)}`
            },
            ...(prev.history || [])
          ]
        }));
      }
    }

    setBankAccountsList(prev => prev.map(a => {
      if (a.id === id) {
        return { ...a, ...fieldsToUpdate };
      }
      if (fieldsToUpdate.isDefault && a.id !== id) {
        return { ...a, isDefault: false };
      }
      return a;
    }));
    showToast('تم تحديث بيانات الحساب البنكي بنجاح');
    return true;
  };

  const deleteBankAccount = (id) => {
    if (!requirePermission('allowDelete')) return false;
    const acc = bankAccountsList.find(a => a.id === id);
    if (!acc) return false;

    const bal = Number(acc.balance) || 0;
    if (bal > 0) {
      setTreasury(prev => ({
        ...prev,
        bankAccounts: Math.max(0, (Number(prev.bankAccounts) || 0) - bal),
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-del-bank`,
            date: new Date().toISOString(),
            type: 'withdraw',
            channel: 'bankAccounts',
            amount: bal,
            notes: `خصم رصيد الحساب البنكي المحذوف: ${acc.accountName}`
          },
          ...(prev.history || [])
        ]
      }));
    }

    setBankAccountsList(prev => prev.filter(a => a.id !== id));
    showToast(`تم حذف الحساب البنكي (${acc.accountName})`, 'info');
    return true;
  };

  // ==========================================
  // INSTANT BALANCE ACCOUNTS (فوري / مصاري / أوباي)
  // ==========================================
  const addInstantBalanceAccount = ({
    provider,
    numberType,
    phoneNumber,
    label = '',
    notes = '',
    initialBalance = 0,
    cardAirBalance = 0
  }) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return null;
    const providerMeta = getInstantProvider(provider);
    if (!providerMeta) {
      showToast('يرجى اختيار الخدمة: فوري أو مصاري أو أوباي', 'error');
      return null;
    }
    const typeId = isValidInstantType(provider, numberType) ? numberType : getDefaultInstantType(provider);
    const cleanPhone = cleanInstantAccountNumber(phoneNumber);
    if (!cleanPhone) {
      showToast('يرجى إدخال رقم الحساب أو المكنة', 'error');
      return null;
    }
    const duplicate = instantBalanceAccounts.find(
      (a) => a.provider === provider && cleanInstantAccountNumber(a.phoneNumber) === cleanPhone
    );
    if (duplicate) {
      showToast(`هذا الرقم مسجل بالفعل على ${providerMeta.label}`, 'error');
      return null;
    }

    const initBal = Math.max(0, Number(initialBalance) || 0);
    const initCardAir = provider === 'fawry' ? Math.max(0, Number(cardAirBalance) || 0) : 0;
    const newAccount = {
      id: `instant-${Date.now()}`,
      provider,
      numberType: typeId,
      phoneNumber: cleanPhone,
      label: (label || '').trim(),
      notes: (notes || '').trim(),
      balance: initBal,
      costBalance: initBal,
      lastCostRate: 1,
      hasTrackedCostBasis: false,
      ...(provider === 'fawry' ? { cardAirBalance: initCardAir } : {}),
      createdAt: new Date().toISOString()
    };

    setInstantBalanceAccounts((prev) => [newAccount, ...prev]);
    showToast(`تمت إضافة رقم ${providerMeta.label} بنجاح`, 'success');
    return newAccount;
  };

  const updateInstantBalanceAccount = (id, updatedFields, options = {}) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const existing = instantBalanceAccounts.find((a) => a.id === id);
    if (!existing) return;

    const fieldsToUpdate = { ...updatedFields };
    const nextProvider = fieldsToUpdate.provider || existing.provider;
    const providerMeta = getInstantProvider(nextProvider);
    if (!providerMeta) {
      showToast('الخدمة المحددة غير صحيحة', 'error');
      return;
    }
    fieldsToUpdate.provider = nextProvider;

    if (fieldsToUpdate.numberType !== undefined && !isValidInstantType(nextProvider, fieldsToUpdate.numberType)) {
      showToast('نوع الرقم غير متاح لهذه الخدمة', 'error');
      return;
    }
    if (fieldsToUpdate.phoneNumber) {
      const cleanPhone = cleanInstantAccountNumber(fieldsToUpdate.phoneNumber);
      if (!cleanPhone) {
        showToast('يرجى إدخال رقم الحساب أو المكنة', 'error');
        return;
      }
      const duplicate = instantBalanceAccounts.find(
        (a) => a.id !== id && a.provider === nextProvider && cleanInstantAccountNumber(a.phoneNumber) === cleanPhone
      );
      if (duplicate) {
        showToast(`هذا الرقم مسجل بالفعل على ${providerMeta.label}`, 'error');
        return;
      }
      fieldsToUpdate.phoneNumber = cleanPhone;
    }
    if (!options?.allowBalanceChange) {
      delete fieldsToUpdate.balance;
      delete fieldsToUpdate.cardAirBalance;
    } else {
      if (fieldsToUpdate.balance !== undefined) {
        fieldsToUpdate.balance = Math.max(0, Number(fieldsToUpdate.balance) || 0);
      }
      if (nextProvider === 'fawry') {
        if (fieldsToUpdate.cardAirBalance !== undefined) {
          fieldsToUpdate.cardAirBalance = Math.max(0, Number(fieldsToUpdate.cardAirBalance) || 0);
        }
      } else {
        fieldsToUpdate.cardAirBalance = 0;
      }
    }

    setInstantBalanceAccounts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...fieldsToUpdate } : a))
    );
    showToast('تم تحديث بيانات رقم الرصيد الفوري بنجاح');
  };

  const deleteInstantBalanceAccount = (id) => {
    if (!requirePermission('allowDelete')) return false;
    const acc = instantBalanceAccounts.find((a) => a.id === id);
    if (!acc) return;
    setInstantBalanceAccounts((prev) => prev.filter((a) => a.id !== id));
    const name = getInstantProvider(acc.provider)?.label || acc.provider;
    showToast(`تم حذف رقم ${name} (${acc.phoneNumber})`, 'info');
  };

  /**
   * Converts main balance to card/air balance on the same Fawry Master account.
   */
  const transferFawryMainToCardAir = (accountId, amount, notes = '') => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const acc = instantBalanceAccounts.find((a) => a.id === accountId);
    if (!acc) {
      showToast('حساب فوري غير موجود', 'error');
      return false;
    }
    const res = transferFawryMainToCardAirBalance(acc, amount);
    if (!res.ok) {
      showToast(res.error, 'error');
      return false;
    }
    if (!claimUniqueOperation('fawry_card_air', [accountId, res.amount])) {
      return false;
    }

    setInstantBalanceAccounts((prev) =>
      prev.map((a) => (a.id === accountId ? res.account : a))
    );

    const accTitle = acc.label?.trim() || acc.phoneNumber;
    const noteSuffix = notes.trim() ? ` — ${notes.trim()}` : '';
    setTreasury((prev) => ({
      ...prev,
      lastUpdated: new Date().toISOString(),
      history: [
        {
          id: `mov-${Date.now()}-fawry-ca`,
          date: new Date().toISOString(),
          type: 'fawry_card_air_transfer',
          channel: 'instantBalance',
          amount: res.amount,
          isIncrease: true,
          notes: `تحويل داخلي على خط فوري ماستر (${accTitle}) من الرصيد الأساسي إلى رصيد كارت وهوا: ${formatCurrency(res.amount)}${noteSuffix}`
        },
        ...(prev.history || [])
      ]
    }));

    showToast(
      `تم تحويل ${formatCurrency(res.amount)} من الرصيد الأساسي إلى رصيد كارت وهوا (${accTitle}) بنجاح!`,
      'success'
    );
    return true;
  };

  // تحويل مباشر من حسابات إنستاباي المحل
  const transferFromInstapay = ({
    instapayAccountId,
    amount,
    recipient,
    recipientClientId = null,
    recipientClientName = null,
    recipientWalletId = null,
    recordClientRecharge = false,
    commissionMode = 'none',
    commissionFactor = null,
    commissionAmount = 0,
    amountAfterCommission = null,
    paymentType = 'deferred',
    immediatePaymentMethod = 'cash',
    immediatePaidAmount = null,
    immediateRawPaidAmount = null,
    immediateShopWalletId = null,
    immediateInstapayAccountId = null,
    immediateInstantBalanceAccountId = null,
    transactionCode,
    notes = '',
    date = null
  }) => {
    if (!requirePermission('allowNewTransfer')) return null;
    const acc = instapayAccounts.find(a => a.id === instapayAccountId);
    if (!acc) {
      showToast('حساب إنستاباي غير موجود أو تم حذفه', 'error');
      return null;
    }

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      showToast('يرجى إدخال مبلغ تحويل صحيح أكبر من 0', 'error');
      return null;
    }

    if (numAmount > INSTAPAY_SINGLE_TX_LIMIT) {
      showToast(
        `الحد الأقصى للتحويل في العملية الواحدة عبر إنستاباي هو ${formatCurrency(INSTAPAY_SINGLE_TX_LIMIT)}!`,
        'error'
      );
      return null;
    }

    const instaStats = calculateInstapayAccountStats(acc, transactions, getLocalDateString(date || new Date()));
    if (instaStats.isDailyTransferExhausted) {
      showToast(
        `تم بلوغ الحد الأقصى للتحويل اليومي من حساب إنستاباي (${formatCurrency(INSTAPAY_DAILY_TRANSFER_LIMIT)} في اليوم).`,
        'error'
      );
      return null;
    }

    if (numAmount > instaStats.remainingDailyTransfer) {
      showToast(
        `المبلغ يتجاوز الحد اليومي المتبقي لحساب (${acc.accountName})! المتاح اليوم: ${formatCurrency(instaStats.remainingDailyTransfer)} من أصل ${formatCurrency(INSTAPAY_DAILY_TRANSFER_LIMIT)}.`,
        'error'
      );
      return null;
    }

    const serviceFee = calculateInstapayServiceFee(numAmount);
    const totalDebited = Number((numAmount + serviceFee).toFixed(2));
    const curBal = Number(acc.balance) || 0;
    if (totalDebited > curBal) {
      showToast(
        `الرصيد المتاح في حساب (${acc.accountName}) هو (${formatCurrency(curBal)}) ولا يكفي لتحويل (${formatCurrency(numAmount)}) + رسوم خدمة (${formatCurrency(serviceFee)}) = (${formatCurrency(totalDebited)})!`,
        'error'
      );
      return null;
    }

    if (!claimUniqueOperation('instapay_transfer', [instapayAccountId, numAmount, recipient, recipientClientId, recipientWalletId])) {
      return null;
    }

    const dateObj = date ? new Date(date) : new Date();
    const dateOnly = getLocalDateString(dateObj);
    const timeStr = formatTimeArabic(dateObj);
    const code = (transactionCode || `INSTA-${Math.floor(100000 + Math.random() * 900000)}`).trim();
    const clientChargeAmount = amountAfterCommission !== null && amountAfterCommission !== undefined
      ? Number(amountAfterCommission)
      : numAmount;
    const commAmtNum = Number(commissionAmount) || 0;
    const hasSaleCommission = commissionMode !== 'none' && commAmtNum > 0;
    const commissionNotePart = hasSaleCommission
      ? ` (${commissionMode === 'add' ? 'إضافة عمولة' : 'خصم عمولة'} ${formatCurrency(commAmtNum)} = ${formatCurrency(clientChargeAmount)})`
      : '';

    const derivedCostBasis = totalDebited;
    const derivedSaleProfit = Number((clientChargeAmount - derivedCostBasis).toFixed(2));
    const shouldTrackSaleProfit =
      hasSaleCommission || serviceFee > 0 || Math.abs(derivedSaleProfit) >= 0.01;

    // 1. Update InstaPay Account Balance & proportional costBalance (principal + service fee)
    setInstapayAccounts(prev => prev.map(a =>
      a.id === instapayAccountId
        ? debitAccountWithCostBasis(a, totalDebited, totalDebited)
        : a
    ));

    // 2. Deduct from Treasury InstaPay (principal + service fee)
    const feeDesc = serviceFee > 0 ? ` + رسوم خدمة ${formatCurrency(serviceFee)}` : '';
    setTreasury(prev => ({
      ...prev,
      instapay: Math.max(0, Number(((Number(prev.instapay) || 0) - totalDebited).toFixed(2))),
      lastUpdated: new Date().toISOString(),
      history: [
        {
          id: `mov-${Date.now()}-insta-out`,
          date: dateObj.toISOString(),
          type: 'withdraw',
          channel: 'instapay',
          amount: totalDebited,
          notes: notes.trim()
            ? `تحويل إنستاباي: ${notes.trim()} (من ${acc.accountName}${feeDesc})${commissionNotePart}`
            : `تحويل إنستاباي من ${acc.accountName} إلى ${recipientClientName ? `العميل: ${recipientClientName}` : recipient} (${formatCurrency(numAmount)}${feeDesc})${commissionNotePart}`
        },
        ...(prev.history || [])
      ]
    }));

    // 3. Record in Transactions Ledger
    const newTx = {
      id: createUniqueId('tx-insta'),
      type: 'transfer_out',
      paymentMethod: 'instapay',
      instapayAccountId: acc.id,
      instapayAccountName: acc.accountName,
      instapayHandle: acc.handle,
      walletPhone: acc.handle || acc.phone,
      walletLabel: acc.accountName,
      amount: numAmount,
      serviceFee,
      totalDebited,
      commissionMode,
      commissionFactor,
      commissionAmount: commAmtNum,
      amountAfterCommission: clientChargeAmount,
      ...(shouldTrackSaleProfit
        ? {
            saleAmount: clientChargeAmount,
            costBasis: derivedCostBasis,
            costRate: 1,
            saleProfit: derivedSaleProfit
          }
        : {}),
      limitAfter: Math.max(0, Number((instaStats.remainingDailyTransfer - numAmount).toFixed(2))),
      recipientPhone: recipient,
      recipientClientId: recipientClientId || null,
      recipientClientName: recipientClientName || null,
      recipientWalletId: recipientWalletId || null,
      transactionCode: code,
      fee: 0,
      notes: (notes.trim() || `تحويل إنستاباي من ${acc.accountName} إلى ${recipientClientName ? `العميل: ${recipientClientName}` : recipient}`) + `${serviceFee > 0 ? ` (رسوم خدمة ${formatCurrency(serviceFee)})` : ''}${commissionNotePart}`,
      performedBy: activeActorName,
      date: dateObj.toISOString(),
      dateOnly,
      time: timeStr
    };

    setTransactions(prev => [newTx, ...prev]);
    realtime.addTransaction(newTx);

    // 4. If recorded as Client Recharge (works seamlessly with or without a service-specific wallet on the client)
    if (recordClientRecharge && recipientClientId) {
      const targetClient = clients.find(c => c.id === recipientClientId) || null;
      const directWalletFallback = !recipientWalletId && targetClient
        ? {
            id: null,
            phoneNumber: recipient && recipient !== targetClient.name ? recipient : (targetClient.whatsappPhone || ''),
            label: `إنستاباي (${acc.accountName})`,
            walletType: 'instapay',
            isShopWallet: false
          }
        : null;
      const rechargeRes = addRecharge({
        clientId: recipientClientId,
        walletId: recipientWalletId || null,
        explicitClient: !recipientWalletId ? targetClient : null,
        explicitWallet: directWalletFallback,
        amount: clientChargeAmount,
        rawAmount: numAmount,
        hasPresetClientCommission: hasSaleCommission,
        clientCommissionMode: commissionMode,
        clientCommissionFactor: commissionFactor,
        clientCommissionAmt: commAmtNum,
        paymentType,
        paymentMethod: immediatePaymentMethod,
        paidAmount: immediatePaidAmount,
        rawPaidAmount: immediateRawPaidAmount ?? clientChargeAmount,
        shopWalletId: immediateShopWalletId,
        instapayAccountId: immediateInstapayAccountId,
        instantBalanceAccountId: immediateInstantBalanceAccountId,
        isInstapayFunded: true,
        skipDuplicateCheck: true,
        notes: `${paymentType === 'immediate' ? '(سداد فوري) ' : '(آجل) '}شحن رصيد محول من إنستاباي المحل (${acc.accountName}) - كود ${code}${commissionNotePart}`,
        date: dateObj.toISOString()
      });
      if (rechargeRes) {
        showToast(
          paymentType === 'immediate'
            ? `تم التحويل من إنستاباي وشحن رصيد "${recipientClientName}" مع تسجيل السداد الفوري في الخزينة!`
            : `تم خصم ${formatCurrency(numAmount)} من حساب إنستاباي وقيد ${formatCurrency(clientChargeAmount)} كمديونية (آجل) على العميل "${recipientClientName}"!`,
          'success'
        );
      }
    } else {
      showToast(`تم إتمام تحويل إنستاباي بقيمة ${formatCurrency(numAmount)} بنجاح!`, 'success');
    }

    triggerConfetti();
    return newTx;
  };

  /**
   * Direct transfer OUT from an Instant Balance account (Fawry / Opay / Masary).
   */
  const transferFromInstantBalance = ({
    instantBalanceAccountId,
    balanceTarget = 'main',
    targetRetailMachineId = null,
    amount,
    recipient,
    recipientClientId = null,
    recipientClientName = null,
    recipientWalletId = null,
    recordClientRecharge = false,
    commissionMode = 'none',
    commissionFactor = null,
    commissionAmount = 0,
    amountAfterCommission = null,
    paymentType = 'deferred',
    immediatePaymentMethod = 'cash',
    immediatePaidAmount = null,
    immediateRawPaidAmount = null,
    immediateShopWalletId = null,
    immediateInstapayAccountId = null,
    immediateInstantBalanceAccountId = null,
    transactionCode,
    notes = '',
    date = null
  }) => {
    if (!requirePermission('allowNewTransfer')) return null;
    const acc = instantBalanceAccounts.find((a) => a.id === instantBalanceAccountId);
    if (!acc) {
      showToast('حساب الرصيد الفوري غير موجود أو تم حذفه', 'error');
      return null;
    }

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      showToast('يرجى إدخال مبلغ تحويل صحيح أكبر من 0', 'error');
      return null;
    }

    const targetRetailAcc = targetRetailMachineId
      ? instantBalanceAccounts.find(
          (a) => a.id === targetRetailMachineId && a.provider === 'fawry' && a.numberType === 'retail_machine'
        )
      : null;
    if (targetRetailMachineId && !targetRetailAcc) {
      showToast('مكنة التجزئة المحددة غير موجودة', 'error');
      return null;
    }
    if (targetRetailAcc && targetRetailAcc.id === acc.id) {
      showToast('اختر مكنة تجزئة مختلفة عن الحساب المحوّل منه', 'error');
      return null;
    }

    const resolvedTarget = acc.provider === 'fawry' && balanceTarget === 'card_air' ? 'card_air' : 'main';
    const curAvail = resolvedTarget === 'card_air' ? (Number(acc.cardAirBalance) || 0) : (Number(acc.balance) || 0);
    const provLabel = getInstantProvider(acc.provider)?.label || acc.provider;
    const accDisplayName = acc.label?.trim() || acc.phoneNumber;

    if (numAmount > curAvail) {
      showToast(
        `الرصيد المتاح في ${provLabel} (${accDisplayName}) هو ${formatCurrency(curAvail)} ولا يكفي لتحويل ${formatCurrency(numAmount)}!`,
        'error'
      );
      return null;
    }

    if (!claimUniqueOperation('instant_transfer', [instantBalanceAccountId, resolvedTarget, targetRetailMachineId || '', numAmount, recipient, recipientClientId, recipientWalletId])) {
      return null;
    }

    const dateObj = date ? new Date(date) : new Date();
    const dateOnly = getLocalDateString(dateObj);
    const timeStr = formatTimeArabic(dateObj);
    const code = (transactionCode || `INST-${Math.floor(100000 + Math.random() * 900000)}`).trim();
    const clientChargeAmount = targetRetailAcc
      ? numAmount
      : (amountAfterCommission !== null && amountAfterCommission !== undefined
          ? Number(amountAfterCommission)
          : numAmount);
    const commAmtNum = targetRetailAcc ? 0 : (Number(commissionAmount) || 0);
    const hasSaleCommission = !targetRetailAcc && commissionMode !== 'none' && commAmtNum > 0;
    const commissionNotePart = hasSaleCommission
      ? ` (${commissionMode === 'add' ? 'إضافة عمولة' : 'خصم عمولة'} ${formatCurrency(commAmtNum)} = ${formatCurrency(clientChargeAmount)})`
      : '';

    const accCostInfo = resolvedTarget === 'card_air'
      ? { hasCostBasis: false, costRate: 1 }
      : getShopWalletCostRate(acc);
    const derivedCostBasis = Number((numAmount * accCostInfo.costRate).toFixed(2));
    const derivedSaleProfit = targetRetailAcc ? 0 : Number((clientChargeAmount - derivedCostBasis).toFixed(2));
    const shouldTrackSaleProfit = !targetRetailAcc && (accCostInfo.hasCostBasis || hasSaleCommission || Math.abs(derivedSaleProfit) >= 0.01);

    setInstantBalanceAccounts((prev) => prev.map((a) => {
      if (a.id === acc.id) {
        if (resolvedTarget === 'card_air') {
          return {
            ...a,
            cardAirBalance: Math.max(0, Number(((Number(a.cardAirBalance) || 0) - numAmount).toFixed(2)))
          };
        }
        return debitAccountWithCostBasis(a, numAmount, derivedCostBasis);
      }
      if (targetRetailAcc && a.id === targetRetailAcc.id) {
        return creditInstantAccountBalance(a, numAmount, derivedCostBasis, 'main');
      }
      return a;
    }));

    const targetDesc = acc.provider === 'fawry'
      ? (resolvedTarget === 'card_air' ? ' [كارت وهوا]' : ' [الأساسي]')
      : '';
    const retailTargetLabel = targetRetailAcc ? (targetRetailAcc.label?.trim() || targetRetailAcc.phoneNumber) : '';
    const destinationDesc = targetRetailAcc
      ? `مكنة التجزئة: ${retailTargetLabel}`
      : (recipientClientName ? `العميل: ${recipientClientName}` : recipient);

    setTreasury((prev) => ({
      ...prev,
      lastUpdated: new Date().toISOString(),
      history: [
        {
          id: `mov-${Date.now()}-inst-out`,
          date: dateObj.toISOString(),
          type: targetRetailAcc ? 'transfer' : 'withdraw',
          channel: 'instantBalance',
          amount: numAmount,
          notes: notes.trim()
            ? `تحويل ${provLabel}${targetDesc}: ${notes.trim()} (من ${accDisplayName} ← ${destinationDesc})${commissionNotePart}`
            : `تحويل ${provLabel}${targetDesc} من ${accDisplayName} إلى ${destinationDesc} (${formatCurrency(numAmount)})${commissionNotePart}`
        },
        ...(prev.history || [])
      ]
    }));

    const newTx = {
      id: createUniqueId('tx-inst'),
      type: 'transfer_out',
      paymentMethod: acc.provider,
      instantBalanceAccountId: acc.id,
      instantProvider: acc.provider,
      instantProviderLabel: provLabel,
      instantBalanceTarget: resolvedTarget,
      targetRetailMachineId: targetRetailAcc?.id || null,
      targetRetailMachineLabel: retailTargetLabel || null,
      walletPhone: acc.phoneNumber,
      walletLabel: accDisplayName,
      amount: numAmount,
      commissionMode: targetRetailAcc ? 'none' : commissionMode,
      commissionFactor: targetRetailAcc ? null : commissionFactor,
      commissionAmount: commAmtNum,
      amountAfterCommission: clientChargeAmount,
      ...(shouldTrackSaleProfit
        ? {
            saleAmount: clientChargeAmount,
            costBasis: derivedCostBasis,
            costRate: accCostInfo.costRate,
            saleProfit: derivedSaleProfit
          }
        : {}),
      recipientPhone: targetRetailAcc ? targetRetailAcc.phoneNumber : recipient,
      recipientClientId: !targetRetailAcc ? (recipientClientId || null) : null,
      recipientClientName: !targetRetailAcc ? (recipientClientName || null) : null,
      recipientWalletId: !targetRetailAcc ? (recipientWalletId || null) : null,
      transactionCode: code,
      fee: 0,
      notes: (notes.trim() || `تحويل ${provLabel}${targetDesc} من ${accDisplayName} إلى ${destinationDesc}`) + commissionNotePart,
      performedBy: activeActorName,
      date: dateObj.toISOString(),
      dateOnly,
      time: timeStr
    };

    setTransactions((prev) => [newTx, ...prev]);
    realtime.addTransaction(newTx);

    if (!targetRetailAcc && recordClientRecharge && recipientClientId) {
      const targetClient = clients.find((c) => c.id === recipientClientId) || null;
      const directWalletFallback = !recipientWalletId && targetClient
        ? {
            id: null,
            phoneNumber: recipient && recipient !== targetClient.name ? recipient : (targetClient.whatsappPhone || ''),
            label: `${provLabel}${targetDesc}`,
            walletType: acc.provider,
            isShopWallet: false
          }
        : null;
      addRecharge({
        clientId: recipientClientId,
        walletId: recipientWalletId || null,
        explicitClient: !recipientWalletId ? targetClient : null,
        explicitWallet: directWalletFallback,
        amount: numAmount,
        rawAmount: numAmount,
        hasPresetClientCommission: true,
        clientCommissionMode: 'none',
        clientCommissionFactor: null,
        clientCommissionAmt: 0,
        paymentType,
        paymentMethod: immediatePaymentMethod,
        paidAmount: immediatePaidAmount,
        rawPaidAmount: immediateRawPaidAmount ?? clientChargeAmount,
        shopWalletId: immediateShopWalletId,
        instapayAccountId: immediateInstapayAccountId,
        instantBalanceAccountId: immediateInstantBalanceAccountId,
        skipDuplicateCheck: true,
        notes: `${paymentType === 'immediate' ? '(سداد فوري) ' : '(آجل) '}شحن رصيد محول من ${provLabel}${targetDesc} (${accDisplayName}) - كود ${code}${commissionNotePart}`,
        date: dateObj.toISOString()
      });
    }

    triggerConfetti();
    return newTx;
  };

  // Transaction Management
  const addTransaction = ({
    walletId,
    amount,
    recipientPhone = '',
    recipientClientId = null,
    recipientClientName = null,
    recipientWalletId = null,
    transactionCode,
    fee = 0,
    commissionMode = 'none',
    commissionFactor = null,
    commissionAmount = 0,
    amountAfterCommission = null,
    costBasis = null,
    costRate = null,
    saleAmount = null,
    saleProfit = null,
    notes = '',
    date = null,
    type = 'transfer_out',
    allowEmptyRecipient = false,
    skipBalanceSync = false,
    skipPermissionCheck = false
  }) => {
    if (!skipPermissionCheck && type === 'transfer_out' && !requirePermission('allowNewTransfer')) return null;
    const { client, wallet, isShopWallet } = findWalletAndClient(walletId);
    if (!wallet) {
      showToast('المحفظة غير موجودة', 'error');
      return null;
    }

    const numAmount = Number(amount);
    const stats = calculateWalletStats(wallet, transactions);

    // Apply strict actual liquidity + daily/monthly limit checks for shop personal lines
    // Note: Line limit (60k/day, 200k/month) is only a cap counter — actual money comes from wallet.balance (السيولة)
    if (isShopWallet) {
      if (!skipBalanceSync) {
        const walletBalance = Math.max(0, Number(wallet.balance) || 0);
        if (numAmount > walletBalance) {
          showToast(
            `عفواً، رصيد السيولة الفعلي في خط (${wallet.label || wallet.phoneNumber}) هو (${formatCurrency(walletBalance)}) ولا يكفي لتحويل (${formatCurrency(numAmount)})! الليميت مجرد حد أقصى وليس رصيداً فعلياً.`,
            'error'
          );
          return null;
        }
      }

      if (stats.isExhausted) {
        showToast('عفواً، هذا الرقم مقفل لاكتمال ليميت الـ 200,000 ج.م الشهري بالكامل!', 'error');
        return null;
      }

      if (numAmount > stats.remainingDailyTransfer) {
        showToast(
          `عفواً، الحد الأقصى للتحويل من هذا الرقم هو 60,000 ج.م في اليوم الواحد! المتبقي اليوم: ${formatCurrency(stats.remainingDailyTransfer)}`,
          'error'
        );
        return null;
      }

      if (numAmount > stats.remainingLimit) {
        showToast('المبلغ المطلوب تحويله أكبر من الليميت الشهري المتبقي لهذا الخط!', 'error');
        return null;
      }
    }

    const cleanRecipient = recipientPhone ? cleanEgyptianPhone(recipientPhone) : '';
    if (!allowEmptyRecipient) {
      if (!cleanRecipient) {
        showToast('يرجى إدخال رقم المحول إليه (المستلم)', 'error');
        return null;
      }
      if (!isValidEgyptianPhone(cleanRecipient)) {
        showToast('رقم المحول إليه غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً', 'error');
        return null;
      }
    }

    if (((!skipBalanceSync && !skipPermissionCheck) || type === 'transfer_out') &&
        !claimUniqueOperation('tx', [type, walletId, numAmount, cleanRecipient])) {
      return null;
    }

    const dateObj = date ? new Date(date) : new Date();
    const dateOnly = getLocalDateString(dateObj);
    const limitAfter = Math.max(0, stats.remainingLimit - numAmount);

    const curBal = isShopWallet ? Math.max(0, Number(wallet.balance) || 0) : 0;
    const curCostBal = isShopWallet
      ? (wallet.costBalance !== undefined && wallet.costBalance !== null ? Math.max(0, Number(wallet.costBalance) || 0) : curBal)
      : 0;
    const resolvedCostRate = isShopWallet
      ? (Number(costRate) > 0 ? Number(costRate) : (curBal > 0 ? Number((curCostBal / curBal).toFixed(6)) : (Number(wallet.lastCostRate) || 1)))
      : 1;
    const resolvedCostBasis = isShopWallet
      ? (costBasis !== null && costBasis !== undefined ? Number(costBasis) : Number((numAmount * resolvedCostRate).toFixed(2)))
      : 0;

    const newTx = {
      id: createUniqueId('tx'),
      walletId,
      walletPhone: wallet.phoneNumber || '',
      walletLabel: wallet.label || '',
      customerId: client?.id || null,
      customerName: client?.name || null,
      type,
      isShopWallet,
      amount: numAmount,
      limitAfter,
      recipientPhone: cleanRecipient,
      recipientClientId: recipientClientId || null,
      recipientClientName: recipientClientName || null,
      recipientWalletId: recipientWalletId || null,
      transactionCode: (transactionCode || `VF-${Math.floor(100000 + Math.random() * 900000)}`).trim(),
      fee: Number(fee) || 0,
      ...(commissionMode && commissionMode !== 'none'
        ? {
            commissionMode,
            commissionFactor,
            commissionAmount: Number(commissionAmount) || 0,
            amountAfterCommission: amountAfterCommission != null ? Number(amountAfterCommission) : numAmount
          }
        : {}),
      ...(isShopWallet && saleProfit !== null && saleProfit !== undefined
        ? {
            costBasis: resolvedCostBasis,
            costRate: resolvedCostRate,
            saleAmount: saleAmount !== null && saleAmount !== undefined ? Number(saleAmount) : numAmount,
            saleProfit: Number(saleProfit)
          }
        : {}),
      notes: notes.trim(),
      performedBy: activeActorName,
      date: dateObj.toISOString(),
      dateOnly
    };

    // Sync shop wallet balance & proportional costBalance & treasury.vodafoneCash on outgoing transfer from a shop line
    if (isShopWallet && !skipBalanceSync && numAmount > 0) {
      setShopWallets(prev => prev.map(w => {
        if (w.id !== walletId) return w;
        const wBal = Math.max(0, Number(w.balance) || 0);
        const wCostBal = w.costBalance !== undefined && w.costBalance !== null ? Math.max(0, Number(w.costBalance) || 0) : wBal;
        const wRate = wBal > 0 ? (wCostBal / wBal) : (Number(w.lastCostRate) || 1);
        const deductCost = costBasis !== null && costBasis !== undefined ? Number(costBasis) : Number((numAmount * wRate).toFixed(2));
        const nextBal = Math.max(0, wBal - numAmount);
        const nextCostBal = nextBal <= 0 ? 0 : Math.max(0, Number((wCostBal - deductCost).toFixed(2)));
        return {
          ...w,
          balance: nextBal,
          costBalance: nextCostBal
        };
      }));

      setTreasury(prev => ({
        ...prev,
        vodafoneCash: Math.max(0, (Number(prev.vodafoneCash) || 0) - numAmount),
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-vf-out`,
            date: dateObj.toISOString(),
            type: 'withdraw',
            channel: 'vodafoneCash',
            amount: numAmount,
            notes: notes.trim()
              ? `تحويل فودافون كاش من (${wallet.label}): ${notes.trim()}`
              : `تحويل فودافون كاش من خط المحل (${wallet.label} - ${wallet.phoneNumber}) إلى ${cleanRecipient || 'مستلم'}`
          },
          ...(prev.history || [])
        ]
      }));
    }

    setTransactions(prev => [newTx, ...prev]);
    realtime.addTransaction(newTx);

    // Celebrate and notify
    if (!skipBalanceSync) {
      triggerConfetti();
      if (isShopWallet) {
        const balanceAfter = Math.max(0, (Number(wallet.balance) || 0) - numAmount);
        showToast(
          `تم تسجيل التحويل بقيمة ${formatCurrency(numAmount)} من السيولة — الرصيد المتبقي بالخط: ${formatCurrency(balanceAfter)} | متبقي الليميت: ${formatCurrency(limitAfter)}`,
          'success'
        );
      } else {
        showToast(
          `تم تسجيل التحويل بنجاح بقيمة ${formatCurrency(numAmount)} - المتبقي: ${formatCurrency(limitAfter)}`,
          'success'
        );
      }
    }

    return newTx;
  };

  // Recharge / Add balance to wallet (Open receiving, no daily limit)
  // Supports paymentType: 'deferred' (آجل على العميل) | 'immediate' (سداد فوري في وقتها)
  // Also supports rechargeSource: 'legacy' | 'shop_balances' | 'unregistered_client'
  const addRecharge = ({
    walletId = null,
    clientId = null,
    amount,
    notes = '',
    date = null,
    skipBalanceSync = false,
    paymentType = 'deferred',
    paymentMethod = 'cash',
    shopWalletId = null,
    instapayAccountId = null,
    instantBalanceAccountId = null,
    paidAmount = null,
    rawPaidAmount = null,
    rechargeSource = 'legacy',
    sourceChannel = null,
    sourceShopWalletId = null,
    sourceInstapayAccountId = null,
    sourceInstantAccountId = null,
    unregisteredPhone = '',
    unregisteredPayMethod = 'cash',
    unregisteredInstapayAccountId = null,
    unregisteredInstapayFeeRate = 5,
    unregisteredInstapayFeeAmount = 0,
    unregisteredPayoutAmount = null,
    unregisteredCommissionMode = 'none',
    unregisteredCommissionFactor = null,
    unregisteredCommissionAmt = 0,
    supplierId = null,
    supplierName = null,
    supplierTransferId = null,
    supplierTransactionCode = null,
    rawAmount = null,
    hasPresetClientCommission = false,
    clientCommissionMode = 'none',
    clientCommissionFactor = '0.995',
    clientCommissionAmt = 0,
    shopSaleCostBasis = null,
    shopSaleCostRate = null,
    shopSaleAmount = null,
    shopSaleProfit = null,
    isInstapayFunded = false,
    skipDuplicateCheck = false,
    explicitClient = null,
    explicitWallet = null
  }) => {
    const resolved = explicitClient
      ? {
          client: explicitClient,
          wallet: explicitWallet || { id: null, phoneNumber: (explicitClient.whatsappPhone || ''), label: 'حساب العميل المباشر', totalLimit: 200000, isShopWallet: false },
          isShopWallet: false
        }
      : walletId
      ? findWalletAndClient(walletId)
      : {
          client: clientId ? (clients.find(c => c.id === clientId) || null) : null,
          wallet: clientId ? { id: null, phoneNumber: (clients.find(c => c.id === clientId)?.whatsappPhone || ''), label: 'حساب العميل المباشر', walletType: 'instapay', totalLimit: 0, isShopWallet: false } : null,
          isShopWallet: false
        };
    const { client, wallet, isShopWallet } = resolved;
    if (!wallet && !client) {
      showToast('المحفظة أو العميل غير موجود', 'error');
      return null;
    }

    const numAmount = Number(amount);
    if (numAmount <= 0) {
      showToast('يرجى إدخال مبلغ شحن صحيح أكبر من 0', 'error');
      return null;
    }

    // For unregistered client funding, always record full amount as debt on the target client
    const effectivePaymentType = (!isShopWallet && rechargeSource === 'unregistered_client') ? 'deferred' : paymentType;

    // Validate & resolve source funding when explicitly specified for a client recharge
    let srcShopWalletObj = null;
    let srcInstapayObj = null;
    let srcInstantObj = null;
    let srcTreasuryDeductChannel = null;
    let srcTreasuryDeductAmount = 0;
    let cleanUnregPhone = '';
    let unregInstapayFeeAmt = 0;

    const physicalSimAmount = rawAmount != null && Number(rawAmount) > 0 ? Number(rawAmount) : numAmount;
    const physicalShopVodafoneOut = (!isShopWallet && client && rechargeSource === 'shop_balances' && sourceChannel === 'vodafone_cash')
      ? physicalSimAmount
      : numAmount;

    if (!isShopWallet && client && rechargeSource === 'shop_balances') {
      const ch = sourceChannel || 'vodafone_cash';
      if (ch === 'vodafone_cash') {
        srcShopWalletObj = sourceShopWalletId
          ? shopWallets.find(w => w.id === sourceShopWalletId)
          : shopWallets[0];
        if (!srcShopWalletObj) {
          showToast('يرجى اختيار خط فودافون كاش المحول منه من خطوط المحل', 'error');
          return null;
        }
        const wBal = Math.max(0, Number(srcShopWalletObj.balance) || 0);
        const wStats = calculateWalletStats({ ...srcShopWalletObj, isShopWallet: true }, transactions);
        if (physicalShopVodafoneOut > wBal) {
          showToast(`رصيد السيولة في خط (${srcShopWalletObj.label}) هو (${formatCurrency(wBal)}) ولا يكفي لتحويل (${formatCurrency(physicalShopVodafoneOut)})!`, 'error');
          return null;
        }
        if (physicalShopVodafoneOut > wStats.remainingDailyTransfer) {
          showToast(`المبلغ يتجاوز الحد اليومي المتاح لخط (${srcShopWalletObj.label}) (المتبقي: ${formatCurrency(wStats.remainingDailyTransfer)})!`, 'error');
          return null;
        }
        if (physicalShopVodafoneOut > wStats.remainingLimit) {
          showToast(`المبلغ يتجاوز الليميت الشهري المتاح لخط (${srcShopWalletObj.label}) (المتبقي: ${formatCurrency(wStats.remainingLimit)})!`, 'error');
          return null;
        }
        srcTreasuryDeductChannel = 'vodafoneCash';
        srcTreasuryDeductAmount = physicalShopVodafoneOut;
      } else if (ch === 'instapay') {
        srcInstapayObj = sourceInstapayAccountId
          ? instapayAccounts.find(a => a.id === sourceInstapayAccountId)
          : (instapayAccounts.find(a => a.isDefault) || instapayAccounts[0] || null);
        if (instapayAccounts.length > 0 && !srcInstapayObj) {
          showToast('يرجى اختيار حساب إنستاباي المحول منه', 'error');
          return null;
        }
        const avail = srcInstapayObj ? (Number(srcInstapayObj.balance) || 0) : (Number(treasury?.instapay) || 0);
        if (numAmount > avail) {
          showToast(`رصيد إنستاباي المتاح (${formatCurrency(avail)}) لا يكفي لتحويل (${formatCurrency(numAmount)})!`, 'error');
          return null;
        }
        srcTreasuryDeductChannel = 'instapay';
        srcTreasuryDeductAmount = numAmount;
      } else if (['fawry', 'obay', 'opay', 'masary'].includes(ch)) {
        srcInstantObj = sourceInstantAccountId
          ? instantBalanceAccounts.find(a => a.id === sourceInstantAccountId)
          : null;
        if (!srcInstantObj || srcInstantObj.numberType !== 'master') {
          showToast('يرجى اختيار الرقم الماستر للخدمة المراد التحويل منها', 'error');
          return null;
        }
        const avail = Math.max(0, Number(srcInstantObj.balance) || 0);
        if (numAmount > avail) {
          showToast(`رصيد حساب ${srcInstantObj.label || srcInstantObj.phoneNumber} (${formatCurrency(avail)}) لا يكفي لتحويل (${formatCurrency(numAmount)})!`, 'error');
          return null;
        }
        srcTreasuryDeductChannel = 'instantBalance';
        srcTreasuryDeductAmount = numAmount;
      }
    } else if (!isShopWallet && client && rechargeSource === 'unregistered_client') {
      cleanUnregPhone = cleanEgyptianPhone(unregisteredPhone || '');
      if (cleanUnregPhone && !isValidEgyptianPhone(cleanUnregPhone)) {
        showToast('يرجى إدخال رقم هاتف صحيح للعميل غير المسجل (11 رقماً يبدأ بـ 010/011/012/015) أو تركه فارغاً', 'error');
        return null;
      }
      const unregBasePayout = (unregisteredPayoutAmount != null && Number(unregisteredPayoutAmount) > 0)
        ? Number(unregisteredPayoutAmount)
        : physicalSimAmount;
      if (unregisteredPayMethod === 'instapay') {
        srcInstapayObj = unregisteredInstapayAccountId
          ? instapayAccounts.find(a => a.id === unregisteredInstapayAccountId)
          : (instapayAccounts.find(a => a.isDefault) || instapayAccounts[0] || null);
        if (instapayAccounts.length > 0 && !srcInstapayObj) {
          showToast('يرجى اختيار حساب إنستاباي لسداد العميل غير المسجل', 'error');
          return null;
        }
        const rateNum = Math.max(0, Number(unregisteredInstapayFeeRate) || 0);
        unregInstapayFeeAmt = Number(unregisteredInstapayFeeAmount) > 0
          ? Number(unregisteredInstapayFeeAmount)
          : Number(((unregBasePayout * rateNum) / 1000).toFixed(2));
        const totalOut = Number((unregBasePayout + unregInstapayFeeAmt).toFixed(2));
        const avail = srcInstapayObj ? (Number(srcInstapayObj.balance) || 0) : (Number(treasury?.instapay) || 0);
        if (totalOut > avail) {
          showToast(`رصيد إنستاباي المتاح (${formatCurrency(avail)}) لا يكفي لسداد (${formatCurrency(totalOut)}) شاملة الرسوم!`, 'error');
          return null;
        }
        srcTreasuryDeductChannel = 'instapay';
        srcTreasuryDeductAmount = totalOut;
      } else {
        const drawerAvail = Math.max(0, Number(treasury?.drawerCash) || 0);
        if (unregBasePayout > drawerAvail) {
          showToast(`رصيد كاش الدرج المتاح (${formatCurrency(drawerAvail)}) لا يكفي لسداد العميل غير المسجل (${formatCurrency(unregBasePayout)})!`, 'error');
          return null;
        }
        srcTreasuryDeductChannel = 'drawerCash';
        srcTreasuryDeductAmount = unregBasePayout;
      }
    }

    const isImmediateClientPayment = !isShopWallet && client && effectivePaymentType === 'immediate';
    const immediateChannelMap = {
      cash: 'drawerCash',
      vodafone_cash: 'vodafoneCash',
      wallet: 'vodafoneCash',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      opay: 'instantBalance',
      masary: 'instantBalance',
      instapay: 'instapay',
      bank: 'bankAccounts'
    };
    const immediateTargetChannel = isImmediateClientPayment ? (immediateChannelMap[paymentMethod] || 'drawerCash') : null;
    const selectedInstantAcc = isImmediateClientPayment && instantBalanceAccountId
      ? instantBalanceAccounts.find(a => a.id === instantBalanceAccountId)
      : null;

    if (isImmediateClientPayment && immediateTargetChannel === 'instantBalance') {
      if (!selectedInstantAcc) {
        showToast('يرجى اختيار الرقم الماستر للخدمة أولاً', 'error');
        return null;
      }
      if (selectedInstantAcc.numberType !== 'master') {
        showToast('التحصيل عبر فوري وأوباي ومصاري متاح للأرقام الماستر فقط', 'error');
        return null;
      }
    }
    const isVodafoneCashPay = isImmediateClientPayment && (paymentMethod === 'vodafone_cash' || paymentMethod === 'wallet');
    const rawImmediatePaid = isImmediateClientPayment
      ? (Number(rawPaidAmount) > 0 ? Number(rawPaidAmount) : (Number(paidAmount) > 0 ? Number(paidAmount) : numAmount))
      : 0;
    const effectiveImmediatePaid = isImmediateClientPayment
      ? (Number(paidAmount) > 0
          ? Number(paidAmount)
          : (isVodafoneCashPay ? Number((rawImmediatePaid * 0.99).toFixed(2)) : rawImmediatePaid))
      : 0;
    if (!skipDuplicateCheck && !claimUniqueOperation('recharge', [walletId || clientId, numAmount, rechargeSource, sourceChannel, paymentType, supplierTransferId, unregisteredPhone])) {
      return null;
    }

    // Only mark as settled on-the-spot if the effective credited payment covers the exact recharge amount;
    // otherwise (e.g. 1% Vodafone Cash tax shortfall or overpayment), keep both active so the exact difference carries onto client's account!
    const isFullySettledOnSpot = isImmediateClientPayment && Math.abs(effectiveImmediatePaid - numAmount) < 0.01;
    const stats = calculateWalletStats(wallet, transactions);

    // Soft-warn when shop line incoming liquidity exceeds 200,000 EGP/month (allowed with warning)
    const isShopRechargeOverMonthlyCap = Boolean(isShopWallet && !skipBalanceSync && numAmount > stats.remainingIncomingLimit);
    let isImmediateShopWalletOverCap = false;
    if (isImmediateClientPayment && isVodafoneCashPay && shopWalletId) {
      const targetShopWallet = shopWallets.find(w => w.id === shopWalletId);
      if (targetShopWallet) {
        const shopStats = calculateWalletStats({ ...targetShopWallet, isShopWallet: true }, transactions);
        if (rawImmediatePaid > shopStats.remainingIncomingLimit) {
          isImmediateShopWalletOverCap = true;
        }
      }
    }

    let clientSettledAt = client?.settledAt;
    let clientExcessDebtDate = client?.excessDebtDate;
    let clientExcessCreditDate = client?.excessCreditDate;
    if (client?.id) {
      try {
        if (!clientSettledAt) clientSettledAt = localStorage.getItem(`elaasar_client_settled_at_${client.id}`);
        if (!clientExcessDebtDate) clientExcessDebtDate = localStorage.getItem(`elaasar_client_excess_debt_date_${client.id}`);
        if (!clientExcessCreditDate) clientExcessCreditDate = localStorage.getItem(`elaasar_client_excess_credit_date_${client.id}`);
      } catch {
        // ignore localStorage fallback errors
      }
    }
    const settledTime = clientSettledAt ? new Date(clientSettledAt).getTime() : 0;
    const excessDebtTime = clientExcessDebtDate ? new Date(clientExcessDebtDate).getTime() : 0;
    const excessCreditTime = clientExcessCreditDate ? new Date(clientExcessCreditDate).getTime() : 0;
    const cutoffMax = Math.max(settledTime || 0, excessDebtTime || 0, excessCreditTime || 0);
    const nowTime = Date.now();
    // Guarantee that this new transaction's timestamp is strictly after any prior settlement/cycle cutoff
    const requestedTime = date ? new Date(date).getTime() : nowTime;
    const txTime = Math.max(requestedTime, cutoffMax + 1000);
    const dateObj = new Date(txTime);
    const activeShiftMeta = !isShopWallet ? resolveActiveClientShiftMeta(client, date) : { shiftId: null, shiftBusinessDate: null };
    const dateOnly = activeShiftMeta.shiftBusinessDate || getLocalDateString(dateObj);
    // For shop lines, monthly limit is only an outgoing transfer counter (not increased by recharging liquidity);
    // for non-limit client accounts (Fawry/Masary/OPay/InstaPay), limitAfter stays null.
    const limitAfter = !stats.hasLimit
      ? null
      : (isShopWallet ? stats.remainingLimit : (stats.remainingLimit + physicalSimAmount));

    const isInstapayOrigin = Boolean(
      isInstapayFunded || (!isShopWallet && rechargeSource === 'shop_balances' && sourceChannel === 'instapay')
    );

    const resolvedWalletType = wallet?.walletType ? normalizeClientWalletType(wallet.walletType) : null;
    const isInstantNoComm =
      !isShopWallet &&
      isNoCommissionInstantTx({
        sourceChannel: rechargeSource === 'shop_balances' ? sourceChannel : null,
        walletType: resolvedWalletType,
        notes
      });
    const effectivePresetClientComm = Boolean(hasPresetClientCommission || isInstantNoComm);
    const effectiveTxAmount = isInstantNoComm ? physicalSimAmount : numAmount;

    const newTx = {
      id: createUniqueId('tx-rc'),
      walletId,
      walletPhone: wallet.phoneNumber || '',
      walletLabel: wallet.label || '',
      walletType: resolvedWalletType,
      customerId: client?.id || null,
      clientId: client?.id || null,
      customerName: client?.name || null,
      shiftId: activeShiftMeta.shiftId,
      shiftBusinessDate: activeShiftMeta.shiftBusinessDate,
      type: 'recharge',
      isShopWallet,
      amount: effectiveTxAmount,
      rawAmount: rawAmount != null ? Number(rawAmount) : effectiveTxAmount,
      hasPresetClientCommission: effectivePresetClientComm,
      clientCommissionMode: isInstantNoComm ? 'none' : (effectivePresetClientComm ? clientCommissionMode : 'none'),
      clientCommissionFactor: isInstantNoComm ? null : (effectivePresetClientComm ? clientCommissionFactor : null),
      clientCommissionAmt: isInstantNoComm ? 0 : (effectivePresetClientComm ? (Number(clientCommissionAmt) || 0) : 0),
      limitAfter,
      transactionCode: `RC-${Math.floor(100000 + Math.random() * 900000)}`,
      paymentType: isShopWallet ? 'shop' : effectivePaymentType,
      paidImmediately: isImmediateClientPayment,
      paymentMethod: isImmediateClientPayment ? (paymentMethod || 'cash') : null,
      rechargeSource: isShopWallet ? 'shop' : (supplierName || rechargeSource === 'supplier' ? 'supplier' : rechargeSource),
      supplierId: !isShopWallet && supplierId ? supplierId : null,
      supplierName: !isShopWallet && supplierName ? supplierName : null,
      supplierTransferId: !isShopWallet && supplierTransferId ? supplierTransferId : null,
      supplierTransactionCode: !isShopWallet && supplierTransactionCode ? supplierTransactionCode : null,
      sourceChannel: !isShopWallet && rechargeSource === 'shop_balances' ? sourceChannel : null,
      sourceShopWalletId: !isShopWallet && rechargeSource === 'shop_balances' && sourceChannel === 'vodafone_cash' ? (srcShopWalletObj?.id || null) : null,
      sourceInstapayAccountId: !isShopWallet && rechargeSource === 'shop_balances' && sourceChannel === 'instapay' ? (srcInstapayObj?.id || null) : null,
      sourceInstantBalanceAccountId: !isShopWallet && rechargeSource === 'shop_balances' && ['fawry', 'obay', 'opay', 'masary'].includes(sourceChannel) ? (srcInstantObj?.id || null) : null,
      isInstapayFunded: isInstapayOrigin,
      unregisteredPhone: !isShopWallet && rechargeSource === 'unregistered_client' ? cleanUnregPhone : null,
      unregisteredPayMethod: !isShopWallet && rechargeSource === 'unregistered_client' ? unregisteredPayMethod : null,
      unregisteredInstapayAccountId: !isShopWallet && rechargeSource === 'unregistered_client' && unregisteredPayMethod === 'instapay' ? (srcInstapayObj?.id || null) : null,
      unregisteredInstapayFeeAmount: unregInstapayFeeAmt || 0,
      unregisteredPayoutAmount: !isShopWallet && rechargeSource === 'unregistered_client' ? (unregisteredPayoutAmount != null ? Number(unregisteredPayoutAmount) : physicalSimAmount) : null,
      unregisteredCommissionMode: !isShopWallet && rechargeSource === 'unregistered_client' ? unregisteredCommissionMode : 'none',
      unregisteredCommissionFactor: !isShopWallet && rechargeSource === 'unregistered_client' ? unregisteredCommissionFactor : null,
      unregisteredCommissionAmt: !isShopWallet && rechargeSource === 'unregistered_client' ? (Number(unregisteredCommissionAmt) || 0) : 0,
      notes: notes.trim() || (
        !isShopWallet && (supplierName || rechargeSource === 'supplier')
          ? `محوّل من ${supplierName || 'المورد'}${supplierTransactionCode ? ` - كود ${supplierTransactionCode}` : ''}`
          : !isShopWallet && rechargeSource === 'unregistered_client'
          ? `شحن من عميل غير مسجل${cleanUnregPhone ? ` (${cleanUnregPhone})` : ''} وسداد ${unregisteredPayMethod === 'instapay' ? 'إنستاباي' : 'نقدي من الدرج'} — مقيد كدين على العميل`
          : !isShopWallet && rechargeSource === 'shop_balances'
          ? `شحن من أرصدة المحل (${srcInstantObj ? `${getInstantProvider(srcInstantObj.provider)?.label || srcInstantObj.provider} ${srcInstantObj.label || srcInstantObj.phoneNumber}` : srcInstapayObj ? `إنستاباي ${srcInstapayObj.accountName}` : srcShopWalletObj ? `فودافون كاش ${srcShopWalletObj.label || srcShopWalletObj.phoneNumber}` : sourceChannel || ''})`
          : isImmediateClientPayment
          ? `شحن رصيد وسداد فوري في وقته (${wallet.phoneNumber})`
          : 'إضافة وشحن رصيد للمحفظة'
      ),
      date: dateObj.toISOString(),
      dateOnly,
      time: formatTimeArabic(dateObj),
      isSettled: isFullySettledOnSpot
    };

    // Deduct funding source when charging a client from shop_balances or unregistered_client
    let shopOutgoingTx = null;
    if (!isShopWallet && client && (rechargeSource === 'shop_balances' || rechargeSource === 'unregistered_client')) {
      if (rechargeSource === 'shop_balances') {
        if (sourceChannel === 'vodafone_cash' && srcShopWalletObj) {
          const srcWBal = Math.max(0, Number(srcShopWalletObj.balance) || 0);
          const srcWCostBal = srcShopWalletObj.costBalance !== undefined && srcShopWalletObj.costBalance !== null
            ? Math.max(0, Number(srcShopWalletObj.costBalance) || 0)
            : srcWBal;
          const derivedSrcRate = shopSaleCostRate > 0
            ? Number(shopSaleCostRate)
            : (srcWBal > 0 ? Number((srcWCostBal / srcWBal).toFixed(6)) : (Number(srcShopWalletObj.lastCostRate) || 1));
          const derivedCostBasis = shopSaleCostBasis !== null && shopSaleCostBasis !== undefined
            ? Number(shopSaleCostBasis)
            : Number((physicalShopVodafoneOut * derivedSrcRate).toFixed(2));
          const derivedSaleAmount = shopSaleAmount !== null && shopSaleAmount !== undefined
            ? Number(shopSaleAmount)
            : numAmount;
          const derivedSaleProfit = shopSaleProfit !== null && shopSaleProfit !== undefined
            ? Number(shopSaleProfit)
            : Number((derivedSaleAmount - derivedCostBasis).toFixed(2));

          setShopWallets(prev => prev.map(w => {
            if (w.id !== srcShopWalletObj.id) return w;
            const curB = Math.max(0, Number(w.balance) || 0);
            const curCB = w.costBalance !== undefined && w.costBalance !== null ? Math.max(0, Number(w.costBalance) || 0) : curB;
            const nextB = Math.max(0, curB - physicalShopVodafoneOut);
            const nextCB = nextB <= 0 ? 0 : Math.max(0, Number((curCB - derivedCostBasis).toFixed(2)));
            return { ...w, balance: nextB, costBalance: nextCB };
          }));
          const srcWStats = calculateWalletStats({ ...srcShopWalletObj, isShopWallet: true }, transactions);
          shopOutgoingTx = {
            id: `tx-${Date.now()}-shopsrc`,
            linkedRechargeTxId: newTx.id,
            walletId: srcShopWalletObj.id,
            walletPhone: srcShopWalletObj.phoneNumber || '',
            walletLabel: srcShopWalletObj.label || '',
            customerId: 'shop',
            customerName: 'أرقام وخطوط المحل',
            type: 'transfer_out',
            isShopWallet: true,
            amount: physicalShopVodafoneOut,
            fee: 0,
            costBasis: derivedCostBasis,
            costRate: derivedSrcRate,
            saleAmount: derivedSaleAmount,
            saleProfit: derivedSaleProfit,
            recipientPhone: wallet.phoneNumber,
            recipientClientId: client.id,
            recipientClientName: client.name,
            recipientWalletId: wallet.id,
            limitAfter: Math.max(0, srcWStats.remainingLimit - physicalShopVodafoneOut),
            transactionCode: `TR-${Math.floor(100000 + Math.random() * 900000)}`,
            notes: `تحويل شحن للعميل (${client.name} - ${wallet.phoneNumber})`,
            date: new Date(txTime - 50).toISOString(),
            dateOnly,
            time: formatTimeArabic(dateObj),
            isSettled: false
          };
        } else if (sourceChannel === 'instapay' && srcInstapayObj) {
          const derivedSrcRate = 1;
          const derivedCostBasis = numAmount;
          const derivedSaleAmount = shopSaleAmount !== null && shopSaleAmount !== undefined
            ? Number(shopSaleAmount)
            : numAmount;
          const derivedSaleProfit = shopSaleProfit !== null && shopSaleProfit !== undefined
            ? Number(shopSaleProfit)
            : Number((derivedSaleAmount - derivedCostBasis).toFixed(2));

          setInstapayAccounts(prev => prev.map(acc =>
            acc.id === srcInstapayObj.id
              ? debitAccountWithCostBasis(acc, numAmount, derivedCostBasis)
              : acc
          ));

          if (shopSaleProfit !== null || Math.abs(derivedSaleProfit) >= 0.01) {
            shopOutgoingTx = {
              id: `tx-${Date.now()}-instasrc`,
              linkedRechargeTxId: newTx.id,
              walletId: srcInstapayObj.id,
              walletPhone: srcInstapayObj.handle || srcInstapayObj.phone || '',
              walletLabel: srcInstapayObj.accountName || 'إنستاباي',
              customerId: 'shop',
              customerName: 'أرقام وخطوط المحل',
              type: 'transfer_out',
              paymentMethod: 'instapay',
              instapayAccountId: srcInstapayObj.id,
              instapayAccountName: srcInstapayObj.accountName || 'إنستاباي',
              isShopInstapayOutgoing: true,
              amount: numAmount,
              fee: 0,
              costBasis: derivedCostBasis,
              costRate: derivedSrcRate,
              saleAmount: derivedSaleAmount,
              saleProfit: derivedSaleProfit,
              recipientPhone: wallet.phoneNumber,
              recipientClientId: client.id,
              recipientClientName: client.name,
              recipientWalletId: wallet.id,
              transactionCode: `INSTA-${Math.floor(100000 + Math.random() * 900000)}`,
              notes: `تحويل شحن إنستاباي للعميل (${client.name} - ${wallet.phoneNumber})`,
              date: new Date(txTime - 50).toISOString(),
              dateOnly,
              time: formatTimeArabic(dateObj),
              isSettled: false
            };
          }
        } else if (['fawry', 'obay', 'opay', 'masary'].includes(sourceChannel) && srcInstantObj) {
          setInstantBalanceAccounts(prev => prev.map(acc =>
            acc.id === srcInstantObj.id
              ? { ...acc, balance: Math.max(0, (Number(acc.balance) || 0) - numAmount) }
              : acc
          ));
        }
      } else if (rechargeSource === 'unregistered_client' && unregisteredPayMethod === 'instapay' && srcInstapayObj) {
        setInstapayAccounts(prev => prev.map(acc =>
          acc.id === srcInstapayObj.id
            ? { ...acc, balance: Math.max(0, (Number(acc.balance) || 0) - srcTreasuryDeductAmount) }
            : acc
        ));
      }

      if (srcTreasuryDeductChannel && srcTreasuryDeductAmount > 0) {
        setTreasury(prev => {
          const next = { ...prev };
          if (srcTreasuryDeductChannel !== 'instantBalance' && next[srcTreasuryDeductChannel] !== undefined) {
            next[srcTreasuryDeductChannel] = Math.max(0, (Number(next[srcTreasuryDeductChannel]) || 0) - srcTreasuryDeductAmount);
          }
          const srcHistNote = rechargeSource === 'unregistered_client'
            ? `سداد لعميل غير مسجل${cleanUnregPhone ? ` (${cleanUnregPhone})` : ''} لشحن العميل (${client.name} — رقم ${wallet.phoneNumber})${unregInstapayFeeAmt > 0 ? ` — شامل رسوم إنستاباي +${formatCurrency(unregInstapayFeeAmt)}` : ''}`
            : `خصم شحن العميل (${client.name} — رقم ${wallet.phoneNumber}) من أرصدة المحل (${sourceChannel === 'vodafone_cash' ? `فودافون كاش ${srcShopWalletObj?.label || ''}` : sourceChannel === 'instapay' ? `إنستاباي ${srcInstapayObj?.accountName || ''}` : `${getInstantProvider(srcInstantObj?.provider)?.label || sourceChannel} ${srcInstantObj?.label || srcInstantObj?.phoneNumber || ''}`})`;
          return {
            ...next,
            lastUpdated: new Date().toISOString(),
            history: [
              {
                id: `mov-${Date.now()}-rcsrc`,
                date: dateObj.toISOString(),
                type: rechargeSource === 'unregistered_client' ? 'unregistered_client_payout' : 'shop_recharge_out',
                channel: srcTreasuryDeductChannel,
                amount: srcTreasuryDeductAmount,
                isIncrease: false,
                notes: srcHistNote
              },
              ...(prev.history || [])
            ]
          };
        });
      }
    }

    if (isShopWallet && !skipBalanceSync && numAmount > 0) {
      setShopWallets(prev => prev.map(w =>
        w.id === walletId
          ? { ...w, balance: (Number(w.balance) || 0) + numAmount }
          : w
      ));

      setTreasury(prev => ({
        ...prev,
        vodafoneCash: (Number(prev.vodafoneCash) || 0) + numAmount,
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-vf-in`,
            date: dateObj.toISOString(),
            type: 'deposit',
            channel: 'vodafoneCash',
            amount: numAmount,
            notes: notes.trim()
              ? `شحن رصيد خط المحل (${wallet.label}): ${notes.trim()}`
              : `شحن وإيداع رصيد لخط المحل (${wallet.label} - ${wallet.phoneNumber})`
          },
          ...(prev.history || [])
        ]
      }));
    }

    if (shopOutgoingTx) {
      newTx.linkedShopOutgoingTxId = shopOutgoingTx.id;
    }

    setTransactions(prev => (shopOutgoingTx ? [newTx, shopOutgoingTx, ...prev] : [newTx, ...prev]));
    realtime.addTransaction(newTx);
    if (shopOutgoingTx) realtime.addTransaction(shopOutgoingTx);

    triggerConfetti();

    if (!isShopWallet && client && isImmediateClientPayment) {
      // ✅ Immediate Payment Mode ("يسد المبلغ في وقتها")
      // For Vodafone Cash: effectivePaid = rawImmediatePaid * 0.99 (1% tax), treasury receives rawImmediatePaid
      const paidAmt = effectiveImmediatePaid;
      const treasuryAmt = rawImmediatePaid;
      const targetChannel = immediateTargetChannel || 'drawerCash';
      const selectedShopWallet = shopWalletId ? shopWallets.find(w => w.id === shopWalletId) : null;
      const selectedInstapayAcc = instapayAccountId ? instapayAccounts.find(a => a.id === instapayAccountId) : null;

      const instantProviderLabel = selectedInstantAcc
        ? (getInstantProvider(selectedInstantAcc.provider)?.label || selectedInstantAcc.provider)
        : '';

      const paymentSourceLabel = selectedInstantAcc
        ? `${instantProviderLabel} ماستر (${selectedInstantAcc.label?.trim() || selectedInstantAcc.phoneNumber})`
        : selectedInstapayAcc
        ? `إنستاباي (${selectedInstapayAcc.accountName})`
        : selectedShopWallet
        ? `فودافون كاش (${selectedShopWallet.label || selectedShopWallet.phoneNumber})`
        : targetChannel === 'vodafoneCash'
        ? 'فودافون كاش'
        : targetChannel === 'instapay'
        ? 'إنستاباي'
        : targetChannel === 'bankAccounts'
        ? 'تحويل بنكي'
        : targetChannel === 'instantBalance'
        ? 'رصيد فوري / مصاري / أوباي'
        : 'كاش بالدرج';

      if (targetChannel === 'vodafoneCash' && selectedShopWallet) {
        setShopWallets(prev => prev.map(w =>
          w.id === selectedShopWallet.id ? { ...w, balance: (Number(w.balance) || 0) + treasuryAmt } : w
        ));
      }
      if (targetChannel === 'instapay' && selectedInstapayAcc) {
        setInstapayAccounts(prev => prev.map(acc =>
          acc.id === selectedInstapayAcc.id ? { ...acc, balance: (Number(acc.balance) || 0) + treasuryAmt } : acc
        ));
      }
      if (targetChannel === 'instantBalance' && selectedInstantAcc) {
        setInstantBalanceAccounts(prev => prev.map(acc =>
          acc.id === selectedInstantAcc.id ? { ...acc, balance: (Number(acc.balance) || 0) + treasuryAmt } : acc
        ));
      }

      setTreasury(prev => ({
        ...prev,
        ...(targetChannel !== 'instantBalance' ? { [targetChannel]: (Number(prev[targetChannel]) || 0) + treasuryAmt } : {}),
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-rc-imm`,
            date: dateObj.toISOString(),
            type: 'client_collection',
            channel: targetChannel,
            amount: treasuryAmt,
            isIncrease: true,
            notes: isVodafoneCashPay
              ? `تحصيل فوري فودافون كاش عند شحن العميل (${client.name}): ${formatCurrency(treasuryAmt)} (صافي المحتسب × 0.99 = ${formatCurrency(paidAmt)}) -> ${paymentSourceLabel}`
              : `تحصيل فوري عند شحن رصيد العميل (${client.name}) -> ${paymentSourceLabel}`
          },
          ...(prev.history || [])
        ]
      }));

      const immediatePayTx = {
        id: `tx-pay-${Date.now()}-imm`,
        clientId: client.id,
        customerId: client.id,
        customerName: client.name,
        type: 'client_payment',
        isCreditorPayout: false,
        isImmediateRechargePayment: true,
        isSettled: isFullySettledOnSpot,
        amount: paidAmt,
        rawAmount: treasuryAmt,
        paymentMethod: paymentMethod || 'cash',
        paidChannel: targetChannel,
        shopWalletId: selectedShopWallet?.id || null,
        instapayAccountId: selectedInstapayAcc?.id || null,
        instantBalanceAccountId: selectedInstantAcc?.id || null,
        paymentSourceLabel,
        shiftId: activeShiftMeta.shiftId,
        shiftBusinessDate: activeShiftMeta.shiftBusinessDate,
        notes: notes.trim()
          ? `${notes.trim()} (${isVodafoneCashPay ? `فودافون كاش ${formatCurrency(treasuryAmt)} × 0.99 = ${formatCurrency(paidAmt)}` : `سداد فوري ${wallet.phoneNumber}`})`
          : isVodafoneCashPay
          ? `سداد فوري فودافون كاش عند الشحن (${formatCurrency(treasuryAmt)} × 0.99 = ${formatCurrency(paidAmt)})`
          : `سداد فوري عند الشحن للرقم ${wallet.phoneNumber}`,
        date: dateObj.toISOString(),
        dateOnly,
        time: formatTimeArabic(dateObj),
        transactionCode: `PAY-${Math.floor(100000 + Math.random() * 900000)}`
      };

      setTransactions(prev => [immediatePayTx, ...prev]);
      realtime.addTransaction(immediatePayTx);

      const diffRemaining = Math.max(0, Number((numAmount - paidAmt).toFixed(2)));
      const currentClientType = client.clientType || storage.getScopedMeta(`elaasar_client_type_${client.id}`) || 'عادي';
      const nextClientType = (!isFullySettledOnSpot && diffRemaining > 0) ? 'مدين' : currentClientType;

      if (!isFullySettledOnSpot && diffRemaining > 0 && currentClientType === 'عادي') {
        updateClient(client.id, { clientType: 'مدين' }, { internal: true });
      }

      archiveClientCycle({
        clientId: client.id,
        clientName: client.name,
        cycleType: isVodafoneCashPay ? 'شحن رصيد وسداد فودافون كاش (× 0.99)' : 'شحن رصيد وسداد فوري في وقته',
        operationCategory: 'recharge',
        rechargeAmount: numAmount,
        rawRechargeAmount: physicalSimAmount,
        amountPaid: paidAmt,
        rawAmount: treasuryAmt,
        debtBefore: 0,
        creditBefore: 0,
        excessAmount: paidAmt > numAmount ? Number((paidAmt - numAmount).toFixed(2)) : 0,
        finalBalance: diffRemaining,
        resultingType: nextClientType,
        paymentMethod: paymentMethod || 'cash',
        notes: isVodafoneCashPay
          ? `شحن ${formatCurrency(numAmount)} وسداد فودافون كاش (${formatCurrency(treasuryAmt)} × 0.99 = ${formatCurrency(paidAmt)})${diffRemaining > 0 ? ` — متبقي فرق ضريبة ${formatCurrency(diffRemaining)}` : ''}`
          : notes.trim()
          ? `${notes.trim()} (شحن وسداد فوري ${formatCurrency(paidAmt)} عبر ${paymentSourceLabel})`
          : `شحن رصيد للرقم ${wallet.phoneNumber} وسداد المبلغ فوراً في وقته (${paymentSourceLabel})`,
        date: dateObj.toISOString(),
        dateOnly,
        time: formatTimeArabic(dateObj),
        walletPhone: wallet.phoneNumber,
        walletLabel: wallet.label,
        transactionId: newTx.id,
        sourceChannel: !isShopWallet && rechargeSource === 'shop_balances' ? sourceChannel : null,
        isInstapayFunded: isInstapayOrigin,
        isClosedCycle: false
      });

      const newDailyTotal = stats.todayRecharges + physicalSimAmount;
      const newMonthTotal = stats.totalRecharges + physicalSimAmount;
      const isOverClientDaily = Boolean(stats.hasLimit && newDailyTotal > 60000);
      const isOverClientMonth = Boolean(stats.hasLimit && newMonthTotal > (wallet.totalLimit || 200000));
      if (isOverClientDaily || isOverClientMonth || isImmediateShopWalletOverCap) {
        const warnings = [];
        if (isOverClientDaily) warnings.push(`تجاوز الحد اليومي (${formatCurrency(newDailyTotal)} من 60 ألف)`);
        if (isOverClientMonth) warnings.push(`تجاوز الليميت الشهري (${formatCurrency(newMonthTotal)} من 200 ألف)`);
        if (isImmediateShopWalletOverCap) warnings.push(`تجاوز خط المحل حد 200,000 ج.م سيولة`);
        showToast(
          `تم الشحن والسداد الفوري (${formatCurrency(paidAmt)}) بنجاح - ⚠️ تنبيه: ${warnings.join(' و ')}`,
          'warning'
        );
      } else {
        showToast(
          isVodafoneCashPay
            ? `تم شحن ${formatCurrency(numAmount)} وسداد فودافون كاش (${formatCurrency(treasuryAmt)} × 0.99 = ${formatCurrency(paidAmt)})!`
            : `تم شحن ${formatCurrency(numAmount)} للعميل (${client.name}) وتحصيل المبلغ فوراً (${paymentSourceLabel})!`,
          'success'
        );
      }
      return newTx;
    }

    if (!isShopWallet && client) {
      // 1. Resolve client excess credit (رصيد دائن سابق ناتج عن سداد بزيادة)
      let currentExcessCredit = client.excessCredit;
      let currentExcessCreditDate = client.excessCreditDate;
      if (currentExcessCredit === undefined || currentExcessCredit === null) {
        try {
          const saved = localStorage.getItem(`elaasar_client_excess_credit_${client.id}`);
          if (saved !== null && saved !== '') {
            currentExcessCredit = Number(saved);
            currentExcessCreditDate = localStorage.getItem(`elaasar_client_excess_credit_date_${client.id}`);
          }
        } catch (e) {
          console.error(e);
        }
      }

      let currentClientType = client.clientType;
      if (!currentClientType) {
        try {
          currentClientType = localStorage.getItem(`elaasar_client_type_${client.id}`);
        } catch {
          currentClientType = 'مدين';
        }
      }

      // Check if client is a creditor and compute active net credit before this recharge
      const cutoffTime = currentExcessCreditDate ? new Date(currentExcessCreditDate).getTime() : 0;
      const clientWalletIds = new Set((client.wallets || []).map(w => w.id));

      const priorRecharges = (transactions || []).filter(t =>
        (clientWalletIds.has(t.walletId) || t.customerId === client.id || t.clientId === client.id) &&
        (t.type === 'recharge' || t.type === 'limit_reset') &&
        !t.isSettled &&
        (cutoffTime === 0 || new Date(t.date).getTime() > cutoffTime)
      ).reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      const priorPayouts = (transactions || []).filter(t =>
        (t.clientId === client.id || t.customerId === client.id) &&
        t.type === 'client_payment' &&
        t.isCreditorPayout &&
        !t.isSettled &&
        (cutoffTime === 0 || new Date(t.date).getTime() > cutoffTime)
      ).reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      const isCreditorWithActiveCredit = (currentClientType === 'دائن') &&
        (Number(currentExcessCredit) > 0) &&
        ((Number(currentExcessCredit) - priorPayouts - priorRecharges) > 0);

      if (isCreditorWithActiveCredit) {
        const creditBefore = Number(currentExcessCredit) - priorPayouts - priorRecharges;
        const creditAfter = creditBefore - numAmount;

        if (creditAfter > 0) {
          // Client is STILL A CREDITOR (له رصيد دائن متبقي)
          updateClient(client.id, {
            clientType: 'دائن',
            excessCredit: currentExcessCredit,
            excessCreditDate: currentExcessCreditDate,
            excessDebt: null,
            excessDebtDate: null
          }, { internal: true });

          try {
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', {
              detail: { resultingType: 'دائن', clientId: client.id }
            }));
          } catch (e) {
            console.error(e);
          }

          archiveClientCycle({
            clientId: client.id,
            clientName: client.name,
            cycleType: 'شحن رصيد للخط (خصم من الرصيد الدائن)',
            operationCategory: 'recharge',
            rechargeAmount: numAmount,
            amountPaid: 0,
            debtBefore: 0,
            creditBefore,
            excessAmount: creditAfter,
            finalBalance: creditAfter,
            resultingType: 'دائن',
            paymentMethod: 'recharge',
            notes: notes.trim()
              ? `${notes.trim()} (شحن لرقم ${wallet.phoneNumber} - متبقي له رصيد دائن ${formatCurrency(creditAfter)})`
              : `شحن رصيد للرقم ${wallet.phoneNumber} (تم الخصم من الرصيد الدائن، والمتبقي له ${formatCurrency(creditAfter)} دائن)`,
            date: dateObj.toISOString(),
            dateOnly,
            time: formatTimeArabic(dateObj),
            walletPhone: wallet.phoneNumber,
            walletLabel: wallet.label,
            transactionId: newTx.id,
            sourceChannel: !isShopWallet && rechargeSource === 'shop_balances' ? sourceChannel : null,
            isInstapayFunded: isInstapayOrigin,
            isClosedCycle: false
          });
        } else if (creditAfter === 0) {
          // Client has consumed their entire credit exactly! (حساب خالص 0 ج.م)
          updateClient(client.id, {
            clientType: 'عادي',
            excessCredit: 0,
            excessCreditDate: null,
            excessDebt: null,
            excessDebtDate: null,
            settledAt: dateObj.toISOString()
          }, { internal: true });

          try {
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', {
              detail: { resultingType: 'عادي', clientId: client.id }
            }));
          } catch (e) {
            console.error(e);
          }

          archiveClientCycle({
            clientId: client.id,
            clientName: client.name,
            cycleType: 'شحن رصيد واستهلاك كامل الرصيد الدائن (تصفير الحساب)',
            operationCategory: 'recharge',
            rechargeAmount: numAmount,
            amountPaid: 0,
            debtBefore: 0,
            creditBefore,
            excessAmount: 0,
            finalBalance: 0,
            resultingType: 'عادي',
            paymentMethod: 'recharge',
            notes: notes.trim()
              ? `${notes.trim()} (استهلاك كامل الرصيد الدائن وتصفير الحساب)`
              : `شحن رصيد للرقم ${wallet.phoneNumber} واستهلاك كامل الرصيد الدائن (${formatCurrency(creditBefore)}) ليصبح حسابه خالص (0 ج.م)`,
            date: dateObj.toISOString(),
            dateOnly,
            time: formatTimeArabic(dateObj),
            walletPhone: wallet.phoneNumber,
            walletLabel: wallet.label,
            transactionId: newTx.id,
            sourceChannel: !isShopWallet && rechargeSource === 'shop_balances' ? sourceChannel : null,
            isInstapayFunded: isInstapayOrigin,
            isClosedCycle: true
          });
        } else {
          // Recharge was greater than credit -> becomes debtor (مدين بالمتبقي)
          const newDebt = Math.abs(creditAfter);
          updateClient(client.id, {
            clientType: 'مدين',
            excessDebt: newDebt,
            excessDebtDate: dateObj.toISOString(),
            excessCredit: null,
            excessCreditDate: null,
            settledAt: dateObj.toISOString()
          }, { internal: true });

          try {
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', {
              detail: { resultingType: 'مدين', clientId: client.id }
            }));
          } catch (e) {
            console.error(e);
          }

          archiveClientCycle({
            clientId: client.id,
            clientName: client.name,
            cycleType: 'شحن رصيد بزيادة عن الرصيد الدائن (تحويل لمدين)',
            operationCategory: 'recharge',
            rechargeAmount: numAmount,
            amountPaid: 0,
            debtBefore: 0,
            creditBefore,
            excessAmount: 0,
            finalBalance: newDebt,
            resultingType: 'مدين',
            paymentMethod: 'recharge',
            notes: notes.trim()
              ? `${notes.trim()} (شحن تجاوز الرصيد الدائن، وأصبح مدين بمبلغ ${formatCurrency(newDebt)})`
              : `شحن رصيد للرقم ${wallet.phoneNumber} تجاوز الرصيد الدائن (${formatCurrency(creditBefore)})، وأصبح العميل مدين بمبلغ ${formatCurrency(newDebt)} ج.م`,
            date: dateObj.toISOString(),
            dateOnly,
            time: formatTimeArabic(dateObj),
            walletPhone: wallet.phoneNumber,
            walletLabel: wallet.label,
            transactionId: newTx.id,
            sourceChannel: !isShopWallet && rechargeSource === 'shop_balances' ? sourceChannel : null,
            isInstapayFunded: isInstapayOrigin,
            isClosedCycle: false
          });
        }
      } else {
        // Standard client (مدين or عادي) receiving a recharge -> becomes 'مدين'
        const hasActiveExcessDebt = currentClientType === 'مدين' && (Number(client.excessDebt) || 0) > 0;
        updateClient(client.id, {
          clientType: 'مدين',
          excessCredit: 0,
          excessCreditDate: null,
          ...(hasActiveExcessDebt ? {} : { excessDebt: 0, excessDebtDate: null })
        }, { internal: true, silentToast: true });

        try {
          window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', {
            detail: { resultingType: 'مدين', clientId: client.id }
          }));
        } catch (e) {
          console.error(e);
        }

        // Automatically document this recharge in the Client Accounts Archive!
        archiveClientCycle({
          clientId: client.id,
          clientName: client.name,
          cycleType: supplierName ? `شحن وتحويل من المورد (${supplierName})` : 'شحن رصيد للخط',
          operationCategory: 'recharge',
          rechargeAmount: numAmount,
          rawRechargeAmount: physicalSimAmount,
          amountPaid: 0,
          debtBefore: 0,
          creditBefore: 0,
          excessAmount: 0,
          finalBalance: numAmount,
          resultingType: 'مدين',
          paymentMethod: 'recharge',
          supplierId: supplierId || null,
          supplierName: supplierName || null,
          notes: notes.trim()
            ? `${notes.trim()} (شحن لرقم ${wallet.phoneNumber || 'حساب العميل'})`
            : `شحن رصيد للرقم ${wallet.phoneNumber || 'حساب العميل'}`,
          date: dateObj.toISOString(),
          dateOnly,
          time: formatTimeArabic(dateObj),
          walletPhone: wallet.phoneNumber,
          walletLabel: wallet.label,
          transactionId: newTx.id,
          sourceChannel: !isShopWallet && rechargeSource === 'shop_balances' ? sourceChannel : null,
          isInstapayFunded: isInstapayOrigin,
          isClosedCycle: false
        });
      }

      // Client Wallet Rules Check (60k daily, 200k monthly — only for Vodafone Cash lines with limits)
      const newDailyTotal = stats.todayRecharges + physicalSimAmount;
      const newMonthTotal = stats.totalRecharges + physicalSimAmount;
      const isOverDaily = Boolean(stats.hasLimit && newDailyTotal > 60000);
      const isOverMonth = Boolean(stats.hasLimit && newMonthTotal > (wallet.totalLimit || 200000));

      if (isOverDaily || isOverMonth) {
        const warnings = [];
        if (isOverDaily) warnings.push(`تجاوز الحد اليومي (${formatCurrency(newDailyTotal)} من 60 ألف)`);
        if (isOverMonth) warnings.push(`تجاوز الليميت الشهري (${formatCurrency(newMonthTotal)} من 200 ألف)`);
        showToast(
          `تم شحن ${formatCurrency(numAmount)} للعميل بنجاح - ⚠️ تنبيه: ${warnings.join(' و ')}`,
          'warning'
        );
      } else {
        showToast(
          `تم شحن الرصيد بنجاح بقيمة ${formatCurrency(numAmount)} للعميل (${client?.name || ''})`,
          'success'
        );
      }
    } else {
      // Shop Wallet Toast: report updated actual liquidity balance (balance), not limit
      const newShopBal = Math.max(0, Number(wallet.balance) || 0) + numAmount;
      if (isShopRechargeOverMonthlyCap || newShopBal > (stats.monthlyReceiveLimit || 200000)) {
        showToast(
          `تمت إضافة السيولة لخط (${wallet.label || wallet.phoneNumber}) بمبلغ ${formatCurrency(numAmount)} (الرصيد: ${formatCurrency(newShopBal)}) — ⚠️ تنبيه: تم تجاوز 200,000 ج.م على الخط!`,
          'warning'
        );
      } else {
        showToast(
          `تم شحن وتغذية رصيد السيولة في خط (${wallet.label || wallet.phoneNumber}) بمبلغ ${formatCurrency(numAmount)} — الرصيد الفعلي الجديد: ${formatCurrency(newShopBal)}`,
          'success'
        );
      }
    }

    return newTx;
  };

  // Add client payment (سداد دفعة نقدية أو بنكية من حساب العميل أو صرف مستحقات للعميل الدائن)
  const persistAssignedRecipientMeta = (recipientId, nextType) => {
    try {
      window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', {
        detail: { resultingType: nextType, clientId: recipientId }
      }));
    } catch {
      // ignore event dispatch errors
    }
  };

  const applyAssignedDebtToClient = ({
    recipient,
    amount,
    rawAmount = null,
    paymentMethod = 'cash',
    dateObj,
    dateOnly,
    timeStr,
    assignedTxId,
    linkedPaymentId = null,
    linkedSupplierPaymentId = null,
    fromClientId = null,
    fromClientName = null,
    fromSupplierId = null,
    fromSupplierName = null,
    notes = ''
  }) => {
    const getEntityCutoffMax = (entity) => {
      if (!entity?.id) return 0;
      let sAt = entity.settledAt;
      let exD = entity.excessDebtDate;
      let exC = entity.excessCreditDate;
      try {
        if (!sAt) sAt = localStorage.getItem(`elaasar_client_settled_at_${entity.id}`);
        if (!exD) exD = localStorage.getItem(`elaasar_client_excess_debt_date_${entity.id}`);
        if (!exC) exC = localStorage.getItem(`elaasar_client_excess_credit_date_${entity.id}`);
      } catch {}
      return Math.max(
        sAt ? (new Date(sAt).getTime() || 0) : 0,
        exD ? (new Date(exD).getTime() || 0) : 0,
        exC ? (new Date(exC).getTime() || 0) : 0
      );
    };

    const recipCutoffMax = getEntityCutoffMax(recipient);
    const reqTs = dateObj.getTime();
    const safeRecipTs = recipCutoffMax > 0 && reqTs <= recipCutoffMax && getLocalDateString(dateObj) >= getLocalDateString(new Date(recipCutoffMax))
      ? Math.max(reqTs, recipCutoffMax + 1000)
      : reqTs;
    const safeRecipDate = new Date(safeRecipTs);
    const recipDateOnly = getLocalDateString(safeRecipDate);

    const recipSnap = resolveClientLedgerSnapshot(recipient, transactions, {
      defaultClientType: recipient.clientType || 'عادي',
      useLocalFallback: true
    });
    const prevExcessDebt = Math.max(0, Number(recipient.excessDebt) || 0);
    const prevExcessCredit = Math.max(0, Number(recipient.excessCredit) || 0);
    const effectiveCreditorCredit = recipSnap.effectiveClientType === 'دائن' && recipSnap.creditAmount > 0
      ? recipSnap.creditAmount
      : prevExcessCredit;
    const wasCreditor = (recipient.clientType === 'دائن' && prevExcessCredit > 0) || (recipSnap.effectiveClientType === 'دائن' && recipSnap.creditAmount > 0);

    let nextType = 'مدين';
    let nextExcessDebt = prevExcessDebt;
    let nextExcessCredit = 0;
    let assignedNet = amount;
    let shouldClosePriorCycle = false;
    let markAssignedTxSettled = false;

    if (wasCreditor) {
      const leftoverCredit = effectiveCreditorCredit - amount;
      if (leftoverCredit > 0.009) {
        nextType = 'دائن';
        nextExcessCredit = Number(leftoverCredit.toFixed(2));
        nextExcessDebt = 0;
        assignedNet = 0;
        shouldClosePriorCycle = true;
        markAssignedTxSettled = true;
      } else if (Math.abs(leftoverCredit) <= 0.009) {
        nextType = 'عادي';
        nextExcessCredit = 0;
        nextExcessDebt = 0;
        assignedNet = 0;
        shouldClosePriorCycle = true;
        markAssignedTxSettled = true;
      } else {
        nextType = 'مدين';
        nextExcessCredit = 0;
        nextExcessDebt = Number((prevExcessDebt + Math.abs(leftoverCredit)).toFixed(2));
        assignedNet = Math.abs(leftoverCredit);
        shouldClosePriorCycle = true;
        markAssignedTxSettled = true;
      }
    } else if (prevExcessDebt > 0) {
      nextExcessDebt = Number((prevExcessDebt + amount).toFixed(2));
      assignedNet = amount;
      markAssignedTxSettled = true;
    } else {
      nextExcessDebt = 0;
      assignedNet = amount;
    }

    const fromSourceLabel = fromSupplierName
      ? `المورد (${fromSupplierName})`
      : `العميل (${fromClientName || ''})`;

    const assignedDebtTx = {
      id: assignedTxId,
      clientId: recipient.id,
      customerId: recipient.id,
      customerName: recipient.name,
      type: 'assigned_debt',
      amount: assignedNet,
      rawAmount: rawAmount != null ? rawAmount : amount,
      paymentMethod: paymentMethod || 'cash',
      assignedFromClientId: fromClientId,
      assignedFromClientName: fromClientName,
      assignedFromSupplierId: fromSupplierId,
      assignedFromSupplierName: fromSupplierName,
      linkedPaymentId,
      linkedSupplierPaymentId,
      isSettled: markAssignedTxSettled,
      notes: notes.trim() || `دين محوّل من ${fromSourceLabel} — أصبح مديناً لصاحب المحل`,
      date: safeRecipDate.toISOString(),
      dateOnly: recipDateOnly,
      time: timeStr,
      transactionCode: `DEBT-${Math.floor(100000 + Math.random() * 900000)}`
    };

    if (shouldClosePriorCycle) {
      const targetWalletIds = new Set((recipient.wallets || []).map(w => w.id));
      setTransactions(prev => prev.map(t => {
        const isRecipTx = t.clientId === recipient.id || t.customerId === recipient.id || targetWalletIds.has(t.walletId);
        if (isRecipTx && !t.isSettled) {
          return { ...t, isSettled: true, settledCycleId: assignedTxId };
        }
        return t;
      }));
    }

    const transitionIso = safeRecipDate.toISOString();
    setClients(prev => prev.map(c => {
      if (c.id !== recipient.id) return c;
      const updated = {
        ...c,
        clientType: nextType,
        excessDebt: nextType === 'مدين' ? nextExcessDebt : 0,
        excessDebtDate: nextType === 'مدين' && nextExcessDebt > 0
          ? (shouldClosePriorCycle ? transitionIso : (c.excessDebtDate || transitionIso))
          : null,
        excessCredit: nextType === 'دائن' ? nextExcessCredit : 0,
        excessCreditDate: nextType === 'دائن' ? (c.excessCreditDate || transitionIso) : null,
        ...(shouldClosePriorCycle ? { settledAt: transitionIso } : {})
      };
      realtime.saveClient(updated);
      return updated;
    }));

    persistAssignedRecipientMeta(
      recipient.id,
      nextType,
      nextType === 'دائن' ? nextExcessCredit : nextExcessDebt
    );

    return assignedDebtTx;
  };

  const addClientPayment = ({
    clientId,
    amount,
    rawAmount = null,
    excessDebt = null,
    creditBefore = null,
    notes = '',
    paymentMethod = 'cash',
    shopWalletId = null,
    instapayAccountId = null,
    instantBalanceAccountId = null,
    isCreditorPayout = false,
    payToClientId = null,
    payToSupplierId = null,
    date = null,
    time = null
  }) => {
    if (!requirePermission('allowClientPayment')) return null;
    const client = clients.find(c => c.id === clientId);
    if (!client) {
      showToast('العميل غير موجود', 'error');
      return null;
    }

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      showToast('يرجى إدخال مبلغ سداد صحيح أكبر من 0', 'error');
      return null;
    }

    const recipient = payToClientId ? clients.find(c => c.id === payToClientId) : null;
    const targetSupplier = payToSupplierId ? suppliers.find(s => s.id === payToSupplierId) : null;
    const isPayToOtherClient = Boolean(payToClientId);
    const isPayToSupplier = Boolean(payToSupplierId);
    const isCrossEntity = isPayToOtherClient || isPayToSupplier;

    if (isPayToOtherClient && isPayToSupplier) {
      showToast('اختر جهة تسديد واحدة فقط', 'error');
      return null;
    }
    if (isCrossEntity && isCreditorPayout) {
      showToast('صرف مستحقات الدائن يتم من خزينة المحل فقط', 'error');
      return null;
    }
    if (isPayToOtherClient) {
      if (!recipient) {
        showToast('العميل المسدد له غير موجود', 'error');
        return null;
      }
      if (recipient.id === client.id) {
        showToast('لا يمكن تسديد العميل لنفسه. اختر عميلاً آخر.', 'error');
        return null;
      }
    }
    if (isPayToSupplier && !targetSupplier) {
      showToast('المورد المسدد له غير موجود', 'error');
      return null;
    }

    const treasuryAmt = Number(rawAmount) || numAmount;
    const resolvedMethod = paymentMethod || 'cash';
    const channelMap = {
      cash: 'drawerCash',
      vodafone_cash: 'vodafoneCash',
      wallet: 'vodafoneCash',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      opay: 'instantBalance',
      masary: 'instantBalance',
      instapay: 'instapay',
      bank: 'bankAccounts'
    };
    const targetChannel = isCrossEntity ? null : (channelMap[resolvedMethod] || 'drawerCash');

    const selectedShopWallet = !isCrossEntity && shopWalletId ? shopWallets.find(w => w.id === shopWalletId) : null;
    const selectedInstapayAcc = !isCrossEntity && instapayAccountId ? instapayAccounts.find(a => a.id === instapayAccountId) : null;
    const selectedInstantAcc = !isCrossEntity && instantBalanceAccountId ? instantBalanceAccounts.find(a => a.id === instantBalanceAccountId) : null;

    if (!isCrossEntity && targetChannel === 'instantBalance') {
      if (!selectedInstantAcc) {
        showToast('يرجى اختيار الرقم الماستر للخدمة أولاً', 'error');
        return null;
      }
      if (selectedInstantAcc.numberType !== 'master') {
        showToast('السداد عبر فوري وأوباي ومصاري متاح للأرقام الماستر فقط', 'error');
        return null;
      }
      if (isCreditorPayout) {
        const curInstantBal = Math.max(0, Number(selectedInstantAcc.balance) || 0);
        if (treasuryAmt > curInstantBal) {
          const pName = getInstantProvider(selectedInstantAcc.provider)?.label || selectedInstantAcc.provider;
          showToast(`الرصيد المتاح في ${pName} (${selectedInstantAcc.phoneNumber}) هو (${formatCurrency(curInstantBal)}) ولا يكفي لصرف (${formatCurrency(treasuryAmt)})!`, 'error');
          return null;
        }
      }
    }

    // Validate shop line liquidity & 60k/day + 200k/month limits when paying OUT to a creditor via Vodafone Cash
    if (!isCrossEntity && isCreditorPayout && targetChannel === 'vodafoneCash' && selectedShopWallet) {
      const wBal = Math.max(0, Number(selectedShopWallet.balance) || 0);
      const wStats = calculateWalletStats({ ...selectedShopWallet, isShopWallet: true }, transactions);
      if (treasuryAmt > wBal) {
        showToast(`رصيد السيولة الفعلي في خط (${selectedShopWallet.label}) هو (${formatCurrency(wBal)}) ولا يكفي لصرف (${formatCurrency(treasuryAmt)})!`, 'error');
        return null;
      }
      if (treasuryAmt > wStats.remainingDailyTransfer) {
        showToast(`عفواً، يتجاوز الحد اليومي للتحويل من خط (${selectedShopWallet.label}) (المتبقي اليوم: ${formatCurrency(wStats.remainingDailyTransfer)})`, 'error');
        return null;
      }
      if (treasuryAmt > wStats.remainingLimit) {
        showToast(`عفواً، يتجاوز الليميت الشهري المتبقي لخط (${selectedShopWallet.label}) (${formatCurrency(wStats.remainingLimit)})`, 'error');
        return null;
      }
    }

    // Soft-warn (do not block) when collecting into a shop line above 200k/month
    if (!isCrossEntity && !isCreditorPayout && targetChannel === 'vodafoneCash' && selectedShopWallet) {
      const wStats = calculateWalletStats({ ...selectedShopWallet, isShopWallet: true }, transactions);
      if (treasuryAmt > wStats.remainingIncomingLimit) {
        showToast(
          `⚠️ تنبيه: خط المحل (${selectedShopWallet.label || selectedShopWallet.phoneNumber}) تجاوز حد ${formatCurrency(wStats.monthlyReceiveLimit)} ج.م سيولة وتم حفظ العملية بنجاح.`,
          'warning'
        );
      }
    }

    if (!claimUniqueOperation('client_payment', [clientId, numAmount, resolvedMethod, isCreditorPayout ? 1 : 0, payToClientId || payToSupplierId])) {
      return null;
    }

    const instantProviderLabel = selectedInstantAcc
      ? (getInstantProvider(selectedInstantAcc.provider)?.label || selectedInstantAcc.provider)
      : '';
    const methodDisplayLabel = getPaymentMethodLabel(resolvedMethod);
    const paymentSourceLabel = isPayToOtherClient
      ? `${methodDisplayLabel} — تسديد لعميل آخر (${recipient.name})`
      : isPayToSupplier
      ? `${methodDisplayLabel} — تسديد للمورد (${targetSupplier.name})`
      : selectedInstantAcc
      ? `${instantProviderLabel} ماستر (${selectedInstantAcc.label?.trim() || selectedInstantAcc.phoneNumber})`
      : selectedInstapayAcc
      ? `إنستاباي (${selectedInstapayAcc.accountName})`
      : selectedShopWallet
      ? `فودافون كاش (${selectedShopWallet.label || selectedShopWallet.phoneNumber})`
      : targetChannel === 'vodafoneCash'
      ? 'فودافون كاش'
      : targetChannel === 'instapay'
      ? 'إنستاباي'
      : targetChannel === 'bankAccounts'
      ? 'تحويل بنكي'
      : targetChannel === 'instantBalance'
      ? 'رصيد فوري / مصاري / أوباي'
      : 'كاش بالدرج';

    const reqDateObj = date ? new Date(date) : new Date();
    let payerSettledAt = client?.settledAt;
    let payerExcessDebtDate = client?.excessDebtDate;
    let payerExcessCreditDate = client?.excessCreditDate;
    try {
      if (!payerSettledAt) payerSettledAt = localStorage.getItem(`elaasar_client_settled_at_${client.id}`);
      if (!payerExcessDebtDate) payerExcessDebtDate = localStorage.getItem(`elaasar_client_excess_debt_date_${client.id}`);
      if (!payerExcessCreditDate) payerExcessCreditDate = localStorage.getItem(`elaasar_client_excess_credit_date_${client.id}`);
    } catch {}
    const payerCutoffMax = Math.max(
      payerSettledAt ? (new Date(payerSettledAt).getTime() || 0) : 0,
      payerExcessDebtDate ? (new Date(payerExcessDebtDate).getTime() || 0) : 0,
      payerExcessCreditDate ? (new Date(payerExcessCreditDate).getTime() || 0) : 0
    );
    const reqPaymentTs = reqDateObj.getTime();
    const safePaymentTs =
      payerCutoffMax > 0 &&
      reqPaymentTs <= payerCutoffMax &&
      getLocalDateString(reqDateObj) >= getLocalDateString(new Date(payerCutoffMax))
        ? Math.max(reqPaymentTs, payerCutoffMax + 1000)
        : reqPaymentTs;
    const dateObj = new Date(safePaymentTs);
    const activeShiftMeta = resolveActiveClientShiftMeta(client, date);
    const dateOnly = activeShiftMeta.shiftBusinessDate || getLocalDateString(dateObj);
    const timeStr = time ? formatTimeArabic(time) : formatTimeArabic(dateObj);
    const stamp = Date.now();
    const payTxId = `tx-pay-${stamp}`;
    const assignedTxId = `tx-debt-${stamp}`;
    const linkedSupPayId = isPayToSupplier ? createUniqueId('spay') : null;

    const newTx = {
      id: payTxId,
      clientId: client.id,
      customerId: client.id,
      customerName: client.name,
      shiftId: activeShiftMeta.shiftId,
      shiftBusinessDate: activeShiftMeta.shiftBusinessDate,
      type: 'client_payment',
      isCreditorPayout: Boolean(isCreditorPayout),
      amount: numAmount,
      rawAmount: treasuryAmt,
      excessDebt: Number(excessDebt) || 0,
      creditBefore: Number(creditBefore) || 0,
      paymentMethod: resolvedMethod,
      paidChannel: targetChannel,
      shopWalletId: selectedShopWallet?.id || null,
      instapayAccountId: selectedInstapayAcc?.id || null,
      instantBalanceAccountId: selectedInstantAcc?.id || null,
      paymentSourceLabel,
      payToClientId: isPayToOtherClient ? recipient.id : null,
      payToClientName: isPayToOtherClient ? recipient.name : null,
      linkedAssignedDebtId: isPayToOtherClient ? assignedTxId : null,
      payToSupplierId: isPayToSupplier ? targetSupplier.id : null,
      payToSupplierName: isPayToSupplier ? targetSupplier.name : null,
      linkedSupplierPaymentId: linkedSupPayId,
      notes: notes.trim() || (isPayToOtherClient
        ? `سداد عبر تحويل للعميل (${recipient.name}) — ${methodDisplayLabel}`
        : isPayToSupplier
        ? `سداد محوّل للمورد (${targetSupplier.name}) — ${methodDisplayLabel}`
        : (isCreditorPayout ? 'صرف وسداد مستحقات للعميل الدائن' : 'سداد دفعة من الحساب')),
      date: dateObj.toISOString(),
      dateOnly,
      time: timeStr,
      transactionCode: `PAY-${Math.floor(100000 + Math.random() * 900000)}`
    };

    let assignedDebtTx = null;
    if (isPayToOtherClient) {
      assignedDebtTx = applyAssignedDebtToClient({
        recipient,
        amount: numAmount,
        rawAmount: treasuryAmt,
        paymentMethod: resolvedMethod,
        dateObj,
        dateOnly,
        timeStr,
        assignedTxId,
        linkedPaymentId: payTxId,
        fromClientId: client.id,
        fromClientName: client.name,
        notes: notes.trim()
      });
    }

    if (isPayToSupplier && targetSupplier && linkedSupPayId) {
      const supShiftMeta = resolveActiveEntityShiftMeta(targetSupplier, date);
      const supPayRecord = {
        id: linkedSupPayId,
        supplierId: targetSupplier.id,
        amount: numAmount,
        rawAmount: treasuryAmt,
        paymentMethod: resolvedMethod,
        paidChannel: null,
        isDebtorCollection: false,
        fromClientId: client.id,
        fromClientName: client.name,
        linkedClientPaymentTxId: payTxId,
        notes: notes.trim() || `سداد محوّل من العميل (${client.name}) — ${methodDisplayLabel}`,
        date: dateObj.toISOString(),
        dateOnly: supShiftMeta.shiftBusinessDate || getLocalDateString(dateObj),
        shiftId: supShiftMeta.shiftId,
        shiftBusinessDate: supShiftMeta.shiftBusinessDate,
        time: timeStr
      };
      setSuppliers(prev =>
        prev.map(s =>
          s.id === targetSupplier.id
            ? { ...s, payments: [supPayRecord, ...(s.payments || [])] }
            : s
        )
      );
    }

    if (!isCrossEntity) {
      if (targetChannel === 'vodafoneCash' && selectedShopWallet) {
        setShopWallets(prev => prev.map(w => {
          if (w.id !== selectedShopWallet.id) return w;
          const curBal = Number(w.balance) || 0;
          const nextBal = isCreditorPayout ? Math.max(0, curBal - treasuryAmt) : curBal + treasuryAmt;
          return { ...w, balance: nextBal };
        }));
      }

      if (targetChannel === 'instapay' && selectedInstapayAcc) {
        setInstapayAccounts(prev => prev.map(acc => {
          if (acc.id !== selectedInstapayAcc.id) return acc;
          const curBal = Number(acc.balance) || 0;
          const nextBal = isCreditorPayout ? Math.max(0, curBal - treasuryAmt) : curBal + treasuryAmt;
          return { ...acc, balance: nextBal };
        }));
      }

      if (targetChannel === 'instantBalance' && selectedInstantAcc) {
        setInstantBalanceAccounts(prev => prev.map(acc => {
          if (acc.id !== selectedInstantAcc.id) return acc;
          const curBal = Number(acc.balance) || 0;
          const nextBal = isCreditorPayout ? Math.max(0, curBal - treasuryAmt) : curBal + treasuryAmt;
          return { ...acc, balance: nextBal };
        }));
      }

      setTreasury(prev => {
        const historyEntry = {
          id: `mov-${Date.now()}-clpay`,
          date: dateObj.toISOString(),
          type: isCreditorPayout ? 'client_payout' : 'client_collection',
          channel: targetChannel,
          amount: treasuryAmt,
          isIncrease: !isCreditorPayout,
          notes: isCreditorPayout
            ? `صرف مستحقات للعميل الدائن (${client.name}) عبر ${paymentSourceLabel}`
            : `تحصيل سداد من العميل (${client.name}) إلى ${paymentSourceLabel}`
        };

        if (targetChannel === 'instantBalance') {
          return {
            ...prev,
            lastUpdated: new Date().toISOString(),
            history: [historyEntry, ...(prev.history || [])]
          };
        }

        const curBal = Number(prev[targetChannel]) || 0;
        const nextBal = isCreditorPayout ? Math.max(0, curBal - treasuryAmt) : curBal + treasuryAmt;

        return {
          ...prev,
          [targetChannel]: nextBal,
          lastUpdated: new Date().toISOString(),
          history: [historyEntry, ...(prev.history || [])]
        };
      });
    }

    const txsToAdd = assignedDebtTx ? [assignedDebtTx, newTx] : [newTx];
    setTransactions(prev => [...txsToAdd, ...prev]);
    txsToAdd.forEach(tx => realtime.addTransaction(tx));

    triggerConfetti();
    return newTx;
  };

  // Archive a completed customer accounting cycle or payment (أرشفة دورة حساب العميل أو الدفعة في الأرشيف)
  const archiveClientCycle = ({
    clientId,
    clientName,
    cycleType,
    operationCategory = 'payment',
    rechargeAmount = 0,
    debtBefore = 0,
    creditBefore = 0,
    amountPaid = 0,
    rawAmount = null,
    paymentMethod = 'cash',
    excessAmount = 0,
    finalBalance = 0,
    resultingType = 'عادي',
    notes = '',
    date = null,
    time = null,
    walletPhone = '',
    walletLabel = '',
    transactionId = null,
    salesInvoiceId = null,
    sourceChannel = null,
    isInstapayFunded = false,
    isClosedCycle = false
  }) => {
    const dateObj = date ? new Date(date) : new Date();
    const dateOnly = getLocalDateString(dateObj);
    const timeStr = time ? formatTimeArabic(time) : formatTimeArabic(dateObj);

    const newArchive = {
      id: `arch-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      transactionId: transactionId || null,
      ...(salesInvoiceId ? { salesInvoiceId } : {}),
      clientId,
      clientName: clientName || 'عميل',
      cycleType: cycleType || 'تسوية حساب',
      operationCategory: operationCategory || (cycleType?.includes('شحن') ? 'recharge' : 'payment'),
      debtBefore: Number(debtBefore) || 0,
      creditBefore: Number(creditBefore) || 0,
      amountPaid: Number(amountPaid) || 0,
      rechargeAmount: Number(rechargeAmount) || 0,
      rawAmount: rawAmount !== null ? Number(rawAmount) : Number(amountPaid) || 0,
      paymentMethod: paymentMethod || 'cash',
      excessAmount: Number(excessAmount) || 0,
      finalBalance: Number(finalBalance) || 0,
      resultingType: resultingType || 'عادي',
      walletPhone: walletPhone || '',
      walletLabel: walletLabel || '',
      sourceChannel: sourceChannel || null,
      isInstapayFunded: Boolean(isInstapayFunded),
      notes: notes.trim(),
      performedBy: activeActorName,
      date: dateObj.toISOString(),
      dateOnly,
      time: timeStr
    };

    setClientArchives(prev => [newArchive, ...prev]);

    // Only mark past transactions as settled if this payment explicitly closes the accounting cycle
    if (isClosedCycle || resultingType === 'عادي') {
      const targetClient = clients.find(c => c.id === clientId);
      const targetWalletIds = new Set((targetClient?.wallets || []).map(w => w.id));
      setTransactions(prev => {
        const next = prev.map(t => {
          const isClientTx = t.clientId === clientId || t.customerId === clientId || targetWalletIds.has(t.walletId);
          if (isClientTx && !t.isSettled) {
            return { ...t, isSettled: true, settledCycleId: newArchive.id };
          }
          return t;
        });
        return next;
      });
    }

    return newArchive;
  };

  const deleteClientArchive = (archiveId, transactionId = null) => {
    if (!requirePermission('allowDelete')) return false;
    setClientArchives(prev => prev.filter(a => a.id !== archiveId));
    setDismissedArchiveIds(prev => {
      const next = new Set(prev);
      if (archiveId) next.add(archiveId);
      if (transactionId) next.add(transactionId);
      if (typeof archiveId === 'string' && archiveId.startsWith('tx_')) {
        next.add(archiveId.replace('tx_', ''));
      }
      storage.saveDismissedArchiveIds(Array.from(next));
      return next;
    });
    showToast('تم مسح السجل من الأرشيف مع بقاء المبيعات وحركات الخط كما هي', 'info');
  };

  // مسح كامل سجلات أرشيف العميل مع الحفاظ التام على المبيعات والشحنات على الخطوط
  const clearClientArchive = (clientId, clientName, records = []) => {
    if (!requirePermission('allowDelete')) return false;
    setClientArchives(prev => prev.filter(a => {
      if (clientId && a.clientId === clientId) return false;
      if (clientName && a.clientName === clientName) return false;
      return true;
    }));

    const nowTimestamp = Date.now();
    if (clientId) {
      updateClient(clientId, { archiveClearedAt: nowTimestamp }, { internal: true });
    }

    setDismissedArchiveIds(prev => {
      const next = new Set(prev);
      (records || []).forEach(r => {
        if (r.id) next.add(r.id);
        if (r.transactionId) next.add(r.transactionId);
        if (typeof r.id === 'string' && r.id.startsWith('tx_')) {
          next.add(r.id.replace('tx_', ''));
        }
      });
      const targetClient = clients.find(c => c.id === clientId || c.name === clientName);
      const targetWalletIds = new Set((targetClient?.wallets || []).map(w => w.id));
      const targetPhones = new Set((targetClient?.wallets || []).map(w => w.phoneNumber).filter(Boolean));
      (transactions || []).forEach(t => {
        const isClientTx = t.clientId === clientId || t.customerId === clientId ||
          (t.walletId && targetWalletIds.has(t.walletId)) ||
          (!t.isShopWallet && !t.clientId && !t.customerId && t.walletPhone && targetPhones.has(t.walletPhone));
        if (isClientTx) {
          next.add(t.id);
          next.add(`tx_${t.id}`);
        }
      });
      storage.saveDismissedArchiveIds(Array.from(next));
      return next;
    });
    showToast('تم مسح أرشيف العميل بنجاح دون التأثير على المبيعات أو حركات الخط', 'success');
  };

  const findOwningClientForTx = (rec) => {
    if (!rec || rec.isShopWallet) return null;
    const cid = rec.customerId || rec.clientId;
    if (cid && cid !== 'shop') {
      const found = clients.find(c => c.id === cid);
      if (found) return found;
    }
    if (rec.walletId) {
      return clients.find(c => (c.wallets || []).some(w => w.id === rec.walletId)) || null;
    }
    return null;
  };

  const syncAffectedClientAfterTxDeletion = (removedTxs = [], extraExcessDebtReductionByClient = {}, fallbackTx = null) => {
    const removedList = Array.isArray(removedTxs) ? removedTxs.filter(Boolean) : (fallbackTx ? [fallbackTx] : []);
    const removedIdSet = new Set(removedList.map(r => r.id).filter(Boolean));
    const targetClient = (fallbackTx && findOwningClientForTx(fallbackTx)) || removedList.map(findOwningClientForTx).find(Boolean);
    if (!targetClient) return;

    const cMode = targetClient.commissionMode || storage.getScopedMeta(`elaasar_client_commission_mode_${targetClient.id}`) || 'deduct';
    const cFactor = targetClient.commissionPercent || storage.getScopedMeta(`elaasar_client_commission_${targetClient.id}`) || '0.995';
    const nextClosings = applyRemoveOperationFromClientClosings({
      client: targetClient,
      deletedOps: removedList,
      transactionsBefore: transactions,
      commissionMode: cMode,
      commissionPercent: cFactor
    });

    const nextPatch = {};
    if (nextClosings !== targetClient.dailyClosings) {
      nextPatch.dailyClosings = nextClosings;
    }

    const selfDebtReduction = extraExcessDebtReductionByClient[targetClient.id] || 0;
    const exDebt = Math.max(0, (Number(targetClient.excessDebt) || 0) - selfDebtReduction);
    const exCredit = Number(targetClient.excessCredit) || 0;
    if (selfDebtReduction > 0) {
      nextPatch.excessDebt = exDebt;
    }

    const walletIdsSet = new Set((targetClient.wallets || []).map(w => w.id));
    const settledTs = targetClient.settledAt ? new Date(targetClient.settledAt).getTime() : 0;
    let cutoff = settledTs;
    if (exCredit > 0 && targetClient.excessCreditDate) cutoff = new Date(targetClient.excessCreditDate).getTime();
    else if (exDebt > 0 && targetClient.excessDebtDate) cutoff = new Date(targetClient.excessDebtDate).getTime();

    const remainingClientTxs = transactions.filter(t => {
      if (!t || removedIdSet.has(t.id) || t.isSettled || t.isShopWallet) return false;
      const belongs =
        walletIdsSet.has(t.walletId) ||
        t.clientId === targetClient.id ||
        t.customerId === targetClient.id;
      if (!belongs) return false;
      if (cutoff === 0) return true;
      return new Date(t.date).getTime() > cutoff;
    });
    const remRecharges = remainingClientTxs.filter(t => t.type === 'recharge' || t.type === 'limit_reset');
    const remPayments = remainingClientTxs.filter(t => t.type === 'client_payment');
    const remAssigned = remainingClientTxs.filter(t => t.type === 'assigned_debt');
    const remTot = calculateClientCycleTotals(remRecharges, cMode, cFactor, {
      clientWallets: targetClient.wallets
    });
    const remInPaid = remPayments.reduce((s, p) => s + (!p.isCreditorPayout ? (Number(p.amount) || 0) : 0), 0);
    const remOutPaid = remPayments.reduce((s, p) => s + (p.isCreditorPayout ? (Number(p.amount) || 0) : 0), 0);
    const remPaid = remInPaid - remOutPaid;
    const remAssignAmt = remAssigned.reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const remNet = exDebt > 0
      ? Math.max(0, exDebt + remRecharges.reduce((s, r) => s + (Number(r.amount) || 0), 0) + remAssignAmt - remPaid)
      : exCredit > 0
      ? (exCredit - remRecharges.reduce((s, r) => s + (Number(r.amount) || 0), 0) - remOutPaid + remInPaid)
      : (remTot.finalAmount + remAssignAmt - remPaid);

    const nextType = remNet > 0.009 ? 'مدين' : remNet < -0.009 ? 'دائن' : 'عادي';
    if (nextType !== targetClient.clientType) {
      nextPatch.clientType = nextType;
    }

    if (Object.keys(nextPatch).length > 0) {
      updateClient(targetClient.id, nextPatch, { internal: true, silentToast: true });
    }
  };

  // Delete transaction (reverts deductions/balances across shift closings, treasury, sub-accounts, limits, & linked supplier transfers)
  const deleteTransaction = (txId, options = {}) => {
    if (!requirePermission('allowDelete')) return false;
    const tx = transactions.find(t => t.id === txId);
    if (!tx) return false;

    const isClientRechargeTx = (tx.type === 'recharge' || tx.type === 'limit_reset') && !tx.isShopWallet && !shopWallets.some(w => w.id === tx.walletId);

    setTransactions(prev => prev.filter(t => t.id !== txId));
    realtime.deleteTransaction(txId);

    // Prevent auto-reconciliation from re-creating a supplier transfer debt that was explicitly deleted
    if (tx.supplierTransferId && !isClientRechargeTx && !options?.skipSupplierTransferRemoval) {
      autoLinkedSupplierTransfersRef.current.add(tx.supplierTransferId);
      setSuppliers(prev =>
        prev.map(s =>
          s.id === tx.supplierId || (s.transfers || []).some(tr => tr.id === tx.supplierTransferId)
            ? {
                ...s,
                transfers: (s.transfers || []).map(tr =>
                  tr.id === tx.supplierTransferId ? { ...tr, clientSyncDismissed: true, alsoRecordedOnClient: false } : tr
                )
              }
            : s
        )
      );
      setDismissedArchiveIds(prev => {
        const next = new Set(prev);
        next.add(tx.supplierTransferId);
        storage.saveDismissedArchiveIds(Array.from(next));
        return next;
      });
    }

    if (tx.type === 'assigned_debt' || (tx.type === 'client_payment' && (tx.payToClientId || tx.linkedAssignedDebtId))) {
      const linkedIds = [tx.id, tx.linkedAssignedDebtId, tx.linkedPaymentId].filter(Boolean);
      const related = transactions.filter(t =>
        linkedIds.includes(t.id) ||
        t.linkedAssignedDebtId === tx.id ||
        t.linkedPaymentId === tx.id
      );
      const allRelated = related.some(t => t.id === tx.id) ? related : [tx, ...related];
      const idsToRemove = new Set(allRelated.map(t => t.id));

      setTransactions(prev => prev.filter(t => !idsToRemove.has(t.id)));
      idsToRemove.forEach(id => {
        if (id !== txId) realtime.deleteTransaction(id);
      });

      const debtReductionMap = {};
      const debtTx = allRelated.find(t => t.type === 'assigned_debt') || (tx.type === 'assigned_debt' ? tx : null);
      const owningClient = findOwningClientForTx(tx);
      if (debtTx?.clientId) {
        const amt = Number(debtTx.amount) || 0;
        debtReductionMap[debtTx.clientId] = amt;
        if (!owningClient || owningClient.id !== debtTx.clientId) {
          setClients(prev => prev.map(c => {
            if (c.id !== debtTx.clientId) return c;
            const nextDebt = Math.max(0, (Number(c.excessDebt) || 0) - amt);
            const updated = {
              ...c,
              excessDebt: nextDebt,
              clientType: nextDebt > 0 ? 'مدين' : c.clientType
            };
            realtime.saveClient(updated);
            return updated;
          }));
        }
      }

      if (debtTx?.linkedSupplierPaymentId && debtTx?.assignedFromSupplierId) {
        const supId = debtTx.assignedFromSupplierId;
        const supPayId = debtTx.linkedSupplierPaymentId;
        setSuppliers(prev => prev.map(s => {
          if (s.id !== supId) return s;
          const nextClosings = applyRemoveOperationFromSupplierClosings({
            supplier: s,
            deletedIds: [supPayId],
            purchasesBefore: purchases,
            purchasesAfter: purchases
          });
          return {
            ...s,
            dailyClosings: nextClosings,
            payments: (s.payments || []).filter(p => p.id !== supPayId)
          };
        }));
      }

      syncAffectedClientAfterTxDeletion(allRelated, debtReductionMap);
      showToast('تم حذف حركة التسديد وعكس أثرها بنجاح', 'info');
      return true;
    }

    if (tx.type === 'client_payment' && tx.payToSupplierId) {
      const targetSupId = tx.payToSupplierId;
      const linkedSupPayId = tx.linkedSupplierPaymentId;
      setTransactions(prev => prev.filter(t => t.id !== txId));
      if (linkedSupPayId) {
        setSuppliers(prev => prev.map(s => {
          if (s.id !== targetSupId) return s;
          const nextClosings = applyRemoveOperationFromSupplierClosings({
            supplier: s,
            deletedIds: [linkedSupPayId],
            purchasesBefore: purchases,
            purchasesAfter: purchases
          });
          return {
            ...s,
            dailyClosings: nextClosings,
            payments: (s.payments || []).filter(p => p.id !== linkedSupPayId)
          };
        }));
      }
      syncAffectedClientAfterTxDeletion([tx]);
      showToast('تم حذف سداد العميل للمورد وعكس أثره من الحسابين بنجاح', 'info');
      return true;
    }

    if (tx.type === 'client_payment') {
      const treasuryAmt = Number(tx.rawAmount) || Number(tx.amount) || 0;
      const channelMap = {
        cash: 'drawerCash',
        vodafone_cash: 'vodafoneCash',
        wallet: 'vodafoneCash',
        fawry: 'instantBalance',
        obay: 'instantBalance',
        opay: 'instantBalance',
        masary: 'instantBalance',
        instapay: 'instapay',
        bank: 'bankAccounts'
      };
      const ch = tx.paidChannel || channelMap[tx.paymentMethod] || 'drawerCash';

      if (treasuryAmt > 0 && ch) {
        if (ch === 'vodafoneCash' && tx.shopWalletId) {
          setShopWallets(prev => prev.map(w => {
            if (w.id !== tx.shopWalletId) return w;
            const cur = Number(w.balance) || 0;
            return { ...w, balance: tx.isCreditorPayout ? cur + treasuryAmt : Math.max(0, cur - treasuryAmt) };
          }));
        }
        if (ch === 'instapay' && tx.instapayAccountId) {
          setInstapayAccounts(prev => prev.map(acc => {
            if (acc.id !== tx.instapayAccountId) return acc;
            const cur = Number(acc.balance) || 0;
            return { ...acc, balance: tx.isCreditorPayout ? cur + treasuryAmt : Math.max(0, cur - treasuryAmt) };
          }));
        }
        if (ch === 'instantBalance' && tx.instantBalanceAccountId) {
          setInstantBalanceAccounts(prev => prev.map(acc => {
            if (acc.id !== tx.instantBalanceAccountId) return acc;
            const cur = Number(acc.balance) || 0;
            return { ...acc, balance: tx.isCreditorPayout ? cur + treasuryAmt : Math.max(0, cur - treasuryAmt) };
          }));
        }
        if (ch !== 'instantBalance') {
          setTreasury(prev => ({
            ...prev,
            [ch]: tx.isCreditorPayout
              ? (Number(prev[ch]) || 0) + treasuryAmt
              : Math.max(0, (Number(prev[ch]) || 0) - treasuryAmt),
            lastUpdated: new Date().toISOString()
          }));
        }
      }
      syncAffectedClientAfterTxDeletion([tx]);
      showToast(`تم حذف حركة السداد بقيمة ${formatCurrency(tx.amount)} وتعديل حساب اليومية`, 'info');
      return true;
    } else if (tx.type === 'product_sale') {
      if (tx.productId && tx.variantColor) {
        setInventory(prev => {
          const next = prev.map(p => {
            if (p.id === tx.productId) {
              const updatedVariants = (p.variants || []).map(v => {
                if (v.color === tx.variantColor) {
                  return { ...v, quantity: (Number(v.quantity) || 0) + (Number(tx.quantity) || 1) };
                }
                return v;
              });
              const newTotal = updatedVariants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);
              return { ...p, variants: updatedVariants, totalQuantity: newTotal };
            }
            return p;
          });
          const updated = next.find(p => p.id === tx.productId);
          if (updated) realtime.saveProduct(updated);
          return next;
        });
      }

      // Reverse treasury & sub-account revenue if product sale had credited a channel (supports split payments)
      const fallbackAmt = tx.paidCollectedAmount !== undefined ? (Number(tx.paidCollectedAmount) || 0) : (Number(tx.amount) || 0);
      const fallbackChannel = tx.paidChannel !== undefined ? tx.paidChannel : (
        tx.paymentMethod === 'vodafone_cash' ? 'vodafoneCash' :
        tx.paymentMethod === 'instapay' ? 'instapay' :
        tx.paymentMethod === 'bank' ? 'bankAccounts' :
        tx.paymentMethod === 'cash' ? 'drawerCash' : null
      );
      const revSplits = Array.isArray(tx.paymentSplits) && tx.paymentSplits.length > 0
        ? tx.paymentSplits
        : (fallbackChannel && fallbackAmt > 0
            ? [{
                channel: fallbackChannel,
                collectedAmount: fallbackAmt,
                shopWalletId: tx.shopWalletId || null,
                instapayAccountId: tx.instapayAccountId || null,
                instantBalanceAccountId: tx.instantBalanceAccountId || null
              }]
            : []);

      const activeRevSplits = revSplits.filter((sp) => (Number(sp?.walletDepositAmount ?? sp?.collectedAmount ?? sp?.amount) || 0) > 0 && sp?.channel);
      if (activeRevSplits.length > 0) {
        activeRevSplits.forEach((sp) => {
          const spAmt = Number(sp.walletDepositAmount ?? sp.collectedAmount ?? sp.amount) || 0;
          if (sp.channel === 'vodafoneCash' && sp.shopWalletId) {
            setShopWallets(prev => prev.map(w =>
              w.id === sp.shopWalletId ? { ...w, balance: Math.max(0, Number(((Number(w.balance) || 0) - spAmt).toFixed(2))) } : w
            ));
          } else if (sp.channel === 'instapay' && sp.instapayAccountId) {
            setInstapayAccounts(prev => prev.map(a =>
              a.id === sp.instapayAccountId ? { ...a, balance: Math.max(0, Number(((Number(a.balance) || 0) - spAmt).toFixed(2))) } : a
            ));
          } else if (sp.channel === 'instantBalance' && sp.instantBalanceAccountId) {
            setInstantBalanceAccounts(prev => prev.map(a =>
              a.id === sp.instantBalanceAccountId ? { ...a, balance: Math.max(0, Number(((Number(a.balance) || 0) - spAmt).toFixed(2))) } : a
            ));
          }
        });
        setTreasury(prev => {
          let nextT = { ...prev, lastUpdated: new Date().toISOString(), history: [...(prev.history || [])] };
          activeRevSplits.forEach((sp, idx) => {
            const spAmt = Number(sp.walletDepositAmount ?? sp.collectedAmount ?? sp.amount) || 0;
            if (sp.channel !== 'instantBalance') {
              nextT[sp.channel] = Math.max(0, Number(((Number(nextT[sp.channel]) || 0) - spAmt).toFixed(2)));
            }
            nextT.history = [
              {
                id: `mov-${Date.now()}-rev-sale-${idx}`,
                date: new Date().toISOString(),
                type: 'product_sale_reversal',
                channel: sp.channel,
                amount: spAmt,
                isIncrease: false,
                notes: `عكس مبيعات محذوفة: ${tx.productName || 'منتج'} (${formatCurrency(spAmt)})`
              },
              ...nextT.history
            ];
          });
          return nextT;
        });
      }

      showToast(`تم حذف حركة البيع وإعادة (${tx.quantity || 1}) قطعة إلى مخزون "${tx.productName || 'المنتج'}"`, 'info');
    } else if (tx.type === 'transfer_out' && tx.instantBalanceAccountId) {
      const amt = Number(tx.amount) || 0;
      const isCardAir = tx.instantBalanceTarget === 'card_air';
      const revCostBasis = tx.costBasis ?? (amt * (Number(tx.costRate) || 1));
      setInstantBalanceAccounts(prev => prev.map(a => {
        if (a.id === tx.instantBalanceAccountId) {
          if (isCardAir && a.provider === 'fawry') {
            return { ...a, cardAirBalance: Number(((Number(a.cardAirBalance) || 0) + amt).toFixed(2)) };
          }
          return restoreAccountWithCostBasis(a, amt, tx.costBasis ?? null, tx.costRate || 1);
        }
        if (tx.targetRetailMachineId && a.id === tx.targetRetailMachineId) {
          return rollbackInstantAccountPurchase(a, amt, revCostBasis, 'main');
        }
        return a;
      }));
      showToast(`تم حذف تحويل ${tx.instantProviderLabel || 'الرصيد الفوري'} وإعادة ${formatCurrency(amt)} إلى رصيد الحساب`, 'info');
    } else if (tx.type === 'transfer_out' && tx.paymentMethod === 'instapay' && tx.instapayAccountId) {
      const amt = Number(tx.totalDebited) || ((Number(tx.amount) || 0) + (Number(tx.serviceFee) || 0) + (Number(tx.fee) || 0));
      setInstapayAccounts(prev => prev.map(a =>
        a.id === tx.instapayAccountId
          ? restoreAccountWithCostBasis(a, amt, tx.costBasis ?? null, tx.costRate || 1)
          : a
      ));
      setTreasury(prev => ({
        ...prev,
        instapay: Number(((Number(prev.instapay) || 0) + amt).toFixed(2)),
        lastUpdated: new Date().toISOString()
      }));
      showToast(`تم حذف تحويل إنستاباي وإعادة ${formatCurrency(amt)} إلى رصيد الحساب`, 'info');
    } else if ((tx.type === 'transfer_out' || tx.type === 'recharge') && (tx.isShopWallet || shopWallets.some(w => w.id === tx.walletId))) {
      const amt = Number(tx.amount) || 0;
      const isOut = tx.type === 'transfer_out';
      setShopWallets(prev => prev.map(w => {
        if (w.id !== tx.walletId) return w;
        const curBal = Math.max(0, Number(w.balance) || 0);
        const curCostBal = w.costBalance !== undefined && w.costBalance !== null ? Math.max(0, Number(w.costBalance) || 0) : curBal;
        const revertRate = Number(tx.costRate) > 0 ? Number(tx.costRate) : (curBal > 0 ? (curCostBal / curBal) : (Number(w.lastCostRate) || 1));
        const txCostAmt = tx.costBasis !== undefined && tx.costBasis !== null ? Number(tx.costBasis) : Number((amt * revertRate).toFixed(2));
        const nextBal = isOut ? curBal + amt : Math.max(0, curBal - amt);
        const nextCostBal = nextBal <= 0 ? 0 : (isOut ? Number((curCostBal + txCostAmt).toFixed(2)) : Math.max(0, Number((curCostBal - txCostAmt).toFixed(2))));
        return { ...w, balance: nextBal, costBalance: nextCostBal };
      }));
      setTreasury(prev => ({
        ...prev,
        vodafoneCash: isOut ? (Number(prev.vodafoneCash) || 0) + amt : Math.max(0, (Number(prev.vodafoneCash) || 0) - amt),
        lastUpdated: new Date().toISOString()
      }));
      showToast(`تم حذف العملية وإعادة ضبط رصيد خط المحل بمقدار ${formatCurrency(amt)}`, 'info');
      return true;
    } else if (isClientRechargeTx) {
      const nowIso = new Date().toISOString();
      const txIdsToRemove = new Set([tx.id]);
      const owningClient = findOwningClientForTx(tx);
      const clientLabel = owningClient?.name || tx.customerName || '';
      let removedSourceLabel = '';

      if (!options?.skipSourceReversal) {
        const deltaAcc = createBalanceDeltaAccumulator();
        const currentInfo = resolveRechargeCurrentSource(tx, {
          transactions,
          suppliers,
          shopWallets,
          instapayAccounts,
          instantBalanceAccounts
        });
        const rawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
        const {
          refundShopWalletId,
          refundInstapayId,
          refundInstantId,
          refundTreasuryKey
        } = resolveRechargeRefundRouting(currentInfo, null);

        appendSourceReversalMutations({
          currentInfo,
          tx,
          rawAmt,
          clientLabel,
          nowIso,
          actionLabel: 'حذف عملية شحن',
          refundShopWalletId,
          refundInstapayId,
          refundInstantId,
          refundTreasuryKey,
          addShopDelta: deltaAcc.addShopDelta,
          addInstapayDelta: deltaAcc.addInstapayDelta,
          addInstantDelta: deltaAcc.addInstantDelta,
          addTreasuryDelta: deltaAcc.addTreasuryDelta,
          txIdsToRemove,
          newTreasuryHistory: deltaAcc.newTreasuryHistory
        });

        const linkedTransferId = currentInfo.supplierTransferRecord?.id || tx.supplierTransferId || null;
        if (linkedTransferId && !options?.skipSupplierTransferRemoval) {
          autoLinkedSupplierTransfersRef.current.add(linkedTransferId);
          setSuppliers(prev => prev.map(s => {
            const hasTr = (s.transfers || []).some(t => t.id === linkedTransferId);
            if (!hasTr) return s;
            const nextClosings = applyRemoveOperationFromSupplierClosings({
              supplier: s,
              deletedIds: [linkedTransferId],
              purchasesBefore: purchases,
              purchasesAfter: purchases
            });
            return {
              ...s,
              dailyClosings: nextClosings,
              transfers: (s.transfers || []).filter(t => t.id !== linkedTransferId)
            };
          }));
          setDismissedArchiveIds(prev => {
            const next = new Set(prev);
            next.add(linkedTransferId);
            storage.saveDismissedArchiveIds(Array.from(next));
            return next;
          });
        }

        commitRechargeBalanceDeltas({
          shopWalletDeltas: deltaAcc.shopWalletDeltas,
          instapayDeltas: deltaAcc.instapayDeltas,
          instantDeltas: deltaAcc.instantDeltas,
          treasuryDeltas: deltaAcc.treasuryDeltas,
          newTreasuryHistory: deltaAcc.newTreasuryHistory,
          nowIso
        });
        removedSourceLabel = currentInfo.label || '';
      }

      if (txIdsToRemove.size > 1) {
        setTransactions(prev => prev.filter(t => !txIdsToRemove.has(t.id)));
        txIdsToRemove.forEach(id => {
          if (id !== txId) realtime.deleteTransaction(id);
        });
      }
      setClientArchives(prev => removeRechargeFromClientArchives(prev, tx));
      syncAffectedClientAfterTxDeletion([tx]);
      showToast(
        removedSourceLabel
          ? `تم حذف الشحنة وتعديل حساب اليومية واسترداد الأرصدة (${removedSourceLabel})`
          : `تم حذف عملية الشحن بقيمة ${formatCurrency(tx.rawAmount ?? tx.amount)} وتعديل حساب اليومية`,
        'info'
      );
      return true;
    } else {
      syncAffectedClientAfterTxDeletion([tx]);
      showToast(`تم حذف التحويل وإعادة ${formatCurrency(tx.amount)} إلى ليميت المحفظة`, 'info');
      return true;
    }
  };

  // Update transaction details
  const updateTransaction = (txId, updatedFields) => {
    if (!requirePermission('allowEdit')) return false;
    setTransactions(prev =>
      prev.map(t => (t.id === txId ? { ...t, ...updatedFields } : t))
    );
    showToast('تم تحديث بيانات المعاملة بنجاح');
  };

  // ==========================================
  // INVENTORY & MOBILE SHOP MANAGEMENT (المخزون والمنتجات)
  // ==========================================
  
  const addProduct = (productData) => {
    if (!requirePermission('allowPurchasesAndSuppliers', 'إضافة صنف للمخزون')) return null;
    const variants = Array.isArray(productData.variants) ? productData.variants : [];
    const totalQty = variants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);

    const newProduct = {
      id: `prod-${Date.now()}`,
      category: productData.category || 'phones', // 'phones' | 'accessories' | 'chargers' | 'screen_protectors' | 'powerbanks' | 'earphones' | 'services'
      name: productData.name.trim(),
      brand: (productData.brand || '').trim(),
      storage: (productData.storage || '').trim(),
      costPrice: Number(productData.costPrice) || 0,
      salePrice: Number(productData.salePrice) || 0,
      minStockAlert: Number(productData.minStockAlert) !== undefined ? Number(productData.minStockAlert) : 5,
      notes: (productData.notes || '').trim(),
      createdAt: new Date().toISOString(),
      variants: variants.map(v => ({
        color: (v.color || 'افتراضي').trim(),
        hex: v.hex || '#1e293b',
        quantity: Math.max(0, Number(v.quantity) || 0)
      })),
      totalQuantity: totalQty
    };

    setInventory(prev => [newProduct, ...prev]);
    realtime.saveProduct(newProduct);
    showToast(`تمت إضافة "${newProduct.name}" بإجمالي ${newProduct.totalQuantity} قطع بنجاح!`);
    return newProduct;
  };

  const updateProduct = (productId, updatedFields) => {
    if (!requirePermission('allowEdit')) return false;
    setInventory(prev => {
      const next = prev.map(p => {
        if (p.id !== productId) return p;

        const merged = { ...p, ...updatedFields };
        if (Array.isArray(updatedFields.variants)) {
          merged.variants = updatedFields.variants.map(v => ({
            color: (v.color || 'افتراضي').trim(),
            hex: v.hex || '#1e293b',
            quantity: Math.max(0, Number(v.quantity) || 0)
          }));
          merged.totalQuantity = merged.variants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);
        }
        return merged;
      });
      const updated = next.find(p => p.id === productId);
      if (updated) realtime.saveProduct(updated);
      return next;
    });
    showToast('تم تحديث بيانات الصنف بنجاح');
  };

  const deleteProduct = (productId) => {
    if (!requirePermission('allowDelete')) return false;
    const prod = inventory.find(p => p.id === productId);
    if (!prod) return;

    // Move to Trash
    const trashedProduct = {
      ...prod,
      deletedAt: new Date().toISOString()
    };
    setTrash(prev => ({
      ...prev,
      products: [trashedProduct, ...(prev.products || []).filter(p => p.id !== productId)]
    }));

    setInventory(prev => prev.filter(p => p.id !== productId));
    realtime.deleteProduct(productId);
    showToast(`تم نقل "${prod.name}" إلى سلة المحذوفات`, 'info');
  };

  /**
   * Sell / deduct product variant from stock and add revenue to liquid capital / treasury
   */
  const executeProductVariantSale = (productId, rawEntries = [], notes = '', customSalePrice = null, paymentOptions = {}) => {
    if (!requirePermission('allowProductSale')) return false;
    const {
      paymentMethod = 'cash',
      shopWalletId = null,
      instapayAccountId = null,
      instantBalanceAccountId = null
    } = paymentOptions || {};

    const prod = inventory.find(p => p.id === productId);
    if (!prod) {
      showToast('المنتج غير موجود بالمخزون', 'error');
      return false;
    }

    // Aggregate duplicate colors safely while preserving order
    const qtyByColor = new Map();
    (Array.isArray(rawEntries) ? rawEntries : []).forEach((entry) => {
      const col = String(entry?.color || '').trim();
      const q = Math.max(0, Math.floor(Number(entry?.quantity) || 0));
      if (!col || q <= 0) return;
      qtyByColor.set(col, (qtyByColor.get(col) || 0) + q);
    });

    if (qtyByColor.size === 0) {
      showToast('يرجى تحديد لون وكمية صالحة للبيع', 'error');
      return false;
    }

    for (const [col, q] of qtyByColor.entries()) {
      const targetVariant = prod.variants?.find(v => v.color === col);
      if (!targetVariant) {
        showToast(`اللون (${col}) غير موجود لهذا المنتج`, 'error');
        return false;
      }
      if ((Number(targetVariant.quantity) || 0) < q) {
        showToast(`الكمية المتاحة من اللون (${col}) غير كافية! المتبقي: ${targetVariant.quantity}`, 'error');
        return false;
      }
    }

    const normalizedEntries = Array.from(qtyByColor.entries()).map(([color, quantity]) => ({ color, quantity }));
    const totalQtySold = normalizedEntries.reduce((s, e) => s + e.quantity, 0);

    const updatedVariants = (prod.variants || []).map(v => {
      const dec = qtyByColor.get(v.color) || 0;
      if (!dec) return v;
      return {
        ...v,
        quantity: Math.max(0, (Number(v.quantity) || 0) - dec)
      };
    });

    const effectivePrice = customSalePrice !== null && !isNaN(Number(customSalePrice)) ? Number(customSalePrice) : Number(prod.salePrice);
    const totalSaleAmount = Number((effectivePrice * totalQtySold).toFixed(2));
    const unitCost = Number(prod.costPrice) || 0;

    const INSTANT_METHODS = ['fawry', 'obay', 'masary'];
    const isInstant = INSTANT_METHODS.includes(paymentMethod);

    const channelMap = {
      cash: 'drawerCash',
      vodafone_cash: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance'
    };
    const channelLabels = {
      drawerCash: 'كاش الدرج',
      vodafoneCash: 'فودافون كاش',
      instapay: 'إنستاباي',
      bankAccounts: 'الحساب البنكي',
      instantBalance: 'رصيد فوري'
    };
    const paidChannel = channelMap[paymentMethod] || 'drawerCash';
    const selectedWallet = paidChannel === 'vodafoneCash' && shopWalletId
      ? shopWallets.find(w => w.id === shopWalletId)
      : null;
    const selectedInsta = paidChannel === 'instapay' && instapayAccountId
      ? instapayAccounts.find(a => a.id === instapayAccountId)
      : null;
    const selectedInstant = isInstant && instantBalanceAccountId
      ? instantBalanceAccounts.find(a => a.id === instantBalanceAccountId)
      : null;

    if (paidChannel === 'vodafoneCash' && shopWallets.length > 0 && shopWalletId && !selectedWallet) {
      showToast('يرجى اختيار خط فودافون كاش صحيح لاستلام المبلغ', 'error');
      return false;
    }
    if (paidChannel === 'vodafoneCash' && selectedWallet && totalSaleAmount > 0) {
      const wStats = calculateWalletStats({ ...selectedWallet, isShopWallet: true }, transactions);
      if (totalSaleAmount > wStats.remainingIncomingLimit) {
        showToast(
          `⚠️ تنبيه: خط المحل (${selectedWallet.label || selectedWallet.phoneNumber}) تجاوز ${formatCurrency(wStats.monthlyReceiveLimit)} ج.م سيولة — تم قبول المبلغ وتسجيل البيع.`,
          'warning'
        );
      }
    }
    if (paidChannel === 'instapay' && instapayAccounts.length > 0 && instapayAccountId && !selectedInsta) {
      showToast('يرجى اختيار حساب إنستاباي صحيح لاستلام المبلغ', 'error');
      return false;
    }

    const dedupKey = normalizedEntries.map(e => `${e.color}:${e.quantity}`).join('+');
    if (!claimUniqueOperation('product_sale', [productId, dedupKey, totalQtySold, totalSaleAmount, paymentMethod])) {
      return false;
    }

    const newTotal = updatedVariants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);

    setInventory(prev => {
      const next = prev.map(p => {
        if (p.id === productId) {
          return {
            ...p,
            variants: updatedVariants,
            totalQuantity: newTotal
          };
        }
        return p;
      });
      const updated = next.find(p => p.id === productId);
      if (updated) realtime.saveProduct(updated);
      return next;
    });

    const colorsSummaryLabel = normalizedEntries.length === 1
      ? normalizedEntries[0].color
      : normalizedEntries.map(e => `${e.color} ×${e.quantity}`).join('، ');

    // Credit revenue to liquid treasury and sub-account so total capital increases by profit
    if (totalSaleAmount > 0) {
      if (selectedWallet) {
        setShopWallets(prev => prev.map(w =>
          w.id === selectedWallet.id ? { ...w, balance: (Number(w.balance) || 0) + totalSaleAmount } : w
        ));
      } else if (selectedInsta) {
        setInstapayAccounts(prev => prev.map(a =>
          a.id === selectedInsta.id ? { ...a, balance: (Number(a.balance) || 0) + totalSaleAmount } : a
        ));
      } else if (selectedInstant) {
        setInstantBalanceAccounts(prev => prev.map(a =>
          a.id === selectedInstant.id ? { ...a, balance: (Number(a.balance) || 0) + totalSaleAmount } : a
        ));
      }

      const instantLabel = paymentMethod === 'fawry' ? 'فوري' : paymentMethod === 'obay' ? 'أوباي' : paymentMethod === 'masary' ? 'مصاري' : '';
      const channelDesc = selectedInsta
        ? `${channelLabels[paidChannel]} (${selectedInsta.accountName})`
        : selectedWallet
        ? `${channelLabels[paidChannel]} (${selectedWallet.label})`
        : selectedInstant
        ? `${instantLabel} (${selectedInstant.label || selectedInstant.phoneNumber})`
        : (channelLabels[paidChannel] || paidChannel);

      setTreasury(prev => {
        if (paidChannel === 'instantBalance') {
          return {
            ...prev,
            lastUpdated: new Date().toISOString(),
            history: [
              {
                id: `mov-${Date.now()}-sale`,
                date: new Date().toISOString(),
                type: 'product_sale',
                channel: paidChannel,
                amount: totalSaleAmount,
                isIncrease: true,
                notes: `مبيعات: (${totalQtySold}) ${prod.name} [${colorsSummaryLabel}] -> ${channelDesc}`
              },
              ...(prev.history || [])
            ]
          };
        }
        return {
          ...prev,
          [paidChannel]: (Number(prev[paidChannel]) || 0) + totalSaleAmount,
          lastUpdated: new Date().toISOString(),
          history: [
            {
              id: `mov-${Date.now()}-sale`,
              date: new Date().toISOString(),
              type: 'product_sale',
              channel: paidChannel,
              amount: totalSaleAmount,
              isIncrease: true,
              notes: `مبيعات: (${totalQtySold}) ${prod.name} [${colorsSummaryLabel}] -> ${channelDesc}`
            },
            ...(prev.history || [])
          ]
        };
      });
    }

    triggerConfetti();

    // Record one product_sale transaction per color variant so deletion & per-color accounting stay exact
    const dateObj = new Date();
    const dateOnly = getLocalDateString(dateObj);
    const timeStr = dateObj.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    const custName = (notes || '').trim() || 'عميل نقدي (مبيعات أجهزة)';

    const saleTxs = normalizedEntries.map((entry) => {
      const entryAmount = Number((effectivePrice * entry.quantity).toFixed(2));
      const entryProfit = Number((entryAmount - (unitCost * entry.quantity)).toFixed(2));
      return {
        id: createUniqueId('tx-sale'),
        type: 'product_sale',
        productId: prod.id,
        productName: prod.name,
        brand: prod.brand || '',
        category: prod.category || 'هواتف وأجهزة',
        variantColor: entry.color,
        quantity: entry.quantity,
        unitPrice: effectivePrice,
        costPrice: unitCost,
        profit: entryProfit,
        amount: entryAmount,
        paymentMethod,
        paidChannel,
        shopWalletId: selectedWallet?.id || null,
        instapayAccountId: selectedInsta?.id || null,
        instantBalanceAccountId: selectedInstant?.id || null,
        customerName: custName,
        transactionCode: `DEV-${Math.floor(100000 + Math.random() * 900000)}`,
        notes: notes.trim()
          ? `بيع (${entry.quantity}) ${prod.name} [لون: ${entry.color}] - العميل/ملاحظات: ${notes.trim()}`
          : `بيع (${entry.quantity}) ${prod.name} [لون: ${entry.color}]`,
        performedBy: activeActorName,
        date: dateObj.toISOString(),
        dateOnly,
        time: timeStr
      };
    });

    setTransactions(prev => [...saleTxs, ...prev]);
    saleTxs.forEach(tx => realtime.addTransaction(tx));

    showToast(
      normalizedEntries.length === 1
        ? `تم تسجيل بيع (${totalQtySold}) قطعة [لون: ${normalizedEntries[0].color}] بقيمة ${formatCurrency(totalSaleAmount)} وإضافتها لرأس المال`
        : `تم تسجيل بيع (${totalQtySold}) قطعة [${colorsSummaryLabel}] بقيمة ${formatCurrency(totalSaleAmount)} وإضافتها لرأس المال`
    );

    // Check low stock alert (< 5)
    const alertThreshold = prod.minStockAlert !== undefined ? prod.minStockAlert : 5;
    if (newTotal === 0) {
      showAlert({
        title: '⛔ نفد المخزون بالكامل!',
        message: `لقد نفدت جميع قطع المنتج "${prod.name}" من المحل (0 متبقي). يرجى عمل طلبية جديدة للموزع.`,
        type: 'danger'
      });
    } else if (newTotal < alertThreshold) {
      showAlert({
        title: '⚠️ تنبيه نواقص: اقترب من النفاد!',
        message: `تنبيه: متبقي فقط (${newTotal}) قطع من "${prod.name}" بالمحل (أقل من الحد الأدنى ${alertThreshold} قطع). يرجى إعادة الطلب.`,
        type: 'warning'
      });
    }

    return true;
  };

  const sellProductVariant = (productId, colorName, quantitySold = 1, notes = '', customSalePrice = null, paymentOptions = {}) => {
    return executeProductVariantSale(
      productId,
      [{ color: colorName, quantity: quantitySold }],
      notes,
      customSalePrice,
      paymentOptions
    );
  };

  const sellProductVariants = (productId, variantEntries = [], notes = '', customSalePrice = null, paymentOptions = {}) => {
    return executeProductVariantSale(
      productId,
      variantEntries,
      notes,
      customSalePrice,
      paymentOptions
    );
  };

  /**
   * Restock / add quantity to product variant
   */
  const restockProductVariant = (productId, colorName, quantityAdded) => {
    if (!requirePermission('allowPurchasesAndSuppliers', 'تزويد المخزون')) return false;
    const qty = Math.max(1, Number(quantityAdded) || 1);
    if (!claimUniqueOperation('restock', [productId, colorName, qty])) {
      return false;
    }
    
    setInventory(prev => {
      const next = prev.map(p => {
        if (p.id !== productId) return p;

        let found = false;
        const updatedVariants = (p.variants || []).map(v => {
          if (v.color === colorName) {
            found = true;
            return { ...v, quantity: v.quantity + qty };
          }
          return v;
        });

        if (!found) {
          updatedVariants.push({ color: colorName, quantity: qty });
        }

        const newTotal = updatedVariants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);

        return {
          ...p,
          variants: updatedVariants,
          totalQuantity: newTotal
        };
      });
      const updated = next.find(p => p.id === productId);
      if (updated) realtime.saveProduct(updated);
      return next;
    });

    showToast(`تمت إضافة ${qty} قطع إلى مخزون لون (${colorName}) بنجاح`);
  };

  // ==========================================
  // SHOP SALES INVOICES (فواتير البيع للعملاء)
  // ==========================================

  const computeRevertedSalesInvoiceState = (inv, baseState) => {
    const restoreItems = Array.isArray(inv?.items) ? inv.items : [];
    const restoreProductItems = restoreItems.filter((it) => it.itemType !== 'balance');
    const restoredProductIds = new Set(restoreProductItems.map((i) => i.productId));

    const nextInventory = (baseState.inventory || []).map((prod) => {
      const matched = restoreProductItems.filter((it) => it.productId === prod.id);
      if (matched.length === 0) return prod;
      const addByColor = new Map();
      matched.forEach((it) => {
        addByColor.set(it.variantColor, (addByColor.get(it.variantColor) || 0) + (Number(it.quantity) || 0));
      });
      const updatedVariants = (prod.variants || []).map((v) => {
        const inc = addByColor.get(v.color) || 0;
        return inc ? { ...v, quantity: (Number(v.quantity) || 0) + inc } : v;
      });
      const newTotal = updatedVariants.reduce((s, v) => s + (Number(v.quantity) || 0), 0);
      return { ...prod, variants: updatedVariants, totalQuantity: newTotal };
    });

    const restoreBalanceItems = restoreItems.filter((it) => it.itemType === 'balance');
    let nextShopWallets = [...(baseState.shopWallets || [])];
    let nextInstapayAccounts = [...(baseState.instapayAccounts || [])];
    let nextBankAccountsList = [...(baseState.bankAccountsList || [])];
    let nextInstantBalanceAccounts = [...(baseState.instantBalanceAccounts || [])];
    let nextTreasury = {
      ...(baseState.treasury || {}),
      history: [...((baseState.treasury && baseState.treasury.history) || [])]
    };

    if (restoreBalanceItems.length > 0) {
      const vfRest = restoreBalanceItems.filter((it) => it.balanceKind === 'vodafone_cash');
      if (vfRest.length > 0) {
        nextShopWallets = nextShopWallets.map((w) => {
          const matches = vfRest.filter((it) => it.accountId === w.id);
          if (matches.length === 0) return w;
          let updated = w;
          matches.forEach((it) => {
            updated = restoreAccountWithCostBasis(updated, Number(it.amount) || 0, Number(it.lineCost) || 0, Number(it.costRate) || 1);
          });
          return updated;
        });
      }

      const instaRest = restoreBalanceItems.filter((it) => it.balanceKind === 'instapay');
      if (instaRest.length > 0) {
        nextInstapayAccounts = nextInstapayAccounts.map((a) => {
          const matches = instaRest.filter((it) => it.accountId === a.id);
          if (matches.length === 0) return a;
          let updated = a;
          matches.forEach((it) => {
            updated = restoreAccountWithCostBasis(updated, Number(it.amount) || 0, Number(it.lineCost) || 0, Number(it.costRate) || 1);
          });
          return updated;
        });
      }

      const bankRest = restoreBalanceItems.filter((it) => it.balanceKind === 'bank');
      if (bankRest.length > 0) {
        const totalBankRest = bankRest.reduce((s, it) => s + (Number(it.amount) || 0), 0);
        nextBankAccountsList = nextBankAccountsList.map((b) => {
          const matches = bankRest.filter((it) => it.accountId === b.id);
          if (matches.length === 0) return b;
          const sumAmt = matches.reduce((s, it) => s + (Number(it.amount) || 0), 0);
          return { ...b, balance: Number(((Number(b.balance) || 0) + sumAmt).toFixed(2)) };
        });
        nextTreasury = {
          ...nextTreasury,
          bankAccounts: Number(((Number(nextTreasury.bankAccounts) || 0) + totalBankRest).toFixed(2)),
          lastUpdated: new Date().toISOString()
        };
      }

      const instantRest = restoreBalanceItems.filter((it) => it.balanceKind === 'instant');
      if (instantRest.length > 0) {
        nextInstantBalanceAccounts = nextInstantBalanceAccounts.map((a) => {
          const matches = instantRest.filter((it) => it.accountId === a.id);
          if (matches.length === 0) return a;
          let updated = a;
          matches.forEach((it) => {
            if (a.provider === 'fawry' && it.balanceTarget === 'card_air') {
              updated = {
                ...updated,
                cardAirBalance: Number(((Number(updated.cardAirBalance) || 0) + (Number(it.amount) || 0)).toFixed(2))
              };
            } else {
              updated = restoreAccountWithCostBasis(updated, Number(it.amount) || 0, Number(it.lineCost) || 0, Number(it.costRate) || 1);
            }
          });
          return updated;
        });
      }
    }

    const revPaidFallback = Number(inv.walletCollectedAmount ?? inv.paidAmount) || 0;
    const revChannelFallback = inv.paidChannel;
    const revSplits = Array.isArray(inv.paymentSplits) && inv.paymentSplits.length > 0
      ? inv.paymentSplits.filter((sp) => (Number(sp?.walletDepositAmount ?? sp?.collectedAmount ?? sp?.amount) || 0) > 0 && sp?.channel)
      : (revPaidFallback > 0 && revChannelFallback
          ? [{
              channel: revChannelFallback,
              collectedAmount: revPaidFallback,
              shopWalletId: inv.shopWalletId || null,
              instapayAccountId: inv.instapayAccountId || null,
              instantBalanceAccountId: inv.instantBalanceAccountId || null
            }]
          : []);

    revSplits.forEach((sp, idx) => {
      const spAmt = Number(sp.walletDepositAmount ?? sp.collectedAmount ?? sp.amount) || 0;
      if (spAmt <= 0 || !sp.channel) return;
      if (sp.channel === 'vodafoneCash' && sp.shopWalletId) {
        nextShopWallets = nextShopWallets.map((w) =>
          w.id === sp.shopWalletId ? { ...w, balance: Math.max(0, Number(((Number(w.balance) || 0) - spAmt).toFixed(2))) } : w
        );
      } else if (sp.channel === 'instapay' && sp.instapayAccountId) {
        nextInstapayAccounts = nextInstapayAccounts.map((a) =>
          a.id === sp.instapayAccountId ? { ...a, balance: Math.max(0, Number(((Number(a.balance) || 0) - spAmt).toFixed(2))) } : a
        );
      } else if (sp.channel === 'instantBalance' && sp.instantBalanceAccountId) {
        nextInstantBalanceAccounts = nextInstantBalanceAccounts.map((a) =>
          a.id === sp.instantBalanceAccountId ? { ...a, balance: Math.max(0, Number(((Number(a.balance) || 0) - spAmt).toFixed(2))) } : a
        );
      }
      nextTreasury = {
        ...nextTreasury,
        ...(sp.channel !== 'instantBalance'
          ? { [sp.channel]: Math.max(0, Number(((Number(nextTreasury[sp.channel]) || 0) - spAmt).toFixed(2))) }
          : {}),
        lastUpdated: new Date().toISOString(),
        history: [
          {
            id: `mov-${Date.now()}-rev-sinv-${idx}`,
            date: new Date().toISOString(),
            type: 'product_sale_reversal',
            channel: sp.channel,
            amount: spAmt,
            isIncrease: false,
            notes: `عكس فاتورة مبيعات (${inv.invoiceNumber}) — استرداد ${formatCurrency(spAmt)}`
          },
          ...(nextTreasury.history || [])
        ]
      };
    });

    const explicitTxIdSet = new Set([...(inv.saleTxIds || []), ...(inv.assignedTxId ? [inv.assignedTxId] : [])]);
    const removedTxIdSet = new Set(explicitTxIdSet);
    const remainingTxs = (baseState.transactions || []).filter((t) => {
      const match = t.salesInvoiceId === inv.id || explicitTxIdSet.has(t.id);
      if (match) removedTxIdSet.add(t.id);
      return !match;
    });

    const remainingArchives = (baseState.clientArchives || []).filter(
      (a) => a.salesInvoiceId !== inv.id && (!inv.assignedTxId || a.transactionId !== inv.assignedTxId)
    );

    let nextClients = [...(baseState.clients || [])];
    let revertedClientUpdate = null;
    if (inv.clientId && (Number(inv.clientDebtAdded) > 0 || Number(inv.clientCreditConsumed) > 0 || inv.assignedTxId)) {
      const targetClient = nextClients.find((c) => c.id === inv.clientId);
      if (targetClient) {
        const nextDebt = Math.max(0, Number(((Number(targetClient.excessDebt) || 0) - (Number(inv.clientDebtAdded) || 0)).toFixed(2)));
        const nextCredit = Number(((Number(targetClient.excessCredit) || 0) + (Number(inv.clientCreditConsumed) || 0)).toFixed(2));
        const provisionalClient = {
          ...targetClient,
          excessDebt: nextDebt,
          excessCredit: nextCredit
        };
        const snap = resolveClientLedgerSnapshot(provisionalClient, remainingTxs, {
          defaultClientType: 'عادي',
          useLocalFallback: true
        });
        const nextType = snap.effectiveClientType;
        const patch = {
          clientType: nextType,
          excessDebt: nextDebt > 0 ? nextDebt : 0,
          ...(nextDebt <= 0 ? { excessDebtDate: null } : {}),
          excessCredit: nextCredit > 0 ? nextCredit : 0,
          ...(nextCredit <= 0 ? { excessCreditDate: null } : {})
        };
        revertedClientUpdate = { clientId: targetClient.id, patch };
        nextClients = nextClients.map((c) => (c.id === targetClient.id ? { ...c, ...patch } : c));
      }
    }

    return {
      inventory: nextInventory,
      shopWallets: nextShopWallets,
      instapayAccounts: nextInstapayAccounts,
      bankAccountsList: nextBankAccountsList,
      instantBalanceAccounts: nextInstantBalanceAccounts,
      treasury: nextTreasury,
      transactions: remainingTxs,
      clientArchives: remainingArchives,
      clients: nextClients,
      restoredProductIds,
      removedTxIdSet,
      revertedClientUpdate
    };
  };

  const commitSalesInvoiceFromSnapshot = ({
    payload,
    snapshot,
    existingInvoice = null
  }) => {
    const {
      customerMode = 'walkin', // 'walkin' | 'client'
      clientId = null,
      customerName = '',
      customerPhone = '',
      items = [],
      discount = 0,
      paymentStatus = 'paid', // 'paid' | 'partial' | 'unpaid'
      paidAmount = 0,
      paymentMethod = 'cash',
      paymentSplits = null,
      vodafoneCommission = 0,
      shopWalletId = null,
      instapayAccountId = null,
      instantBalanceAccountId = null,
      invoiceName = '',
      notes = '',
      date = null
    } = payload || {};

    const cleanItems = (Array.isArray(items) ? items : [])
      .map((item) => {
        if (item?.itemType === 'balance') {
          return {
            itemType: 'balance',
            balanceKind: String(item?.balanceKind || '').trim(),
            accountId: item?.accountId,
            balanceTarget: item?.balanceTarget === 'card_air' ? 'card_air' : 'main',
            amount: Math.max(0, Number(item?.amount) || 0),
            unitPrice: Math.max(0, Number(item?.unitPrice ?? item?.salePrice) || 0)
          };
        }
        return {
          itemType: 'product',
          productId: item?.productId,
          variantColor: String(item?.variantColor || '').trim(),
          quantity: Math.max(1, Math.floor(Number(item?.quantity) || 0)),
          unitPrice: Math.max(0, Number(item?.unitPrice) || 0)
        };
      })
      .filter((item) =>
        item.itemType === 'balance'
          ? Boolean(item.accountId && item.balanceKind && item.amount > 0)
          : Boolean(item.productId && item.variantColor && item.quantity > 0)
      );

    if (cleanItems.length === 0) {
      showToast('يرجى إضافة صنف أو رصيد واحد على الأقل للفاتورة', 'error');
      return null;
    }

    const isClientMode = customerMode === 'client';
    const targetClient = isClientMode ? snapshot.clients.find((c) => c.id === clientId) : null;
    if (isClientMode && !targetClient) {
      showToast('يرجى اختيار العميل المسجل من القائمة', 'error');
      return null;
    }

    const effectivePaymentStatus = isClientMode
      ? (['paid', 'partial', 'unpaid'].includes(paymentStatus) ? paymentStatus : 'paid')
      : 'paid';

    // Aggregate quantities per (productId, variantColor) and balance amounts per (balanceKind, accountId, balanceTarget)
    const requestedByKey = new Map();
    const requestedBalanceByKey = new Map();
    const resolvedItems = [];
    for (const rawItem of cleanItems) {
      if (rawItem.itemType === 'balance') {
        let acc = null;
        let displayName = '';
        let brandLabel = '';
        let availableBalance = 0;
        let costRate = 1;

        if (rawItem.balanceKind === 'vodafone_cash') {
          acc = snapshot.shopWallets.find((w) => w.id === rawItem.accountId);
          if (!acc) {
            showToast('خط فودافون كاش المختار غير موجود', 'error');
            return null;
          }
          availableBalance = Number(acc.balance) || 0;
          costRate = getShopWalletCostRate(acc).costRate;
          brandLabel = 'فودافون كاش';
          displayName = `رصيد فودافون كاش (${acc.label || acc.phoneNumber})`;
        } else if (rawItem.balanceKind === 'instapay') {
          acc = snapshot.instapayAccounts.find((a) => a.id === rawItem.accountId);
          if (!acc) {
            showToast('حساب إنستاباي المختار غير موجود', 'error');
            return null;
          }
          availableBalance = Number(acc.balance) || 0;
          costRate = getShopWalletCostRate(acc).costRate;
          brandLabel = 'إنستاباي';
          displayName = `رصيد إنستاباي (${acc.accountName})`;
        } else if (rawItem.balanceKind === 'bank') {
          acc = snapshot.bankAccountsList.find((b) => b.id === rawItem.accountId);
          if (!acc) {
            showToast('الحساب البنكي المختار غير موجود', 'error');
            return null;
          }
          availableBalance = Number(acc.balance) || 0;
          costRate = 1;
          brandLabel = 'حساب بنكي';
          displayName = `رصيد بنكي (${acc.accountName})`;
        } else if (rawItem.balanceKind === 'instant') {
          acc = snapshot.instantBalanceAccounts.find((a) => a.id === rawItem.accountId);
          if (!acc) {
            showToast('حساب الرصيد الفوري المختار غير موجود', 'error');
            return null;
          }
          const isCardAir = acc.provider === 'fawry' && rawItem.balanceTarget === 'card_air';
          availableBalance = isCardAir ? (Number(acc.cardAirBalance) || 0) : (Number(acc.balance) || 0);
          costRate = isCardAir ? 1 : getShopWalletCostRate(acc).costRate;
          const provLabel = getInstantProvider(acc.provider)?.label || acc.provider;
          const targetSuffix = acc.provider === 'fawry' ? (isCardAir ? ' [كارت وهوا]' : ' [الأساسي]') : '';
          brandLabel = provLabel;
          displayName = `رصيد ${provLabel}${targetSuffix} (${acc.label?.trim() || acc.phoneNumber})`;
        } else {
          showToast('نوع الرصيد غير معروف', 'error');
          return null;
        }

        const balKey = `${rawItem.balanceKind}:::${acc.id}:::${rawItem.balanceTarget}`;
        const nextBalReq = (requestedBalanceByKey.get(balKey) || 0) + rawItem.amount;
        if (nextBalReq > availableBalance + 0.009) {
          showToast(
            `الرصيد المطلوب من "${displayName}" (${formatCurrency(nextBalReq)}) يتجاوز المتاح (${formatCurrency(availableBalance)})!`,
            'error'
          );
          return null;
        }
        requestedBalanceByKey.set(balKey, nextBalReq);

        const lineCost = Number((rawItem.amount * costRate).toFixed(2));
        const lineTotal = Number(rawItem.unitPrice.toFixed(2));
        resolvedItems.push({
          itemType: 'balance',
          balanceKind: rawItem.balanceKind,
          accountId: acc.id,
          balanceTarget: rawItem.balanceTarget,
          amount: rawItem.amount,
          productId: `bal:${rawItem.balanceKind}:${acc.id}:${rawItem.balanceTarget}`,
          productName: displayName,
          brand: brandLabel,
          category: 'أرصدة',
          variantColor: `${formatCurrency(rawItem.amount)}`,
          quantity: 1,
          unitPrice: lineTotal,
          costPrice: lineCost,
          costRate,
          lineTotal,
          lineCost
        });
        continue;
      }

      const prod = snapshot.inventory.find((p) => p.id === rawItem.productId);
      if (!prod) {
        showToast('أحد المنتجات المختارة غير موجود في المخزون', 'error');
        return null;
      }
      const variantObj = (prod.variants || []).find((v) => v.color === rawItem.variantColor);
      if (!variantObj) {
        showToast(`اللون/النسخة "${rawItem.variantColor}" غير متوفر للمنتج "${prod.name}"`, 'error');
        return null;
      }
      const key = `${prod.id}:::${rawItem.variantColor}`;
      const nextRequested = (requestedByKey.get(key) || 0) + rawItem.quantity;
      if (nextRequested > (Number(variantObj.quantity) || 0)) {
        showToast(
          `الكمية المطلوبة من "${prod.name} - ${rawItem.variantColor}" (${nextRequested}) تتجاوز المتاح في المخزون (${variantObj.quantity})!`,
          'error'
        );
        return null;
      }
      requestedByKey.set(key, nextRequested);
      const unitCost = Number(prod.costPrice) || 0;
      const lineTotal = Number((rawItem.unitPrice * rawItem.quantity).toFixed(2));
      const lineCost = Number((unitCost * rawItem.quantity).toFixed(2));
      resolvedItems.push({
        itemType: 'product',
        productId: prod.id,
        productName: prod.name,
        brand: prod.brand || '',
        category: prod.category || 'هواتف وأجهزة',
        variantColor: rawItem.variantColor,
        quantity: rawItem.quantity,
        unitPrice: rawItem.unitPrice,
        costPrice: unitCost,
        lineTotal,
        lineCost
      });
    }

    const subtotal = Number(resolvedItems.reduce((s, it) => s + it.lineTotal, 0).toFixed(2));
    const totalCost = Number(resolvedItems.reduce((s, it) => s + it.lineCost, 0).toFixed(2));
    const discountAmt = Math.min(subtotal, Math.max(0, Number(discount) || 0));
    const netTotal = Math.max(0, Number((subtotal - discountAmt).toFixed(2)));
    const totalProfit = Number((netTotal - totalCost).toFixed(2));

    const channelMap = {
      cash: 'drawerCash',
      vodafone_cash: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance'
    };

    const hasExplicitSplits = Array.isArray(paymentSplits) && paymentSplits.length > 0;
    let resolvedSplits = [];
    if (hasExplicitSplits) {
      resolvedSplits = paymentSplits
        .map((sp) => {
          const method = String(sp?.method || 'cash').trim();
          const channel = channelMap[method] || 'drawerCash';
          const amt = Math.max(0, Number(sp?.amount) || 0);
          const rawComm = method === 'vodafone_cash' ? (Number(sp?.commission) || 0) : 0;
          const collected = sp?.collectedAmount !== undefined
            ? Math.max(0, Number(sp.collectedAmount) || 0)
            : Math.max(0, Number((amt + rawComm).toFixed(2)));
          const effComm = method === 'vodafone_cash' ? Number((collected - amt).toFixed(2)) : 0;
          return {
            method,
            channel,
            amount: Number(amt.toFixed(2)),
            walletDepositAmount: Number((channel === 'vodafoneCash' ? (sp?.walletDepositAmount ?? amt) : collected).toFixed(2)),
            collectedAmount: Number(collected.toFixed(2)),
            commission: effComm,
            shopWalletId: channel === 'vodafoneCash' ? (sp?.shopWalletId ?? shopWalletId ?? null) : null,
            instapayAccountId: channel === 'instapay' ? (sp?.instapayAccountId ?? instapayAccountId ?? null) : null,
            instantBalanceAccountId: channel === 'instantBalance' ? (sp?.instantBalanceAccountId ?? instantBalanceAccountId ?? null) : null
          };
        })
        .filter((sp) => sp.amount > 0);
    }

    let effectivePaid = netTotal;
    if (hasExplicitSplits) {
      const splitsSum = Number(resolvedSplits.reduce((s, sp) => s + sp.amount, 0).toFixed(2));
      const preSplitsCollectedSum = Number(
        resolvedSplits.reduce((s, sp) => s + (Number(sp.collectedAmount) || 0), 0).toFixed(2)
      );
      const preSplitsVfCommission = Number(
        resolvedSplits
          .filter((sp) => sp.method === 'vodafone_cash')
          .reduce((s, sp) => s + (Number(sp.commission) || 0), 0)
          .toFixed(2)
      );
      if (!isClientMode) {
        const matchesNominal = Math.abs(splitsSum - netTotal) <= 0.05;
        const matchesNetWithVfFee =
          preSplitsVfCommission < 0 &&
          preSplitsCollectedSum <= netTotal + 0.05 &&
          Math.abs(preSplitsCollectedSum - netTotal) <= 0.05;
        if (!matchesNominal && !matchesNetWithVfFee) {
          showToast(`يجب أن يساوي مجموع وسائل الدفع صافي الفاتورة (${formatCurrency(netTotal)})`, 'error');
          return null;
        }
        effectivePaid = splitsSum;
      } else if (effectivePaymentStatus === 'unpaid') {
        effectivePaid = 0;
        resolvedSplits = [];
      } else {
        effectivePaid = splitsSum;
      }
    } else {
      if (effectivePaymentStatus === 'unpaid') {
        effectivePaid = 0;
      } else if (effectivePaymentStatus === 'partial') {
        effectivePaid = Math.min(netTotal, Math.max(0, Number(paidAmount) || 0));
      }
      if (effectivePaid > 0) {
        const ch = channelMap[paymentMethod] || 'drawerCash';
        const rawComm = paymentMethod === 'vodafone_cash' ? (Number(vodafoneCommission) || 0) : 0;
        const collected = Math.max(0, Number((effectivePaid + rawComm).toFixed(2)));
        resolvedSplits = [
          {
            method: paymentMethod,
            channel: ch,
            amount: Number(effectivePaid.toFixed(2)),
            walletDepositAmount: Number((ch === 'vodafoneCash' ? effectivePaid : collected).toFixed(2)),
            collectedAmount: collected,
            commission: Number((collected - effectivePaid).toFixed(2)),
            shopWalletId: ch === 'vodafoneCash' ? (shopWalletId || null) : null,
            instapayAccountId: ch === 'instapay' ? (instapayAccountId || null) : null,
            instantBalanceAccountId: ch === 'instantBalance' ? (instantBalanceAccountId || null) : null
          }
        ];
      }
    }

    const effectiveVodafoneCommission = Number(
      resolvedSplits.filter((sp) => sp.method === 'vodafone_cash').reduce((s, sp) => s + (Number(sp.commission) || 0), 0).toFixed(2)
    );
    const totalWalletCollected = Number(
      resolvedSplits.reduce((s, sp) => s + (Number(sp.collectedAmount) || 0), 0).toFixed(2)
    );
    const {
      settledPaidAmount,
      remainingAmount,
      paymentStatus: computedInvoicePaymentStatus
    } = computeSalesInvoiceSettlement({
      netTotal,
      nominalPaid: effectivePaid,
      walletCollectedAmount: effectivePaid > 0 ? totalWalletCollected : 0,
      isClientMode
    });

    const isSplitPayment = resolvedSplits.length > 1;
    const primarySplit = resolvedSplits[0] || null;
    const resolvedPaymentMethod = effectivePaid > 0 ? (isSplitPayment ? 'split' : (primarySplit?.method || paymentMethod)) : 'deferred';
    const paidChannel = effectivePaid > 0 ? (isSplitPayment ? 'split' : (primarySplit?.channel || 'drawerCash')) : null;
    const vfSplit = resolvedSplits.find((sp) => sp.channel === 'vodafoneCash') || null;
    const instaSplit = resolvedSplits.find((sp) => sp.channel === 'instapay') || null;
    const instantSplit = resolvedSplits.find((sp) => sp.channel === 'instantBalance') || null;

    const selectedWallet = vfSplit?.shopWalletId
      ? snapshot.shopWallets.find((w) => w.id === vfSplit.shopWalletId) || null
      : null;
    const selectedInsta = instaSplit?.instapayAccountId
      ? snapshot.instapayAccounts.find((a) => a.id === instaSplit.instapayAccountId) || null
      : null;
    const selectedInstant = instantSplit?.instantBalanceAccountId
      ? snapshot.instantBalanceAccounts.find((a) => a.id === instantSplit.instantBalanceAccountId) || null
      : null;

    if (instantSplit && !selectedInstant) {
      showToast('يرجى اختيار حساب الماستر المستلم للدفع الفوري', 'error');
      return null;
    }

    const resolvedCustomerName = isClientMode
      ? targetClient.name
      : ((customerName || '').trim() || 'عميل نقدي');
    const resolvedCustomerPhone = isClientMode
      ? (targetClient.whatsappPhone || targetClient.wallets?.[0]?.phoneNumber || '')
      : (customerPhone || '').trim();

    if (!claimUniqueOperation('sales_invoice', [
      existingInvoice ? `edit:${existingInvoice.id}` : 'new',
      customerMode,
      clientId || resolvedCustomerName,
      netTotal,
      effectivePaid,
      resolvedPaymentMethod,
      resolvedSplits.map((sp) => `${sp.method}:${sp.amount}:${sp.collectedAmount}`).join('+'),
      resolvedItems.map((i) => i.itemType === 'balance' ? `${i.productId}:${i.amount}:${i.unitPrice}` : `${i.productId}:${i.variantColor}:${i.quantity}`).join(',')
    ])) {
      return null;
    }

    const dateObj = date ? new Date(date) : new Date();
    const dateOnly = getLocalDateString(dateObj);
    const timeStr = dateObj.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    const invoiceId = existingInvoice ? existingInvoice.id : createUniqueId('sinv');
    const invoiceNumber = existingInvoice ? existingInvoice.invoiceNumber : `INV-${String(Date.now()).slice(-6)}`;

    // 1. Deduct inventory quantities and collect low-stock alerts
    const productItems = resolvedItems.filter((it) => it.itemType !== 'balance');
    const lowStockAlerts = [];
    const touchedInventoryIds = new Set([
      ...(snapshot.restoredProductIds || []),
      ...productItems.map((i) => i.productId)
    ]);
    let nextInventory = snapshot.inventory;
    if (productItems.length > 0 || (snapshot.restoredProductIds && snapshot.restoredProductIds.size > 0)) {
      nextInventory = snapshot.inventory.map((prod) => {
        const matchItems = productItems.filter((it) => it.productId === prod.id);
        if (matchItems.length === 0) return prod;
        const deductByColor = new Map();
        matchItems.forEach((it) => {
          deductByColor.set(it.variantColor, (deductByColor.get(it.variantColor) || 0) + it.quantity);
        });
        const updatedVariants = (prod.variants || []).map((v) => {
          const dec = deductByColor.get(v.color) || 0;
          if (!dec) return v;
          return { ...v, quantity: Math.max(0, (Number(v.quantity) || 0) - dec) };
        });
        const newTotal = updatedVariants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);
        const alertThreshold = prod.minStockAlert !== undefined ? prod.minStockAlert : 5;
        if (newTotal === 0 || newTotal < alertThreshold) {
          lowStockAlerts.push({ name: prod.name, newTotal, alertThreshold });
        }
        return {
          ...prod,
          variants: updatedVariants,
          totalQuantity: newTotal
        };
      });
      setInventory(nextInventory);
      nextInventory.filter((p) => touchedInventoryIds.has(p.id)).forEach((p) => realtime.saveProduct(p));
    }

    // 1B. Deduct sold shop balance items & 2. Credit treasury/sub-accounts for collected portion
    let nextShopWallets = snapshot.shopWallets;
    let nextInstapayAccounts = snapshot.instapayAccounts;
    let nextBankAccountsList = snapshot.bankAccountsList;
    let nextInstantBalanceAccounts = snapshot.instantBalanceAccounts;
    let nextTreasury = snapshot.treasury;

    const balanceItems = resolvedItems.filter((it) => it.itemType === 'balance');
    if (balanceItems.length > 0) {
      const vfSold = balanceItems.filter((it) => it.balanceKind === 'vodafone_cash');
      if (vfSold.length > 0) {
        nextShopWallets = nextShopWallets.map((w) => {
          const matches = vfSold.filter((it) => it.accountId === w.id);
          if (matches.length === 0) return w;
          const sumAmt = matches.reduce((s, it) => s + (Number(it.amount) || 0), 0);
          const sumCost = matches.reduce((s, it) => s + (Number(it.lineCost) || 0), 0);
          return debitAccountWithCostBasis(w, sumAmt, sumCost);
        });
      }

      const instaSold = balanceItems.filter((it) => it.balanceKind === 'instapay');
      if (instaSold.length > 0) {
        nextInstapayAccounts = nextInstapayAccounts.map((a) => {
          const matches = instaSold.filter((it) => it.accountId === a.id);
          if (matches.length === 0) return a;
          const sumAmt = matches.reduce((s, it) => s + (Number(it.amount) || 0), 0);
          const sumCost = matches.reduce((s, it) => s + (Number(it.lineCost) || 0), 0);
          return debitAccountWithCostBasis(a, sumAmt, sumCost);
        });
      }

      const bankSold = balanceItems.filter((it) => it.balanceKind === 'bank');
      if (bankSold.length > 0) {
        const totalBankSold = bankSold.reduce((s, it) => s + (Number(it.amount) || 0), 0);
        nextBankAccountsList = nextBankAccountsList.map((b) => {
          const matches = bankSold.filter((it) => it.accountId === b.id);
          if (matches.length === 0) return b;
          const sumAmt = matches.reduce((s, it) => s + (Number(it.amount) || 0), 0);
          return { ...b, balance: Math.max(0, Number(((Number(b.balance) || 0) - sumAmt).toFixed(2))) };
        });
        nextTreasury = {
          ...nextTreasury,
          bankAccounts: Math.max(0, Number(((Number(nextTreasury.bankAccounts) || 0) - totalBankSold).toFixed(2))),
          lastUpdated: new Date().toISOString()
        };
      }

      const instantSold = balanceItems.filter((it) => it.balanceKind === 'instant');
      if (instantSold.length > 0) {
        nextInstantBalanceAccounts = nextInstantBalanceAccounts.map((a) => {
          const matches = instantSold.filter((it) => it.accountId === a.id);
          if (matches.length === 0) return a;
          let updated = a;
          matches.forEach((it) => {
            if (a.provider === 'fawry' && it.balanceTarget === 'card_air') {
              updated = {
                ...updated,
                cardAirBalance: Math.max(0, Number(((Number(updated.cardAirBalance) || 0) - (Number(it.amount) || 0)).toFixed(2)))
              };
            } else {
              updated = debitAccountWithCostBasis(updated, Number(it.amount) || 0, Number(it.lineCost) || 0);
            }
          });
          return updated;
        });
      }
    }

    if (effectivePaid > 0 && resolvedSplits.length > 0) {
      const channelLabels = {
        drawerCash: 'الدرج النقدي',
        vodafoneCash: 'فودافون كاش',
        instapay: 'إنستاباي',
        bankAccounts: 'الحساب البنكي',
        instantBalance: 'أوباي / مصاري / فوري'
      };
      const txPrefix = existingInvoice ? 'تعديل فاتورة بيع' : 'فاتورة بيع';
      const newHistEntries = [];

      resolvedSplits.forEach((sp, spIdx) => {
        const spInvoiceAmt = Number(sp.collectedAmount) || 0;
        const spDepositAmt = Number(sp.walletDepositAmount ?? spInvoiceAmt) || 0;
        if (spDepositAmt <= 0 || !sp.channel) return;
        const instantLabel = sp.method === 'fawry' ? 'فوري' : sp.method === 'obay' ? 'أوباي' : sp.method === 'masary' ? 'مصاري' : '';
        const spWallet = sp.channel === 'vodafoneCash' && sp.shopWalletId
          ? nextShopWallets.find((w) => w.id === sp.shopWalletId) || null
          : null;
        const spInsta = sp.channel === 'instapay' && sp.instapayAccountId
          ? nextInstapayAccounts.find((a) => a.id === sp.instapayAccountId) || null
          : null;
        const spInstant = sp.channel === 'instantBalance' && sp.instantBalanceAccountId
          ? nextInstantBalanceAccounts.find((a) => a.id === sp.instantBalanceAccountId) || null
          : null;
        const channelDesc = spInsta
          ? `${channelLabels[sp.channel]} (${spInsta.accountName})`
          : spWallet
          ? `${channelLabels[sp.channel]} (${spWallet.label})`
          : spInstant
          ? `${instantLabel} (${spInstant.label || spInstant.phoneNumber})`
          : (channelLabels[sp.channel] || sp.channel);

        if (sp.channel === 'vodafoneCash' && spWallet) {
          nextShopWallets = nextShopWallets.map((w) =>
            w.id === spWallet.id ? { ...w, balance: Number(((Number(w.balance) || 0) + spDepositAmt).toFixed(2)) } : w
          );
        } else if (sp.channel === 'instapay' && spInsta) {
          nextInstapayAccounts = nextInstapayAccounts.map((a) =>
            a.id === spInsta.id ? { ...a, balance: Number(((Number(a.balance) || 0) + spDepositAmt).toFixed(2)) } : a
          );
        } else if (sp.channel === 'instantBalance' && spInstant) {
          nextInstantBalanceAccounts = nextInstantBalanceAccounts.map((a) =>
            a.id === spInstant.id ? { ...a, balance: Number(((Number(a.balance) || 0) + spDepositAmt).toFixed(2)) } : a
          );
        }

        if (sp.channel !== 'instantBalance') {
          nextTreasury = {
            ...nextTreasury,
            [sp.channel]: Number(((Number(nextTreasury[sp.channel]) || 0) + spDepositAmt).toFixed(2))
          };
        }

        newHistEntries.push({
          id: `mov-${Date.now()}-sinv-${spIdx}`,
          date: dateObj.toISOString(),
          type: 'product_sale',
          channel: sp.channel,
          amount: spDepositAmt,
          isIncrease: true,
          notes: sp.method === 'vodafone_cash' && spDepositAmt !== spInvoiceAmt
            ? `${txPrefix} (${invoiceNumber}) للعميل ${resolvedCustomerName} -> ${channelDesc} (أضيف للخط ${formatCurrency(spDepositAmt)} • حُسب للفاتورة ${formatCurrency(spInvoiceAmt)})`
            : `${txPrefix} (${invoiceNumber}) للعميل ${resolvedCustomerName} -> ${channelDesc}`
        });
      });

      nextTreasury = {
        ...nextTreasury,
        lastUpdated: new Date().toISOString(),
        history: [...newHistEntries, ...(nextTreasury.history || [])]
      };
    }

    setShopWallets(nextShopWallets);
    setInstapayAccounts(nextInstapayAccounts);
    setBankAccountsList(nextBankAccountsList);
    setInstantBalanceAccounts(nextInstantBalanceAccounts);
    setTreasury(nextTreasury);

    // 3. Remove old invoice txs & archives if editing, apply prior client revert if needed, then create new txs
    if (existingInvoice) {
      setTransactions(snapshot.transactions);
      (snapshot.removedTxIdSet || []).forEach((id) => realtime.deleteTransaction(id));
      setClientArchives(snapshot.clientArchives);
      if (
        snapshot.revertedClientUpdate &&
        (!isClientMode || remainingAmount <= 0 || snapshot.revertedClientUpdate.clientId !== targetClient?.id)
      ) {
        updateClient(
          snapshot.revertedClientUpdate.clientId,
          snapshot.revertedClientUpdate.patch,
          { internal: true, silentToast: true }
        );
      }
    }

    let runningNetAllocated = 0;
    let runningPaidAllocated = 0;
    const saleTxs = resolvedItems.map((it, idx) => {
      const isLast = idx === resolvedItems.length - 1;
      const ratio = subtotal > 0 ? (it.lineTotal / subtotal) : (1 / resolvedItems.length);
      const itemNetAmount = isLast
        ? Number((netTotal - runningNetAllocated).toFixed(2))
        : Number((netTotal * ratio).toFixed(2));
      runningNetAllocated += itemNetAmount;

      const itemCollectedAmount = effectivePaid <= 0
        ? 0
        : isLast
        ? Number((effectivePaid - runningPaidAllocated).toFixed(2))
        : Number((effectivePaid * ratio).toFixed(2));
      runningPaidAllocated += itemCollectedAmount;

      const itemEffectiveUnitPrice = it.quantity > 0 ? Number((itemNetAmount / it.quantity).toFixed(2)) : it.unitPrice;
      const itemProfit = Number((itemNetAmount - it.lineCost).toFixed(2));
      const txPaidRatio = effectivePaid > 0 ? (itemCollectedAmount / effectivePaid) : 0;
      const itemSplits = resolvedSplits.map((sp) => ({
        ...sp,
        amount: Number((sp.amount * txPaidRatio).toFixed(2)),
        walletDepositAmount: Number(((Number(sp.walletDepositAmount ?? sp.collectedAmount) || 0) * txPaidRatio).toFixed(2)),
        collectedAmount: Number((sp.collectedAmount * txPaidRatio).toFixed(2)),
        commission: Number(((sp.commission || 0) * txPaidRatio).toFixed(2))
      }));

      return {
        id: createUniqueId(`tx-sale-${idx}`),
        type: 'product_sale',
        itemType: it.itemType || 'product',
        salesInvoiceId: invoiceId,
        salesInvoiceNumber: invoiceNumber,
        productId: it.productId,
        productName: it.productName,
        brand: it.brand,
        category: it.category,
        variantColor: it.variantColor,
        quantity: it.quantity,
        unitPrice: itemEffectiveUnitPrice,
        costPrice: it.costPrice,
        profit: itemProfit,
        amount: itemNetAmount,
        paidCollectedAmount: itemCollectedAmount,
        paymentMethod: resolvedPaymentMethod,
        paidChannel,
        paymentSplits: itemSplits,
        shopWalletId: selectedWallet?.id || null,
        instapayAccountId: selectedInsta?.id || null,
        instantBalanceAccountId: selectedInstant?.id || null,
        clientId: isClientMode ? targetClient.id : null,
        customerName: resolvedCustomerName,
        transactionCode: invoiceNumber,
        notes: notes.trim()
          ? `فاتورة ${invoiceNumber}: (${it.quantity}) ${it.productName} [${it.variantColor}] — ${resolvedCustomerName} (${notes.trim()})`
          : `فاتورة ${invoiceNumber}: (${it.quantity}) ${it.productName} [${it.variantColor}] — ${resolvedCustomerName}`,
        performedBy: activeActorName,
        date: dateObj.toISOString(),
        dateOnly,
        time: timeStr
      };
    });

    let assignedTxId = null;
    let clientDebtAdded = 0;
    let clientCreditConsumed = 0;
    const extraTxsToPrepend = [];

    if (isClientMode && remainingAmount > 0 && targetClient) {
      const prevExcessDebt = Math.max(0, Number(targetClient.excessDebt) || 0);
      const prevExcessCredit = Math.max(0, Number(targetClient.excessCredit) || 0);
      const wasCreditor = targetClient.clientType === 'دائن' && prevExcessCredit > 0;
      if (wasCreditor) {
        if (prevExcessCredit >= remainingAmount) {
          clientCreditConsumed = remainingAmount;
        } else {
          clientCreditConsumed = prevExcessCredit;
          clientDebtAdded = Number((remainingAmount - prevExcessCredit).toFixed(2));
        }
      } else {
        clientDebtAdded = remainingAmount;
      }

      assignedTxId = createUniqueId('tx-inv-debt');
      const assignedDebtTx = applyAssignedDebtToClient({
        recipient: targetClient,
        amount: remainingAmount,
        rawAmount: netTotal,
        paymentMethod: effectivePaid > 0 ? paymentMethod : 'deferred',
        dateObj,
        dateOnly,
        timeStr,
        assignedTxId,
        fromClientId: targetClient.id,
        fromClientName: 'المحل (فاتورة مبيعات)',
        notes: `فاتورة مبيعات رقم ${invoiceNumber} (${resolvedItems.map((i) => `${i.quantity}× ${i.productName}`).join('، ')}) — المتبقي آجل على العميل`
      });
      assignedDebtTx.salesInvoiceId = invoiceId;
      assignedDebtTx.salesInvoiceNumber = invoiceNumber;
      extraTxsToPrepend.push(assignedDebtTx);

      const finalClientNet = wasCreditor
        ? Math.max(0, Number((prevExcessCredit - remainingAmount).toFixed(2))) || Math.max(0, Number((remainingAmount - prevExcessCredit).toFixed(2)))
        : Number((prevExcessDebt + remainingAmount).toFixed(2));
      const resultingType = wasCreditor
        ? (prevExcessCredit - remainingAmount > 0.009 ? 'دائن' : Math.abs(prevExcessCredit - remainingAmount) <= 0.009 ? 'عادي' : 'مدين')
        : 'مدين';

      archiveClientCycle({
        clientId: targetClient.id,
        clientName: targetClient.name,
        cycleType: settledPaidAmount > 0 ? `فاتورة مبيعات (${invoiceNumber}) - دفع جزئي` : `فاتورة مبيعات آجلة (${invoiceNumber})`,
        operationCategory: 'product_sale',
        rechargeAmount: netTotal,
        rawRechargeAmount: netTotal,
        amountPaid: settledPaidAmount,
        rawAmount: settledPaidAmount,
        paymentMethod: resolvedPaymentMethod,
        finalBalance: finalClientNet,
        resultingType,
        notes: `فاتورة رقم ${invoiceNumber}: الإجمالي ${formatCurrency(netTotal)}، المدفوع ${formatCurrency(settledPaidAmount)}، المتبقي ${formatCurrency(remainingAmount)}`,
        date: dateObj.toISOString(),
        dateOnly,
        time: timeStr,
        transactionId: assignedTxId,
        salesInvoiceId: invoiceId
      });
    } else if (isClientMode && targetClient && settledPaidAmount > 0) {
      archiveClientCycle({
        clientId: targetClient.id,
        clientName: targetClient.name,
        cycleType: `فاتورة مبيعات مسددة (${invoiceNumber})`,
        operationCategory: 'product_sale',
        rechargeAmount: netTotal,
        rawRechargeAmount: netTotal,
        amountPaid: settledPaidAmount,
        rawAmount: settledPaidAmount,
        paymentMethod: resolvedPaymentMethod,
        finalBalance: 0,
        resultingType: targetClient.clientType || 'عادي',
        notes: `فاتورة رقم ${invoiceNumber} (${resolvedItems.map((i) => `${i.quantity}× ${i.productName}`).join('، ')}) — مسددة بالكامل`,
        date: dateObj.toISOString(),
        dateOnly,
        time: timeStr,
        transactionId: saleTxs[0]?.id || null,
        salesInvoiceId: invoiceId
      });
    }

    const allNewTxs = [...extraTxsToPrepend, ...saleTxs];
    setTransactions((prev) => [...allNewTxs, ...prev]);
    allNewTxs.forEach((tx) => realtime.addTransaction(tx));

    const resolvedInvoiceName = String(
      invoiceName !== undefined ? invoiceName : (existingInvoice?.invoiceName || '')
    ).trim();

    const newInvoice = {
      id: invoiceId,
      invoiceNumber,
      invoiceName: resolvedInvoiceName,
      customerMode: isClientMode ? 'client' : 'walkin',
      clientId: isClientMode ? targetClient.id : null,
      customerName: resolvedCustomerName,
      customerPhone: resolvedCustomerPhone,
      items: resolvedItems,
      itemsCount: resolvedItems.reduce((s, it) => s + it.quantity, 0),
      subtotal,
      discount: discountAmt,
      netTotal,
      totalCost,
      totalProfit,
      paymentStatus: computedInvoicePaymentStatus,
      paidAmount: settledPaidAmount,
      vodafoneCommission: effectiveVodafoneCommission,
      walletCollectedAmount: effectivePaid > 0 ? totalWalletCollected : 0,
      remainingAmount,
      paymentMethod: resolvedPaymentMethod,
      paidChannel,
      paymentSplits: resolvedSplits,
      shopWalletId: selectedWallet?.id || null,
      instapayAccountId: selectedInsta?.id || null,
      instantBalanceAccountId: selectedInstant?.id || null,
      saleTxIds: saleTxs.map((t) => t.id),
      assignedTxId,
      clientDebtAdded,
      clientCreditConsumed,
      notes: notes.trim(),
      performedBy: existingInvoice?.performedBy || activeActorName,
      ...(existingInvoice ? { editedBy: activeActorName, editedAt: new Date().toISOString() } : {}),
      date: dateObj.toISOString(),
      dateOnly,
      time: timeStr
    };

    if (existingInvoice) {
      setSalesInvoices((prev) => (prev || []).map((s) => (s.id === existingInvoice.id ? newInvoice : s)));
      showToast(`تم تعديل فاتورة البيع رقم (${invoiceNumber}) وتحديث المخزون والحسابات بنجاح`);
    } else {
      setSalesInvoices((prev) => [newInvoice, ...(prev || [])]);
      triggerConfetti();
      showToast(`تم إصدار فاتورة البيع رقم (${invoiceNumber}) بإجمالي ${formatCurrency(netTotal)} بنجاح`);
    }

    if (lowStockAlerts.length > 0) {
      const firstAlert = lowStockAlerts[0];
      if (firstAlert.newTotal === 0) {
        showAlert({
          title: '⛔ نفد المخزون بالكامل!',
          message: `لقد نفدت جميع قطع المنتج "${firstAlert.name}" من المحل (0 متبقي).`,
          type: 'danger'
        });
      } else {
        showAlert({
          title: '⚠️ تنبيه نواقص المخزون',
          message: `متبقي (${firstAlert.newTotal}) قطع فقط من "${firstAlert.name}" بالمحل.`,
          type: 'warning'
        });
      }
    }

    return newInvoice;
  };

  const addSalesInvoice = (payload) => {
    if (!requirePermission('allowProductSale', 'إصدار فاتورة بيع')) return null;
    return commitSalesInvoiceFromSnapshot({
      payload,
      snapshot: {
        inventory,
        shopWallets,
        instapayAccounts,
        bankAccountsList,
        instantBalanceAccounts,
        treasury,
        transactions,
        clientArchives,
        clients
      }
    });
  };

  const updateSalesInvoice = (invoiceId, payload) => {
    if (!requirePermission('allowEdit', 'تعديل فاتورة مبيعات')) return null;
    const oldInv = (salesInvoices || []).find((s) => s.id === invoiceId);
    if (!oldInv) {
      showToast('لم يتم العثور على الفاتورة المطلوب تعديلها', 'error');
      return null;
    }
    const restoredSnapshot = computeRevertedSalesInvoiceState(oldInv, {
      inventory,
      shopWallets,
      instapayAccounts,
      bankAccountsList,
      instantBalanceAccounts,
      treasury,
      transactions,
      clientArchives,
      clients
    });
    return commitSalesInvoiceFromSnapshot({
      payload,
      snapshot: restoredSnapshot,
      existingInvoice: oldInv
    });
  };

  const renameSalesInvoice = (invoiceId, newName = '') => {
    if (!requirePermission('allowEdit', 'تعديل اسم الفاتورة')) return null;
    const oldInv = (salesInvoices || []).find((s) => s.id === invoiceId);
    if (!oldInv) return null;
    const cleanName = String(newName || '').trim();
    const updatedInv = {
      ...oldInv,
      invoiceName: cleanName,
      editedBy: activeActorName,
      editedAt: new Date().toISOString()
    };
    setSalesInvoices((prev) => (prev || []).map((s) => (s.id === invoiceId ? updatedInv : s)));
    showToast(
      cleanName
        ? `تم تعديل اسم الفاتورة إلى "${cleanName}"`
        : `تمت استعادة رقم الفاتورة الافتراضي (${oldInv.invoiceNumber})`
    );
    return updatedInv;
  };

  const updateSalesInvoiceCustomerName = (invoiceId, nextCustomerName = '') => {
    if (!requirePermission('allowEdit', 'تعديل اسم العميل في الفاتورة')) return null;
    const oldInv = (salesInvoices || []).find((s) => s.id === invoiceId);
    if (!oldInv) return null;
    const cleanCustomerName =
      String(nextCustomerName || '').trim() ||
      (oldInv.customerMode === 'client' ? oldInv.customerName : 'عميل نقدي');
    const updatedInv = {
      ...oldInv,
      customerName: cleanCustomerName,
      editedBy: activeActorName,
      editedAt: new Date().toISOString()
    };
    setSalesInvoices((prev) => (prev || []).map((s) => (s.id === invoiceId ? updatedInv : s)));
    if (Array.isArray(oldInv.saleTxIds) && oldInv.saleTxIds.length > 0) {
      const txIdSet = new Set(oldInv.saleTxIds);
      setTransactions((prev) =>
        prev.map((tx) => (txIdSet.has(tx.id) ? { ...tx, customerName: cleanCustomerName } : tx))
      );
    }
    showToast(`تم تحديث اسم العميل في الفاتورة إلى "${cleanCustomerName}"`);
    return updatedInv;
  };

  const deleteSalesInvoice = (invoiceId) => {
    if (!requirePermission('allowDelete', 'حذف فاتورة مبيعات')) return false;
    const inv = (salesInvoices || []).find((s) => s.id === invoiceId);
    if (!inv) return false;

    const restored = computeRevertedSalesInvoiceState(inv, {
      inventory,
      shopWallets,
      instapayAccounts,
      bankAccountsList,
      instantBalanceAccounts,
      treasury,
      transactions,
      clientArchives,
      clients
    });

    if (restored.restoredProductIds.size > 0) {
      setInventory(restored.inventory);
      restored.inventory.filter((p) => restored.restoredProductIds.has(p.id)).forEach((p) => realtime.saveProduct(p));
    }
    setShopWallets(restored.shopWallets);
    setInstapayAccounts(restored.instapayAccounts);
    setBankAccountsList(restored.bankAccountsList);
    setInstantBalanceAccounts(restored.instantBalanceAccounts);
    setTreasury(restored.treasury);
    if (restored.revertedClientUpdate) {
      updateClient(restored.revertedClientUpdate.clientId, restored.revertedClientUpdate.patch, {
        internal: true,
        silentToast: true
      });
    }
    setTransactions(restored.transactions);
    restored.removedTxIdSet.forEach((id) => realtime.deleteTransaction(id));
    setClientArchives(restored.clientArchives);
    setSalesInvoices((prev) => (prev || []).filter((s) => s.id !== inv.id));

    showToast(`تم حذف فاتورة (${inv.invoiceNumber}) وإعادة الكميات للمخزون وعكس الحسابات بنجاح`, 'info');
    return true;
  };

  // ==========================================
  // PURCHASES & SUPPLIERS & EXPENSES MANAGEMENT (المشتريات والموردين والمصروفات)
  // ==========================================

  const addPurchase = (purchaseData) => {
    if (!requirePermission('allowPurchasesAndSuppliers')) return null;
    const isGoods = purchaseData.type === 'inventory_goods';
    const isLiquidity = purchaseData.type === 'cash_liquidity';
    const isInstantLiquidity = purchaseData.type === 'instant_liquidity';
    const isInstapayLiquidity = purchaseData.type === 'instapay_liquidity';
    const isBalanceTopUp = isLiquidity || isInstantLiquidity || isInstapayLiquidity;
    const totalAmount = Number(purchaseData.totalAmount) || 0;
    const paidAmount = Number(purchaseData.paidAmount) || 0;
    const remainingAmount = Math.max(0, totalAmount - paidAmount);
    const paymentStatus = remainingAmount <= 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid');
    
    let defaultPrefix = 'EXP';
    if (isGoods) defaultPrefix = 'PUR';
    if (isLiquidity) defaultPrefix = 'CASH';
    if (isInstantLiquidity) defaultPrefix = 'INST';
    if (isInstapayLiquidity) defaultPrefix = 'INSTA';

    const invoiceNumber = (purchaseData.invoiceNumber || '').trim() || `${defaultPrefix}-${Date.now().toString().slice(-6)}`;

    const channelMap = {
      cash: 'drawerCash',
      wallet: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance'
    };
    const paidChannel = purchaseData.paidChannel || channelMap[purchaseData.paymentMethod] || 'drawerCash';
    const purchasedCashAmount = isBalanceTopUp 
      ? (Number(purchaseData.purchasedCashAmount) || totalAmount) 
      : 0;

    const targetInstantObj = isInstantLiquidity && purchaseData.targetInstantAccountId
      ? instantBalanceAccounts.find(a => a.id === purchaseData.targetInstantAccountId)
      : null;
    if (isInstantLiquidity && !targetInstantObj) {
      showToast('يرجى اختيار حساب فوري / أوباي / مصاري المراد شحنه وتغذيته', 'error');
      return null;
    }
    const instantProviderId = isInstantLiquidity
      ? (purchaseData.instantProvider || targetInstantObj?.provider || 'obay')
      : null;
    const instantProviderLabel = instantProviderId
      ? (getInstantProvider(instantProviderId)?.label || instantProviderId)
      : '';

    const targetInstapayObj = isInstapayLiquidity && purchaseData.targetInstapayAccountId
      ? instapayAccounts.find(a => a.id === purchaseData.targetInstapayAccountId)
      : null;
    if (isInstapayLiquidity && instapayAccounts.length > 0 && !targetInstapayObj) {
      showToast('يرجى اختيار حساب إنستاباي المراد شحنه وتغذية رصيده', 'error');
      return null;
    }

    const paidWalletObj = purchaseData.paidFromWalletId
      ? shopWallets.find(w => w.id === purchaseData.paidFromWalletId)
      : null;
    const paidInstapayObj = purchaseData.paidFromInstapayAccountId
      ? instapayAccounts.find(a => a.id === purchaseData.paidFromInstapayAccountId)
      : null;
    const paidInstantObj = purchaseData.paidFromInstantAccountId
      ? instantBalanceAccounts.find(a => a.id === purchaseData.paidFromInstantAccountId)
      : null;
    if (isInstantLiquidity && paidAmount > 0 && paidChannel === 'instantBalance' && paidInstantObj?.id === targetInstantObj?.id) {
      showToast('لا يمكن سداد تغذية الحساب من نفس الحساب المستهدف!', 'error');
      return null;
    }
    if (isInstapayLiquidity && paidAmount > 0 && paidChannel === 'instapay' && (!targetInstapayObj || paidInstapayObj?.id === targetInstapayObj?.id)) {
      showToast('لا يمكن سداد تغذية حساب إنستاباي من نفس الحساب المستهدف!', 'error');
      return null;
    }

    const instapayFeeRate = paidChannel === 'instapay' ? (Number(purchaseData.instapayFeeRate) || 0) : 0;
    const instapayFeeAmount = paidChannel === 'instapay' && paidAmount > 0
      ? (Number(purchaseData.instapayFeeAmount) >= 0 ? Number(purchaseData.instapayFeeAmount) : 0)
      : 0;
    const totalInstapayDebit = paidChannel === 'instapay' && paidAmount > 0
      ? Number((paidAmount + instapayFeeAmount).toFixed(2))
      : paidAmount;

    if (paidAmount > 0 && paidChannel === 'instapay') {
      const ipaAvail = paidInstapayObj ? Math.max(0, Number(paidInstapayObj.balance) || 0) : Math.max(0, Number(treasury?.instapay) || 0);
      if (totalInstapayDebit > ipaAvail) {
        showToast(`رصيد إنستاباي المتاح (${formatCurrency(ipaAvail)}) لا يكفي لسداد (${formatCurrency(totalInstapayDebit)}) شاملة الرسوم!`, 'error');
        return null;
      }
    }

    if (paidAmount > 0 && paidChannel === 'instantBalance' && paidInstantObj) {
      const instBal = Math.max(0, Number(paidInstantObj.balance) || 0);
      if (paidAmount > instBal) {
        showToast(`رصيد حساب ${paidInstantObj.label || paidInstantObj.phoneNumber} (${formatCurrency(instBal)}) لا يكفي لسداد (${formatCurrency(paidAmount)})!`, 'error');
        return null;
      }
    }

    if (paidAmount > 0 && paidChannel === 'vodafoneCash' && paidWalletObj) {
      const wBal = Math.max(0, Number(paidWalletObj.balance) || 0);
      const wStats = calculateWalletStats({ ...paidWalletObj, isShopWallet: true }, transactions);
      if (paidAmount > wBal) {
        showToast(`رصيد السيولة الفعلي في خط (${paidWalletObj.label}) هو (${formatCurrency(wBal)}) ولا يكفي لسداد (${formatCurrency(paidAmount)})!`, 'error');
        return null;
      }
      if (paidAmount > wStats.remainingDailyTransfer) {
        showToast(`المبلغ يتجاوز الحد اليومي المتاح لخط (${paidWalletObj.label}) (المتبقي اليوم: ${formatCurrency(wStats.remainingDailyTransfer)})!`, 'error');
        return null;
      }
      if (paidAmount > wStats.remainingLimit) {
        showToast(`المبلغ يتجاوز الليميت الشهري المتاح لخط (${paidWalletObj.label}) (المتبقي: ${formatCurrency(wStats.remainingLimit)})!`, 'error');
        return null;
      }
    }

    if (!claimUniqueOperation('purchase', [
      purchaseData.type,
      (purchaseData.invoiceNumber || '').trim(),
      purchaseData.supplierId || purchaseData.supplierName || '',
      purchaseData.targetWalletId || purchaseData.targetInstantAccountId || purchaseData.targetInstapayAccountId || '',
      totalAmount,
      purchaseData.items?.[0]?.name || ''
    ])) {
      return null;
    }

    let liquidityCapWarningMsg = '';
    if (isLiquidity && purchasedCashAmount > 0 && purchaseData.targetWalletId) {
      const targetWalletObj = shopWallets.find(w => w.id === purchaseData.targetWalletId);
      if (targetWalletObj) {
        const targetStats = calculateWalletStats({ ...targetWalletObj, isShopWallet: true }, transactions);
        if (purchasedCashAmount > targetStats.remainingIncomingLimit) {
          liquidityCapWarningMsg = ` — ⚠️ تنبيه: تجاوز خط (${targetWalletObj.label || targetWalletObj.phoneNumber}) حد ${formatCurrency(targetStats.monthlyReceiveLimit)}`;
        }
      }
    }

    const initialPayments = [];
    if (paidAmount > 0) {
      initialPayments.push({
        id: `pay-${Date.now()}`,
        date: purchaseData.date || new Date().toISOString(),
        amount: paidAmount,
        instapayFeeAmount,
        instapayFeeRate,
        totalDebited: paidChannel === 'instapay' ? totalInstapayDebit : paidAmount,
        method: purchaseData.initialPaymentMethod || purchaseData.paymentMethod || 'cash',
        channel: paidChannel,
        walletId: paidWalletObj?.id || null,
        walletLabel: paidWalletObj ? `${paidWalletObj.label} (${paidWalletObj.phoneNumber})` : null,
        instapayAccountId: paidInstapayObj?.id || null,
        instapayAccountName: paidInstapayObj?.accountName || null,
        instantBalanceAccountId: paidInstantObj?.id || null,
        instantBalanceAccountLabel: paidInstantObj ? (paidInstantObj.label || paidInstantObj.phoneNumber) : null,
        notes: isBalanceTopUp 
          ? (() => {
              const kindLabel = isInstapayLiquidity ? 'إنستاباي' : isInstantLiquidity ? instantProviderLabel : 'كاش';
              if (purchaseData.cashCommissionMode && purchaseData.cashCommissionMode !== 'none' && purchaseData.cashCommissionAmt > 0) {
                return `سداد قيمة شراء رصيد ${kindLabel} — ${purchaseData.cashCommissionMode === 'add' ? 'إضافة' : 'خصم'} عمولة ${formatCurrency(purchaseData.cashCommissionAmt)} (الأصل: ${formatCurrency(purchaseData.rawCashCost || totalAmount)})`;
              }
              if (instapayFeeAmount > 0) {
                return `سداد قيمة شراء رصيد ${kindLabel} + رسوم إنستاباي (${instapayFeeRate}/1000 = ${formatCurrency(instapayFeeAmount)})`;
              }
              return `سداد قيمة شراء رصيد ${kindLabel}`;
            })()
          : (isGoods ? 'دفعة أولى عند استلام فاتورة الشراء' : 'سداد قيمة المصروف')
      });
    }

    const isRegisteredClientLiquidity =
      (isLiquidity || isInstapayLiquidity) &&
      purchaseData.liquiditySourceType === 'registered_client' &&
      Boolean(purchaseData.clientId);
    const linkedClientObj = isRegisteredClientLiquidity
      ? clients.find(c => c.id === purchaseData.clientId)
      : null;
    if (isRegisteredClientLiquidity && !linkedClientObj) {
      showToast('العميل المختار غير موجود في دليل العملاء', 'error');
      return null;
    }

    const linkedSupplierObj = isBalanceTopUp && !isRegisteredClientLiquidity && purchaseData.supplierId
      ? suppliers.find(s => s.id === purchaseData.supplierId)
      : null;
    const purchaseShiftSupplier =
      linkedSupplierObj ||
      (!isRegisteredClientLiquidity && purchaseData.supplierId ? suppliers.find(s => s.id === purchaseData.supplierId) : null) ||
      (!isRegisteredClientLiquidity && purchaseData.supplierName ? suppliers.find(s => (s.name || '').trim() === purchaseData.supplierName.trim()) : null);
    const purchaseShiftMeta = resolveActiveEntityShiftMeta(purchaseShiftSupplier, purchaseData.date);
    const generatedPurchaseId = `pur-${Date.now()}`;
    const generatedSupplierTransferId = linkedSupplierObj ? `str-pur-${Date.now()}` : null;

    const registeredClientCreditResult = (linkedClientObj && remainingAmount > 0)
      ? buildRegisteredClientPurchaseCredit({
          client: linkedClientObj,
          transactions,
          purchaseId: generatedPurchaseId,
          invoiceNumber,
          kindLabel: isInstapayLiquidity ? 'إنستاباي' : 'فودافون كاش',
          creditAmount: remainingAmount,
          dateIso: purchaseData.date || new Date().toISOString(),
          shiftMeta: resolveActiveClientShiftMeta(linkedClientObj, purchaseData.date),
          notes: purchaseData.notes || '',
          txId: createUniqueId('tx-pay')
        })
      : { creditTx: null, clientPatch: null, previousClientLedgerState: null };

    const newPurchase = {
      id: generatedPurchaseId,
      invoiceNumber,
      type: purchaseData.type || 'inventory_goods',
      liquiditySourceType: isBalanceTopUp ? (purchaseData.liquiditySourceType || 'supplier') : null,
      supplierId: linkedSupplierObj?.id || null,
      supplierTransferId: generatedSupplierTransferId,
      clientId: linkedClientObj?.id || null,
      clientName: linkedClientObj?.name || null,
      linkedClientPaymentTxId: registeredClientCreditResult.creditTx?.id || null,
      previousClientLedgerState: registeredClientCreditResult.previousClientLedgerState || null,
      shiftId: purchaseShiftMeta.shiftId,
      shiftBusinessDate: purchaseShiftMeta.shiftBusinessDate,
      expenseCategory: purchaseData.expenseCategory || null,
      date: purchaseData.date || new Date().toISOString(),
      supplierName: (linkedClientObj?.name || purchaseData.supplierName || (isInstapayLiquidity ? 'موزع إنستاباي' : isInstantLiquidity ? `موزع ${instantProviderLabel}` : isLiquidity ? 'موزع فودافون كاش' : (isGoods ? 'مورد عام' : 'مصروف عام للمحل'))).trim(),
      supplierPhone: (purchaseData.supplierPhone || (linkedClientObj ? (linkedClientObj.wallets?.[0]?.phoneNumber || linkedClientObj.phone || '') : '')).trim(),
      targetWalletId: isLiquidity ? (purchaseData.targetWalletId || null) : null,
      targetWalletPhone: isLiquidity ? (purchaseData.targetWalletPhone || null) : null,
      instantProvider: instantProviderId,
      targetInstantAccountId: isInstantLiquidity ? (targetInstantObj?.id || null) : null,
      targetInstantBalanceType: isInstantLiquidity && targetInstantObj?.provider === 'fawry' ? (purchaseData.targetInstantBalanceType || 'main') : null,
      targetInstantAccountLabel: isInstantLiquidity ? (targetInstantObj?.label?.trim() || targetInstantObj?.phoneNumber || '') : null,
      targetInstantAccountPhone: isInstantLiquidity ? (targetInstantObj?.phoneNumber || '') : null,
      targetInstapayAccountId: isInstapayLiquidity ? (targetInstapayObj?.id || null) : null,
      targetInstapayAccountName: isInstapayLiquidity ? (targetInstapayObj?.accountName || 'حساب إنستاباي') : null,
      targetInstapayHandle: isInstapayLiquidity ? (targetInstapayObj?.handle || '') : null,
      purchasedCashAmount: isBalanceTopUp ? purchasedCashAmount : 0,
      applyVodafoneDiscount: isLiquidity ? Boolean(purchaseData.applyVodafoneDiscount) : false,
      instapayFeeRate,
      instapayFeeAmount,
      totalInstapayDebit: paidChannel === 'instapay' ? totalInstapayDebit : paidAmount,
      goodsCategory: isGoods ? (purchaseData.goodsCategory || null) : null,
      items: Array.isArray(purchaseData.items)
        ? purchaseData.items.map(({ images: _omitImages, ...restItem }) => restItem)
        : [],
      totalAmount,
      paidAmount,
      remainingAmount,
      paymentMethod: purchaseData.paymentMethod || 'cash',
      paidChannel,
      paymentStatus,
      paidFromWalletId: paidWalletObj?.id || null,
      paidFromWalletLabel: paidWalletObj ? `${paidWalletObj.label} (${paidWalletObj.phoneNumber})` : null,
      paidFromInstapayAccountId: paidInstapayObj?.id || null,
      paidFromInstapayAccountName: paidInstapayObj?.accountName || null,
      paidFromInstantAccountId: paidInstantObj?.id || null,
      paidFromInstantAccountLabel: paidInstantObj ? (paidInstantObj.label || paidInstantObj.phoneNumber) : null,
      cashCommissionMode: isBalanceTopUp ? (purchaseData.cashCommissionMode || 'none') : 'none',
      cashCommissionValue: isBalanceTopUp ? (purchaseData.cashCommissionValue || '') : '',
      cashCommissionAmt: isBalanceTopUp ? (Number(purchaseData.cashCommissionAmt) || 0) : 0,
      rawCashCost: isBalanceTopUp ? (Number(purchaseData.rawCashCost) || 0) : 0,
      realizeProfitAtSale: isInstapayLiquidity ? false : (isBalanceTopUp ? true : false),
      costRatePerUnit: isBalanceTopUp && purchasedCashAmount > 0 ? Number((totalAmount / purchasedCashAmount).toFixed(6)) : 1,
      notes: (purchaseData.notes || '').trim(),
      updateInventory: !!purchaseData.updateInventory,
      payments: initialPayments,
      createdAt: new Date().toISOString()
    };

    // 1. If linked to inventory and has items, update inventory automatically
    if (isGoods && purchaseData.updateInventory && Array.isArray(purchaseData.items)) {
      setInventory(prev => {
        let updatedList = [...prev];
        purchaseData.items.forEach(item => {
          const itemFallbackTotal = Number(item.quantity) || 0;
          const hasVariants = Array.isArray(item.variants) && item.variants.some(v => (Number(v.quantity) || 0) > 0);
          if (itemFallbackTotal <= 0 && !hasVariants) return;

          const existingIdx = updatedList.findIndex(p => (item.productId && p.id === item.productId) || (p.name && item.name && p.name.trim().toLowerCase() === item.name.trim().toLowerCase()));

          if (existingIdx !== -1) {
            const prod = updatedList[existingIdx];
            const { variants: updatedVariants, totalQuantity: newTotalQty } =
              mergePurchaseItemIntoInventoryVariants(prod.variants || [], item, prod.variants?.[0]?.color || 'افتراضي');
            const updatedProd = {
              ...prod,
              brand: prod.brand && prod.brand !== 'عام' ? prod.brand : ((item.brand || prod.brand || 'عام').trim()),
              storage: prod.storage || (item.storage || '').trim(),
              costPrice: Number(item.unitCost) > 0 ? Number(item.unitCost) : prod.costPrice,
              salePrice: Number(item.suggestedSalePrice) > 0 ? Number(item.suggestedSalePrice) : prod.salePrice,
              images: Array.isArray(prod.images) && prod.images.length > 0
                ? prod.images
                : (Array.isArray(item.images) ? item.images : []),
              variants: updatedVariants,
              totalQuantity: newTotalQty
            };
            updatedList[existingIdx] = updatedProd;
            realtime.saveProduct(updatedProd);
          } else {
            const { variants: newVariants, totalQuantity: newTotalQty } =
              mergePurchaseItemIntoInventoryVariants([], item, 'افتراضي');
            if (newTotalQty <= 0) return;
            const brandNewProd = {
              id: `prod-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
              category: item.category || 'accessories',
              name: (item.name || 'صنف جديد').trim(),
              brand: (item.brand || 'عام').trim(),
              storage: (item.storage || '').trim(),
              costPrice: Number(item.unitCost) || 0,
              salePrice: Number(item.suggestedSalePrice) || Math.round((Number(item.unitCost) || 0) * 1.2),
              minStockAlert: Math.max(1, Number(item.minStockAlert) || 5),
              notes: `تمت الإضافة تلقائياً من فاتورة شراء ${invoiceNumber}`,
              createdAt: new Date().toISOString(),
              images: Array.isArray(item.images) ? item.images : [],
              variants: newVariants,
              totalQuantity: newTotalQty
            };
            updatedList.unshift(brandNewProd);
            realtime.saveProduct(brandNewProd);
          }
        });
        return updatedList;
      });
    }

    // 2A. If paid via shop Vodafone Cash wallet, deduct balance & log limit usage
    if (paidAmount > 0 && paidChannel === 'vodafoneCash' && paidWalletObj) {
      setShopWallets(prev => prev.map(w =>
        w.id === paidWalletObj.id
          ? { ...w, balance: Math.max(0, (Number(w.balance) || 0) - paidAmount) }
          : w
      ));

      addTransaction({
        walletId: paidWalletObj.id,
        amount: paidAmount,
        recipientPhone: newPurchase.supplierPhone || '',
        type: 'purchase_payment',
        allowEmptyRecipient: true,
        skipBalanceSync: true,
        notes: `سداد ${isLiquidity ? 'شراء رصيد كاش' : (isGoods ? 'فاتورة مشتريات' : 'مصروف')}: ${invoiceNumber} (${newPurchase.supplierName})`,
        date: purchaseData.date || new Date().toISOString()
      });
    }

    // 2B & 3C. Update instapayAccounts atomically (deduct paid source if any + credit purchased balance if instapay_liquidity)
    const shouldDebitInstapay = paidAmount > 0 && paidChannel === 'instapay' && Boolean(paidInstapayObj);
    const shouldCreditInstapay = isInstapayLiquidity && purchasedCashAmount > 0 && Boolean(targetInstapayObj);
    if (shouldDebitInstapay || shouldCreditInstapay) {
      setInstapayAccounts(prev => prev.map(acc => {
        let nextAcc = acc;
        if (shouldDebitInstapay && acc.id === paidInstapayObj.id) {
          nextAcc = { ...nextAcc, balance: Math.max(0, (Number(nextAcc.balance) || 0) - totalInstapayDebit) };
        }
        if (shouldCreditInstapay && acc.id === targetInstapayObj.id) {
          nextAcc = {
            ...creditInstapayAccountBalance(nextAcc, purchasedCashAmount, purchasedCashAmount),
            hasTrackedCostBasis: false
          };
        }
        return nextAcc;
      }));
    }

    // 2C & 3B. Update instantBalanceAccounts atomically (deduct paid source if any + credit purchased balance if instant_liquidity)
    const shouldDebitInstant = paidAmount > 0 && paidChannel === 'instantBalance' && Boolean(paidInstantObj);
    const shouldCreditInstant = isInstantLiquidity && purchasedCashAmount > 0 && Boolean(targetInstantObj);
    if (shouldDebitInstant || shouldCreditInstant) {
      setInstantBalanceAccounts(prev => prev.map(acc => {
        let nextAcc = acc;
        if (shouldDebitInstant && acc.id === paidInstantObj.id) {
          nextAcc = { ...nextAcc, balance: Math.max(0, (Number(nextAcc.balance) || 0) - paidAmount) };
        }
        if (shouldCreditInstant && acc.id === targetInstantObj.id) {
          nextAcc = creditInstantAccountBalance(
            nextAcc,
            purchasedCashAmount,
            totalAmount,
            purchaseData.targetInstantBalanceType || 'main'
          );
        }
        return nextAcc;
      }));
    }

    // 3. If cash_liquidity, recharge target shop wallet so limit, balance & cost basis update proportionally
    if (isLiquidity && purchasedCashAmount > 0 && purchaseData.targetWalletId) {
      setShopWallets(prev => prev.map(w => {
        if (w.id !== purchaseData.targetWalletId) return w;
        const prevBal = Math.max(0, Number(w.balance) || 0);
        const prevCostBal = w.costBalance !== undefined && w.costBalance !== null
          ? Math.max(0, Number(w.costBalance) || 0)
          : prevBal;
        const nextBal = prevBal + purchasedCashAmount;
        const nextCostBal = Number((prevCostBal + totalAmount).toFixed(2));
        const nextRate = nextBal > 0 ? Number((nextCostBal / nextBal).toFixed(6)) : 1;
        return {
          ...w,
          balance: nextBal,
          costBalance: nextCostBal,
          lastCostRate: nextRate,
          hasTrackedCostBasis: true
        };
      }));

      addRecharge({
        walletId: purchaseData.targetWalletId,
        amount: purchasedCashAmount,
        skipBalanceSync: true,
        notes: `تغذية وتوريد رصيد كاش من المورد: ${newPurchase.supplierName} (فاتورة ${invoiceNumber})`,
        date: purchaseData.date || new Date().toISOString()
      });
    }

    // 4. CAPITAL / TREASURY DEDUCTION & ELECTRONIC CASH STOCK ADDITION:
    setTreasury(prev => {
      const nextTreasury = { ...prev };
      const newHistory = [...(prev.history || [])];
      const channelNames = {
        drawerCash: 'كاش الدرج والخزينة',
        vodafoneCash: 'فودافون كاش ومحافظ المحمول',
        instapay: 'إنستاباي',
        bankAccounts: 'الحسابات البنكية'
      };

      const instantMethodLabel = purchaseData.paymentMethod === 'fawry' ? 'فوري' : purchaseData.paymentMethod === 'obay' ? 'أوباي' : purchaseData.paymentMethod === 'masary' ? 'مصاري' : '';
      const sourceDetail = paidInstantObj
        ? `${instantMethodLabel} (${paidInstantObj.label || paidInstantObj.phoneNumber})`
        : paidInstapayObj
        ? `حساب إنستاباي (${paidInstapayObj.accountName})`
        : paidWalletObj
        ? `خط فودافون كاش (${paidWalletObj.label})`
        : (channelNames[paidChannel] || paidChannel);

      if (paidAmount > 0 && paidChannel && paidChannel !== 'instantBalance' && nextTreasury[paidChannel] !== undefined) {
        const curBal = Number(nextTreasury[paidChannel]) || 0;
        const deductAmount = paidChannel === 'instapay' ? totalInstapayDebit : paidAmount;
        nextTreasury[paidChannel] = Math.max(0, curBal - deductAmount);

        newHistory.unshift({
          id: `mov-${Date.now()}-deduct`,
          date: purchaseData.date || new Date().toISOString(),
          type: 'purchase_deduction',
          channel: paidChannel,
          amount: deductAmount,
          isIncrease: false,
          notes: `خصم سداد فاتورة ${isInstapayLiquidity ? 'شراء رصيد إنستاباي' : isInstantLiquidity ? `شراء رصيد ${instantProviderLabel}` : isLiquidity ? 'شراء رصيد كاش' : (isGoods ? 'مشتريات بضاعة' : 'مصروف')}: ${invoiceNumber} من ${sourceDetail} (${newPurchase.supplierName})${paidChannel === 'instapay' && instapayFeeAmount > 0 ? ` — شامل رسوم إنستاباي +${formatCurrency(instapayFeeAmount)}` : ''}`
        });
      } else if (paidAmount > 0 && paidChannel === 'instantBalance') {
        // Log history only — balance tracked per instant account
        newHistory.unshift({
          id: `mov-${Date.now()}-deduct`,
          date: purchaseData.date || new Date().toISOString(),
          type: 'purchase_deduction',
          channel: paidChannel,
          amount: paidAmount,
          isIncrease: false,
          notes: `خصم سداد فاتورة ${isInstapayLiquidity ? 'شراء رصيد إنستاباي' : isInstantLiquidity ? `شراء رصيد ${instantProviderLabel}` : isLiquidity ? 'شراء رصيد كاش' : (isGoods ? 'مشتريات بضاعة' : 'مصروف')}: ${invoiceNumber} من ${sourceDetail} (${newPurchase.supplierName})`
        });
      }

      if (isLiquidity && purchasedCashAmount > 0) {
        const curVf = Number(nextTreasury.vodafoneCash) || 0;
        nextTreasury.vodafoneCash = curVf + purchasedCashAmount;

        newHistory.unshift({
          id: `mov-${Date.now()}-addcash`,
          date: purchaseData.date || new Date().toISOString(),
          type: 'cash_stock_in',
          channel: 'vodafoneCash',
          amount: purchasedCashAmount,
          isIncrease: true,
          notes: `تغذية رصيد فودافون كاش ومحافظ المحمول: فاتورة ${invoiceNumber} بمبلغ +${formatCurrency(purchasedCashAmount)} (${purchaseData.targetWalletPhone || ''})`
        });
      }

      if (isInstantLiquidity && purchasedCashAmount > 0) {
        newHistory.unshift({
          id: `mov-${Date.now()}-addinstant`,
          date: purchaseData.date || new Date().toISOString(),
          type: 'instant_stock_in',
          channel: 'instantBalance',
          amount: purchasedCashAmount,
          isIncrease: true,
          notes: `تغذية رصيد ${instantProviderLabel}: فاتورة ${invoiceNumber} بمبلغ +${formatCurrency(purchasedCashAmount)} (${targetInstantObj?.label?.trim() || targetInstantObj?.phoneNumber || ''})`
        });
      }

      if (isInstapayLiquidity && purchasedCashAmount > 0) {
        const curInsta = Number(nextTreasury.instapay) || 0;
        nextTreasury.instapay = curInsta + purchasedCashAmount;

        newHistory.unshift({
          id: `mov-${Date.now()}-addinsta`,
          date: purchaseData.date || new Date().toISOString(),
          type: 'instapay_stock_in',
          channel: 'instapay',
          amount: purchasedCashAmount,
          isIncrease: true,
          notes: `تغذية رصيد إنستاباي: فاتورة ${invoiceNumber} بمبلغ +${formatCurrency(purchasedCashAmount)} (${targetInstapayObj?.accountName || 'إنستاباي'})`
        });
      }

      nextTreasury.history = newHistory;
      nextTreasury.lastUpdated = new Date().toISOString();
      return nextTreasury;
    });

    if (linkedSupplierObj && generatedSupplierTransferId) {
      const pDateObj = purchaseData.date ? new Date(purchaseData.date) : new Date();
      const targetWalletObj = isLiquidity && purchaseData.targetWalletId
        ? shopWallets.find(w => w.id === purchaseData.targetWalletId)
        : null;
      const recipientPhone = isInstantLiquidity
        ? (targetInstantObj?.phoneNumber || '')
        : isInstapayLiquidity
        ? (targetInstapayObj?.handle || '')
        : (purchaseData.targetWalletPhone || '');
      const recipientLabel = isInstantLiquidity
        ? `شحن رصيد ${instantProviderLabel}: ${targetInstantObj?.label?.trim() || targetInstantObj?.phoneNumber || ''}`
        : isInstapayLiquidity
        ? `شحن رصيد إنستاباي: ${targetInstapayObj?.accountName || 'إنستاباي'}`
        : (targetWalletObj ? `شحن خط المحل: ${targetWalletObj.label}` : 'شحن خط المحل');
      const supplierTransferRec = {
        id: generatedSupplierTransferId,
        supplierId: linkedSupplierObj.id,
        supplierName: linkedSupplierObj.name,
        amount: totalAmount,
        rawAmount: purchasedCashAmount,
        commissionMode: 'none',
        commissionAmt: 0,
        clientId: 'shop',
        clientName: isInstantLiquidity
          ? `${instantProviderLabel} (${targetInstantObj?.label?.trim() || targetInstantObj?.phoneNumber || ''})`
          : isInstapayLiquidity
          ? `إنستاباي (${targetInstapayObj?.accountName || 'إنستاباي'})`
          : (targetWalletObj ? `خط المحل (${targetWalletObj.label})` : 'خطوط المحل'),
        walletId: isLiquidity ? (purchaseData.targetWalletId || null) : null,
        recipientPhone,
        recipientName: recipientLabel,
        transactionCode: invoiceNumber,
        paymentStatus: remainingAmount <= 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'deferred'),
        supplierPaidAmount: paidAmount,
        supplierPayMethod: purchaseData.initialPaymentMethod || purchaseData.paymentMethod || 'cash',
        purchaseId: newPurchase.id,
        alsoRecordedOnClient: false,
        shiftId: purchaseShiftMeta.shiftId,
        shiftBusinessDate: purchaseShiftMeta.shiftBusinessDate,
        notes: isInstantLiquidity
          ? `شحن رصيد ${instantProviderLabel} (${recipientPhone}) — فاتورة ${invoiceNumber}`
          : isInstapayLiquidity
          ? `شحن رصيد إنستاباي (${targetInstapayObj?.accountName || ''}) — فاتورة ${invoiceNumber}`
          : `شحن رصيد خط المحل (${purchaseData.targetWalletPhone || ''}) — فاتورة ${invoiceNumber}`,
        date: pDateObj.toISOString(),
        dateOnly: purchaseShiftMeta.shiftBusinessDate || getLocalDateString(pDateObj),
        time: formatTimeArabic(pDateObj),
        createdAt: new Date().toISOString()
      };
      setSuppliers(prev => prev.map(s =>
        s.id === linkedSupplierObj.id
          ? { ...s, transfers: [supplierTransferRec, ...(s.transfers || [])] }
          : s
      ));
    }

    if (linkedClientObj && registeredClientCreditResult.creditTx) {
      setTransactions(prev => [registeredClientCreditResult.creditTx, ...prev]);
      realtime.addTransaction(registeredClientCreditResult.creditTx);
      if (registeredClientCreditResult.clientPatch) {
        updateClient(linkedClientObj.id, registeredClientCreditResult.clientPatch, {
          internal: true,
          silentToast: true
        });
      }
    }

    setPurchases(prev => [newPurchase, ...prev]);

    let toastMsg = `تم حفظ فاتورة المشتريات رقم ${invoiceNumber} بنجاح!`;
    if (linkedClientObj && remainingAmount > 0) {
      toastMsg = isInstapayLiquidity
        ? `تم تسجيل شراء رصيد إنستاباي بقيمة ${formatCurrency(purchasedCashAmount)} من العميل (${linkedClientObj.name}) وترحيل ${formatCurrency(remainingAmount)} لحسابه!`
        : `تم تسجيل شراء رصيد كاش بقيمة ${formatCurrency(purchasedCashAmount)} من العميل (${linkedClientObj.name}) وترحيل ${formatCurrency(remainingAmount)} لحسابه!${liquidityCapWarningMsg}`;
    } else if (isInstapayLiquidity) {
      toastMsg = `تم تسجيل شراء رصيد إنستاباي بقيمة ${formatCurrency(purchasedCashAmount)} وتغذية الحساب بنجاح!`;
    } else if (isInstantLiquidity) {
      toastMsg = `تم تسجيل شراء رصيد ${instantProviderLabel} بقيمة ${formatCurrency(purchasedCashAmount)} وتغذية الحساب بنجاح!`;
    } else if (isLiquidity) {
      toastMsg = `تم تسجيل شراء رصيد كاش بقيمة ${formatCurrency(purchasedCashAmount)} وتغذية الخزينة ورأس المال بنجاح!${liquidityCapWarningMsg}`;
    } else if (!isGoods) {
      toastMsg = `تم تسجيل المصروف بقيمة ${formatCurrency(totalAmount)} وخصمه من الخزينة بنجاح!`;
    }
    showToast(toastMsg, liquidityCapWarningMsg ? 'warning' : 'success');
    return newPurchase;
  };

  const updatePurchase = (purchaseId, updatedFields) => {
    if (!requirePermission('allowEdit')) return false;
    setPurchases(prev => prev.map(p => {
      if (p.id !== purchaseId) return p;
      const totalAmount = updatedFields.totalAmount !== undefined ? Number(updatedFields.totalAmount) : p.totalAmount;
      const paidAmount = updatedFields.paidAmount !== undefined ? Number(updatedFields.paidAmount) : p.paidAmount;
      const remainingAmount = Math.max(0, totalAmount - paidAmount);
      const paymentStatus = remainingAmount <= 0 ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid');
      return {
        ...p,
        ...updatedFields,
        totalAmount,
        paidAmount,
        remainingAmount,
        paymentStatus
      };
    }));
    showToast('تم تحديث بيانات الفاتورة بنجاح');
  };

  const deletePurchase = (purchaseId) => {
    if (!requirePermission('allowDelete')) return false;
    const purchase = purchases.find(p => p.id === purchaseId);
    if (!purchase) return;

    if (
      purchase.paidAmount > 0 ||
      (purchase.type === 'cash_liquidity' && purchase.purchasedCashAmount > 0) ||
      (purchase.type === 'instant_liquidity' && purchase.purchasedCashAmount > 0) ||
      (purchase.type === 'instapay_liquidity' && purchase.purchasedCashAmount > 0)
    ) {
      const channelMap = {
        cash: 'drawerCash',
        wallet: 'vodafoneCash',
        instapay: 'instapay',
        bank: 'bankAccounts',
        fawry: 'instantBalance',
        obay: 'instantBalance',
        masary: 'instantBalance'
      };
      const channel = purchase.paidChannel || channelMap[purchase.paymentMethod] || 'drawerCash';

      // Revert paid amounts to linked sub-accounts (per payment history if available, else initial channel)
      const paymentsList = Array.isArray(purchase.payments) && purchase.payments.length > 0
        ? purchase.payments
        : (purchase.paidAmount > 0
            ? [{
                amount: purchase.paidAmount,
                channel,
                walletId: purchase.paidFromWalletId || null,
                instapayAccountId: purchase.paidFromInstapayAccountId || null,
                instantBalanceAccountId: purchase.paidFromInstantAccountId || null
              }]
            : []);

      const instantCreditsToRefund = {};
      const instapayCreditsToRefund = {};
      paymentsList.forEach(pay => {
        const amt = Number(pay.amount) || 0;
        const payCh = pay.channel || channelMap[pay.method] || channel;
        const revertAmt = payCh === 'instapay' && pay.totalDebited ? Number(pay.totalDebited) : amt;
        if (revertAmt <= 0) return;

        if (payCh === 'instapay' && pay.instapayAccountId) {
          instapayCreditsToRefund[pay.instapayAccountId] =
            (instapayCreditsToRefund[pay.instapayAccountId] || 0) + revertAmt;
        }

        if (payCh === 'vodafoneCash' && pay.walletId) {
          setShopWallets(prev => prev.map(w =>
            w.id === pay.walletId
              ? { ...w, balance: (Number(w.balance) || 0) + revertAmt }
              : w
          ));
        }

        if (payCh === 'instantBalance' && pay.instantBalanceAccountId) {
          instantCreditsToRefund[pay.instantBalanceAccountId] =
            (instantCreditsToRefund[pay.instantBalanceAccountId] || 0) + revertAmt;
        }
      });

      const hasInstapayRefunds = Object.keys(instapayCreditsToRefund).length > 0;
      const isInstapayPurchaseStockOut = Boolean(
        purchase.type === 'instapay_liquidity' &&
        purchase.purchasedCashAmount > 0 &&
        purchase.targetInstapayAccountId
      );
      if (hasInstapayRefunds || isInstapayPurchaseStockOut) {
        setInstapayAccounts(prev => prev.map(acc => {
          let nextAcc = acc;
          const refundAmt = instapayCreditsToRefund[acc.id] || 0;
          if (refundAmt > 0) {
            nextAcc = { ...nextAcc, balance: Number(((Number(nextAcc.balance) || 0) + refundAmt).toFixed(2)) };
          }
          if (isInstapayPurchaseStockOut && acc.id === purchase.targetInstapayAccountId) {
            nextAcc = rollbackInstapayAccountPurchase(
              nextAcc,
              Number(purchase.purchasedCashAmount) || 0,
              Number(purchase.purchasedCashAmount) || 0
            );
          }
          return nextAcc;
        }));
      }

      const hasInstantRefunds = Object.keys(instantCreditsToRefund).length > 0;
      const isInstantPurchaseStockOut = Boolean(
        purchase.type === 'instant_liquidity' &&
        purchase.purchasedCashAmount > 0 &&
        purchase.targetInstantAccountId
      );
      if (hasInstantRefunds || isInstantPurchaseStockOut) {
        setInstantBalanceAccounts(prev => prev.map(acc => {
          let nextAcc = acc;
          const refundAmt = instantCreditsToRefund[acc.id] || 0;
          if (refundAmt > 0) {
            nextAcc = { ...nextAcc, balance: Number(((Number(nextAcc.balance) || 0) + refundAmt).toFixed(2)) };
          }
          if (isInstantPurchaseStockOut && acc.id === purchase.targetInstantAccountId) {
            nextAcc = rollbackInstantAccountPurchase(
              nextAcc,
              Number(purchase.purchasedCashAmount) || 0,
              Number(purchase.totalAmount) || 0,
              purchase.targetInstantBalanceType || 'main'
            );
          }
          return nextAcc;
        }));
      }

      if (purchase.type === 'cash_liquidity' && purchase.purchasedCashAmount > 0 && purchase.targetWalletId) {
        setShopWallets(prev => prev.map(w => {
          if (w.id !== purchase.targetWalletId) return w;
          const prevBal = Math.max(0, Number(w.balance) || 0);
          const prevCostBal = w.costBalance !== undefined && w.costBalance !== null ? Math.max(0, Number(w.costBalance) || 0) : prevBal;
          const nextBal = Math.max(0, prevBal - (Number(purchase.purchasedCashAmount) || 0));
          const nextCostBal = nextBal <= 0 ? 0 : Math.max(0, Number((prevCostBal - (Number(purchase.totalAmount) || 0)).toFixed(2)));
          return {
            ...w,
            balance: nextBal,
            costBalance: nextCostBal,
            lastCostRate: nextBal > 0 ? Number((nextCostBal / nextBal).toFixed(6)) : (w.lastCostRate || 1)
          };
        }));
      }
      
      setTreasury(prev => {
        const nextTreasury = { ...prev };
        const newHistory = [...(prev.history || [])];

        if (purchase.paidAmount > 0) {
          paymentsList.forEach((pay, idx) => {
            const amt = Number(pay.amount) || 0;
            const payCh = pay.channel || channelMap[pay.method] || channel;
            const revertAmt = payCh === 'instapay' && pay.totalDebited ? Number(pay.totalDebited) : amt;
            if (revertAmt > 0 && nextTreasury[payCh] !== undefined) {
              nextTreasury[payCh] = (Number(nextTreasury[payCh]) || 0) + revertAmt;
              newHistory.unshift({
                id: `mov-${Date.now()}-ref-${idx}`,
                date: new Date().toISOString(),
                type: 'purchase_reversal',
                channel: payCh,
                amount: revertAmt,
                isIncrease: true,
                notes: `استرداد مبالغ فاتورة محذوفة (${purchase.invoiceNumber}) لحساب الخزينة`
              });
            }
          });
        }

        if (purchase.type === 'cash_liquidity' && purchase.purchasedCashAmount > 0) {
          const curVf = Number(nextTreasury.vodafoneCash) || 0;
          nextTreasury.vodafoneCash = Math.max(0, curVf - purchase.purchasedCashAmount);

          newHistory.unshift({
            id: `mov-${Date.now()}-revcash`,
            date: new Date().toISOString(),
            type: 'cash_stock_out',
            channel: 'vodafoneCash',
            amount: purchase.purchasedCashAmount,
            isIncrease: false,
            notes: `إلغاء رصيد كاش المشترى لفاتورة محذوفة (${purchase.invoiceNumber}) بمبلغ -${formatCurrency(purchase.purchasedCashAmount)}`
          });
        }

        if (purchase.type === 'instant_liquidity' && purchase.purchasedCashAmount > 0) {
          const pLabel = getInstantProvider(purchase.instantProvider)?.label || 'فوري/أوباي/مصاري';
          newHistory.unshift({
            id: `mov-${Date.now()}-revinst`,
            date: new Date().toISOString(),
            type: 'instant_stock_out',
            channel: 'instantBalance',
            amount: purchase.purchasedCashAmount,
            isIncrease: false,
            notes: `إلغاء رصيد ${pLabel} المشترى لفاتورة محذوفة (${purchase.invoiceNumber}) بمبلغ -${formatCurrency(purchase.purchasedCashAmount)}`
          });
        }

        if (purchase.type === 'instapay_liquidity' && purchase.purchasedCashAmount > 0) {
          const curInsta = Number(nextTreasury.instapay) || 0;
          nextTreasury.instapay = Math.max(0, curInsta - purchase.purchasedCashAmount);

          newHistory.unshift({
            id: `mov-${Date.now()}-revinsta`,
            date: new Date().toISOString(),
            type: 'instapay_stock_out',
            channel: 'instapay',
            amount: purchase.purchasedCashAmount,
            isIncrease: false,
            notes: `إلغاء رصيد إنستاباي المشترى لفاتورة محذوفة (${purchase.invoiceNumber}) بمبلغ -${formatCurrency(purchase.purchasedCashAmount)}`
          });
        }

        nextTreasury.history = newHistory;
        nextTreasury.lastUpdated = new Date().toISOString();
        return nextTreasury;
      });
    }

    const remainingPurchases = purchases.filter(p => p.id !== purchaseId);
    if (purchase.supplierId) {
      setSuppliers(prev => prev.map(s => {
        if (s.id !== purchase.supplierId) return s;
        const removedIds = [purchaseId, purchase.supplierTransferId].filter(Boolean);
        const nextClosings = applyRemoveOperationFromSupplierClosings({
          supplier: s,
          deletedIds: removedIds,
          purchasesBefore: purchases,
          purchasesAfter: remainingPurchases
        });
        return {
          ...s,
          dailyClosings: nextClosings,
          transfers: purchase.supplierTransferId
            ? (s.transfers || []).filter(t => t.id !== purchase.supplierTransferId)
            : s.transfers
        };
      }));
    }

    if (purchase.clientId && (purchase.linkedClientPaymentTxId || purchase.previousClientLedgerState)) {
      const removedCreditTxId = purchase.linkedClientPaymentTxId || null;
      const nextTransactions = removedCreditTxId
        ? transactions.filter(t => t.id !== removedCreditTxId)
        : transactions;
      if (removedCreditTxId) {
        setTransactions(prev => prev.filter(t => t.id !== removedCreditTxId));
        realtime.deleteTransaction(removedCreditTxId);
      }
      const linkedClient = clients.find(c => c.id === purchase.clientId);
      const clientRollbackPatch = buildRegisteredClientDeletePatch({
        client: linkedClient,
        remainingTransactions: nextTransactions,
        purchase
      });
      if (linkedClient && clientRollbackPatch) {
        updateClient(linkedClient.id, clientRollbackPatch, { internal: true, silentToast: true });
      }
    }

    setPurchases(prev => prev.filter(p => p.id !== purchaseId));
    showToast('تم حذف الفاتورة واسترجاع أرصدة الخزينة بنجاح', 'info');
  };

  const recordSupplierPayment = (purchaseId, {
    amount,
    paymentMethod = 'cash',
    paidChannel = null,
    walletId = null,
    instapayAccountId = null,
    instantBalanceAccountId = null,
    notes = ''
  }) => {
    if (!requirePermission('allowPurchasesAndSuppliers')) return false;
    const payAmt = Number(amount) || 0;
    if (payAmt <= 0) {
      showToast('يرجى إدخال مبلغ سداد صحيح أكبر من صفر', 'error');
      return false;
    }

    const channelMap = {
      cash: 'drawerCash',
      wallet: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance'
    };
    const targetChannel = paidChannel || channelMap[paymentMethod] || 'drawerCash';

    const selectedWalletObj = walletId ? shopWallets.find(w => w.id === walletId) : null;
    const selectedInstapayObj = instapayAccountId ? instapayAccounts.find(a => a.id === instapayAccountId) : null;
    const selectedInstantObj = instantBalanceAccountId ? instantBalanceAccounts.find(a => a.id === instantBalanceAccountId) : null;

    if (targetChannel === 'vodafoneCash' && selectedWalletObj) {
      const wBal = Math.max(0, Number(selectedWalletObj.balance) || 0);
      const wStats = calculateWalletStats({ ...selectedWalletObj, isShopWallet: true }, transactions);
      if (payAmt > wBal) {
        showToast(`رصيد السيولة الفعلي في خط (${selectedWalletObj.label}) هو (${formatCurrency(wBal)}) ولا يكفي لسداد (${formatCurrency(payAmt)})!`, 'error');
        return false;
      }
      if (payAmt > wStats.remainingDailyTransfer) {
        showToast(`المبلغ يتجاوز الحد اليومي المتاح لخط (${selectedWalletObj.label}) (المتبقي اليوم: ${formatCurrency(wStats.remainingDailyTransfer)})!`, 'error');
        return false;
      }
      if (payAmt > wStats.remainingLimit) {
        showToast(`المبلغ يتجاوز الليميت الشهري المتاح لخط (${selectedWalletObj.label}) (المتبقي: ${formatCurrency(wStats.remainingLimit)})!`, 'error');
        return false;
      }
    }

    if (targetChannel === 'instantBalance' && selectedInstantObj) {
      const instBal = Math.max(0, Number(selectedInstantObj.balance) || 0);
      if (payAmt > instBal) {
        showToast(`رصيد حساب ${selectedInstantObj.label || selectedInstantObj.phoneNumber} (${formatCurrency(instBal)}) لا يكفي لسداد (${formatCurrency(payAmt)})!`, 'error');
        return false;
      }
    }

    const foundPurchase = purchases.find(p => p.id === purchaseId);
    if (!foundPurchase) return false;

    if (!claimUniqueOperation('purchase_payment', [purchaseId, payAmt, paymentMethod])) {
      return false;
    }

    setPurchases(prev => prev.map(p => {
      if (p.id !== purchaseId) return p;
      const newPaid = (Number(p.paidAmount) || 0) + payAmt;
      const newRemaining = Math.max(0, (Number(p.totalAmount) || 0) - newPaid);
      const newStatus = newRemaining <= 0 ? 'paid' : 'partial';

      const newPayment = {
        id: createUniqueId('pay'),
        date: new Date().toISOString(),
        amount: payAmt,
        method: paymentMethod,
        channel: targetChannel,
        walletId: selectedWalletObj?.id || null,
        walletLabel: selectedWalletObj ? `${selectedWalletObj.label} (${selectedWalletObj.phoneNumber})` : null,
        instapayAccountId: selectedInstapayObj?.id || null,
        instapayAccountName: selectedInstapayObj?.accountName || null,
        instantBalanceAccountId: selectedInstantObj?.id || null,
        instantBalanceAccountLabel: selectedInstantObj ? (selectedInstantObj.label || selectedInstantObj.phoneNumber) : null,
        notes: notes || 'سداد دفعة من الحساب الآجل للمورد'
      };

      return {
        ...p,
        paidAmount: newPaid,
        remainingAmount: newRemaining,
        paymentStatus: newStatus,
        payments: [...(p.payments || []), newPayment]
      };
    }));

    if (targetChannel === 'vodafoneCash' && selectedWalletObj) {
      setShopWallets(prev => prev.map(w => 
        w.id === selectedWalletObj.id 
          ? { ...w, balance: Math.max(0, (Number(w.balance) || 0) - payAmt) }
          : w
      ));

      addTransaction({
        walletId: selectedWalletObj.id,
        amount: payAmt,
        recipientPhone: foundPurchase.supplierPhone || '',
        type: 'purchase_payment',
        allowEmptyRecipient: true,
        skipBalanceSync: true,
        notes: `سداد دفعة آجل للمورد: ${foundPurchase.supplierName} (فاتورة ${foundPurchase.invoiceNumber})`,
        date: new Date().toISOString()
      });
    }

    if (targetChannel === 'instapay' && selectedInstapayObj) {
      setInstapayAccounts(prev => prev.map(acc =>
        acc.id === selectedInstapayObj.id
          ? { ...acc, balance: Math.max(0, (Number(acc.balance) || 0) - payAmt) }
          : acc
      ));
    }

    if (targetChannel === 'instantBalance' && selectedInstantObj) {
      setInstantBalanceAccounts(prev => prev.map(acc =>
        acc.id === selectedInstantObj.id
          ? { ...acc, balance: Math.max(0, (Number(acc.balance) || 0) - payAmt) }
          : acc
      ));
    }

    setTreasury(prev => {
      if (targetChannel === 'instantBalance') {
        // Don't deduct from treasury for instant balance — balance is tracked per-account
        const sourceDetail = selectedInstantObj
          ? `${paymentMethod === 'fawry' ? 'فوري' : paymentMethod === 'obay' ? 'أوباي' : 'مصاري'} (${selectedInstantObj.label || selectedInstantObj.phoneNumber})`
          : paymentMethod;
        const newHistoryRecord = {
          id: `mov-${Date.now()}`,
          date: new Date().toISOString(),
          type: 'supplier_payment',
          channel: targetChannel,
          amount: payAmt,
          isIncrease: false,
          notes: `سداد دفعة آجل للمورد: ${foundPurchase.supplierName} (فاتورة ${foundPurchase.invoiceNumber}) من ${sourceDetail}`
        };
        return {
          ...prev,
          lastUpdated: new Date().toISOString(),
          history: [newHistoryRecord, ...(prev.history || [])]
        };
      }

      const curBal = Number(prev[targetChannel]) || 0;
      const channelNames = {
        drawerCash: 'كاش الدرج والخزينة',
        vodafoneCash: 'فودافون كاش ومحافظ المحمول',
        instapay: 'إنستاباي',
        bankAccounts: 'الحسابات البنكية'
      };

      const sourceDetail = selectedInstapayObj
        ? `حساب إنستاباي (${selectedInstapayObj.accountName})`
        : selectedWalletObj
        ? `خط فودافون كاش (${selectedWalletObj.label})`
        : (channelNames[targetChannel] || targetChannel);

      const newHistoryRecord = {
        id: `mov-${Date.now()}`,
        date: new Date().toISOString(),
        type: 'supplier_payment',
        channel: targetChannel,
        amount: payAmt,
        isIncrease: false,
        notes: `سداد دفعة آجل للمورد: ${foundPurchase.supplierName} (فاتورة ${foundPurchase.invoiceNumber}) من ${sourceDetail}`
      };

      return {
        ...prev,
        [targetChannel]: Math.max(0, curBal - payAmt),
        lastUpdated: new Date().toISOString(),
        history: [newHistoryRecord, ...(prev.history || [])]
      };
    });

    showToast(`تم تسجيل سداد دفعة للمورد بقيمة ${formatCurrency(payAmt)} وخصمها من الخزينة بنجاح!`, 'success');
    return true;
  };

  // ==========================================
  // CAPITAL & TREASURY MANAGEMENT (رأس المال والسيولة والخزينة)
  // ==========================================

  const updateTreasuryBalance = (channel, newBalance, reason = '', subAccountId = null) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const num = Math.max(0, Number(newBalance) || 0);
    if (!claimUniqueOperation('treasury_adjust', [channel, num, subAccountId || ''])) {
      return false;
    }

    // If a specific Vodafone Cash line, InstaPay account, or Bank account is being adjusted
    if (channel === 'vodafoneCash' && subAccountId) {
      const wallet = shopWallets.find(w => w.id === subAccountId);
      if (wallet) {
        updateShopWallet(subAccountId, { balance: num });
        return true;
      }
    }
    if (channel === 'instapay' && subAccountId) {
      const acc = instapayAccounts.find(a => a.id === subAccountId);
      if (acc) {
        updateInstapayAccount(subAccountId, { balance: num }, { allowBalanceChange: true });
        return true;
      }
    }
    if (channel === 'bankAccounts' && subAccountId) {
      const bankAcc = bankAccountsList.find(a => a.id === subAccountId);
      if (bankAcc) {
        updateBankAccount(subAccountId, { balance: num }, { allowBalanceChange: true });
        return true;
      }
    }

    const oldBal = Number(treasury[channel]) || 0;
    const diff = num - oldBal;

    const channelNames = {
      drawerCash: 'كاش الدرج والخزينة',
      vodafoneCash: 'فودافون كاش ومحافظ المحمول',
      instapay: 'إنستاباي',
      bankAccounts: 'الحسابات البنكية'
    };

    const newHistoryRecord = {
      id: `mov-${Date.now()}`,
      date: new Date().toISOString(),
      type: 'adjustment',
      channel,
      oldBalance: oldBal,
      newBalance: num,
      amount: Math.abs(diff),
      isIncrease: diff >= 0,
      notes: reason.trim() || `تسوية رصيد ${channelNames[channel] || channel} (الفرق: ${diff >= 0 ? '+' : ''}${formatCurrency(diff)})`
    };

    setTreasury(prev => ({
      ...prev,
      [channel]: num,
      lastUpdated: new Date().toISOString(),
      history: [newHistoryRecord, ...(prev.history || [])]
    }));

    showToast(`تم تحديث رصيد ${channelNames[channel] || channel} إلى ${formatCurrency(num)} بنجاح!`, 'success');
    return true;
  };

  const transferBetweenTreasury = (fromChannel, toChannel, amount, notes = '', options = {}) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const { fromSubAccountId = null, toSubAccountId = null } = options || {};
    const num = Number(amount) || 0;
    if (num <= 0) {
      showToast('يرجى إدخال مبلغ تحويل صحيح أكبر من صفر', 'error');
      return false;
    }

    const fromWallet = fromChannel === 'vodafoneCash' && fromSubAccountId ? shopWallets.find(w => w.id === fromSubAccountId) : null;
    const fromInsta = fromChannel === 'instapay' && fromSubAccountId ? instapayAccounts.find(a => a.id === fromSubAccountId) : null;
    const fromBank = fromChannel === 'bankAccounts' && fromSubAccountId ? bankAccountsList.find(a => a.id === fromSubAccountId) : null;
    const toWallet = toChannel === 'vodafoneCash' && toSubAccountId ? shopWallets.find(w => w.id === toSubAccountId) : null;
    const toInsta = toChannel === 'instapay' && toSubAccountId ? instapayAccounts.find(a => a.id === toSubAccountId) : null;
    const toBank = toChannel === 'bankAccounts' && toSubAccountId ? bankAccountsList.find(a => a.id === toSubAccountId) : null;

    // Validate available balance (per selected sub-account if specified, or total channel)
    if (fromWallet) {
      const wBal = Number(fromWallet.balance) || 0;
      if (num > wBal) {
        showToast(`الرصيد المتاح في خط (${fromWallet.label}) هو (${formatCurrency(wBal)}) وهو أقل من المبلغ المطلوب!`, 'error');
        return false;
      }
    } else if (fromInsta) {
      const aBal = Number(fromInsta.balance) || 0;
      if (num > aBal) {
        showToast(`الرصيد المتاح في حساب (${fromInsta.accountName}) هو (${formatCurrency(aBal)}) وهو أقل من المبلغ المطلوب!`, 'error');
        return false;
      }
    } else if (fromBank) {
      const bBal = Number(fromBank.balance) || 0;
      if (num > bBal) {
        showToast(`الرصيد المتاح في الحساب البنكي (${fromBank.accountName}) هو (${formatCurrency(bBal)}) وهو أقل من المبلغ المطلوب!`, 'error');
        return false;
      }
    } else {
      const fromBal = Number(treasury[fromChannel]) || 0;
      if (num > fromBal) {
        showToast(`الرصيد المتاح في جهة التحويل (${formatCurrency(fromBal)}) غير كافٍ لتحويل (${formatCurrency(num)})!`, 'error');
        return false;
      }
    }

    if (!claimUniqueOperation('treasury_transfer', [fromChannel, toChannel, num, fromSubAccountId || '', toSubAccountId || ''])) {
      return false;
    }

    // Soft-warn (do not block) if incoming liquidity on destination shop line exceeds 200k/month
    let isTransferTargetOverCap = false;
    if (toWallet) {
      const toStats = calculateWalletStats({ ...toWallet, isShopWallet: true }, transactions);
      if (num > toStats.remainingIncomingLimit) {
        isTransferTargetOverCap = true;
      }
    }

    // Update sub-accounts (works both across channels AND between two accounts of the same channel!)
    if (fromWallet || toWallet) {
      const curMonth = getCurrentMonthKey();
      setShopWallets(prev => prev.map(w => {
        let bal = Number(w.balance) || 0;
        let extraMonth = w.monthlyInflowMonth;
        let extraInflow = w.monthlyInflowExtra;
        if (fromWallet && w.id === fromWallet.id) bal = Math.max(0, bal - num);
        if (toWallet && w.id === toWallet.id) {
          bal = bal + num;
          const prevExtra = w.monthlyInflowMonth === curMonth ? (Number(w.monthlyInflowExtra) || 0) : 0;
          extraMonth = curMonth;
          extraInflow = prevExtra + num;
        }
        return (fromWallet?.id === w.id || toWallet?.id === w.id)
          ? { ...w, balance: bal, monthlyInflowMonth: extraMonth, monthlyInflowExtra: extraInflow }
          : w;
      }));
    }

    if (fromInsta || toInsta) {
      setInstapayAccounts(prev => prev.map(acc => {
        let bal = Number(acc.balance) || 0;
        if (fromInsta && acc.id === fromInsta.id) bal = Math.max(0, bal - num);
        if (toInsta && acc.id === toInsta.id) bal = bal + num;
        return (fromInsta?.id === acc.id || toInsta?.id === acc.id) ? { ...acc, balance: bal } : acc;
      }));
    }

    if (fromBank || toBank) {
      setBankAccountsList(prev => prev.map(acc => {
        let bal = Number(acc.balance) || 0;
        if (fromBank && acc.id === fromBank.id) bal = Math.max(0, bal - num);
        if (toBank && acc.id === toBank.id) bal = bal + num;
        return (fromBank?.id === acc.id || toBank?.id === acc.id) ? { ...acc, balance: bal } : acc;
      }));
    }

    const channelNames = {
      drawerCash: 'كاش الدرج',
      vodafoneCash: 'فودافون كاش',
      instapay: 'إنستاباي',
      bankAccounts: 'الحسابات البنكية'
    };

    const fromDesc = fromInsta
      ? `${channelNames[fromChannel]} (${fromInsta.accountName})`
      : fromBank
      ? `${channelNames[fromChannel]} (${fromBank.accountName})`
      : fromWallet
      ? `${channelNames[fromChannel]} (${fromWallet.label})`
      : channelNames[fromChannel];

    const toDesc = toInsta
      ? `${channelNames[toChannel]} (${toInsta.accountName})`
      : toBank
      ? `${channelNames[toChannel]} (${toBank.accountName})`
      : toWallet
      ? `${channelNames[toChannel]} (${toWallet.label})`
      : channelNames[toChannel];

    const newHistoryRecord = {
      id: `mov-${Date.now()}`,
      date: new Date().toISOString(),
      type: 'transfer',
      from: fromChannel,
      to: toChannel,
      amount: num,
      notes: notes.trim() || `تحويل من ${fromDesc} إلى ${toDesc}`
    };

    setTreasury(prev => {
      const next = {
        ...prev,
        lastUpdated: new Date().toISOString(),
        history: [newHistoryRecord, ...(prev.history || [])]
      };
      if (fromChannel !== toChannel) {
        next[fromChannel] = Math.max(0, (Number(prev[fromChannel]) || 0) - num);
        next[toChannel] = (Number(prev[toChannel]) || 0) + num;
      }
      return next;
    });

    showToast(
      isTransferTargetOverCap
        ? `تم تحويل ${formatCurrency(num)} إلى ${toDesc} — ⚠️ تنبيه: تجاوز الخط حد 200,000 ج.م سيولة!`
        : `تم تحويل ${formatCurrency(num)} من ${fromDesc} إلى ${toDesc} بنجاح!`,
      isTransferTargetOverCap ? 'warning' : 'success'
    );
    return true;
  };

  const depositToTreasury = (channel, amount, notes = '', subAccountId = null) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const num = Number(amount) || 0;
    if (num <= 0) return false;
    if (!claimUniqueOperation('treasury_deposit', [channel, num, subAccountId || ''])) {
      return false;
    }

    const targetWallet = channel === 'vodafoneCash' && subAccountId ? shopWallets.find(w => w.id === subAccountId) : null;
    const targetInsta = channel === 'instapay' && subAccountId ? instapayAccounts.find(a => a.id === subAccountId) : null;
    const targetBank = channel === 'bankAccounts' && subAccountId ? bankAccountsList.find(a => a.id === subAccountId) : null;

    let isDepositOverCap = false;
    if (targetWallet) {
      const tStats = calculateWalletStats({ ...targetWallet, isShopWallet: true }, transactions);
      if (num > tStats.remainingIncomingLimit) {
        isDepositOverCap = true;
      }
      const curMonth = getCurrentMonthKey();
      setShopWallets(prev => prev.map(w => {
        if (w.id !== targetWallet.id) return w;
        const prevExtra = w.monthlyInflowMonth === curMonth ? (Number(w.monthlyInflowExtra) || 0) : 0;
        return {
          ...w,
          balance: (Number(w.balance) || 0) + num,
          monthlyInflowMonth: curMonth,
          monthlyInflowExtra: prevExtra + num
        };
      }));
    }
    if (targetInsta) {
      setInstapayAccounts(prev => prev.map(a =>
        a.id === targetInsta.id ? { ...a, balance: (Number(a.balance) || 0) + num } : a
      ));
    }
    if (targetBank) {
      setBankAccountsList(prev => prev.map(a =>
        a.id === targetBank.id ? { ...a, balance: (Number(a.balance) || 0) + num } : a
      ));
    }

    const channelNames = {
      drawerCash: 'كاش الدرج',
      vodafoneCash: 'فودافون كاش',
      instapay: 'إنستاباي',
      bankAccounts: 'الحسابات البنكية'
    };

    const destLabel = targetInsta
      ? `${channelNames[channel]} (${targetInsta.accountName})`
      : targetBank
      ? `${channelNames[channel]} (${targetBank.accountName})`
      : targetWallet
      ? `${channelNames[channel]} (${targetWallet.label})`
      : (channelNames[channel] || channel);

    const newHistoryRecord = {
      id: `mov-${Date.now()}`,
      date: new Date().toISOString(),
      type: 'deposit',
      channel,
      amount: num,
      notes: notes.trim() || `إيداع وضخ سيولة إضافية في ${destLabel}`
    };

    setTreasury(prev => ({
      ...prev,
      [channel]: (Number(prev[channel]) || 0) + num,
      lastUpdated: new Date().toISOString(),
      history: [newHistoryRecord, ...(prev.history || [])]
    }));

    showToast(
      isDepositOverCap
        ? `تم إيداع ${formatCurrency(num)} في ${destLabel} — ⚠️ تنبيه: تجاوز الخط حد 200,000 ج.م سيولة!`
        : `تم إيداع ${formatCurrency(num)} في ${destLabel} بنجاح!`,
      isDepositOverCap ? 'warning' : 'success'
    );
    return true;
  };

  const withdrawFromTreasury = (channel, amount, notes = '', subAccountId = null) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    const num = Number(amount) || 0;
    if (num <= 0) return false;

    const targetWallet = channel === 'vodafoneCash' && subAccountId ? shopWallets.find(w => w.id === subAccountId) : null;
    const targetInsta = channel === 'instapay' && subAccountId ? instapayAccounts.find(a => a.id === subAccountId) : null;
    const targetBank = channel === 'bankAccounts' && subAccountId ? bankAccountsList.find(a => a.id === subAccountId) : null;

    if (targetWallet) {
      const wBal = Number(targetWallet.balance) || 0;
      if (num > wBal) {
        showToast(`الرصيد المتاح في (${targetWallet.label}) هو (${formatCurrency(wBal)}) أقل من المبلغ المطلوب سحبه`, 'error');
        return false;
      }
    } else if (targetInsta) {
      const aBal = Number(targetInsta.balance) || 0;
      if (num > aBal) {
        showToast(`الرصيد المتاح في (${targetInsta.accountName}) هو (${formatCurrency(aBal)}) أقل من المبلغ المطلوب سحبه`, 'error');
        return false;
      }
    } else if (targetBank) {
      const bBal = Number(targetBank.balance) || 0;
      if (num > bBal) {
        showToast(`الرصيد المتاح في (${targetBank.accountName}) هو (${formatCurrency(bBal)}) أقل من المبلغ المطلوب سحبه`, 'error');
        return false;
      }
    } else {
      const curBal = Number(treasury[channel]) || 0;
      if (num > curBal) {
        showToast(`الرصيد المتاح (${formatCurrency(curBal)}) أقل من المبلغ المطلوب سحبه`, 'error');
        return false;
      }
    }

    if (!claimUniqueOperation('treasury_withdraw', [channel, num, subAccountId || ''])) {
      return false;
    }

    if (targetWallet) {
      setShopWallets(prev => prev.map(w =>
        w.id === targetWallet.id ? { ...w, balance: Math.max(0, (Number(w.balance) || 0) - num) } : w
      ));
    }
    if (targetInsta) {
      setInstapayAccounts(prev => prev.map(a =>
        a.id === targetInsta.id ? { ...a, balance: Math.max(0, (Number(a.balance) || 0) - num) } : a
      ));
    }
    if (targetBank) {
      setBankAccountsList(prev => prev.map(a =>
        a.id === targetBank.id ? { ...a, balance: Math.max(0, (Number(a.balance) || 0) - num) } : a
      ));
    }

    const channelNames = {
      drawerCash: 'كاش الدرج',
      vodafoneCash: 'فودافون كاش',
      instapay: 'إنستاباي',
      bankAccounts: 'الحسابات البنكية'
    };

    const srcLabel = targetInsta
      ? `${channelNames[channel]} (${targetInsta.accountName})`
      : targetBank
      ? `${channelNames[channel]} (${targetBank.accountName})`
      : targetWallet
      ? `${channelNames[channel]} (${targetWallet.label})`
      : (channelNames[channel] || channel);

    const newHistoryRecord = {
      id: `mov-${Date.now()}`,
      date: new Date().toISOString(),
      type: 'withdraw',
      channel,
      amount: num,
      notes: notes.trim() || `سحب مسحوبات خاصة من ${srcLabel}`
    };

    setTreasury(prev => ({
      ...prev,
      [channel]: Math.max(0, (Number(prev[channel]) || 0) - num),
      lastUpdated: new Date().toISOString(),
      history: [newHistoryRecord, ...(prev.history || [])]
    }));

    showToast(`تم سحب ${formatCurrency(num)} من ${srcLabel} بنجاح`, 'info');
    return true;
  };

  // Reconcile treasury total with sum of linked sub-accounts (خطوط فودافون كاش / حسابات إنستاباي)
  const syncTreasuryWithSubAccounts = (channel) => {
    if (!requirePermission('allowManageWalletsAndTreasury')) return false;
    if (channel === 'vodafoneCash') {
      const sum = shopWallets.reduce((acc, w) => acc + (Number(w.balance) || 0), 0);
      return updateTreasuryBalance('vodafoneCash', sum, 'مزامنة إجمالي فودافون كاش مع أرصدة الخطوط الفعلية');
    }
    if (channel === 'instapay') {
      const sum = instapayAccounts.reduce((acc, a) => acc + (Number(a.balance) || 0), 0);
      return updateTreasuryBalance('instapay', sum, 'مزامنة إجمالي إنستاباي مع أرصدة الحسابات الفعلية');
    }
    if (channel === 'bankAccounts') {
      const sum = bankAccountsList.reduce((acc, a) => acc + (Number(a.balance) || 0), 0);
      return updateTreasuryBalance('bankAccounts', sum, 'مزامنة إجمالي الحسابات البنكية مع أرصدة الحسابات الفعلية');
    }
    return false;
  };

  // ==========================================
  // DAILY AUDIT & END-OF-DAY CLOSING (جرد نهاية اليوم وإقفال اليومية وبدء يوم جديد)
  // ==========================================

  const recordDailyAudit = ({
    date = null,
    auditorName = '',
    notes = '',
    systemBalances,
    actualBalances,
    variances,
    daySummary,
    status = 'matched'
  }) => {
    if (!requirePermission('allowDailyAudit')) return null;
    const auditDate = date ? new Date(date) : new Date();
    const dateOnly = getLocalDateString(auditDate);
    const timeStr = formatTimeArabic(auditDate);
    
    const newAudit = {
      id: `audit-${Date.now()}`,
      date: auditDate.toISOString(),
      dateOnly,
      time: timeStr,
      auditorName: auditorName.trim() || activeActorName,
      performedBy: auditorName.trim() || activeActorName,
      performedById: actorMetaRef.current.performedById,
      actorRole: actorMetaRef.current.actorRole,
      notes: notes.trim(),
      status, // 'matched' | 'surplus' | 'deficit'
      systemBalances,
      actualBalances,
      variances,
      daySummary,
      createdAt: new Date().toISOString()
    };

    // 1. Update treasury actual balances to start the new day with counted cash
    if (actualBalances) {
      setTreasury(prev => {
        const next = { ...prev };
        const newHistory = [...(prev.history || [])];

        const channels = ['drawerCash', 'vodafoneCash', 'instapay', 'bankAccounts'];
        const channelNames = {
          drawerCash: 'كاش الدرج والخزينة',
          vodafoneCash: 'فودافون كاش ومحافظ المحمول',
          instapay: 'إنستاباي',
          bankAccounts: 'الحسابات البنكية'
        };

        channels.forEach(ch => {
          if (actualBalances[ch] !== undefined && actualBalances[ch] !== null) {
            const act = Number(actualBalances[ch]) || 0;
            const sys = Number(systemBalances?.[ch]) || Number(prev[ch]) || 0;
            const diff = act - sys;

            next[ch] = act;

            if (diff !== 0) {
              newHistory.unshift({
                id: `mov-${Date.now()}-audit-${ch}`,
                date: auditDate.toISOString(),
                type: 'daily_closing_audit',
                channel: ch,
                oldBalance: sys,
                newBalance: act,
                amount: Math.abs(diff),
                isIncrease: diff > 0,
                notes: `تسوية جرد نهاية اليومية: ${channelNames[ch]} (فرق الجرد: ${diff > 0 ? '+' : ''}${formatCurrency(diff)})`
              });
            }
          }
        });

        next.history = newHistory;
        next.lastUpdated = auditDate.toISOString();
        return next;
      });
    }

    // 2. Update shop wallets actual balances if provided in audit
    if (actualBalances?.shopWallets && Array.isArray(actualBalances.shopWallets)) {
      setShopWallets(prev => prev.map(w => {
        const counted = actualBalances.shopWallets.find(sw => sw.id === w.id);
        if (counted && counted.balance !== undefined) {
          return { ...w, balance: Number(counted.balance) || 0 };
        }
        return w;
      }));
    }

    // 3. Update instapay accounts actual balances if provided in audit
    if (actualBalances?.instapayAccounts && Array.isArray(actualBalances.instapayAccounts)) {
      setInstapayAccounts(prev => prev.map(a => {
        const counted = actualBalances.instapayAccounts.find(ia => ia.id === a.id);
        if (counted && counted.balance !== undefined) {
          return { ...a, balance: Number(counted.balance) || 0 };
        }
        return a;
      }));
    }

    // 4. Save audit log
    setDailyAudits(prev => [newAudit, ...(Array.isArray(prev) ? prev : [])]);

    showToast(
      status === 'matched' 
        ? 'تم اعتماد جرد اليومية بنجاح ومطابقة كافة الأرصدة لبدء يوم جديد!' 
        : `تم اعتماد جرد اليومية وتسوية الأرصدة (${status === 'deficit' ? 'يوجد عجز' : 'توجد زيادة'}) وبدء يوم جديد بنجاح!`,
      status === 'deficit' ? 'warning' : 'success'
    );

    triggerConfetti();
    return newAudit;
  };

  const deleteDailyAudit = (auditId) => {
    if (!requirePermission('allowDelete')) return false;
    setDailyAudits(prev => prev.filter(a => a.id !== auditId));
    showToast('تم حذف سجل الجرد بنجاح', 'info');
  };

  // ==========================================
  // DAILY OPENING CAPITAL & BALANCES (رصيد بداية اليومية والافتتاح)
  // ==========================================
  const recordDailyOpeningBalance = ({
    date = null,
    recordedBy = 'محمود الأعصر (صاحب المحل)',
    drawerCash = 0,
    vodafoneCash = 0,
    instapay = 0,
    bankAccounts = 0,
    shopWallets: inputWallets = [],
    instapayAccounts: inputInstapay = [],
    notes = '',
    applyToLive = true
  }) => {
    if (!requirePermission('allowDailyAudit')) return null;
    const targetDate = date ? new Date(date) : new Date();
    const dateOnly = getLocalDateString(targetDate);
    const nowIso = new Date().toISOString();

    const dCash = Number(drawerCash) || 0;
    const vCash = Number(vodafoneCash) || 0;
    const iCash = Number(instapay) || 0;
    const bCash = Number(bankAccounts) || 0;
    const totalOpeningCash = dCash + vCash + iCash + bCash;

    const newOpening = {
      id: `open-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      date: targetDate.toISOString(),
      dateOnly,
      recordedAt: nowIso,
      recordedBy,
      drawerCash: dCash,
      vodafoneCash: vCash,
      instapay: iCash,
      bankAccounts: bCash,
      totalOpeningCash,
      shopWallets: Array.isArray(inputWallets) ? inputWallets : [],
      instapayAccounts: Array.isArray(inputInstapay) ? inputInstapay : [],
      notes: notes || '',
      applyToLive: Boolean(applyToLive)
    };

    setDailyOpeningBalances(prev => {
      const filtered = prev.filter(o => o.dateOnly !== dateOnly);
      return [newOpening, ...filtered];
    });

    if (applyToLive) {
      setTreasury(prev => ({
        ...prev,
        drawerCash: dCash,
        vodafoneCash: vCash,
        instapay: iCash,
        bankAccounts: bCash,
        history: [
          {
            id: `th-${Date.now()}`,
            date: nowIso,
            type: 'adjust',
            amount: totalOpeningCash,
            account: 'all',
            description: `تثبيت رصيد بداية اليومية والافتتاح (${dateOnly})`,
            performedBy: recordedBy
          },
          ...(prev.history || [])
        ]
      }));

      if (Array.isArray(inputWallets) && inputWallets.length > 0) {
        setShopWallets(prev => prev.map(sw => {
          const matched = inputWallets.find(iw => iw.id === sw.id);
          if (matched && matched.balance !== undefined) {
            return { ...sw, balance: Number(matched.balance) || 0 };
          }
          return sw;
        }));
      }

      if (Array.isArray(inputInstapay) && inputInstapay.length > 0) {
        setInstapayAccounts(prev => prev.map(acc => {
          const matched = inputInstapay.find(ia => ia.id === acc.id);
          if (matched && matched.balance !== undefined) {
            return { ...acc, balance: Number(matched.balance) || 0 };
          }
          return acc;
        }));
      }
    }

    showToast(`تم تسجيل وتثبيت رصيد بداية اليومية (${dateOnly}) بإجمالي ${totalOpeningCash.toLocaleString()} ج.م`);
    triggerConfetti();
    return newOpening;
  };

  const deleteDailyOpeningBalance = (openingId) => {
    if (!requirePermission('allowDelete')) return false;
    setDailyOpeningBalances(prev => prev.filter(o => o.id !== openingId));
    showToast('تم حذف رصيد بداية اليومية بنجاح', 'info');
  };

  const getOpeningBalanceForDate = (dateOnly) => {
    if (!dateOnly) return null;
    const direct = dailyOpeningBalances.find(o => o.dateOnly === dateOnly);
    if (direct) return direct;
    
    // Check previous day's audit
    const prevAudit = dailyAudits.find(a => {
      const aDate = new Date(a.dateOnly || a.date);
      const targetDate = new Date(dateOnly);
      const diff = Math.round((targetDate - aDate) / (1000 * 60 * 60 * 24));
      return diff === 1;
    });

    if (prevAudit && prevAudit.actualBalances) {
      return {
        id: `open-from-prev-${dateOnly}`,
        dateOnly,
        isDerivedFromAudit: true,
        drawerCash: prevAudit.actualBalances.drawerCash || 0,
        vodafoneCash: prevAudit.actualBalances.vodafoneCash || 0,
        instapay: prevAudit.actualBalances.instapay || 0,
        bankAccounts: prevAudit.actualBalances.bankAccounts || 0,
        totalOpeningCash: prevAudit.actualTotal || 0,
        shopWallets: prevAudit.shopWallets || [],
        instapayAccounts: prevAudit.instapayAccounts || [],
        notes: `منقول تلقائياً من جرد إقفال اليوم السابق (${prevAudit.dateOnly})`
      };
    }
    return null;
  };

  const getClosingAuditForDate = (dateOnly) => {
    if (!dateOnly) return null;
    return dailyAudits.find(a => a.dateOnly === dateOnly || a.date?.startsWith(dateOnly)) || null;
  };

  // Clear all data
  const handleClearAll = () => {
    if (!requirePermission('allowBackupAndCloud')) return false;
    const empty = storage.clearAll();
    setClients(empty.clients);
    setTransactionsRaw(empty.transactions);
    setInventory(empty.inventory);
    setTrash(empty.trash);
    setShopWallets([]);
    setInstapayAccounts([]);
    setBankAccountsList([]);
    setInstantBalanceAccounts([]);
    setClientArchivesRaw([]);
    setPurchasesRaw([]);
    setSalesInvoices([]);
    setTreasuryRaw(empty.treasury || { drawerCash: 0, vodafoneCash: 0, instapay: 0, bankAccounts: 0, history: [] });
    setDailyAuditsRaw([]);
    setDailyOpeningBalances([]);
    setSuppliersRaw([]);
    setInboundArchive([]);
    setInboundSession(storage.getDefaultInboundSession());
    showToast('تم مسح جميع البيانات بنجاح', 'info');
  };

  // Export data
  const handleExport = () => {
    if (!requirePermission('allowBackupAndCloud')) return false;
    storage.exportFullBackup(
      clients,
      transactions,
      inventory,
      trash,
      shopWallets,
      clientArchives,
      purchases,
      treasury,
      instapayAccounts,
      dailyAudits,
      dailyOpeningBalances,
      suppliers,
      instantBalanceAccounts,
      {
        inboundArchive,
        inboundSession,
        securitySettings: securityConfig,
        dismissedArchiveIds: Array.from(dismissedArchiveIds || []),
        bankAccountsList,
        salesInvoices
      }
    );
    showToast('تم تصدير النسخة الاحتياطية بنجاح');
  };

  // Import data
  const handleImport = (backupData) => {
    if (!requirePermission('allowBackupAndCloud')) return false;
    if (!backupData || !Array.isArray(backupData.clients) || !Array.isArray(backupData.transactions)) {
      showToast('ملف النسخة الاحتياطية غير صالح', 'error');
      return false;
    }
    setClients(backupData.clients);
    setTransactionsRaw(backupData.transactions);
    if (Array.isArray(backupData.inventory)) {
      setInventory(backupData.inventory);
    }
    if (Array.isArray(backupData.shopWallets)) {
      setShopWallets(backupData.shopWallets);
    }
    if (Array.isArray(backupData.instapayAccounts)) {
      setInstapayAccounts(backupData.instapayAccounts);
    }
    if (Array.isArray(backupData.bankAccountsList)) {
      setBankAccountsList(backupData.bankAccountsList);
    }
    if (Array.isArray(backupData.instantBalanceAccounts)) {
      setInstantBalanceAccounts(backupData.instantBalanceAccounts);
    }
    if (Array.isArray(backupData.purchases)) {
      setPurchasesRaw(backupData.purchases);
    }
    if (Array.isArray(backupData.salesInvoices)) {
      setSalesInvoices(backupData.salesInvoices);
    }
    if (backupData.treasury && typeof backupData.treasury === 'object') {
      setTreasuryRaw(backupData.treasury);
    }
    if (Array.isArray(backupData.dailyAudits)) {
      setDailyAuditsRaw(backupData.dailyAudits);
    }
    if (Array.isArray(backupData.dailyOpeningBalances)) {
      setDailyOpeningBalances(backupData.dailyOpeningBalances);
    }
    if (backupData.trash && typeof backupData.trash === 'object') {
      setTrash(backupData.trash);
    }
    if (Array.isArray(backupData.clientArchives)) {
      setClientArchivesRaw(backupData.clientArchives);
    }
    if (Array.isArray(backupData.dismissedArchiveIds)) {
      setDismissedArchiveIds(new Set(backupData.dismissedArchiveIds));
      storage.saveDismissedArchiveIds(backupData.dismissedArchiveIds);
    }
    if (Array.isArray(backupData.suppliers)) {
      setSuppliersRaw(backupData.suppliers);
    }
    if (Array.isArray(backupData.inboundArchive)) {
      setInboundArchive(backupData.inboundArchive);
    }
    if (backupData.inboundSession && typeof backupData.inboundSession === 'object') {
      setInboundSession(backupData.inboundSession);
    }
    if (backupData.securitySettings && typeof backupData.securitySettings === 'object') {
      setSecurityConfig(sanitizeSecurityConfig(backupData.securitySettings));
    }
    showToast('تم استيراد البيانات بنجاح');
    return true;
  };

  // ==========================================
  // TRASH & RECYCLE BIN ACTIONS (سلة المحذوفات)
  // ==========================================
  
  const restoreWallet = (walletId) => {
    const wallet = trash.wallets?.find(w => w.id === walletId);
    if (!wallet) return false;

    const { clientId, clientName, deletedAt, ...cleanWallet } = wallet;

    // If it's a shop line, enforce strict shop uniqueness before removing from trash
    if (wallet.isShopWallet) {
      const dupShop = findShopDuplicateWallet(shopWallets, wallet.phoneNumber);
      if (dupShop) {
        showToast(`⚠️ تعذر استعادة الخط (${wallet.phoneNumber}) لأنه مسجل بالفعل في خط المحل "${dupShop.label}"!`, 'error');
        return false;
      }
      setTrash(prev => ({
        ...prev,
        wallets: (prev.wallets || []).filter(w => w.id !== walletId)
      }));
      setShopWallets(prev => [cleanWallet, ...prev]);
      const bal = Number(cleanWallet.balance) || 0;
      if (bal > 0) {
        setTreasury(prev => ({
          ...prev,
          vodafoneCash: (Number(prev.vodafoneCash) || 0) + bal,
          lastUpdated: new Date().toISOString()
        }));
      }
      triggerConfetti();
      showToast(`تمت استعادة خط المحل ${wallet.phoneNumber} بنجاح!`, 'success');
      return true;
    }

    const existingClient = clients.find(c => c.id === clientId);
    if (existingClient) {
      const cleanRestorePhone = cleanEgyptianPhone(cleanWallet.phoneNumber);
      const refWallet = (cleanWallet.shiftId || cleanWallet.shiftBusinessDate || cleanWallet.createdAt)
        ? cleanWallet
        : null;
      const sameShiftDup = (existingClient.wallets || []).find(
        w =>
          cleanEgyptianPhone(w.phoneNumber) === cleanRestorePhone &&
          isWalletInSameClientShift(w, existingClient, refWallet)
      );
      if (sameShiftDup) {
        showToast(`⚠️ تعذر استعادة الرقم (${cleanRestorePhone}) لأنه موجود بالفعل للعميل "${existingClient.name}" في نفس اليومية!`, 'error');
        return false;
      }
    }

    setTrash(prev => ({
      ...prev,
      wallets: (prev.wallets || []).filter(w => w.id !== walletId)
    }));

    const clientExists = Boolean(existingClient);
    if (clientExists) {
      setClients(prev => {
        const next = prev.map(c => {
          if (c.id === clientId) {
            return {
              ...c,
              wallets: [...(c.wallets || []), cleanWallet]
            };
          }
          return c;
        });
        const updated = next.find(c => c.id === clientId);
        if (updated) realtime.saveClient(updated);
        return next;
      });
    } else {
      const trashedClient = trash.clients?.find(c => c.id === clientId);
      let clientToRestore;
      if (trashedClient) {
        const { deletedAt: dAt, ...cData } = trashedClient;
        clientToRestore = {
          ...cData,
          wallets: [...(cData.wallets || []).filter(w => w.id !== cleanWallet.id), cleanWallet]
        };
        setTrash(prev => ({
          ...prev,
          clients: (prev.clients || []).filter(c => c.id !== clientId)
        }));
      } else {
        clientToRestore = {
          id: clientId || `client-${Date.now()}`,
          name: clientName || 'عميل مستعاد',
          notes: 'تمت استعادة العميل تلقائياً مع المحفظة',
          createdAt: new Date().toISOString(),
          wallets: [cleanWallet]
        };
      }
      setClients(prev => normalizePinnedClientsOrder([clientToRestore, ...prev]));
      realtime.saveClient(clientToRestore);
    }

    triggerConfetti();
    showToast(`تمت استعادة الرقم ${wallet.phoneNumber} بنجاح!`, 'success');
    return true;
  };

  const restoreClient = (clientId) => {
    const client = trash.clients?.find(c => c.id === clientId);
    if (!client) return false;

    setTrash(prev => ({
      ...prev,
      clients: (prev.clients || []).filter(c => c.id !== clientId)
    }));

    const { deletedAt, ...cleanClient } = client;
    setClients(prev => normalizePinnedClientsOrder([cleanClient, ...prev]));
    realtime.saveClient(cleanClient);

    triggerConfetti();
    showToast(`تمت استعادة العميل "${client.name}" بكافة محافظه بنجاح!`, 'success');
    return true;
  };

  const restoreProduct = (productId) => {
    const product = trash.products?.find(p => p.id === productId);
    if (!product) return false;

    setTrash(prev => ({
      ...prev,
      products: (prev.products || []).filter(p => p.id !== productId)
    }));

    const { deletedAt, ...cleanProduct } = product;
    setInventory(prev => [cleanProduct, ...prev]);
    realtime.saveProduct(cleanProduct);

    triggerConfetti();
    showToast(`تمت استعادة الصنف "${product.name}" إلى المخزون بنجاح!`, 'success');
    return true;
  };

  const permanentlyDeleteWallet = (walletId) => {
    if (!requirePermission('allowDelete')) return false;
    setTrash(prev => ({
      ...prev,
      wallets: (prev.wallets || []).filter(w => w.id !== walletId)
    }));
    showToast('تم حذف الرقم نهائياً من سلة المحذوفات', 'info');
  };

  const permanentlyDeleteClient = (clientId) => {
    if (!requirePermission('allowDelete')) return false;
    setTrash(prev => ({
      ...prev,
      clients: (prev.clients || []).filter(c => c.id !== clientId)
    }));
    showToast('تم حذف العميل نهائياً من سلة المحذوفات', 'info');
  };

  const permanentlyDeleteProduct = (productId) => {
    if (!requirePermission('allowDelete')) return false;
    setTrash(prev => ({
      ...prev,
      products: (prev.products || []).filter(p => p.id !== productId)
    }));
    showToast('تم حذف الصنف نهائياً من سلة المحذوفات', 'info');
  };

  const emptyTrash = (type = 'all') => {
    if (!requirePermission('allowDelete')) return false;
    if (type === 'wallets') {
      setTrash(prev => ({ ...prev, wallets: [], clients: [] }));
    } else if (type === 'products') {
      setTrash(prev => ({ ...prev, products: [] }));
    } else {
      setTrash({ wallets: [], clients: [], products: [] });
    }
    showToast('تم تفريغ سلة المحذوفات بنجاح', 'info');
  };

  const walletsTrashCount = (trash.wallets?.length || 0) + (trash.clients?.length || 0);
  const productsTrashCount = (trash.products?.length || 0);
  const totalTrashCount = walletsTrashCount + productsTrashCount;

  // Global calculations
  const totalClientsCount = clients.length;
  const totalWalletsCount = clients.reduce((acc, c) => acc + (c.wallets?.length || 0), 0);
  
  // Total limits and remaining across all wallets
  let globalTotalLimit = 0;
  let globalRemainingLimit = 0;
  let globalTransferredAllTime = 0;

  clients.forEach(c => {
    (c.wallets || []).forEach(w => {
      const stats = calculateWalletStats(w, transactions);
      globalTotalLimit += stats.totalLimit;
      globalRemainingLimit += stats.remainingLimit;
      globalTransferredAllTime += stats.totalTransfersOut;
    });
  });

  // Today's summary
  const todayStr = getTodayString();
  const todayTransactions = transactions.filter(t => t.dateOnly === todayStr);
  const todayTotalAmount = todayTransactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const todayTotalFees = todayTransactions.reduce((sum, t) => sum + (Number(t.fee) || 0), 0);

  // Selected date transactions
  const selectedDateTransactions = transactions.filter(t => t.dateOnly === selectedDate);
  const selectedDateTotalAmount = selectedDateTransactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const selectedDateTotalFees = selectedDateTransactions.reduce((sum, t) => sum + (Number(t.fee) || 0), 0);

  // Inventory Metrics & Alerts
  const lowStockProducts = inventory.filter(p => p.totalQuantity < (p.minStockAlert !== undefined ? p.minStockAlert : 5));
  const lowStockProductsCount = lowStockProducts.length;
  const outOfStockCount = inventory.filter(p => p.totalQuantity === 0).length;
  const totalInventoryUnits = inventory.reduce((sum, p) => sum + (Number(p.totalQuantity) || 0), 0);
  const totalInventoryCost = inventory.reduce((sum, p) => sum + ((Number(p.costPrice) || 0) * (Number(p.totalQuantity) || 0)), 0);
  const totalInventorySaleValue = inventory.reduce((sum, p) => sum + ((Number(p.salePrice) || 0) * (Number(p.totalQuantity) || 0)), 0);
  const totalPhonesCount = inventory.filter(p => p.category === 'phones').length;
  const totalAccessoriesCount = inventory.filter(p => p.category !== 'phones').length;

  // Purchases Metrics & KPIs
  const currentMonthKey = getCurrentMonthKey();
  const todayPurchases = purchases.filter(p => {
    const pDate = p.date ? getLocalDateString(p.date) : '';
    return pDate === todayStr;
  });
  const todayPurchasesAmount = todayPurchases.reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);

  const monthPurchases = purchases.filter(p => {
    const pDate = p.date ? getLocalDateString(p.date) : '';
    return pDate.startsWith(currentMonthKey);
  });
  const monthPurchasesAmount = monthPurchases.reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);

  const totalPurchasesAmount = purchases.reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
  const { purchaseSupplierDebt, transferSupplierDebt, totalSupplierDebt } = useMemo(
    () => computeTotalSupplierDebt(suppliers, purchases),
    [suppliers, purchases]
  );
  const inventoryPurchasesTotal = purchases.filter(p => p.type === 'inventory_goods').reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
  const generalExpensesTotal = purchases.filter(p => p.type === 'general_expense').reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
  const cashLiquidityPurchasesTotal = purchases.filter(p => p.type === 'cash_liquidity').reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
  const instantLiquidityPurchasesTotal = purchases.filter(p => p.type === 'instant_liquidity').reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
  const instapayLiquidityPurchasesTotal = purchases.filter(p => p.type === 'instapay_liquidity').reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);

  const uniqueSuppliers = useMemo(() => {
    const set = new Set();
    purchases.forEach(p => {
      if (p.supplierName && (p.type === 'inventory_goods' || p.type === 'cash_liquidity' || p.type === 'instant_liquidity' || p.type === 'instapay_liquidity')) set.add(p.supplierName.trim());
    });
    return Array.from(set);
  }, [purchases]);

  // Capital & Treasury Calculations
  const totalInstantBalance = (instantBalanceAccounts || []).reduce(
    (sum, a) => sum + getInstantAccountTotalBalance(a),
    0
  );

  const totalLiquidCash = (Number(treasury.drawerCash) || 0) +
                          (Number(treasury.vodafoneCash) || 0) +
                          (Number(treasury.instapay) || 0) +
                          (Number(treasury.bankAccounts) || 0) +
                          totalInstantBalance;

  const clientsTotalReceivables = useMemo(() => {
    return (clients || []).reduce((sum, client) => {
      const ledger = resolveClientLedgerSnapshot(client, transactions, {
        defaultClientType: 'مدين',
        useLocalFallback: true
      });
      return sum + (Number(ledger.remainingDebt) || 0);
    }, 0);
  }, [clients, transactions]);

  const totalCapitalNetWorth = totalLiquidCash + totalInventoryCost + clientsTotalReceivables - totalSupplierDebt;

  // ===================== SUPPLIERS CRUD =====================
  const addSupplier = (supplierData) => {
    if (!requirePermission('allowPurchasesAndSuppliers')) return null;
    const cleanPhone = supplierData.phone ? cleanEgyptianPhone(supplierData.phone) : '';
    const cleanWhatsapp = supplierData.whatsappPhone
      ? cleanEgyptianPhone(supplierData.whatsappPhone)
      : cleanPhone;
    const defaultCommissionMode = supplierData.defaultCommissionMode || 'none';
    const defaultCommissionFactor = defaultCommissionMode === 'none'
      ? '1'
      : String(supplierData.defaultCommissionFactor || '0.995');
    const newSupplier = {
      id: `supplier-${Date.now()}`,
      name: (supplierData.name || '').trim(),
      phone: cleanPhone,
      whatsappPhone: cleanWhatsapp,
      notes: (supplierData.notes || '').trim(),
      defaultCommissionMode,
      defaultCommissionFactor,
      createdAt: new Date().toISOString(),
      transfers: [],
      payments: []
    };
    setSuppliers(prev => [newSupplier, ...prev]);
    triggerConfetti();
    showToast(`تمت إضافة المورد "${newSupplier.name}" بنجاح`, 'success');
    return newSupplier;
  };

  const updateSupplier = (supplierId, updatedFields, options = {}) => {
    if (!options?.internal && !requirePermission('allowEdit')) return false;
    setSuppliers(prev =>
      prev.map(s => (s.id === supplierId ? { ...s, ...updatedFields } : s))
    );
    if (!options?.silentToast) {
      showToast('تم تحديث بيانات المورد بنجاح', 'success');
    }
    return true;
  };

  const startSupplierDailyShift = (supplierId) => {
    if (!requirePermission('allowPurchasesAndSuppliers', 'بدء يومية المورد')) return null;
    const targetSupplier = suppliers.find(s => s.id === supplierId);
    if (!targetSupplier) return null;
    const nextShift = createDailyShiftSession(supplierId, 'sshift', new Date(), targetSupplier.dailyClosings || []);
    updateSupplier(supplierId, { dailyShift: nextShift }, { internal: true, silentToast: true });
    showToast(`تم بدء ${nextShift.title} للمورد "${targetSupplier.name}" بتاريخ (${nextShift.businessDateLabel})`, 'success');
    return nextShift;
  };

  const closeSupplierDailyShift = (supplierId, summary = {}) => {
    if (!requirePermission('allowPurchasesAndSuppliers', 'تقفيل يومية المورد')) return null;
    const targetSupplier = suppliers.find(s => s.id === supplierId);
    if (!targetSupplier) return null;
    const activeShift = targetSupplier.dailyShift;
    if (!activeShift?.isActive) {
      showToast('لا توجد يومية مفتوحة حالياً لهذا المورد', 'info');
      return null;
    }

    const shiftOps = getSupplierShiftOperations({
      supplier: targetSupplier,
      purchases,
      activeShift
    });
    const opsSnapshot = compactShiftOpsSnapshot(
      Array.isArray(summary?.operationsSnapshot)
        ? summary.operationsSnapshot
        : shiftOps.items
    );

    const closingNetBalance = Number(summary?.closingNetBalance) || 0;
    const { closedEntry, nextShiftState } = closeDailyShiftSession({
      activeShift,
      existingClosings: targetSupplier.dailyClosings || [],
      idPrefix: 'sdclose',
      closedBy: activeActorName,
      summary: {
        dayOperationsCount: summary?.dayOperationsCount !== undefined ? Number(summary.dayOperationsCount) || 0 : shiftOps.operationsCount,
        dayOperationsAmount: summary?.dayOperationsAmount !== undefined ? Number(summary.dayOperationsAmount) || 0 : shiftOps.operationsAmount,
        dayPaymentsAmount: summary?.dayPaymentsAmount !== undefined ? Number(summary.dayPaymentsAmount) || 0 : shiftOps.paymentsAmount,
        closingNetBalance,
        closingRemainingCreditor: Number(summary?.closingRemainingCreditor) || 0,
        closingDebtorBalance: Number(summary?.closingDebtorBalance) || 0,
        operationsSnapshot: opsSnapshot
      }
    });

    const nextClosings = boundEntityClosingsSize([closedEntry, ...(targetSupplier.dailyClosings || [])].slice(0, 90));
    updateSupplier(
      supplierId,
      { dailyShift: nextShiftState, dailyClosings: nextClosings },
      { internal: true, silentToast: true }
    );
    triggerConfetti();
    showToast(
      `تم تقفيل "${closedEntry.title}" للمورد "${targetSupplier.name}" لحساب يوم (${closedEntry.businessDateLabel})${closingNetBalance > 0 ? ` — المتبقي للمورد: ${formatCurrency(closingNetBalance)}` : ''}`,
      'success'
    );
    return closedEntry;
  };

  const renameSupplierDailyShiftOrClosing = (supplierId, targetId, newTitle, isOpen = false) => {
    if (!requirePermission('allowPurchasesAndSuppliers', 'تعديل اسم يومية المورد')) return false;
    const cleanTitle = String(newTitle || '').trim();
    if (!cleanTitle) {
      showToast('يرجى كتابة اسم صحيح لليومية', 'error');
      return false;
    }
    const targetSupplier = suppliers.find(s => s.id === supplierId);
    if (!targetSupplier) return false;
    if (isOpen && targetSupplier.dailyShift?.isActive) {
      updateSupplier(
        supplierId,
        { dailyShift: { ...targetSupplier.dailyShift, title: cleanTitle } },
        { internal: true, silentToast: true }
      );
      showToast(`تم تعديل اسم اليومية إلى "${cleanTitle}"`, 'success');
      return true;
    }
    const nextClosings = (targetSupplier.dailyClosings || []).map(c =>
      c.id === targetId || c.shiftId === targetId ? { ...c, title: cleanTitle } : c
    );
    updateSupplier(supplierId, { dailyClosings: nextClosings }, { internal: true, silentToast: true });
    showToast(`تم تعديل اسم اليومية إلى "${cleanTitle}"`, 'success');
    return true;
  };

  const reopenSupplierDailyShift = (supplierId, closingId) => {
    if (!requirePermission('allowReopenAndMoveShifts', 'إعادة فتح يومية المورد')) return null;
    const targetSupplier = suppliers.find(s => s.id === supplierId);
    if (!targetSupplier) return null;
    if (targetSupplier.dailyShift?.isActive) {
      showToast(
        `يوجد "${targetSupplier.dailyShift.title || 'يومية مفتوحة'}" حالياً للمورد "${targetSupplier.name}" — قم بتقفيلها أولاً قبل إعادة فتح يومية أخرى`,
        'warning'
      );
      return null;
    }
    const targetClosing = (targetSupplier.dailyClosings || []).find(
      c => c.id === closingId || c.shiftId === closingId
    );
    if (!targetClosing) {
      showToast('لم يتم العثور على اليومية المطلوب فتحها', 'error');
      return null;
    }

    const reopenedShift = reopenClosedDailyShiftSession(supplierId, targetClosing, 'sshift', new Date());
    if (!reopenedShift) return null;

    const remainingClosings = (targetSupplier.dailyClosings || []).filter(
      c => c.id !== targetClosing.id && (!targetClosing.shiftId || c.shiftId !== targetClosing.shiftId)
    );

    updateSupplier(
      supplierId,
      { dailyShift: reopenedShift, dailyClosings: remainingClosings },
      { internal: true, silentToast: true }
    );
    showToast(
      `تم إعادة فتح "${reopenedShift.title}" (${reopenedShift.businessDateLabel}) للمورد "${targetSupplier.name}"`,
      'success'
    );
    return reopenedShift;
  };

  const moveSupplierClosedDailyShift = (supplierId, closingId, targetDateKey) => {
    if (!requirePermission('allowReopenAndMoveShifts', 'نقل تاريخ يومية المورد')) return null;
    const targetSupplier = suppliers.find(s => s.id === supplierId);
    if (!targetSupplier) {
      showToast('لم يتم العثور على المورد', 'error');
      return null;
    }
    const result = applyMoveSupplierClosedShift({
      supplier: targetSupplier,
      purchases,
      closingId,
      targetDateKey
    });
    if (!result.ok) {
      showToast(result.error || 'تعذر نقل يومية المورد إلى هذا التاريخ', 'error');
      return null;
    }

    updateSupplier(
      supplierId,
      {
        transfers: result.updatedSupplier.transfers,
        payments: result.updatedSupplier.payments,
        dailyClosings: result.updatedSupplier.dailyClosings
      },
      { internal: true, silentToast: true }
    );
    const updatedPurchasesById = new Map(
      (result.updatedPurchasesList || []).filter(p => p?.id).map(p => [p.id, p])
    );
    if (updatedPurchasesById.size > 0) {
      setPurchases(prev => prev.map(p => (p?.id && updatedPurchasesById.has(p.id) ? updatedPurchasesById.get(p.id) : p)));
    }

    showToast(
      `تم نقل "${result.movedClosing.title}" للمورد "${targetSupplier.name}" إلى يوم (${result.movedClosing.businessDateLabel}) بكامل تفاصيلها`,
      'success'
    );
    return result.movedClosing;
  };

  const deleteSupplierDailyShift = (supplierId, targetId, isOpen = false) => {
    if (!requirePermission('allowDelete', 'حذف اليومية')) return null;
    const targetSupplier = suppliers.find(s => s.id === supplierId);
    if (!targetSupplier) {
      showToast('لم يتم العثور على المورد', 'error');
      return null;
    }
    const result = applyDeleteSupplierDailyShift({
      supplier: targetSupplier,
      purchases,
      targetId,
      isOpen
    });
    if (!result.ok) {
      showToast(result.error || 'تعذر حذف يومية المورد', 'error');
      return null;
    }

    const nowIso = new Date().toISOString();
    const {
      shopWalletDeltas,
      instapayDeltas,
      instantDeltas,
      treasuryDeltas,
      newTreasuryHistory,
      txIdsToRemove,
      addShopDelta,
      addInstapayDelta,
      addInstantDelta,
      addTreasuryDelta
    } = createBalanceDeltaAccumulator();

    const deletedTransferIds = new Set();
    const rechargesToRemoveFromArchives = [];
    const actionLabel = `حذف ${result.deletedMeta.title} للمورد (${targetSupplier.name})`;

    // 1. Reverse deleted supplier transfers & any linked client transactions
    for (const tr of result.deletedTransfers || []) {
      if (!tr) continue;
      deletedTransferIds.add(tr.id);
      autoLinkedSupplierTransfersRef.current.add(tr.id);

      if (!tr.purchaseId && (tr.paymentStatus === 'paid' || tr.paymentStatus === 'partial')) {
        const refundAmt = tr.supplierPayRawAmount != null
          ? Number(tr.supplierPayRawAmount)
          : tr.supplierPaidAmount != null
          ? Number(tr.supplierPaidAmount)
          : (tr.paymentStatus === 'paid' ? (Number(tr.amount) || 0) : 0);

        if (refundAmt > 0) {
          const supChannel = methodToTreasuryKeyMap[tr.supplierPayMethod || 'cash'] || 'drawerCash';
          if (supChannel === 'vodafoneCash' && tr.supplierPayWalletId) {
            addShopDelta(tr.supplierPayWalletId, refundAmt, 0);
            const matchingPurchasePayTx = transactions.find(t =>
              t.type === 'purchase_payment' &&
              t.walletId === tr.supplierPayWalletId &&
              Math.abs((Number(t.amount) || 0) - refundAmt) < 0.01 &&
              t.date === tr.date
            );
            if (matchingPurchasePayTx) txIdsToRemove.add(matchingPurchasePayTx.id);
          }
          if (supChannel === 'instapay' && tr.supplierPayInstapayAccountId) {
            addInstapayDelta(tr.supplierPayInstapayAccountId, refundAmt);
          }
          if (supChannel === 'instantBalance' && tr.supplierPayInstantBalanceAccountId) {
            addInstantDelta(tr.supplierPayInstantBalanceAccountId, refundAmt);
          }
          if (supChannel !== 'instantBalance') {
            addTreasuryDelta(supChannel, refundAmt);
          }
          newTreasuryHistory.push({
            id: `mov-${Date.now()}-revsup`,
            date: nowIso,
            type: 'supplier_payment_reversal',
            channel: supChannel,
            amount: refundAmt,
            isIncrease: true,
            notes: `${actionLabel} — استرداد سداد تحويل محذوف بقيمة ${formatCurrency(refundAmt)}`
          });
        }
      }

      const linkedClientTxs = transactions.filter(t => t.supplierTransferId === tr.id);
      for (const ltx of linkedClientTxs) {
        txIdsToRemove.add(ltx.id);
        if (ltx.type === 'recharge') {
          rechargesToRemoveFromArchives.push(ltx);
        }
      }
    }

    // 2. Reverse deleted supplier payments / collections
    for (const pm of result.deletedPayments || []) {
      if (!pm) continue;
      const revertAmt = Number(pm.rawAmount ?? pm.amount) || 0;
      const isCollection = Boolean(pm.isDebtorCollection);
      const ch = pm.paidChannel || methodToTreasuryKeyMap[pm.paymentMethod] || 'drawerCash';
      const deltaAmt = isCollection ? -revertAmt : revertAmt;

      if (pm.linkedTransactionId) {
        txIdsToRemove.add(pm.linkedTransactionId);
      }

      if (revertAmt > 0 && ch) {
        if (ch === 'vodafoneCash' && pm.shopWalletId) {
          addShopDelta(pm.shopWalletId, deltaAmt, 0);
        }
        if (ch === 'instapay' && pm.instapayAccountId) {
          addInstapayDelta(pm.instapayAccountId, deltaAmt);
        }
        if (ch === 'instantBalance' && pm.instantBalanceAccountId) {
          addInstantDelta(pm.instantBalanceAccountId, deltaAmt);
        }
        if (ch !== 'instantBalance') {
          addTreasuryDelta(ch, deltaAmt);
        }
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-revspay`,
          date: nowIso,
          type: 'supplier_payment_reversal',
          channel: ch,
          amount: revertAmt,
          isIncrease: !isCollection,
          notes: `${actionLabel} — عكس ${isCollection ? 'تحصيل من المورد' : 'سداد للمورد'} بقيمة ${formatCurrency(revertAmt)}`
        });
      }
    }

    // 3. Reverse deleted purchases and any individual removed purchase payments
    const revertPurchasePaymentEntry = (pay, invLabel = '') => {
      const amt = Number(pay.amount) || 0;
      const payCh = pay.channel || methodToTreasuryKeyMap[pay.method] || 'drawerCash';
      const revertAmt = payCh === 'instapay' && pay.totalDebited ? Number(pay.totalDebited) : amt;
      if (revertAmt <= 0) return;

      if (payCh === 'instapay' && pay.instapayAccountId) {
        addInstapayDelta(pay.instapayAccountId, revertAmt);
      }
      if (payCh === 'vodafoneCash' && pay.walletId) {
        addShopDelta(pay.walletId, revertAmt, 0);
      }
      if (payCh === 'instantBalance' && pay.instantBalanceAccountId) {
        addInstantDelta(pay.instantBalanceAccountId, revertAmt);
      }
      if (payCh !== 'instantBalance') {
        addTreasuryDelta(payCh, revertAmt);
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-refpur`,
          date: nowIso,
          type: 'purchase_reversal',
          channel: payCh,
          amount: revertAmt,
          isIncrease: true,
          notes: `${actionLabel} — استرداد مبالغ فاتورة (${invLabel || 'مشتريات'})`
        });
      }
    };

    const deletedPurchaseIds = new Set();
    for (const pur of result.deletedPurchases || []) {
      if (!pur) continue;
      deletedPurchaseIds.add(pur.id);
      if (pur.paidAmount > 0) {
        const channel = pur.paidChannel || methodToTreasuryKeyMap[pur.paymentMethod] || 'drawerCash';
        const paysList = Array.isArray(pur.payments) && pur.payments.length > 0
          ? pur.payments
          : [{
              amount: pur.paidAmount,
              channel,
              walletId: pur.paidFromWalletId || null,
              instapayAccountId: pur.paidFromInstapayAccountId || null,
              instantBalanceAccountId: pur.paidFromInstantBalanceAccountId || null
            }];
        paysList.forEach(pp => revertPurchasePaymentEntry(pp, pur.invoiceNumber));
      }
      if (pur.type === 'cash_liquidity' && pur.purchasedCashAmount > 0) {
        const cashAmt = Number(pur.purchasedCashAmount) || 0;
        const costAmt = Number(pur.totalAmount) || 0;
        if (pur.targetWalletId) {
          addShopDelta(pur.targetWalletId, -cashAmt, -costAmt);
        }
        addTreasuryDelta('vodafoneCash', -cashAmt);
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-revcash`,
          date: nowIso,
          type: 'cash_stock_out',
          channel: 'vodafoneCash',
          amount: cashAmt,
          isIncrease: false,
          notes: `${actionLabel} — إلغاء رصيد كاش المشترى (${pur.invoiceNumber})`
        });
      }
      if (pur.type === 'instant_liquidity' && pur.purchasedCashAmount > 0) {
        const cashAmt = Number(pur.purchasedCashAmount) || 0;
        if (pur.targetInstantAccountId) {
          addInstantDelta(pur.targetInstantAccountId, -cashAmt);
        }
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-revinst`,
          date: nowIso,
          type: 'instant_stock_out',
          channel: 'instantBalance',
          amount: cashAmt,
          isIncrease: false,
          notes: `${actionLabel} — إلغاء رصيد ${getInstantProvider(pur.instantProvider)?.label || 'فوري/أوباي/مصاري'} (${pur.invoiceNumber})`
        });
      }
      if (pur.type === 'instapay_liquidity' && pur.purchasedCashAmount > 0) {
        const cashAmt = Number(pur.purchasedCashAmount) || 0;
        if (pur.targetInstapayAccountId) {
          addInstapayDelta(pur.targetInstapayAccountId, -cashAmt);
        }
        addTreasuryDelta('instapay', -cashAmt);
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-revinsta`,
          date: nowIso,
          type: 'instapay_stock_out',
          channel: 'instapay',
          amount: cashAmt,
          isIncrease: false,
          notes: `${actionLabel} — إلغاء رصيد إنستاباي (${pur.invoiceNumber})`
        });
      }
    }

    for (const rpp of result.removedPurchasePayments || []) {
      revertPurchasePaymentEntry(rpp, 'دفعة فاتورة');
    }

    const uniqueHistory = newTreasuryHistory.map((h, i) => ({ ...h, id: `${h.id}-${i}` }));
    commitRechargeBalanceDeltas({
      shopWalletDeltas,
      instapayDeltas,
      instantDeltas,
      treasuryDeltas,
      newTreasuryHistory: uniqueHistory,
      nowIso
    });

    updateSupplier(
      supplierId,
      {
        dailyShift: result.updatedSupplier.dailyShift,
        dailyClosings: result.updatedSupplier.dailyClosings,
        transfers: result.updatedSupplier.transfers,
        payments: result.updatedSupplier.payments
      },
      { internal: true, silentToast: true }
    );

    const updatedPurchasesById = new Map(
      (result.updatedPurchasesList || []).filter(p => p?.id).map(p => [p.id, p])
    );
    if (deletedPurchaseIds.size > 0 || updatedPurchasesById.size > 0) {
      setPurchases(prev =>
        prev
          .filter(p => !deletedPurchaseIds.has(p?.id))
          .map(p => (p?.id && updatedPurchasesById.has(p.id) ? updatedPurchasesById.get(p.id) : p))
      );
    }

    if (deletedTransferIds.size > 0) {
      setDismissedArchiveIds(prev => {
        const next = new Set(prev);
        deletedTransferIds.forEach(id => next.add(id));
        storage.saveDismissedArchiveIds(Array.from(next));
        return next;
      });
    }

    if (txIdsToRemove.size > 0) {
      txIdsToRemove.forEach(id => realtime.deleteTransaction(id));
      setTransactions(prev => prev.filter(t => !txIdsToRemove.has(t.id)));
    }

    if (rechargesToRemoveFromArchives.length > 0) {
      setClientArchives(prev => {
        let next = prev;
        for (const rtx of rechargesToRemoveFromArchives) {
          next = removeRechargeFromClientArchives(next, rtx);
        }
        return next;
      });
    }

    const totalRemoved =
      (result.deletedTransfersCount || 0) +
      (result.deletedPaymentsCount || 0) +
      (result.deletedPurchasesCount || 0);
    const summarySuffix = totalRemoved > 0
      ? ` — وتم حذف وعكس ${totalRemoved} حركة مالية بالكامل من الحسابات والأرصدة`
      : '';
    showToast(
      `تم حذف "${result.deletedMeta.title}" للمورد "${targetSupplier.name}"${summarySuffix}`,
      'success'
    );
    return result.deletedMeta;
  };

  const moveInboundArchivedShift = (archiveId, targetDateKey) => {
    if (!requirePermission('allowReopenAndMoveShifts', 'نقل يومية الوارد')) return null;
    const targetArchive = (inboundArchive || []).find(item => item && item.id === archiveId);
    if (!targetArchive) {
      showToast('لم يتم العثور على يومية الوارد المطلوب نقلها', 'error');
      return null;
    }
    const result = rebaseInboundArchiveShift(targetArchive, targetDateKey);
    if (!result.ok) {
      showToast(result.error || 'تعذر نقل يومية الوارد إلى هذا التاريخ', 'error');
      return null;
    }

    setInboundArchive(prev =>
      (Array.isArray(prev) ? prev : []).map(item => (item && item.id === archiveId ? result.updatedArchiveEntry : item))
    );
    showToast(
      `تم نقل يومية الوارد إلى يوم (${result.updatedArchiveEntry.businessDateLabel}) بكامل بنودها`,
      'success'
    );
    return result.updatedArchiveEntry;
  };

  const deleteSupplier = (supplierId) => {
    if (!requirePermission('allowDelete')) return false;
    setSuppliers(prev => prev.filter(s => s.id !== supplierId));
    showToast('تم حذف المورد بنجاح', 'info');
  };

  /**
   * Resolves a target registered shop client & wallet from walletId, clientId, phone, or unique exact name.
   */
  const resolveShopClientAndWallet = ({ clientId = null, walletId = null, recipientPhone = '', recipientName = '' } = {}) => {
    let resolvedClient = null;
    let resolvedWallet = null;
    if (walletId) {
      const found = findWalletAndClient(walletId);
      if (!found.isShopWallet && found.client) {
        resolvedClient = found.client;
        resolvedWallet = found.wallet;
      }
    }
    const cleanRecPhone = cleanEgyptianPhone(recipientPhone || '');
    if (!resolvedClient && clientId) {
      resolvedClient = clients.find(c => c.id === clientId) || null;
      if (resolvedClient && walletId) {
        resolvedWallet = (resolvedClient.wallets || []).find(w => w.id === walletId) || null;
      }
    }
    if (!resolvedClient && cleanRecPhone.length >= 11) {
      // Prefer a client whose active shift (or untagged wallet) owns this phone cleanly
      for (const c of clients) {
        const activeShiftId = c.dailyShift?.isActive ? c.dailyShift.shiftId : null;
        const w = resolveRerouteTargetWallet(c, {
          targetWalletId: walletId || '',
          targetPhone: cleanRecPhone,
          txShiftId: activeShiftId
        });
        if (w) {
          resolvedClient = c;
          resolvedWallet = w;
          break;
        }
        if (cleanEgyptianPhone(c.whatsappPhone || '') === cleanRecPhone) {
          resolvedClient = c;
          resolvedWallet = c.wallets?.[0] || null;
          break;
        }
      }
    }
    const cleanRecName = (recipientName || '').trim();
    if (!resolvedClient && cleanRecName) {
      const nameMatches = clients.filter(c => (c.name || '').trim() === cleanRecName);
      if (nameMatches.length === 1) {
        resolvedClient = nameMatches[0];
      }
    }
    if (resolvedClient && !resolvedWallet && cleanRecPhone.length >= 11) {
      const activeShiftId = resolvedClient.dailyShift?.isActive ? resolvedClient.dailyShift.shiftId : null;
      resolvedWallet = resolveRerouteTargetWallet(resolvedClient, {
        targetWalletId: walletId || '',
        targetPhone: cleanRecPhone,
        txShiftId: activeShiftId
      });
    }
    if (resolvedClient && !resolvedWallet && resolvedClient.wallets?.length === 1) {
      resolvedWallet = resolvedClient.wallets[0];
    }
    return { client: resolvedClient, wallet: resolvedWallet, cleanPhone: cleanRecPhone };
  };

  const addSupplierTransfer = (supplierId, transferData) => {
    if (!requirePermission('allowPurchasesAndSuppliers')) return null;
    const supplier = suppliers.find(s => s.id === supplierId);
    if (!supplier) {
      showToast('المورد غير موجود', 'error');
      return null;
    }

    const numAmount = Number(transferData.amount) || 0;
    if (numAmount <= 0) {
      showToast('يرجى إدخال مبلغ شحن صحيح أكبر من 0', 'error');
      return null;
    }

    const dateObj = transferData.date ? new Date(transferData.date) : new Date();
    const supShiftMeta = resolveActiveEntityShiftMeta(supplier, transferData.date);
    const dateOnly = supShiftMeta.shiftBusinessDate || getLocalDateString(dateObj);
    const timeStr = formatTimeArabic(dateObj);

    const commMode = transferData.commissionMode || 'none';
    const commAmt = Number(transferData.commissionAmt) || 0;
    const rawAmt = transferData.rawAmount != null ? Number(transferData.rawAmount) : numAmount;
    const commNote = commMode !== 'none' && commAmt > 0
      ? ` — ${commMode === 'add' ? 'إضافة' : 'خصم'} عمولة ${formatCurrency(commAmt)}`
      : '';

    const paymentStatus = transferData.paymentStatus || 'deferred';
    const isPaidToSupplier = paymentStatus === 'paid';
    const supPayAmt = isPaidToSupplier
      ? (transferData.supplierPaidAmount != null ? Number(transferData.supplierPaidAmount) : numAmount)
      : 0;
    const supPayRawAmt = isPaidToSupplier
      ? (transferData.supplierPayRawAmount != null ? Number(transferData.supplierPayRawAmount) : supPayAmt)
      : 0;
    const supMethod = transferData.supplierPayMethod || 'cash';
    const supPayCommMode = transferData.supplierPayCommissionMode || 'none';
    const supPayCommAmt = Number(transferData.supplierPayCommissionAmt) || 0;
    const supChannelMap = {
      cash: 'drawerCash',
      vodafone_cash: 'vodafoneCash',
      wallet: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance'
    };
    const supTargetChannel = isPaidToSupplier ? (supChannelMap[supMethod] || 'drawerCash') : null;
    const supWalletObj = isPaidToSupplier && transferData.supplierPayWalletId
      ? shopWallets.find(w => w.id === transferData.supplierPayWalletId)
      : null;
    const supInstapayObj = isPaidToSupplier && transferData.supplierPayInstapayAccountId
      ? instapayAccounts.find(a => a.id === transferData.supplierPayInstapayAccountId)
      : null;
    const supInstantObj = isPaidToSupplier && transferData.supplierPayInstantBalanceAccountId
      ? instantBalanceAccounts.find(a => a.id === transferData.supplierPayInstantBalanceAccountId)
      : null;

    if (isPaidToSupplier) {
      if (supPayAmt <= 0) {
        showToast('يرجى إدخال مبلغ سداد صحيح للمورد أكبر من 0', 'error');
        return null;
      }
      if (supTargetChannel === 'vodafoneCash' && supWalletObj) {
        const wBal = Math.max(0, Number(supWalletObj.balance) || 0);
        const wStats = calculateWalletStats({ ...supWalletObj, isShopWallet: true }, transactions);
        if (supPayAmt > wBal) {
          showToast(`رصيد السيولة في خط (${supWalletObj.label}) هو (${formatCurrency(wBal)}) ولا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
          return null;
        }
        if (supPayAmt > wStats.remainingDailyTransfer) {
          showToast(`المبلغ يتجاوز الحد اليومي المتاح لخط (${supWalletObj.label})!`, 'error');
          return null;
        }
        if (supPayAmt > wStats.remainingLimit) {
          showToast(`المبلغ يتجاوز الليميت الشهري المتاح لخط (${supWalletObj.label})!`, 'error');
          return null;
        }
      }
      if (supTargetChannel === 'instapay' && supInstapayObj) {
        const ipaBal = Math.max(0, Number(supInstapayObj.balance) || 0);
        if (supPayAmt > ipaBal) {
          showToast(`رصيد حساب إنستاباي (${supInstapayObj.accountName}) هو (${formatCurrency(ipaBal)}) ولا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
          return null;
        }
      }
      if (supTargetChannel === 'instantBalance' && supInstantObj) {
        const instBal = Math.max(0, Number(supInstantObj.balance) || 0);
        if (supPayAmt > instBal) {
          showToast(`رصيد حساب ${supInstantObj.label || supInstantObj.phoneNumber} (${formatCurrency(instBal)}) لا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
          return null;
        }
      }
    }

    if (!claimUniqueOperation('supplier_transfer', [
      supplierId,
      transferData.walletId || transferData.clientId || transferData.recipientPhone || '',
      numAmount,
      paymentStatus
    ])) {
      return null;
    }

    const supPayAccountLabel = supInstantObj
      ? (supInstantObj.label || supInstantObj.phoneNumber)
      : supInstapayObj
      ? supInstapayObj.accountName
      : supWalletObj
      ? `${supWalletObj.label} (${supWalletObj.phoneNumber})`
      : null;

    // Resolve target shop client & wallet robustly (handles walletId, clientId, phone, or unique client name)
    let { client: resolvedClient, wallet: resolvedWallet, cleanPhone: cleanRecPhone } = resolveShopClientAndWallet({
      clientId: transferData.clientId,
      walletId: transferData.walletId,
      recipientPhone: transferData.recipientPhone,
      recipientName: transferData.recipientName || transferData.clientName
    });

    const cleanManualName = (transferData.recipientName || transferData.clientName || '').trim();
    let newlyCreatedClient = null;
    if (!resolvedClient && transferData.createClientIfMissing && cleanManualName) {
      newlyCreatedClient = addClient({
        name: cleanManualName,
        clientType: (transferData.clientPaymentType || 'deferred') === 'immediate' ? 'عادي' : 'مدين',
        whatsappPhone: cleanRecPhone || '',
        initialPhoneNumber: cleanRecPhone || '',
        initialWalletLabel: 'المحفظة الأساسية',
        initialLimit: 200000
      });
      if (newlyCreatedClient) {
        resolvedClient = newlyCreatedClient;
        resolvedWallet = newlyCreatedClient.wallets?.[0] || null;
      }
    }

    const shouldRecordOnClient = Boolean(resolvedClient && transferData.alsoRecordOnClient !== false);

    const clientCommMode = transferData.clientCommissionMode || 'none';
    const clientCommFactor = transferData.clientCommissionFactor || '0.995';
    const clientCommAmt = Number(transferData.clientCommissionAmt) || 0;
    const clientEffectiveAmt = transferData.clientRechargeAmount != null
      ? Number(transferData.clientRechargeAmount)
      : rawAmt;
    const hasPresetClientComm = Boolean(transferData.hasPresetClientCommission || transferData.clientCommissionMode !== undefined);
    const shopProfitAmt = Number((clientEffectiveAmt - numAmount).toFixed(2));

    const record = {
      id: `str-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      supplierId,
      supplierName: supplier.name,
      amount: numAmount,
      rawAmount: rawAmt,
      commissionMode: commMode,
      commissionAmt: commAmt,
      clientAmount: clientEffectiveAmt,
      clientCommissionMode: clientCommMode,
      clientCommissionFactor: clientCommFactor,
      clientCommissionAmt: clientCommAmt,
      hasPresetClientCommission: hasPresetClientComm,
      shopProfit: shopProfitAmt,
      clientId: resolvedClient?.id || transferData.clientId || null,
      clientName: resolvedClient?.name || transferData.recipientName || transferData.clientName || '',
      walletId: resolvedWallet?.id || transferData.walletId || null,
      recipientPhone: cleanRecPhone || (transferData.recipientPhone || ''),
      recipientName: resolvedClient?.name || transferData.recipientName || transferData.clientName || 'عميل',
      transactionCode: (transferData.transactionCode || `SUP-${Math.floor(100000 + Math.random() * 900000)}`).trim(),
      paymentStatus,
      supplierPaidAmount: isPaidToSupplier ? supPayAmt : 0,
      supplierPayRawAmount: isPaidToSupplier ? supPayRawAmt : 0,
      supplierPayMethod: isPaidToSupplier ? supMethod : null,
      supplierPayWalletId: supWalletObj?.id || null,
      supplierPayInstapayAccountId: supInstapayObj?.id || null,
      supplierPayInstantBalanceAccountId: supInstantObj?.id || null,
      supplierPayAccountLabel: isPaidToSupplier ? supPayAccountLabel : null,
      supplierPayCommissionMode: isPaidToSupplier ? supPayCommMode : 'none',
      supplierPayCommissionAmt: isPaidToSupplier ? supPayCommAmt : 0,
      alsoRecordedOnClient: shouldRecordOnClient,
      clientPaymentType: transferData.clientPaymentType || 'deferred',
      shiftId: supShiftMeta.shiftId,
      shiftBusinessDate: supShiftMeta.shiftBusinessDate,
      notes: ((transferData.notes || '').trim() + commNote).trim(),
      date: dateObj.toISOString(),
      dateOnly,
      time: timeStr,
      createdAt: new Date().toISOString()
    };

    setSuppliers(prev =>
      prev.map(s =>
        s.id === supplierId
          ? { ...s, transfers: [record, ...(s.transfers || [])] }
          : s
      )
    );

    if (isPaidToSupplier && supPayAmt > 0) {
      if (supTargetChannel === 'vodafoneCash' && supWalletObj) {
        setShopWallets(prev => prev.map(w =>
          w.id === supWalletObj.id
            ? { ...w, balance: Math.max(0, (Number(w.balance) || 0) - supPayAmt) }
            : w
        ));
        addTransaction({
          walletId: supWalletObj.id,
          amount: supPayAmt,
          recipientPhone: supplier.phone || '',
          type: 'purchase_payment',
          allowEmptyRecipient: true,
          skipBalanceSync: true,
          notes: `سداد فوري للمورد: ${supplier.name} (شحن ${record.recipientName})`,
          date: dateObj.toISOString()
        });
      }
      if (supTargetChannel === 'instapay' && supInstapayObj) {
        setInstapayAccounts(prev => prev.map(acc =>
          acc.id === supInstapayObj.id
            ? { ...acc, balance: Math.max(0, (Number(acc.balance) || 0) - supPayAmt) }
            : acc
        ));
      }
      if (supTargetChannel === 'instantBalance' && supInstantObj) {
        setInstantBalanceAccounts(prev => prev.map(acc =>
          acc.id === supInstantObj.id
            ? { ...acc, balance: Math.max(0, (Number(acc.balance) || 0) - supPayAmt) }
            : acc
        ));
      }

      setTreasury(prev => {
        const sourceDetail = supPayAccountLabel ? `${getPaymentMethodLabel(supMethod)} (${supPayAccountLabel})` : getPaymentMethodLabel(supMethod);
        const newHistoryRecord = {
          id: `mov-${Date.now()}-suppay`,
          date: dateObj.toISOString(),
          type: 'supplier_payment',
          channel: supTargetChannel,
          amount: supPayAmt,
          isIncrease: false,
          notes: `سداد فوري للمورد: ${supplier.name} عبر ${sourceDetail}`
        };
        if (supTargetChannel === 'instantBalance') {
          return {
            ...prev,
            lastUpdated: new Date().toISOString(),
            history: [newHistoryRecord, ...(prev.history || [])]
          };
        }
        const curBal = Number(prev[supTargetChannel]) || 0;
        return {
          ...prev,
          [supTargetChannel]: Math.max(0, curBal - supPayAmt),
          lastUpdated: new Date().toISOString(),
          history: [newHistoryRecord, ...(prev.history || [])]
        };
      });
    }

    // Record recharge on client's wallet/account with supplier attribution & preset client ratio!
    if (shouldRecordOnClient) {
      addRecharge({
        walletId: record.walletId || null,
        clientId: resolvedClient.id,
        explicitClient: newlyCreatedClient || null,
        explicitWallet: newlyCreatedClient ? (newlyCreatedClient.wallets?.[0] || null) : null,
        amount: clientEffectiveAmt > 0 ? clientEffectiveAmt : numAmount,
        rawAmount: rawAmt,
        hasPresetClientCommission: hasPresetClientComm,
        clientCommissionMode: clientCommMode,
        clientCommissionFactor: clientCommFactor,
        clientCommissionAmt: clientCommAmt,
        paymentType: transferData.clientPaymentType || 'deferred',
        paymentMethod: transferData.clientImmediateMethod || 'cash',
        shopWalletId: transferData.clientShopWalletId || null,
        instapayAccountId: transferData.clientInstapayAccountId || null,
        instantBalanceAccountId: transferData.clientInstantBalanceAccountId || null,
        rechargeSource: 'supplier',
        supplierId: supplier.id,
        supplierName: supplier.name,
        supplierTransferId: record.id,
        supplierTransactionCode: record.transactionCode,
        notes: `محوّل من ${supplier.name}${record.transactionCode ? ` - كود ${record.transactionCode}` : ''}${record.notes ? ` - ${record.notes}` : ''}`,
        date: dateObj.toISOString()
      });
    } else {
      triggerConfetti();
    }

    showToast(
      `تم تسجيل شحن بمبلغ ${formatCurrency(numAmount)}${commNote} باسم المورد "${supplier.name}" للعميل "${record.recipientName}"!`,
      'success'
    );
    return record;
  };

  const deleteSupplierTransfer = (supplierId, transferId) => {
    if (!requirePermission('allowDelete')) return false;
    const supplier = suppliers.find(s => s.id === supplierId);
    const tr = supplier?.transfers?.find(t => t.id === transferId);
    if (!tr) return;

    // 1. Reverse any immediate payment deducted from treasury/sub-accounts (only for non-purchase transfers; purchases are handled via deletePurchase)
    if (!tr.purchaseId && (tr.paymentStatus === 'paid' || tr.paymentStatus === 'partial')) {
      const refundAmt = tr.supplierPayRawAmount != null
        ? Number(tr.supplierPayRawAmount)
        : tr.supplierPaidAmount != null
        ? Number(tr.supplierPaidAmount)
        : (tr.paymentStatus === 'paid' ? (Number(tr.amount) || 0) : 0);

      if (refundAmt > 0) {
        const supMethod = tr.supplierPayMethod || 'cash';
        const supChannelMap = {
          cash: 'drawerCash',
          vodafone_cash: 'vodafoneCash',
          wallet: 'vodafoneCash',
          instapay: 'instapay',
          bank: 'bankAccounts',
          fawry: 'instantBalance',
          obay: 'instantBalance',
          masary: 'instantBalance'
        };
        const supChannel = supChannelMap[supMethod] || 'drawerCash';

        if (supChannel === 'vodafoneCash' && tr.supplierPayWalletId) {
          setShopWallets(prev => prev.map(w =>
            w.id === tr.supplierPayWalletId
              ? { ...w, balance: (Number(w.balance) || 0) + refundAmt }
              : w
          ));
          const matchingPurchasePayTx = transactions.find(t =>
            t.type === 'purchase_payment' &&
            t.walletId === tr.supplierPayWalletId &&
            Math.abs((Number(t.amount) || 0) - refundAmt) < 0.01 &&
            t.date === tr.date
          );
          if (matchingPurchasePayTx) {
            setTransactions(prev => prev.filter(t => t.id !== matchingPurchasePayTx.id));
            realtime.deleteTransaction(matchingPurchasePayTx.id);
          }
        }
        if (supChannel === 'instapay' && tr.supplierPayInstapayAccountId) {
          setInstapayAccounts(prev => prev.map(acc =>
            acc.id === tr.supplierPayInstapayAccountId
              ? { ...acc, balance: (Number(acc.balance) || 0) + refundAmt }
              : acc
          ));
        }
        if (supChannel === 'instantBalance' && tr.supplierPayInstantBalanceAccountId) {
          setInstantBalanceAccounts(prev => prev.map(acc =>
            acc.id === tr.supplierPayInstantBalanceAccountId
              ? { ...acc, balance: (Number(acc.balance) || 0) + refundAmt }
              : acc
          ));
        }

        setTreasury(prev => {
          const histRec = {
            id: `mov-${Date.now()}-revsup`,
            date: new Date().toISOString(),
            type: 'supplier_payment_reversal',
            channel: supChannel,
            amount: refundAmt,
            isIncrease: true,
            notes: `استرداد سداد تحويل محذوف من المورد (${supplier?.name || ''}) بقيمة ${formatCurrency(refundAmt)}`
          };
          if (supChannel === 'instantBalance') {
            return {
              ...prev,
              lastUpdated: new Date().toISOString(),
              history: [histRec, ...(prev.history || [])]
            };
          }
          return {
            ...prev,
            [supChannel]: (Number(prev[supChannel]) || 0) + refundAmt,
            lastUpdated: new Date().toISOString(),
            history: [histRec, ...(prev.history || [])]
          };
        });
      }
    }

    // 2. Clean up any linked client recharge recorded from this transfer (avoid double source reversal)
    const linkedClientTxs = transactions.filter(t => t.supplierTransferId === transferId);
    linkedClientTxs.forEach(tx => {
      deleteTransaction(tx.id, { skipSourceReversal: true, skipSupplierTransferRemoval: true });
    });

    setSuppliers(prev =>
      prev.map(s => {
        if (s.id !== supplierId) return s;
        const nextClosings = applyRemoveOperationFromSupplierClosings({
          supplier: s,
          deletedIds: [transferId],
          purchasesBefore: purchases,
          purchasesAfter: purchases
        });
        return {
          ...s,
          dailyClosings: nextClosings,
          transfers: (s.transfers || []).filter(t => t.id !== transferId)
        };
      })
    );
    showToast('تم حذف سجل التحويل وعكس تأثيراته المالية بنجاح', 'info');
  };

  const methodToTreasuryKeyMap = {
    cash: 'drawerCash',
    vodafone_cash: 'vodafoneCash',
    wallet: 'vodafoneCash',
    fawry: 'instantBalance',
    obay: 'instantBalance',
    opay: 'instantBalance',
    masary: 'instantBalance',
    instapay: 'instapay',
    bank: 'bankAccounts'
  };

  const createBalanceDeltaAccumulator = () => {
    const shopWalletDeltas = {};
    const instapayDeltas = {};
    const instantDeltas = {};
    const treasuryDeltas = {};
    const newTreasuryHistory = [];
    const txIdsToRemove = new Set();

    return {
      shopWalletDeltas,
      instapayDeltas,
      instantDeltas,
      treasuryDeltas,
      newTreasuryHistory,
      txIdsToRemove,
      addShopDelta: (wId, balD, costD = 0) => {
        if (!wId) return;
        if (!shopWalletDeltas[wId]) shopWalletDeltas[wId] = { balDelta: 0, costDelta: 0 };
        shopWalletDeltas[wId].balDelta += balD;
        shopWalletDeltas[wId].costDelta += costD;
      },
      addInstapayDelta: (accId, balD, costD = 0) => {
        if (!accId) return;
        const prev = instapayDeltas[accId];
        if (!prev || typeof prev === 'number') {
          instapayDeltas[accId] = { balDelta: (Number(prev) || 0) + balD, costDelta: costD };
        } else {
          prev.balDelta += balD;
          prev.costDelta += costD;
        }
      },
      addInstantDelta: (accId, d) => {
        if (!accId) return;
        instantDeltas[accId] = (instantDeltas[accId] || 0) + d;
      },
      addTreasuryDelta: (ch, d) => {
        if (!ch || ch === 'instantBalance') return;
        treasuryDeltas[ch] = (treasuryDeltas[ch] || 0) + d;
      }
    };
  };

  const resolveRechargeRefundRouting = (currentInfo, refundAccountId = null) => {
    const refundShopWalletId =
      currentInfo.detectedAccountKind === 'shopWallet'
        ? (refundAccountId || currentInfo.detectedAccountId || shopWallets[0]?.id || null)
        : null;
    const refundInstapayId =
      currentInfo.detectedAccountKind === 'instapay'
        ? (refundAccountId || currentInfo.detectedAccountId || instapayAccounts[0]?.id || null)
        : null;
    const refundInstantId =
      currentInfo.detectedAccountKind === 'instantBalance'
        ? (refundAccountId || currentInfo.detectedAccountId || null)
        : null;

    let refundTreasuryKey = null;
    if (currentInfo.refundAmount > 0) {
      if (currentInfo.detectedAccountKind === 'shopWallet') refundTreasuryKey = 'vodafoneCash';
      else if (currentInfo.detectedAccountKind === 'instapay') refundTreasuryKey = 'instapay';
      else if (currentInfo.detectedAccountKind === 'drawerCash') refundTreasuryKey = 'drawerCash';
      else if (currentInfo.detectedAccountKind === 'instantBalance') refundTreasuryKey = 'instantBalance';
      else if (currentInfo.supplierTransferRecord?.supplierPayMethod) {
        refundTreasuryKey = methodToTreasuryKeyMap[currentInfo.supplierTransferRecord.supplierPayMethod] || 'drawerCash';
      }
    }
    return { refundShopWalletId, refundInstapayId, refundInstantId, refundTreasuryKey };
  };

  const appendSourceReversalMutations = ({
    currentInfo,
    tx,
    rawAmt,
    clientLabel,
    nowIso,
    actionLabel,
    refundShopWalletId,
    refundInstapayId,
    refundInstantId,
    refundTreasuryKey,
    addShopDelta,
    addInstapayDelta,
    addInstantDelta,
    addTreasuryDelta,
    txIdsToRemove,
    newTreasuryHistory
  }) => {
    if (currentInfo.sourceType === 'supplier' && currentInfo.supplierTransferRecord) {
      const oldTr = currentInfo.supplierTransferRecord;
      if (currentInfo.refundAmount > 0 && refundTreasuryKey) {
        if (currentInfo.detectedAccountKind === 'shopWallet' && refundShopWalletId) {
          addShopDelta(refundShopWalletId, currentInfo.refundAmount, 0);
          const matchPayTx = findLinkedSupplierPayWalletTx(oldTr, transactions);
          if (matchPayTx) txIdsToRemove.add(matchPayTx.id);
        } else if (currentInfo.detectedAccountKind === 'instapay' && refundInstapayId) {
          addInstapayDelta(refundInstapayId, currentInfo.refundAmount);
        } else if (currentInfo.detectedAccountKind === 'instantBalance' && refundInstantId) {
          addInstantDelta(refundInstantId, currentInfo.refundAmount);
        }
        addTreasuryDelta(refundTreasuryKey, currentInfo.refundAmount);
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-revsup`,
          date: nowIso,
          type: 'supplier_payment_reversal',
          channel: refundTreasuryKey,
          amount: currentInfo.refundAmount,
          isIncrease: true,
          notes: `${actionLabel} (${clientLabel}) — استرداد سداد المورد (${currentInfo.supplierObj?.name || ''})`
        });
      }
    } else if (currentInfo.sourceType === 'shop_balances') {
      if (currentInfo.linkedShopOutgoingTx) {
        txIdsToRemove.add(currentInfo.linkedShopOutgoingTx.id);
      }
      if (currentInfo.sourceChannel === 'vodafone_cash' && refundShopWalletId) {
        const w = shopWallets.find(x => x.id === refundShopWalletId);
        const curB = Math.max(0, Number(w?.balance) || 0);
        const curCB = w?.costBalance !== undefined && w?.costBalance !== null ? Math.max(0, Number(w.costBalance) || 0) : curB;
        const revRate = Number(currentInfo.linkedShopOutgoingTx?.costRate) > 0
          ? Number(currentInfo.linkedShopOutgoingTx.costRate)
          : (curB > 0 ? curCB / curB : (Number(w?.lastCostRate) || 1));
        const revCost = currentInfo.linkedShopOutgoingTx?.costBasis != null
          ? Number(currentInfo.linkedShopOutgoingTx.costBasis)
          : Number((rawAmt * revRate).toFixed(2));
        addShopDelta(refundShopWalletId, rawAmt, revCost);
        addTreasuryDelta('vodafoneCash', rawAmt);
      } else if (currentInfo.sourceChannel === 'instapay') {
        const revInstaAcc = instapayAccounts.find(x => x.id === refundInstapayId);
        const curB = Math.max(0, Number(revInstaAcc?.balance) || 0);
        const curCB = revInstaAcc?.costBalance !== undefined && revInstaAcc?.costBalance !== null
          ? Math.max(0, Number(revInstaAcc.costBalance) || 0)
          : curB;
        const revRate = Number(currentInfo.linkedShopOutgoingTx?.costRate) > 0
          ? Number(currentInfo.linkedShopOutgoingTx.costRate)
          : (curB > 0 ? curCB / curB : (Number(revInstaAcc?.lastCostRate) || 1));
        const revCost = currentInfo.linkedShopOutgoingTx?.costBasis != null
          ? Number(currentInfo.linkedShopOutgoingTx.costBasis)
          : Number((rawAmt * revRate).toFixed(2));
        addInstapayDelta(refundInstapayId, rawAmt, revCost);
        addTreasuryDelta('instapay', rawAmt);
      } else if (currentInfo.detectedAccountKind === 'instantBalance') {
        addInstantDelta(refundInstantId, rawAmt);
      }
      if (currentInfo.refundAmount > 0) {
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-revshop`,
          date: nowIso,
          type: 'shop_recharge_reversal',
          channel: refundTreasuryKey || 'vodafoneCash',
          amount: currentInfo.refundAmount,
          isIncrease: true,
          notes: `${actionLabel} (${clientLabel}) — استرداد إلى (${currentInfo.label})`
        });
      }
    } else if (currentInfo.sourceType === 'unregistered_client' && currentInfo.refundAmount > 0) {
      if (currentInfo.detectedAccountKind === 'instapay') {
        addInstapayDelta(refundInstapayId, currentInfo.refundAmount);
        addTreasuryDelta('instapay', currentInfo.refundAmount);
      } else {
        addTreasuryDelta('drawerCash', currentInfo.refundAmount);
      }
      newTreasuryHistory.push({
        id: `mov-${Date.now()}-revunreg`,
        date: nowIso,
        type: 'unregistered_client_reversal',
        channel: refundTreasuryKey || 'drawerCash',
        amount: currentInfo.refundAmount,
        isIncrease: true,
        notes: `${actionLabel} (${clientLabel}) — استرداد صرف عميل غير مسجل`
      });
    }
  };

  const commitRechargeBalanceDeltas = ({
    shopWalletDeltas,
    instapayDeltas,
    instantDeltas,
    treasuryDeltas,
    newTreasuryHistory,
    nowIso
  }) => {
    if (Object.keys(shopWalletDeltas).length > 0) {
      setShopWallets(prev => prev.map(w => {
        const d = shopWalletDeltas[w.id];
        if (!d) return w;
        const curB = Math.max(0, Number(w.balance) || 0);
        const curCB = w.costBalance !== undefined && w.costBalance !== null ? Math.max(0, Number(w.costBalance) || 0) : curB;
        const nextB = Math.max(0, curB + d.balDelta);
        const nextCB = nextB <= 0 ? 0 : Math.max(0, Number((curCB + d.costDelta).toFixed(2)));
        return { ...w, balance: nextB, costBalance: nextCB };
      }));
    }

    if (Object.keys(instapayDeltas).length > 0) {
      setInstapayAccounts(prev => prev.map(acc => {
        const d = instapayDeltas[acc.id];
        if (!d) return acc;
        if (typeof d === 'number') {
          return { ...acc, balance: Math.max(0, Number(((Number(acc.balance) || 0) + d).toFixed(2))) };
        }
        const curB = Math.max(0, Number(acc.balance) || 0);
        const curCB = acc.costBalance !== undefined && acc.costBalance !== null ? Math.max(0, Number(acc.costBalance) || 0) : curB;
        const nextB = Math.max(0, Number((curB + (Number(d.balDelta) || 0)).toFixed(2)));
        const nextCB = nextB <= 0 ? 0 : Math.max(0, Number((curCB + (Number(d.costDelta) || 0)).toFixed(2)));
        return {
          ...acc,
          balance: nextB,
          costBalance: nextCB,
          lastCostRate: nextB > 0 ? Number((nextCB / nextB).toFixed(6)) : (Number(acc.lastCostRate) || 1)
        };
      }));
    }

    if (Object.keys(instantDeltas).length > 0) {
      setInstantBalanceAccounts(prev => prev.map(acc => {
        const d = instantDeltas[acc.id];
        if (!d) return acc;
        return { ...acc, balance: Math.max(0, Number(((Number(acc.balance) || 0) + d).toFixed(2))) };
      }));
    }

    if (Object.keys(treasuryDeltas).length > 0 || newTreasuryHistory.length > 0) {
      setTreasury(prev => {
        const next = { ...prev, lastUpdated: nowIso };
        for (const [ch, d] of Object.entries(treasuryDeltas)) {
          next[ch] = Math.max(0, Number(((Number(next[ch]) || 0) + d).toFixed(2)));
        }
        next.history = [...newTreasuryHistory, ...(prev.history || [])];
        return next;
      });
    }
  };

  /**
   * Reroutes an existing client recharge transaction to a new funding source
   * (`supplier` | `shop_balances` | `unregistered_client`), cleanly reversing all prior
   * treasury/wallet/supplier deductions and applying the new source's accounting rules.
   */
  const rerouteClientRecharge = (txId, rerouteConfig = {}) => {
    if (!requirePermission('allowRerouteRecharge', 'تعديل مسار عملية الشحن')) return null;
    const tx = transactions.find(t => t.id === txId);
    if (!tx || tx.type !== 'recharge' || tx.isShopWallet) {
      showToast('هذه العملية غير قابلة لتعديل المسار', 'error');
      return null;
    }

    const {
      nextSource, // 'supplier' | 'shop_balances' | 'unregistered_client'
      refundAccountId = null,
      rawAmount: nextRawAmountInput = null,
      // New Client amount/commission overrides (optional)
      clientAmount: nextClientAmountInput = null,
      hasPresetClientCommission: nextHasPresetClientComm = tx.hasPresetClientCommission,
      clientCommissionMode: nextClientCommMode = tx.clientCommissionMode || 'none',
      clientCommissionFactor: nextClientCommFactor = tx.clientCommissionFactor || null,
      clientCommissionAmt: nextClientCommAmt = tx.clientCommissionAmt || 0,
      // Supplier fields
      supplierId = '',
      supplierAmount = null,
      supplierCommissionMode = 'none',
      supplierCommissionAmt = 0,
      supplierPayStatus = 'deferred',
      supplierPayMethod = 'cash',
      supplierPayWalletId = null,
      supplierPayInstapayAccountId = null,
      supplierPayInstantBalanceAccountId = null,
      supplierCode = '',
      // Shop balances fields
      sourceChannel = 'vodafone_cash',
      sourceShopWalletId = null,
      sourceInstapayAccountId = null,
      sourceInstantBalanceAccountId = null,
      shopSaleCostRate = null,
      shopSaleCostBasis = null,
      shopSaleAmount = null,
      shopSaleProfit = null,
      // Unregistered client fields
      unregisteredPhone = '',
      unregisteredPayMethod = 'cash',
      unregisteredInstapayAccountId = null,
      unregisteredInstapayFeeRate = 5,
      unregisteredInstapayFeeAmount = 0,
      unregisteredPayoutAmount = null,
      unregisteredCommissionMode = 'none',
      unregisteredCommissionFactor = null,
      unregisteredCommissionAmt = 0,
      // Optional target client wallet/phone override
      targetWalletPhone = undefined,
      targetWalletId = undefined,
      targetWalletLabel = undefined,
      notes = ''
    } = rerouteConfig;

    const currentInfo = resolveRechargeCurrentSource(tx, {
      transactions,
      suppliers,
      shopWallets,
      instapayAccounts,
      instantBalanceAccounts
    });

    const nowIso = new Date().toISOString();
    const resolvedClient = clients.find(
      c =>
        c.id === (tx.clientId || tx.customerId) ||
        (!tx.isShopWallet && tx.walletId && (c.wallets || []).some(w => w.id === tx.walletId))
    );
    const origWallet = resolvedClient?.wallets?.find(w => w.id === tx.walletId) || {
      id: tx.walletId,
      phoneNumber: tx.walletPhone || '',
      label: tx.walletLabel || ''
    };

    let resolvedWallet = origWallet;
    let createdClientWallet = null;
    const origPhoneClean = cleanEgyptianPhone(origWallet.phoneNumber || tx.walletPhone || '');
    const rawTargetPhone =
      targetWalletPhone !== undefined ? targetWalletPhone : (origWallet.phoneNumber || tx.walletPhone || '');
    const cleanTargetPhone = cleanEgyptianPhone(rawTargetPhone);

    if (targetWalletPhone !== undefined || targetWalletId !== undefined) {
      if (cleanTargetPhone) {
        if (!isValidEgyptianPhone(cleanTargetPhone)) {
          showToast(getEgyptianPhoneError(cleanTargetPhone) || 'رقم الخط المستهدف غير صحيح', 'error');
          return null;
        }
        if (resolvedClient) {
          const matchedWallet = resolveRerouteTargetWallet(resolvedClient, {
            targetWalletId,
            targetPhone: cleanTargetPhone,
            txShiftId: tx.shiftId || null
          });
          if (matchedWallet) {
            resolvedWallet = matchedWallet;
          } else {
            const carrierObj = getEgyptianCarrier(cleanTargetPhone);
            createdClientWallet = {
              id: `wallet-${Date.now()}`,
              phoneNumber: cleanTargetPhone,
              carrier: carrierObj?.id || '',
              label: (targetWalletLabel || '').trim() || carrierObj?.name || 'محفظة جديدة',
              totalLimit: 200000,
              shiftId: tx.shiftId || resolvedClient.dailyShift?.shiftId || null,
              shiftBusinessDate: tx.shiftBusinessDate || resolvedClient.dailyShift?.businessDate || getTodayString(),
              createdAt: nowIso
            };
            resolvedWallet = createdClientWallet;
          }
        } else {
          const carrierObj = getEgyptianCarrier(cleanTargetPhone);
          resolvedWallet = {
            id: tx.walletId || null,
            phoneNumber: cleanTargetPhone,
            label: (targetWalletLabel || '').trim() || carrierObj?.name || tx.walletLabel || ''
          };
        }
      } else if (origPhoneClean) {
        showToast('يرجى إدخال رقم خط العميل (11 رقماً) أو إبقاء الرقم الحالي', 'error');
        return null;
      }
    }

    const phoneChanged = Boolean(cleanTargetPhone && cleanTargetPhone !== origPhoneClean);
    const phoneChangeNote = phoneChanged ? `تغيير الرقم من (${origPhoneClean}) إلى (${cleanTargetPhone})` : '';
    const origRawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
    const hasExplicitRawOverride =
      nextRawAmountInput !== null && nextRawAmountInput !== undefined && nextRawAmountInput !== '';
    if (hasExplicitRawOverride && (!(Number(nextRawAmountInput) > 0) || Number.isNaN(Number(nextRawAmountInput)))) {
      showToast('يرجى إدخال مبلغ شحن صحيح أكبر من صفر', 'error');
      return null;
    }
    const rawAmt = hasExplicitRawOverride ? Number(Number(nextRawAmountInput).toFixed(2)) : origRawAmt;
    const amountChanged = Math.abs(rawAmt - origRawAmt) > 0.009;
    const amountChangeNote = amountChanged
      ? `تعديل المبلغ من (${formatCurrency(origRawAmt)}) إلى (${formatCurrency(rawAmt)})`
      : '';
    const finalClientAmt =
      nextClientAmountInput !== null && nextClientAmountInput !== undefined && Number(nextClientAmountInput) > 0
        ? Number(nextClientAmountInput)
        : amountChanged
        ? rawAmt
        : (Number(tx.amount) || rawAmt);

    // 1. Compute exact refund deltas per account/channel so balance checks for the NEW source account for refunds returning to the same channel
    const methodToTreasuryKey = methodToTreasuryKeyMap;
    const {
      refundShopWalletId,
      refundInstapayId,
      refundInstantId,
      refundTreasuryKey
    } = resolveRechargeRefundRouting(currentInfo, refundAccountId);

    const effDrawer = (Number(treasury?.drawerCash) || 0) + (refundTreasuryKey === 'drawerCash' ? currentInfo.refundAmount : 0);
    const effBank = (Number(treasury?.bankAccounts) || 0) + (refundTreasuryKey === 'bankAccounts' ? currentInfo.refundAmount : 0);
    const getEffShopWalletBal = (wId) => {
      const w = shopWallets.find(x => x.id === wId);
      const base = Math.max(0, Number(w?.balance) || 0);
      return base + (refundShopWalletId === wId ? currentInfo.refundAmount : 0);
    };
    const getEffInstapayBal = (accId) => {
      const acc = instapayAccounts.find(x => x.id === accId);
      const base = acc ? (Number(acc.balance) || 0) : (Number(treasury?.instapay) || 0);
      return base + (refundInstapayId === accId ? currentInfo.refundAmount : (refundTreasuryKey === 'instapay' && !acc ? currentInfo.refundAmount : 0));
    };
    const getEffInstantBal = (accId) => {
      const acc = instantBalanceAccounts.find(x => x.id === accId);
      const base = Math.max(0, Number(acc?.balance) || 0);
      return base + (refundInstantId === accId ? currentInfo.refundAmount : 0);
    };

    // 2. Validate NEW source BEFORE mutating anything
    let targetSupplierObj = null;
    let supPayAmt = 0;
    let supTargetChannel = 'drawerCash';
    let supShopWalletObj = null;
    let supInstapayObj = null;
    let supInstantObj = null;

    let nextShopWalletObj = null;
    let nextInstapayObj = null;
    let nextInstantObj = null;

    let cleanUnregPhone = '';
    let unregInstapayFeeAmt = 0;
    let unregTotalOut = 0;
    let unregBasePayout = 0;

    if (nextSource === 'supplier') {
      targetSupplierObj = suppliers.find(s => s.id === supplierId);
      if (!targetSupplierObj) {
        showToast('يرجى اختيار المورد أولاً', 'error');
        return null;
      }
      const nextSupAmt = Number(supplierAmount) > 0 ? Number(supplierAmount) : rawAmt;
      if (supplierPayStatus === 'paid') {
        supPayAmt = nextSupAmt;
        supTargetChannel = methodToTreasuryKey[supplierPayMethod] || 'drawerCash';
        if (supTargetChannel === 'vodafoneCash') {
          supShopWalletObj = supplierPayWalletId
            ? shopWallets.find(w => w.id === supplierPayWalletId)
            : shopWallets[0] || null;
          if (!supShopWalletObj) {
            showToast('يرجى اختيار خط المحل للسداد للمورد', 'error');
            return null;
          }
          const avail = getEffShopWalletBal(supShopWalletObj.id);
          if (supPayAmt > avail) {
            showToast(`رصيد خط المحل "${supShopWalletObj.label}" (${formatCurrency(avail)}) لا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
            return null;
          }
        } else if (supTargetChannel === 'instapay') {
          supInstapayObj = supplierPayInstapayAccountId
            ? instapayAccounts.find(a => a.id === supplierPayInstapayAccountId)
            : instapayAccounts.find(a => a.isDefault) || instapayAccounts[0] || null;
          const avail = getEffInstapayBal(supInstapayObj?.id);
          if (supPayAmt > avail) {
            showToast(`رصيد إنستاباي المتاح (${formatCurrency(avail)}) لا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
            return null;
          }
        } else if (supTargetChannel === 'instantBalance') {
          supInstantObj = supplierPayInstantBalanceAccountId
            ? instantBalanceAccounts.find(a => a.id === supplierPayInstantBalanceAccountId)
            : null;
          if (!supInstantObj || supInstantObj.numberType !== 'master') {
            showToast('يرجى اختيار الرقم الماستر للخدمة لسداد المورد', 'error');
            return null;
          }
          const avail = getEffInstantBal(supInstantObj.id);
          if (supPayAmt > avail) {
            showToast(`رصيد حساب ${supInstantObj.label || supInstantObj.phoneNumber} (${formatCurrency(avail)}) لا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
            return null;
          }
        } else if (supTargetChannel === 'bankAccounts') {
          if (supPayAmt > effBank) {
            showToast(`رصيد الحساب البنكي المتاح (${formatCurrency(effBank)}) لا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
            return null;
          }
        } else if (supPayAmt > effDrawer) {
          showToast(`كاش الدرج المتاح (${formatCurrency(effDrawer)}) لا يكفي لسداد (${formatCurrency(supPayAmt)})!`, 'error');
          return null;
        }
      }
    } else if (nextSource === 'shop_balances') {
      if (sourceChannel === 'vodafone_cash') {
        nextShopWalletObj = sourceShopWalletId ? shopWallets.find(w => w.id === sourceShopWalletId) : shopWallets[0] || null;
        if (!nextShopWalletObj) {
          showToast('يرجى اختيار خط المحل أولاً', 'error');
          return null;
        }
        const avail = getEffShopWalletBal(nextShopWalletObj.id);
        if (rawAmt > avail) {
          showToast(`رصيد خط المحل (${formatCurrency(avail)}) لا يكفي لشحن (${formatCurrency(rawAmt)})!`, 'error');
          return null;
        }
      } else if (sourceChannel === 'instapay') {
        nextInstapayObj = sourceInstapayAccountId
          ? instapayAccounts.find(a => a.id === sourceInstapayAccountId)
          : instapayAccounts.find(a => a.isDefault) || instapayAccounts[0] || null;
        const avail = getEffInstapayBal(nextInstapayObj?.id);
        if (rawAmt > avail) {
          showToast(`رصيد إنستاباي المتاح (${formatCurrency(avail)}) لا يكفي لشحن (${formatCurrency(rawAmt)})!`, 'error');
          return null;
        }
      } else if (['fawry', 'obay', 'opay', 'masary'].includes(sourceChannel)) {
        nextInstantObj = sourceInstantBalanceAccountId
          ? instantBalanceAccounts.find(a => a.id === sourceInstantBalanceAccountId)
          : null;
        if (!nextInstantObj || nextInstantObj.numberType !== 'master') {
          showToast('يرجى اختيار الرقم الماستر للخدمة أولاً', 'error');
          return null;
        }
        const avail = getEffInstantBal(nextInstantObj.id);
        if (rawAmt > avail) {
          showToast(`رصيد حساب ${nextInstantObj.label || nextInstantObj.phoneNumber} (${formatCurrency(avail)}) لا يكفي لتحويل (${formatCurrency(rawAmt)})!`, 'error');
          return null;
        }
      } else {
        showToast('قناة المحل المختارة غير صالحة', 'error');
        return null;
      }
    } else if (nextSource === 'unregistered_client') {
      cleanUnregPhone = cleanEgyptianPhone(unregisteredPhone || '');
      if (cleanUnregPhone && !isValidEgyptianPhone(cleanUnregPhone)) {
        showToast('يرجى إدخال رقم هاتف صحيح للعميل غير المسجل (11 رقماً) أو تركه فارغاً', 'error');
        return null;
      }
      unregBasePayout = unregisteredPayoutAmount != null && Number(unregisteredPayoutAmount) > 0
        ? Number(unregisteredPayoutAmount)
        : rawAmt;
      if (unregisteredPayMethod === 'instapay') {
        nextInstapayObj = unregisteredInstapayAccountId
          ? instapayAccounts.find(a => a.id === unregisteredInstapayAccountId)
          : instapayAccounts.find(a => a.isDefault) || instapayAccounts[0] || null;
        const rateNum = Math.max(0, Number(unregisteredInstapayFeeRate) || 0);
        unregInstapayFeeAmt = Number(unregisteredInstapayFeeAmount) > 0
          ? Number(unregisteredInstapayFeeAmount)
          : Number(((unregBasePayout * rateNum) / 1000).toFixed(2));
        unregTotalOut = Number((unregBasePayout + unregInstapayFeeAmt).toFixed(2));
        const avail = getEffInstapayBal(nextInstapayObj?.id);
        if (unregTotalOut > avail) {
          showToast(`رصيد إنستاباي المتاح (${formatCurrency(avail)}) لا يكفي لسداد (${formatCurrency(unregTotalOut)})!`, 'error');
          return null;
        }
      } else {
        unregTotalOut = unregBasePayout;
        if (unregTotalOut > effDrawer) {
          showToast(`كاش الدرج المتاح (${formatCurrency(effDrawer)}) لا يكفي لسداد (${formatCurrency(unregTotalOut)})!`, 'error');
          return null;
        }
      }
    } else {
      showToast('المصدر الجديد المختار غير مدعوم', 'error');
      return null;
    }

    // 3. Apply atomic deltas to shopWallets, instapayAccounts, instantBalanceAccounts, treasury, suppliers & transactions
    const txTime = new Date(tx.date || nowIso).getTime() || Date.now();
    const txDateIso = new Date(txTime).toISOString();
    const txDateOnly = tx.dateOnly || getLocalDateString(txDateIso);

    let rerouteSourceChanged = false;
    const buildAuditUpdate = (newSourceLabel) => {
      const sourceChanged = Boolean(currentInfo.label && currentInfo.label !== newSourceLabel);
      rerouteSourceChanged = sourceChanged;
      const rerouteNoteLine = sourceChanged
        ? `تم تحويل مسار الشحنة من (${currentInfo.label}) إلى (${newSourceLabel})`
        : tx.rerouteNote || null;
      const autoNote = [rerouteNoteLine, phoneChangeNote, amountChangeNote].filter(Boolean).join(' • ');
      return {
        reroutedFromLabel: sourceChanged ? currentInfo.label : (tx.reroutedFromLabel || null),
        reroutedToLabel: sourceChanged ? newSourceLabel : (tx.reroutedToLabel || null),
        reroutedAt: sourceChanged ? nowIso : (tx.reroutedAt || null),
        rerouteNote: rerouteNoteLine,
        notes: (notes || '').trim() ? `${notes.trim()}${autoNote ? ` — ${autoNote}` : ''}` : (autoNote || tx.notes || '')
      };
    };

    const shopWalletDeltas = {}; // walletId -> { balDelta, costDelta }
    const addShopDelta = (wId, balD, costD) => {
      if (!wId) return;
      if (!shopWalletDeltas[wId]) shopWalletDeltas[wId] = { balDelta: 0, costDelta: 0 };
      shopWalletDeltas[wId].balDelta += balD;
      shopWalletDeltas[wId].costDelta += costD;
    };

    const instapayDeltas = {}; // accId -> { balDelta, costDelta } | delta
    const addInstapayDelta = (accId, balD, costD = 0) => {
      if (!accId) return;
      const prev = instapayDeltas[accId];
      if (!prev || typeof prev === 'number') {
        instapayDeltas[accId] = { balDelta: (Number(prev) || 0) + balD, costDelta: costD };
      } else {
        prev.balDelta += balD;
        prev.costDelta += costD;
      }
    };

    const instantDeltas = {}; // accId -> delta
    const addInstantDelta = (accId, d) => {
      if (!accId) return;
      instantDeltas[accId] = (instantDeltas[accId] || 0) + d;
    };

    const treasuryDeltas = {}; // channel -> delta
    const addTreasuryDelta = (ch, d) => {
      if (!ch || ch === 'instantBalance') return;
      treasuryDeltas[ch] = (treasuryDeltas[ch] || 0) + d;
    };
    const newTreasuryHistory = [];
    const txIdsToRemove = new Set();
    const newExtraTxs = [];

    // 3a. Old source reversal deltas
    appendSourceReversalMutations({
      currentInfo,
      tx,
      rawAmt: origRawAmt,
      clientLabel: resolvedClient?.name || tx.customerName || '',
      nowIso,
      actionLabel: 'تعديل مسار شحن',
      refundShopWalletId,
      refundInstapayId,
      refundInstantId,
      refundTreasuryKey,
      addShopDelta,
      addInstapayDelta,
      addInstantDelta,
      addTreasuryDelta,
      txIdsToRemove,
      newTreasuryHistory
    });

    // 3b. New source forward deltas + supplier transfer + updated tx fields
    let updatedTxFields = {
      ...(resolvedClient && !tx.clientId && !tx.customerId
        ? { clientId: resolvedClient.id, customerId: resolvedClient.id }
        : {}),
      walletId: resolvedWallet?.id ?? tx.walletId ?? null,
      walletPhone: resolvedWallet?.phoneNumber ?? tx.walletPhone ?? '',
      walletLabel: resolvedWallet?.label ?? tx.walletLabel ?? '',
      amount: finalClientAmt,
      rawAmount: rawAmt,
      hasPresetClientCommission: Boolean(nextHasPresetClientComm),
      clientCommissionMode: nextHasPresetClientComm ? nextClientCommMode : 'none',
      clientCommissionFactor: nextHasPresetClientComm ? nextClientCommFactor : null,
      clientCommissionAmt: nextHasPresetClientComm ? (Number(nextClientCommAmt) || 0) : 0
    };
    let createdSupTransfer = null;

    if (nextSource === 'supplier' && targetSupplierObj) {
      const nextSupAmt = Number(supplierAmount) > 0 ? Number(supplierAmount) : rawAmt;
      const cleanCode = String(supplierCode || '').trim() || `TR-${Math.floor(100000 + Math.random() * 900000)}`;
      const shiftMeta = resolveActiveEntityShiftMeta(targetSupplierObj, txDateIso);
      const isPaid = supplierPayStatus === 'paid';
      const supPayAccountLabel =
        supShopWalletObj ? (supShopWalletObj.label?.trim() || supShopWalletObj.phoneNumber) :
        supInstapayObj ? supInstapayObj.accountName :
        supInstantObj ? (supInstantObj.label?.trim() || supInstantObj.phoneNumber) : '';

      createdSupTransfer = {
        id: `str-${Date.now()}`,
        supplierId: targetSupplierObj.id,
        supplierName: targetSupplierObj.name,
        amount: nextSupAmt,
        rawAmount: rawAmt,
        clientAmount: finalClientAmt,
        hasPresetClientCommission: Boolean(nextHasPresetClientComm),
        clientCommissionMode: nextHasPresetClientComm ? nextClientCommMode : 'none',
        clientCommissionFactor: nextHasPresetClientComm ? nextClientCommFactor : null,
        clientCommissionAmt: nextHasPresetClientComm ? (Number(nextClientCommAmt) || 0) : 0,
        shopProfit: Number((finalClientAmt - nextSupAmt).toFixed(2)),
        commissionMode: supplierCommissionMode || 'none',
        commissionAmt: Number(supplierCommissionAmt) || 0,
        clientId: resolvedClient?.id || tx.clientId || null,
        clientName: resolvedClient?.name || tx.customerName || '',
        walletId: resolvedWallet?.id || null,
        recipientPhone: resolvedWallet?.phoneNumber || tx.walletPhone || '',
        recipientName: resolvedClient?.name || tx.customerName || 'عميل',
        recipientType: 'client',
        transactionCode: cleanCode,
        paymentStatus: isPaid ? 'paid' : 'deferred',
        paidAmount: isPaid ? nextSupAmt : 0,
        supplierPaidAmount: isPaid ? nextSupAmt : 0,
        supplierPayRawAmount: isPaid ? nextSupAmt : 0,
        remainingAmount: isPaid ? 0 : nextSupAmt,
        supplierPayMethod: isPaid ? (supplierPayMethod || 'cash') : null,
        supplierPayWalletId: isPaid && supTargetChannel === 'vodafoneCash' ? (supShopWalletObj?.id || null) : null,
        supplierPayInstapayAccountId: isPaid && supTargetChannel === 'instapay' ? (supInstapayObj?.id || null) : null,
        supplierPayInstantBalanceAccountId: isPaid && supTargetChannel === 'instantBalance' ? (supInstantObj?.id || null) : null,
        supplierPayAccountLabel: isPaid ? supPayAccountLabel : null,
        alsoRecordedOnClient: true,
        shiftId: shiftMeta.shiftId,
        shiftBusinessDate: shiftMeta.shiftBusinessDate,
        notes: (notes || '').trim(),
        date: txDateIso,
        dateOnly: txDateOnly,
        time: tx.time || formatTimeArabic(txDateIso),
        createdAt: nowIso
      };

      if (isPaid && supPayAmt > 0) {
        if (supTargetChannel === 'vodafoneCash' && supShopWalletObj) {
          addShopDelta(supShopWalletObj.id, -supPayAmt, 0);
          newExtraTxs.push({
            id: `tx-suppay-${Date.now()}`,
            walletId: supShopWalletObj.id,
            walletPhone: supShopWalletObj.phoneNumber || '',
            walletLabel: supShopWalletObj.label || '',
            customerId: targetSupplierObj.id,
            customerName: targetSupplierObj.name,
            type: 'purchase_payment',
            isShopWallet: true,
            amount: supPayAmt,
            date: txDateIso,
            dateOnly: txDateOnly,
            time: formatTimeArabic(txDateIso),
            notes: `سداد فوري للمورد: ${targetSupplierObj.name} (تعديل مسار شحن ${createdSupTransfer.recipientName})`
          });
        } else if (supTargetChannel === 'instapay' && supInstapayObj) {
          addInstapayDelta(supInstapayObj.id, -supPayAmt);
        } else if (supTargetChannel === 'instantBalance' && supInstantObj) {
          addInstantDelta(supInstantObj.id, -supPayAmt);
        }
        addTreasuryDelta(supTargetChannel, -supPayAmt);
        const sourceDetail = supPayAccountLabel
          ? `${getPaymentMethodLabel(supplierPayMethod)} (${supPayAccountLabel})`
          : getPaymentMethodLabel(supplierPayMethod);
        newTreasuryHistory.push({
          id: `mov-${Date.now()}-reroute-suppay`,
          date: nowIso,
          type: 'supplier_payment',
          channel: supTargetChannel,
          amount: supPayAmt,
          isIncrease: false,
          notes: `سداد فوري للمورد: ${targetSupplierObj.name} عبر ${sourceDetail} (تعديل مسار شحن)`
        });
      }

      const newSourceLabel = `مورد: ${targetSupplierObj.name}`;

      updatedTxFields = {
        ...updatedTxFields,
        rechargeSource: 'supplier',
        supplierId: targetSupplierObj.id,
        supplierName: targetSupplierObj.name,
        supplierTransferId: createdSupTransfer.id,
        supplierTransactionCode: createdSupTransfer.transactionCode,
        sourceChannel: null,
        isInstapayFunded: false,
        sourceShopWalletId: null,
        sourceInstapayAccountId: null,
        sourceInstantBalanceAccountId: null,
        linkedShopOutgoingTxId: null,
        unregisteredPhone: null,
        unregisteredPayMethod: null,
        unregisteredInstapayAccountId: null,
        unregisteredInstapayFeeAmount: 0,
        unregisteredPayoutAmount: null,
        unregisteredCommissionMode: 'none',
        unregisteredCommissionFactor: null,
        unregisteredCommissionAmt: 0,
        ...buildAuditUpdate(newSourceLabel)
      };
    } else if (nextSource === 'shop_balances') {
      let newOutgoingTx = null;
      if (sourceChannel === 'vodafone_cash' && nextShopWalletObj) {
        const wBal = getEffShopWalletBal(nextShopWalletObj.id);
        const wCurCB = (nextShopWalletObj.costBalance !== undefined && nextShopWalletObj.costBalance !== null
          ? Math.max(0, Number(nextShopWalletObj.costBalance) || 0)
          : Math.max(0, Number(nextShopWalletObj.balance) || 0)) + (shopWalletDeltas[nextShopWalletObj.id]?.costDelta || 0);
        const derivedSrcRate = shopSaleCostRate > 0
          ? Number(shopSaleCostRate)
          : (wBal > 0 ? Number((wCurCB / wBal).toFixed(6)) : (Number(nextShopWalletObj.lastCostRate) || 1));
        const derivedCostBasis = shopSaleCostBasis != null
          ? Number(shopSaleCostBasis)
          : Number((rawAmt * derivedSrcRate).toFixed(2));
        const derivedSaleAmount = shopSaleAmount != null ? Number(shopSaleAmount) : finalClientAmt;
        const derivedSaleProfit = shopSaleProfit != null
          ? Number(shopSaleProfit)
          : Number((derivedSaleAmount - derivedCostBasis).toFixed(2));

        addShopDelta(nextShopWalletObj.id, -rawAmt, -derivedCostBasis);
        addTreasuryDelta('vodafoneCash', -rawAmt);

        const srcWStats = calculateWalletStats({ ...nextShopWalletObj, isShopWallet: true }, transactions);
        newOutgoingTx = {
          id: `tx-${Date.now()}-shopsrc`,
          linkedRechargeTxId: tx.id,
          walletId: nextShopWalletObj.id,
          walletPhone: nextShopWalletObj.phoneNumber || '',
          walletLabel: nextShopWalletObj.label || '',
          customerId: 'shop',
          customerName: 'أرقام وخطوط المحل',
          type: 'transfer_out',
          isShopWallet: true,
          amount: rawAmt,
          fee: 0,
          costBasis: derivedCostBasis,
          costRate: derivedSrcRate,
          saleAmount: derivedSaleAmount,
          saleProfit: derivedSaleProfit,
          recipientPhone: resolvedWallet?.phoneNumber || tx.walletPhone || '',
          recipientClientId: resolvedClient?.id || tx.clientId || null,
          recipientClientName: resolvedClient?.name || tx.customerName || '',
          recipientWalletId: resolvedWallet?.id || null,
          limitAfter: Math.max(0, srcWStats.remainingLimit - rawAmt),
          transactionCode: `TR-${Math.floor(100000 + Math.random() * 900000)}`,
          notes: `تحويل شحن للعميل (${resolvedClient?.name || tx.customerName || ''} - ${resolvedWallet?.phoneNumber || ''})`,
          date: new Date(txTime - 50).toISOString(),
          dateOnly: txDateOnly,
          time: tx.time || formatTimeArabic(txDateIso),
          isSettled: false
        };
        newExtraTxs.push(newOutgoingTx);
      } else if (sourceChannel === 'instapay') {
        const derivedSrcRate = 1;
        const derivedCostBasis = rawAmt;
        const derivedSaleAmount = shopSaleAmount != null ? Number(shopSaleAmount) : finalClientAmt;
        const derivedSaleProfit = shopSaleProfit != null
          ? Number(shopSaleProfit)
          : Number((derivedSaleAmount - derivedCostBasis).toFixed(2));

        addInstapayDelta(nextInstapayObj?.id, -rawAmt, -derivedCostBasis);
        addTreasuryDelta('instapay', -rawAmt);

        if (nextInstapayObj && (shopSaleProfit != null || Math.abs(derivedSaleProfit) >= 0.01)) {
          newOutgoingTx = {
            id: `tx-${Date.now()}-instasrc`,
            linkedRechargeTxId: tx.id,
            walletId: nextInstapayObj.id,
            walletPhone: nextInstapayObj.handle || nextInstapayObj.phone || '',
            walletLabel: nextInstapayObj.accountName || 'إنستاباي',
            customerId: 'shop',
            customerName: 'أرقام وخطوط المحل',
            type: 'transfer_out',
            paymentMethod: 'instapay',
            instapayAccountId: nextInstapayObj.id,
            instapayAccountName: nextInstapayObj.accountName || 'إنستاباي',
            isShopInstapayOutgoing: true,
            amount: rawAmt,
            fee: 0,
            costBasis: derivedCostBasis,
            costRate: derivedSrcRate,
            saleAmount: derivedSaleAmount,
            saleProfit: derivedSaleProfit,
            recipientPhone: resolvedWallet?.phoneNumber || tx.walletPhone || '',
            recipientClientId: resolvedClient?.id || tx.clientId || null,
            recipientClientName: resolvedClient?.name || tx.customerName || '',
            recipientWalletId: resolvedWallet?.id || null,
            transactionCode: `INSTA-${Math.floor(100000 + Math.random() * 900000)}`,
            notes: `تحويل شحن إنستاباي للعميل (${resolvedClient?.name || tx.customerName || ''} - ${resolvedWallet?.phoneNumber || ''})`,
            date: new Date(txTime - 50).toISOString(),
            dateOnly: txDateOnly,
            time: tx.time || formatTimeArabic(txDateIso),
            isSettled: false
          };
          newExtraTxs.push(newOutgoingTx);
        }
      } else if (['fawry', 'obay', 'opay', 'masary'].includes(sourceChannel) && nextInstantObj) {
        addInstantDelta(nextInstantObj.id, -rawAmt);
      }

      const treasCh = sourceChannel === 'vodafone_cash' ? 'vodafoneCash' : sourceChannel === 'instapay' ? 'instapay' : 'instantBalance';
      const srcDesc = sourceChannel === 'vodafone_cash'
        ? `فودافون كاش ${nextShopWalletObj?.label || ''}`
        : sourceChannel === 'instapay'
        ? `إنستاباي ${nextInstapayObj?.accountName || ''}`
        : `${getInstantProvider(nextInstantObj?.provider)?.label || sourceChannel} ${nextInstantObj?.label || nextInstantObj?.phoneNumber || ''}`;

      newTreasuryHistory.push({
        id: `mov-${Date.now()}-reroute-shop`,
        date: nowIso,
        type: 'shop_recharge_out',
        channel: treasCh,
        amount: rawAmt,
        isIncrease: false,
        notes: `تعديل مسار شحن (${resolvedClient?.name || tx.customerName || ''}) ← من أرصدة المحل (${srcDesc})`
      });

      const newSourceLabel = `أرصدة المحل • ${srcDesc}`;

      updatedTxFields = {
        ...updatedTxFields,
        rechargeSource: 'shop_balances',
        sourceChannel,
        isInstapayFunded: sourceChannel === 'instapay',
        sourceShopWalletId: sourceChannel === 'vodafone_cash' ? (nextShopWalletObj?.id || null) : null,
        sourceInstapayAccountId: sourceChannel === 'instapay' ? (nextInstapayObj?.id || null) : null,
        sourceInstantBalanceAccountId: ['fawry', 'obay', 'opay', 'masary'].includes(sourceChannel) ? (nextInstantObj?.id || null) : null,
        linkedShopOutgoingTxId: newOutgoingTx?.id || null,
        supplierId: null,
        supplierName: null,
        supplierTransferId: null,
        supplierTransactionCode: null,
        unregisteredPhone: null,
        unregisteredPayMethod: null,
        unregisteredInstapayAccountId: null,
        unregisteredInstapayFeeAmount: 0,
        unregisteredPayoutAmount: null,
        unregisteredCommissionMode: 'none',
        unregisteredCommissionFactor: null,
        unregisteredCommissionAmt: 0,
        ...buildAuditUpdate(newSourceLabel)
      };
    } else if (nextSource === 'unregistered_client') {
      const ch = unregisteredPayMethod === 'instapay' ? 'instapay' : 'drawerCash';
      if (ch === 'instapay') {
        addInstapayDelta(nextInstapayObj?.id, -unregTotalOut);
      }
      addTreasuryDelta(ch, -unregTotalOut);
      newTreasuryHistory.push({
        id: `mov-${Date.now()}-reroute-unreg`,
        date: nowIso,
        type: 'unregistered_client_payout',
        channel: ch,
        amount: unregTotalOut,
        isIncrease: false,
        notes: `تعديل مسار شحن (${resolvedClient?.name || tx.customerName || ''}) ← من عميل غير مسجل${cleanUnregPhone ? ` (${cleanUnregPhone})` : ''}`
      });

      const newSourceLabel = `عميل غير مسجل${cleanUnregPhone ? ` (${cleanUnregPhone})` : ''}`;

      updatedTxFields = {
        ...updatedTxFields,
        rechargeSource: 'unregistered_client',
        unregisteredPhone: cleanUnregPhone || null,
        unregisteredPayMethod,
        unregisteredInstapayAccountId: unregisteredPayMethod === 'instapay' ? (nextInstapayObj?.id || null) : null,
        unregisteredInstapayFeeAmount: unregInstapayFeeAmt || 0,
        unregisteredPayoutAmount: unregBasePayout,
        unregisteredCommissionMode,
        unregisteredCommissionFactor: unregisteredCommissionMode !== 'none' ? unregisteredCommissionFactor : null,
        unregisteredCommissionAmt: unregisteredCommissionMode !== 'none' ? (Number(unregisteredCommissionAmt) || 0) : 0,
        supplierId: null,
        supplierName: null,
        supplierTransferId: null,
        supplierTransactionCode: null,
        sourceChannel: null,
        isInstapayFunded: false,
        sourceShopWalletId: null,
        sourceInstapayAccountId: null,
        sourceInstantBalanceAccountId: null,
        linkedShopOutgoingTxId: null,
        ...buildAuditUpdate(newSourceLabel)
      };
    }

    // 4. Commit all state mutations cleanly
    commitRechargeBalanceDeltas({
      shopWalletDeltas,
      instapayDeltas,
      instantDeltas,
      treasuryDeltas,
      newTreasuryHistory,
      nowIso
    });

    if (currentInfo.supplierTransferRecord || createdSupTransfer) {
      const oldSupId = currentInfo.supplierObj?.id || tx.supplierId || null;
      const oldTransferId = currentInfo.supplierTransferRecord?.id || tx.supplierTransferId || null;
      if (oldTransferId) {
        autoLinkedSupplierTransfersRef.current.add(oldTransferId);
      }
      setSuppliers(prev => prev.map(s => {
        let nextTransfers = s.transfers || [];
        if (oldTransferId && (s.id === oldSupId || nextTransfers.some(t => t.id === oldTransferId))) {
          nextTransfers = nextTransfers.filter(t => t.id !== oldTransferId);
        }
        if (createdSupTransfer && s.id === createdSupTransfer.supplierId) {
          nextTransfers = [createdSupTransfer, ...nextTransfers];
        }
        return nextTransfers === s.transfers ? s : { ...s, transfers: nextTransfers };
      }));
    }

    const updatedTx = { ...tx, ...updatedTxFields };
    const nextTransactionsSnapshot = (() => {
      const cleaned = transactions.filter(t => !txIdsToRemove.has(t.id));
      const mapped = cleaned.map(t => (t.id === tx.id ? updatedTx : t));
      return newExtraTxs.length > 0 ? [...newExtraTxs, ...mapped] : mapped;
    })();

    if (resolvedClient && (createdClientWallet || (resolvedClient.dailyClosings || []).length > 0)) {
      setClients(prev => {
        let didUpdate = false;
        const next = prev.map(c => {
          if (c.id !== resolvedClient.id) return c;
          const nextWallets = createdClientWallet ? [...(c.wallets || []), createdClientWallet] : c.wallets;
          const clientWithWallets = createdClientWallet ? { ...c, wallets: nextWallets } : c;
          const nextClosings = applyRerouteToClientClosings({
            client: clientWithWallets,
            originalTx: tx,
            updatedTx,
            transactionsBefore: transactions,
            transactionsAfter: nextTransactionsSnapshot,
            commissionMode: c.commissionMode || 'deduct',
            commissionPercent: c.commissionPercent || '0.995'
          });
          if (!createdClientWallet && nextClosings === c.dailyClosings) {
            return c;
          }
          didUpdate = true;
          return {
            ...clientWithWallets,
            dailyClosings: nextClosings
          };
        });
        if (didUpdate) {
          const updated = next.find(c => c.id === resolvedClient.id);
          if (updated) realtime.saveClient(updated);
        }
        return didUpdate ? next : prev;
      });
    }

    txIdsToRemove.forEach(id => realtime.deleteTransaction(id));
    setTransactions(prev => {
      const cleaned = prev.filter(t => !txIdsToRemove.has(t.id));
      const mapped = cleaned.map(t => (t.id === tx.id ? updatedTx : t));
      return newExtraTxs.length > 0 ? [...newExtraTxs, ...mapped] : mapped;
    });
    newExtraTxs.forEach(extraTx => realtime.addTransaction(extraTx));
    setClientArchives(prev => applyRerouteToClientArchives(prev, tx, updatedTx));

    const feedbackParts = [
      rerouteSourceChanged ? updatedTxFields.rerouteNote : null,
      phoneChangeNote || null,
      amountChangeNote || null
    ].filter(Boolean);
    showToast(
      feedbackParts.join(' • ') || updatedTxFields.rerouteNote || 'تم تعديل مسار الشحن وتحديث الأرشيف والأرصدة بالكامل بنجاح!',
      'success'
    );
    return updatedTx;
  };

  /**
   * Completely cancels a client recharge operation as if it never happened:
   * refunds the funding balance (shop wallet/instapay/master/drawer or removes supplier debt),
   * deletes linked outgoing/supplier-pay transactions, and removes matching archive records.
   */
  const cancelClientRecharge = (txId, refundAccountId = null) => {
    if (!requirePermission('allowDelete', 'إلغاء عملية الشحن')) return false;
    const tx = transactions.find(t => t.id === txId);
    if (!tx || tx.type !== 'recharge' || tx.isShopWallet) {
      showToast('لم يتم العثور على عملية الشحن المطلوب إلغاؤها', 'error');
      return false;
    }

    const currentInfo = resolveRechargeCurrentSource(tx, {
      transactions,
      suppliers,
      shopWallets,
      instapayAccounts,
      instantBalanceAccounts
    });
    const resolvedClient = clients.find(c => c.id === (tx.clientId || tx.customerId));
    const rawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
    const nowIso = new Date().toISOString();

    const {
      refundShopWalletId,
      refundInstapayId,
      refundInstantId,
      refundTreasuryKey
    } = resolveRechargeRefundRouting(currentInfo, refundAccountId);

    const shopWalletDeltas = {};
    const addShopDelta = (wId, balD, costD) => {
      if (!wId) return;
      if (!shopWalletDeltas[wId]) shopWalletDeltas[wId] = { balDelta: 0, costDelta: 0 };
      shopWalletDeltas[wId].balDelta += balD;
      shopWalletDeltas[wId].costDelta += costD;
    };
    const instapayDeltas = {};
    const addInstapayDelta = (accId, d) => {
      if (!accId) return;
      instapayDeltas[accId] = (instapayDeltas[accId] || 0) + d;
    };
    const instantDeltas = {};
    const addInstantDelta = (accId, d) => {
      if (!accId) return;
      instantDeltas[accId] = (instantDeltas[accId] || 0) + d;
    };
    const treasuryDeltas = {};
    const addTreasuryDelta = (ch, d) => {
      if (!ch || ch === 'instantBalance') return;
      treasuryDeltas[ch] = (treasuryDeltas[ch] || 0) + d;
    };
    const newTreasuryHistory = [];
    const txIdsToRemove = new Set([tx.id]);

    appendSourceReversalMutations({
      currentInfo,
      tx,
      rawAmt,
      clientLabel: resolvedClient?.name || tx.customerName || '',
      nowIso,
      actionLabel: 'إلغاء عملية شحن',
      refundShopWalletId,
      refundInstapayId,
      refundInstantId,
      refundTreasuryKey,
      addShopDelta,
      addInstapayDelta,
      addInstantDelta,
      addTreasuryDelta,
      txIdsToRemove,
      newTreasuryHistory
    });

    commitRechargeBalanceDeltas({
      shopWalletDeltas,
      instapayDeltas,
      instantDeltas,
      treasuryDeltas,
      newTreasuryHistory,
      nowIso
    });

    if (currentInfo.supplierTransferRecord || tx.supplierTransferId) {
      const oldSupId = currentInfo.supplierObj?.id || tx.supplierId || null;
      const oldTransferId = currentInfo.supplierTransferRecord?.id || tx.supplierTransferId || null;
      if (oldTransferId) {
        autoLinkedSupplierTransfersRef.current.add(oldTransferId);
      }
      setSuppliers(prev => prev.map(s => {
        if (!oldTransferId || (s.id !== oldSupId && !(s.transfers || []).some(t => t.id === oldTransferId))) {
          return s;
        }
        return {
          ...s,
          transfers: (s.transfers || []).filter(t => t.id !== oldTransferId)
        };
      }));
    }

    txIdsToRemove.forEach(id => realtime.deleteTransaction(id));
    setTransactions(prev => prev.filter(t => !txIdsToRemove.has(t.id)));
    setClientArchives(prev => removeRechargeFromClientArchives(prev, tx));

    // If the client now has zero remaining unsettled debt/credit after cancellation, revert status to 'عادي'
    if (resolvedClient) {
      const walletIdsSet = new Set((resolvedClient.wallets || []).map(w => w.id));
      const settledTs = resolvedClient.settledAt ? new Date(resolvedClient.settledAt).getTime() : 0;
      const exDebt = Number(resolvedClient.excessDebt) || 0;
      const exCredit = Number(resolvedClient.excessCredit) || 0;
      let cutoff = settledTs;
      if (exCredit > 0 && resolvedClient.excessCreditDate) cutoff = new Date(resolvedClient.excessCreditDate).getTime();
      else if (exDebt > 0 && resolvedClient.excessDebtDate) cutoff = new Date(resolvedClient.excessDebtDate).getTime();

      const remainingClientTxs = transactions.filter(t => {
        if (!t || txIdsToRemove.has(t.id) || t.isSettled || t.isShopWallet) return false;
        const belongs =
          walletIdsSet.has(t.walletId) ||
          t.clientId === resolvedClient.id ||
          t.customerId === resolvedClient.id;
        if (!belongs) return false;
        if (cutoff === 0) return true;
        return new Date(t.date).getTime() > cutoff;
      });

      const remRecharges = remainingClientTxs.filter(t => t.type === 'recharge' || t.type === 'limit_reset');
      const remPayments = remainingClientTxs.filter(t => t.type === 'client_payment');
      const remAssigned = remainingClientTxs.filter(t => t.type === 'assigned_debt');

      const cMode = resolvedClient.commissionMode || storage.getScopedMeta(`elaasar_client_commission_mode_${resolvedClient.id}`) || 'deduct';
      const cFactor = resolvedClient.commissionPercent || storage.getScopedMeta(`elaasar_client_commission_${resolvedClient.id}`) || '0.995';
      const remTot = calculateClientCycleTotals(remRecharges, cMode, cFactor, {
        clientWallets: resolvedClient.wallets
      });
      const remPaid = remPayments.reduce((s, p) => s + (p.isCreditorPayout ? -(Number(p.amount) || 0) : (Number(p.amount) || 0)), 0);
      const remAssignAmt = remAssigned.reduce((s, a) => s + (Number(a.amount) || 0), 0);
      const remNet = exDebt > 0
        ? Math.max(0, exDebt + remRecharges.reduce((s, r) => s + (Number(r.amount) || 0), 0) - remPaid)
        : exCredit > 0
        ? (exCredit - remRecharges.reduce((s, r) => s + (Number(r.amount) || 0), 0) - remPayments.filter(p => p.isCreditorPayout).reduce((s, p) => s + (Number(p.amount) || 0), 0))
        : (remTot.finalAmount + remAssignAmt - remPaid);

      if (Math.abs(remNet) <= 0.009) {
        updateClient(resolvedClient.id, { clientType: 'عادي' }, { internal: true, silentToast: true });
      }
    }

    showToast('تم إلغاء العملية واسترداد رصيدها بالكامل كأن شيئاً لم يكن!', 'success');
    return true;
  };

  /**
   * Opens a confirmation popup before completely cancelling and reversing a client recharge.
   */
  const promptCancelClientRecharge = async (txOrId) => {
    if (!requirePermission('allowDelete', 'إلغاء عملية الشحن')) return false;
    const txId = typeof txOrId === 'string' ? txOrId : txOrId?.id;
    const liveTx = transactions.find(t => t.id === txId && t.type === 'recharge' && !t.isShopWallet);
    if (!liveTx) {
      showToast('لم يتم العثور على عملية الشحن', 'error');
      return false;
    }

    const currentInfo = resolveRechargeCurrentSource(liveTx, {
      transactions,
      suppliers,
      shopWallets,
      instapayAccounts,
      instantBalanceAccounts
    });
    const rawAmt = Number(liveTx.rawAmount) > 0 ? Number(liveTx.rawAmount) : Number(liveTx.amount) || 0;
    const targetLabel = liveTx.walletPhone || liveTx.customerName || 'العميل';

    const confirmed = await askConfirm({
      title: 'إلغاء العملية واسترداد الرصيد',
      message: `هل أنت متأكد من إلغاء هذه العملية (${targetLabel} بقيمة ${formatCurrency(rawAmt)})؟`,
      details: `${currentInfo.refundSummary} — سيتم حذف العملية وإرجاع الرصيد والأرصدة كأن شيئاً لم يكن.`,
      type: 'danger',
      confirmText: 'نعم، إلغاء العملية',
      cancelText: 'تراجع'
    });

    if (!confirmed) return false;
    return cancelClientRecharge(liveTx.id);
  };

  /**
   * Records an existing unlinked supplier-to-client transfer as debt onto the matched client.
   */
  const recordExistingSupplierTransferOnClient = (supplierId, transferId, overrideClientId = null, overrideWalletId = null) => {
    const supplier = suppliers.find(s => s.id === supplierId);
    const tr = supplier?.transfers?.find(t => t.id === transferId);
    if (!supplier || !tr) {
      showToast('لم يتم العثور على سجل التحويل الخاص بالمورد', 'error');
      return null;
    }

    const resolved = resolveShopClientAndWallet({
      clientId: overrideClientId || tr.clientId,
      walletId: overrideWalletId || tr.walletId,
      recipientPhone: tr.recipientPhone,
      recipientName: tr.recipientName || tr.clientName
    });
    const targetClient = resolved.client;
    const targetWallet = resolved.wallet || targetClient?.wallets?.[0] || null;

    if (!targetClient) {
      showToast('لم يتم العثور على عميل مسجل مطابق لهذه التحويلة', 'error');
      return null;
    }

    const clientAmt = Number(tr.clientAmount ?? tr.rawAmount ?? tr.amount) || 0;
    const rawAmt = Number(tr.rawAmount ?? tr.amount) || clientAmt;
    const tx = addRecharge({
      walletId: targetWallet?.id || null,
      clientId: targetClient.id,
      amount: clientAmt,
      rawAmount: rawAmt,
      hasPresetClientCommission: Boolean(tr.hasPresetClientCommission || tr.clientCommissionMode !== undefined),
      clientCommissionMode: tr.clientCommissionMode || 'none',
      clientCommissionAmt: Number(tr.clientCommissionAmt) || 0,
      paymentType: 'deferred',
      rechargeSource: 'supplier',
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierTransferId: tr.id,
      supplierTransactionCode: tr.transactionCode,
      notes: `محوّل من ${supplier.name}${tr.transactionCode ? ` - كود ${tr.transactionCode}` : ''}${tr.notes ? ` - ${tr.notes}` : ''}`,
      date: tr.date || new Date().toISOString()
    });

    if (tx) {
      setSuppliers(prev =>
        prev.map(s =>
          s.id === supplierId
            ? {
                ...s,
                transfers: (s.transfers || []).map(t =>
                  t.id === transferId
                    ? {
                        ...t,
                        clientId: targetClient.id,
                        clientName: targetClient.name,
                        walletId: targetWallet?.id || t.walletId || null,
                        alsoRecordedOnClient: true
                      }
                    : t
                )
              }
            : s
        )
      );
    }
    return tx;
  };

  // Automatically sync any unlinked deferred supplier-to-client transfers onto the shop client as 'مدين'
  useEffect(() => {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (currentUser?.uid && (!cloudHydrated || (!serverSyncedOnceRef.current && !isOffline))) return;
    if (!Array.isArray(suppliers) || suppliers.length === 0 || !Array.isArray(clients) || clients.length === 0) return;

    const toSync = [];
    for (const sup of suppliers) {
      for (const tr of (sup.transfers || [])) {
        if (!tr || tr.clientPaymentType === 'immediate' || tr.clientSyncDismissed || tr.alsoRecordedOnClient) continue;
        if (dismissedArchiveIds?.has(tr.id)) continue;
        if (autoLinkedSupplierTransfersRef.current.has(tr.id)) continue;

        const { client: targetClient, wallet: targetWallet } = resolveShopClientAndWallet({
          clientId: tr.clientId,
          walletId: tr.walletId,
          recipientPhone: tr.recipientPhone,
          recipientName: tr.recipientName || tr.clientName
        });
        if (!targetClient) continue;

        const targetWalletIds = new Set((targetClient.wallets || []).map(w => w.id));
        const trTime = new Date(tr.date || tr.createdAt || 0).getTime();

        let settledAt = targetClient.settledAt;
        if (!settledAt) {
          try {
            settledAt = localStorage.getItem(`elaasar_client_settled_at_${targetClient.id}`);
          } catch {
            settledAt = null;
          }
        }
        const settledTime = settledAt ? new Date(settledAt).getTime() : 0;
        if (settledTime > 0 && trTime > 0 && trTime <= settledTime) {
          autoLinkedSupplierTransfersRef.current.add(tr.id);
          continue;
        }

        const expectedAmt = Number(tr.clientAmount ?? tr.rawAmount ?? tr.amount) || 0;
        const rawAmt = Number(tr.rawAmount ?? tr.amount) || expectedAmt;
        if (expectedAmt <= 0) continue;

        const alreadyTx = (transactions || []).some(t => {
          if (t.type !== 'recharge' && t.type !== 'limit_reset') return false;
          if (t.isShopWallet) return false;
          const belongs = targetWalletIds.has(t.walletId) || t.customerId === targetClient.id || t.clientId === targetClient.id;
          if (!belongs) return false;
          if (t.supplierTransferId && t.supplierTransferId === tr.id) return true;
          if (tr.transactionCode && typeof t.notes === 'string' && t.notes.includes(tr.transactionCode)) return true;
          const tTime = new Date(t.date || 0).getTime();
          if (
            (Math.abs((Number(t.amount) || 0) - expectedAmt) < 0.01 ||
              Math.abs((Number(t.amount) || 0) - rawAmt) < 0.01) &&
            Math.abs(tTime - trTime) < 10000
          ) {
            return true;
          }
          return false;
        });

        const alreadyClosedArchive = Boolean(
          tr.transactionCode &&
          (clientArchives || []).some(a => a.clientId === targetClient.id && a.isClosedCycle && typeof a.notes === 'string' && a.notes.includes(tr.transactionCode))
        );

        if (alreadyTx || alreadyClosedArchive) {
          autoLinkedSupplierTransfersRef.current.add(tr.id);
          continue;
        }

        autoLinkedSupplierTransfersRef.current.add(tr.id);
        const finalWallet = targetWallet || targetClient.wallets?.[0] || null;
        const excessDebtTime = targetClient.excessDebtDate ? new Date(targetClient.excessDebtDate).getTime() : 0;
        const excessCreditTime = targetClient.excessCreditDate ? new Date(targetClient.excessCreditDate).getTime() : 0;
        const cutoffMax = Math.max(settledTime || 0, excessDebtTime || 0, excessCreditTime || 0);
        const safeTime = Math.max(trTime || Date.now(), cutoffMax + 1000);
        const safeDate = new Date(safeTime);

        toSync.push({
          sup,
          tr,
          targetClient,
          targetWallet: finalWallet,
          expectedAmt,
          rawAmt,
          safeDate,
          dateOnly: getLocalDateString(safeDate),
          timeStr: formatTimeArabic(safeDate)
        });
      }
    }

    if (toSync.length === 0) return;

    const nowStamp = Date.now();
    const newTxs = [];
    const newArchives = [];
    const syncedClientIds = new Set();
    const transferUpdates = new Map();

    toSync.forEach((item, idx) => {
      const { sup, tr, targetClient, targetWallet, expectedAmt, rawAmt, safeDate, dateOnly, timeStr } = item;
      const activeShiftMeta = resolveActiveClientShiftMeta(targetClient, safeDate);
      const effectiveDateOnly = activeShiftMeta.shiftBusinessDate || dateOnly;
      const txId = `tx-rc-${nowStamp}-${idx}`;
      newTxs.push({
        id: txId,
        walletId: targetWallet?.id || null,
        walletPhone: targetWallet?.phoneNumber || targetClient.whatsappPhone || '',
        walletLabel: targetWallet?.label || 'حساب العميل المباشر',
        customerId: targetClient.id,
        clientId: targetClient.id,
        customerName: targetClient.name,
        shiftId: activeShiftMeta.shiftId,
        shiftBusinessDate: activeShiftMeta.shiftBusinessDate,
        type: 'recharge',
        isShopWallet: false,
        amount: expectedAmt,
        rawAmount: rawAmt,
        hasPresetClientCommission: Boolean(tr.hasPresetClientCommission || tr.clientCommissionMode !== undefined),
        clientCommissionMode: tr.clientCommissionMode || 'none',
        clientCommissionFactor: tr.clientCommissionMode ? (tr.clientCommissionFactor || '0.995') : null,
        clientCommissionAmt: Number(tr.clientCommissionAmt) || 0,
        limitAfter: 200000,
        transactionCode: `RC-${Math.floor(100000 + Math.random() * 900000)}`,
        paymentType: 'deferred',
        paidImmediately: false,
        rechargeSource: 'supplier',
        supplierId: sup.id,
        supplierName: sup.name,
        supplierTransferId: tr.id,
        supplierTransactionCode: tr.transactionCode || null,
        notes: `محوّل من ${sup.name}${tr.transactionCode ? ` - كود ${tr.transactionCode}` : ''}${tr.notes ? ` - ${tr.notes}` : ''}`,
        date: safeDate.toISOString(),
        dateOnly: effectiveDateOnly,
        time: timeStr,
        isSettled: false
      });

      newArchives.push({
        id: `arch-${nowStamp}-${idx}-${Math.floor(1000 + Math.random() * 9000)}`,
        transactionId: txId,
        clientId: targetClient.id,
        clientName: targetClient.name,
        cycleType: `محوّل من ${sup.name}`,
        operationCategory: 'recharge',
        debtBefore: 0,
        creditBefore: 0,
        amountPaid: 0,
        rechargeAmount: expectedAmt,
        rawRechargeAmount: rawAmt,
        rawAmount: rawAmt,
        paymentMethod: 'recharge',
        excessAmount: 0,
        finalBalance: expectedAmt,
        resultingType: 'مدين',
        supplierId: sup.id,
        supplierName: sup.name,
        walletPhone: targetWallet?.phoneNumber || '',
        walletLabel: targetWallet?.label || '',
        notes: `محوّل من ${sup.name}`,
        date: safeDate.toISOString(),
        dateOnly,
        time: timeStr
      });

      syncedClientIds.add(targetClient.id);
      transferUpdates.set(tr.id, {
        clientId: targetClient.id,
        clientName: targetClient.name,
        walletId: targetWallet?.id || tr.walletId || null,
        alsoRecordedOnClient: true
      });
    });

    setTransactions(prev => [...newTxs, ...prev]);
    newTxs.forEach(t => realtime.addTransaction(t));
    setClientArchives(prev => [...newArchives, ...prev]);
    setClients(prev =>
      prev.map(c => {
        if (!syncedClientIds.has(c.id)) return c;
        const updated = { ...c, clientType: 'مدين', excessCredit: null, excessCreditDate: null };
        realtime.saveClient(updated);
        return updated;
      })
    );
    setSuppliers(prev =>
      prev.map(s => ({
        ...s,
        transfers: (s.transfers || []).map(tr =>
          transferUpdates.has(tr.id) ? { ...tr, ...transferUpdates.get(tr.id) } : tr
        )
      }))
    );
  }, [currentUser?.uid, cloudHydrated, suppliers, clients, transactions, clientArchives, dismissedArchiveIds]);

  // Auto-reconcile any client recharge transactions whose walletId pointed to an older/wrong shift
  // back to the client's matching same-shift/same-day wallet cleanly & idempotently.
  useEffect(() => {
    if (currentUser?.uid && !cloudHydrated) return;
    const res = reconcileCrossShiftRechargeWallets({ clients, transactions });
    if (!res.changed) return;

    setTransactionsRaw(res.nextTransactions);
    if (res.repairedPairs.length > 0) {
      setClientArchives(prev => {
        let next = prev;
        for (const pair of res.repairedPairs) {
          next = applyRerouteToClientArchives(next, pair.originalTx, pair.updatedTx);
        }
        return next;
      });
    }

    const pairsByClientId = new Map();
    for (const pair of res.repairedPairs) {
      if (!pair?.clientId) continue;
      const list = pairsByClientId.get(pair.clientId) || [];
      list.push(pair);
      pairsByClientId.set(pair.clientId, list);
    }

    const baseClients = res.clientsChanged ? res.nextClients : clients;
    let didClientChange = res.clientsChanged;
    const finalClients = baseClients.map(c => {
      const pairs = pairsByClientId.get(c.id);
      if (!pairs || pairs.length === 0 || (c.dailyClosings || []).length === 0) {
        return c;
      }
      let nextClosings = c.dailyClosings;
      for (const pair of pairs) {
        nextClosings = applyRerouteToClientClosings({
          client: { ...c, dailyClosings: nextClosings },
          originalTx: pair.originalTx,
          updatedTx: pair.updatedTx,
          transactionsBefore: transactions,
          transactionsAfter: res.nextTransactions,
          commissionMode: c.commissionMode || 'deduct',
          commissionPercent: c.commissionPercent || '0.995'
        });
      }
      if (nextClosings !== c.dailyClosings) {
        didClientChange = true;
        return { ...c, dailyClosings: nextClosings };
      }
      return c;
    });

    if (didClientChange) {
      setClients(finalClients);
      for (const c of finalClients) {
        if (pairsByClientId.has(c.id)) {
          realtime.saveClient(c);
        }
      }
    }
  }, [currentUser?.uid, cloudHydrated, clients, transactions]);

  const addSupplierPayment = (supplierId, {
    amount,
    rawAmount = null,
    paymentMethod = 'cash',
    shopWalletId = null,
    instapayAccountId = null,
    instantBalanceAccountId = null,
    commissionMode = 'none',
    commissionAmt = 0,
    isDebtorCollection = false,
    payToClientId = null,
    payToSupplierId = null,
    notes = '',
    date = null
  }) => {
    if (!requirePermission('allowPurchasesAndSuppliers')) return null;
    const supplier = suppliers.find(s => s.id === supplierId);
    if (!supplier) return null;
    const numAmount = Number(amount) || 0;
    if (numAmount <= 0) {
      showToast('يرجى إدخال مبلغ صحيح أكبر من 0', 'error');
      return null;
    }

    const recipientClient = payToClientId ? clients.find(c => c.id === payToClientId) : null;
    const recipientSupplier = payToSupplierId ? suppliers.find(s => s.id === payToSupplierId) : null;
    const isPayToClient = Boolean(payToClientId);
    const isPayToOtherSupplier = Boolean(payToSupplierId);
    const isCrossEntity = isPayToClient || isPayToOtherSupplier;

    if (isPayToClient && isPayToOtherSupplier) {
      showToast('اختر جهة تسديد واحدة فقط', 'error');
      return null;
    }
    if (isPayToClient && !recipientClient) {
      showToast('العميل المسدد له غير موجود', 'error');
      return null;
    }
    if (isPayToOtherSupplier) {
      if (!recipientSupplier) {
        showToast('المورد المسدد له غير موجود', 'error');
        return null;
      }
      if (recipientSupplier.id === supplier.id) {
        showToast('لا يمكن تسديد المورد لنفسه. اختر مورداً آخر.', 'error');
        return null;
      }
    }

    const cashMoved = rawAmount != null && Number(rawAmount) > 0 ? Number(rawAmount) : numAmount;
    const channelMap = {
      cash: 'drawerCash',
      vodafone_cash: 'vodafoneCash',
      wallet: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance',
      opay: 'instantBalance'
    };
    const targetChannel = isCrossEntity ? null : (channelMap[paymentMethod] || 'drawerCash');

    const selectedWalletObj = !isCrossEntity && targetChannel === 'vodafoneCash' && shopWalletId
      ? shopWallets.find(w => w.id === shopWalletId)
      : (!isCrossEntity && targetChannel === 'vodafoneCash' && shopWallets.length === 1 ? shopWallets[0] : null);
    const selectedInstapayObj = !isCrossEntity && targetChannel === 'instapay' && instapayAccountId
      ? instapayAccounts.find(a => a.id === instapayAccountId)
      : (!isCrossEntity && targetChannel === 'instapay' && instapayAccounts.length === 1 ? instapayAccounts[0] : null);
    const selectedInstantObj = !isCrossEntity && targetChannel === 'instantBalance' && instantBalanceAccountId
      ? instantBalanceAccounts.find(a => a.id === instantBalanceAccountId)
      : null;

    // Validate outbound payments against sub-account / daily & monthly limits / treasury balances
    if (!isCrossEntity && !isDebtorCollection) {
      if (targetChannel === 'vodafoneCash' && selectedWalletObj) {
        const wBal = Math.max(0, Number(selectedWalletObj.balance) || 0);
        const wStats = calculateWalletStats({ ...selectedWalletObj, isShopWallet: true }, transactions);
        if (cashMoved > wBal) {
          showToast(`رصيد السيولة في خط (${selectedWalletObj.label}) هو (${formatCurrency(wBal)}) ولا يكفي لسداد (${formatCurrency(cashMoved)})!`, 'error');
          return null;
        }
        if (cashMoved > wStats.remainingDailyTransfer) {
          showToast(`المبلغ يتجاوز الحد اليومي المتاح لخط (${selectedWalletObj.label}) (المتبقي اليوم: ${formatCurrency(wStats.remainingDailyTransfer)})!`, 'error');
          return null;
        }
        if (cashMoved > wStats.remainingLimit) {
          showToast(`المبلغ يتجاوز الليميت الشهري المتاح لخط (${selectedWalletObj.label}) (${formatCurrency(wStats.remainingLimit)})!`, 'error');
          return null;
        }
      } else if (targetChannel === 'instapay' && selectedInstapayObj) {
        const ipaBal = Math.max(0, Number(selectedInstapayObj.balance) || 0);
        if (cashMoved > ipaBal) {
          showToast(`رصيد حساب إنستاباي (${selectedInstapayObj.accountName}) هو (${formatCurrency(ipaBal)}) ولا يكفي لسداد (${formatCurrency(cashMoved)})!`, 'error');
          return null;
        }
      } else if (targetChannel === 'instantBalance' && selectedInstantObj) {
        const instBal = Math.max(0, Number(selectedInstantObj.balance) || 0);
        if (cashMoved > instBal) {
          showToast(`رصيد حساب ${selectedInstantObj.label || selectedInstantObj.phoneNumber} (${formatCurrency(instBal)}) لا يكفي لسداد (${formatCurrency(cashMoved)})!`, 'error');
          return null;
        }
      } else if (targetChannel !== 'instantBalance') {
        const curChannelBal = Math.max(0, Number(treasury[targetChannel]) || 0);
        if (cashMoved > curChannelBal) {
          showToast(`الرصيد المتاح في ${getPaymentMethodLabel(paymentMethod)} (${formatCurrency(curChannelBal)}) لا يكفي لسداد (${formatCurrency(cashMoved)})!`, 'error');
          return null;
        }
      }
    } else if (!isCrossEntity && targetChannel === 'vodafoneCash' && selectedWalletObj) {
      const wStats = calculateWalletStats({ ...selectedWalletObj, isShopWallet: true }, transactions);
      if (cashMoved > wStats.remainingIncomingLimit) {
        showToast(
          `⚠️ تنبيه: خط المحل (${selectedWalletObj.label || selectedWalletObj.phoneNumber}) تجاوز حد الاستقبال الشهري (${formatCurrency(wStats.monthlyReceiveLimit)}) وتم حفظ التحصيل بنجاح.`,
          'warning'
        );
      }
    }

    if (!claimUniqueOperation('supplier_payment', [supplierId, numAmount, paymentMethod, isDebtorCollection ? 1 : 0, payToClientId || payToSupplierId || ''])) {
      return null;
    }

    const dateObj = date ? new Date(date) : new Date();
    const supShiftMeta = resolveActiveEntityShiftMeta(supplier, date);
    const payId = createUniqueId('spay');
    const assignedTxId = isPayToClient ? `tx-sdebt-${Date.now()}` : null;
    const targetPayId = isPayToOtherSupplier ? createUniqueId('spay-t') : null;
    const commissionNote = commissionMode !== 'none' && commissionAmt > 0
      ? ` — ${commissionMode === 'add' ? 'إضافة' : 'خصم'} عمولة ${formatCurrency(commissionAmt)}`
      : '';
    const sourceDetail = selectedInstantObj
      ? `${getPaymentMethodLabel(paymentMethod)} (${selectedInstantObj.label || selectedInstantObj.phoneNumber})`
      : selectedInstapayObj
      ? `إنستاباي (${selectedInstapayObj.accountName})`
      : selectedWalletObj
      ? `فودافون كاش (${selectedWalletObj.label || selectedWalletObj.phoneNumber})`
      : getPaymentMethodLabel(paymentMethod);

    // Cross-entity settlements do NOT touch shop treasury, shop wallets, or instapay accounts
    let linkedTxId = null;
    if (!isCrossEntity) {
      // 1. Update linked sub-account + Vodafone Cash daily transfer/receive log
      if (targetChannel === 'vodafoneCash' && selectedWalletObj) {
        setShopWallets(prev => prev.map(w =>
          w.id === selectedWalletObj.id
            ? {
                ...w,
                balance: isDebtorCollection
                  ? ((Number(w.balance) || 0) + cashMoved)
                  : Math.max(0, (Number(w.balance) || 0) - cashMoved)
              }
            : w
        ));

        const linkedTx = addTransaction({
          walletId: selectedWalletObj.id,
          amount: cashMoved,
          recipientPhone: supplier.phone || '',
          type: isDebtorCollection ? 'recharge' : 'purchase_payment',
          allowEmptyRecipient: true,
          skipBalanceSync: true,
          paymentType: 'immediate',
          paymentMethod: 'vodafone_cash',
          notes: `${isDebtorCollection ? 'تحصيل من مورد مدين' : 'سداد دفعة للمورد'}: ${supplier.name}${commissionNote}`,
          date: dateObj.toISOString()
        });
        linkedTxId = linkedTx?.id || null;
      }

      if (targetChannel === 'instapay' && selectedInstapayObj) {
        setInstapayAccounts(prev => prev.map(acc =>
          acc.id === selectedInstapayObj.id
            ? {
                ...acc,
                balance: isDebtorCollection
                  ? ((Number(acc.balance) || 0) + cashMoved)
                  : Math.max(0, (Number(acc.balance) || 0) - cashMoved)
              }
            : acc
        ));
      }

      if (targetChannel === 'instantBalance' && selectedInstantObj) {
        setInstantBalanceAccounts(prev => prev.map(acc =>
          acc.id === selectedInstantObj.id
            ? {
                ...acc,
                balance: isDebtorCollection
                  ? ((Number(acc.balance) || 0) + cashMoved)
                  : Math.max(0, (Number(acc.balance) || 0) - cashMoved)
              }
            : acc
        ));
      }

      // 2. Update Treasury & Treasury History
      setTreasury(prev => {
        const histRec = {
          id: `mov-${Date.now()}-${isDebtorCollection ? 'supcol' : 'suppay'}`,
          date: dateObj.toISOString(),
          type: isDebtorCollection ? 'supplier_collection' : 'supplier_payment',
          channel: targetChannel,
          amount: cashMoved,
          isIncrease: Boolean(isDebtorCollection),
          notes: `${isDebtorCollection ? 'تحصيل مستحقات المحل من المورد' : 'سداد دفعة للمورد'}: ${supplier.name} عبر ${sourceDetail}${commissionNote}`
        };
        if (targetChannel === 'instantBalance') {
          return {
            ...prev,
            lastUpdated: new Date().toISOString(),
            history: [histRec, ...(prev.history || [])]
          };
        }
        const curBal = Number(prev[targetChannel]) || 0;
        const nextBal = isDebtorCollection ? (curBal + cashMoved) : Math.max(0, curBal - cashMoved);
        return {
          ...prev,
          [targetChannel]: nextBal,
          lastUpdated: new Date().toISOString(),
          history: [histRec, ...(prev.history || [])]
        };
      });
    } else if (isPayToClient && recipientClient && assignedTxId) {
      const assignedDebtTx = applyAssignedDebtToClient({
        recipient: recipientClient,
        amount: numAmount,
        rawAmount: cashMoved,
        paymentMethod,
        dateObj,
        dateOnly: supShiftMeta.shiftBusinessDate || getLocalDateString(dateObj),
        timeStr: formatTimeArabic(dateObj),
        assignedTxId,
        linkedSupplierPaymentId: payId,
        fromSupplierId: supplier.id,
        fromSupplierName: supplier.name,
        notes: notes.trim()
      });
      setTransactions(prev => [assignedDebtTx, ...prev]);
      realtime.addTransaction(assignedDebtTx);
    }

    const effectiveIsCollection = isCrossEntity ? true : Boolean(isDebtorCollection);

    const payRecord = {
      id: payId,
      supplierId,
      amount: numAmount,
      rawAmount: cashMoved,
      paymentMethod,
      paidChannel: targetChannel,
      isDebtorCollection: effectiveIsCollection,
      shopWalletId: selectedWalletObj?.id || null,
      shopWalletLabel: selectedWalletObj ? (selectedWalletObj.label || selectedWalletObj.phoneNumber) : null,
      instapayAccountId: selectedInstapayObj?.id || null,
      instapayAccountLabel: selectedInstapayObj?.accountName || null,
      instantBalanceAccountId: selectedInstantObj?.id || null,
      instantBalanceAccountLabel: selectedInstantObj ? (selectedInstantObj.label || selectedInstantObj.phoneNumber) : null,
      linkedTransactionId: linkedTxId,
      payToClientId: isPayToClient ? recipientClient.id : null,
      payToClientName: isPayToClient ? recipientClient.name : null,
      linkedAssignedDebtId: assignedTxId,
      payToSupplierId: isPayToOtherSupplier ? recipientSupplier.id : null,
      payToSupplierName: isPayToOtherSupplier ? recipientSupplier.name : null,
      linkedTargetSupplierPaymentId: targetPayId,
      commissionMode,
      commissionAmt,
      notes: (notes.trim() || (isPayToClient
        ? `تسديد من المورد للعميل (${recipientClient.name}) عبر ${sourceDetail}`
        : isPayToOtherSupplier
        ? `تسديد من المورد إلى المورد (${recipientSupplier.name}) عبر ${sourceDetail}`
        : (effectiveIsCollection ? 'تحصيل مستحقات المحل من المورد (مدين)' : 'سداد دفعة من حساب المورد'))) + commissionNote,
      date: dateObj.toISOString(),
      dateOnly: supShiftMeta.shiftBusinessDate || getLocalDateString(dateObj),
      shiftId: supShiftMeta.shiftId,
      shiftBusinessDate: supShiftMeta.shiftBusinessDate,
      time: formatTimeArabic(dateObj)
    };

    let targetPayRecord = null;
    if (isPayToOtherSupplier && recipientSupplier && targetPayId) {
      const targetShiftMeta = resolveActiveEntityShiftMeta(recipientSupplier, date);
      targetPayRecord = {
        id: targetPayId,
        supplierId: recipientSupplier.id,
        amount: numAmount,
        rawAmount: cashMoved,
        paymentMethod,
        paidChannel: null,
        isDebtorCollection: false,
        fromSupplierId: supplier.id,
        fromSupplierName: supplier.name,
        linkedSourceSupplierPaymentId: payId,
        commissionMode,
        commissionAmt,
        notes: (notes.trim() || `سداد محوّل من المورد (${supplier.name}) عبر ${sourceDetail}`) + commissionNote,
        date: dateObj.toISOString(),
        dateOnly: targetShiftMeta.shiftBusinessDate || getLocalDateString(dateObj),
        shiftId: targetShiftMeta.shiftId,
        shiftBusinessDate: targetShiftMeta.shiftBusinessDate,
        time: formatTimeArabic(dateObj)
      };
    }

    setSuppliers(prev =>
      prev.map(s => {
        if (s.id === supplierId) {
          return { ...s, payments: [payRecord, ...(s.payments || [])] };
        }
        if (targetPayRecord && s.id === recipientSupplier.id) {
          return { ...s, payments: [targetPayRecord, ...(s.payments || [])] };
        }
        return s;
      })
    );
    triggerConfetti();
    showToast(
      isPayToClient
        ? `تم تسجيل تسديد من المورد "${supplier.name}" للعميل "${recipientClient.name}" بمبلغ ${formatCurrency(numAmount)} (بدون مساس بالخزينة)`
        : isPayToOtherSupplier
        ? `تم تسجيل تسديد من المورد "${supplier.name}" للمورد "${recipientSupplier.name}" بمبلغ ${formatCurrency(numAmount)} (بدون مساس بالخزينة)`
        : isDebtorCollection
        ? `تم تحصيل مبلغ ${formatCurrency(numAmount)} من المورد "${supplier.name}" وإضافته إلى ${sourceDetail} بنجاح`
        : `تم تسجيل سداد بمبلغ ${formatCurrency(numAmount)} للمورد "${supplier.name}" وخصمه من ${sourceDetail}`,
      'success'
    );
    return payRecord;
  };

  const deleteSupplierPayment = (supplierId, paymentId) => {
    if (!requirePermission('allowDelete')) return false;
    const supplier = suppliers.find(s => s.id === supplierId);
    const pay = supplier?.payments?.find(p => p.id === paymentId);
    if (!pay) return;

    const revertAmt = Number(pay.rawAmount ?? pay.amount) || 0;
    const isCollection = Boolean(pay.isDebtorCollection);
    const isCrossEntityPay =
      pay.paidChannel === null ||
      Boolean(pay.payToClientId || pay.payToSupplierId || pay.fromClientId || pay.fromSupplierId);
    const channelMap = {
      cash: 'drawerCash',
      vodafone_cash: 'vodafoneCash',
      wallet: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance',
      opay: 'instantBalance'
    };
    const ch = pay.paidChannel || channelMap[pay.paymentMethod] || 'drawerCash';

    if (!isCrossEntityPay && revertAmt > 0) {
      if (ch === 'vodafoneCash' && pay.shopWalletId) {
        setShopWallets(prev => prev.map(w =>
          w.id === pay.shopWalletId
            ? {
                ...w,
                balance: isCollection
                  ? Math.max(0, (Number(w.balance) || 0) - revertAmt)
                  : ((Number(w.balance) || 0) + revertAmt)
              }
            : w
        ));
      }
      if (pay.linkedTransactionId) {
        setTransactions(prev => prev.filter(t => t.id !== pay.linkedTransactionId));
        realtime.deleteTransaction(pay.linkedTransactionId);
      }
      if (ch === 'instapay' && pay.instapayAccountId) {
        setInstapayAccounts(prev => prev.map(acc =>
          acc.id === pay.instapayAccountId
            ? {
                ...acc,
                balance: isCollection
                  ? Math.max(0, (Number(acc.balance) || 0) - revertAmt)
                  : ((Number(acc.balance) || 0) + revertAmt)
              }
            : acc
        ));
      }
      if (ch === 'instantBalance' && pay.instantBalanceAccountId) {
        setInstantBalanceAccounts(prev => prev.map(acc =>
          acc.id === pay.instantBalanceAccountId
            ? {
                ...acc,
                balance: isCollection
                  ? Math.max(0, (Number(acc.balance) || 0) - revertAmt)
                  : ((Number(acc.balance) || 0) + revertAmt)
              }
            : acc
        ));
      }

      setTreasury(prev => {
        const histRec = {
          id: `mov-${Date.now()}-revspay`,
          date: new Date().toISOString(),
          type: 'supplier_payment_reversal',
          channel: ch,
          amount: revertAmt,
          isIncrease: !isCollection,
          notes: `عكس ${isCollection ? 'تحصيل من' : 'سداد لـ'} المورد (${supplier?.name || ''}) المحذوف بقيمة ${formatCurrency(revertAmt)}`
        };
        if (ch === 'instantBalance') {
          return {
            ...prev,
            lastUpdated: new Date().toISOString(),
            history: [histRec, ...(prev.history || [])]
          };
        }
        const curBal = Number(prev[ch]) || 0;
        const nextBal = isCollection ? Math.max(0, curBal - revertAmt) : (curBal + revertAmt);
        return {
          ...prev,
          [ch]: nextBal,
          lastUpdated: new Date().toISOString(),
          history: [histRec, ...(prev.history || [])]
        };
      });
    }

    if (pay.linkedClientPaymentTxId) {
      const linkedTx = transactions.find(t => t.id === pay.linkedClientPaymentTxId);
      if (linkedTx) {
        setTransactions(prev => prev.filter(t => t.id !== linkedTx.id));
        realtime.deleteTransaction(linkedTx.id);
        syncAffectedClientAfterTxDeletion([linkedTx]);
      }
    }

    if (pay.linkedAssignedDebtId) {
      const linkedDebtTx = transactions.find(t => t.id === pay.linkedAssignedDebtId);
      if (linkedDebtTx) {
        setTransactions(prev => prev.filter(t => t.id !== linkedDebtTx.id));
        realtime.deleteTransaction(linkedDebtTx.id);
        const amt = Number(linkedDebtTx.amount) || 0;
        const debtReductionMap = linkedDebtTx.clientId ? { [linkedDebtTx.clientId]: amt } : {};
        if (linkedDebtTx.clientId) {
          setClients(prev => prev.map(c => {
            if (c.id !== linkedDebtTx.clientId) return c;
            const nextDebt = Math.max(0, (Number(c.excessDebt) || 0) - amt);
            const updated = {
              ...c,
              excessDebt: nextDebt,
              clientType: nextDebt > 0 ? 'مدين' : c.clientType
            };
            realtime.saveClient(updated);
            return updated;
          }));
        }
        syncAffectedClientAfterTxDeletion([linkedDebtTx], debtReductionMap);
      }
    }

    const counterpartSupplierId =
      pay.payToSupplierId && pay.linkedTargetSupplierPaymentId
        ? pay.payToSupplierId
        : pay.fromSupplierId && pay.linkedSourceSupplierPaymentId
        ? pay.fromSupplierId
        : null;
    const counterpartPaymentId =
      pay.payToSupplierId && pay.linkedTargetSupplierPaymentId
        ? pay.linkedTargetSupplierPaymentId
        : pay.fromSupplierId && pay.linkedSourceSupplierPaymentId
        ? pay.linkedSourceSupplierPaymentId
        : null;

    setSuppliers(prev =>
      prev.map(s => {
        if (s.id === supplierId) {
          const nextClosings = applyRemoveOperationFromSupplierClosings({
            supplier: s,
            deletedIds: [paymentId],
            purchasesBefore: purchases,
            purchasesAfter: purchases
          });
          return {
            ...s,
            dailyClosings: nextClosings,
            payments: (s.payments || []).filter(p => p.id !== paymentId)
          };
        }
        if (counterpartSupplierId && counterpartPaymentId && s.id === counterpartSupplierId) {
          const nextClosings = applyRemoveOperationFromSupplierClosings({
            supplier: s,
            deletedIds: [counterpartPaymentId],
            purchasesBefore: purchases,
            purchasesAfter: purchases
          });
          return {
            ...s,
            dailyClosings: nextClosings,
            payments: (s.payments || []).filter(p => p.id !== counterpartPaymentId)
          };
        }
        return s;
      })
    );
    showToast(
      isCrossEntityPay
        ? 'تم حذف حركة التسديد المتبادلة وعكس أثرها من الطرفين بنجاح'
        : 'تم حذف دفعة السداد وعكس أثرها من الخزينة والحساب بنجاح',
      'info'
    );
  };

  return (
    <CashContext.Provider
      value={{
        clients,
        transactions,
        inventory,
        shopWallets,
        instapayAccounts,
        bankAccountsList,
        instantBalanceAccounts,
        purchases,
        treasury,
        dailyAudits,
        theme,
        toggleTheme,
        selectedDate,
        setSelectedDate,
        toast,
        showToast,
        confirmModal,
        askConfirm,
        showAlert,
        handleConfirmClose,
        activeModal,
        setActiveModal,
        modalData,
        setModalData,
        
        // Actions
        addClient,
        updateClient,
        toggleClientPin,
        moveClientOrder,
        deleteClient,
        addWallet,
        updateWallet,
        deleteWallet,
        addShopWallet,
        updateShopWallet,
        deleteShopWallet,
        addInstapayAccount,
        updateInstapayAccount,
        deleteInstapayAccount,
        addBankAccount,
        updateBankAccount,
        deleteBankAccount,
        addInstantBalanceAccount,
        updateInstantBalanceAccount,
        deleteInstantBalanceAccount,
        transferFawryMainToCardAir,
        transferFromInstapay,
        transferFromInstantBalance,
        addTransaction,
        addRecharge,
        addClientPayment,
        archiveClientCycle,
        deleteClientArchive,
        clearClientArchive,
        clientArchives,
        dismissedArchiveIds,
        deleteTransaction,
        updateTransaction,
        findWalletAndClient,

        // Purchases & Expenses Actions & Metrics
        addPurchase,
        updatePurchase,
        deletePurchase,
        recordSupplierPayment,
        todayPurchases,
        todayPurchasesAmount,
        monthPurchases,
        monthPurchasesAmount,
        totalPurchasesAmount,
        totalSupplierDebt,
        inventoryPurchasesTotal,
        generalExpensesTotal,
        cashLiquidityPurchasesTotal,
        instantLiquidityPurchasesTotal,
        instapayLiquidityPurchasesTotal,
        uniqueSuppliers,

        // Capital & Treasury Actions & Metrics
        updateTreasuryBalance,
        transferBetweenTreasury,
        depositToTreasury,
        withdrawFromTreasury,
        syncTreasuryWithSubAccounts,
        totalLiquidCash,
        totalInstantBalance,
        clientsTotalReceivables,
        totalCapitalNetWorth,

        // Daily Audit & Closing
        recordDailyAudit,
        deleteDailyAudit,

        // Daily Opening Capital & Balances
        dailyOpeningBalances,
        recordDailyOpeningBalance,
        deleteDailyOpeningBalance,
        getOpeningBalanceForDate,
        getClosingAuditForDate,

        // Inventory Actions
        addProduct,
        updateProduct,
        deleteProduct,
        sellProductVariant,
        sellProductVariants,
        restockProductVariant,

        // Sales Invoices Actions
        salesInvoices,
        addSalesInvoice,
        updateSalesInvoice,
        renameSalesInvoice,
        updateSalesInvoiceCustomerName,
        deleteSalesInvoice,
        salesInvoiceDraft,
        setSalesInvoiceDraft,
        purchaseDraft,
        setPurchaseDraft,
        
        // Data tools
        backendStatus,
        uploadToCloud,
        handleClearAll,
        handleExport,
        handleImport,
        cloudBackups,
        cloudBackupsLoading,
        lastAutoBackupAt,
        refreshCloudBackups,
        createCloudBackupNow,
        restoreCloudBackup,
        downloadCloudBackup,
        hasOwnerPin: Boolean(securityConfig?.ownerPinHash),
        verifyOwnerPin: (pin) => !securityConfig?.ownerPinHash || verifyPinHash(String(pin || '').trim(), securityConfig.ownerPinHash),

        // Cloud-synced Inbound Calculator State
        inboundArchive,
        setInboundArchive,
        inboundSession,
        setInboundSession,
        
        // Stats
        totalClientsCount,
        totalWalletsCount,
        globalTotalLimit,
        globalRemainingLimit,
        globalTransferredAllTime,
        todayTransactions,
        todayTotalAmount,
        todayTotalFees,
        selectedDateTransactions,
        selectedDateTotalAmount,
        selectedDateTotalFees,

        // Inventory Stats & Alerts
        lowStockProducts,
        lowStockProductsCount,
        outOfStockCount,
        totalInventoryUnits,
        totalInventoryCost,
        totalInventorySaleValue,
        totalPhonesCount,
        totalAccessoriesCount,

        // Trash & Recycle Bin
        trash,
        restoreWallet,
        restoreClient,
        restoreProduct,
        permanentlyDeleteWallet,
        permanentlyDeleteClient,
        permanentlyDeleteProduct,
        emptyTrash,
        walletsTrashCount,
        productsTrashCount,
        totalTrashCount,

        // Suppliers Accounts & Charging
        suppliers,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        addSupplierTransfer,
        deleteSupplierTransfer,
        rerouteClientRecharge,
        cancelClientRecharge,
        promptCancelClientRecharge,
        recordExistingSupplierTransferOnClient,
        addSupplierPayment,
        deleteSupplierPayment,

        // Security, Cashier Mode & Permissions
        securityConfig,
        securitySession,
        isRoleVerified,
        cloudHydrated,
        pendingSyncCount,
        syncError,
        retrySyncNow,
        syncFromCloudNow,
        isCashierMode,
        isOwnerMode,
        activeActorName,
        pinModalState,
        setPinModalState,
        hasPermission,
        hasTabAccess,
        requirePermission,
        updateSecurityConfig,
        openPinUnlockModal,
        lockToCashierMode,
        setupOwnerPinAndLock,
        unlockOwnerMode,
        switchCashierProfile,
        completeRoleGateLogin,
        lockToRoleGate,
        startClientDailyShift,
        closeClientDailyShift,
        renameClientDailyShiftOrClosing,
        reopenClientDailyShift,
        moveClientClosedDailyShift,
        deleteClientDailyShift,
        startSupplierDailyShift,
        closeSupplierDailyShift,
        renameSupplierDailyShiftOrClosing,
        reopenSupplierDailyShift,
        moveSupplierClosedDailyShift,
        deleteSupplierDailyShift,
        moveInboundArchivedShift
      }}
    >
      {children}
    </CashContext.Provider>
  );
}

export function useCash() {
  const context = useContext(CashContext);
  if (!context) {
    throw new Error('useCash must be used within a CashProvider');
  }
  return context;
}

