import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { getPersistedNavValue, setPersistedNavValue } from '../utils/storage';
import { 
  formatCurrency, 
  formatPhone, 
  formatTimeArabic, 
  formatDateArabic,
  formatDateTimeArabic,
  getTodayString,
  getLocalDateString,
  getPaymentMethodLabel
} from '../utils/formatters';
import {
  computeDailyProfitSummary,
  groupInvoiceProfitItems,
  computeActiveInboundShiftFromSession,
  resolveRecordDateKey,
  resolveInboundShiftDateKey
} from '../utils/profitAnalytics';
import { getRerouteAuditText, formatCompactRerouteText } from '../utils/rechargeReroute';
import MoveShiftDateModal from './MoveShiftDateModal';
import { 
  Calendar as CalendarIcon, 
  Search, 
  Download, 
  Trash2, 
  Receipt, 
  ArrowRight, 
  ArrowLeft,
  ChevronRight, 
  ChevronLeft, 
  ChevronDown, 
  ChevronUp, 
  Send, 
  Clock, 
  DollarSign, 
  Percent, 
  Copy, 
  Check, 
  CheckCircle2, 
  TrendingDown, 
  PhoneCall, 
  FileSpreadsheet, 
  ArrowDownToLine, 
  ExternalLink, 
  Moon, 
  Sparkles, 
  AlertCircle, 
  FileText, 
  ShoppingBag, 
  Smartphone,
  Coins,
  Building2,
  Wallet,
  Sun,
  History,
  Eye,
  RefreshCw,
  FileCheck,
  TrendingUp,
  CreditCard,
  Layers,
  ArrowUpRight,
  ArrowDownLeft,
  UserCheck,
  ShieldCheck,
  Filter,
  ArrowLeftRight,
  X
} from 'lucide-react';

export default function DailyLogView({ onNavigateToInbound }) {
  const { 
    transactions, 
    purchases = [],
    salesInvoices = [],
    inventory = [],
    suppliers = [],
    treasury = {},
    inboundArchive = [],
    inboundSession = null,
    moveInboundArchivedShift,
    selectedDate, 
    setSelectedDate, 
    deleteTransaction, 
    deletePurchase,
    promptCancelClientRecharge,
    setActiveModal, 
    setModalData,
    showToast,
    askConfirm,
    dailyOpeningBalances = [],
    dailyAudits = [],
    getOpeningBalanceForDate,
    getClosingAuditForDate,
    hasPermission,
    hasTabAccess,
    isCashierMode,
    securityConfig
  } = useCash();

  const canViewProfits = hasPermission ? hasPermission('viewProfits') : true;
  const canViewCapital = hasPermission ? hasPermission('viewCapitalTotals') : true;
  const canViewPastDays = hasPermission ? hasPermission('viewPastDays') : true;
  const canDelete = hasPermission ? hasPermission('allowDelete') : true;
  const canEdit = hasPermission ? hasPermission('allowEdit') : true;
  const canDailyAudit = hasPermission ? hasPermission('allowDailyAudit') : true;
  const canManageTreasury = hasPermission ? hasPermission('allowManageWalletsAndTreasury') : true;
  const canRerouteRecharge = hasPermission ? hasPermission('allowRerouteRecharge') : true;
  const canReopenAndMoveShifts = hasPermission ? hasPermission('allowReopenAndMoveShifts') : true;
  const canViewPurchasesTab = hasTabAccess ? hasTabAccess('purchases') : true;

  const [searchDaily, setSearchDaily] = useState('');
  const [actorFilter, setActorFilter] = useState('all'); // 'all' | 'cashiers' | 'owner' | exact performer name
  const [copiedId, setCopiedId] = useState(null);
  const [isOverviewOpen, setIsOverviewOpen] = useState(true);
  const [activeDailyStream, setActiveDailyStream] = useState(() =>
    getPersistedNavValue('elaasar_daily_stream', 'timeline', ['timeline', 'transfers', 'collections', 'purchases', 'sales', 'profits', 'inbound', 'treasury', 'audit'])
  );

  useEffect(() => {
    setPersistedNavValue('elaasar_daily_stream', activeDailyStream);
  }, [activeDailyStream]);

  useEffect(() => {
    if (
      (activeDailyStream === 'profits' && !canViewProfits) ||
      (activeDailyStream === 'treasury' && !canViewCapital) ||
      (activeDailyStream === 'purchases' && !canViewPurchasesTab)
    ) {
      setActiveDailyStream('timeline');
    }
  }, [activeDailyStream, canViewProfits, canViewCapital, canViewPurchasesTab]);

  // Inbound Shift Section States
  const [isInboundSectionOpen, setIsInboundSectionOpen] = useState(true);
  const [expandedShiftIds, setExpandedShiftIds] = useState({});
  const [inboundItemSearch, setInboundItemSearch] = useState({});
  const [moveInboundShiftTarget, setMoveInboundShiftTarget] = useState(null);
  const [selectedProfitGroup, setSelectedProfitGroup] = useState(null);
  const profitInvoiceDialogRef = useRef(null);
  const shouldRenderProfitInvoiceModal = useDialogPresence(
    Boolean(selectedProfitGroup),
    profitInvoiceDialogRef,
    { onRequestClose: () => setSelectedProfitGroup(null) }
  );

  const todayStr = getTodayString();
  const isToday = selectedDate === todayStr;

  // Quick date change helpers
  const handleShiftDate = (days) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setSelectedDate(`${yyyy}-${mm}-${dd}`);
  };

  const setPresetDay = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    setSelectedDate(`${yyyy}-${mm}-${dd}`);
  };

  // 1. Transactions for the selected date
  const dayTransactions = useMemo(() => {
    return transactions.filter(t => resolveRecordDateKey(t.dateOnly, t.date) === selectedDate);
  }, [transactions, selectedDate]);

  // 2. Opening Balance for the selected date
  const dayOpening = useMemo(() => {
    return getOpeningBalanceForDate ? getOpeningBalanceForDate(selectedDate) : null;
  }, [selectedDate, getOpeningBalanceForDate, dailyOpeningBalances, dailyAudits]);

  // 3. Closing Audit for the selected date
  const dayAudit = useMemo(() => {
    return getClosingAuditForDate ? getClosingAuditForDate(selectedDate) : null;
  }, [selectedDate, getClosingAuditForDate, dailyAudits]);

  // Normalized audit fields (supports both current audit schema and legacy fields)
  const auditDiff = Number(dayAudit?.variances?.totalLiquidCash ?? dayAudit?.difference ?? 0);
  const auditActualTotal = Number(dayAudit?.actualBalances?.totalLiquidCash ?? dayAudit?.actualTotal ?? 0);
  const auditClosedAt = dayAudit?.closedAt || dayAudit?.createdAt || dayAudit?.date;

  // 4. Purchases for the selected date
  const dayPurchases = useMemo(() => {
    return (purchases || []).filter(p => {
      const pDateOnly = p.dateOnly || (p.date ? getLocalDateString(p.date) : '');
      return pDateOnly === selectedDate;
    });
  }, [purchases, selectedDate]);

  // 4.5. Supplier-to-Client Transfers & Supplier Payments for the selected date
  const daySupplierTransfers = useMemo(() => {
    const validPurchaseIds = new Set((purchases || []).map(p => p.id));
    const list = [];
    (suppliers || []).forEach(sup => {
      (sup.transfers || []).forEach(tr => {
        if (tr.purchaseId && validPurchaseIds.has(tr.purchaseId)) return;
        const dk = tr.dateOnly || (tr.date ? getLocalDateString(tr.date) : '');
        if (dk === selectedDate) {
          list.push({ ...tr, supplierName: tr.supplierName || sup.name });
        }
      });
    });
    return list;
  }, [suppliers, purchases, selectedDate]);

  const daySupplierPayments = useMemo(() => {
    const list = [];
    (suppliers || []).forEach(sup => {
      (sup.payments || []).forEach(pm => {
        const dk = pm.dateOnly || (pm.date ? getLocalDateString(pm.date) : '');
        if (dk === selectedDate) {
          list.push({ ...pm, supplierName: sup.name });
        }
      });
    });
    return list;
  }, [suppliers, selectedDate]);

  // 5. Treasury Movements for the selected date
  const dayTreasuryMovements = useMemo(() => {
    return (treasury?.history || []).filter(h => {
      const hDateOnly = h.date ? getLocalDateString(h.date) : '';
      return hDateOnly === selectedDate;
    });
  }, [treasury, selectedDate]);

  // Split transaction categories
  const dayTransferTxs = useMemo(() => dayTransactions.filter(t => t.type === 'transfer_out'), [dayTransactions]);
  const dayRechargeTxs = useMemo(() => dayTransactions.filter(t => t.type === 'recharge' || t.type === 'limit_reset'), [dayTransactions]);
  const dayPaymentTxs = useMemo(() => dayTransactions.filter(t => t.type === 'client_payment'), [dayTransactions]);
  const daySalesTxs = useMemo(() => dayTransactions.filter(t => t.type === 'product_sale'), [dayTransactions]);

  // Financial Totals
  const dayTotalTransfers = dayTransferTxs.reduce((sum, t) => sum + (Number(t.totalDebited ?? t.amount) || 0), 0);
  const dayTotalRecharges = dayRechargeTxs.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const dayTotalCollections = dayPaymentTxs
    .filter(t => !t.isCreditorPayout && !t.payToClientId && !t.payToSupplierId && t.paidChannel !== null && !t.isLiquiditySaleCredit)
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const dayTotalCreditorPayouts = dayPaymentTxs.filter(t => t.isCreditorPayout).reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const dayTotalSalesAmount = daySalesTxs.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const dayTotalFees = dayTransactions.reduce((sum, t) => sum + (Number(t.fee) || 0), 0);
  const dayPriorInvoicePaymentsToday = useMemo(() => {
    return (purchases || [])
      .filter(p => (p.dateOnly || (p.date ? getLocalDateString(p.date) : '')) !== selectedDate)
      .reduce((sum, p) => {
        const todayPays = (p.payments || []).filter(pm => (pm.date ? getLocalDateString(pm.date) : '') === selectedDate);
        return sum + todayPays.reduce((s, pm) => s + (Number(pm.amount) || 0), 0);
      }, 0);
  }, [purchases, selectedDate]);
  const daySupplierImmediatePaidOutflow = daySupplierTransfers
    .filter(tr => tr.paymentStatus === 'paid' || tr.paymentStatus === 'partial')
    .reduce((sum, tr) => sum + (Number(tr.supplierPayRawAmount ?? tr.supplierPaidAmount ?? (tr.paymentStatus === 'paid' ? tr.amount : 0)) || 0), 0);
  const isTreasurySupplierPayment = (pm) =>
    pm &&
    pm.paidChannel !== null &&
    !pm.payToClientId &&
    !pm.payToSupplierId &&
    !pm.fromClientId &&
    !pm.fromSupplierId;
  const daySupplierExplicitPaidOutflow = daySupplierPayments
    .filter(pm => !pm.isDebtorCollection && isTreasurySupplierPayment(pm))
    .reduce((sum, pm) => sum + (Number(pm.rawAmount ?? pm.amount) || 0), 0);
  const daySupplierCollectionsInflow = daySupplierPayments
    .filter(pm => pm.isDebtorCollection && isTreasurySupplierPayment(pm))
    .reduce((sum, pm) => sum + (Number(pm.rawAmount ?? pm.amount) || 0), 0);
  const dayTotalPurchasesPaid =
    dayPurchases.reduce((sum, p) => sum + (Number(p.paidAmount ?? p.totalAmount) || 0), 0) +
    dayPriorInvoicePaymentsToday +
    daySupplierImmediatePaidOutflow +
    daySupplierExplicitPaidOutflow;

  // Inflow = Client debt collections + Direct device sales + Line recharges (non-deferred supplier) + Supplier debtor collections
  const dayTotalInflow = dayTotalCollections + dayTotalSalesAmount + dayTotalRecharges + daySupplierCollectionsInflow;

  // Outflow = Outgoing transfers + Purchases paid + Creditor payouts
  const dayTotalOutflow = dayTotalTransfers + dayTotalPurchasesPaid + dayTotalCreditorPayouts;

  // Net Day Flow
  const dayNetFlow = dayTotalInflow - dayTotalOutflow;

  // Theoretical Closing Capital
  const theoreticalClosing = (dayOpening?.totalOpeningCash || 0) + dayNetFlow;

  // Unified Timeline (All events sorted descending by timestamp)
  const unifiedTimelineItems = useMemo(() => {
    const list = [];

    // Transactions
    dayTransactions.forEach(t => {
      const isSale = t.type === 'product_sale';
      const isPayment = t.type === 'client_payment';
      const isAssignedDebt = t.type === 'assigned_debt';
      const isRecharge = t.type === 'recharge' || t.type === 'limit_reset';
      const isPurchasePay = t.type === 'purchase_payment';

      list.push({
        id: `tx-${t.id}`,
        timestamp: new Date(t.date || t.timestamp || Date.now()).getTime(),
        dateStr: t.date,
        stream: isSale ? 'sales' : (isPayment || isAssignedDebt) ? 'collections' : isPurchasePay ? 'purchases' : 'transfers',
        title: isSale 
          ? `مبيعات أجهزة: ${t.productName || 'جهاز / إكسسوار'}`
          : isAssignedDebt
          ? `دين محوّل إلى ${t.customerName} من ${t.assignedFromSupplierName ? `المورد ${t.assignedFromSupplierName}` : (t.assignedFromClientName || 'عميل')}`
          : isPurchasePay
          ? `سداد لمورد من المحفظة: ${t.notes || t.walletPhone || ''}`
          : isPayment
          ? (t.payToClientId
            ? `سداد ${t.customerName} لـ ${t.payToClientName}`
            : t.payToSupplierId
            ? `سداد ${t.customerName} للمورد ${t.payToSupplierName}`
            : t.isLiquiditySaleCredit
            ? `رصيد مشترى من العميل (${t.customerName}) لحسابه`
            : (t.isCreditorPayout ? `صرف لمستحق دائن: ${t.customerName}` : `سداد من العميل: ${t.customerName}`))
          : isRecharge
          ? `شحن خط/محفظة: ${t.walletPhone || t.customerName || ''}`
          : `تحويل كاش: إلى ${t.recipientPhone || t.customerName}`,
        party: isSale ? (t.customerName || 'عميل نقدي') : (t.customerName || 'المورد'),
        phone: t.walletPhone || t.recipientPhone,
        amount: Number(t.totalDebited ?? t.amount) || 0,
        isInflow: (isAssignedDebt || isPurchasePay) ? false : isPayment ? (!t.isCreditorPayout && !t.payToClientId && !t.payToSupplierId && t.paidChannel !== null && !t.isLiquiditySaleCredit) : isSale || isRecharge,
        fee: t.fee || 0,
        notes: t.notes || '',
        code: t.transactionCode,
        raw: t
      });
    });

    // Supplier Transfers (non-purchase client/line transfers)
    daySupplierTransfers.forEach(tr => {
      list.push({
        id: `suptr-${tr.id}`,
        timestamp: new Date(tr.date || tr.createdAt || Date.now()).getTime(),
        dateStr: tr.date || tr.createdAt,
        stream: 'purchases',
        title: `شحن من المورد ${tr.supplierName} ← ${tr.recipientName || tr.clientName || 'عميل'}`,
        party: tr.supplierName,
        phone: tr.recipientPhone || '',
        amount: Number(tr.amount) || 0,
        isInflow: false,
        fee: 0,
        notes: tr.notes || (tr.paymentStatus === 'paid' ? 'سداد فوري للمورد' : 'على حساب المورد (آجل)'),
        code: tr.transactionCode || '',
        raw: tr
      });
    });

    // Supplier Explicit Payments & Collections
    daySupplierPayments.forEach(pm => {
      const isCrossSup = !isTreasurySupplierPayment(pm);
      list.push({
        id: `suppay-${pm.id}`,
        timestamp: new Date(pm.date || Date.now()).getTime(),
        dateStr: pm.date,
        stream: (pm.isDebtorCollection || pm.fromClientId) ? 'collections' : 'purchases',
        title: pm.payToClientId
          ? `تسديد من المورد ${pm.supplierName} للعميل ${pm.payToClientName}`
          : pm.payToSupplierId
          ? `تسديد من المورد ${pm.supplierName} للمورد ${pm.payToSupplierName}`
          : pm.fromClientId
          ? `سداد محوّل للمورد ${pm.supplierName} من العميل ${pm.fromClientName}`
          : pm.fromSupplierId
          ? `سداد محوّل للمورد ${pm.supplierName} من المورد ${pm.fromSupplierName}`
          : pm.isDebtorCollection
          ? `تحصيل مستحقات المحل من المورد: ${pm.supplierName}`
          : `سداد دفعة للمورد: ${pm.supplierName}`,
        party: pm.supplierName,
        amount: Number(pm.rawAmount ?? pm.amount) || 0,
        isInflow: isCrossSup ? false : Boolean(pm.isDebtorCollection),
        fee: 0,
        notes: pm.notes || '',
        raw: pm
      });
    });

    // Purchases
    dayPurchases.forEach(p => {
      list.push({
        id: `pur-${p.id}`,
        timestamp: new Date(p.date || Date.now()).getTime(),
        dateStr: p.date,
        stream: 'purchases',
        title: `فاتورة مشتريات: ${p.supplierName} (${p.categoryLabel || p.category})`,
        party: p.supplierName,
        amount: Number(p.paidAmount ?? p.totalAmount) || 0,
        isInflow: false,
        fee: 0,
        notes: p.notes || `فاتورة #${p.invoiceNumber || '—'} • مدفوع: ${Number(p.paidAmount ?? p.totalAmount).toLocaleString()} ج.م من أصل ${Number(p.totalAmount).toLocaleString()} ج.م`,
        raw: p
      });
    });

    // Treasury movements
    dayTreasuryMovements.forEach(h => {
      list.push({
        id: `tr-${h.id}`,
        timestamp: new Date(h.date || Date.now()).getTime(),
        dateStr: h.date,
        stream: 'treasury',
        title: h.description || h.notes || `حركة خزينة: ${h.type}`,
        party: h.performedBy || 'غير مسجل',
        amount: Number(h.amount) || 0,
        isInflow: typeof h.isIncrease === 'boolean' ? h.isIncrease : (h.type === 'deposit'),
        fee: 0,
        notes: h.account ? `الحساب: ${h.account}` : (h.channel || ''),
        raw: h
      });
    });

    return list.sort((a, b) => b.timestamp - a.timestamp);
  }, [dayTransactions, daySupplierTransfers, daySupplierPayments, dayPurchases, dayTreasuryMovements]);

  // Helper: Resolve performer metadata & render subtle actor badge
  const configuredCashierNames = useMemo(() => {
    return new Set((securityConfig?.cashiers || []).map(c => String(c.name || '').trim()).filter(Boolean));
  }, [securityConfig?.cashiers]);

  const getActorInfo = (raw) => {
    const name = String(raw?.performedBy || raw?.auditorName || raw?.recordedBy || '').trim();
    if (!name) {
      return { name: 'غير مسجل', isCashier: false, isKnown: false };
    }
    const isCashier =
      raw?.actorRole === 'cashier' ||
      configuredCashierNames.has(name) ||
      name.includes('موظف');
    return { name, isCashier, isKnown: true };
  };

  const renderActorBadge = (raw, compact = false) => {
    const info = getActorInfo(raw);
    if (!info.isKnown) {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          <span>{compact ? 'غير مسجل' : 'القائم بالحركة: غير مسجل'}</span>
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
          info.isCashier
            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/70'
            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60'
        }`}
        title={info.isCashier ? `نفذها الموظف: ${info.name}` : `نفذها المدير/المسؤول: ${info.name}`}
      >
        {info.isCashier ? <UserCheck className="w-3 h-3 shrink-0" /> : <ShieldCheck className="w-3 h-3 shrink-0" />}
        <span>{compact ? info.name : `${info.isCashier ? 'الموظف' : 'المسؤول'}: ${info.name}`}</span>
      </span>
    );
  };

  const matchesActorFilter = (raw) => {
    if (actorFilter === 'all' || isCashierMode) return true;
    const info = getActorInfo(raw);
    if (actorFilter === 'cashiers') return info.isKnown && info.isCashier;
    if (actorFilter === 'owner') return info.isKnown && !info.isCashier;
    if (actorFilter === 'unknown') return !info.isKnown;
    return info.name === actorFilter;
  };

  // Distinct employee/actor names for filter dropdown/pills
  const availableActorsForDay = useMemo(() => {
    const names = new Set(configuredCashierNames);
    unifiedTimelineItems.forEach(it => {
      const info = getActorInfo(it.raw);
      if (info.isKnown) names.add(info.name);
    });
    return Array.from(names);
  }, [configuredCashierNames, unifiedTimelineItems]);

  // Filtered timeline by search + actorFilter
  const filteredTimelineItems = useMemo(() => {
    const q = searchDaily.toLowerCase().trim();
    return unifiedTimelineItems.filter(item => {
      if (!matchesActorFilter(item.raw)) return false;
      if (!q) return true;
      const actorName = getActorInfo(item.raw).name.toLowerCase();
      return (
        item.title?.toLowerCase().includes(q) ||
        item.party?.toLowerCase().includes(q) ||
        item.phone?.includes(q) ||
        item.code?.toLowerCase().includes(q) ||
        item.notes?.toLowerCase().includes(q) ||
        actorName.includes(q)
      );
    });
  }, [unifiedTimelineItems, searchDaily, actorFilter, isCashierMode, configuredCashierNames]);

  const filteredTransferTxs = useMemo(() => dayTransferTxs.filter(matchesActorFilter), [dayTransferTxs, actorFilter, isCashierMode, configuredCashierNames]);
  const filteredPaymentTxs = useMemo(() => dayPaymentTxs.filter(matchesActorFilter), [dayPaymentTxs, actorFilter, isCashierMode, configuredCashierNames]);
  const filteredPurchases = useMemo(() => dayPurchases.filter(matchesActorFilter), [dayPurchases, actorFilter, isCashierMode, configuredCashierNames]);
  const filteredSalesTxs = useMemo(() => daySalesTxs.filter(matchesActorFilter), [daySalesTxs, actorFilter, isCashierMode, configuredCashierNames]);
  const filteredTreasuryMovements = useMemo(() => dayTreasuryMovements.filter(matchesActorFilter), [dayTreasuryMovements, actorFilter, isCashierMode, configuredCashierNames]);

  const actorFilteredStats = useMemo(() => {
    if (actorFilter === 'all' || isCashierMode) return null;
    let inflow = 0;
    let outflow = 0;
    filteredTimelineItems.forEach(it => {
      if (it.isInflow) inflow += Number(it.amount) || 0;
      else outflow += Number(it.amount) || 0;
    });
    return {
      count: filteredTimelineItems.length,
      inflow,
      outflow
    };
  }, [actorFilter, isCashierMode, filteredTimelineItems]);

  // Pagination for timeline & transfers
  const ITEMS_PER_PAGE = 10;
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchDaily, actorFilter, selectedDate, activeDailyStream]);

  const totalPages = Math.ceil(filteredTimelineItems.length / ITEMS_PER_PAGE) || 1;
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedTimeline = useMemo(() => {
    const start = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
    return filteredTimelineItems.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredTimelineItems, safeCurrentPage]);

  // Copy helper
  const handleCopy = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast(`تم نسخ: ${text}`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handlePrintReceipt = (tx) => {
    setModalData(tx);
    setActiveModal('receipt');
  };

  const handleDeleteTx = async (tx) => {
    const isSale = tx.type === 'product_sale';
    const isPayment = tx.type === 'client_payment';
    const confirmed = await askConfirm({
      title: isSale ? 'حذف عملية بيع جهاز' : isPayment ? 'حذف حركة سداد' : 'حذف عملية تحويل',
      message: `هل أنت متأكد من حذف هذه العملية بقيمة ${formatCurrency(tx.amount)}؟`,
      details: isSale 
        ? `سيتم إلغاء قيد المعاملة فوراً وإعادة (${tx.quantity || 1}) قطعة إلى مخزون "${tx.productName || 'المنتج'}" بالمحل.`
        : isPayment
        ? 'سيتم إلغاء حركة السداد من السجل.'
        : 'سيتم إلغاء قيد المعاملة فوراً وإعادة كامل المبلغ المخصوم إلى رصيد ليميت المحفظة.',
      type: 'warning',
      confirmText: 'نعم، احذف المعاملة',
      cancelText: 'تراجع'
    });
    if (confirmed) {
      deleteTransaction(tx.id);
    }
  };

  const handleDeletePurchaseItem = async (p) => {
    const confirmed = await askConfirm({
      title: 'حذف فاتورة مشتريات',
      message: `هل أنت متأكد من حذف فاتورة "${p.supplierName}" بقيمة ${formatCurrency(p.totalAmount)}؟`,
      details: 'سيتم حذف الفاتورة وعكس تأثيرها المالي على الخزينة وحساب المورد.',
      type: 'warning',
      confirmText: 'نعم، احذف الفاتورة',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      deletePurchase(p.id);
    }
  };

  // Export Day to CSV with UTF-8 BOM for Arabic in Excel
  const handleExportCSV = () => {
    if (unifiedTimelineItems.length === 0) {
      showToast('لا توجد عمليات لتصديرها في هذا اليوم', 'info');
      return;
    }

    const headers = ['التوقيت', 'القسم / البند', 'البيان', 'الطرف المعني / العميل', 'الداخل (ج.م)', 'الخارج (ج.م)', 'الرسوم', 'الملاحظات'];
    const rows = unifiedTimelineItems.map(item => [
      `"${item.dateStr ? formatTimeArabic(item.dateStr) : '—'}"`,
      `"${item.stream}"`,
      `"${(item.title || '').replace(/"/g, '""')}"`,
      `"${(item.party || '').replace(/"/g, '""')}"`,
      item.isInflow ? item.amount : 0,
      !item.isInflow ? item.amount : 0,
      item.fee || 0,
      `"${(item.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `دفتر-اليومية-الشامل-${selectedDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير شيت اليومية الشامل بنجاح');
  };

  // Closed/Ended shifts matching the selected date
  const dayInboundShifts = useMemo(() => {
    return (inboundArchive || []).filter(s => resolveInboundShiftDateKey(s) === selectedDate);
  }, [inboundArchive, selectedDate]);

  // Active inbound shift
  const activeInboundShift = useMemo(() => {
    const active = computeActiveInboundShiftFromSession(inboundSession);
    if (!active || resolveInboundShiftDateKey(active) !== selectedDate) return null;
    return active;
  }, [inboundSession, selectedDate]);

  // Daily Profits Summary across all sales, transfer fees, inbound commissions, cash liquidity & expenses
  const validPurchaseIds = useMemo(() => new Set((purchases || []).map(p => p.id)), [purchases]);
  const dailyProfitSummary = useMemo(
    () =>
      computeDailyProfitSummary({
        daySalesTxs,
        dayTransactions,
        dayPurchases,
        daySupplierTransfers,
        dayInboundShifts,
        activeInboundShift,
        inventory,
        selectedDate,
        validPurchaseIds
      }),
    [daySalesTxs, dayTransactions, dayPurchases, daySupplierTransfers, dayInboundShifts, activeInboundShift, inventory, selectedDate, validPurchaseIds]
  );

  const groupedProfitItems = useMemo(
    () => groupInvoiceProfitItems(dailyProfitSummary.allProfitItems, salesInvoices),
    [dailyProfitSummary.allProfitItems, salesInvoices]
  );

  const toggleShiftItems = (shiftId) => {
    setExpandedShiftIds(prev => ({
      ...prev,
      [shiftId]: prev[shiftId] === undefined ? false : !prev[shiftId]
    }));
  };

  const handleExportInboundShift = (shift) => {
    if (!shift || !shift.items || shift.items.length === 0) {
      showToast('لا توجد بنود لتصديرها في هذه الوردية', 'info');
      return;
    }

    const headers = ['م', 'المبلغ الوارد (ج.م)', 'البيان والملاحظة', 'التوقيت'];
    const rows = shift.items.map((item, idx) => [
      idx + 1,
      item.amount,
      `"${(item.label || 'وارد بدون بيان').replace(/"/g, '""')}"`,
      `"${item.date ? formatDateTimeArabic(item.date) : ''}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `تقرير-الوارد-له-${selectedDate}-${shift.id || 'shift'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير تقرير وردية الوارد له بنجاح');
  };

  return (
    <div className="space-y-3.5 sm:space-y-5">
      
      {/* =========================================================================
          1. Master Date Controller & Quick Actions Bar
      ========================================================================= */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-3 sm:space-y-4">
        
        {/* Top Header: Title, Date Label & Action Buttons */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-4 pb-3 sm:pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-red-600 to-rose-600 text-white flex items-center justify-center shrink-0 shadow-lg shadow-red-600/25">
              <CalendarIcon className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-tight">
                  دفتر اليومية الشامل
                </h2>
                {isToday ? (
                  <span className="px-2.5 py-0.5 text-[11px] sm:text-xs font-bold rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50 flex items-center gap-1 shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>اليوم الحالي</span>
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 text-[11px] sm:text-xs font-bold rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    أرشيف تاريخ ({selectedDate})
                  </span>
                )}
              </div>
              <div className="text-xs sm:text-sm font-bold text-red-600 dark:text-red-400 mt-0.5">
                {formatDateArabic(selectedDate)}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                سجل متكامل يجمع رأس المال الافتتاحي، تحويلات الكاش، سدادات العملاء، المشتريات، مبيعات الأجهزة، وجرد الإقفال
              </p>
            </div>
          </div>

          {/* Quick Master Actions */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto shrink-0">
            {canDailyAudit && (
              <button
                onClick={() => setActiveModal('recordOpeningCapital')}
                className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white text-xs font-black shadow-md shadow-amber-500/25 transition-all whitespace-nowrap"
                title="تسجيل وتثبيت رصيد بداية اليومية والافتتاح"
              >
                <Sun className="w-4 h-4 text-amber-200 shrink-0" />
                <span>{dayOpening ? 'تعديل رصيد البداية' : 'رصيد بداية اليومية'}</span>
              </button>
            )}

            {canDailyAudit && (
              <button
                onClick={() => setActiveModal('dailyAudit')}
                className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-600 hover:from-blue-700 hover:to-blue-700 text-white text-xs font-black shadow-md shadow-blue-600/25 transition-all whitespace-nowrap"
                title="جرد وإقفال اليومية ومطابقة العجز أو الزيادة"
              >
                <Moon className="w-4 h-4 text-blue-200 shrink-0" />
                <span>{dayAudit ? 'عرض/تعديل الجرد' : 'جرد وإقفال اليومية'}</span>
              </button>
            )}

            <button
              onClick={handleExportCSV}
              className="btn-interactive col-span-2 sm:col-span-1 flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 shadow-2xs"
              title="تصدير شيت إكسل لعمليات هذا اليوم"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>تصدير إكسل</span>
            </button>
          </div>
        </div>

        {/* Date Stepper & Presets */}
        {canViewPastDays ? (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
            
            {/* Stepper with date input */}
            <div className="flex items-center justify-between sm:justify-start gap-2 w-full md:w-auto">
              <button
                onClick={() => handleShiftDate(-1)}
                className="btn-interactive flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold border border-slate-200/80 dark:border-slate-700/80 transition-colors shadow-2xs shrink-0"
                title="اليوم السابق"
              >
                <ChevronRight className="w-4 h-4" />
                <span className="hidden md:inline">اليوم السابق</span>
              </button>

              <div className="relative flex items-center flex-1 sm:flex-initial">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full sm:w-auto pl-3 pr-9 py-2 text-xs sm:text-sm font-bold font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-red-500/40 cursor-pointer shadow-2xs"
                />
                <CalendarIcon className="w-4 h-4 text-red-600 dark:text-red-400 absolute right-3 pointer-events-none" />
              </div>

              <button
                onClick={() => handleShiftDate(1)}
                className="btn-interactive flex items-center gap-1 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold border border-slate-200/80 dark:border-slate-700/80 transition-colors shadow-2xs shrink-0"
                title="اليوم التالي"
              >
                <span className="hidden md:inline">اليوم التالي</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-xl w-full md:w-auto border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
              <button
                onClick={() => setPresetDay(0)}
                className={`btn-interactive px-3 py-1.5 text-xs font-bold rounded-lg transition-all text-center ${
                  isToday
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                اليوم
              </button>
              <button
                onClick={() => setPresetDay(1)}
                className={`btn-interactive px-3 py-1.5 text-xs font-bold rounded-lg transition-all text-center ${
                  selectedDate === (() => {
                    const d = new Date();
                    d.setDate(d.getDate() - 1);
                    return getLocalDateString(d);
                  })()
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                أمس
              </button>
              <button
                onClick={() => setPresetDay(2)}
                className={`btn-interactive px-3 py-1.5 text-xs font-bold rounded-lg transition-all text-center ${
                  selectedDate === (() => {
                    const d = new Date();
                    d.setDate(d.getDate() - 2);
                    return getLocalDateString(d);
                  })()
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                أول أمس
              </button>
            </div>

          </div>
        ) : (
          <div className="px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-[11px] font-bold text-amber-800 dark:text-amber-300">
            🔒 عرض اليوم الحالي فقط — تصفح الأيام السابقة مقفول في وضع الموظف
          </div>
        )}

      </div>

      {/* =========================================================================
          2. Master Overview & Financial Position (نظرة عامة على اليوم)
      ========================================================================= */}
      <div className="bg-white/70 dark:bg-slate-900/60 rounded-2xl sm:rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Overview Header / Compact Summary Bar */}
        <button
          type="button"
          onClick={() => setIsOverviewOpen(prev => !prev)}
          className="w-full px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 bg-slate-50/90 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors text-right"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-red-600 shrink-0" />
            <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              نظرة عامة على اليوم
            </span>
            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 uppercase">
              Overview
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 text-[11px] font-mono">
            {!isOverviewOpen && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                  +{dayTotalInflow.toLocaleString()}
                </span>
                <span className="text-slate-300 dark:text-slate-600">|</span>
                <span className="font-bold text-rose-600 dark:text-rose-400" dir="ltr">
                  -{dayTotalOutflow.toLocaleString()}
                </span>
                <span className="text-slate-300 dark:text-slate-600">|</span>
                <span className="font-black text-blue-600 dark:text-blue-400" dir="ltr">
                  {formatCurrency(dayAudit ? auditActualTotal : theoreticalClosing)}
                </span>
              </div>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] font-sans font-bold text-slate-500 dark:text-slate-400">
              <span>{isOverviewOpen ? 'تصغير' : 'عرض الكل'}</span>
              {isOverviewOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </div>
        </button>

        {isOverviewOpen && (
          <div className="p-2.5 sm:p-4 grid grid-cols-1 xl:grid-cols-4 gap-2 sm:gap-3 xl:gap-4 border-t border-slate-100 dark:border-slate-800">
            
            {/* Card 1: Opening Capital (رصيد بداية اليومية والافتتاح) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl xl:rounded-3xl p-3 sm:p-4 xl:p-5 border border-amber-200/80 dark:border-amber-900/40 shadow-2xs relative overflow-hidden flex flex-row xl:flex-col items-center xl:items-stretch justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1 xl:space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>رصيد بداية اليومية (الافتتاح)</span>
                  </span>
                  {dayOpening ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 whitespace-nowrap">
                      {dayOpening.isDerivedFromAudit ? 'منقول من أمس' : 'مثبت ومعتمد'}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 whitespace-nowrap">
                      لم يسجل بعد
                    </span>
                  )}
                </div>

                <div className="hidden xl:block text-2xl font-black text-slate-900 dark:text-white font-mono">
                  {dayOpening ? formatCurrency(dayOpening.totalOpeningCash) : '—'}
                </div>

                <div className="text-[11px] text-slate-400 flex flex-wrap gap-1 font-mono truncate">
                  {dayOpening ? (
                    <>
                      <span>درج: {Number(dayOpening.drawerCash || 0).toLocaleString()}</span>
                      <span>•</span>
                      <span>VF: {Number(dayOpening.vodafoneCash || 0).toLocaleString()}</span>
                      <span>•</span>
                      <span>IP: {Number(dayOpening.instapay || 0).toLocaleString()}</span>
                    </>
                  ) : (
                    <span>اضغط لتثبيت رأس مال هذا اليوم</span>
                  )}
                </div>
              </div>

              <div className="shrink-0 text-left xl:text-right xl:mt-1 xl:pt-2.5 xl:border-t xl:border-slate-100 dark:xl:border-slate-800 flex flex-col xl:flex-row items-end xl:items-center justify-between gap-1">
                <div className="xl:hidden text-base sm:text-lg font-black text-slate-900 dark:text-white font-mono" dir="ltr">
                  {dayOpening ? formatCurrency(dayOpening.totalOpeningCash) : '—'}
                </div>
                {canDailyAudit && (
                  <button
                    onClick={() => setActiveModal('recordOpeningCapital')}
                    className="text-[11px] sm:text-xs font-bold text-amber-600 hover:text-amber-700 dark:text-amber-400 flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>{dayOpening ? 'تعديل الافتتاح' : 'تسجيل الافتتاح الآن'}</span>
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                )}
                {dayOpening?.recordedBy && (
                  <span className="hidden xl:inline text-[10px] text-slate-400 truncate max-w-[120px]">
                    بواسطة: {dayOpening.recordedBy.split(' ')[0]}
                  </span>
                )}
              </div>
            </div>

            {/* Card 2: Cash Inflow (إجمالي الداخل اليوم) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl xl:rounded-3xl p-3 sm:p-4 xl:p-5 border border-emerald-200/80 dark:border-emerald-900/40 shadow-2xs relative overflow-hidden flex flex-row xl:flex-col items-center xl:items-stretch justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1 xl:space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <ArrowDownLeft className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>إجمالي الداخل لليومية (Inflow)</span>
                  </span>
                  <span className="hidden xl:inline-flex p-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600">
                    <TrendingUp className="w-3.5 h-3.5" />
                  </span>
                </div>

                <div className="hidden xl:block text-2xl font-black text-emerald-600 dark:text-emerald-400 font-mono">
                  + {formatCurrency(dayTotalInflow)}
                </div>

                <div className="text-[11px] text-slate-400 flex flex-wrap gap-1 font-mono">
                  <span>سدادات: {dayTotalCollections.toLocaleString()}</span>
                  <span>•</span>
                  <span>مبيعات: {dayTotalSalesAmount.toLocaleString()}</span>
                  <span>•</span>
                  <span>شحن: {dayTotalRecharges.toLocaleString()}</span>
                </div>
              </div>

              <div className="shrink-0 text-left xl:text-right xl:mt-1 xl:pt-2.5 xl:border-t xl:border-slate-100 dark:xl:border-slate-800 flex flex-col xl:flex-row items-end xl:items-center justify-between gap-0.5 text-xs">
                <div className="xl:hidden text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 font-mono" dir="ltr">
                  + {formatCurrency(dayTotalInflow)}
                </div>
                {canViewProfits && (
                  <>
                    <span className="text-[10px] sm:text-xs text-slate-500">
                      <span className="xl:hidden">عمولات: </span>
                      <span className="hidden xl:inline">عمولات محققة:</span>
                      <span className="xl:hidden font-bold text-emerald-600 dark:text-emerald-400 font-mono">+{formatCurrency(dayTotalFees)}</span>
                    </span>
                    <span className="hidden xl:inline font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                      +{formatCurrency(dayTotalFees)}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Card 3: Cash Outflow (إجمالي الخارج اليوم) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl xl:rounded-3xl p-3 sm:p-4 xl:p-5 border border-rose-200/80 dark:border-rose-900/40 shadow-2xs relative overflow-hidden flex flex-row xl:flex-col items-center xl:items-stretch justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1 xl:space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                    <ArrowUpRight className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>إجمالي الخارج من اليومية (Outflow)</span>
                  </span>
                  <span className="hidden xl:inline-flex p-1 rounded-lg bg-rose-50 dark:bg-rose-950/60 text-rose-600">
                    <TrendingDown className="w-3.5 h-3.5" />
                  </span>
                </div>

                <div className="hidden xl:block text-2xl font-black text-rose-600 dark:text-rose-400 font-mono">
                  - {formatCurrency(dayTotalOutflow)}
                </div>

                <div className="text-[11px] text-slate-400 flex flex-wrap gap-1 font-mono">
                  <span>تحويلات: {dayTotalTransfers.toLocaleString()}</span>
                  <span>•</span>
                  <span>مشتريات: {dayTotalPurchasesPaid.toLocaleString()}</span>
                  {dayTotalCreditorPayouts > 0 && <span>• دائن: {dayTotalCreditorPayouts.toLocaleString()}</span>}
                </div>
              </div>

              <div className="shrink-0 text-left xl:text-right xl:mt-1 xl:pt-2.5 xl:border-t xl:border-slate-100 dark:xl:border-slate-800 flex flex-col xl:flex-row items-end xl:items-center justify-between gap-0.5 text-xs">
                <div className="xl:hidden text-base sm:text-lg font-black text-rose-600 dark:text-rose-400 font-mono" dir="ltr">
                  - {formatCurrency(dayTotalOutflow)}
                </div>
                <span className="text-[10px] sm:text-xs text-slate-500">
                  <span className="xl:hidden">الصافي: </span>
                  <span className="hidden xl:inline">صافي التدفق اليومي:</span>
                  <span className={`xl:hidden font-black font-mono ${dayNetFlow >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {dayNetFlow >= 0 ? `+${formatCurrency(dayNetFlow)}` : formatCurrency(dayNetFlow)}
                  </span>
                </span>
                <span className={`hidden xl:inline font-black font-mono ${dayNetFlow >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {dayNetFlow >= 0 ? `+${formatCurrency(dayNetFlow)}` : formatCurrency(dayNetFlow)}
                </span>
              </div>
            </div>

            {/* Card 4: Closing Balance / Daily Audit (رصيد نهاية اليوم وجرد اليومية) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl xl:rounded-3xl p-3 sm:p-4 xl:p-5 border border-blue-200/80 dark:border-blue-900/40 shadow-2xs relative overflow-hidden flex flex-row xl:flex-col items-center xl:items-stretch justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1 xl:space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                    <Moon className="w-4 h-4 text-blue-500 shrink-0" />
                    <span>جرد وإقفال نهاية اليومية</span>
                  </span>
                  {dayAudit ? (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                      auditDiff === 0 
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : auditDiff > 0
                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    }`}>
                      {auditDiff === 0 ? 'مطابق تماماً 🟢' : auditDiff > 0 ? `فائض: +${auditDiff.toLocaleString()}` : `عجز: ${auditDiff.toLocaleString()}`}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 whitespace-nowrap">
                      تقدير دفتري
                    </span>
                  )}
                </div>

                <div className="hidden xl:block text-2xl font-black text-blue-600 dark:text-blue-400 font-mono">
                  {formatCurrency(dayAudit ? auditActualTotal : theoreticalClosing)}
                </div>

                <div className="text-[11px] text-slate-400 truncate">
                  {dayAudit 
                    ? `جرد فعلي معتمد • القائم بالجرد: ${dayAudit.auditorName || 'المسؤول'}`
                    : `المتوقع دفترياً (بداية + داخل - خارج)`}
                </div>
              </div>

              <div className="shrink-0 text-left xl:text-right xl:mt-1 xl:pt-2.5 xl:border-t xl:border-slate-100 dark:xl:border-slate-800 flex flex-col xl:flex-row items-end xl:items-center justify-between gap-1">
                <div className="xl:hidden text-base sm:text-lg font-black text-blue-600 dark:text-blue-400 font-mono" dir="ltr">
                  {formatCurrency(dayAudit ? auditActualTotal : theoreticalClosing)}
                </div>
                {(dayAudit || canDailyAudit) && (
                  <button
                    onClick={() => {
                      if (dayAudit) {
                        setModalData({ audit: dayAudit });
                        setActiveModal('auditDetails');
                      } else {
                        setActiveModal('dailyAudit');
                      }
                    }}
                    className="text-[11px] sm:text-xs font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400 flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>{dayAudit ? 'عرض تقرير الجرد' : 'إجراء جرد الآن'}</span>
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                )}
                <span className="hidden xl:inline text-[10px] text-slate-400">
                  {dayAudit ? 'معتمد' : 'لم يقفل بعد'}
                </span>
              </div>
            </div>

          </div>
        )}
      </div>

      {/* =========================================================================
          3. Daily Journal Streams Selector (أقسام دفتر اليومية)
      ========================================================================= */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-2 border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center gap-1.5 sm:gap-2 overflow-x-auto">
        <button
          onClick={() => setActiveDailyStream('timeline')}
          className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
            activeDailyStream === 'timeline'
              ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>شريط الوقت</span>
          <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/20 shrink-0">
            {unifiedTimelineItems.length}
          </span>
        </button>

        <button
          onClick={() => setActiveDailyStream('transfers')}
          className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
            activeDailyStream === 'transfers'
              ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Send className="w-4 h-4 rotate-180 shrink-0" />
          <span>تحويلات الكاش</span>
          <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/20 shrink-0">
            {dayTransferTxs.length}
          </span>
        </button>

        <button
          onClick={() => setActiveDailyStream('collections')}
          className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
            activeDailyStream === 'collections'
              ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>سدادات العملاء</span>
          <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/20 shrink-0">
            {dayPaymentTxs.length}
          </span>
        </button>

        {canViewPurchasesTab && (
          <button
            onClick={() => setActiveDailyStream('purchases')}
            className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
              activeDailyStream === 'purchases'
                ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShoppingBag className="w-4 h-4 text-amber-400 shrink-0" />
            <span>المشتريات</span>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/20 shrink-0">
              {dayPurchases.length}
            </span>
          </button>
        )}

        <button
          onClick={() => setActiveDailyStream('sales')}
          className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
            activeDailyStream === 'sales'
              ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Smartphone className="w-4 h-4 text-blue-400 shrink-0" />
          <span>مبيعات الأجهزة</span>
          <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/20 shrink-0">
            {daySalesTxs.length}
          </span>
        </button>

        {canViewProfits && (
          <button
            onClick={() => setActiveDailyStream('profits')}
            title="صافي الأرباح اليومية بعد خصم مصروفات المحل"
            className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
              activeDailyStream === 'profits'
                ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
                : 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-900/50'
            }`}
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>صافي الأرباح</span>
            <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono font-black shrink-0 ${
              activeDailyStream === 'profits'
                ? 'bg-white/20 text-white'
                : dailyProfitSummary.netDailyProfit >= 0
                ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300'
            }`}>
              {dailyProfitSummary.netDailyProfit >= 0 ? '+' : ''}{dailyProfitSummary.netDailyProfit.toLocaleString()}
            </span>
          </button>
        )}

        <button
          onClick={() => setActiveDailyStream('inbound')}
          className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
            activeDailyStream === 'inbound'
              ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ArrowDownToLine className="w-4 h-4 text-blue-400 shrink-0" />
          <span>ورديات الوارد</span>
          <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/20 shrink-0">
            {dayInboundShifts.length + (activeInboundShift ? 1 : 0)}
          </span>
        </button>

        {canViewCapital && (
          <button
            onClick={() => setActiveDailyStream('treasury')}
            className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
              activeDailyStream === 'treasury'
                ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>الخزينة ورأس المال</span>
            <span className="px-1.5 py-0.5 rounded-full text-[11px] font-mono bg-white/20 shrink-0">
              {dayTreasuryMovements.length}
            </span>
          </button>
        )}

        <button
          onClick={() => setActiveDailyStream('audit')}
          className={`btn-interactive shrink-0 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all ${
            activeDailyStream === 'audit'
              ? 'bg-slate-900 text-white dark:bg-red-600 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <FileCheck className="w-4 h-4 text-blue-400 shrink-0" />
          <span>جرد وإقفال اليومية</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono shrink-0 ${dayAudit ? 'bg-emerald-500 text-white' : 'bg-slate-200 dark:bg-slate-700'}`}>
            {dayAudit ? 'معتمد' : 'معلق'}
          </span>
        </button>
      </div>

      {/* Search & Employee Activity Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="بحث شامل في أحداث هذا اليوم (بالعميل، المورد، رقم التليفون، الصنف، كود العملية، أو اسم الموظف)..."
              value={searchDaily}
              onChange={(e) => setSearchDaily(e.target.value)}
              className="w-full pl-12 pr-10 py-2.5 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-slate-800 dark:text-white placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-red-500/40 shadow-xs"
            />
            {searchDaily && (
              <button
                onClick={() => setSearchDaily('')}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
              >
                مسح
              </button>
            )}
          </div>

          {!isCashierMode && (
            <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3 py-2 shadow-xs shrink-0">
              <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                القائم بالحركة:
              </span>
              <select
                value={actorFilter}
                onChange={(e) => setActorFilter(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-black text-slate-900 dark:text-white outline-none cursor-pointer"
              >
                <option value="all" className="dark:bg-slate-900">كل الحركات (المدير والموظفين)</option>
                <option value="cashiers" className="dark:bg-slate-900">عمليات الموظفين فقط 👤</option>
                <option value="owner" className="dark:bg-slate-900">عمليات المدير فقط 👑</option>
                {availableActorsForDay.map((actorName) => (
                  <option key={actorName} value={actorName} className="dark:bg-slate-900">
                    {actorName}
                  </option>
                ))}
                <option value="unknown" className="dark:bg-slate-900">حركات قديمة (غير مسجل)</option>
              </select>
            </div>
          )}
        </div>

        {/* Live Employee / Actor Filtered Summary Strip */}
        {actorFilteredStats && (
          <div className="p-3 sm:p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-blue-900 dark:text-blue-200">
              <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                عرض حركات:{' '}
                {actorFilter === 'cashiers'
                  ? 'كل الموظفين'
                  : actorFilter === 'owner'
                  ? 'المدير فقط'
                  : actorFilter === 'unknown'
                  ? 'السجلات القديمة غير المنسوبة'
                  : actorFilter}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white font-mono text-[11px]">
                {actorFilteredStats.count} حركة
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono font-bold">
              <span className="text-emerald-700 dark:text-emerald-300">
                داخل: +{formatCurrency(actorFilteredStats.inflow)}
              </span>
              <span className="text-rose-700 dark:text-rose-300">
                خارج: -{formatCurrency(actorFilteredStats.outflow)}
              </span>
              <button
                type="button"
                onClick={() => setActorFilter('all')}
                className="text-blue-700 dark:text-blue-300 hover:underline font-sans text-[11px]"
              >
                إلغاء الفلتر
              </button>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          4. Stream Content Presentation
      ========================================================================= */}

      {/* STREAM A: UNIFIED TIMELINE (شريط الوقت الموحد) */}
      {activeDailyStream === 'timeline' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-red-600 shrink-0" />
              <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                شريط الوقت الموحد لكل حركات وأحداث اليوم ({filteredTimelineItems.length})
              </h3>
            </div>
            <span className="text-xs text-slate-400">
              تسلسل زمني لحظي بالدقائق والثواني
            </span>
          </div>

          {filteredTimelineItems.length === 0 ? (
            <div className="py-16 text-center px-4">
              <Clock className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <h4 className="text-base font-bold text-slate-700 dark:text-slate-300 mb-1">
                لا توجد حركات مسجلة في هذا اليوم
              </h4>
              <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto">
                {searchDaily ? 'لا توجد نتائج تطابق نص البحث.' : 'ابدأ اليوم بإجراء تحويل أو تسجيل مشتريات أو تحصيل.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedTimeline.map((item) => (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3.5">
                    <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-xs ${
                      item.stream === 'purchases'
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-600'
                        : item.stream === 'sales'
                        ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-600'
                        : item.stream === 'collections'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600'
                        : item.stream === 'treasury'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600'
                        : 'bg-red-100 dark:bg-red-950/60 text-red-600'
                    }`}>
                      {item.stream === 'purchases' ? (
                        <ShoppingBag className="w-5 h-5" />
                      ) : item.stream === 'sales' ? (
                        <Smartphone className="w-5 h-5" />
                      ) : item.stream === 'collections' ? (
                        <Coins className="w-5 h-5" />
                      ) : item.stream === 'treasury' ? (
                        <Building2 className="w-5 h-5" />
                      ) : (
                        <Send className="w-5 h-5 rotate-180" />
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-white text-sm">
                          {item.title}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          item.isInflow 
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}>
                          {item.isInflow ? 'داخل للمحل (+)' : 'خارج من المحل (-)'}
                        </span>
                        {renderActorBadge(item.raw)}
                        {item.raw?.type === 'recharge' && !item.raw?.isShopWallet && (() => {
                          const rerouteAudit = getRerouteAuditText(item.raw, {
                            treasuryHistory: treasury?.history,
                            clientName: item.raw?.customerName
                          });
                          return rerouteAudit ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                              <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                            </span>
                          ) : null;
                        })()}
                      </div>

                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{item.dateStr ? formatTimeArabic(item.dateStr) : '—'}</span>
                        {item.party && <span>• {item.party}</span>}
                        {item.phone && <span className="font-mono" dir="ltr">{formatPhone(item.phone)}</span>}
                        {item.notes && <span className="italic text-slate-400">({item.notes})</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
                    <div className="text-right">
                      <div className={`text-base sm:text-lg font-black font-mono whitespace-nowrap ${
                        item.isInflow ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}>
                        {item.isInflow ? '+' : '-'} {formatCurrency(item.amount)}
                      </div>
                      {canViewProfits && item.fee > 0 && (
                        <div className="text-[10px] text-emerald-600 font-bold">
                          عمولة: +{formatCurrency(item.fee)}
                        </div>
                      )}
                    </div>

                    {item.raw && item.stream === 'transfers' && (
                      <div className="flex flex-wrap items-center gap-1">
                        {item.raw.type === 'recharge' && !item.raw.isShopWallet && canRerouteRecharge && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalData({ tx: item.raw });
                              setActiveModal('rerouteRecharge');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap"
                            title="تعديل مسار ومصدر الشحن"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            <span>تعديل المسار</span>
                          </button>
                        )}
                        {item.raw.type === 'recharge' && !item.raw.isShopWallet && canDelete && (
                          <button
                            type="button"
                            onClick={() => promptCancelClientRecharge?.(item.raw)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-black bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 transition-colors whitespace-nowrap"
                            title="إلغاء العملية بالكامل واسترداد رصيدها"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>إلغاء العملية</span>
                          </button>
                        )}
                        <button
                          onClick={() => handlePrintReceipt(item.raw)}
                          className="p-2 text-slate-400 hover:text-red-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="عرض الإيصال"
                        >
                          <Receipt className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Timeline Pagination */}
          {filteredTimelineItems.length > ITEMS_PER_PAGE && (
            <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                عرض {(safeCurrentPage - 1) * ITEMS_PER_PAGE + 1} - {Math.min(filteredTimelineItems.length, safeCurrentPage * ITEMS_PER_PAGE)} من إجمالي {filteredTimelineItems.length} حركة
              </div>
              <div className="flex items-center gap-1.5" dir="rtl">
                <button
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={safeCurrentPage === 1}
                  className="btn-interactive flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                  <span>السابق</span>
                </button>
                <span className="text-xs font-mono font-bold px-2">
                  {safeCurrentPage} / {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={safeCurrentPage === totalPages}
                  className="btn-interactive flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold disabled:opacity-40"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STREAM B: TRANSFERS (تحويلات الكاش) */}
      {activeDailyStream === 'transfers' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Send className="w-5 h-5 text-red-600 rotate-180 shrink-0" />
              <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                سجل تحويلات الكاش التفصيلي ({filteredTransferTxs.length})
              </h3>
            </div>
            <span className="text-xs font-bold text-rose-600 font-mono">
              إجمالي التحويل: {formatCurrency(filteredTransferTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0))}
            </span>
          </div>

          {filteredTransferTxs.length === 0 ? (
            <div className="py-16 text-center px-4">
              <Send className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3 rotate-180" />
              <h4 className="text-base font-bold text-slate-700 dark:text-slate-300">
                لا توجد تحويلات كاش مسجلة في هذا اليوم
              </h4>
            </div>
          ) : (
            <div>
              {/* Mobile Transfer Cards (< md) */}
              <div className="md:hidden">
                {filteredTransferTxs.map(tx => (
                  <div key={tx.id} className="p-4 space-y-2 border-b-[3px] last:border-b-0 border-b-rose-300/80 dark:border-b-rose-800/70">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-sm text-slate-900 dark:text-white truncate">{tx.customerName}</span>
                          {renderActorBadge(tx, true)}
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 block" dir="ltr">
                          {formatPhone(tx.walletPhone)} {tx.recipientPhone ? `→ ${formatPhone(tx.recipientPhone)}` : ''}
                        </span>
                      </div>
                      <div className="text-left shrink-0">
                        <span className="font-black font-mono text-sm text-rose-600 block" dir="ltr">{formatCurrency(tx.totalDebited ?? tx.amount)}</span>
                        {Number(tx.serviceFee) > 0 && (
                          <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400 font-bold block">شامل رسوم {formatCurrency(tx.serviceFee)}</span>
                        )}
                        {canViewProfits && (
                          <span className="text-[10px] font-mono text-emerald-600 font-bold block">+{formatCurrency(tx.fee || 0)}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>{formatTimeArabic(tx.date)} {tx.transactionCode ? `• ${tx.transactionCode}` : ''}</span>
                      <div className="flex items-center gap-1">
                        <button onClick={() => handlePrintReceipt(tx)} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg" title="إيصال">
                          <Receipt className="w-4 h-4" />
                        </button>
                        {canDelete && (
                          <button onClick={() => handleDeleteTx(tx)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg" title="حذف">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 text-xs font-bold border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3 px-4">التوقيت</th>
                    <th className="py-3 px-4">العميل والمحفظة الراسلة</th>
                    <th className="py-3 px-4">المبلغ المخصوم</th>
                    <th className="py-3 px-4">المحول إليه</th>
                    <th className="py-3 px-4">الليميت المتبقي</th>
                    <th className="py-3 px-4">كود العملية</th>
                    <th className="py-3 px-4">القائم بالحركة</th>
                    {canViewProfits && <th className="py-3 px-4">العمولة</th>}
                    <th className="py-3 px-4 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTransferTxs.map(tx => (
                    <tr key={tx.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-xs">{formatTimeArabic(tx.date)}</td>
                      <td className="py-3 px-4">
                        <span className="font-bold block text-slate-900 dark:text-white">{tx.customerName}</span>
                        <span className="text-xs font-mono text-slate-400" dir="ltr">{formatPhone(tx.walletPhone)}</span>
                      </td>
                      <td className="py-3 px-4 font-black font-mono text-rose-600 text-sm">
                        <span>{formatCurrency(tx.totalDebited ?? tx.amount)}</span>
                        {Number(tx.serviceFee) > 0 && (
                          <span className="block text-[10px] font-bold text-blue-600 dark:text-blue-400">
                            (رسوم خدمة: {formatCurrency(tx.serviceFee)})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs" dir="ltr">
                        {formatPhone(tx.recipientPhone) || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">
                        {tx.limitAfter !== undefined ? formatCurrency(tx.limitAfter) : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-400">
                        {tx.transactionCode || '—'}
                      </td>
                      <td className="py-3 px-4">
                        {renderActorBadge(tx, true)}
                      </td>
                      {canViewProfits && (
                        <td className="py-3 px-4 font-mono text-xs text-emerald-600 font-bold">
                          +{formatCurrency(tx.fee || 0)}
                        </td>
                      )}
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handlePrintReceipt(tx)}
                            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="إيصال"
                          >
                            <Receipt className="w-4 h-4" />
                          </button>
                          {canDelete && (
                            <button
                              onClick={() => handleDeleteTx(tx)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30"
                              title="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STREAM C: PURCHASES (المشتريات ومصروفات المحل) */}
      {activeDailyStream === 'purchases' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-amber-500 shrink-0" />
              <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                فواتير المشتريات ومصروفات المحل ({filteredPurchases.length})
              </h3>
            </div>
            <button
              onClick={() => setActiveModal('addPurchase')}
              className="btn-interactive flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs"
            >
              <span>+ إضافة فاتورة</span>
            </button>
          </div>

          {filteredPurchases.length === 0 ? (
            <div className="py-16 text-center px-4">
              <ShoppingBag className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <h4 className="text-base font-bold text-slate-700 dark:text-slate-300">
                لا توجد مشتريات أو مصروفات مسجلة في هذا اليوم
              </h4>
            </div>
          ) : (
            <div>
              {/* Mobile Purchase Cards (< md) */}
              <div className="md:hidden">
                {filteredPurchases.map(p => (
                  <div key={p.id} className="p-4 space-y-2 border-b-[3px] last:border-b-0 border-b-amber-300/80 dark:border-b-amber-800/70">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-sm text-slate-900 dark:text-white truncate">{p.supplierName}</span>
                          {renderActorBadge(p, true)}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {p.invoiceNumber || 'بدون رقم'} • {p.categoryLabel || p.category}
                        </span>
                      </div>
                      <div className="text-left shrink-0">
                        <span className="font-mono font-black text-sm text-slate-900 dark:text-white block" dir="ltr">{formatCurrency(p.totalAmount)}</span>
                        <span className="text-[10px] font-mono text-rose-600 font-bold block" dir="ltr">مدفوع: {formatCurrency(p.paidAmount ?? p.totalAmount)}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>{p.paymentMethodLabel || p.paymentMethod || 'كاش الدرج'} • {p.remainingDebt > 0 ? `آجل ${formatCurrency(p.remainingDebt)}` : 'مسددة'}</span>
                      {canDelete && (
                        <button onClick={() => handleDeletePurchaseItem(p)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg" title="حذف">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 text-xs font-bold border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3 px-4">رقم الفاتورة</th>
                    <th className="py-3 px-4">المورد / الجهة</th>
                    <th className="py-3 px-4">التصنيف</th>
                    <th className="py-3 px-4">إجمالي الفاتورة</th>
                    <th className="py-3 px-4">المدفوع نقداً</th>
                    <th className="py-3 px-4">المتبقي (آجل)</th>
                    <th className="py-3 px-4">طريقة الدفع</th>
                    <th className="py-3 px-4">القائم بالحركة</th>
                    <th className="py-3 px-4 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPurchases.map(p => (
                    <tr key={p.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-bold text-xs">{p.invoiceNumber || '—'}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{p.supplierName}</td>
                      <td className="py-3 px-4 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {p.categoryLabel || p.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-slate-900 dark:text-white">
                        {formatCurrency(p.totalAmount)}
                      </td>
                      <td className="py-3 px-4 font-mono font-black text-rose-600">
                        {formatCurrency(p.paidAmount ?? p.totalAmount)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-amber-600 font-bold">
                        {p.remainingDebt > 0 ? formatCurrency(p.remainingDebt) : 'مسددة'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500">
                        {p.paymentMethodLabel || p.paymentMethod || 'كاش الدرج'}
                      </td>
                      <td className="py-3 px-4">
                        {renderActorBadge(p, true)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {canDelete && (
                          <button
                            onClick={() => handleDeletePurchaseItem(p)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STREAM D: COLLECTIONS (تحصيلات وسدادات العملاء) */}
      {activeDailyStream === 'collections' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coins className="w-5 h-5 text-emerald-500 shrink-0" />
              <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                سدادات وتحصيلات العملاء في هذا اليوم ({filteredPaymentTxs.length})
              </h3>
            </div>
            <span className="text-xs font-bold text-emerald-600 font-mono">
              إجمالي التحصيل: +{formatCurrency(filteredPaymentTxs.filter(t => !t.isCreditorPayout && !t.payToClientId && !t.payToSupplierId && t.paidChannel !== null && !t.isLiquiditySaleCredit).reduce((s, t) => s + (Number(t.amount) || 0), 0))}
            </span>
          </div>

          {filteredPaymentTxs.length === 0 ? (
            <div className="py-16 text-center px-4">
              <Coins className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <h4 className="text-base font-bold text-slate-700 dark:text-slate-300">
                لا توجد سدادات أو تحصيلات مسجلة في هذا اليوم
              </h4>
            </div>
          ) : (
            <div>
              {/* Mobile Collection Cards (< md) */}
              <div className="md:hidden">
                {filteredPaymentTxs.map(t => (
                  <div key={t.id} className="p-4 space-y-2 border-b-[3px] last:border-b-0 border-b-emerald-300/80 dark:border-b-emerald-800/70">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-sm text-slate-900 dark:text-white truncate">{t.customerName}</span>
                          {renderActorBadge(t, true)}
                        </div>
                        <span className="text-[11px] text-slate-400 block">
                          {t.isCreditorPayout ? 'صرف لمستحق دائن' : t.payToClientId ? `تسديد لـ ${t.payToClientName}` : t.payToSupplierId ? `تسديد للمورد ${t.payToSupplierName}` : t.isLiquiditySaleCredit ? 'خصم/دائن مقابل بيع رصيد' : 'سداد دين عميل'} • {formatTimeArabic(t.date)}
                        </span>
                      </div>
                      <span className={`font-mono font-black text-sm shrink-0 ${t.isCreditorPayout || t.payToClientId || t.payToSupplierId || t.isLiquiditySaleCredit ? 'text-amber-600' : 'text-emerald-600'}`} dir="ltr">
                        {t.isCreditorPayout ? '- ' : (t.payToClientId || t.payToSupplierId || t.isLiquiditySaleCredit) ? '' : '+ '}{formatCurrency(t.amount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">{t.paymentSourceLabel || t.walletPhone || 'كاش بالدرج'}{t.notes ? ` • ${t.notes}` : ''}</span>
                      {canDelete && (
                        <button onClick={() => handleDeleteTx(t)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg shrink-0" title="حذف">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 text-xs font-bold border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3 px-4">التوقيت</th>
                    <th className="py-3 px-4">العميل</th>
                    <th className="py-3 px-4">نوع الحركة</th>
                    <th className="py-3 px-4">المبلغ</th>
                    <th className="py-3 px-4">طريقة التحصيل / المحفظة</th>
                    <th className="py-3 px-4">الملاحظات</th>
                    <th className="py-3 px-4">القائم بالحركة</th>
                    <th className="py-3 px-4 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPaymentTxs.map(t => (
                    <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-xs">{formatTimeArabic(t.date)}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{t.customerName}</td>
                      <td className="py-3 px-4 text-xs">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${
                          t.isCreditorPayout 
                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : (t.payToClientId || t.payToSupplierId || t.isLiquiditySaleCredit)
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}>
                          {t.isCreditorPayout ? 'صرف لمستحق دائن' : t.payToClientId ? `تسديد لـ ${t.payToClientName}` : t.payToSupplierId ? `تسديد للمورد ${t.payToSupplierName}` : t.isLiquiditySaleCredit ? 'خصم/دائن مقابل بيع رصيد' : 'سداد دين عميل'}
                        </span>
                      </td>
                      <td className={`py-3 px-4 font-mono font-black text-sm ${t.isCreditorPayout || t.payToClientId || t.payToSupplierId || t.isLiquiditySaleCredit ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {t.isCreditorPayout ? '- ' : (t.payToClientId || t.payToSupplierId || t.isLiquiditySaleCredit) ? '' : '+ '}{formatCurrency(t.amount)}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-500">
                        {t.paymentSourceLabel || t.walletPhone || 'كاش بالدرج'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-400">{t.notes || '—'}</td>
                      <td className="py-3 px-4">
                        {renderActorBadge(t, true)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {canDelete && (
                          <button
                            onClick={() => handleDeleteTx(t)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STREAM E: SALES (مبيعات الأجهزة والمخزون) */}
      {activeDailyStream === 'sales' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-blue-600 shrink-0" />
              <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                مبيعات الهواتف والإكسسوارات في هذا اليوم ({filteredSalesTxs.length})
              </h3>
            </div>
            <span className="text-xs font-bold text-blue-600 font-mono">
              إجمالي المبيعات: {formatCurrency(filteredSalesTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0))}
            </span>
          </div>

          {filteredSalesTxs.length === 0 ? (
            <div className="py-16 text-center px-4">
              <Smartphone className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <h4 className="text-base font-bold text-slate-700 dark:text-slate-300">
                لا توجد مبيعات أجهزة أو إكسسوارات مسجلة في هذا اليوم
              </h4>
            </div>
          ) : (
            <div>
              {/* Mobile Sales Cards (< md) */}
              <div className="md:hidden">
                {filteredSalesTxs.map(t => (
                  <div key={t.id} className="p-4 space-y-2 border-b-[3px] last:border-b-0 border-b-blue-300/80 dark:border-b-blue-800/70">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-black text-sm text-slate-900 dark:text-white truncate">{t.productName}</span>
                          {renderActorBadge(t, true)}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {t.variantColor || 'قياسي'} • الكمية: {t.quantity || 1} • {formatTimeArabic(t.date)}
                        </span>
                      </div>
                      <span className="font-mono font-black text-sm text-blue-600 shrink-0" dir="ltr">
                        {formatCurrency(t.amount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>العميل: {t.customerName || 'عميل نقدي'}</span>
                      {canDelete && (
                        <button onClick={() => handleDeleteTx(t)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg" title="حذف">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 text-xs font-bold border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3 px-4">التوقيت</th>
                    <th className="py-3 px-4">المنتج / الجهاز</th>
                    <th className="py-3 px-4">اللون / الفئة</th>
                    <th className="py-3 px-4">الكمية</th>
                    <th className="py-3 px-4">سعر البيع الإجمالي</th>
                    <th className="py-3 px-4">المشتري / العميل</th>
                    <th className="py-3 px-4">القائم بالحركة</th>
                    <th className="py-3 px-4 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSalesTxs.map(t => (
                    <tr key={t.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold text-xs">{formatTimeArabic(t.date)}</td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">{t.productName}</td>
                      <td className="py-3 px-4 text-xs font-mono">{t.variantColor || '—'}</td>
                      <td className="py-3 px-4 font-mono font-bold text-xs">{t.quantity || 1}</td>
                      <td className="py-3 px-4 font-mono font-black text-blue-600 text-sm">
                        {formatCurrency(t.amount)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {t.customerName || 'عميل نقدي'}
                      </td>
                      <td className="py-3 px-4">
                        {renderActorBadge(t, true)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {canDelete && (
                          <button
                            onClick={() => handleDeleteTx(t)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STREAM E2: DAILY PROFITS FROM ALL SALES (الأرباح اليومية من كل المبيعات) */}
      {activeDailyStream === 'profits' && canViewProfits && (() => {
        const q = searchDaily.trim().toLowerCase();
        const filteredProfitItems = !q
          ? groupedProfitItems
          : groupedProfitItems.filter(it =>
              (it.title || '').toLowerCase().includes(q) ||
              (it.party || '').toLowerCase().includes(q) ||
              (it.sourceLabel || '').toLowerCase().includes(q) ||
              (Array.isArray(it.groupedItems) && it.groupedItems.some(sub => (sub.title || '').toLowerCase().includes(q)))
            );

        return (
          <div className="space-y-4">
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
              {/* 1. Gross Profit */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-600 to-emerald-700 text-white shadow-md shadow-emerald-600/20 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-100">
                  <span>إجمالي أرباح المبيعات والعمولات</span>
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="text-2xl font-black font-mono">
                  {dailyProfitSummary.grossDailyProfit >= 0 ? '+' : ''}
                  {formatCurrency(dailyProfitSummary.grossDailyProfit)}
                </div>
                <div className="text-[11px] text-emerald-100/90">
                  من {groupedProfitItems.length} فاتورة وعملية ربحية مسجلة في هذا اليوم
                </div>
              </div>

              {/* 2. Products / Inventory Sales Profit */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-blue-600 dark:text-blue-400">
                  <span>أرباح مبيعات الأجهزة والإكسسوارات</span>
                  <Smartphone className="w-4 h-4" />
                </div>
                <div className={`text-xl font-black font-mono ${
                  dailyProfitSummary.totalSalesProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}>
                  {dailyProfitSummary.totalSalesProfit >= 0 ? '+' : ''}
                  {formatCurrency(dailyProfitSummary.totalSalesProfit)}
                </div>
                <div className="text-[11px] text-slate-400">
                  مبيعات: {formatCurrency(dailyProfitSummary.totalSalesRevenue)} • تكلفة: {formatCurrency(dailyProfitSummary.totalSalesCost)}
                </div>
              </div>

              {/* 3. Transfer Fees & Inbound Commissions */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-blue-600 dark:text-blue-400">
                  <span>عمولات التحويلات والموردين والوارد</span>
                  <Percent className="w-4 h-4" />
                </div>
                <div className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                  +{formatCurrency(dailyProfitSummary.totalTransfersFees + dailyProfitSummary.totalInboundProfit + dailyProfitSummary.totalLiquidityMargin + dailyProfitSummary.totalSupplierTransferProfit)}
                </div>
                <div className="text-[11px] text-slate-400">
                  تحويلات: {formatCurrency(dailyProfitSummary.totalTransfersFees)} • موردين: {formatCurrency(dailyProfitSummary.totalSupplierTransferProfit)} • وارد: {formatCurrency(dailyProfitSummary.totalInboundProfit)}
                </div>
              </div>

              {/* 4. Net Profit after General Expenses */}
              <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>صافي ربح اليوم (بعد المصروفات)</span>
                  <Coins className="w-4 h-4 text-amber-500" />
                </div>
                <div className={`text-xl font-black font-mono ${
                  dailyProfitSummary.netDailyProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}>
                  {dailyProfitSummary.netDailyProfit >= 0 ? '+' : ''}
                  {formatCurrency(dailyProfitSummary.netDailyProfit)}
                </div>
                <div className="text-[11px] text-slate-400">
                  مصروفات المحل اليومية المخصومة: {formatCurrency(dailyProfitSummary.totalGeneralExpenses)}
                </div>
              </div>
            </div>

            {/* Detailed Profits Table */}
            <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-emerald-600" />
                  <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                    تفاصيل الأرباح اليومية من كل المبيعات ({filteredProfitItems.length})
                  </h3>
                </div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  التاريخ: {formatDateArabic(selectedDate)}
                </span>
              </div>

              {filteredProfitItems.length === 0 ? (
                <div className="py-16 text-center px-4">
                  <TrendingUp className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                  <h4 className="text-base font-bold text-slate-700 dark:text-slate-300">
                    لا توجد مبيعات أو عمولات محققة لأرباح في هذا اليوم
                  </h4>
                  <p className="text-xs text-slate-400 mt-1">
                    تظهر هنا تلقائياً أرباح مبيعات الأجهزة والإكسسوارات ورسوم التحويلات وعمولات الوارد لهذا التاريخ
                  </p>
                </div>
              ) : (
                <div>
                  {/* Mobile Profits Cards (< md) */}
                  <div className="md:hidden">
                    {filteredProfitItems.map(item => (
                      <div key={item.id} className="p-4 space-y-2 border-b-[3px] last:border-b-0 border-b-emerald-300/80 dark:border-b-emerald-800/70">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-black text-sm text-slate-900 dark:text-white block truncate">{item.title}</span>
                            <span className="text-[11px] text-slate-400">
                              {item.sourceLabel} • {item.party} {item.date ? `• ${formatTimeArabic(item.date)}` : ''}
                            </span>
                          </div>
                          <span className={`font-mono font-black text-sm shrink-0 ${
                            item.profit > 0 ? 'text-emerald-600 dark:text-emerald-400' : item.profit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'
                          }`} dir="ltr">
                            {item.profit > 0 ? '+' : ''}{formatCurrency(item.profit)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>القيمة: <strong className="font-mono text-slate-700 dark:text-slate-200">{formatCurrency(item.revenue)}</strong></span>
                          <span>التكلفة: <strong className="font-mono">{item.cost > 0 ? formatCurrency(item.cost) : '—'}</strong></span>
                          {item.isInvoiceGroup && (
                            <button
                              type="button"
                              onClick={() => setSelectedProfitGroup(item)}
                              title="عرض تفاصيل أصناف الفاتورة"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>تفاصيل</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-right border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50/80 dark:bg-slate-800/50 text-slate-500 text-xs font-bold border-b border-slate-200 dark:border-slate-800">
                        <th className="py-3 px-4">التوقيت</th>
                        <th className="py-3 px-4">مصدر الربح</th>
                        <th className="py-3 px-4">تفاصيل البيع / العملية</th>
                        <th className="py-3 px-4">العميل / الجهة</th>
                        <th className="py-3 px-4">قيمة العملية / البيع</th>
                        <th className="py-3 px-4">التكلفة</th>
                        <th className="py-3 px-4">صافي الربح / الخسارة</th>
                        <th className="py-3 px-4 text-center">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredProfitItems.map(item => (
                        <tr key={item.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-bold text-xs whitespace-nowrap">
                            {item.date ? formatTimeArabic(item.date) : '—'}
                          </td>
                          <td className="py-3 px-4 text-xs whitespace-nowrap">
                            <span className={`px-2.5 py-0.5 rounded-full font-bold ${
                              item.sourceType === 'product_sale'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                : item.sourceType === 'transfer_fee'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : item.sourceType === 'supplier_transfer'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                : item.sourceType === 'inbound_commission'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            }`}>
                              {item.sourceLabel}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                            {item.title}
                            {item.sourceType === 'product_sale' && !item.hasCostData && (
                              <span className="mr-1.5 text-[10px] font-normal text-amber-600 dark:text-amber-400">
                                (سعر الشراء غير مسجل)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                            {item.party}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-xs text-slate-700 dark:text-slate-300">
                            {formatCurrency(item.revenue)}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-slate-400">
                            {item.cost > 0 ? formatCurrency(item.cost) : '—'}
                          </td>
                          <td className={`py-3 px-4 font-mono font-black text-sm whitespace-nowrap ${
                            item.profit > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : item.profit < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-400'
                          }`}>
                            {item.profit > 0 ? '+' : ''}{formatCurrency(item.profit)}
                          </td>
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            {item.isInvoiceGroup ? (
                              <button
                                type="button"
                                onClick={() => setSelectedProfitGroup(item)}
                                title="عرض تفاصيل أصناف الفاتورة"
                                className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40 transition-colors"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-700">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* STREAM F: INBOUND SHIFTS (ورديات الوارد والعمولة له) */}
      {activeDailyStream === 'inbound' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowDownToLine className="w-5 h-5 text-blue-600 shrink-0" />
              <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                تقرير ورديات الوارد (له) المقفلة والجارية لهذا اليوم
              </h3>
            </div>
            {onNavigateToInbound && (
              <button
                onClick={onNavigateToInbound}
                className="btn-interactive flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300 text-xs font-bold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>حاسبة الوارد له</span>
              </button>
            )}
          </div>

          <div className="p-4 sm:p-6 space-y-4">
            {dayInboundShifts.length === 0 && !activeInboundShift ? (
              <div className="py-12 text-center text-slate-400">
                <ArrowDownToLine className="w-12 h-12 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-bold">لا توجد ورديات وارد مقفلة مسجلة في هذا اليوم</p>
              </div>
            ) : (
              dayInboundShifts.map((shift, idx) => (
                <div key={shift.id || idx} className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-black text-slate-900 dark:text-white">
                        وردية #{idx + 1} • {shift.startedAtTimeStr || '—'} إلى {shift.endedAtTimeStr || '—'}
                      </div>
                      <div className="text-xs text-slate-400">
                        {shift.items?.length || 0} عملية مسجلة
                      </div>
                    </div>

                    <div className="w-full sm:w-auto flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3">
                      <div className="text-right">
                        <div className="text-xs text-slate-400">الصافي بعد العمولة</div>
                        <div className="text-base font-black text-emerald-600 font-mono">
                          {formatCurrency(shift.amountAfterCommission)}
                        </div>
                      </div>
                      {canReopenAndMoveShifts && (
                        <button
                          type="button"
                          onClick={() => setMoveInboundShiftTarget(shift)}
                          className="btn-interactive inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-bold shadow-2xs"
                          title="نقل هذه الوردية بكامل بنودها إلى يوم آخر"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>نقل ليوم آخر</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleExportInboundShift(shift)}
                        className="btn-interactive p-2 rounded-xl bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 border border-slate-200 dark:border-slate-600 shadow-2xs"
                        title="تصدير شيت الوردية"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* STREAM G: TREASURY (حركات الخزينة ورأس المال) */}
      {activeDailyStream === 'treasury' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <h3 className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
                حركات الخزينة والسيولة ورأس المال في هذا اليوم ({filteredTreasuryMovements.length})
              </h3>
            </div>
            {canManageTreasury && (
              <button
                onClick={() => setActiveModal('adjustCapital')}
                className="btn-interactive flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
              >
                <span>+ حركة خزينة جديدة</span>
              </button>
            )}
          </div>

          {filteredTreasuryMovements.length === 0 ? (
            <div className="py-16 text-center px-4">
              <Building2 className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <h4 className="text-base font-bold text-slate-700 dark:text-slate-300">
                لا توجد حركات تسوية أو تحويلات خزينة مسجلة في هذا اليوم
              </h4>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTreasuryMovements.map(h => (
                <div key={h.id} className="p-4 sm:p-5 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900 dark:text-white text-sm">
                      {h.description || h.notes || `حركة: ${h.type}`}
                    </div>
                    <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                      <span>{h.date ? formatTimeArabic(h.date) : '—'}</span>
                      {renderActorBadge(h)}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className={`text-base font-black font-mono ${
                      h.type === 'deposit' ? 'text-emerald-600' : h.type === 'withdraw' ? 'text-rose-600' : 'text-slate-900 dark:text-white'
                    }`}>
                      {h.type === 'deposit' ? '+' : h.type === 'withdraw' ? '-' : ''} {formatCurrency(h.amount)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* STREAM H: AUDIT & CLOSING (جرد وإقفال اليومية) */}
      {activeDailyStream === 'audit' && (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-blue-600" />
                <span>بيانات ومحضر جرد وإقفال اليومية لتاريخ ({selectedDate})</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                مقارنة الرصيد الدفتري المسجل بالسيستم مع الجرد الفعلي لكاش الدرج والخطوط
              </p>
            </div>

            <button
              onClick={() => setActiveModal('dailyAudit')}
              className="btn-interactive flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/25"
            >
              <Moon className="w-4 h-4" />
              <span>{dayAudit ? 'تعديل بيانات الجرد' : 'إجراء الجرد والإقفال الآن'}</span>
            </button>
          </div>

          {dayAudit ? (
            <div className="space-y-6">
              {/* Result Banner */}
              <div className={`p-4 sm:p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                auditDiff === 0
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : auditDiff > 0
                  ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              }`}>
                <div>
                  <div className="text-sm sm:text-base font-black">
                    {auditDiff === 0 ? '✅ الجرد مطابق تماماً (لا يوجد عجز أو زيادة)' : auditDiff > 0 ? `🟡 يوجد فائض بقيمة +${auditDiff.toLocaleString()} ج.م` : `🔴 يوجد عجز بقيمة ${auditDiff.toLocaleString()} ج.م`}
                  </div>
                  <div className="text-xs mt-0.5 opacity-80">
                    تم الجرد بواسطة: {dayAudit.auditorName || 'المسؤول'} • التوقيت: {auditClosedAt ? formatDateTimeArabic(auditClosedAt) : '—'}
                  </div>
                </div>

                <div className="text-xl sm:text-2xl font-black font-mono">
                  {formatCurrency(auditActualTotal)}
                </div>
              </div>

              {/* Balances Breakdown */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <span className="text-xs text-slate-400 block mb-1">كاش الدرج الفعلي</span>
                  <div className="text-base font-black text-slate-900 dark:text-white font-mono">
                    {formatCurrency(dayAudit.actualBalances?.drawerCash || 0)}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <span className="text-xs text-slate-400 block mb-1">خطوط فودافون كاش</span>
                  <div className="text-base font-black text-red-600 font-mono">
                    {formatCurrency(dayAudit.actualBalances?.vodafoneCash || 0)}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <span className="text-xs text-slate-400 block mb-1">حسابات إنستاباي</span>
                  <div className="text-base font-black text-blue-600 font-mono">
                    {formatCurrency(dayAudit.actualBalances?.instapay || 0)}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <span className="text-xs text-slate-400 block mb-1">الحسابات البنكية</span>
                  <div className="text-base font-black text-emerald-600 font-mono">
                    {formatCurrency(dayAudit.actualBalances?.bankAccounts || 0)}
                  </div>
                </div>
              </div>

              {dayAudit.notes && (
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-bold block mb-0.5">ملاحظات الجرد:</span>
                  <span>{dayAudit.notes}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-slate-400 bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
              <FileCheck className="w-12 h-12 mx-auto mb-2 text-slate-300 dark:text-slate-600" />
              <h4 className="text-base font-bold text-slate-700 dark:text-slate-300 mb-1">
                لم يتم إقفال أو جرد هذا اليوم حتى الآن
              </h4>
              <p className="text-xs text-slate-400 max-w-sm mx-auto mb-4">
                يقوم الجرد بحساب الرصيد الدفتري المتوقع ومطابقته مع الكاش الفعلي في الدرج والخطوط لتسجيل أي عجز أو زيادة وتصفير أو بدء اليومية الجديدة.
              </p>
              <button
                onClick={() => setActiveModal('dailyAudit')}
                className="btn-interactive inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/25"
              >
                <Moon className="w-4 h-4" />
                <span>إجراء جرد نهاية اليومية الآن</span>
              </button>
            </div>
          )}
        </div>
      )}

      {shouldRenderProfitInvoiceModal && selectedProfitGroup && (() => {
        const inv = selectedProfitGroup.salesInvoice || {};
        const invNumber = inv.invoiceNumber || '—';
        const invTitle = inv.invoiceName ? `${inv.invoiceName} (${invNumber})` : invNumber;
        const groupedRows = selectedProfitGroup.groupedItems || [];
        return (
          <dialog
            ref={profitInvoiceDialogRef}
            onClick={(e) => {
              if (e.target === profitInvoiceDialogRef.current) setSelectedProfitGroup(null);
            }}
            aria-labelledby="daily-profit-invoice-title"
            dir="rtl"
            className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-3xl bg-white dark:bg-slate-900 rounded-2xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
          >
            <div className="flex flex-col max-h-[88vh]">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Receipt className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      تفاصيل أرباح فاتورة مبيعات
                    </p>
                    <h3 id="daily-profit-invoice-title" className="text-sm font-black text-slate-900 dark:text-white truncate">
                      {invTitle}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProfitGroup(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 text-xs">
                  <div>
                    <span className="text-slate-400 font-bold block">العميل</span>
                    <span className="font-black text-slate-900 dark:text-white">{selectedProfitGroup.party}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block">التاريخ والوقت</span>
                    <span className="font-black text-slate-900 dark:text-white">
                      {selectedProfitGroup.date ? formatDateTimeArabic(selectedProfitGroup.date) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block">طريقة السداد</span>
                    <span className="font-black text-slate-900 dark:text-white">
                      {inv.paymentMethod === 'split' && Array.isArray(inv.paymentSplits)
                        ? inv.paymentSplits.map((sp) => getPaymentMethodLabel(sp.method)).join(' + ')
                        : getPaymentMethodLabel(inv.paymentMethod || 'cash')}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block">القائم بالحركة</span>
                    <span className="font-black text-slate-900 dark:text-white">{inv.performedBy || 'صاحب المحل'}</span>
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-black border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2.5 px-3 text-center w-8">#</th>
                          <th className="py-2.5 px-3">الصنف</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">الكمية</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">قيمة البيع</th>
                          <th className="py-2.5 px-3 text-center whitespace-nowrap">التكلفة</th>
                          <th className="py-2.5 px-3 text-left whitespace-nowrap">صافي الربح</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {groupedRows.map((row, idx) => (
                          <tr key={row.id || idx} className="font-bold text-slate-800 dark:text-slate-200">
                            <td className="py-2 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                            <td className="py-2 px-3">
                              {row.raw?.productName || row.title}
                              {row.raw?.variantColor && (
                                <span className="text-slate-400 font-normal mr-1">({row.raw.variantColor})</span>
                              )}
                            </td>
                            <td className="py-2 px-3 text-center font-mono">{Number(row.raw?.quantity) || 1}</td>
                            <td className="py-2 px-3 text-center font-mono whitespace-nowrap">{formatCurrency(row.revenue)}</td>
                            <td className="py-2 px-3 text-center font-mono text-slate-500 whitespace-nowrap">
                              {row.cost > 0 ? formatCurrency(row.cost) : '—'}
                            </td>
                            <td className={`py-2 px-3 font-mono text-left font-black whitespace-nowrap ${
                              row.profit > 0 ? 'text-emerald-600 dark:text-emerald-400' : row.profit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400'
                            }`}>
                              {row.profit > 0 ? '+' : ''}{formatCurrency(row.profit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs border-t border-slate-200 dark:border-slate-800 pt-3">
                  {Number(inv.discount) > 0 && (
                    <>
                      <div className="flex justify-between font-bold text-slate-500">
                        <span>المجموع قبل الخصم</span>
                        <span className="font-mono">{formatCurrency(inv.subtotal)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-amber-600">
                        <span>الخصم</span>
                        <span className="font-mono">-{formatCurrency(inv.discount)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between font-bold text-slate-700 dark:text-slate-200">
                    <span>إجمالي البيع</span>
                    <span className="font-mono">{formatCurrency(selectedProfitGroup.revenue)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-500">
                    <span>إجمالي التكلفة</span>
                    <span className="font-mono">{formatCurrency(selectedProfitGroup.cost)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-slate-900 dark:text-white">صافي ربح الفاتورة</span>
                    <span className={`font-mono ${
                      selectedProfitGroup.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}>
                      {selectedProfitGroup.profit > 0 ? '+' : ''}{formatCurrency(selectedProfitGroup.profit)}
                    </span>
                  </div>
                  {Number(inv.remainingAmount) > 0 && (
                    <div className="flex justify-between font-black text-rose-600">
                      <span>المتبقي (آجل على العميل)</span>
                      <span className="font-mono">{formatCurrency(inv.remainingAmount)}</span>
                    </div>
                  )}
                  {inv.notes && (
                    <p className="text-slate-500 pt-1">ملاحظات: {inv.notes}</p>
                  )}
                </div>
              </div>

              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedProfitGroup(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition-colors"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </dialog>
        );
      })()}

      <MoveShiftDateModal
        isOpen={Boolean(moveInboundShiftTarget)}
        onClose={() => setMoveInboundShiftTarget(null)}
        kind="inbound"
        shiftTitle="يومية الوارد والعمولة"
        entityName="سجل اليوم — ورديات الوارد"
        currentBusinessDate={moveInboundShiftTarget?.businessDate || selectedDate || ''}
        currentBusinessDateLabel={moveInboundShiftTarget?.businessDateLabel || ''}
        detailsText={
          moveInboundShiftTarget
            ? `إجمالي الوارد: ${formatCurrency(moveInboundShiftTarget.totalAmount || 0)} (${moveInboundShiftTarget.items?.length || 0} بند) | الصافي بعد العمولة: ${formatCurrency(moveInboundShiftTarget.amountAfterCommission || 0)}`
            : ''
        }
        onConfirm={(targetDateKey) => {
          if (!moveInboundShiftTarget) return false;
          const moved = moveInboundArchivedShift?.(moveInboundShiftTarget.id, targetDateKey);
          if (moved && setSelectedDate) {
            setSelectedDate(targetDateKey);
          }
          return Boolean(moved);
        }}
      />

    </div>
  );
}
