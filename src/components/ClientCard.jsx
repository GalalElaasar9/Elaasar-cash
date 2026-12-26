import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useCash } from '../context/CashContext';
import {
  formatCurrency,
  formatPhone,
  calculateWalletStats,
  formatTimeArabic,
  formatDateArabic,
  formatDateTimeArabic,
  getTodayString,
  getCurrentMonthKey,
  getEgyptianCarrier,
  resolveWalletCarrier,
  normalizeClientTier,
  isNameClientWalletType,
  resolveClientWalletRechargeNavigation,
  buildWhatsAppUrl,
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getPaymentMethodLabel,
  calculateMultiplierCommission,
  calculateClientCycleTotals,
  toggleCommissionFactor,
  extractSupplierAttribution,
  isInstapayFundedRecord,
  getClientSupplierSummary,
  buildClientWhatsAppStatement,
  resolveArchiveRechargeAmounts,
  getTxRawRechargeAmount,
  filterClientWalletsForQuery,
  getPaginationItems
} from '../utils/formatters';
import {
  resolveClientLedgerSnapshot,
  compareArchiveRecordsChronologically,
  findDuplicateClientPaymentTxIds,
  resolveArchiveRecordDisplayDate
} from '../utils/purchaseClientCredit';
import { getRerouteAuditText, formatCompactRerouteText, formatRerouteNotesText } from '../utils/rechargeReroute';
import {
  getClientShiftOperations,
  buildClientShiftFilterOptions,
  filterClientWalletsByShift,
  resolveClientStatStripSummary,
  resolveClientSearchWalletsAndShifts
} from '../utils/entityDetails';
import { usePersistedEntityFilter } from '../hooks/usePersistedEntityFilter';
import { Popover } from '../design-system';
import ClientCommissionControl from './CommissionControl';
import SupplierAttributionBadges from './SupplierAttributionBadges';
import ShiftOperationDateModal from './ShiftOperationDateModal';
import {
  Phone,
  Plus,
  Send,
  Settings,
  Trash2,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ChevronLeft,
  Copy,
  Check,
  History,
  AlertCircle,
  Smartphone,
  Edit2,
  Lock,
  Calendar,
  CheckCircle2,
  X,
  ArrowDownToLine,
  Percent,
  Calculator,
  Wallet,
  LayoutGrid,
  Table,
  Archive,
  Clock,
  ArrowUpDown,
  MessageCircle,
  ExternalLink,
  Truck,
  Play,
  Square,
  ArrowLeftRight,
  FileText,
  Layers,
  Search,
  Pin,
  ArrowUp,
  ArrowDown
} from 'lucide-react';

export default function ClientCard({
  client,
  searchQuery = '',
  onOpenDetails = null,
  canMoveUp = false,
  canMoveDown = false,
  pinBoundaryBlockedUp = false,
  pinBoundaryBlockedDown = false,
  onTogglePin = null,
  onMoveUp = null,
  onMoveDown = null
}) {
  const {
    transactions,
    updateClient,
    setActiveModal,
    setModalData,
    deleteClient,
    deleteWallet,
    deleteTransaction,
    showToast,
    askConfirm,
    clientArchives,
    dismissedArchiveIds,
    deleteClientArchive,
    archiveClientCycle,
    shiftClientOperationDates,
    suppliers = [],
    treasury = {},
    instapayAccounts = [],
    instantBalanceAccounts = [],
    promptCancelClientRecharge,
    recordExistingSupplierTransferOnClient,
    startClientDailyShift,
    closeClientDailyShift,
    deleteClientDailyShift,
    toggleClientPin,
    hasPermission,
    isOwnerMode
  } = useCash();

  const canDelete = hasPermission ? hasPermission('allowDelete') : true;
  const canEdit = hasPermission ? hasPermission('allowEdit') : true;
  const canAddClient = hasPermission ? hasPermission('allowAddClient') : true;
  const canClientPayment = hasPermission ? hasPermission('allowClientPayment') : true;
  const canNewTransfer = hasPermission ? hasPermission('allowNewTransfer') : true;
  const canDailyShifts = hasPermission ? hasPermission('allowDailyShifts') : true;
  const canRerouteRecharge = hasPermission ? hasPermission('allowRerouteRecharge') : true;
  const resolvedClientTier = normalizeClientTier(client?.clientTier);
  const isRegularClient = resolvedClientTier === 'regular';

  const transactionsById = useMemo(
    () => new Map((transactions || []).map(t => [t.id, t])),
    [transactions]
  );

  const duplicatePaymentTxIdSet = useMemo(
    () => findDuplicateClientPaymentTxIds(transactions),
    [transactions]
  );

  const [isExpanded, setIsExpanded] = useState(true);
  const [copiedPhone, setCopiedPhone] = useState(null);
  const [activeHistoryWalletId, setActiveHistoryWalletId] = useState(null);
  const [walletPage, setWalletPage] = useState(1);
  const activeOpenShiftId = client?.dailyShift?.isActive ? client.dailyShift.shiftId : null;
  const [selectedShiftFilter, setSelectedShiftFilter] = usePersistedEntityFilter(
    'elaasar_client_shift_filter_',
    client?.id,
    () => activeOpenShiftId || 'all',
    { scopeId: activeOpenShiftId, persistOnlyWhenScoped: true }
  );
  const [searchShiftOverride, setSearchShiftOverride] = useState(null);
  const isSearchActive = Boolean((searchQuery || '').trim());
  const effectiveShiftFilter =
    isSearchActive && searchShiftOverride !== null ? searchShiftOverride : selectedShiftFilter;
  const [shiftFilterSearch, setShiftFilterSearch] = useState('');
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [closingArchiveModal, setClosingArchiveModal] = useState(false);
  const [archiveModalTab, setArchiveModalTab] = useState('steps'); // 'steps' | 'recharges' | 'payments'
  const [archiveSortOrder, setArchiveSortOrder] = useState('desc'); // 'desc' (الأحدث للأقدم) | 'asc' (من الأقدم للأحدث)
  const [archivePage, setArchivePage] = useState(1);
  const [selectedArchiveKeys, setSelectedArchiveKeys] = useState([]);
  const [dateShiftModalRecords, setDateShiftModalRecords] = useState(null);
  const [isEditingWhatsapp, setIsEditingWhatsapp] = useState(false);
  const [whatsappInput, setWhatsappInput] = useState(client.whatsappPhone || '');
  const [whatsappError, setWhatsappError] = useState('');

  useEffect(() => {
    if (!isEditingWhatsapp) {
      setWhatsappInput(client.whatsappPhone || '');
    }
  }, [client.whatsappPhone, isEditingWhatsapp]);

  const handleCloseArchiveModal = () => {
    if (closingArchiveModal) return;
    setClosingArchiveModal(true);
    setTimeout(() => {
      setShowArchiveModal(false);
      setClosingArchiveModal(false);
    }, 230);
  };

  // Client's recorded and unified settlement & recharge operations
  const clientArchiveList = useMemo(() => {
    let clearedAt = Number(client.archiveClearedAt) || 0;
    if (!clearedAt) {
      try {
        clearedAt = Number(localStorage.getItem(`elaasar_client_archive_cleared_${client.id}`)) || 0;
      } catch {}
    }

    const txById = transactionsById;
    const list = (clientArchives || [])
      .filter(a => (a.clientId === client.id || a.clientName === client.name) &&
        !dismissedArchiveIds?.has(a.id) &&
        !dismissedArchiveIds?.has(a.transactionId)
      )
      .map(a => {
        const linkedTx = a.transactionId ? txById.get(a.transactionId) : null;
        const isRec = a.operationCategory === 'recharge' || a.cycleType?.includes('شحن');
        if (!isRec) {
          const resolvedCycleType =
            linkedTx?.payToClientId && !a.cycleType?.includes('عميل آخر')
              ? `سداد لعميل آخر (${linkedTx.payToClientName || ''})`
              : linkedTx?.payToSupplierId && !a.cycleType?.includes('المورد')
              ? `سداد للمورد (${linkedTx.payToSupplierName || ''})`
              : a.cycleType;
          return {
            ...a,
            cycleType: resolvedCycleType,
            paymentMethod: a.paymentMethod || linkedTx?.paymentMethod || 'cash'
          };
        }
        const resolvedAudit = getRerouteAuditText(a, {
          linkedTx,
          treasuryHistory: treasury?.history,
          clientName: client.name
        });
        const { rawRechargeAmt } = resolveArchiveRechargeAmounts(a, txById);
        return {
          ...a,
          ...(rawRechargeAmt > 0 ? { rawRechargeAmount: rawRechargeAmt } : {}),
          ...(resolvedAudit && !a.rerouteNote ? { rerouteNote: resolvedAudit } : {})
        };
      });

    const archivedTxIds = new Set(list.map(a => a.transactionId || a.id).filter(Boolean));
    const clientWalletIds = new Set((client.wallets || []).map(w => w.id));
    const clientWalletPhones = new Set((client.wallets || []).map(w => w.phoneNumber).filter(Boolean));

    (transactions || []).forEach(t => {
      const isMatch = (
        t.customerId === client.id ||
        t.clientId === client.id ||
        (t.walletId && clientWalletIds.has(t.walletId)) ||
        (!t.isShopWallet && !t.customerId && !t.clientId && t.walletPhone && clientWalletPhones.has(t.walletPhone))
      );
      if (!isMatch) return;
      if (dismissedArchiveIds?.has(t.id) || dismissedArchiveIds?.has(`tx_${t.id}`)) return;
      if (clearedAt && new Date(t.date).getTime() <= clearedAt) return;
      if (archivedTxIds.has(t.id) || archivedTxIds.has(`tx_${t.id}`)) return;

      const numAmt = Number(t.amount) || 0;
      const wallet = (client.wallets || []).find(w => w.id === t.walletId || w.phoneNumber === t.walletPhone);

      if (t.type === 'recharge' || t.type === 'limit_reset') {
        list.push({
          id: `tx_${t.id}`,
          transactionId: t.id,
          clientId: client.id,
          clientName: client.name,
          cycleType: t.supplierName ? `شحن وتحويل من المورد (${t.supplierName})` : 'شحن رصيد للخط',
          operationCategory: 'recharge',
          rechargeAmount: numAmt,
          rawRechargeAmount: t.rawAmount != null && Number(t.rawAmount) > 0 ? Number(t.rawAmount) : numAmt,
          amountPaid: 0,
          debtBefore: 0,
          creditBefore: 0,
          excessAmount: 0,
          finalBalance: numAmt,
          resultingType: 'مدين',
          paymentMethod: 'recharge',
          supplierId: t.supplierId || null,
          supplierName: t.supplierName || null,
          rechargeSource: t.rechargeSource || null,
          sourceChannel: t.sourceChannel || null,
          isInstapayFunded: isInstapayFundedRecord(t),
          reroutedFromLabel: t.reroutedFromLabel || null,
          reroutedToLabel: t.reroutedToLabel || null,
          rerouteNote: t.rerouteNote || null,
          walletPhone: t.walletPhone || wallet?.phoneNumber || '',
          walletLabel: t.walletLabel || wallet?.label || '',
          notes: t.notes || (t.walletPhone ? `شحن رصيد لرقم ${formatPhone(t.walletPhone)}` : 'شحن رصيد للخط'),
          date: t.date,
          dateOnly: t.dateOnly,
          time: formatTimeArabic(t.time || t.date)
        });
      } else if (t.type === 'assigned_debt') {
        list.push({
          id: `tx_${t.id}`,
          transactionId: t.id,
          clientId: client.id,
          clientName: client.name,
          cycleType: t.assignedFromSupplierName
            ? `دين محوّل من المورد (${t.assignedFromSupplierName})`
            : `دين محوّل من (${t.assignedFromClientName || 'عميل آخر'})`,
          operationCategory: 'assigned_debt',
          rechargeAmount: 0,
          amountPaid: 0,
          debtBefore: 0,
          creditBefore: 0,
          excessAmount: numAmt,
          finalBalance: numAmt,
          resultingType: 'مدين',
          paymentMethod: t.paymentMethod || 'other_client',
          walletPhone: '',
          walletLabel: '',
          notes: t.notes || `دين محوّل من سداد العميل (${t.assignedFromClientName || 'عميل'})`,
          date: t.date,
          dateOnly: t.dateOnly,
          time: formatTimeArabic(t.time || t.date)
        });
      } else if (t.type === 'client_payment') {
        list.push({
          id: `tx_${t.id}`,
          transactionId: t.id,
          clientId: client.id,
          clientName: client.name,
          cycleType: t.payToClientId
            ? `سداد لعميل آخر (${t.payToClientName || ''})`
            : t.payToSupplierId
            ? `سداد للمورد (${t.payToSupplierName || ''})`
            : (t.isCreditorPayout ? 'صرف مستحقات دائن' : 'سداد دفعة من الحساب'),
          operationCategory: t.isCreditorPayout ? 'payout' : 'payment',
          rechargeAmount: 0,
          amountPaid: numAmt,
          debtBefore: 0,
          creditBefore: 0,
          excessAmount: 0,
          finalBalance: 0,
          resultingType: t.isCreditorPayout ? 'عادي' : 'مدين',
          paymentMethod: t.paymentMethod || 'cash',
          walletPhone: t.walletPhone || '',
          walletLabel: t.walletLabel || '',
          notes: t.notes || (t.isCreditorPayout ? 'صرف مستحقات للعميل الدائن' : 'سداد دفعة من الحساب'),
          date: t.date,
          dateOnly: t.dateOnly,
          time: formatTimeArabic(t.time || t.date)
        });
      }
    });

    // Deduplicate
    const seen = new Set();
    const unique = [];
    for (const item of list) {
      const amt = Number(item.amountPaid) || Number(item.rechargeAmount) || 0;
      const key = item.transactionId
        ? `tx_${item.transactionId}`
        : `${item.clientId}_${item.dateOnly}_${item.time}_${item.cycleType}_${amt}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(item);
      }
    }

    // Sort chronologically (oldest to newest) using canonical timestamp resolution to compute running balances and step numbers
    unique.sort(compareArchiveRecordsChronologically);

    let running = 0;
    const computed = unique.map((rec, idx) => {
      const isRecharge = rec.operationCategory === 'recharge' || rec.cycleType?.includes('شحن');
      const isPayout = rec.operationCategory === 'payout' || rec.cycleType?.includes('صرف مستحقات');
      const isZeroSettlement = rec.resultingType === 'عادي' || rec.cycleType?.includes('تصفير') || rec.cycleType?.includes('كامل المديونية');
      const rechargeAmt = Number(rec.rechargeAmount) || (isRecharge ? (Number(rec.amountPaid) || Number(rec.amount) || Number(rec.finalBalance) || 0) : 0);
      const paidAmt = !isRecharge ? (Number(rec.amountPaid) || Number(rec.amount) || 0) : 0;

      const balanceBefore = running;
      if (isRecharge) {
        running += rechargeAmt;
      } else if (isPayout) {
        running += paidAmt;
      } else {
        running -= paidAmt;
      }

      if (isZeroSettlement) {
        running = 0;
      } else if (rec.excessAmount > 0 && rec.resultingType === 'دائن') {
        running = -Number(rec.excessAmount);
      } else if (!isRecharge && rec.finalBalance !== undefined && rec.finalBalance !== null && !isNaN(Number(rec.finalBalance))) {
        if (rec.resultingType === 'مدين') running = Number(rec.finalBalance);
        else if (rec.resultingType === 'دائن') running = -Number(rec.finalBalance);
      }

      return {
        ...rec,
        stepNumber: idx + 1,
        balanceBefore,
        balanceAfter: running
      };
    });

    return computed;
  }, [clientArchives, client, transactions, dismissedArchiveIds]);

  // Archive summary stats
  const clientArchiveSummary = useMemo(() => {
    let totalRecharged = 0;
    let totalRawRecharged = 0;
    let totalPaid = 0;
    let totalExcess = 0;
    const recharges = [];
    const payments = [];

    clientArchiveList.forEach(rec => {
      const isRecharge = rec.operationCategory === 'recharge' || rec.cycleType?.includes('شحن');
      if (isRecharge) {
        const { rawRechargeAmt, netRechargeAmt } = resolveArchiveRechargeAmounts(rec);
        totalRecharged += netRechargeAmt;
        totalRawRecharged += rawRechargeAmt;
        recharges.push(rec);
      } else {
        const amt = Number(rec.amountPaid) || Number(rec.amount) || 0;
        totalPaid += amt;
        payments.push(rec);
      }
      totalExcess += (Number(rec.excessAmount) || 0);
    });

    const latestRecord = clientArchiveList.length > 0 ? clientArchiveList[clientArchiveList.length - 1] : null;

    return {
      totalRecharged,
      totalRawRecharged,
      totalPaid,
      totalExcess,
      recharges,
      payments,
      latestRecord
    };
  }, [clientArchiveList]);

  // Display list according to active tab and sort order
  const activeArchiveDisplayList = useMemo(() => {
    let list = [];
    if (archiveModalTab === 'recharges') {
      list = clientArchiveSummary.recharges;
    } else if (archiveModalTab === 'payments') {
      list = clientArchiveSummary.payments;
    } else {
      list = clientArchiveList;
    }

    if (archiveSortOrder === 'desc') {
      return [...list].reverse();
    }
    return list;
  }, [archiveModalTab, archiveSortOrder, clientArchiveSummary, clientArchiveList]);

  const ARCHIVE_ITEMS_PER_PAGE = 10;
  const totalArchivePages = Math.ceil(activeArchiveDisplayList.length / ARCHIVE_ITEMS_PER_PAGE) || 1;
  const safeArchivePage = Math.min(Math.max(1, archivePage), totalArchivePages);
  const paginatedArchiveList = useMemo(() => {
    const start = (safeArchivePage - 1) * ARCHIVE_ITEMS_PER_PAGE;
    return activeArchiveDisplayList.slice(start, start + ARCHIVE_ITEMS_PER_PAGE);
  }, [activeArchiveDisplayList, safeArchivePage]);

  const handleDeleteArchive = async (item) => {
    const isRecharge = item.operationCategory === 'recharge' || item.cycleType?.includes('شحن');
    const livePayTx = !isRecharge ? transactionsById.get(item.transactionId || item.id) : null;
    if (livePayTx && (livePayTx.type === 'client_payment' || livePayTx.type === 'assigned_debt') && deleteTransaction) {
      const confirmed = await askConfirm({
        title: 'إلغاء وحذف حركة السداد',
        message: `هل أنت متأكد من إلغاء وحذف حركة السداد بقيمة ${formatCurrency(livePayTx.amount)}؟`,
        details: 'سيتم حذف حركة السداد وعكس أثرها من الخزينة/الأرصدة وحساب العميل وسجل الأرشيف بالكامل.',
        type: 'warning',
        confirmText: 'نعم، إلغاء السداد وعكس الأثر',
        cancelText: 'إلغاء'
      });
      if (confirmed) {
        deleteTransaction(livePayTx.id);
      }
      return;
    }
    const confirmed = await askConfirm({
      title: isRecharge ? 'حذف حركة الشحن من الأرشيف' : 'حذف عملية من الأرشيف',
      message: `هل أنت متأكد من حذف ${isRecharge ? 'حركة الشحن' : 'حركة التسوية'} (${formatCurrency(item.amountPaid || item.rechargeAmount || item.finalBalance || 0)}) من أرشيف العميل؟`,
      details: 'سيتم مسح هذه الحركة من سجل الأرشيف فقط، ولن تتأثر المبيعات ولا العمليات المسجلة على الخط نهائياً.',
      type: 'danger',
      confirmText: 'نعم، احذف من الأرشيف',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      // حذف سجل الأرشيف فقط دون المساس بالمبيعات أو حركات الشحن الأصلية على الخط أو ليميت المحفظة
      deleteClientArchive(item.id, item.transactionId);
    }
  };

  // Wallets Display Mode: 'grid' (كروت) | 'table' (جدول)
  const [walletsViewMode, setWalletsViewMode] = useState(() => {
    try {
      return localStorage.getItem('elaasar_client_wallets_view_mode') || 'grid';
    } catch {
      return 'grid';
    }
  });

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'elaasar_client_wallets_view_mode' && e.newValue) {
        setWalletsViewMode(e.newValue);
      }
    };
    const handleCustomChange = (e) => {
      if (e.detail?.mode) {
        setWalletsViewMode(e.detail.mode);
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('elaasar_wallets_view_mode_change', handleCustomChange);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('elaasar_wallets_view_mode_change', handleCustomChange);
    };
  }, []);

  const handleToggleViewMode = (mode) => {
    setWalletsViewMode(mode);
    setWalletPage(1);
    if (!isExpanded) setIsExpanded(true);
    try {
      localStorage.setItem('elaasar_client_wallets_view_mode', mode);
      window.dispatchEvent(new CustomEvent('elaasar_wallets_view_mode_change', { detail: { mode } }));
    } catch (e) {
      console.error(e);
    }
  };

  // Selected time range for client total recharges: 'all' (default so past days' unpaid debts never vanish) | 'month' | 'today'
  const [timeRange, setTimeRange] = useState(() => {
    try {
      const saved = localStorage.getItem(`elaasar_client_timerange_${client.id}`);
      return saved || 'all';
    } catch {
      return 'all';
    }
  });

  // Commission mode for this client: 'add' (إضافة) | 'deduct' (خصم)
  const [commissionMode, setCommissionMode] = useState(() => {
    if (client.commissionMode) return client.commissionMode;
    try {
      return localStorage.getItem(`elaasar_client_commission_mode_${client.id}`) || 'deduct';
    } catch {
      return 'deduct';
    }
  });

  // Commission multiplier factor for this client (e.g. 0.995 for discount or 1.005 for markup)
  const [commissionPercent, setCommissionPercent] = useState(() => {
    if (client.commissionPercent !== undefined && client.commissionPercent !== null && client.commissionPercent !== '') {
      return String(client.commissionPercent);
    }
    try {
      const saved = localStorage.getItem(`elaasar_client_commission_${client.id}`);
      if (saved !== null && saved !== '') return saved;
      return '0.995';
    } catch {
      return '0.995';
    }
  });

  // Client classification: 'مدين' (default) | 'دائن'
  const [clientType, setClientType] = useState(() => {
    if (client.clientType) return client.clientType;
    try {
      return localStorage.getItem(`elaasar_client_type_${client.id}`) || 'مدين';
    } catch {
      return 'مدين';
    }
  });

  // Keep clientType in sync if updated from ClientAccountsView or backend
  useEffect(() => {
    if (client.clientType && client.clientType !== clientType) {
      setClientType(client.clientType);
    }
  }, [client.clientType]);

  const handleSetClientType = (type) => {
    if (type === 'دائن') return; // العميل لا يتحول إلى دائن يدوياً، بل فقط عندما يسدد مبلغاً أكبر من دينه
    if (type === effectiveClientType) return;
    if (type === 'عادي' && (remainingDebt > 0 || hasExcessDebt || effectiveClientType === 'مدين')) {
      showToast(
        remainingDebt > 0
          ? `لا يمكن التحويل لحساب عادي لوجود مديونية مستحقة غير مسددة (${formatCurrency(remainingDebt)})`
          : 'العميل مدين — يجب سداد كامل حسابه من زر السداد ليتحول تلقائياً إلى عادي',
        'warning'
      );
      return;
    }
    if (type === 'مدين' && remainingDebt <= 0) {
      showToast('العميل حسابه خالص (0 ج.م) - لا يمكن تحويله إلى مدين إلا إذا كان عليه فلوس أو تم شحن رصيد له', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    setClientType(type);

    if (type === 'عادي') {
      try {
        archiveClientCycle({
          clientId: client.id,
          clientName: client.name,
          cycleType: 'تسوية يدوية وتحويل لحساب عادي خالص',
          debtBefore: remainingDebt,
          amountPaid: paidAmount,
          excessAmount: 0,
          finalBalance: 0,
          resultingType: 'عادي',
          isClosedCycle: true,
          notes: 'تم تصفير الحساب وتحديد العميل كـ عادي من كارت العميل',
          date: nowIso
        });
      } catch (e) {
        console.error(e);
      }
    }

    updateClient(client.id, {
      clientType: type,
      excessDebt: 0,
      excessDebtDate: null,
      excessCredit: 0,
      excessCreditDate: null,
      settledAt: type === 'عادي' ? nowIso : (client.settledAt || null)
    });
    showToast(`تم تحديد العميل (${client.name}) كـ ${type === 'مدين' ? 'مدين (عليه آجل)' : 'عادي (حساب خالص)'}`);
  };

  const handleSetClientTier = (nextTier, e) => {
    if (e) e.stopPropagation();
    if (!canEdit) return;
    const normalized = normalizeClientTier(nextTier);
    if (normalized === resolvedClientTier) return;
    updateClient(client.id, { clientTier: normalized }, { silentToast: true });
    showToast(
      normalized === 'regular'
        ? `تم تحويل (${client.name}) إلى عملاء عاديين`
        : `تم تحويل (${client.name}) إلى كبار عملاء`
    );
  };

  // Toggle or explicitly set commission mode (supports 'none' | 'add' | 'deduct')
  const handleToggleMode = () => {
    const nextMode = commissionMode === 'add' ? 'deduct' : 'add';
    setCommissionMode(nextMode);
    const nextPercent = toggleCommissionFactor(commissionPercent, nextMode);
    setCommissionPercent(nextPercent);
    updateClient(
      client.id,
      { commissionMode: nextMode, commissionPercent: Number(nextPercent) || 0 },
      { silentToast: true }
    );
  };

  const handleSelectMode = (nextMode) => {
    setCommissionMode(nextMode);
    const nextPercent = nextMode === 'none' ? '1' : toggleCommissionFactor(commissionPercent, nextMode);
    setCommissionPercent(nextPercent);
    updateClient(
      client.id,
      { commissionMode: nextMode, commissionPercent: Number(nextPercent) || 0 },
      { silentToast: true }
    );
  };

  const handleChangeCommissionFactor = (nextFactor) => {
    setCommissionPercent(nextFactor);
    const num = Number(nextFactor);
    if (Number.isFinite(num) && num > 0 && client.commissionPercent !== num) {
      updateClient(client.id, { commissionPercent: num }, { silentToast: true });
    }
  };

  // Keep state in sync if client object is updated from ClientAccountsView or another device
  useEffect(() => {
    if (client.commissionMode && client.commissionMode !== commissionMode) {
      setCommissionMode(client.commissionMode);
    }
  }, [client.commissionMode]);

  useEffect(() => {
    if (client.commissionPercent !== undefined && String(client.commissionPercent) !== commissionPercent) {
      setCommissionPercent(String(client.commissionPercent));
    }
  }, [client.commissionPercent]);

  useEffect(() => {
    try {
      localStorage.setItem(`elaasar_client_timerange_${client.id}`, timeRange);
    } catch (e) {
      console.error(e);
    }
  }, [client.id, timeRange]);

  // 1. Classification, Cutoff Tracking & Unified Active Ledger Snapshot
  const wallets = client.wallets || [];
  const clientWalletIds = useMemo(() => new Set(wallets.map(w => w.id)), [wallets]);

  const ledgerSnapshot = useMemo(
    () =>
      resolveClientLedgerSnapshot(client, transactions, {
        defaultClientType: clientType || 'عادي',
        useLocalFallback: true,
        usePayoutFallback: true
      }),
    [client, transactions, clientType]
  );

  const settledTimestamp = ledgerSnapshot.settledTimestamp;
  const clientExcessDebt = ledgerSnapshot.excessDebt;
  const clientExcessDate = ledgerSnapshot.excessDebtDate;
  const clientExcessCredit = ledgerSnapshot.excessCredit;
  const hasExcessCredit = ledgerSnapshot.hasExcessCredit;
  const hasExcessDebt = ledgerSnapshot.hasExcessDebt;
  const effectiveCutoff = ledgerSnapshot.effectiveCutoff;
  const isTxInActiveCycle = ledgerSnapshot.isTxInActiveCycle;

  // Client daily shifts dropdown options + wallet filtering by selected shift and search query
  const shiftFilterOptions = useMemo(
    () => buildClientShiftFilterOptions(client),
    [client]
  );

  const prevShiftTrackerRef = useRef({
    clientId: client?.id,
    openShiftId: client?.dailyShift?.isActive ? client.dailyShift.shiftId : null
  });

  useEffect(() => {
    const curClientId = client?.id;
    const curOpenShiftId = client?.dailyShift?.isActive ? client.dailyShift.shiftId : null;
    if (curClientId !== prevShiftTrackerRef.current.clientId) {
      prevShiftTrackerRef.current = { clientId: curClientId, openShiftId: curOpenShiftId };
      return;
    }
    if (curOpenShiftId && curOpenShiftId !== prevShiftTrackerRef.current.openShiftId) {
      setSelectedShiftFilter(curOpenShiftId);
      setWalletPage(1);
      setIsExpanded(true);
    }
    prevShiftTrackerRef.current = { clientId: curClientId, openShiftId: curOpenShiftId };
  }, [client?.id, client?.dailyShift?.isActive, client?.dailyShift?.shiftId, setSelectedShiftFilter]);

  useEffect(() => {
    if (selectedShiftFilter === 'all') return;
    const matched = shiftFilterOptions.find(
      o => o.value === selectedShiftFilter || (o.shiftId && o.shiftId === selectedShiftFilter)
    );
    if (!matched) {
      setSelectedShiftFilter('all');
    } else if (matched.value !== selectedShiftFilter) {
      setSelectedShiftFilter(matched.value);
    }
  }, [shiftFilterOptions, selectedShiftFilter, setSelectedShiftFilter]);

  // Resolve which wallet(s) & shift(s) match an active phone/wallet search query
  const searchWalletResolution = useMemo(
    () =>
      resolveClientSearchWalletsAndShifts({
        client,
        wallets,
        transactions,
        query: searchQuery,
        shiftOptions: shiftFilterOptions
      }),
    [client, wallets, transactions, searchQuery, shiftFilterOptions]
  );

  const lastAutoSearchRef = useRef({ clientId: client?.id, query: '' });

  useEffect(() => {
    const trimmed = (searchQuery || '').trim();
    if (!trimmed) {
      lastAutoSearchRef.current = { clientId: client?.id, query: '' };
      setSearchShiftOverride(null);
      return;
    }
    if (!searchWalletResolution.hasWalletMatches) return;
    if (
      lastAutoSearchRef.current.clientId === client?.id &&
      lastAutoSearchRef.current.query === trimmed
    ) {
      return;
    }
    lastAutoSearchRef.current = { clientId: client?.id, query: trimmed };
    const nextShiftVal = searchWalletResolution.autoShiftValue || 'all';
    setSearchShiftOverride(nextShiftVal);
    setWalletPage(1);
    setIsExpanded(true);
  }, [
    client?.id,
    searchQuery,
    searchWalletResolution.hasWalletMatches,
    searchWalletResolution.autoShiftValue
  ]);

  const {
    wallets: shiftFilteredWallets,
    selectedOption: selectedShiftOption,
    shiftOps: selectedShiftOps
  } = useMemo(
    () =>
      filterClientWalletsByShift({
        client,
        wallets,
        transactions,
        shiftFilterValue: effectiveShiftFilter
      }),
    [client, wallets, transactions, effectiveShiftFilter]
  );

  const displayedWallets = useMemo(
    () => filterClientWalletsForQuery(client, shiftFilteredWallets, searchQuery),
    [client, shiftFilteredWallets, searchQuery]
  );

  const renderWalletSearchShiftBadges = (walletId) => {
    if (!searchWalletResolution.hasWalletMatches) return null;
    const matchedShifts = searchWalletResolution.shiftByWalletId?.[walletId];
    if (matchedShifts === undefined) return null;
    if (matchedShifts.length === 0) {
      return (
        <div className="flex flex-wrap items-center gap-1 mt-1">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300">
            <Calendar className="w-2.5 h-2.5 text-slate-400 shrink-0" />
            <span>خارج اليوميات (سجل عام)</span>
          </span>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-1 mt-1">
        {matchedShifts.map((opt) => {
          const isCurrent = effectiveShiftFilter === opt.value || (opt.shiftId && effectiveShiftFilter === opt.shiftId);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (isSearchActive) {
                  setSearchShiftOverride(opt.value);
                } else {
                  setSelectedShiftFilter(opt.value);
                }
                setWalletPage(1);
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-black transition-colors ${
                isCurrent
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100'
              }`}
              title={`اضغط لعرض يومية: ${opt.label}`}
            >
              <Calendar className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate max-w-[210px]">تبع: {opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  };
  const WALLETS_PER_PAGE = walletsViewMode === 'table' ? 6 : 3;
  const totalWalletPages = Math.ceil(displayedWallets.length / WALLETS_PER_PAGE) || 1;
  const validWalletPage = Math.min(Math.max(1, walletPage), totalWalletPages);

  const paginatedWallets = useMemo(() => {
    const startIndex = (validWalletPage - 1) * WALLETS_PER_PAGE;
    return displayedWallets.slice(startIndex, startIndex + WALLETS_PER_PAGE);
  }, [displayedWallets, validWalletPage, WALLETS_PER_PAGE]);

  // Calculations for total amounts entered into client lines (recharges)
  const clientCycleActiveTx = ledgerSnapshot.activeRecharges;

  const activeDailyShift = client?.dailyShift?.isActive ? client.dailyShift : null;
  const activeBusinessDayKey = activeDailyShift?.businessDate || getTodayString();
  const isClientShiftPastMidnight = Boolean(
    activeDailyShift?.businessDate && activeDailyShift.businessDate !== getTodayString()
  );

  const clientStats = useMemo(() => {
    const todayKey = activeBusinessDayKey;
    const currentMonthKey = getCurrentMonthKey();

    const today = clientCycleActiveTx
      .filter(t => (t.shiftBusinessDate || t.dateOnly || t.date || '').startsWith(todayKey))
      .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

    const month = clientCycleActiveTx
      .filter(t => (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey)
      .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

    const all = clientCycleActiveTx
      .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

    return { today, month, all };
  }, [clientCycleActiveTx, activeBusinessDayKey]);

  const periodCycleTx = useMemo(() => {
    if (timeRange === 'today') {
      const todayKey = activeBusinessDayKey;
      return clientCycleActiveTx.filter(t => (t.shiftBusinessDate || t.dateOnly || t.date || '').startsWith(todayKey));
    }
    if (timeRange === 'month') {
      const currentMonthKey = getCurrentMonthKey();
      return clientCycleActiveTx.filter(t => (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey);
    }
    return clientCycleActiveTx;
  }, [clientCycleActiveTx, timeRange, activeBusinessDayKey]);

  const periodTotals = calculateClientCycleTotals(periodCycleTx, commissionMode, commissionPercent, {
    clientWallets: wallets
  });
  const overallTotals = calculateClientCycleTotals(clientCycleActiveTx, commissionMode, commissionPercent, {
    clientWallets: wallets
  });

  const baseAmount = periodTotals.baseAmount;
  let finalAmount = periodTotals.finalAmount;
  let commissionAmount = periodTotals.commissionAmount;
  let effectiveMode = periodTotals.effectiveMode;
  const hasOnlyPresetCommission = overallTotals.hasOnlyPreset;
  const overallFinalAmount = overallTotals.finalAmount;
  const overallAllRecharges = overallTotals.baseAmount;

  // Active Client Payments (only payments occurring after effectiveCutoff and not already settled immediately)
  const clientPayments = ledgerSnapshot.activePayments;
  const allPaidAmount = ledgerSnapshot.paidNet;

  const paidAmount = useMemo(() => {
    const todayKey = activeBusinessDayKey;
    const currentMonthKey = getCurrentMonthKey();
    const calcNet = (tx) => tx.isCreditorPayout ? -Number(tx.amount) : Number(tx.amount);

    if (timeRange === 'today') {
      return clientPayments
        .filter(t => (t.shiftBusinessDate || t.dateOnly || t.date || '').startsWith(todayKey))
        .reduce((sum, t) => sum + calcNet(t), 0);
    }
    if (timeRange === 'month') {
      return clientPayments
        .filter(t => (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey)
        .reduce((sum, t) => sum + calcNet(t), 0);
    }
    return allPaidAmount;
  }, [clientPayments, timeRange, allPaidAmount, activeBusinessDayKey]);

  const overallPostRecharges = ledgerSnapshot.postRechargesAmt;
  const assignedDebtsSum = ledgerSnapshot.assignedDebtsSum;

  const remainingDebt = ledgerSnapshot.remainingDebt;
  const creditExcess = ledgerSnapshot.creditAmount;
  const isSettled = ledgerSnapshot.isSettled;
  const effectiveClientType = ledgerSnapshot.effectiveClientType;

  if (hasExcessDebt) {
    commissionAmount = 0;
    effectiveMode = 'none';
    finalAmount = effectiveClientType === 'دائن' ? 0 : Number((clientExcessDebt + overallPostRecharges + assignedDebtsSum).toFixed(2));
  } else if (hasExcessCredit) {
    commissionAmount = 0;
    effectiveMode = 'none';
    finalAmount = effectiveClientType === 'مدين' ? remainingDebt : 0; // العميل الدائن لا يُطلب منه دين
  } else if (effectiveClientType === 'عادي' && overallAllRecharges === 0 && assignedDebtsSum === 0 && allPaidAmount === 0) {
    finalAmount = 0;
  } else if (timeRange === 'all' || (baseAmount === 0 && (overallAllRecharges > 0 || assignedDebtsSum > 0))) {
    finalAmount = Number((overallFinalAmount + assignedDebtsSum).toFixed(2));
  }

  const statStripSummary = resolveClientStatStripSummary({
    selectedShiftOption,
    selectedShiftOps,
    hasExcessDebt,
    clientExcessDebt,
    baseAmount,
    finalAmount,
    paidAmount,
    remainingDebt,
    creditExcess,
    isSettled,
    effectiveClientType,
    effectiveMode
  });

  const { supplierAttributions, unlinkedSupplierTransfers } = useMemo(
    () =>
      getClientSupplierSummary({
        client,
        transactions,
        suppliers,
        isTxInActiveCycle,
        settledTimestamp,
        dismissedArchiveIds
      }),
    [client, transactions, suppliers, effectiveCutoff, settledTimestamp, dismissedArchiveIds]
  );

  const rerouteAttributions = useMemo(
    () =>
      Array.from(
        new Set(
          clientCycleActiveTx
            .map(t =>
              getRerouteAuditText(t, {
                treasuryHistory: treasury?.history,
                clientName: client.name
              })
            )
            .filter(Boolean)
        )
      ),
    [clientCycleActiveTx, treasury?.history, client.name]
  );

  const handleOpenPayment = () => {
    const isCreditor = effectiveClientType === 'دائن';
    const activeCredit = creditExcess > 0 ? creditExcess : (isCreditor ? finalAmount : 0);
    const activeDebt = remainingDebt > 0 ? remainingDebt : finalAmount;

    setModalData({
      client,
      currentDebt: isCreditor ? activeCredit : activeDebt,
      creditAmount: activeCredit,
      currentPaid: paidAmount,
      clientType: isCreditor ? 'دائن' : 'مدين',
      isCreditor: isCreditor
    });
    setActiveModal('clientPayment');
  };

  // Close history popover when clicking outside or pressing Escape
  useEffect(() => {
    if (!activeHistoryWalletId) return;

    const handleGlobalClick = (e) => {
      if (e.target.closest('.history-popover-container')) return;
      setActiveHistoryWalletId(null);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setActiveHistoryWalletId(null);
    };

    window.addEventListener('click', handleGlobalClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleGlobalClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeHistoryWalletId]);

  const handleCopyPhone = (phone, e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(phone);
    setCopiedPhone(phone);
    showToast(`تم نسخ الرقم ${phone}`);
    setTimeout(() => setCopiedPhone(null), 2000);
  };

  const handleQuickTransfer = (wallet) => {
    setModalData({
      clientId: client.id,
      walletId: wallet.id
    });
    setActiveModal('transfer');
  };

  const handleRechargeWallet = (wallet) => {
    const nav = resolveClientWalletRechargeNavigation(wallet, client, {
      instapayAccounts,
      instantBalanceAccounts
    });
    setModalData(nav.modalData);
    setActiveModal(nav.modalName);
  };

  const handleAddWallet = () => {
    setModalData({
      clientId: client.id,
      clientName: client.name
    });
    setActiveModal('addWallet');
  };

  const handleEditWallet = (wallet) => {
    setModalData({
      clientId: client.id,
      clientName: client.name,
      wallet
    });
    setActiveModal('editLimit');
  };

  const handleDeleteWallet = async (wallet) => {
    const confirmed = await askConfirm({
      title: 'حذف رقم المحفظة',
      message: `هل أنت متأكد من رغبتك في حذف الرقم (${wallet.phoneNumber})؟`,
      details: 'سيتم نقل هذا الرقم إلى "سلة المحذوفات"، ويمكنك استعادته في أي وقت بضغطة زر.',
      type: 'warning',
      confirmText: 'نعم، احذف الرقم',
      cancelText: 'تراجع'
    });
    if (confirmed) {
      deleteWallet(client.id, wallet.id);
    }
  };

  const handleSaveWhatsapp = () => {
    const trimmed = (whatsappInput || '').trim();
    if (!trimmed) {
      updateClient(client.id, { whatsappPhone: '' });
      setIsEditingWhatsapp(false);
      setWhatsappError('');
      showToast('تم إزالة رقم الواتساب للعميل');
      return;
    }

    const cleaned = cleanEgyptianPhone(trimmed);
    if (!isValidEgyptianPhone(cleaned)) {
      const err = getEgyptianPhoneError(cleaned);
      setWhatsappError(err || 'يرجى إدخال رقم محمول مصري صحيح (11 رقم)');
      return;
    }

    updateClient(client.id, { whatsappPhone: cleaned });
    setIsEditingWhatsapp(false);
    setWhatsappError('');
    showToast(`تم حفظ رقم الواتساب: ${cleaned}`);
  };

  const generateClientWhatsAppReport = () => {
    return buildClientWhatsAppStatement({
      clientName: client.name,
      walletsCount: wallets.length,
      timeRange,
      baseAmount: (timeRange !== 'all' && baseAmount === 0 && overallAllRecharges > 0) ? overallAllRecharges : baseAmount,
      commissionPercent,
      commissionAmount: (timeRange !== 'all' && baseAmount === 0 && overallAllRecharges > 0) ? overallTotals.commissionAmount : commissionAmount,
      effectiveMode,
      hasExcessDebt,
      finalAmount,
      paidAmount: (timeRange !== 'all' && baseAmount === 0 && overallAllRecharges > 0) ? allPaidAmount : paidAmount,
      remainingDebt,
      creditExcess,
      isSettled,
      recharges: clientCycleActiveTx,
      payments: clientPayments,
      excessDebt: hasExcessDebt ? clientExcessDebt : 0,
      excessDebtDate: clientExcessDate,
      currentDayKey: activeBusinessDayKey,
      clientWallets: wallets
    });
  };

  const handleToggleDailyShift = async (e) => {
    if (e) e.stopPropagation();
    if (!activeDailyShift) {
      const started = startClientDailyShift?.(client.id);
      if (started?.shiftId) {
        setSelectedShiftFilter(started.shiftId);
        setWalletPage(1);
        setIsExpanded(true);
      }
      return;
    }
    const openOps = getClientShiftOperations({
      client,
      transactions,
      activeShift: activeDailyShift,
      commissionMode,
      commissionPercent
    });

    const confirmed = await askConfirm({
      title: `تقفيل ${activeDailyShift.title || 'يومية العميل'}: ${client.name}`,
      message: `سيتم غلق يومية العميل وحفظها لحساب يوم (${activeDailyShift.businessDateLabel})${isClientShiftPastMidnight ? ' (تم إغلاقها بعد منتصف الليل وتُحسب ليوم البدء)' : ''}.`,
      details: `شحنات هذه اليومية: ${formatCurrency(openOps.netRechargesAmount)} (${openOps.rechargesCount} عملية) | السداد فيها: ${formatCurrency(openOps.paymentsAmount)} | المتبقي المرحّل على العميل: ${formatCurrency(remainingDebt)}`,
      type: 'info',
      confirmText: 'تأكيد تقفيل اليوم',
      cancelText: 'تراجع'
    });

    if (confirmed) {
      closeClientDailyShift?.(client.id, {
        dayRechargesCount: openOps.rechargesCount,
        dayRechargesAmount: openOps.netRechargesAmount,
        dayRawRechargesAmount: openOps.rawRechargesAmount,
        dayPaymentsAmount: openOps.paymentsAmount,
        closingRemainingDebt: remainingDebt,
        closingCreditExcess: creditExcess
      });
    }
  };

  const handleOpenClientWhatsApp = (e) => {
    if (e) e.stopPropagation();
    const targetPhone = client.whatsappPhone || wallets[0]?.phoneNumber;
    if (!targetPhone) {
      showToast('لا يوجد رقم هاتف أو واتساب مسجل لهذا العميل', 'warning');
      return;
    }
    const url = buildWhatsAppUrl(targetPhone, '');
    window.open(url, '_blank');
  };

  const handleSendWhatsAppReport = (e) => {
    if (e) e.stopPropagation();
    const targetPhone = client.whatsappPhone || wallets[0]?.phoneNumber;
    if (!targetPhone) {
      showToast('يرجى إضافة رقم واتساب أو رقم محفظة للعميل أولاً', 'warning');
      return;
    }
    const text = generateClientWhatsAppReport();
    const url = buildWhatsAppUrl(targetPhone, text);
    window.open(url, '_blank');
    showToast(`جاري فتح واتساب لإرسال كشف حساب العميل "${client.name}"`);
  };

  const handleDeleteClient = async () => {
    const confirmed = await askConfirm({
      title: 'حذف العميل بالكامل',
      message: `هل أنت متأكد من حذف العميل "${client.name}" وجميع أرقامه المسجلة؟`,
      details: `سيتم نقل العميل وكافة محافظه (${wallets.length} أرقام) إلى "سلة المحذوفات"، ويمكنك استعادته في أي وقت.`,
      type: 'warning',
      confirmText: 'نعم، احذف العميل',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      deleteClient(client.id);
    }
  };

  const renderWalletHistoryTxCard = (tx) => {
    const isRecharge = tx.type === 'recharge';
    const rawAmt = isRecharge && tx.rawAmount != null && Number(tx.rawAmount) > 0 ? tx.rawAmount : tx.amount;
    const hasNetDiff = isRecharge && tx.rawAmount != null && Number(tx.rawAmount) > 0 && Math.abs(Number(tx.rawAmount) - (Number(tx.amount) || 0)) > 0.009;
    const supAttr = isRecharge ? extractSupplierAttribution(tx) : null;
    const rerouteAudit = isRecharge
      ? getRerouteAuditText(tx, {
          treasuryHistory: treasury?.history,
          clientName: client.name
        })
      : '';
    const showActions = isRecharge && !tx.isShopWallet && (canEdit || canDelete);

    return (
      <div
        key={tx.id}
        className={`flex flex-col gap-1.5 p-2.5 sm:p-3 rounded-xl text-xs border transition-colors ${
          isRecharge
            ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60'
            : 'bg-slate-50/90 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700/60 hover:border-red-200 dark:hover:border-red-900/50'
        }`}
      >
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
              <span
                className={`font-mono font-black text-xs sm:text-sm whitespace-nowrap ${
                  isRecharge ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {isRecharge ? `+ ${formatCurrency(rawAmt)}` : `- ${formatCurrency(tx.amount)}`}
              </span>
              {hasNetDiff && (
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  (على الحساب: {formatCurrency(tx.amount)})
                </span>
              )}
            </div>

            <div className="text-[10px] text-slate-400">
              {isRecharge ? (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold whitespace-nowrap">شحن وإيداع رصيد</span>
                  {isInstapayFundedRecord(tx) && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-black">
                      <span>من إنستاباي</span>
                    </span>
                  )}
                  {supAttr && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-black">
                      <Truck className="w-2.5 h-2.5 shrink-0" />
                      <span>محوّل من {supAttr.supplierName}</span>
                    </span>
                  )}
                  {rerouteAudit && (
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-bold">
                      <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                      <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                    </span>
                  )}
                </div>
              ) : (
                <span>
                  إلى: <span className="font-mono text-slate-600 dark:text-slate-300" dir="ltr">{formatPhone(tx.recipientPhone) || 'غير محدد'}</span>
                </span>
              )}
            </div>
          </div>

          <div className="text-left text-[11px] text-slate-500 dark:text-slate-400 shrink-0 whitespace-nowrap">
            <div className="font-semibold text-slate-700 dark:text-slate-300">{formatTimeArabic(tx.date)}</div>
            <div className="text-[10px] text-slate-400 font-mono">{tx.dateOnly}</div>
          </div>
        </div>

        {showActions && (
          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1.5 border-t border-emerald-200/70 dark:border-emerald-800/50">
            {canRerouteRecharge && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveHistoryWalletId(null);
                  setModalData({ tx });
                  setActiveModal('rerouteRecharge');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap"
                title="تعديل مسار ومصدر الشحن"
              >
                <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                <span>تعديل المسار</span>
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  promptCancelClientRecharge?.(tx);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 transition-colors whitespace-nowrap"
                title="إلغاء العملية بالكامل واسترداد رصيدها"
              >
                <X className="w-2.5 h-2.5 shrink-0" />
                <span>إلغاء العملية</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const getClientWalletTransactions = (wallet) => {
    const cleanWalletPhone = cleanEgyptianPhone(wallet?.phoneNumber || '');
    return (transactions || []).filter(t => {
      if (!t || t.isShopWallet) return false;
      if (t.walletId === wallet.id) return true;
      if (!t.walletId && cleanWalletPhone && (t.clientId === client.id || t.customerId === client.id)) {
        const cleanTxPhone = cleanEgyptianPhone(t.walletPhone || '');
        if (cleanTxPhone !== cleanWalletPhone) return false;
        if (t.shiftId && wallet.shiftId && t.shiftId !== wallet.shiftId) return false;
        return true;
      }
      return false;
    });
  };

  const renderWalletHistoryPanel = (wallet, walletTxList, stats, compact = false) => (
    <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-slate-200 dark:border-slate-700/80 shadow-md space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 shrink-0">
            <History className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">
              سجل عمليات الرقم ({formatPhone(wallet.phoneNumber)})
            </h4>
            <span className="text-[10px] text-slate-400 block truncate">
              {wallet.label || 'محفظة العميل'} • {walletTxList.length} {walletTxList.length === 1 ? 'عملية مسجلة' : 'عمليات مسجلة'}
            </span>
          </div>
        </div>
        <button
          onClick={() => setActiveHistoryWalletId(null)}
          className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          title="إغلاق السجل"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Transactions List */}
      <div className={`${compact ? 'max-h-56' : 'max-h-64'} overflow-y-auto space-y-2 pr-1`}>
        {walletTxList.length === 0 ? (
          <div className="text-center py-6 text-slate-400 text-xs">
            <History className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600 mb-1" />
            <p>لا توجد عمليات تحويل أو شحن مسجلة لهذا الرقم حتى الآن.</p>
          </div>
        ) : (
          walletTxList.map((tx) => renderWalletHistoryTxCard(tx))
        )}
      </div>

      {/* History Summary Footer */}
      {walletTxList.length > 0 && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>إجمالي المحول من الرقم:</span>
          <span className="font-mono font-black text-slate-800 dark:text-slate-200">
            {formatCurrency(stats.totalTransfersOut)}
          </span>
        </div>
      )}
    </div>
  );

  const isPinned = Boolean(client?.isPinned);

  return (
    <div
      className={`card-hover bg-white dark:bg-slate-900 rounded-2xl border max-lg:border-0 max-lg:border-b-[3px] shadow-sm relative transition-all duration-300 ${
        isPinned
          ? 'border-amber-300/90 dark:border-amber-700/70 ring-1 ring-amber-200/80 dark:ring-amber-800/40 max-lg:border-b-amber-400/90 dark:max-lg:border-b-amber-500/70'
          : 'border-slate-200 dark:border-slate-800 max-lg:border-b-rose-400/85 dark:max-lg:border-b-rose-500/70'
      }`}
    >

      {/* Client Header */}
      <div
        onClick={(e) => {
          if (e.target.closest('button, input, select, textarea, a, [data-no-collapse]')) return;
          setIsExpanded(prev => !prev);
        }}
        className={`p-3.5 sm:p-5 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 space-y-3.5 sm:space-y-4 cursor-pointer transition-colors ${
          isExpanded
            ? 'border-b border-slate-200/80 dark:border-slate-800 rounded-t-2xl'
            : 'rounded-2xl'
        }`}
        title={isExpanded ? 'اضغط في أي مكان بالرأس لطي أرقام العميل' : 'اضغط في أي مكان بالرأس لعرض أرقام العميل'}
      >

        {/* Row 1: Clean Identity & Action Controls */}
        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3 sm:gap-3.5">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-slate-900 to-slate-700 dark:from-red-600 dark:to-rose-700 text-white font-black text-base flex items-center justify-center shadow-xs shrink-0">
              {client.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight truncate">
                  {client.name}
                </h3>
                {canEdit ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-black border border-slate-200/80 dark:border-slate-700 shrink-0"
                    title="تحويل تصنيف العميل بين كبار عملاء وعميل عادي"
                  >
                    <button
                      type="button"
                      onClick={(e) => handleSetClientTier('vip', e)}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        !isRegularClient
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      كبار عملاء
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleSetClientTier('regular', e)}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        isRegularClient
                          ? 'bg-red-600 text-white shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      عميل عادي
                    </button>
                  </div>
                ) : (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black border shrink-0 ${
                      isRegularClient
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                    }`}
                  >
                    {isRegularClient ? 'عميل عادي' : 'كبار عملاء'}
                  </span>
                )}
                {isPinned && (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-700/70 shrink-0"
                    title="عميل مثبت في أعلى القائمة"
                  >
                    <Pin className="w-2.5 h-2.5 fill-current rotate-45 shrink-0" />
                    <span>مثبت</span>
                  </span>
                )}

                {/* Compact Classification Pill */}
                {effectiveClientType === 'دائن' ? (
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-black bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800" title="عميل دائن: له رصيد مستحق">
                    دائن
                  </span>
                ) : (
                  <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg text-[11px] font-bold border border-slate-200/80 dark:border-slate-700">
                    <button
                      type="button"
                      disabled={remainingDebt > 0 || hasExcessDebt || effectiveClientType === 'مدين'}
                      onClick={() => handleSetClientType('عادي')}
                      className={`px-2 py-0.5 rounded-md transition-all ${
                        effectiveClientType === 'عادي'
                          ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-2xs font-black'
                          : (remainingDebt > 0 || hasExcessDebt || effectiveClientType === 'مدين')
                          ? 'text-slate-400 opacity-40 cursor-not-allowed'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                      }`}
                      title={(remainingDebt > 0 || hasExcessDebt || effectiveClientType === 'مدين') ? 'مقفل: يتحول العميل إلى عادي تلقائياً عند سداد كل ما عليه' : 'عميل عادي (حساب خالص)'}
                    >
                      عادي
                    </button>
                    <button
                      type="button"
                      disabled={effectiveClientType === 'مدين' || remainingDebt <= 0}
                      onClick={() => handleSetClientType('مدين')}
                      className={`px-2 py-0.5 rounded-md transition-all ${
                        effectiveClientType === 'مدين'
                          ? 'bg-rose-600 text-white shadow-2xs font-black'
                          : remainingDebt <= 0
                          ? 'text-slate-400 opacity-40 cursor-not-allowed'
                          : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                      }`}
                      title={remainingDebt <= 0 ? 'العميل حسابه خالص (0 ج.م)' : 'عميل مدين'}
                    >
                      مدين
                    </button>
                  </div>
                )}

                {/* Compact Green Per-Client Daily Shift Button */}
                {canDailyShifts && (
                <button
                  type="button"
                  onClick={handleToggleDailyShift}
                  className={`btn-interactive inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black transition-colors shrink-0 ${
                    activeDailyShift
                      ? isClientShiftPastMidnight
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white ring-1 ring-amber-400'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                  title={
                    activeDailyShift
                      ? `يومية مفتوحة منذ (${activeDailyShift.businessDateLabel} - ${activeDailyShift.startedAtTimeStr}) — اضغط لتقفيل اليومية`
                      : 'بدء يومية جديدة لهذا العميل (كل العمليات القادمة تُحسب في يوم البدء حتى تقفلها)'
                  }
                >
                  {activeDailyShift ? (
                    <>
                      <Square className="w-2.5 h-2.5 fill-current shrink-0" />
                      <span>تقفيل اليوم</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-2.5 h-2.5 fill-current shrink-0" />
                      <span>بدء يوم</span>
                    </>
                  )}
                </button>
                )}
              </div>

              {/* Clean Subtle Meta Line: Wallets count + Notes + Inline WhatsApp */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mt-1">
                <span className="font-semibold text-slate-600 dark:text-slate-300">
                  {wallets.length} {wallets.length === 1 ? 'رقم مسجل' : 'أرقام مسجلة'}
                </span>

                {isEditingWhatsapp ? (
                  <div className="flex flex-col gap-1">
                    <div className="inline-flex items-center gap-1 bg-slate-50 dark:bg-slate-800 border border-emerald-400 rounded-lg px-2 py-0.5">
                      <MessageCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                      <input
                        type="tel"
                        dir="ltr"
                        value={whatsappInput}
                        onChange={(e) => {
                          setWhatsappInput(e.target.value);
                          if (whatsappError) setWhatsappError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveWhatsapp();
                          if (e.key === 'Escape') {
                            setIsEditingWhatsapp(false);
                            setWhatsappError('');
                          }
                        }}
                        placeholder="010XXXXXXXX"
                        className="w-28 text-[11px] font-mono font-bold bg-transparent outline-none text-slate-800 dark:text-slate-100"
                        autoFocus
                      />
                      <button type="button" onClick={handleSaveWhatsapp} className="text-emerald-600 hover:text-emerald-700" title="حفظ">
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => { setIsEditingWhatsapp(false); setWhatsappError(''); }}
                        className="text-slate-400 hover:text-slate-600"
                        title="إلغاء"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    {whatsappError && (
                      <span className="text-[10px] font-bold text-rose-500">{whatsappError}</span>
                    )}
                  </div>
                ) : client.whatsappPhone ? (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <MessageCircle className="w-3 h-3 shrink-0" />
                    <button
                      type="button"
                      onClick={handleOpenClientWhatsApp}
                      className="hover:underline font-mono font-bold"
                      title="فتح شات واتساب"
                    >
                      {client.whatsappPhone}
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setWhatsappInput(client.whatsappPhone || '');
                          setIsEditingWhatsapp(true);
                        }}
                        className="text-slate-400 hover:text-emerald-600 p-0.5"
                        title="تعديل رقم الواتساب"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ) : canEdit ? (
                  <button
                    type="button"
                    onClick={() => {
                      setWhatsappInput(wallets[0]?.phoneNumber || '');
                      setIsEditingWhatsapp(true);
                    }}
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors font-medium"
                  >
                    <MessageCircle className="w-3 h-3" />
                    <span>+ واتساب</span>
                  </button>
                ) : null}

                {client.notes && (
                  <span className="truncate max-w-full sm:max-w-xs text-slate-400 dark:text-slate-500">
                    • {client.notes}
                  </span>
                )}

                <SupplierAttributionBadges
                  supplierAttributions={supplierAttributions}
                  rerouteAttributions={rerouteAttributions}
                />
              </div>
            </div>
          </div>

          {/* Clean Action Buttons Group */}
          <div className="w-full 2xl:w-auto flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between 2xl:justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80 2xl:pt-0 2xl:border-t-0 shrink-0">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
              {canClientPayment && (
                <button
                  onClick={handleOpenPayment}
                  className="btn-interactive inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors whitespace-nowrap"
                  title="تسجيل سداد دفعة نقدية لهذا العميل"
                >
                  <Wallet className="w-3.5 h-3.5 shrink-0" />
                  <span>تسجيل سداد</span>
                </button>
              )}

              {canAddClient && !isRegularClient && (
                <button
                  onClick={handleAddWallet}
                  className="btn-interactive inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-bold rounded-xl bg-slate-100 hover:bg-red-50 dark:bg-slate-800 dark:hover:bg-red-950/50 text-slate-700 hover:text-red-600 dark:text-slate-200 dark:hover:text-red-400 border border-slate-200/80 dark:border-slate-700 transition-colors whitespace-nowrap"
                  title="إضافة رقم محمول إضافي لهذا العميل"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>إضافة رقم</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSendWhatsAppReport}
                className={`btn-interactive inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-950/50 text-slate-700 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300 border border-slate-200/80 dark:border-slate-700 transition-colors whitespace-nowrap ${
                  clientArchiveList.length === 0 ? 'col-span-2 sm:col-span-1' : ''
                }`}
                title={client.whatsappPhone ? `إرسال كشف الحساب بالواتساب للرقم (${client.whatsappPhone})` : wallets[0]?.phoneNumber ? `إرسال كشف الحساب بالواتساب للرقم (${wallets[0]?.phoneNumber})` : 'إرسال كشف الحساب بالواتساب'}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>كشف حساب</span>
              </button>

              {clientArchiveList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchiveModal(true)}
                  className="btn-interactive inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-bold rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60 transition-colors whitespace-nowrap"
                  title="عرض أرشيف وتسلسل العمليات لهذا العميل"
                >
                  <Archive className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">الأرشيف</span>
                  <span className="font-mono">({clientArchiveList.length})</span>
                </button>
              )}
            </div>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5 hidden sm:block" />

            {/* Utility Controls Row */}
            <div className="flex items-center justify-between sm:justify-end gap-1.5 bg-slate-50/90 dark:bg-slate-800/50 sm:bg-transparent px-2.5 py-1.5 sm:p-0 rounded-xl border border-slate-200/70 dark:border-slate-800 sm:border-0">
              <div className="flex items-center gap-2">
                <span className="sm:hidden text-[11px] font-bold text-slate-500 dark:text-slate-400">عرض الأرقام:</span>
                {/* Wallets Display Mode Toggle */}
                <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => handleToggleViewMode('grid')}
                    className={`p-1.5 rounded-md transition-all ${
                      walletsViewMode === 'grid'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                    title="عرض الأرقام كـ كروت (شبكة)"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleViewMode('table')}
                    className={`p-1.5 rounded-md transition-all ${
                      walletsViewMode === 'table'
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                    title="عرض الأرقام كـ جدول تفصيلي"
                  >
                    <Table className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {/* Reorder Up / Down & Pin Controls */}
                {(onMoveUp || onMoveDown) && (
                  <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700">
                    <button
                      type="button"
                      disabled={!canMoveUp}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveUp?.();
                      }}
                      className={`p-1 rounded-md transition-colors ${
                        canMoveUp
                          ? 'text-slate-600 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white shadow-2xs'
                          : 'text-slate-300 dark:text-slate-600 opacity-45 cursor-not-allowed'
                      }`}
                      title={
                        canMoveUp
                          ? 'تحريك العميل لأعلى'
                          : pinBoundaryBlockedUp
                          ? 'العملاء المثبتون يبقون في المقدمة دائماً'
                          : 'العميل في أول القائمة بالفعل'
                      }
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveDown}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveDown?.();
                      }}
                      className={`p-1 rounded-md transition-colors ${
                        canMoveDown
                          ? 'text-slate-600 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white shadow-2xs'
                          : 'text-slate-300 dark:text-slate-600 opacity-45 cursor-not-allowed'
                      }`}
                      title={
                        canMoveDown
                          ? 'تحريك العميل لأسفل'
                          : pinBoundaryBlockedDown
                          ? 'آخر عميل في قائمة المثبتين'
                          : 'العميل في آخر القائمة بالفعل'
                      }
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onTogglePin) {
                      onTogglePin();
                    } else {
                      toggleClientPin?.(client.id);
                    }
                  }}
                  className={`p-2 rounded-xl border transition-colors ${
                    isPinned
                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700 hover:bg-amber-200/70 dark:hover:bg-amber-900/50'
                      : 'border-transparent text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                  }`}
                  title={isPinned ? 'إلغاء تثبيت العميل' : 'تثبيت العميل في أول القائمة'}
                >
                  <Pin className={`w-4 h-4 ${isPinned ? 'fill-current rotate-45' : ''}`} />
                </button>

                {onOpenDetails && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDetails(client.id);
                    }}
                    className="p-2 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-xl transition-colors"
                    title="صفحة تفاصيل العميل واليوميات"
                  >
                    <FileText className="w-4 h-4" />
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setModalData({ client });
                      setActiveModal('editClient');
                    }}
                    className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-xl hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                    title="تعديل بيانات العميل وأرقامه ونسبته"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                )}
                {canDelete && (
                  <button
                    onClick={handleDeleteClient}
                    className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    title="حذف العميل بالكامل"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsExpanded(prev => !prev);
                  }}
                  className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  title={isExpanded ? 'طي الأرقام' : 'عرض الأرقام'}
                >
                  <ChevronDown className={`w-4 h-4 transition-transform duration-300 ease-out ${isExpanded ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Clean Financial Summary & Controls */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          {/* Controls Side: Period Filter, Shift Filter & Commission */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 min-w-0 flex-1">
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <span className="text-[11px] font-bold text-slate-400 hidden sm:inline shrink-0">الفترة:</span>
              <div className="grid grid-cols-3 sm:inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 sm:p-0.5 rounded-xl sm:rounded-lg text-[11px] font-bold w-full sm:w-auto gap-1 sm:gap-0">
                <button
                  type="button"
                  onClick={() => setTimeRange('today')}
                  className={`px-1.5 sm:px-2 py-1.5 sm:py-1 rounded-lg sm:rounded-md transition-all flex flex-col sm:flex-row items-center justify-center sm:gap-1 min-w-0 ${
                    timeRange === 'today'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-black'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  <span>اليوم</span>
                  <span className="font-mono text-[10px] sm:text-[11px] opacity-85 truncate max-w-full" dir="ltr">
                    ({formatCurrency(clientStats.today)})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTimeRange('month')}
                  className={`px-1.5 sm:px-2 py-1.5 sm:py-1 rounded-lg sm:rounded-md transition-all flex flex-col sm:flex-row items-center justify-center sm:gap-1 min-w-0 ${
                    timeRange === 'month'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-black'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  <span>الشهر</span>
                  <span className="font-mono text-[10px] sm:text-[11px] opacity-85 truncate max-w-full" dir="ltr">
                    ({formatCurrency(clientStats.month)})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setTimeRange('all')}
                  className={`px-1.5 sm:px-2 py-1.5 sm:py-1 rounded-lg sm:rounded-md transition-all flex items-center justify-center ${
                    timeRange === 'all'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-black'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                  }`}
                >
                  الكل
                </button>
              </div>
            </div>

            {/* Daily Shift Filter Dropdown (custom Popover with max-h scrollable options list) */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <span className="text-[11px] font-bold text-slate-400 shrink-0 inline-flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-blue-500" />
                <span className="sm:hidden lg:inline">اليومية:</span>
              </span>
              <Popover
                variant="menu"
                size="md"
                placement="bottom-start"
                className="p-2 w-80 max-w-[calc(100vw-2rem)]"
                trigger={({ triggerProps, isOpen }) => (
                  <button
                    type="button"
                    {...triggerProps}
                    onClick={(e) => {
                      setShiftFilterSearch('');
                      triggerProps.onClick?.(e);
                    }}
                    className={`w-full sm:w-auto sm:max-w-[220px] inline-flex items-center justify-between gap-2 px-2.5 py-1.5 sm:py-1 rounded-xl sm:rounded-lg text-[11px] font-bold border transition-colors focus:outline-none ${
                      effectiveShiftFilter !== 'all'
                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200 font-black'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                    }`}
                    title="تصفية أرقام العميل حسب اليومية"
                  >
                    <span className="truncate">
                      {selectedShiftOption
                        ? selectedShiftOption.label
                        : `كل اليوميات (${wallets.length} ${wallets.length === 1 ? 'رقم' : 'أرقام'})`}
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                )}
              >
                {({ close }) => {
                  const qShift = shiftFilterSearch.trim().toLowerCase();
                  const visibleShiftOptions = qShift
                    ? shiftFilterOptions.filter(
                        (opt) =>
                          (opt.label || '').toLowerCase().includes(qShift) ||
                          (opt.title || '').toLowerCase().includes(qShift) ||
                          (opt.businessDate || '').toLowerCase().includes(qShift)
                      )
                    : shiftFilterOptions;
                  return (
                    <div className="space-y-1.5">
                      {shiftFilterOptions.length > 0 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={shiftFilterSearch}
                            onChange={(e) => setShiftFilterSearch(e.target.value)}
                            placeholder="ابحث باليومية أو التاريخ..."
                            autoFocus
                            className="w-full pr-8 pl-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        </div>
                      )}

                      <div className="max-h-60 overflow-y-auto overscroll-contain space-y-0.5 pr-0.5">
                        {!qShift && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShiftFilter('all');
                              setSearchShiftOverride(null);
                              setShiftFilterSearch('');
                              setWalletPage(1);
                              close();
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-right text-xs font-bold transition-colors ${
                              effectiveShiftFilter === 'all'
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-black'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="truncate">
                              كل اليوميات ({wallets.length} {wallets.length === 1 ? 'رقم' : 'أرقام'})
                            </span>
                            {effectiveShiftFilter === 'all' && <Check className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />}
                          </button>
                        )}

                        {shiftFilterOptions.length === 0 ? (
                          <div className="px-2.5 py-2 text-[11px] text-slate-400 font-medium text-center">
                            لا توجد يوميات مسجلة بعد لهذا العميل
                          </div>
                        ) : visibleShiftOptions.length === 0 ? (
                          <div className="px-2.5 py-3 text-[11px] text-slate-400 font-bold text-center">
                            لا توجد يوميات مطابقة للبحث
                          </div>
                        ) : (
                          visibleShiftOptions.map((opt) => {
                            const isSelected = effectiveShiftFilter === opt.value || (opt.shiftId && effectiveShiftFilter === opt.shiftId);
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => {
                                  setSelectedShiftFilter(opt.value);
                                  setSearchShiftOverride(null);
                                  setShiftFilterSearch('');
                                  setWalletPage(1);
                                  setIsExpanded(true);
                                  close();
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-right text-xs transition-colors ${
                                  isSelected
                                    ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-black'
                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold'
                                }`}
                                title={opt.label}
                              >
                                <span className="leading-snug break-words">{opt.label}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                }}
              </Popover>
            </div>

            {!hasExcessDebt && !hasOnlyPresetCommission && !(isSettled || (effectiveClientType === 'عادي' && baseAmount === 0)) && (
              <div className="w-full sm:w-auto flex">
                <ClientCommissionControl
                  compact
                  allowNone
                  baseAmount={baseAmount}
                  mode={effectiveMode}
                  factor={commissionPercent}
                  onToggleMode={handleToggleMode}
                  onSelectMode={handleSelectMode}
                  onChangeFactor={handleChangeCommissionFactor}
                />
              </div>
            )}
          </div>

          {/* Compact Architectural 4-Column Stat Strip (full row below filters until 2xl to prevent cell clipping) */}
          <div
            className="w-full 2xl:w-auto grid grid-cols-2 sm:grid-cols-4 2xl:inline-grid gap-1.5 sm:gap-0 sm:divide-x sm:divide-x-reverse sm:divide-slate-200/70 dark:sm:divide-slate-800 sm:rounded-xl sm:bg-slate-50/70 dark:sm:bg-slate-800/40 sm:border sm:border-slate-200/70 dark:sm:border-slate-800"
            title={statStripSummary.isShiftScoped && selectedShiftOption ? `حساب ${selectedShiftOption.title} فقط` : undefined}
          >
            {/* 1. قبل العمولة */}
            <div className="min-w-0 p-2 sm:px-3 sm:py-1.5 rounded-xl sm:rounded-none border border-slate-200/80 dark:border-slate-800 sm:border-0 bg-slate-50/80 dark:bg-slate-800/40 sm:bg-transparent flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-0.5 2xl:gap-2">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                {statStripSummary.useExcessDebtLabels ? 'الأساسي' : 'قبل العمولة'}
              </span>
              <span className="font-mono text-xs 2xl:text-[11px] font-black text-slate-800 dark:text-slate-100 tabular-nums" dir="ltr">
                {formatCurrency(statStripSummary.baseAmount)}
              </span>
            </div>

            {/* 2. المطلوب */}
            <div className="min-w-0 p-2 sm:px-3 sm:py-1.5 rounded-xl sm:rounded-none border border-slate-200/80 dark:border-slate-800 sm:border-0 bg-slate-50/80 dark:bg-slate-800/40 sm:bg-transparent flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-0.5 2xl:gap-2">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                {statStripSummary.useExcessDebtLabels ? 'المطلوب الأصلي' : 'المطلوب'}
              </span>
              <span
                className={`font-mono text-xs 2xl:text-[11px] font-black tabular-nums ${
                  statStripSummary.requiredAmount === 0
                    ? 'text-slate-700 dark:text-slate-200'
                    : statStripSummary.effectiveMode === 'add' && !statStripSummary.useExcessDebtLabels
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
                dir="ltr"
              >
                {formatCurrency(statStripSummary.requiredAmount)}
              </span>
            </div>

            {/* 3. المسدد */}
            <div className="min-w-0 p-2 sm:px-3 sm:py-1.5 rounded-xl sm:rounded-none border border-slate-200/80 dark:border-slate-800 sm:border-0 bg-slate-50/80 dark:bg-slate-800/40 sm:bg-transparent flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-0.5 2xl:gap-2">
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">المسدد</span>
              <span className="font-mono text-xs 2xl:text-[11px] font-black text-emerald-600 dark:text-emerald-400 tabular-nums" dir="ltr">
                {formatCurrency(statStripSummary.paidAmount)}
              </span>
            </div>

            {/* 4. الصافي / الحالة */}
            <div className={`min-w-0 p-2 sm:px-3 sm:py-1.5 rounded-xl sm:rounded-none border sm:border-0 flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-0.5 2xl:gap-2 ${
              statStripSummary.creditExcess > 0
                ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/60'
                : statStripSummary.isSettled
                ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/60'
                : 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60'
            }`}>
              {statStripSummary.creditExcess > 0 ? (
                <>
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">دائن</span>
                  <span className="font-mono text-xs 2xl:text-[11px] font-black text-emerald-700 dark:text-emerald-300 tabular-nums" dir="ltr">
                    {formatCurrency(statStripSummary.creditExcess)}
                  </span>
                </>
              ) : statStripSummary.isSettled ? (
                <>
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span>الحالة</span>
                  </span>
                  <span className="text-xs 2xl:text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                    خالص (0 ج.م)
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300">المتبقي</span>
                  <span className="font-mono text-xs 2xl:text-[11px] font-black text-rose-600 dark:text-rose-400 tabular-nums" dir="ltr">
                    {formatCurrency(statStripSummary.remainingAmount)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

      </div>

      {/* Wallets List Section (Animated Accordion) */}
      <div className={`accordion-wrapper ${isExpanded ? 'expanded' : 'collapsed'}`}>
        <div className={`accordion-inner ${isExpanded ? 'sm:overflow-visible' : 'overflow-hidden'}`}>
          <div className="p-3.5 sm:p-5 lg:p-6 space-y-4">
          {selectedShiftOption && (
            <div className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border text-[11px] font-black ${
              selectedShiftOption.isOpen
                ? 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
            }`}>
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedShiftOption.isOpen ? (
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                ) : (
                  <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
                <span>
                  {selectedShiftOption.isOpen ? 'اليومية المفتوحة الآن:' : 'تصفية حسب:'} {selectedShiftOption.title} ({selectedShiftOption.businessDate})
                </span>
                <span className="font-mono opacity-90">
                  • {displayedWallets.length} {displayedWallets.length === 1 ? 'رقم' : 'أرقام'}
                  {selectedShiftOps ? ` • ${selectedShiftOps.rechargesCount || 0} شحنات (${formatCurrency(selectedShiftOps.netRechargesAmount || 0)})` : ''}
                  {selectedShiftOps && selectedShiftOps.paymentsAmount ? ` • سداد: ${formatCurrency(selectedShiftOps.paymentsAmount)}` : ''}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      const opsCount = (selectedShiftOps?.rechargesCount || 0) + ((selectedShiftOps?.payments || []).length || 0);
                      const netAmt = Number(selectedShiftOps?.netRechargesAmount) || 0;
                      const paidAmt = Number(selectedShiftOps?.paymentsAmount) || 0;
                      const detailsNote = opsCount > 0
                        ? `تحتوي هذه اليومية على ${opsCount} عملية مسجلة (شحنات صافي: ${formatCurrency(netAmt)} — سداد: ${formatCurrency(paidAmt)}). عند التأكيد سيتم حذف اليومية وحذف وعكس جميع مبالغها بالكامل من حساب العميل والخزينة والمحافظ والموردين المرتبطين.`
                        : 'هذه اليومية فارغة ولا تحتوي على أي عمليات أو مبالغ مسجلة.';
                      const confirmed = await askConfirm({
                        title: `حذف ${selectedShiftOption.title || 'اليومية'} وجميع مبالغها`,
                        message: `هل تريد بالتأكيد حذف "${selectedShiftOption.title}" (${selectedShiftOption.businessDate || ''}) للعميل "${client.name}"؟`,
                        details: detailsNote,
                        type: 'danger',
                        confirmText: 'حذف اليومية ومبالغها',
                        cancelText: 'إلغاء'
                      });
                      if (confirmed) {
                        deleteClientDailyShift?.(
                          client.id,
                          selectedShiftOption.isOpen
                            ? selectedShiftOption.shiftId
                            : (selectedShiftOption.value || selectedShiftOption.shiftId),
                          Boolean(selectedShiftOption.isOpen)
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 text-[10px] font-black transition-colors"
                    title="حذف هذه اليومية وجميع مبالغها من الحسابات"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>حذف اليومية</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (isSearchActive) {
                      setSearchShiftOverride('all');
                    } else {
                      setSelectedShiftFilter('all');
                    }
                    setWalletPage(1);
                  }}
                  className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 hover:bg-blue-100 text-[10px] font-black transition-colors"
                >
                  عرض كل الأرقام
                </button>
              </div>
            </div>
          )}
          {searchQuery.trim() && displayedWallets.length > 0 && (searchWalletResolution.hasWalletMatches || displayedWallets.length < wallets.length) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[11px] font-black text-blue-700 dark:text-blue-300">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {searchWalletResolution.hasWalletMatches
                    ? `نتيجة البحث: يظهر ${displayedWallets.length} من أصل ${wallets.length} ${wallets.length === 1 ? 'رقم' : 'أرقام'}`
                    : `تصفية الأرقام حسب البحث: يظهر ${displayedWallets.length} من أصل ${wallets.length} أرقام`}
                </span>
                {searchWalletResolution.hasWalletMatches && searchWalletResolution.matchedShiftOptions.length === 1 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 dark:bg-slate-900 border border-blue-200 dark:border-blue-700 text-blue-800 dark:text-blue-200 font-bold">
                    <Calendar className="w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span>تبع: {searchWalletResolution.matchedShiftOptions[0].label}</span>
                  </span>
                )}
                {searchWalletResolution.hasWalletMatches && searchWalletResolution.matchedShiftOptions.length === 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/90 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold">
                    <Calendar className="w-3 h-3 shrink-0 text-slate-400" />
                    <span>رقم مسجل خارج اليوميات</span>
                  </span>
                )}
                {searchWalletResolution.hasWalletMatches && searchWalletResolution.matchedShiftOptions.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] font-bold opacity-80">موجود في:</span>
                    {searchWalletResolution.matchedShiftOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setSearchShiftOverride(opt.value);
                          setWalletPage(1);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold transition-colors ${
                          effectiveShiftFilter === opt.value
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-200 border-blue-200 dark:border-blue-700 hover:bg-blue-100'
                        }`}
                      >
                        <Calendar className="w-2.5 h-2.5 shrink-0" />
                        <span>{opt.title} ({opt.businessDate})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {effectiveShiftFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    if (isSearchActive) {
                      setSearchShiftOverride('all');
                    } else {
                      setSelectedShiftFilter('all');
                    }
                    setWalletPage(1);
                  }}
                  className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 hover:bg-blue-100 text-[10px] font-black transition-colors shrink-0"
                >
                  عرض كل الأرقام
                </button>
              )}
            </div>
          )}
          {wallets.length === 0 ? (
            <div className="text-center py-8 px-4 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              <Smartphone className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                لا توجد أرقام هواتف مسجلة لهذا العميل حتى الآن.
              </p>
              <button
                onClick={handleAddWallet}
                className="mt-3 inline-flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة أول رقم محمول</span>
              </button>
            </div>
          ) : displayedWallets.length === 0 ? (
            <div className="text-center py-6 px-4 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5">
              <p className="text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                {selectedShiftOption
                  ? `لا توجد أرقام تم التعامل عليها في "${selectedShiftOption.title}".`
                  : 'لا توجد أرقام مطابقة لنتيجة البحث.'}
              </p>
              {selectedShiftOption && (
                <button
                  type="button"
                  onClick={() => {
                    if (isSearchActive) {
                      setSearchShiftOverride('all');
                    } else {
                      setSelectedShiftFilter('all');
                    }
                    setWalletPage(1);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
                >
                  عرض كل الأرقام
                </button>
              )}
            </div>
          ) : (
            <>
              {walletsViewMode === 'table' ? (
                /* Table View Mode (Responsive Compact Rows on Mobile + Full Table on Tablet/Desktop) */
                <>
                  {/* Mobile Compact Wallet Rows */}
                  <div className="md:hidden space-y-2.5">
                    {paginatedWallets.map((wallet, index) => {
                      const isHistoryOpen = activeHistoryWalletId === wallet.id;
                      const walletTxList = getClientWalletTransactions(wallet);
                      const carrier = resolveWalletCarrier(wallet);
                      const stats = calculateWalletStats(wallet, transactions);
                      const isNameAcc = !wallet.isShopWallet && isNameClientWalletType(wallet.walletType);
                      const hasLim = stats.hasLimit !== false;
                      const statsLimit = stats.clientMonthlyLimit || 1;
                      const rowNumber = (validWalletPage - 1) * WALLETS_PER_PAGE + index + 1;
                      const monthlyPct = hasLim ? Math.min(100, (stats.totalRecharges / statsLimit) * 100) : 0;

                      return (
                        <div
                          key={wallet.id}
                          className={`rounded-2xl p-3.5 border transition-colors space-y-2.5 ${
                            isHistoryOpen
                              ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/90 dark:border-slate-700/80'
                          }`}
                        >
                          {/* Top Line: Index, Phone/Name, Copy, Carrier */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-mono font-black flex items-center justify-center shrink-0">
                                {isNameAcc ? `حساب ${rowNumber}` : `رقم ${rowNumber}`}
                              </span>
                              <span className={`${isNameAcc ? '' : 'font-mono tracking-wide'} font-black text-sm text-slate-900 dark:text-white truncate`} dir={isNameAcc ? 'rtl' : 'ltr'}>
                                {formatPhone(wallet.phoneNumber)}
                              </span>
                              <button
                                onClick={(e) => handleCopyPhone(wallet.phoneNumber, e)}
                                className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-600 transition-colors shrink-0"
                                title={isNameAcc ? 'نسخ الاسم' : 'نسخ الرقم'}
                              >
                                {copiedPhone === wallet.phoneNumber ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                            {carrier && (
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40 shrink-0">
                                {carrier.name}
                              </span>
                            )}
                          </div>

                          {/* Label + Daily */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white dark:bg-slate-900/70 px-2.5 py-1.5 rounded-xl border border-slate-200/70 dark:border-slate-700/60">
                            <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                              <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span>{wallet.label || carrier?.name || 'محفظة العميل'}</span>
                            </span>
                            <span className="font-mono text-slate-600 dark:text-slate-300">
                              اليوم: <strong className={hasLim && stats.isClientDailyOver ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}>{formatCurrency(stats.todayRecharges)}</strong>
                              {hasLim ? (
                                <span className="text-[10px] text-slate-400 mr-1">
                                  ({stats.isClientDailyOver ? `+${formatCurrency(stats.clientDailyOverAmount)}` : `باقي ${formatCurrency(stats.remainingClientDaily)}`})
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 mr-1">(بدون ليميت)</span>
                              )}
                            </span>
                          </div>
                          {renderWalletSearchShiftBadges(wallet.id)}

                          {/* Monthly Summary / Progress */}
                          {hasLim ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                                <span className="text-slate-500 dark:text-slate-400">
                                  الشهر: <strong className="font-mono text-slate-800 dark:text-slate-200">{formatCurrency(stats.totalRecharges)}</strong>
                                  <span className="text-[10px] text-slate-400 mr-1">({monthlyPct.toFixed(0)}%)</span>
                                </span>
                                <span className={`font-semibold text-[10px] ${stats.isClientMonthlyOver ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                  {stats.isClientMonthlyOver
                                    ? `تجاوز: ${formatCurrency(stats.clientMonthlyOverAmount)}`
                                    : `متبقي: ${formatCurrency(stats.remainingClientMonthly)}`}
                                </span>
                              </div>
                              <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${stats.isClientMonthlyOver ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                  style={{ width: `${monthlyPct}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                              <span className="text-slate-500 dark:text-slate-400">
                                إجمالي الشهر: <strong className="font-mono text-slate-800 dark:text-slate-200">{formatCurrency(stats.totalRecharges)}</strong>
                              </span>
                              <span className="text-[10px] text-slate-400">بدون ليميت شهري</span>
                            </div>
                          )}

                          {/* Actions */}
                          <div className="flex items-center gap-1.5 pt-1">
                            {!wallet.isShopWallet && (
                              <button
                                onClick={() => handleRechargeWallet(wallet)}
                                className="btn-interactive flex-1 h-9 flex items-center justify-center gap-1 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 text-white font-bold text-xs shadow-xs"
                              >
                                <ArrowDownToLine className="w-3.5 h-3.5" />
                                <span>شحن</span>
                              </button>
                            )}
                            {canEdit && (
                              <button
                                onClick={() => handleEditWallet(wallet)}
                                className="h-9 px-2.5 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                title="تعديل اسم المحفظة"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveHistoryWalletId(isHistoryOpen ? null : wallet.id);
                              }}
                              className={`h-9 px-2.5 rounded-xl border inline-flex items-center gap-1 text-xs font-mono font-bold ${
                                isHistoryOpen
                                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                              title="عرض سجل العمليات"
                            >
                              <History className="w-3.5 h-3.5" />
                              <span>({walletTxList.length})</span>
                            </button>
                            {canDelete && (
                              <button
                                onClick={() => handleDeleteWallet(wallet)}
                                className="h-9 w-9 flex items-center justify-center rounded-xl bg-white dark:bg-slate-800 text-slate-400 hover:text-rose-600 border border-slate-200 dark:border-slate-700"
                                title="حذف هذا الرقم"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {isHistoryOpen && renderWalletHistoryPanel(wallet, walletTxList, stats, true)}
                        </div>
                      );
                    })}
                  </div>

                  {/* Tablet & Desktop Table */}
                  <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xs">
                    <table className="w-full text-right border-collapse min-w-[760px]">
                      <thead>
                        <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-[11px] font-bold border-b border-slate-200/80 dark:border-slate-700">
                          <th className="py-3 px-3 text-center w-12">#</th>
                          <th className="py-3 px-3">رقم المحفظة والشبكة</th>
                          <th className="py-3 px-3">المسمى والحالة</th>
                          <th className="py-3 px-3">شحن اليوم (حد 60,000 ج.م)</th>
                          <th className="py-3 px-3">شحن الشهر (حد 200,000 ج.م)</th>
                          <th className="py-3 px-3 text-center">الإجراءات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {paginatedWallets.map((wallet, index) => {
                          const isHistoryOpen = activeHistoryWalletId === wallet.id;
                          const walletTxList = getClientWalletTransactions(wallet);
                          const carrier = resolveWalletCarrier(wallet);
                          const stats = calculateWalletStats(wallet, transactions);
                          const isNameAcc = !wallet.isShopWallet && isNameClientWalletType(wallet.walletType);
                          const hasLim = stats.hasLimit !== false;
                          const rowNumber = (validWalletPage - 1) * WALLETS_PER_PAGE + index + 1;

                          return (
                            <React.Fragment key={wallet.id}>
                              <tr className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                                isHistoryOpen ? 'bg-emerald-50/50 dark:bg-emerald-950/25' : ''
                              }`}>
                                {/* Row Index */}
                                <td className="py-3 px-3 text-center font-mono font-bold text-slate-400">
                                  {rowNumber}
                                </td>

                                {/* Phone Number / Name & Carrier */}
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-2">
                                    <span className={`${isNameAcc ? '' : 'font-mono tracking-wide'} font-black text-sm text-slate-900 dark:text-white`} dir={isNameAcc ? 'rtl' : 'ltr'}>
                                      {formatPhone(wallet.phoneNumber)}
                                    </span>
                                    <button
                                      onClick={(e) => handleCopyPhone(wallet.phoneNumber, e)}
                                      className="p-1 rounded text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                      title={isNameAcc ? 'نسخ الاسم' : 'نسخ الرقم'}
                                    >
                                      {copiedPhone === wallet.phoneNumber ? (
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    {carrier && (
                                      <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40">
                                        {carrier.name}
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* Label */}
                                <td className="py-3 px-3">
                                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                                    <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    <span>{wallet.label || carrier?.name || 'محفظة العميل'}</span>
                                  </div>
                                  {renderWalletSearchShiftBadges(wallet.id)}
                                </td>

                                {/* Today Recharges (Limit: 60k only for Vodafone Cash) */}
                                <td className="py-3 px-3">
                                  <div className="space-y-0.5">
                                    <div className="font-black font-mono text-xs text-slate-800 dark:text-slate-200">
                                      {formatCurrency(stats.todayRecharges)}
                                      {hasLim && <span className="text-[10px] text-slate-400 font-normal mr-1">/ 60,000 ج.م</span>}
                                    </div>
                                    {hasLim ? (
                                      <div className={`text-[10px] font-mono ${
                                        stats.isClientDailyOver ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-emerald-600 dark:text-emerald-400'
                                      }`}>
                                        {stats.isClientDailyOver ? `تجاوز (+${formatCurrency(stats.clientDailyOverAmount)})` : `متبقي: ${formatCurrency(stats.remainingClientDaily)}`}
                                      </div>
                                    ) : (
                                      <div className="text-[10px] text-slate-400">بدون ليميت</div>
                                    )}
                                  </div>
                                </td>

                                {/* Monthly Recharges (Limit: 200k only for Vodafone Cash) */}
                                <td className="py-3 px-3 min-w-[150px]">
                                  {hasLim ? (
                                    <div className="space-y-1">
                                      <div className="flex items-center justify-between text-[11px]">
                                        <span className="font-black font-mono text-slate-800 dark:text-slate-200">
                                          {formatCurrency(stats.totalRecharges)}
                                        </span>
                                        <span className="text-[10px] text-slate-400 font-mono">
                                          {((stats.totalRecharges / (stats.clientMonthlyLimit || 1)) * 100).toFixed(0)}%
                                        </span>
                                      </div>
                                      <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                                        <div
                                          className={`h-full rounded-full transition-all duration-300 ${
                                            stats.isClientMonthlyOver ? 'bg-amber-500' : 'bg-emerald-500'
                                          }`}
                                          style={{ width: `${Math.min(100, (stats.totalRecharges / (stats.clientMonthlyLimit || 1)) * 100)}%` }}
                                        />
                                      </div>
                                      <div className="flex items-center justify-between text-[9px] text-slate-400">
                                        <span>الليميت: {formatCurrency(stats.clientMonthlyLimit)}</span>
                                        <span className={`font-semibold ${stats.isClientMonthlyOver ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                          {stats.isClientMonthlyOver
                                            ? `تجاوز: ${formatCurrency(stats.clientMonthlyOverAmount)}`
                                            : `متبقي: ${formatCurrency(stats.remainingClientMonthly)}`}
                                        </span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <div className="font-black font-mono text-xs text-slate-800 dark:text-slate-200">
                                        {formatCurrency(stats.totalRecharges)}
                                      </div>
                                      <div className="text-[10px] text-slate-400">بدون ليميت شهري</div>
                                    </div>
                                  )}
                                </td>

                                {/* Quick Actions */}
                                <td className="py-3 px-3 text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    {!wallet.isShopWallet && canNewTransfer && (
                                    <button
                                      onClick={() => handleRechargeWallet(wallet)}
                                      className="btn-interactive inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-bold text-xs shadow-xs shadow-emerald-600/20"
                                      title="شحن وإضافة رصيد لهذا الخط"
                                    >
                                      <ArrowDownToLine className="w-3.5 h-3.5" />
                                      <span>شحن</span>
                                    </button>
                                    )}

                                    {canEdit && (
                                      <button
                                        onClick={() => handleEditWallet(wallet)}
                                        className="p-1.5 rounded-xl bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shadow-xs"
                                        title="تعديل اسم المحفظة"
                                      >
                                        <Edit2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveHistoryWalletId(isHistoryOpen ? null : wallet.id);
                                      }}
                                      className={`p-1.5 rounded-xl border transition-colors inline-flex items-center gap-1 text-xs font-mono font-semibold shadow-xs ${
                                        isHistoryOpen
                                          ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border-slate-200 dark:border-slate-700'
                                      }`}
                                      title="عرض سجل العمليات"
                                    >
                                      <History className="w-3.5 h-3.5" />
                                      <span>({walletTxList.length})</span>
                                    </button>

                                    {canDelete && (
                                      <button
                                        onClick={() => handleDeleteWallet(wallet)}
                                        className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-700 transition-colors shadow-xs"
                                        title="حذف هذا الرقم"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>

                              {/* Expandable History Drawer for Table View */}
                              {isHistoryOpen && (
                                <tr className="bg-slate-50/95 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 animate-fadeIn">
                                  <td colSpan={6} className="p-4">
                                    {renderWalletHistoryPanel(wallet, walletTxList, stats)}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                /* Grid Cards View Mode (طريقة عرض الكروت الحالية) */
                <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-3.5 sm:gap-4">
                  {paginatedWallets.map((wallet, index) => {
                    const isHistoryOpen = activeHistoryWalletId === wallet.id;
                    const walletTxList = getClientWalletTransactions(wallet);
                    const carrier = resolveWalletCarrier(wallet);
                    const stats = calculateWalletStats(wallet, transactions);
                    const isNameAcc = !wallet.isShopWallet && isNameClientWalletType(wallet.walletType);
                    const hasLim = stats.hasLimit !== false;
                    const cardNumber = (validWalletPage - 1) * WALLETS_PER_PAGE + index + 1;

                    return (
                      <div
                        key={wallet.id}
                        className="relative bg-slate-50/80 dark:bg-slate-800/50 rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 dark:border-slate-700/70 hover:border-emerald-300 dark:hover:border-emerald-900/60 transition-all duration-200 group flex flex-col justify-between"
                      >
                        {/* Top Row: Numbering Badge, Label & Carrier Badge */}
                        <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-mono font-black shrink-0">
                              {isNameAcc ? `حساب ${cardNumber}` : `رقم ${cardNumber}`}
                            </span>
                            <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 truncate">
                              {wallet.label || carrier?.name || 'محفظة العميل'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {carrier && (
                              <span className="px-2 py-0.5 text-[10px] sm:text-[11px] font-bold rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40">
                                {carrier.name}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Phone Number / Name Display Box */}
                        <div className="bg-white dark:bg-slate-900/90 p-2.5 sm:p-3 rounded-xl border border-slate-200/80 dark:border-slate-750 flex items-center justify-between gap-2 mb-2.5">
                          <span className={`text-base sm:text-lg xl:text-xl font-black ${isNameAcc ? '' : 'font-mono tracking-wider'} text-slate-900 dark:text-white truncate`} dir={isNameAcc ? 'rtl' : 'ltr'}>
                            {formatPhone(wallet.phoneNumber)}
                          </span>
                          <button
                            onClick={(e) => handleCopyPhone(wallet.phoneNumber, e)}
                            className="btn-interactive shrink-0 flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 bg-slate-100 dark:bg-slate-800 rounded-lg transition-colors"
                            title={isNameAcc ? 'نسخ الاسم' : 'نسخ الرقم'}
                          >
                            {copiedPhone === wallet.phoneNumber ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-[11px] text-emerald-600 font-bold">تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span className="text-[11px]">نسخ</span>
                              </>
                            )}
                          </button>
                        </div>

                        {searchWalletResolution.hasWalletMatches && (
                          <div className="mb-2">{renderWalletSearchShiftBadges(wallet.id)}</div>
                        )}

                        {/* Daily Liquidity / Recharge Tracker */}
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] bg-slate-100/90 dark:bg-slate-800/80 px-2.5 py-1.5 rounded-xl border border-slate-200/60 dark:border-slate-700/60 mb-2">
                          <span className="text-slate-500 dark:text-slate-400">
                            {wallet.isShopWallet ? 'استقبال اليوم:' : 'شحن اليوم:'} <strong className={hasLim && stats.isClientDailyOver ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-slate-800 dark:text-slate-200'}>{formatCurrency(stats.todayRecharges)}</strong>{hasLim ? ' / 60,000 ج.م' : ''}
                          </span>
                          {hasLim ? (
                            <span className={`font-bold font-mono ${stats.isClientDailyOver ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                              {stats.isClientDailyOver ? `تجاوز (+${formatCurrency(stats.clientDailyOverAmount)})` : `متبقي: ${formatCurrency(stats.remainingClientDaily)}`}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-slate-400">بدون ليميت</span>
                          )}
                        </div>

                        {/* Monthly Liquidity / Recharge Tracker */}
                        {hasLim ? (
                          <div className="space-y-1 mb-3 bg-white dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-750">
                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>
                                {wallet.isShopWallet ? 'استقبال الشهر:' : 'شحن الشهر:'} <strong className={stats.isClientMonthlyOver ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-slate-800 dark:text-slate-200'}>{formatCurrency(stats.totalRecharges)}</strong>
                              </span>
                              <span>
                                {wallet.isShopWallet ? 'حد الاستقبال (مرجعي):' : 'الليميت الشهري:'} <strong className="text-slate-800 dark:text-slate-200">{formatCurrency(stats.clientMonthlyLimit)}</strong>
                              </span>
                            </div>
                            <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  stats.isClientMonthlyOver ? 'bg-amber-500' : 'bg-emerald-500'
                                }`}
                                style={{ width: `${Math.min(100, (stats.totalRecharges / (stats.clientMonthlyLimit || 1)) * 100)}%` }}
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px]">
                              <span className="text-slate-400">
                                نسبة الاستقبال: {((stats.totalRecharges / (stats.clientMonthlyLimit || 1)) * 100).toFixed(0)}%
                              </span>
                              <span className={`font-bold ${stats.isClientMonthlyOver ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                {stats.isClientMonthlyOver
                                  ? `تجاوز بمقدار ${formatCurrency(stats.clientMonthlyOverAmount)}`
                                  : wallet.isShopWallet
                                  ? `متبقي للاستقبال: ${formatCurrency(stats.remainingClientMonthly)}`
                                  : `متبقي للشحن: ${formatCurrency(stats.remainingClientMonthly)}`}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2 text-[11px] mb-3 bg-white dark:bg-slate-900/60 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-750">
                            <span className="text-slate-500 dark:text-slate-400">
                              إجمالي الشهر: <strong className="font-mono text-slate-800 dark:text-slate-200">{formatCurrency(stats.totalRecharges)}</strong>
                            </span>
                            <span className="text-[10px] font-bold text-slate-400">بدون ليميت شهري</span>
                          </div>
                        )}

                        {/* Action buttons for this wallet */}
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
                          {/* Direct Recharge Button — only for client lines, not shop lines */}
                          {!wallet.isShopWallet && canNewTransfer && (
                          <button
                            onClick={() => handleRechargeWallet(wallet)}
                            className="btn-interactive flex-1 min-w-0 h-9 sm:h-10 flex items-center justify-center gap-1.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-bold text-xs shadow-sm shadow-emerald-600/25 whitespace-nowrap"
                            title={hasLim ? 'شحن وإضافة رصيد لهذا الخط (حد يومي 60,000 ج.م وشهري 200,000 ج.م)' : 'شحن وإضافة رصيد لهذا الحساب'}
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">شحن رصيد</span>
                          </button>
                          )}

                          {/* Edit Phone / Label */}
                          {canEdit && (
                            <button
                              onClick={() => handleEditWallet(wallet)}
                              className="btn-interactive shrink-0 h-9 sm:h-10 px-2 sm:px-2.5 flex items-center justify-center gap-1 rounded-xl bg-white dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 text-xs font-semibold border border-slate-200/90 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600 shadow-xs"
                              title="تعديل اسم المحفظة"
                            >
                              <Edit2 className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                              <span className="hidden xl:inline">تعديل</span>
                            </button>
                          )}

                          {/* History Toggle */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveHistoryWalletId(isHistoryOpen ? null : wallet.id);
                            }}
                            className={`btn-interactive shrink-0 h-9 sm:h-10 px-2.5 flex items-center justify-center gap-1 rounded-xl text-xs font-semibold border transition-colors shadow-xs ${isHistoryOpen
                              ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900'
                              : 'bg-white dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600'
                              }`}
                            title="عرض شحنات وعمليات هذا الرقم"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span className="font-mono font-bold text-[11px]">({walletTxList.length})</span>
                          </button>

                          {/* Delete Wallet */}
                          {canDelete && (
                            <button
                              onClick={() => handleDeleteWallet(wallet)}
                              className="btn-interactive shrink-0 h-9 sm:h-10 w-9 sm:w-10 flex items-center justify-center rounded-xl bg-white dark:bg-slate-700/80 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 border border-slate-200/90 dark:border-slate-600 hover:border-rose-200 dark:hover:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/40 shadow-xs transition-colors"
                              title="حذف هذا الرقم"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Floating History Popover outside normal div layout */}
                        {isHistoryOpen && (
                          <>
                            {/* Mobile Backdrop */}
                            <div
                              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 sm:hidden animate-fadeIn"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveHistoryWalletId(null);
                              }}
                            />

                            {/* Floating Popover Container with fixed max-height & sticky header/footer */}
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="history-popover-container fixed sm:absolute inset-x-3 bottom-4 sm:inset-x-2 sm:bottom-14 max-h-[80vh] sm:max-h-[350px] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700/80 p-3.5 z-50 animate-popover flex flex-col overflow-hidden"
                            >
                              {/* Popover Header */}
                              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className="p-1.5 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 shrink-0">
                                    <History className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="text-xs font-black text-slate-900 dark:text-white leading-tight truncate">
                                      سجل عمليات هذا الرقم
                                    </h4>
                                    <div className="text-[10px] text-slate-400 truncate flex items-center gap-1 mt-0.5">
                                      <span>{wallet.label || 'محفظة فودافون'}</span>
                                      <span>•</span>
                                      <span dir="ltr" className="font-mono text-slate-600 dark:text-slate-300 font-bold">{formatPhone(wallet.phoneNumber)}</span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0 mr-2">
                                  <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
                                    {walletTxList.length} {walletTxList.length === 1 ? 'عملية' : 'عمليات'}
                                  </span>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActiveHistoryWalletId(null);
                                    }}
                                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                                    title="إغلاق السجل"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                                {/* Popover Transactions List (Scrollable with max-height) */}
                              <div className="overflow-y-auto flex-1 pr-1.5 pl-0.5 space-y-2 max-h-56 sm:max-h-60 overscroll-contain">
                                {walletTxList.length === 0 ? (
                                  <div className="text-center py-6 px-3">
                                    <History className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600 mb-1.5" />
                                    <p className="text-xs text-slate-400">لا توجد عمليات تحويل أو شحن مسجلة لهذا الرقم حتى الآن.</p>
                                  </div>
                                ) : (
                                  walletTxList.map((tx) => renderWalletHistoryTxCard(tx))
                                )}
                              </div>
                              {/* Popover Footer */}
                              {walletTxList.length > 0 && (
                                <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                  <span>إجمالي المحول من الرقم:</span>
                                  <span className="font-black text-slate-800 dark:text-slate-200 font-mono">
                                    {formatCurrency(stats.totalTransfersOut)}
                                  </span>
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Wallets Pagination Bar (Displayed when filtered wallets > WALLETS_PER_PAGE) */}
              {displayedWallets.length > WALLETS_PER_PAGE && (
                <div className="bg-slate-50/80 dark:bg-slate-800/40 rounded-xl p-2.5 sm:p-3 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row items-center justify-between gap-2.5 mt-2">
                  {/* Range Info */}
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400 text-center sm:text-right">
                    <span>عرض الأرقام من </span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {(validWalletPage - 1) * WALLETS_PER_PAGE + 1}
                    </strong>
                    <span> إلى </span>
                    <strong className="text-slate-900 dark:text-white font-mono">
                      {Math.min(displayedWallets.length, validWalletPage * WALLETS_PER_PAGE)}
                    </strong>
                    <span> من إجمالي </span>
                    <strong className="text-red-600 dark:text-red-400 font-mono">
                      {displayedWallets.length}
                    </strong>
                    <span> {displayedWallets.length === 1 ? 'رقم مسجل' : 'أرقام مسجلة'}</span>
                  </div>

                  {/* Navigation Controls */}
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    
                    {/* Previous Page Button */}
                    <button
                      onClick={() => setWalletPage(prev => Math.max(1, prev - 1))}
                      disabled={validWalletPage === 1}
                      className="btn-interactive flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-xs"
                      title="الصفحة السابقة"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                      <span>السابق</span>
                    </button>

                    {/* Page Numbers (compact with ... when totalWalletPages > 8) */}
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {getPaginationItems(validWalletPage, totalWalletPages, 8).map(item => {
                        if (typeof item === 'string') {
                          return (
                            <span key={item} className="px-1.5 text-xs font-black text-slate-400 select-none">
                              ...
                            </span>
                          );
                        }
                        const isActive = item === validWalletPage;
                        return (
                          <button
                            key={item}
                            onClick={() => setWalletPage(item)}
                            className={`btn-interactive w-7 h-7 sm:w-8 sm:h-8 rounded-xl font-bold font-mono text-xs flex items-center justify-center transition-all ${isActive
                              ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-xs shadow-red-600/30'
                              : 'bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                              }`}
                          >
                            {item}
                          </button>
                        );
                      })}
                    </div>

                    {/* Next Page Button */}
                    <button
                      onClick={() => setWalletPage(prev => Math.min(totalWalletPages, prev + 1))}
                      disabled={validWalletPage === totalWalletPages}
                      className="btn-interactive flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-xs"
                      title="الصفحة التالية"
                    >
                      <span>التالي</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>

                  </div>

                </div>
              )}
            </>
          )}
          </div>
        </div>
      </div>

      {/* Always Right Sheet Drawer starting flush at top-right: Client Operations Archive */}
      {showArchiveModal && typeof document !== 'undefined' && createPortal(
        <div data-modal-overlay="true" className="fixed inset-0 z-[9999] overflow-hidden" dir="rtl">
          {/* Backdrop Overlay */}
          <div 
            className={`fixed inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity ${
              closingArchiveModal ? 'animate-right-sheet-backdrop-out' : 'animate-right-sheet-backdrop'
            }`}
            onClick={handleCloseArchiveModal}
          />

          <div className={`fixed top-0 bottom-0 right-0 left-auto h-full max-h-dvh rounded-none sm:rounded-l-3xl border-l z-10 w-full max-w-full sm:max-w-3xl lg:max-w-6xl xl:max-w-7xl bg-white dark:bg-slate-900 shadow-2xl border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden ${
            closingArchiveModal ? 'animate-right-sheet-out' : 'animate-right-sheet'
          }`}>
              {/* Mobile Drag Handle Indicator */}
              <div className="sm:hidden w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto my-2 shrink-0" />
              
              {/* Sheet Header */}
              <div className="p-3.5 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 shrink-0">
                <div className="flex items-start sm:items-center justify-between gap-2.5 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold shadow-xs shrink-0">
                      <Archive className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <h3 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white truncate">
                          أرشيف وتسلسل عمليات: {client.name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-mono shrink-0">
                          {clientArchiveList.length} عملية مسجلة
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        خطوات الحساب مسجلة بالترتيب الزمني خطوة بخطوة بالوقت والتاريخ بالدقيقة
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCloseArchiveModal}
                    className="sm:hidden p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                    title="إغلاق اللوحة الجانبية"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isOwnerMode && canEdit && selectedArchiveKeys.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const keySet = new Set(selectedArchiveKeys);
                          const chosen = clientArchiveList.filter((r) => keySet.has(r.transactionId || r.id));
                          if (chosen.length > 0) setDateShiftModalRecords(chosen);
                        }}
                        className="btn-interactive flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>تعديل تاريخ المحدد ({selectedArchiveKeys.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedArchiveKeys([])}
                        className="px-2.5 py-2 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-100"
                      >
                        إلغاء التحديد
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setArchiveSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                    className="btn-interactive flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-750 transition-colors shadow-2xs"
                    title="التبديل بين تسلسل الخطوات من البداية حتى الآن أو عرض الأحدث أولاً"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>
                      {archiveSortOrder === 'asc' ? 'الترتيب: خطوات متسلسلة (الأقدم للأحدث)' : 'الترتيب: الأحدث أولاً'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCloseArchiveModal}
                    className="hidden sm:inline-flex p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                    title="إغلاق اللوحة الجانبية"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Sheet Body with Single Unified Vertical Scroll */}
              <div className="p-3.5 sm:p-5 space-y-3.5 flex-1 overflow-y-auto overflow-x-hidden min-h-0 overscroll-contain">
                {/* Stats Summary: 3 Clean KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
                  <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 block mb-0.5">إجمالي مبالغ الشحن</span>
                      <strong className="font-mono text-lg font-black text-blue-700 dark:text-blue-300" dir="ltr">
                        +{formatCurrency(clientArchiveSummary.totalRawRecharged || clientArchiveSummary.totalRecharged)}
                      </strong>
                      {clientArchiveSummary.totalRawRecharged > 0 &&
                        Math.abs(clientArchiveSummary.totalRawRecharged - clientArchiveSummary.totalRecharged) > 0.009 && (
                          <span className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                            بعد العمولة (المطلوب): {formatCurrency(clientArchiveSummary.totalRecharged)}
                          </span>
                        )}
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200">
                      {clientArchiveSummary.recharges.length} شحنة
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block mb-0.5">إجمالي المبالغ المسددة</span>
                      <strong className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                        -{formatCurrency(clientArchiveSummary.totalPaid)}
                      </strong>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
                      {clientArchiveSummary.payments.length} سداد
                    </span>
                  </div>

                  {(() => {
                    const latest = clientArchiveSummary.latestRecord || {};
                    const isNormal = latest.resultingType === 'عادي' || latest.balanceAfter === 0;
                    const isCreditor = latest.balanceAfter < 0 || latest.resultingType === 'دائن';
                    return (
                      <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                        isCreditor
                          ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                          : !isNormal
                          ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-200'
                          : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                      }`}>
                        <div>
                          <span className="text-[11px] font-bold block mb-0.5">
                            {isCreditor ? 'رصيد دائن للعميل' : !isNormal ? 'متبقي مطلوب (مدين)' : 'حالة الحساب بعد آخر حركة'}
                          </span>
                          <strong className="font-mono text-lg font-black" dir="ltr">
                            {isNormal ? 'خالص (0 ج.م)' : isCreditor ? `+${formatCurrency(Math.abs(latest.balanceAfter || 0))}` : formatCurrency(latest.balanceAfter || 0)}
                          </strong>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 shadow-2xs">
                          {isNormal ? 'مسدد بالكامل' : isCreditor ? 'له رصيد' : 'مطلوب سداده'}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                {/* Sub-tab Navigation */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl text-xs font-bold shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveModalTab('steps');
                      setArchivePage(1);
                    }}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      archiveModalTab === 'steps'
                        ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm border border-blue-200/80 dark:border-blue-800'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>تسلسل وترتيب العمليات (خطوة بخطوة)</span>
                    <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                      {clientArchiveList.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setArchiveModalTab('recharges');
                      setArchivePage(1);
                    }}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      archiveModalTab === 'recharges'
                        ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm border border-blue-200/80 dark:border-blue-800'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>شحنات الخطوط</span>
                    <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                      {clientArchiveSummary.recharges.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setArchiveModalTab('payments');
                      setArchivePage(1);
                    }}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      archiveModalTab === 'payments'
                        ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm border border-emerald-200/80 dark:border-emerald-800'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>سجل المدفوعات والسداد</span>
                    <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                      {clientArchiveSummary.payments.length}
                    </span>
                  </button>
                </div>

                {/* Body Content: Active Tab Content */}
                <div className="w-full min-w-0 overflow-x-auto overscroll-y-auto border border-slate-200 dark:border-slate-800 rounded-2xl">
                  
                  {/* TAB 1: Sequential Steps */}
                  {archiveModalTab === 'steps' && (
                    clientArchiveList.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        لا توجد عمليات مؤرشفة سابقة لهذا العميل بعد.
                      </div>
                    ) : (
                      <table className="w-full text-right border-collapse text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-750">
                          <tr>
                            {isOwnerMode && canEdit && (
                              <th className="py-2.5 px-2 w-10 text-center">
                                <input
                                  type="checkbox"
                                  aria-label="تحديد كل العمليات في الصفحة"
                                  checked={
                                    paginatedArchiveList.length > 0 &&
                                    paginatedArchiveList.every((r) => selectedArchiveKeys.includes(r.transactionId || r.id))
                                  }
                                  onChange={(e) => {
                                    const pageKeys = paginatedArchiveList.map((r) => r.transactionId || r.id).filter(Boolean);
                                    if (e.target.checked) {
                                      setSelectedArchiveKeys((prev) => Array.from(new Set([...prev, ...pageKeys])));
                                    } else {
                                      const pageSet = new Set(pageKeys);
                                      setSelectedArchiveKeys((prev) => prev.filter((k) => !pageSet.has(k)));
                                    }
                                  }}
                                  className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                                />
                              </th>
                            )}
                            <th className="py-2.5 px-3 w-16 text-center">الخطوة</th>
                            <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                            <th className="py-2.5 px-3 min-w-[150px]">نوع العملية</th>
                            <th className="py-2.5 px-3 min-w-[160px]">البيان / الخط / طريقة الدفع</th>
                            <th className="py-2.5 px-3 min-w-[120px] text-blue-700 dark:text-blue-300">المبلغ المشحون (+)</th>
                            <th className="py-2.5 px-3 min-w-[130px] text-emerald-700 dark:text-emerald-300">المبلغ المسدد (-)</th>
                            <th className="py-2.5 px-3 min-w-[160px] text-slate-900 dark:text-white bg-slate-200/50 dark:bg-slate-750 font-black">الرصيد بعد الحركة (المتبقي)</th>
                            <th className="py-2.5 px-3 min-w-[90px]">الفائض</th>
                            <th className="py-2.5 px-3 min-w-[160px]">الملاحظات</th>
                            <th className="py-2.5 px-3 w-20 text-center">إجراء</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {paginatedArchiveList.map((arch, idx) => {
                            const recKey = arch.transactionId || arch.id;
                            const isChecked = Boolean(recKey && selectedArchiveKeys.includes(recKey));
                            const isRecharge = arch.operationCategory === 'recharge' || arch.cycleType?.includes('شحن');
                            const isPayout = arch.operationCategory === 'payout' || arch.cycleType?.includes('صرف مستحقات');
                            const { rawRechargeAmt, netRechargeAmt, hasCommissionDiff } = resolveArchiveRechargeAmounts(arch);
                            const paidAmt = !isRecharge ? (Number(arch.amountPaid) || Number(arch.amount) || 0) : 0;
                            const isZeroBalance = arch.balanceAfter === 0;
                            const isCreditorBalance = arch.balanceAfter < 0;
                            const livePayTx = !isRecharge ? transactionsById.get(arch.transactionId || arch.id) : null;
                            const isDupPayment = Boolean(livePayTx && livePayTx.type === 'client_payment' && duplicatePaymentTxIdSet.has(livePayTx.id));
                            const archDisplayDate = resolveArchiveRecordDisplayDate(arch);

                            return (
                              <tr
                                key={arch.id || idx}
                                className={`transition-colors ${
                                  isDupPayment
                                    ? 'bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                                    : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                                }`}
                              >
                                {isOwnerMode && canEdit && (
                                  <td className="py-2.5 px-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        if (!recKey) return;
                                        setSelectedArchiveKeys((prev) =>
                                          e.target.checked
                                            ? Array.from(new Set([...prev, recKey]))
                                            : prev.filter((k) => k !== recKey)
                                        );
                                      }}
                                      className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                                    />
                                  </td>
                                )}
                                <td className="py-2.5 px-3 text-center">
                                  <span className="inline-block px-2 py-0.5 rounded-full font-mono font-bold text-[11px] bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                                    #{arch.stepNumber || idx + 1}
                                  </span>
                                </td>

                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {formatDateArabic(archDisplayDate)}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-blue-500" />
                                    <span>{formatTimeArabic(arch.time || archDisplayDate)}</span>
                                  </div>
                                </td>

                                <td className="py-2.5 px-3">
                                  {isRecharge ? (
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                        <ArrowDownToLine className="w-3 h-3 text-blue-600" />
                                        <span>{arch.cycleType || 'شحن رصيد للخط'}</span>
                                      </span>
                                      {(() => {
                                        const supAttr = extractSupplierAttribution(arch);
                                        const rerouteAudit = getRerouteAuditText(arch, {
                                          transactionsById,
                                          treasuryHistory: treasury?.history,
                                          clientName: client.name
                                        });
                                        return (
                                          <>
                                            {isInstapayFundedRecord(arch) && (
                                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                                <span>من إنستاباي</span>
                                              </span>
                                            )}
                                            {supAttr && (
                                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                                <Truck className="w-2.5 h-2.5" />
                                                <span>محوّل من {supAttr.supplierName}</span>
                                              </span>
                                            )}
                                            {rerouteAudit && (
                                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                                <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                                <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                                              </span>
                                            )}
                                          </>
                                        );
                                      })()}
                                    </div>
                                  ) : isPayout ? (
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                        <Wallet className="w-3 h-3 text-emerald-600" />
                                        <span>صرف مستحقات دائن</span>
                                      </span>
                                      {isDupPayment && (
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                          مكررة محتملة
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                        <span>{arch.cycleType || 'سداد دفعة من الحساب'}</span>
                                      </span>
                                      {isDupPayment && (
                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                          مكررة محتملة
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>

                                <td className="py-2.5 px-3">
                                  {arch.walletPhone ? (
                                    <div className="space-y-0.5">
                                      <div className="font-mono font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1" dir="ltr">
                                        <Smartphone className="w-3 h-3 text-slate-400" />
                                        <span>{formatPhone(arch.walletPhone)}</span>
                                      </div>
                                      {arch.walletLabel && (
                                        <div className="text-[10px] text-slate-400">{arch.walletLabel}</div>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="font-bold text-slate-700 dark:text-slate-300">
                                      {getPaymentMethodLabel(arch.paymentMethod)}
                                    </span>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">
                                  {isRecharge ? (
                                    <div>
                                      <span className="text-blue-600 dark:text-blue-400 font-black text-sm">
                                        +{formatCurrency(rawRechargeAmt)}
                                      </span>
                                      {hasCommissionDiff && (
                                        <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                                          بعد العمولة: {formatCurrency(netRechargeAmt)}
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600 font-normal">-</span>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">
                                  {!isRecharge ? (
                                    <span className="text-emerald-600 dark:text-emerald-400 font-black text-sm">
                                      -{formatCurrency(paidAmt)}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600 font-normal">-</span>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 bg-slate-50/50 dark:bg-slate-800/40">
                                  {isZeroBalance ? (
                                    <div className="flex items-center gap-1 text-blue-600 dark:text-blue-400 font-bold text-xs">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>خالص (0 ج.م)</span>
                                    </div>
                                  ) : !isCreditorBalance ? (
                                    <div className="space-y-0.5">
                                      <span className="font-mono font-black text-rose-600 dark:text-rose-400 text-sm" dir="ltr">
                                        {formatCurrency(arch.balanceAfter)}
                                      </span>
                                      <span className="text-[10px] text-rose-500 block font-bold">
                                        متبقي مطلوب (مدين)
                                      </span>
                                    </div>
                                  ) : (
                                    <div className="space-y-0.5">
                                      <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm" dir="ltr">
                                        +{formatCurrency(Math.abs(arch.balanceAfter))}
                                      </span>
                                      <span className="text-[10px] text-emerald-600 block font-bold">
                                        رصيد دائن للعميل
                                      </span>
                                    </div>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">
                                  {arch.excessAmount > 0 ? (
                                    <span className="text-blue-600 dark:text-blue-400 font-black">
                                      +{formatCurrency(arch.excessAmount)}
                                    </span>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600 font-normal">-</span>
                                  )}
                                </td>

                                <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 max-w-xs truncate" title={arch.notes}>
                                  {formatRerouteNotesText(arch.notes) || (isRecharge ? 'شحن رصيد للخط' : 'تسوية وتصفير دورة الحساب')}
                                </td>

                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    {isOwnerMode && canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => setDateShiftModalRecords([arch])}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                        title="تعديل تاريخ هذه العملية"
                                      >
                                        <Calendar className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteArchive(arch)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                      title="حذف هذه العملية من الأرشيف"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )
                  )}

                  {/* TAB 2: Recharges ONLY */}
                  {archiveModalTab === 'recharges' && (
                    clientArchiveSummary.recharges.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        لا توجد عمليات شحن مسجلة لهذا العميل في الأرشيف.
                      </div>
                    ) : (
                      <table className="w-full text-right border-collapse text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-750">
                          <tr>
                            <th className="py-2.5 px-2.5 w-10 text-center">#</th>
                            <th className="py-2.5 px-2.5 min-w-[115px]">التاريخ والوقت</th>
                            <th className="py-2.5 px-2.5 min-w-[140px]">رقم الخط / المحفظة</th>
                            <th className="py-2.5 px-2.5 min-w-[115px] text-blue-700 dark:text-blue-300">مبلغ الشحن (+)</th>
                            <th className="py-2.5 px-2.5 min-w-[120px]">الرصيد التراكمي</th>
                            <th className="py-2.5 px-2.5 min-w-[140px]">الملاحظات</th>
                            <th className="py-2.5 px-2.5 w-11 text-center">حذف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {paginatedArchiveList.map((rc, idx) => {
                            const rowNum = (safeArchivePage - 1) * ARCHIVE_ITEMS_PER_PAGE + idx + 1;
                            const { rawRechargeAmt, netRechargeAmt, hasCommissionDiff } = resolveArchiveRechargeAmounts(rc);
                            return (
                              <tr key={rc.id || idx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                                <td className="py-2.5 px-3 text-center font-mono text-slate-400">{rowNum}</td>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(rc.date)}</div>
                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-blue-500" />
                                    <span>{formatTimeArabic(rc.time || rc.date)}</span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-mono font-bold text-slate-900 dark:text-white flex items-center gap-1" dir="ltr">
                                    <Smartphone className="w-3.5 h-3.5 text-blue-500" />
                                    <span>{formatPhone(rc.walletPhone || 'خط مسجل')}</span>
                                  </div>
                                  {rc.walletLabel && (
                                    <div className="text-[10px] text-slate-400 mt-0.5">{rc.walletLabel}</div>
                                  )}
                                  {(() => {
                                    const supAttr = extractSupplierAttribution(rc);
                                    const rerouteAudit = getRerouteAuditText(rc, {
                                      transactionsById,
                                      treasuryHistory: treasury?.history,
                                      clientName: client.name
                                    });
                                    return (
                                      <div className="flex flex-wrap items-center gap-1 mt-1">
                                        {isInstapayFundedRecord(rc) && (
                                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                            <span>من إنستاباي</span>
                                          </span>
                                        )}
                                        {supAttr && (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                            <Truck className="w-2.5 h-2.5" />
                                            <span>محوّل من {supAttr.supplierName}</span>
                                          </span>
                                        )}
                                        {rerouteAudit && (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                            <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                            <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })()}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-black text-blue-700 dark:text-blue-300 text-sm" dir="ltr">
                                  <div>+{formatCurrency(rawRechargeAmt)}</div>
                                  {hasCommissionDiff && (
                                    <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                                      بعد العمولة: {formatCurrency(netRechargeAmt)}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-bold text-rose-600 dark:text-rose-400" dir="ltr">
                                  {formatCurrency(rc.balanceAfter || netRechargeAmt)}
                                </td>
                                <td className="py-2.5 px-3 text-slate-500 text-[11px] max-w-xs truncate" title={rc.notes}>
                                  {formatRerouteNotesText(rc.notes) || 'شحن رصيد للخط'}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    {isOwnerMode && canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => setDateShiftModalRecords([rc])}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                        title="تعديل تاريخ هذه العملية"
                                      >
                                        <Calendar className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteArchive(rc)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                      title="حذف حركة الشحن"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )
                  )}

                  {/* TAB 3: Payments ONLY */}
                  {archiveModalTab === 'payments' && (
                    clientArchiveSummary.payments.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-400">
                        لا توجد حركات سداد أو تحصيل مسجلة لهذا العميل في الأرشيف.
                      </div>
                    ) : (
                      <table className="w-full text-right border-collapse text-xs">
                        <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-750">
                          <tr>
                            <th className="py-2.5 px-3 w-12 text-center">#</th>
                            <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                            <th className="py-2.5 px-3 min-w-[130px]">طريقة الدفع</th>
                            <th className="py-2.5 px-3 min-w-[130px] text-emerald-700 dark:text-emerald-300">المبلغ المسدد (-)</th>
                            <th className="py-2.5 px-3 min-w-[150px]">نوع السداد / البيان</th>
                            <th className="py-2.5 px-3 min-w-[100px]">الفائض</th>
                            <th className="py-2.5 px-3 min-w-[180px]">الملاحظات</th>
                            <th className="py-2.5 px-3 w-12 text-center">حذف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {paginatedArchiveList.map((p, idx) => {
                            const rowNum = (safeArchivePage - 1) * ARCHIVE_ITEMS_PER_PAGE + idx + 1;
                            const amt = Number(p.amountPaid) || Number(p.amount) || 0;
                            const livePayTx = transactionsById.get(p.transactionId || p.id) || null;
                            const isDupPayment = Boolean(livePayTx && livePayTx.type === 'client_payment' && duplicatePaymentTxIdSet.has(livePayTx.id));
                            const payDisplayDate = resolveArchiveRecordDisplayDate(p);
                            return (
                              <tr
                                key={p.id || idx}
                                className={`transition-colors ${
                                  isDupPayment
                                    ? 'bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                                    : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                                }`}
                              >
                                <td className="py-2.5 px-3 text-center font-mono text-slate-400">{rowNum}</td>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(payDisplayDate)}</div>
                                  <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                    <Clock className="w-3 h-3 text-emerald-500" />
                                    <span>{formatTimeArabic(p.time || payDisplayDate)}</span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-bold text-slate-700 dark:text-slate-300">
                                  {getPaymentMethodLabel(p.paymentMethod)}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-black text-emerald-700 dark:text-emerald-300 text-sm" dir="ltr">
                                  -{formatCurrency(amt)}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                      p.operationCategory === 'payout' || p.cycleType?.includes('صرف')
                                        ? 'bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 border-blue-200'
                                        : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                    }`}>
                                      {p.cycleType || 'سداد دفعة من الحساب'}
                                    </span>
                                    {isDupPayment && (
                                      <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                        مكررة محتملة
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">
                                  {p.excessAmount > 0 ? (
                                    <span className="text-blue-600 dark:text-blue-400 font-black">+{formatCurrency(p.excessAmount)}</span>
                                  ) : (
                                    <span className="text-slate-300 dark:text-slate-600">-</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-slate-500 text-[11px] max-w-xs truncate" title={p.notes}>
                                  {p.notes || 'سداد دفعة من الحساب'}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    {isOwnerMode && canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => setDateShiftModalRecords([p])}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                        title="تعديل تاريخ حركة السداد"
                                      >
                                        <Calendar className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteArchive(p)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                      title="حذف حركة السداد"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )
                  )}

                </div>

                {/* Pagination inside Archive Sheet if > 10 records */}
                {totalArchivePages > 1 && (
                  <div className="shrink-0 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex flex-col sm:flex-row items-center justify-between gap-2 px-2 py-1.5">
                    <span className="text-xs text-slate-500 font-mono">
                      صفحة {safeArchivePage} من {totalArchivePages} ({activeArchiveDisplayList.length} {archiveModalTab === 'recharges' ? 'شحنة' : archiveModalTab === 'payments' ? 'سداد' : 'خطوة'})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={safeArchivePage <= 1}
                        onClick={() => setArchivePage(p => Math.max(1, p - 1))}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-750 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title="الصفحة السابقة"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      {getPaginationItems(safeArchivePage, totalArchivePages, 8).map(item =>
                        typeof item === 'string' ? (
                          <span key={item} className="px-1 text-xs font-black text-slate-400 select-none">
                            ...
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => setArchivePage(item)}
                            className={`min-w-[28px] h-7 px-2 rounded-lg font-mono font-bold text-xs transition-colors ${
                              safeArchivePage === item
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'border border-slate-200 dark:border-slate-750 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-750'
                            }`}
                          >
                            {item}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        disabled={safeArchivePage >= totalArchivePages}
                        onClick={() => setArchivePage(p => Math.min(totalArchivePages, p + 1))}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-750 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        title="الصفحة التالية"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

              </div>

              {/* Modal Footer */}
              <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end bg-slate-50 dark:bg-slate-900/90 backdrop-blur-md shrink-0">
                <button
                  type="button"
                  onClick={handleCloseArchiveModal}
                  className="btn-interactive px-6 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors"
                >
                  إغلاق
                </button>
              </div>

            </div>
        </div>,
        document.body
      )}

      <ShiftOperationDateModal
        isOpen={Boolean(dateShiftModalRecords?.length)}
        onClose={() => setDateShiftModalRecords(null)}
        records={dateShiftModalRecords || []}
        clientName={client?.name || ''}
        onConfirm={(recs, nextDay) => {
          const count = shiftClientOperationDates?.(recs, nextDay);
          if (count > 0) {
            setSelectedArchiveKeys([]);
          }
        }}
      />

    </div>
  );
}
