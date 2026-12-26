import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useCash } from '../context/CashContext';
import { useDialogPresence, useOverlayPresence } from '../design-system';
import {
  formatCurrency,
  formatNumber,
  formatPhone,
  formatTimeArabic,
  formatDateArabic,
  getTodayString,
  getCurrentMonthKey,
  getLocalDateString,
  buildWhatsAppUrl,
  getPaymentMethodLabel,
  calculateMultiplierCommission
} from '../utils/formatters';
import InstantMasterPicker, { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import { ClientCommissionControl, useClientCommission } from './CommissionControl';
import DailyShiftButton from './DailyShiftButton';
import NumericInput from './NumericInput';
import CrossEntityDestinationPicker from './CrossEntityDestinationPicker';
import {
  computeSupplierAccounts,
  buildSupplierWhatsAppStatement,
  buildSupplierDailyShiftCloseSummary
} from '../utils/supplierAccounting';
import { getArchiveRecordTimestamp } from '../utils/purchaseClientCredit';
import {
  Truck,
  Search,
  Calendar,
  X,
  Eye,
  Copy,
  Check,
  Wallet,
  Clock,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Archive,
  History,
  FileSpreadsheet,
  MessageCircle,
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  Banknote,
  Smartphone,
  CreditCard,
  AlertCircle,
  ExternalLink,
  FileText
} from 'lucide-react';

export default function SupplierAccountsView({ embedded = false, onNavigateToSuppliers, onOpenSupplierDetails = null }) {
  const {
    suppliers = [],
    clients = [],
    purchases = [],
    treasury = {},
    shopWallets = [],
    instapayAccounts = [],
    instantBalanceAccounts = [],
    addSupplierPayment,
    recordSupplierPayment,
    deleteSupplierPayment,
    deleteSupplierTransfer,
    startSupplierDailyShift,
    closeSupplierDailyShift,
    showToast,
    askConfirm
  } = useCash();

  // Period filter & account type tabs mirroring ClientAccountsView
  const [timeRange, setTimeRange] = useState('all'); // 'all' | 'month' | 'today'
  const [accountTypeTab, setAccountTypeTab] = useState('دائن'); // 'دائن' (لهم مستحقات) | 'مدين' (لنا رصيد عندهم) | 'عادي' | 'أرشيف'
  const [searchQuery, setSearchQuery] = useState('');
  const [filterActiveOnly, setFilterActiveOnly] = useState(false);
  const [accountsPage, setAccountsPage] = useState(1);

  // Archive & Statement Sheet state
  const [selectedSupplierForStatement, setSelectedSupplierForStatement] = useState(null);
  const [statementTab, setStatementTab] = useState('steps'); // 'steps' | 'operations' | 'payments'
  const [statementPage, setStatementPage] = useState(1);
  const [archiveSearchQuery, setArchiveSearchQuery] = useState('');
  const [archivePage, setArchivePage] = useState(1);
  const [copiedId, setCopiedId] = useState(null);

  // Payment / Settlement Modal state
  const [payTarget, setPayTarget] = useState(null); // { accountItem }
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payWalletId, setPayWalletId] = useState('');
  const [payInstapayId, setPayInstapayId] = useState('');
  const [payInstantId, setPayInstantId] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payDestination, setPayDestination] = useState('shop'); // 'shop' | 'client' | 'supplier'
  const [payToClientId, setPayToClientId] = useState('');
  const [payToSupplierId, setPayToSupplierId] = useState('');
  const payCommission = useClientCommission('none', '0.995');
  const payDialogRef = useRef(null);
  const paySubmitLockRef = useRef(false);

  const shouldRenderPayModal = useDialogPresence(Boolean(payTarget), payDialogRef, {
    onRequestClose: () => setPayTarget(null)
  });

  const { shouldRender: shouldRenderStatement, isClosing: closingStatement } = useOverlayPresence(
    Boolean(selectedSupplierForStatement)
  );
  const lastStatementRef = useRef(null);
  if (selectedSupplierForStatement) {
    lastStatementRef.current = selectedSupplierForStatement;
  }
  const activeStatementAccount = selectedSupplierForStatement || (shouldRenderStatement ? lastStatementRef.current : null);

  const ITEMS_PER_PAGE = 10;
  const todayKey = getTodayString();
  const currentMonthKey = getCurrentMonthKey();

  useEffect(() => {
    setAccountsPage(1);
  }, [searchQuery, filterActiveOnly, accountTypeTab]);

  useEffect(() => {
    setArchivePage(1);
  }, [archiveSearchQuery]);

  // Unified supplier accounting metrics combining registered suppliers (transfers/payments) and purchases invoices
  const supplierAccountsData = useMemo(
    () => computeSupplierAccounts({ suppliers, purchases, timeRange, todayKey, currentMonthKey }),
    [suppliers, purchases, timeRange, todayKey, currentMonthKey]
  );

  const creditorSuppliers = useMemo(() => supplierAccountsData.filter(a => a.effectiveType === 'دائن'), [supplierAccountsData]);
  const debtorSuppliers = useMemo(() => supplierAccountsData.filter(a => a.effectiveType === 'مدين'), [supplierAccountsData]);
  const normalSuppliers = useMemo(() => supplierAccountsData.filter(a => a.effectiveType === 'عادي'), [supplierAccountsData]);

  const creditorTotal = useMemo(() => creditorSuppliers.reduce((s, i) => s + i.remainingCreditor, 0), [creditorSuppliers]);
  const debtorTotal = useMemo(() => debtorSuppliers.reduce((s, i) => s + i.debtorBalance, 0), [debtorSuppliers]);

  // Filtered active table rows
  const filteredAccounts = useMemo(() => {
    return supplierAccountsData.filter(item => {
      if (item.effectiveType !== accountTypeTab) return false;
      if (filterActiveOnly && item.netBalance === 0) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        item.supplier.name?.toLowerCase().includes(q) ||
        item.supplier.phone?.includes(q) ||
        item.supplier.whatsappPhone?.includes(q) ||
        item.supplier.notes?.toLowerCase().includes(q)
      );
    });
  }, [supplierAccountsData, accountTypeTab, filterActiveOnly, searchQuery]);

  const summaryTotals = useMemo(() => {
    return filteredAccounts.reduce(
      (acc, item) => {
        acc.totalOwed += item.periodOwed;
        acc.totalPaid += item.periodPaid;
        acc.totalRemaining += item.remainingCreditor;
        acc.totalDebtor += item.debtorBalance;
        return acc;
      },
      { totalOwed: 0, totalPaid: 0, totalRemaining: 0, totalDebtor: 0 }
    );
  }, [filteredAccounts]);

  const archiveSuppliers = useMemo(() => {
    const withActivity = supplierAccountsData.filter(item => item.chronologicalSteps.length > 0);
    withActivity.sort(
      (a, b) => getArchiveRecordTimestamp({ date: b.latestDate }) - getArchiveRecordTimestamp({ date: a.latestDate })
    );
    if (!archiveSearchQuery.trim()) return withActivity;
    const q = archiveSearchQuery.trim().toLowerCase();
    return withActivity.filter(
      item =>
        item.supplier.name?.toLowerCase().includes(q) ||
        item.supplier.phone?.includes(q) ||
        item.chronologicalSteps.some(s => (s.notes || '').toLowerCase().includes(q) || (s.label || '').toLowerCase().includes(q))
    );
  }, [supplierAccountsData, archiveSearchQuery]);

  // Pagination helpers
  const totalAccountsPages = Math.ceil(filteredAccounts.length / ITEMS_PER_PAGE) || 1;
  const safeAccountsPage = Math.min(Math.max(1, accountsPage), totalAccountsPages);
  const paginatedAccounts = useMemo(() => {
    const start = (safeAccountsPage - 1) * ITEMS_PER_PAGE;
    return filteredAccounts.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredAccounts, safeAccountsPage]);

  const totalArchivePages = Math.ceil(archiveSuppliers.length / ITEMS_PER_PAGE) || 1;
  const safeArchivePage = Math.min(Math.max(1, archivePage), totalArchivePages);
  const paginatedArchive = useMemo(() => {
    const start = (safeArchivePage - 1) * ITEMS_PER_PAGE;
    return archiveSuppliers.slice(start, start + ITEMS_PER_PAGE);
  }, [archiveSuppliers, safeArchivePage]);

  // Statement Drawer lists
  const activeStatementList = useMemo(() => {
    if (!activeStatementAccount) return [];
    if (statementTab === 'operations') return activeStatementAccount.operations || [];
    if (statementTab === 'payments') return activeStatementAccount.payments || [];
    return activeStatementAccount.chronologicalSteps || [];
  }, [activeStatementAccount, statementTab]);

  const totalStatementPages = Math.ceil(activeStatementList.length / ITEMS_PER_PAGE) || 1;
  const safeStatementPage = Math.min(Math.max(1, statementPage), totalStatementPages);
  const paginatedStatementList = useMemo(() => {
    const start = (safeStatementPage - 1) * ITEMS_PER_PAGE;
    return activeStatementList.slice(start, start + ITEMS_PER_PAGE);
  }, [activeStatementList, safeStatementPage]);

  const handleOpenStatement = (item) => {
    setSelectedSupplierForStatement(item);
    setStatementTab('steps');
    setStatementPage(1);
  };

  const handleOpenPayModal = (item) => {
    paySubmitLockRef.current = false;
    const isDebtor = item.effectiveType === 'مدين';
    setPayTarget(item);
    setPayAmount(
      isDebtor
        ? String(item.debtorBalance)
        : item.remainingCreditor > 0
        ? String(item.remainingCreditor)
        : ''
    );
    setPayMethod('cash');
    setPayWalletId(shopWallets[0]?.id || '');
    setPayInstapayId(instapayAccounts[0]?.id || '');
    setPayInstantId('');
    setPayNotes('');
    setPayDestination('shop');
    setPayToClientId('');
    setPayToSupplierId('');
    payCommission.reset('none', '0.995');
  };

  const handleSubmitPayment = (e) => {
    e.preventDefault();
    if (!payTarget || paySubmitLockRef.current) return;
    paySubmitLockRef.current = true;
    let didComplete = false;
    try {
      const rawAmt = Number(payAmount) || 0;
      if (rawAmt <= 0) {
        showToast('يرجى إدخال مبلغ صحيح أكبر من 0', 'error');
        return;
      }
      const isCrossEntity = !payTarget.isInvoiceOnly && payDestination !== 'shop';
      const isPayToClient = isCrossEntity && payDestination === 'client';
      const isPayToOtherSupplier = isCrossEntity && payDestination === 'supplier';
      if (isPayToClient && !payToClientId) {
        showToast('يرجى اختيار العميل المسدد له', 'error');
        return;
      }
      if (isPayToOtherSupplier && !payToSupplierId) {
        showToast('يرجى اختيار المورد المسدد له', 'error');
        return;
      }
      const isInstant = isInstantMethodKey(payMethod);
      if (!isCrossEntity && payMethod === 'vodafone_cash' && shopWallets.length > 0 && !payWalletId) {
        showToast('يرجى اختيار خط فودافون كاش لإتمام العملية', 'error');
        return;
      }
      if (!isCrossEntity && payMethod === 'instapay' && instapayAccounts.length > 0 && !payInstapayId) {
        showToast('يرجى اختيار حساب إنستاباي لإتمام العملية', 'error');
        return;
      }
      if (!isCrossEntity && isInstant && getMasterAccountsForProvider(instantBalanceAccounts, payMethod).length > 0 && !payInstantId) {
        showToast('يرجى اختيار حساب ماستر لإتمام العملية', 'error');
        return;
      }

      const payCommCalc = payMethod === 'vodafone_cash'
        ? calculateMultiplierCommission(rawAmt, payCommission.mode, payCommission.factor)
        : { finalAmount: rawAmt, commissionAmount: 0, effectiveMode: 'none' };
      const effectiveAmt = payMethod === 'vodafone_cash' && payCommission.mode !== 'none'
        ? payCommCalc.finalAmount
        : rawAmt;

      const isDebtorMode = payTarget.effectiveType === 'مدين';

      if (payTarget.isInvoiceOnly) {
        const targetInvoice = payTarget.openPurchases?.[0] || null;
        if (!targetInvoice) {
          showToast('لا توجد فواتير آجلة مفتوحة لهذا المورد، يمكنك إضافته من دليل الموردين لإدارة الدفعات الحرة.', 'warning');
          return;
        }
        const paidOk = recordSupplierPayment(targetInvoice.id, {
          amount: effectiveAmt,
          paymentMethod: payMethod,
          walletId: payMethod === 'vodafone_cash' ? payWalletId : null,
          instapayAccountId: payMethod === 'instapay' ? payInstapayId : null,
          instantBalanceAccountId: isInstant ? payInstantId : null,
          notes: payNotes.trim() || `سداد حساب المورد (${payTarget.supplier.name})`
        });
        if (!paidOk) return;
      } else {
        const nextNet = isCrossEntity
          ? payTarget.netBalance + effectiveAmt
          : isDebtorMode
          ? payTarget.netBalance + effectiveAmt
          : payTarget.netBalance - effectiveAmt;
        const result = addSupplierPayment(payTarget.supplier.id, {
          amount: effectiveAmt,
          rawAmount: rawAmt,
          paymentMethod: payMethod,
          shopWalletId: !isCrossEntity && payMethod === 'vodafone_cash' ? payWalletId : null,
          instapayAccountId: !isCrossEntity && payMethod === 'instapay' ? payInstapayId : null,
          instantBalanceAccountId: !isCrossEntity && isInstant ? payInstantId : null,
          commissionMode: payMethod === 'vodafone_cash' ? payCommCalc.effectiveMode : 'none',
          commissionAmt: payMethod === 'vodafone_cash' && payCommission.mode !== 'none' ? payCommCalc.commissionAmount : 0,
          isDebtorCollection: isDebtorMode,
          payToClientId: isPayToClient ? payToClientId : null,
          payToSupplierId: isPayToOtherSupplier ? payToSupplierId : null,
          notes: payNotes.trim()
        });
        if (!result) return;

        // Mirror ClientAccountsView: auto-switch tab when supplier transitions between دائن / مدين / عادي
        if (nextNet < 0) setAccountTypeTab('مدين');
        else if (nextNet > 0) setAccountTypeTab('دائن');
        else setAccountTypeTab('عادي');
      }
      didComplete = true;
      setPayTarget(null);
    } finally {
      if (!didComplete) paySubmitLockRef.current = false;
    }
  };

  const handleToggleSupplierDailyShift = (item, activeShift) => {
    const sup = item?.supplier || item;
    if (!sup?.id || item?.isInvoiceOnly) return;
    if (!activeShift) {
      startSupplierDailyShift?.(sup.id);
      return;
    }
    const closePayload = buildSupplierDailyShiftCloseSummary(item);
    if (!closePayload) return;
    askConfirm({
      title: 'تقفيل يومية المورد',
      message: closePayload.confirmMessage,
      confirmText: 'تأكيد تقفيل اليوم',
      cancelText: 'إلغاء',
      type: 'info',
      onConfirm: () => {
        closeSupplierDailyShift?.(sup.id, closePayload.summary);
      }
    });
  };

  const generateWhatsAppText = (item) => buildSupplierWhatsAppStatement(item, item?.currentDayKey);

  const handleOpenWhatsApp = (item) => {
    const targetPhone = item.supplier.whatsappPhone || item.supplier.phone;
    if (!targetPhone) {
      showToast(`لا يوجد رقم واتساب أو هاتف مسجل للمورد (${item.supplier.name})`, 'warning');
      return;
    }
    window.open(buildWhatsAppUrl(targetPhone, generateWhatsAppText(item)), '_blank');
  };

  const handleCopyStatement = (item) => {
    navigator.clipboard.writeText(generateWhatsAppText(item));
    setCopiedId(item.supplier.id);
    showToast(`تم نسخ كشف حساب المورد (${item.supplier.name})`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const renderPagination = (currentPage, totalPages, totalItems, onPageChange, label = 'مورد') => {
    if (totalItems <= ITEMS_PER_PAGE && totalPages <= 1) return null;
    const startItem = totalItems === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1;
    const endItem = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);
    return (
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-1 font-bold">
          <span>عرض</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">{startItem} - {endItem}</span>
          <span>من إجمالي</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">{totalItems}</span>
          <span>{label}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-750 disabled:opacity-30"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <span className="px-2 font-mono font-bold text-slate-700 dark:text-slate-200">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-750 disabled:opacity-30"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-view-fade">
      {/* 1. Header Banner (hidden title clutter when embedded inside PurchasesView if preferred, or concise header) */}
      {!embedded && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl p-4 sm:p-6 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-blue-700 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-600/25">
              <FileSpreadsheet className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-tight">
                حسابات الموردين
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                متابعة مستحقات الموردين (دائن) والأرصدة المدفوعة بالزيادة لصالح المحل (مدين) وسجل التسويات
              </p>
            </div>
          </div>

          {onNavigateToSuppliers && (
            <button
              type="button"
              onClick={onNavigateToSuppliers}
              className="btn-interactive inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors w-full sm:w-auto shrink-0"
            >
              <Truck className="w-4 h-4 text-blue-600 shrink-0" />
              <span>الانتقال إلى دليل الموردين</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* 2. KPI Cards (mirroring ClientAccountsView) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        {/* Card 1: Creditor Suppliers (مستحق للموردين) */}
        <div
          onClick={() => setAccountTypeTab('دائن')}
          className={`cursor-pointer p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col justify-between ${
            accountTypeTab === 'دائن'
              ? 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300 mb-1.5">
            <span className="truncate">دائنون (للموردين)</span>
            <TrendingDown className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 truncate" dir="ltr">
            {formatCurrency(creditorTotal)}
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-500 mt-1 block">
            {creditorSuppliers.length} مورد لهم مستحقات
          </span>
        </div>

        {/* Card 2: Debtor Suppliers (رصيد للمحل عند الموردين) */}
        <div
          onClick={() => setAccountTypeTab('مدين')}
          className={`cursor-pointer p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col justify-between ${
            accountTypeTab === 'مدين'
              ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-bold text-rose-700 dark:text-rose-300 mb-1.5">
            <span className="truncate">مدينون (لصالح المحل)</span>
            <TrendingUp className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-black font-mono text-rose-600 dark:text-rose-400 truncate" dir="ltr">
            {formatCurrency(debtorTotal)}
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-500 mt-1 block">
            {debtorSuppliers.length} مورد عليهم رصيد لنا
          </span>
        </div>

        {/* Card 3: Settled / Normal */}
        <div
          onClick={() => setAccountTypeTab('عادي')}
          className={`cursor-pointer p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col justify-between ${
            accountTypeTab === 'عادي'
              ? 'bg-blue-50/90 dark:bg-blue-950/35 border-blue-300 dark:border-blue-800 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-bold text-blue-700 dark:text-blue-300 mb-1.5">
            <span className="truncate">عاديون (خالص)</span>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-black font-mono text-blue-600 dark:text-blue-400">
            {normalSuppliers.length} مورد
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-500 mt-1 block">
            الحساب مصفّر (0 ج.م)
          </span>
        </div>

        {/* Card 4: Total Operations & Period Paid */}
        <div
          onClick={() => setAccountTypeTab('أرشيف')}
          className={`cursor-pointer p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col justify-between ${
            accountTypeTab === 'أرشيف'
              ? 'bg-slate-100 dark:bg-slate-800 border-slate-400 dark:border-slate-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400'
          }`}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
            <span className="truncate">الموردين والأرشيف</span>
            <Archive className="w-4 h-4 shrink-0" />
          </div>
          <div className="text-base sm:text-2xl font-black font-mono text-slate-900 dark:text-white">
            {supplierAccountsData.length} مورد
          </div>
          <span className="text-[10px] sm:text-[11px] text-slate-500 mt-1 block">
            {archiveSuppliers.length} مورد لهم حركات
          </span>
        </div>
      </div>

      {/* 3. Account Type Switcher + Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl w-full xl:w-auto">
          {[
            { id: 'دائن', label: `دائن (${creditorSuppliers.length})`, activeCls: 'bg-emerald-600 text-white shadow-sm' },
            { id: 'مدين', label: `مدين (${debtorSuppliers.length})`, activeCls: 'bg-rose-600 text-white shadow-sm' },
            { id: 'عادي', label: `عادي (${normalSuppliers.length})`, activeCls: 'bg-blue-600 text-white shadow-sm' },
            { id: 'أرشيف', label: `أرشيف الموردين (${archiveSuppliers.length})`, activeCls: 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAccountTypeTab(tab.id)}
              className={`px-3 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-black transition-all flex items-center justify-center whitespace-nowrap ${
                accountTypeTab === tab.id
                  ? tab.activeCls
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full xl:w-auto">
          {accountTypeTab !== 'أرشيف' && (
            <div className="grid grid-cols-3 sm:inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-bold w-full sm:w-auto">
              {[
                { key: 'all', label: 'الكل' },
                { key: 'month', label: 'الشهر' },
                { key: 'today', label: 'اليوم' }
              ].map(p => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setTimeRange(p.key)}
                  className={`px-2.5 py-1.5 sm:py-1 rounded-lg transition-all text-center ${
                    timeRange === p.key
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs font-black'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative min-w-0 w-full sm:w-56">
            <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث باسم المورد أو الرقم..."
              value={accountTypeTab === 'أرشيف' ? archiveSearchQuery : searchQuery}
              onChange={(e) => accountTypeTab === 'أرشيف' ? setArchiveSearchQuery(e.target.value) : setSearchQuery(e.target.value)}
              className="w-full pl-7 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/25"
            />
            {(accountTypeTab === 'أرشيف' ? archiveSearchQuery : searchQuery) && (
              <button
                type="button"
                onClick={() => accountTypeTab === 'أرشيف' ? setArchiveSearchQuery('') : setSearchQuery('')}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. Main Table (Either Archive OR دائن / مدين / عادي) */}
      {accountTypeTab === 'أرشيف' ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base flex items-center gap-2">
              <Archive className="w-5 h-5 text-blue-600" />
              <span>أرشيف حركات وتسويات حسابات الموردين</span>
            </h3>
            <span className="text-xs text-slate-500 font-bold">{archiveSuppliers.length} مورد</span>
          </div>

          {archiveSuppliers.length === 0 ? (
            <div className="py-16 text-center text-slate-400 text-sm">
              لا توجد حركات مسجلة للموردين حتى الآن.
            </div>
          ) : (
            <div>
              {/* Mobile Archive Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedArchive.map((item) => (
                  <div
                    key={item.supplier.id}
                    onClick={() => handleOpenStatement(item)}
                    className={`p-4 space-y-2.5 cursor-pointer border-r-4 ${
                      item.effectiveType === 'دائن'
                        ? 'border-r-emerald-500'
                        : item.effectiveType === 'مدين'
                        ? 'border-r-rose-500'
                        : 'border-r-blue-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-black text-sm text-slate-900 dark:text-white truncate">
                          {item.supplier.name}
                        </div>
                        <span className="text-[11px] text-slate-400 font-bold">
                          {item.chronologicalSteps.length} حركة {item.latestDate ? `• ${formatDateArabic(item.latestDate)}` : ''}
                        </span>
                      </div>
                      {item.effectiveType === 'عادي' ? (
                        <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 shrink-0">
                          خالص
                        </span>
                      ) : item.effectiveType === 'دائن' ? (
                        <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-mono shrink-0" dir="ltr">
                          دائن ({formatCurrency(item.remainingCreditor)})
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-mono shrink-0" dir="ltr">
                          مدين ({formatCurrency(item.debtorBalance)})
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                      <div>
                        <span className="text-[10px] text-slate-400 block">التوريد/الشحن</span>
                        <span className="font-mono font-black text-blue-700 dark:text-blue-300" dir="ltr">
                          {formatCurrency(item.allOwed)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">المسدد</span>
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                          {formatCurrency(item.allPaid)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-blue-600 dark:text-blue-400 pt-0.5">
                      <span>اضغط لعرض كشف الحساب التفصيلي</span>
                      <Eye className="w-3.5 h-3.5" />
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-right text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-xs font-black border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3.5 px-4 w-12 text-center">#</th>
                    <th className="py-3.5 px-4">المورد</th>
                    <th className="py-3.5 px-4 text-center">العمليات</th>
                    <th className="py-3.5 px-4">آخر حركة</th>
                    <th className="py-3.5 px-4 text-blue-700 dark:text-blue-300">إجمالي التوريد/الشحن</th>
                    <th className="py-3.5 px-4 text-emerald-700 dark:text-emerald-300">إجمالي المسدد</th>
                    <th className="py-3.5 px-4">الحالة الحالية</th>
                    <th className="py-3.5 px-4 text-center">كشف الحساب</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedArchive.map((item, idx) => {
                    const rowNum = (safeArchivePage - 1) * ITEMS_PER_PAGE + idx + 1;
                    return (
                      <tr
                        key={item.supplier.id}
                        onClick={() => handleOpenStatement(item)}
                        className={`cursor-pointer transition-colors border-r-4 ${
                          item.effectiveType === 'دائن'
                            ? 'border-r-emerald-500 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/20'
                            : item.effectiveType === 'مدين'
                            ? 'border-r-rose-500 hover:bg-rose-50/50 dark:hover:bg-rose-950/20'
                            : 'border-r-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/15'
                        }`}
                      >
                        <td className="py-3.5 px-4 text-center font-mono text-xs text-slate-400">{rowNum}</td>
                        <td className="py-3.5 px-4 font-black text-slate-900 dark:text-white">{item.supplier.name}</td>
                        <td className="py-3.5 px-4 text-center font-mono text-xs font-bold text-blue-700 dark:text-blue-300">
                          {item.chronologicalSteps.length} حركة
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {item.latestDate ? (
                            <>
                              <div className="font-bold text-slate-800 dark:text-slate-200">{formatDateArabic(item.latestDate)}</div>
                              <div className="text-[11px] text-slate-400 font-mono">{formatTimeArabic(item.latestDate)}</div>
                            </>
                          ) : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-black text-blue-700 dark:text-blue-300" dir="ltr">
                          {formatCurrency(item.allOwed)}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                          {formatCurrency(item.allPaid)}
                        </td>
                        <td className="py-3.5 px-4">
                          {item.effectiveType === 'عادي' ? (
                            <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
                              خالص (0 ج.م)
                            </span>
                          ) : item.effectiveType === 'دائن' ? (
                            <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-mono" dir="ltr">
                              دائن ({formatCurrency(item.remainingCreditor)})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg text-xs font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-mono" dir="ltr">
                              مدين ({formatCurrency(item.debtorBalance)})
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleOpenStatement(item)}
                            className="btn-interactive inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>عرض السجل</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
              {renderPagination(safeArchivePage, totalArchivePages, archiveSuppliers.length, setArchivePage, 'مورد بالأرشيف')}
            </div>
          )}
        </div>
      ) : (
        <div className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-sm overflow-hidden ${
          accountTypeTab === 'دائن'
            ? 'border-emerald-200 dark:border-emerald-900/60'
            : accountTypeTab === 'مدين'
            ? 'border-rose-200 dark:border-rose-900/60'
            : 'border-blue-200 dark:border-blue-900/60'
        }`}>
          <div className={`p-3.5 sm:p-5 border-b flex flex-wrap items-center justify-between gap-2 ${
            accountTypeTab === 'دائن'
              ? 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/50'
              : accountTypeTab === 'مدين'
              ? 'bg-rose-50/75 dark:bg-rose-950/25 border-rose-200 dark:border-rose-900/50'
              : 'bg-blue-50/75 dark:bg-blue-950/25 border-blue-200 dark:border-blue-900/50'
          }`}>
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              <div className={`w-2 h-6 sm:w-2.5 sm:h-7 rounded-full shrink-0 ${
                accountTypeTab === 'دائن'
                  ? 'bg-emerald-600'
                  : accountTypeTab === 'مدين'
                  ? 'bg-rose-600'
                  : 'bg-blue-600'
              }`} />
              <h3 className={`font-black text-sm sm:text-base ${
                accountTypeTab === 'دائن'
                  ? 'text-emerald-900 dark:text-emerald-200'
                  : accountTypeTab === 'مدين'
                  ? 'text-rose-900 dark:text-rose-200'
                  : 'text-blue-900 dark:text-blue-200'
              }`}>
                {accountTypeTab === 'دائن'
                  ? 'الموردون الدائنون (المستحق لهم على المحل)'
                  : accountTypeTab === 'مدين'
                  ? 'الموردون المدينون (رصيد مدفوع بالزيادة لصالح المحل)'
                  : 'الموردون العاديون (الحسابات الخالصة)'}
              </h3>
              <span className={`px-2.5 py-0.5 text-xs font-black rounded-full ${
                accountTypeTab === 'دائن'
                  ? 'bg-emerald-600 text-white'
                  : accountTypeTab === 'مدين'
                  ? 'bg-rose-600 text-white'
                  : 'bg-blue-600 text-white'
              }`}>
                {filteredAccounts.length} مورد
              </span>
            </div>
          </div>

          {filteredAccounts.length === 0 ? (
            <div className="py-16 text-center px-4 text-slate-400">
              <Truck className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                لا يوجد موردون في تبويب «{accountTypeTab}» حالياً
              </p>
            </div>
          ) : (
            <div>
              {/* Mobile & Tablet Accounts Cards (< lg) */}
              <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-4 md:p-4 divide-slate-100 dark:divide-slate-800">
                {paginatedAccounts.map((item) => (
                  <div
                    key={item.supplier.id}
                    className={`p-4 space-y-3 border-r-4 md:rounded-2xl md:border md:border-slate-200/90 dark:md:border-slate-800 md:bg-white dark:md:bg-slate-900 md:shadow-xs ${
                      item.effectiveType === 'دائن'
                        ? 'border-r-emerald-500'
                        : item.effectiveType === 'مدين'
                        ? 'border-r-rose-500'
                        : 'border-r-blue-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-9 h-9 rounded-xl text-white font-bold text-sm flex items-center justify-center shrink-0 ${
                          item.effectiveType === 'دائن'
                            ? 'bg-gradient-to-tr from-slate-900 to-emerald-900'
                            : item.effectiveType === 'مدين'
                            ? 'bg-gradient-to-tr from-slate-900 to-rose-900'
                            : 'bg-gradient-to-tr from-slate-800 to-blue-900'
                        }`}>
                          {item.supplier.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-black text-slate-900 dark:text-white text-sm truncate">
                              {item.supplier.name}
                            </span>
                            {!item.isInvoiceOnly && (
                              <DailyShiftButton
                                entity={item.supplier}
                                labelPrefix="يومية المورد"
                                onToggle={(_ent, activeShift) => handleToggleSupplierDailyShift(item, activeShift)}
                              />
                            )}
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                              item.effectiveType === 'دائن'
                                ? 'bg-emerald-600 text-white'
                                : item.effectiveType === 'مدين'
                                ? 'bg-rose-600 text-white'
                                : 'bg-blue-600 text-white'
                            }`}>
                              {item.effectiveType}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 block">
                            {item.operationsCount} عملية ({item.paymentsCount} سداد)
                          </span>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        {accountTypeTab === 'دائن' ? (
                          <span className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-300 block" dir="ltr">
                            {formatCurrency(item.remainingCreditor)}
                          </span>
                        ) : accountTypeTab === 'مدين' ? (
                          <span className="font-mono text-sm font-black text-rose-700 dark:text-rose-300 block" dir="ltr">
                            {formatCurrency(item.debtorBalance)}
                          </span>
                        ) : (
                          <span className="text-xs font-black text-blue-600">خالص (0 ج.م)</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                      <div>
                        <span className="text-[10px] text-slate-400 block">التوريد/الشحن</span>
                        <span className="font-mono font-black text-blue-700 dark:text-blue-300" dir="ltr">
                          {formatCurrency(item.periodOwed)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">المسدد للمورد</span>
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                          {formatCurrency(item.periodPaid)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenPayModal(item)}
                        className={`btn-interactive flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-white text-xs font-bold ${
                          item.effectiveType === 'دائن'
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : item.effectiveType === 'مدين'
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'bg-blue-600 hover:bg-blue-700'
                        }`}
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>{item.effectiveType === 'مدين' ? 'تحصيل' : item.effectiveType === 'دائن' ? 'سداد' : 'تسوية'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenStatement(item)}
                        className="btn-interactive px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>كشف</span>
                      </button>
                      {onOpenSupplierDetails && (
                        <button
                          type="button"
                          onClick={() => onOpenSupplierDetails(item.supplier.id)}
                          className="btn-interactive p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                          title="صفحة تفاصيل المورد واليوميات"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenWhatsApp(item)}
                        className="btn-interactive p-2 rounded-xl bg-emerald-600 text-white"
                        title="واتساب"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyStatement(item)}
                        className="btn-interactive p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400"
                        title="نسخ"
                      >
                        {copiedId === item.supplier.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-blue-600 dark:text-blue-400 pt-0.5">
                      <span>اضغط لعرض كشف الحساب التفصيلي</span>
                      <Eye className="w-3.5 h-3.5" />
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-xs font-black border-b border-slate-200 dark:border-slate-800">
                    <th className="py-3.5 px-4 w-12 text-center">#</th>
                    <th className="py-3.5 px-4 min-w-[180px]">المورد</th>
                    <th className="py-3.5 px-4 min-w-[130px] text-center">العمليات</th>
                    <th className="py-3.5 px-4 min-w-[150px] text-blue-700 dark:text-blue-300">إجمالي التوريد/الشحن</th>
                    <th className="py-3.5 px-4 min-w-[140px] text-emerald-700 dark:text-emerald-300">المسدد للمورد</th>
                    <th className={`py-3.5 px-4 min-w-[170px] ${
                      accountTypeTab === 'مدين'
                        ? 'text-rose-700 dark:text-rose-300 bg-rose-50/50 dark:bg-rose-950/20'
                        : accountTypeTab === 'دائن'
                        ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'text-blue-700 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/20'
                    }`}>
                      {accountTypeTab === 'دائن'
                        ? 'المتبقي المستحق للمورد'
                        : accountTypeTab === 'مدين'
                        ? 'الرصيد المستحق لنا'
                        : 'حالة الحساب'}
                    </th>
                    <th className="py-3.5 px-4 w-44 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedAccounts.map((item, index) => {
                    const rowNum = (safeAccountsPage - 1) * ITEMS_PER_PAGE + index + 1;
                    return (
                      <tr
                        key={item.supplier.id}
                        className={`transition-colors border-r-4 ${
                          item.effectiveType === 'دائن'
                            ? 'border-r-emerald-500 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/15'
                            : item.effectiveType === 'مدين'
                            ? 'border-r-rose-500 hover:bg-rose-50/40 dark:hover:bg-rose-950/15'
                            : 'border-r-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/15'
                        }`}
                      >
                        <td className="py-3.5 px-4 text-center font-mono text-xs text-slate-400">{rowNum}</td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className={`w-9 h-9 rounded-xl text-white font-bold text-sm flex items-center justify-center shrink-0 ${
                              item.effectiveType === 'دائن'
                                ? 'bg-gradient-to-tr from-slate-900 to-emerald-900'
                                : item.effectiveType === 'مدين'
                                ? 'bg-gradient-to-tr from-slate-900 to-rose-900'
                                : 'bg-gradient-to-tr from-slate-800 to-blue-900'
                            }`}>
                              {item.supplier.name.charAt(0)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-black text-slate-900 dark:text-white text-sm">
                                  {item.supplier.name}
                                </span>
                                {!item.isInvoiceOnly && (
                                  <DailyShiftButton
                                    entity={item.supplier}
                                    labelPrefix="يومية المورد"
                                    onToggle={(_ent, activeShift) => handleToggleSupplierDailyShift(item, activeShift)}
                                  />
                                )}
                                <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                  item.effectiveType === 'دائن'
                                    ? 'bg-emerald-600 text-white'
                                    : item.effectiveType === 'مدين'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-blue-600 text-white'
                                }`}>
                                  {item.effectiveType}
                                </span>
                              </div>
                              {(item.supplier.phone || item.supplier.whatsappPhone) && (
                                <span className="text-[11px] font-mono text-slate-500 block mt-0.5" dir="ltr">
                                  {formatPhone(item.supplier.phone || item.supplier.whatsappPhone)}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center text-xs font-bold text-slate-600 dark:text-slate-300">
                          {item.operationsCount} عملية ({item.paymentsCount} سداد)
                        </td>
                        <td className="py-3.5 px-4 font-mono text-base font-black text-blue-700 dark:text-blue-300" dir="ltr">
                          {formatCurrency(item.periodOwed)}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-base font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                          {formatCurrency(item.periodPaid)}
                        </td>
                        <td className={`py-3.5 px-4 font-mono ${
                          accountTypeTab === 'مدين'
                            ? 'bg-rose-50/40 dark:bg-rose-950/20'
                            : accountTypeTab === 'دائن'
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/20'
                            : 'bg-blue-50/30 dark:bg-blue-950/15'
                        }`}>
                          {accountTypeTab === 'دائن' ? (
                            <div>
                              <div className="text-lg font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                                {formatCurrency(item.remainingCreditor)}
                              </div>
                              <span className="text-[10px] text-slate-500 font-sans block">مستحق للمورد</span>
                            </div>
                          ) : accountTypeTab === 'مدين' ? (
                            <div>
                              <div className="text-lg font-black text-rose-700 dark:text-rose-300" dir="ltr">
                                {formatCurrency(item.debtorBalance)}
                              </div>
                              <span className="text-[10px] text-rose-700 dark:text-rose-400 font-sans block">رصيد لصالح المحل</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-black text-sm">
                              <CheckCircle2 className="w-4 h-4" />
                              <span>خالص (0 ج.م)</span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenPayModal(item)}
                              className={`btn-interactive flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-white text-xs font-bold shadow-xs ${
                                item.effectiveType === 'دائن'
                                  ? 'bg-emerald-600 hover:bg-emerald-700'
                                  : item.effectiveType === 'مدين'
                                  ? 'bg-rose-600 hover:bg-rose-700'
                                  : 'bg-blue-600 hover:bg-blue-700'
                              }`}
                              title={item.effectiveType === 'مدين' ? 'تحصيل الرصيد المستحق من المورد' : item.effectiveType === 'دائن' ? 'تسجيل دفعة سداد للمورد' : 'تسجيل حركة / دفعة تسوية'}
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              <span>{item.effectiveType === 'مدين' ? 'تحصيل' : item.effectiveType === 'دائن' ? 'سداد' : 'تسوية'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenStatement(item)}
                              className="btn-interactive p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300"
                              title="كشف حساب المورد"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {onOpenSupplierDetails && (
                              <button
                                type="button"
                                onClick={() => onOpenSupplierDetails(item.supplier.id)}
                                className="btn-interactive p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 text-blue-700 dark:text-blue-300"
                                title="صفحة تفاصيل المورد واليوميات"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenWhatsApp(item)}
                              className="btn-interactive p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                              title="واتساب"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyStatement(item)}
                              className="btn-interactive p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-600 dark:text-emerald-400"
                              title="نسخ كشف الحساب"
                            >
                              {copiedId === item.supplier.id ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-700 font-black">
                    <td className="py-3.5 px-4 text-center text-xs">∑</td>
                    <td className="py-3.5 px-4 text-sm">الإجمالي ({filteredAccounts.length} مورد)</td>
                    <td className="py-3.5 px-4 text-center text-xs text-slate-500">-</td>
                    <td className="py-3.5 px-4 font-mono text-base text-blue-700 dark:text-blue-300" dir="ltr">
                      {formatCurrency(summaryTotals.totalOwed)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-base text-emerald-600 dark:text-emerald-400" dir="ltr">
                      {formatCurrency(summaryTotals.totalPaid)}
                    </td>
                    <td className={`py-3.5 px-4 font-mono text-lg ${
                      accountTypeTab === 'دائن'
                        ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/25'
                        : accountTypeTab === 'مدين'
                        ? 'text-rose-700 dark:text-rose-300 bg-rose-50/60 dark:bg-rose-950/25'
                        : 'text-blue-700 dark:text-blue-300 bg-blue-50/60 dark:bg-blue-950/25'
                    }`} dir="ltr">
                      {accountTypeTab === 'دائن'
                        ? formatCurrency(summaryTotals.totalRemaining)
                        : accountTypeTab === 'مدين'
                        ? formatCurrency(summaryTotals.totalDebtor)
                        : '0 ج.م'}
                    </td>
                    <td className="py-3.5 px-4 text-center text-xs text-slate-400">-</td>
                  </tr>
                </tfoot>
              </table>
              </div>
              {renderPagination(safeAccountsPage, totalAccountsPages, filteredAccounts.length, setAccountsPage, 'مورد')}
            </div>
          )}
        </div>
      )}

      {/* 5. Right Sheet Statement Drawer */}
      {shouldRenderStatement && activeStatementAccount && typeof document !== 'undefined' && createPortal(
        <div data-modal-overlay="true" className="fixed inset-0 z-[9999] overflow-hidden" dir="rtl">
          <div
            className={`fixed inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity ${
              closingStatement ? 'animate-right-sheet-backdrop-out' : 'animate-right-sheet-backdrop'
            }`}
            onClick={() => setSelectedSupplierForStatement(null)}
          />
          <div className={`fixed top-0 bottom-0 right-0 z-10 h-full max-h-dvh w-full max-w-full sm:max-w-2xl md:max-w-3xl lg:max-w-5xl bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden rounded-none sm:rounded-l-3xl ${
            closingStatement ? 'animate-right-sheet-out' : 'animate-right-sheet'
          }`}>
            <div className={`p-3.5 sm:p-5 border-b flex items-start sm:items-center justify-between gap-2.5 ${
              activeStatementAccount.effectiveType === 'دائن'
                ? 'bg-emerald-50/75 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60'
                : activeStatementAccount.effectiveType === 'مدين'
                ? 'bg-rose-50/75 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60'
                : 'bg-blue-50/75 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/60'
            }`}>
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-2xl flex items-center justify-center font-bold text-white shadow-sm shrink-0 ${
                  activeStatementAccount.effectiveType === 'دائن'
                    ? 'bg-emerald-600'
                    : activeStatementAccount.effectiveType === 'مدين'
                    ? 'bg-rose-600'
                    : 'bg-blue-600'
                }`}>
                  <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h3 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white truncate">
                      كشف حساب المورد: {activeStatementAccount.supplier.name}
                    </h3>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                      activeStatementAccount.effectiveType === 'دائن'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : activeStatementAccount.effectiveType === 'مدين'
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                        : 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                    }`}>
                      {activeStatementAccount.effectiveType}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 leading-snug">تسلسل العمليات، التوريدات والتحويلات، وسجل المدفوعات</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSupplierForStatement(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 sm:p-6 space-y-4 flex-1 flex flex-col overflow-y-auto min-h-0">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                <div className="p-3 sm:p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60">
                  <span className="text-[10px] sm:text-[11px] font-bold text-blue-700 dark:text-blue-300 block">إجمالي التوريد والتحويل</span>
                  <strong className="font-mono text-sm sm:text-lg font-black text-blue-700 dark:text-blue-300" dir="ltr">
                    {formatCurrency(activeStatementAccount.allOwed)}
                  </strong>
                </div>
                <div className="p-3 sm:p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
                  <span className="text-[10px] sm:text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block">إجمالي المسدد</span>
                  <strong className="font-mono text-sm sm:text-lg font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                    {formatCurrency(activeStatementAccount.allPaid)}
                  </strong>
                </div>
                <div className={`col-span-2 sm:col-span-1 p-3 sm:p-3.5 rounded-2xl border flex sm:block items-center justify-between ${
                  activeStatementAccount.effectiveType === 'دائن'
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                    : activeStatementAccount.effectiveType === 'مدين'
                    ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-200'
                    : 'bg-blue-50/80 dark:bg-blue-950/40 border-blue-300 text-blue-800 dark:text-blue-200'
                }`}>
                  <span className="text-[10px] sm:text-[11px] font-bold block">
                    {activeStatementAccount.effectiveType === 'دائن'
                      ? 'المتبقي المستحق للمورد'
                      : activeStatementAccount.effectiveType === 'مدين'
                      ? 'رصيد لنا عند المورد'
                      : 'الحالة'}
                  </span>
                  <strong className="font-mono text-base sm:text-lg font-black" dir="ltr">
                    {activeStatementAccount.effectiveType === 'دائن'
                      ? formatCurrency(activeStatementAccount.remainingCreditor)
                      : activeStatementAccount.effectiveType === 'مدين'
                      ? formatCurrency(activeStatementAccount.debtorBalance)
                      : 'خالص (0 ج.م)'}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl text-xs font-bold shrink-0">
                {[
                  { id: 'steps', label: `تسلسل العمليات (${activeStatementAccount.chronologicalSteps.length})` },
                  { id: 'operations', label: `التوريدات والتحويلات (${activeStatementAccount.operations.length})` },
                  { id: 'payments', label: `المدفوعات (${activeStatementAccount.payments.length})` }
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => { setStatementTab(t.id); setStatementPage(1); }}
                    className={`flex-1 py-2 px-3 rounded-xl font-black transition-all ${
                      statementTab === t.id
                        ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="overflow-auto flex-1 border border-slate-200 dark:border-slate-800 rounded-2xl">
                <table className="w-full text-right text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-2.5 px-3 w-12 text-center">#</th>
                      <th className="py-2.5 px-3">التاريخ والوقت</th>
                      <th className="py-2.5 px-3">البيان</th>
                      <th className="py-2.5 px-3">المبلغ</th>
                      {statementTab === 'steps' && <th className="py-2.5 px-3">الرصيد بعد العملية</th>}
                      <th className="py-2.5 px-3">الملاحظات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedStatementList.length === 0 ? (
                      <tr>
                        <td colSpan={statementTab === 'steps' ? 6 : 5} className="py-10 text-center text-slate-400">
                          لا توجد حركات مسجلة في هذا القسم.
                        </td>
                      </tr>
                    ) : (
                      paginatedStatementList.map((row, idx) => (
                        <tr key={row.id || idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 text-center font-mono text-slate-400">
                            {row.stepNumber || ((safeStatementPage - 1) * ITEMS_PER_PAGE + idx + 1)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(row.date)}</div>
                            <div className="text-[10px] text-slate-400 font-mono">{row.time || formatTimeArabic(row.date)}</div>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-200">
                            {row.label || (row.isDebtorCollection ? 'تحصيل من المورد' : `سداد (${getPaymentMethodLabel(row.paymentMethod)})`)}
                          </td>
                          <td className={`py-2.5 px-3 font-mono font-black ${
                            row.isCreditIncrease === false && !row.isDebtorCollection
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-blue-700 dark:text-blue-300'
                          }`} dir="ltr">
                            {formatCurrency(row.amount)}
                          </td>
                          {statementTab === 'steps' && (
                            <td className="py-2.5 px-3 font-mono font-black" dir="ltr">
                              {row.balanceAfter > 0 ? (
                                <span className="text-emerald-600">دائن {formatCurrency(row.balanceAfter)}</span>
                              ) : row.balanceAfter < 0 ? (
                                <span className="text-rose-600">مدين {formatCurrency(Math.abs(row.balanceAfter))}</span>
                              ) : (
                                <span className="text-blue-600">خالص (0 ج.م)</span>
                              )}
                            </td>
                          )}
                          <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate" title={row.notes}>
                            {row.notes || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                {renderPagination(safeStatementPage, totalStatementPages, activeStatementList.length, setStatementPage, 'حركة')}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 6. Payment / Settlement Dialog */}
      {shouldRenderPayModal && payTarget && (
        <dialog
          ref={payDialogRef}
          onClick={(e) => e.target === payDialogRef.current && setPayTarget(null)}
          className="fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto z-50 w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
        >
          <div className={`p-5 bg-gradient-to-r text-white flex items-center justify-between ${
            payTarget.effectiveType === 'مدين'
              ? 'from-rose-600 to-rose-700'
              : payTarget.effectiveType === 'دائن'
              ? 'from-emerald-600 to-emerald-700'
              : 'from-blue-600 to-blue-700'
          }`}>
            <div>
              <h3 className="text-base sm:text-lg font-black">
                {payTarget.effectiveType === 'مدين'
                  ? `تحصيل رصيد من المورد: ${payTarget.supplier.name}`
                  : payTarget.effectiveType === 'دائن'
                  ? `سداد مستحقات المورد: ${payTarget.supplier.name}`
                  : `تسجيل دفعة / تسوية للمورد: ${payTarget.supplier.name}`}
              </h3>
              <p className={`text-xs mt-0.5 ${
                payTarget.effectiveType === 'مدين'
                  ? 'text-rose-100'
                  : payTarget.effectiveType === 'دائن'
                  ? 'text-emerald-100'
                  : 'text-blue-100'
              }`}>
                {payTarget.effectiveType === 'مدين'
                  ? `الرصيد المستحق لنا: ${formatCurrency(payTarget.debtorBalance)}`
                  : payTarget.effectiveType === 'دائن'
                  ? `المستحق للمورد: ${formatCurrency(payTarget.remainingCreditor)}`
                  : 'الحساب مصفر (0 ج.م)'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPayTarget(null)}
              className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmitPayment} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                المبلغ (ج.م) *
              </label>
              <NumericInput
                required
                autoFocus
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 text-lg font-black font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            {!payTarget.isInvoiceOnly && (
              <CrossEntityDestinationPicker
                destination={payDestination}
                onChangeDestination={(next) => {
                  setPayDestination(next);
                  if (next === 'shop') {
                    setPayToClientId('');
                    setPayToSupplierId('');
                  }
                }}
                title="جهة السداد / التحصيل"
                shopLabel={payTarget.effectiveType === 'مدين' ? 'تحصيل للمحل' : 'سداد من المحل'}
                clientLabel="المورد يسد لعميل"
                supplierLabel="المورد يسد لمورد آخر"
                clients={clients}
                suppliers={suppliers}
                excludeSupplierId={payTarget?.supplier?.id}
                selectedClientId={payToClientId}
                onSelectClientId={setPayToClientId}
                selectedSupplierId={payToSupplierId}
                onSelectSupplierId={setPayToSupplierId}
                effectiveAmount={Number(payAmount) || 0}
                clientBannerText="الفلوس مش هتدخل الخزينة: يُسجَّل للمورد أنه سدّ لعميل، ويصبح العميل مديناً بالمبلغ للمحل."
                supplierBannerText="الفلوس مش هتدخل الخزينة: يُسجَّل تسديد من هذا المورد إلى المورد المختار تلقائياً."
              />
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                {payDestination !== 'shop' ? 'طريقة الدفع المسجلة:' : 'وسيلة الدفع / التحصيل:'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
                {[
                  { key: 'cash', label: 'كاش الدرج', Icon: Banknote },
                  { key: 'vodafone_cash', label: 'فودافون كاش', Icon: Smartphone },
                  { key: 'instapay', label: 'إنستاباي', Icon: CreditCard },
                  { key: 'bank', label: 'تحويل بنكي', Icon: CreditCard }
                ].map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPayMethod(key)}
                    className={`p-2 rounded-xl border text-center transition-all ${
                      payMethod === key
                        ? 'bg-emerald-600 text-white border-emerald-600 font-black'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="w-4 h-4 mx-auto mb-1" />
                    <span className="text-[11px] block">{label}</span>
                  </button>
                ))}
              </div>
              <InstantMasterPicker
                paymentMethod={payMethod}
                onSelectMethod={(key, defId) => {
                  setPayMethod(key);
                  if (defId) setPayInstantId(defId);
                }}
                selectedAccountId={payInstantId}
                onSelectAccountId={setPayInstantId}
                accounts={instantBalanceAccounts}
                showMasterSelect={payDestination === 'shop' || Boolean(payTarget.isInvoiceOnly)}
                showBalances={payDestination === 'shop' || Boolean(payTarget.isInvoiceOnly)}
              />

              {(payDestination === 'shop' || payTarget.isInvoiceOnly) && payMethod === 'vodafone_cash' && shopWallets.length > 0 && (
                <div className="mt-2.5">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    اختر خط فودافون كاش المحل:
                  </label>
                  <select
                    value={payWalletId}
                    onChange={(e) => setPayWalletId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  >
                    {shopWallets.map(w => (
                      <option key={w.id} value={w.id}>
                        {w.label || w.phoneNumber} — الرصيد: {formatCurrency(w.balance)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(payDestination === 'shop' || payTarget.isInvoiceOnly) && payMethod === 'instapay' && instapayAccounts.length > 0 && (
                <div className="mt-2.5">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    اختر حساب إنستاباي:
                  </label>
                  <select
                    value={payInstapayId}
                    onChange={(e) => setPayInstapayId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  >
                    {instapayAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {acc.accountName} — الرصيد: {formatCurrency(acc.balance)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {payMethod === 'vodafone_cash' && (
              <ClientCommissionControl
                compact={false}
                allowNone
                baseAmount={Number(payAmount) || 0}
                commission={payCommission}
                summaryLabel={payTarget.effectiveType === 'مدين' ? 'المحصل' : 'المسدد'}
              />
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                ملاحظات (اختياري)
              </label>
              <input
                type="text"
                placeholder="مثال: تسوية حساب..."
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 text-xs font-bold text-slate-500">
                إلغاء
              </button>
              <button
                type="submit"
                className={`btn-interactive px-6 py-2.5 rounded-xl text-white text-xs sm:text-sm font-black shadow-md ${
                  payTarget.effectiveType === 'مدين'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : payTarget.effectiveType === 'دائن'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {payDestination === 'client'
                  ? 'تأكيد التسديد للعميل'
                  : payDestination === 'supplier'
                  ? 'تأكيد التسديد للمورد الآخر'
                  : payTarget.effectiveType === 'مدين'
                  ? 'تأكيد التحصيل'
                  : payTarget.effectiveType === 'دائن'
                  ? 'تأكيد السداد'
                  : 'تأكيد التسوية'}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
