import React, { useState, useMemo, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import { getInstantProvider } from '../utils/instantBalance';
import {
  formatCurrency,
  formatDateArabic,
  formatPhone,
  getTodayString,
  getLocalDateString,
  getPaymentMethodLabel,
  getPaginationItems
} from '../utils/formatters';
import {
  ShoppingBag,
  Package,
  Zap,
  Search,
  Clock,
  Download,
  Eye,
  Trash2,
  Building2,
  Table as TableIcon,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Coins,
  Smartphone,
  X,
  RotateCcw,
  ArrowUpRight
} from 'lucide-react';

const TYPE_FILTER_PILLS = [
  { id: 'all', label: 'الكل' },
  { id: 'phones_goods', label: 'هواتف وموبايلات' },
  { id: 'inventory_goods', label: 'بضاعة ومخزون' },
  { id: 'liquidity_all', label: 'شراء أرصدة' },
  { id: 'cash_liquidity', label: 'رصيد كاش' },
  { id: 'instant_liquidity', label: 'فوري / أوباي' },
  { id: 'instapay_liquidity', label: 'إنستاباي' },
  { id: 'general_expense', label: 'مصروفات' }
];

const PAYMENT_STATUS_BADGE = {
  paid: {
    label: 'خالص',
    cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60'
  },
  partial: {
    label: 'جزئي',
    cls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60'
  },
  unpaid: {
    label: 'آجل',
    cls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60'
  }
};

function getPurchaseDisplayMeta(purchase) {
  const type = purchase?.type;
  if (type === 'inventory_goods') {
    const firstItem = purchase.items?.[0]?.name || 'بند مخزون';
    const extraCount = (purchase.items?.length || 0) - 1;
    const isPhonesInvoice =
      purchase.goodsCategory === 'phones' ||
      (Array.isArray(purchase.items) && purchase.items.some((it) => it.category === 'phones'));
    return {
      label: isPhonesInvoice ? 'هواتف' : 'بضاعة',
      exportLabel: isPhonesInvoice ? 'شراء هواتف وموبايلات' : 'بضاعة مخزون',
      badgeCls: isPhonesInvoice
        ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200',
      iconBgCls: 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400',
      Icon: isPhonesInvoice ? Smartphone : Package,
      summary: extraCount > 0 ? `${firstItem} (+${extraCount})` : firstItem
    };
  }
  if (type === 'cash_liquidity') {
    return {
      label: 'رصيد كاش',
      exportLabel: 'شراء رصيد كاش',
      badgeCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
      iconBgCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
      Icon: Coins,
      summary: `${formatPhone(purchase.targetWalletPhone || '') || 'محفظة كاش'} (+${formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})`
    };
  }
  if (type === 'instant_liquidity') {
    const provLabel = getInstantProvider(purchase.instantProvider)?.label || 'فوري / أوباي';
    const accountLabel = purchase.targetInstantAccountLabel || purchase.targetInstantAccountPhone || '';
    return {
      label: provLabel,
      exportLabel: `شراء رصيد ${provLabel}`,
      badgeCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
      iconBgCls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400',
      Icon: Zap,
      summary: `${accountLabel ? `${accountLabel} ` : ''}(+${formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})`
    };
  }
  if (type === 'instapay_liquidity') {
    return {
      label: 'إنستاباي',
      exportLabel: 'شراء رصيد إنستاباي',
      badgeCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200',
      iconBgCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
      Icon: Smartphone,
      summary: `${purchase.targetInstapayAccountName || 'إنستاباي'} (+${formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})`
    };
  }
  return {
    label: 'مصروف عام',
    exportLabel: 'مصروف عام',
    badgeCls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300',
    iconBgCls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400',
    Icon: Zap,
    summary: purchase.items?.[0]?.name || purchase.notes || 'مصروف تشغيل'
  };
}

function getPaymentMethodDisplay(method) {
  if (method === 'credit') return 'آجل';
  if (method === 'partial') return 'سداد جزئي';
  return getPaymentMethodLabel(method);
}

export default function PurchasesView({ onNavigateToSuppliers }) {
  const {
    purchases = [],
    setActiveModal,
    setModalData,
    deletePurchase,
    todayPurchasesAmount,
    monthPurchasesAmount,
    totalSupplierDebt,
    generalExpensesTotal,
    cashLiquidityPurchasesTotal,
    instantLiquidityPurchasesTotal,
    instapayLiquidityPurchasesTotal,
    showToast,
    askConfirm
  } = useCash();

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [viewMode, setViewMode] = useState('table');
  const [currentPage, setCurrentPage] = useState(1);

  const ITEMS_PER_PAGE = 10;
  const todayStr = getTodayString();

  const summaryStats = useMemo(() => {
    let liquidityCount = 0;
    let expenseCount = 0;
    let unpaidCount = 0;

    for (const p of purchases) {
      if (p.type === 'cash_liquidity' || p.type === 'instant_liquidity' || p.type === 'instapay_liquidity') {
        liquidityCount += 1;
      } else if (p.type === 'general_expense') {
        expenseCount += 1;
      }
      if ((Number(p.remainingAmount) || 0) > 0 && !p.clientId && p.liquiditySourceType !== 'registered_client') {
        unpaidCount += 1;
      }
    }

    const totalLiquidityAmount =
      (Number(cashLiquidityPurchasesTotal) || 0) +
      (Number(instantLiquidityPurchasesTotal) || 0) +
      (Number(instapayLiquidityPurchasesTotal) || 0);

    return { liquidityCount, expenseCount, unpaidCount, totalLiquidityAmount };
  }, [purchases, cashLiquidityPurchasesTotal, instantLiquidityPurchasesTotal, instapayLiquidityPurchasesTotal]);

  const filteredPurchases = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const currentMonth = todayStr.slice(0, 7);
    const oneWeekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    return purchases.filter((p) => {
      if (query) {
        const invNum = (p.invoiceNumber || '').toLowerCase();
        const supName = (p.supplierName || '').toLowerCase();
        const notes = (p.notes || '').toLowerCase();
        const hasItem = (p.items || []).some((item) => (item.name || '').toLowerCase().includes(query));
        if (!invNum.includes(query) && !supName.includes(query) && !notes.includes(query) && !hasItem) {
          return false;
        }
      }

      if (typeFilter === 'phones_goods') {
        const isPhonesPurchase =
          p.type === 'inventory_goods' &&
          (p.goodsCategory === 'phones' || (p.items || []).some((it) => it.category === 'phones'));
        if (!isPhonesPurchase) return false;
      } else if (typeFilter === 'liquidity_all') {
        if (p.type !== 'cash_liquidity' && p.type !== 'instant_liquidity' && p.type !== 'instapay_liquidity') {
          return false;
        }
      } else if (typeFilter !== 'all' && p.type !== typeFilter) {
        return false;
      }

      if (statusFilter !== 'all') {
        if (statusFilter === 'debt') {
          if ((p.remainingAmount || 0) <= 0) return false;
        } else if (p.paymentStatus !== statusFilter) {
          return false;
        }
      }

      if (dateFilter !== 'all') {
        const pDateStr = p.date ? getLocalDateString(p.date) : '';
        if (dateFilter === 'today' && pDateStr !== todayStr) return false;
        if (dateFilter === 'month' && !pDateStr.startsWith(currentMonth)) return false;
        if (dateFilter === 'week' && new Date(p.date).getTime() < oneWeekAgo) return false;
      }

      return true;
    });
  }, [purchases, searchQuery, typeFilter, statusFilter, dateFilter, todayStr]);

  const totalPages = Math.ceil(filteredPurchases.length / ITEMS_PER_PAGE) || 1;
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedPurchases = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredPurchases.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredPurchases, currentPage]);

  const paginationItems = useMemo(
    () => getPaginationItems(currentPage, totalPages),
    [currentPage, totalPages]
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || typeFilter !== 'all' || statusFilter !== 'all' || dateFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setStatusFilter('all');
    setDateFilter('all');
    setCurrentPage(1);
  };

  const handleOpenDetails = (purchase) => {
    setModalData({ purchase });
    setActiveModal('purchaseDetails');
  };

  const handleSettleSupplier = (purchase) => {
    setModalData({ purchase });
    setActiveModal('supplierPayment');
  };

  const handleDelete = async (purchase) => {
    const confirmed = await askConfirm({
      title: 'تأكيد حذف الفاتورة',
      message: `هل أنت متأكد من حذف فاتورة "${purchase.invoiceNumber}" الخاصة بـ (${purchase.supplierName})؟`,
      details: 'سيتم حذف الفاتورة وعكس تأثيرها المالي على الخزينة والمورد والمخزون.',
      type: 'danger',
      confirmText: 'نعم، احذف الفاتورة',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      deletePurchase(purchase.id);
    }
  };

  const handleExportCSV = () => {
    if (filteredPurchases.length === 0) {
      showToast('لا توجد فواتير لتصديرها حالياً', 'info');
      return;
    }

    const headers = ['رقم الفاتورة', 'النوع', 'المورد', 'رقم الهاتف', 'التاريخ', 'إجمالي الفاتورة', 'المدفوع', 'المتبقي (الآجل)', 'طريقة الدفع', 'ملاحظات'];
    const rows = filteredPurchases.map((p) => {
      const meta = getPurchaseDisplayMeta(p);
      return [
        `"${p.invoiceNumber}"`,
        `"${meta.exportLabel}"`,
        `"${p.supplierName}"`,
        `"${p.supplierPhone || ''}"`,
        `"${p.date}"`,
        p.totalAmount,
        p.paidAmount,
        p.remainingAmount,
        `"${getPaymentMethodDisplay(p.paymentMethod)}"`,
        `"${(p.notes || '').replace(/"/g, '""')}"`
      ];
    });

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `elaasar-purchases-${todayStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير تقرير المشتريات بنجاح');
  };

  const renderPurchaseCard = (purchase) => {
    const meta = getPurchaseDisplayMeta(purchase);
    const IconComp = meta.Icon;
    const hasDebt = (purchase.remainingAmount || 0) > 0;
    const isClientCredited = purchase.liquiditySourceType === 'registered_client' || Boolean(purchase.clientId);
    const hasSupplierDebt = hasDebt && !isClientCredited;
    const statusBadge = PAYMENT_STATUS_BADGE[purchase.paymentStatus] || PAYMENT_STATUS_BADGE.unpaid;

    return (
      <div
        key={purchase.id}
        className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
      >
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`p-2 rounded-xl shrink-0 ${meta.iconBgCls}`}>
              <IconComp className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-xs font-black text-slate-900 dark:text-slate-100 truncate">
                  {purchase.invoiceNumber}
                </span>
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${meta.badgeCls}`}>
                  {meta.label}
                </span>
              </div>
              <span className="text-[11px] text-slate-400 block mt-0.5">
                {formatDateArabic(purchase.date)}
              </span>
            </div>
          </div>

          <span className={`px-2.5 py-0.5 text-[10px] font-black rounded-full shrink-0 ${statusBadge.cls}`}>
            {statusBadge.label}
          </span>
        </div>

        <div className="space-y-1">
          <div className="font-black text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{purchase.supplierName}</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {meta.summary}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-center text-xs">
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block">الإجمالي</span>
            <span className="font-black text-slate-900 dark:text-slate-100 font-mono block truncate" dir="ltr">
              {formatCurrency(purchase.totalAmount)}
            </span>
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block">المسدد</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono block truncate" dir="ltr">
              {formatCurrency(purchase.paidAmount)}
            </span>
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block">{isClientCredited ? 'بحساب العميل' : 'المتبقي'}</span>
            <span className={`font-black font-mono block truncate ${
              hasDebt
                ? (isClientCredited ? 'text-blue-600 dark:text-blue-400' : 'text-red-600 dark:text-red-400')
                : 'text-slate-400'
            }`} dir="ltr">
              {hasDebt ? formatCurrency(purchase.remainingAmount) : '0'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[11px] text-slate-400 truncate">
            {getPaymentMethodDisplay(purchase.paymentMethod)}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenDetails(purchase)}
              className="px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              التفاصيل
            </button>
            {hasSupplierDebt && (
              <button
                type="button"
                onClick={() => handleSettleSupplier(purchase)}
                className="px-2.5 py-1.5 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
              >
                سداد
              </button>
            )}
            <button
              type="button"
              onClick={() => handleDelete(purchase)}
              className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              title="حذف الفاتورة"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-5 animate-view-fade">
      {/* Header & Main Quick Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/40 shrink-0">
            <ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-slate-100">
                سجل المشتريات والمصروفات
              </h1>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                {purchases.length} فاتورة
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              تسجيل فواتير البضاعة، شراء الأرصدة، والمصروفات اليومية بسهولة
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setModalData({ type: 'inventory_goods', defaultCategory: 'accessories' });
              setActiveModal('addPurchase');
            }}
            className="btn-interactive flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-black shadow-xs transition-colors whitespace-nowrap"
          >
            <Package className="w-4 h-4 shrink-0" />
            <span>+ فاتورة بضاعة</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setModalData({ type: 'cash_liquidity' });
              setActiveModal('addCashLiquidity');
            }}
            className="btn-interactive flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-xs transition-colors whitespace-nowrap"
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>+ شراء أرصدة</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('addExpense')}
            className="btn-interactive flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-black transition-colors whitespace-nowrap"
          >
            <Zap className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
            <span>+ مصروف عام</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
            title="تصدير الفواتير الحالية كملف CSV"
          >
            <Download className="w-4 h-4 text-slate-500 shrink-0" />
            <span>تصدير</span>
          </button>
        </div>
      </div>

      {/* 4 Clean, Even KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">مشتريات الشهر</span>
            <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-slate-900 dark:text-slate-100" dir="ltr">
            {formatCurrency(monthPurchasesAmount)}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 flex items-center justify-between">
            <span>مشتريات اليوم</span>
            <span className="font-bold font-mono text-slate-700 dark:text-slate-300" dir="ltr">
              {formatCurrency(todayPurchasesAmount)}
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">شراء الأرصدة</span>
            <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">
            {formatCurrency(summaryStats.totalLiquidityAmount)}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 flex items-center justify-between">
            <span>كاش وفوري وإنستاباي</span>
            <span className="font-bold text-slate-700 dark:text-slate-300">{summaryStats.liquidityCount} حركة</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">المصروفات العامة</span>
            <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black font-mono text-slate-900 dark:text-slate-100" dir="ltr">
            {formatCurrency(generalExpensesTotal)}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 flex items-center justify-between">
            <span>مصاريف التشغيل</span>
            <span className="font-bold text-slate-700 dark:text-slate-300">{summaryStats.expenseCount} بند</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">آجل الموردين</span>
            <div className={`p-1.5 rounded-lg ${
              totalSupplierDebt > 0
                ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
            }`}>
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className={`text-lg sm:text-xl font-black font-mono ${
            totalSupplierDebt > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
          }`} dir="ltr">
            {formatCurrency(totalSupplierDebt)}
          </div>
          <div className="mt-1.5 text-[11px] text-slate-500 flex items-center justify-between gap-2">
            <span className="truncate">
              {summaryStats.unpaidCount > 0 ? `${summaryStats.unpaidCount} فاتورة آجلة` : 'لا توجد ديون آجلة'}
            </span>
            {onNavigateToSuppliers && (
              <button
                type="button"
                onClick={onNavigateToSuppliers}
                className="inline-flex items-center gap-0.5 font-bold text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 shrink-0 transition-colors"
              >
                <span>الموردون</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3">
        {/* Quick Type Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {TYPE_FILTER_PILLS.map((pill) => {
            const isActive = typeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setTypeFilter(pill.id);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* Search + Status + Date + View Toggle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
          <div className="sm:col-span-2 lg:col-span-5 relative">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="بحث باسم المورد، رقم الفاتورة، أو الصنف..."
              className="w-full pl-8 pr-9 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCurrentPage(1);
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                title="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="lg:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold text-slate-700 dark:text-slate-200"
            >
              <option value="all">كل حالات السداد</option>
              <option value="paid">خالص بالكامل</option>
              <option value="partial">مسدد جزئياً</option>
              <option value="unpaid">آجل بالكامل</option>
              <option value="debt">عليه متبقي فقط</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold text-slate-700 dark:text-slate-200"
            >
              <option value="all">كل الفترات</option>
              <option value="today">اليوم</option>
              <option value="week">آخر 7 أيام</option>
              <option value="month">هذا الشهر</option>
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-2 flex items-center justify-between lg:justify-end gap-2">
            <span className="text-[11px] font-bold text-slate-500">
              {filteredPurchases.length} فاتورة
            </span>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 transition-colors"
                title="إلغاء جميع الفلاتر"
              >
                <RotateCcw className="w-3 h-3" />
                <span>مسح</span>
              </button>
            )}

            <div className="hidden md:flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'table' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-500'
                }`}
                title="عرض جدول"
              >
                <TableIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-md transition-colors ${
                  viewMode === 'cards' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-500'
                }`}
                title="عرض بطاقات"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Invoices List / Empty State */}
      {filteredPurchases.length === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 space-y-2.5">
          <ShoppingBag className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
          <h3 className="text-sm sm:text-base font-black text-slate-700 dark:text-slate-300">
            {hasActiveFilters ? 'لا توجد فواتير مطابقة لخيارات البحث' : 'لا توجد مشتريات أو مصروفات مسجلة بعد'}
          </h3>
          <p className="text-xs text-slate-400">
            {hasActiveFilters
              ? 'جرّب تغيير كلمات البحث أو إعادة تعيين الفلاتر'
              : 'اضغط على "+ فاتورة بضاعة" أو "+ شراء أرصدة" لتسجيل أول حركة'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-black"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>عرض كل الفواتير</span>
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
            {paginatedPurchases.map(renderPurchaseCard)}
          </div>

          {/* Clean Desktop Table (md+) */}
          <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-black border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">الفاتورة والتاريخ</th>
                    <th className="py-3 px-4 whitespace-nowrap">المورد / الجهة</th>
                    <th className="py-3 px-4 whitespace-nowrap">النوع والتفاصيل</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">الإجمالي</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">المسدد</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">المتبقي</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {paginatedPurchases.map((purchase) => {
                    const meta = getPurchaseDisplayMeta(purchase);
                    const IconComp = meta.Icon;
                    const hasDebt = (purchase.remainingAmount || 0) > 0;
                    const isClientCredited = purchase.liquiditySourceType === 'registered_client' || Boolean(purchase.clientId);
                    const hasSupplierDebt = hasDebt && !isClientCredited;

                    return (
                      <tr
                        key={purchase.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className={`p-1.5 rounded-lg shrink-0 ${meta.iconBgCls}`}>
                              <IconComp className="w-3.5 h-3.5" />
                            </span>
                            <div>
                              <div className="font-mono font-black text-slate-900 dark:text-slate-100">
                                {purchase.invoiceNumber}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {formatDateArabic(purchase.date)}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[170px]">
                            {purchase.supplierName}
                          </div>
                          {purchase.supplierPhone && (
                            <span className="text-[10px] text-slate-400 font-mono" dir="ltr">
                              {formatPhone(purchase.supplierPhone)}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${meta.badgeCls}`}>
                              {meta.label}
                            </span>
                            <span className="text-slate-700 dark:text-slate-300 font-medium truncate max-w-[200px]" title={meta.summary}>
                              {meta.summary}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4 text-center font-mono font-black text-slate-900 dark:text-slate-100 whitespace-nowrap" dir="ltr">
                          {formatCurrency(purchase.totalAmount)}
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                            {formatCurrency(purchase.paidAmount)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {getPaymentMethodDisplay(purchase.paymentMethod)}
                          </div>
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {hasDebt ? (
                            <span className={`inline-block font-mono font-black px-2.5 py-0.5 rounded-lg ${
                              isClientCredited
                                ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40'
                                : 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40'
                            }`} dir="ltr">
                              {isClientCredited ? `حساب العميل: ${formatCurrency(purchase.remainingAmount)}` : formatCurrency(purchase.remainingAmount)}
                            </span>
                          ) : (
                            <span className="inline-block text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-lg">
                              خالص
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenDetails(purchase)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              title="عرض تفاصيل الفاتورة"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            {hasSupplierDebt && (
                              <button
                                type="button"
                                onClick={() => handleSettleSupplier(purchase)}
                                className="px-2.5 py-1 text-[11px] font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                                title="سداد دفعة من الآجل"
                              >
                                سداد
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDelete(purchase)}
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                              title="حذف الفاتورة"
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
            </div>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {paginatedPurchases.map(renderPurchaseCard)}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 text-xs">
          <span className="text-slate-500">
            صفحة <span className="font-black text-slate-800 dark:text-slate-200">{currentPage}</span> من {totalPages}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:pointer-events-none hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            {paginationItems.map((item) =>
              typeof item === 'number' ? (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCurrentPage(item)}
                  className={`min-w-[28px] h-7 px-2 rounded-lg font-mono font-bold transition-colors ${
                    currentPage === item
                      ? 'bg-red-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item}
                </button>
              ) : (
                <span key={item} className="px-1 text-slate-400">
                  ...
                </span>
              )
            )}

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:pointer-events-none hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
