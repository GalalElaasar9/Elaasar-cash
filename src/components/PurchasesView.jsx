import React, { useState, useMemo, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import { getPersistedNavValue, setPersistedNavValue } from '../utils/storage';
import { computeSupplierAccounts, buildSupplierTransfersFeed } from '../utils/supplierAccounting';
import { computePeriodProfitSummary, computeActiveInboundShiftFromSession } from '../utils/profitAnalytics';
import { getInstantProvider } from '../utils/instantBalance';
import { 
  formatCurrency, 
  formatDateArabic, 
  formatDateTimeArabic, 
  formatPhone, 
  cleanEgyptianPhone,
  getTodayString,
  getLocalDateString,
  getPaymentMethodLabel 
} from '../utils/formatters';
import { 
  ShoppingBag, 
  Package, 
  Zap, 
  Plus, 
  Search, 
  Filter, 
  Calendar, 
  CreditCard, 
  DollarSign, 
  Building2, 
  TrendingUp, 
  TrendingDown, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  Download, 
  Eye, 
  Trash2, 
  MessageSquare, 
  Phone, 
  Layers, 
  Table as TableIcon, 
  LayoutGrid, 
  ArrowDownToLine, 
  Wallet,
  Sparkles,
  PieChart,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Coins,
  Smartphone,
  Landmark
} from 'lucide-react';

export default function PurchasesView({ onNavigateToSuppliers }) {
  const { 
    purchases, 
    suppliers = [],
    transactions,
    inventory,
    inboundArchive = [],
    inboundSession = null,
    setActiveModal, 
    setModalData, 
    deletePurchase,
    todayPurchasesAmount,
    monthPurchasesAmount,
    totalPurchasesAmount,
    totalSupplierDebt,
    inventoryPurchasesTotal,
    generalExpensesTotal,
    cashLiquidityPurchasesTotal,
    instantLiquidityPurchasesTotal,
    instapayLiquidityPurchasesTotal,
    showToast,
    askConfirm
  } = useCash();

  // Active top-level subtab: 'invoices' | 'suppliers' | 'analytics'
  const [activeSubTab, setActiveSubTab] = useState(() =>
    getPersistedNavValue('elaasar_purchases_subtab', 'invoices', ['invoices', 'suppliers', 'analytics'])
  );
  const [supplierStatusFilter, setSupplierStatusFilter] = useState('all'); // 'all' | 'دائن' | 'مدين' | 'عادي'
  const [supplierTabSearch, setSupplierTabSearch] = useState('');
  const [transferSupplierFilter, setTransferSupplierFilter] = useState('all');
  const [transferSearch, setTransferSearch] = useState('');
  const [analyticsPeriod, setAnalyticsPeriod] = useState('today'); // 'today' | 'week' | 'month' | 'all'

  useEffect(() => {
    setPersistedNavValue('elaasar_purchases_subtab', activeSubTab);
  }, [activeSubTab]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'inventory_goods' | 'general_expense'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'paid' | 'partial' | 'unpaid'
  const [dateFilter, setDateFilter] = useState('all'); // 'all' | 'today' | 'week' | 'month'
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'cards'
  const [currentPage, setCurrentPage] = useState(1);

  const ITEMS_PER_PAGE = 8;
  const todayStr = getTodayString();

  // Filtered Purchases list
  const filteredPurchases = useMemo(() => {
    return (purchases || []).filter(p => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const invNum = (p.invoiceNumber || '').toLowerCase();
        const supName = (p.supplierName || '').toLowerCase();
        const notes = (p.notes || '').toLowerCase();
        const hasItem = (p.items || []).some(item => (item.name || '').toLowerCase().includes(query));

        if (!invNum.includes(query) && !supName.includes(query) && !notes.includes(query) && !hasItem) {
          return false;
        }
      }

      // 2. Type Filter
      if (typeFilter !== 'all' && p.type !== typeFilter) {
        return false;
      }

      // 3. Payment Status Filter
      if (statusFilter !== 'all') {
        if (statusFilter === 'paid' && p.paymentStatus !== 'paid') return false;
        if (statusFilter === 'partial' && p.paymentStatus !== 'partial') return false;
        if (statusFilter === 'unpaid' && p.paymentStatus !== 'unpaid') return false;
        if (statusFilter === 'debt' && (p.remainingAmount || 0) <= 0) return false;
      }

      // 4. Date Filter
      if (dateFilter !== 'all') {
        const pDateStr = p.date ? getLocalDateString(p.date) : '';
        if (dateFilter === 'today' && pDateStr !== todayStr) return false;
        if (dateFilter === 'month') {
          const currentMonth = todayStr.slice(0, 7);
          if (!pDateStr.startsWith(currentMonth)) return false;
        }
        if (dateFilter === 'week') {
          const pTime = new Date(p.date).getTime();
          const oneWeekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
          if (pTime < oneWeekAgo) return false;
        }
      }

      return true;
    });
  }, [purchases, searchQuery, typeFilter, statusFilter, dateFilter, todayStr]);

  // Pagination
  const totalPages = Math.ceil(filteredPurchases.length / ITEMS_PER_PAGE) || 1;
  const paginatedPurchases = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredPurchases.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredPurchases, currentPage]);

  // Aggregated Suppliers Directory & Status (دائن / مدين / عادي)
  const supplierStatuses = useMemo(
    () => computeSupplierAccounts({ suppliers, purchases }),
    [suppliers, purchases]
  );

  const filteredSupplierStatuses = useMemo(() => {
    const q = supplierTabSearch.trim().toLowerCase();
    return supplierStatuses.filter(item => {
      if (supplierStatusFilter !== 'all' && item.effectiveType !== supplierStatusFilter) return false;
      if (!q) return true;
      return (
        item.supplier.name?.toLowerCase().includes(q) ||
        item.supplier.phone?.includes(q) ||
        item.supplier.whatsappPhone?.includes(q)
      );
    });
  }, [supplierStatuses, supplierStatusFilter, supplierTabSearch]);

  const supplierTransfersFeed = useMemo(
    () => buildSupplierTransfersFeed(suppliers),
    [suppliers]
  );

  const filteredSupplierTransfers = useMemo(() => {
    const q = transferSearch.trim().toLowerCase();
    return supplierTransfersFeed.filter(tr => {
      if (transferSupplierFilter !== 'all' && tr.supplierId !== transferSupplierFilter) return false;
      if (!q) return true;
      return (
        tr.supplierName?.toLowerCase().includes(q) ||
        tr.recipientName?.toLowerCase().includes(q) ||
        tr.recipientPhone?.includes(q) ||
        tr.transactionCode?.toLowerCase().includes(q) ||
        tr.notes?.toLowerCase().includes(q)
      );
    });
  }, [supplierTransfersFeed, transferSupplierFilter, transferSearch]);

  // Net Profit & Analytics Calculations (Unified across all 5 income streams minus operating expenses)
  const analyticsData = useMemo(() => {
    const activeShift = computeActiveInboundShiftFromSession(inboundSession);
    const profitSummary = computePeriodProfitSummary({
      transactions,
      purchases,
      suppliers,
      inventory,
      closedShifts: inboundArchive,
      activeShift,
      period: analyticsPeriod,
      targetDate: todayStr
    });

    const expenseByCategory = {};
    profitSummary.periodPurchases
      .filter(p => p.type === 'general_expense')
      .forEach(p => {
        const cat = p.expenseCategory || 'other';
        expenseByCategory[cat] = (expenseByCategory[cat] || 0) + (Number(p.totalAmount) || 0);
      });

    return {
      totalSalesRevenue: profitSummary.totalSalesRevenue,
      totalSalesCost: profitSummary.totalSalesCost,
      grossProductProfit: profitSummary.totalSalesProfit,
      transferFees: profitSummary.totalTransfersFees,
      supplierTransferProfit: profitSummary.totalSupplierTransferProfit,
      liquidityMargin: profitSummary.totalLiquidityMargin,
      inboundProfit: profitSummary.totalInboundProfit,
      storeExpenses: profitSummary.totalGeneralExpenses,
      grossProfit: profitSummary.grossDailyProfit,
      netProfit: profitSummary.netDailyProfit,
      expenseByCategory
    };
  }, [transactions, purchases, suppliers, inventory, inboundArchive, inboundSession, analyticsPeriod, todayStr]);

  // Actions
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
    const rows = filteredPurchases.map(p => [
      `"${p.invoiceNumber}"`,
      `"${p.type === 'inventory_goods' ? 'بضاعة مخزون' : p.type === 'cash_liquidity' ? 'شراء رصيد كاش' : p.type === 'instant_liquidity' ? `شراء رصيد ${getInstantProvider(p.instantProvider)?.label || 'فوري/أوباي/مصاري'}` : p.type === 'instapay_liquidity' ? 'شراء رصيد إنستاباي' : 'مصروف عام'}"`,
      `"${p.supplierName}"`,
      `"${p.supplierPhone || ''}"`,
      `"${p.date}"`,
      p.totalAmount,
      p.paidAmount,
      p.remainingAmount,
      p.paymentMethod === 'credit' ? '"آجل"' : p.paymentMethod === 'partial' ? '"جزئي"' : `"${getPaymentMethodLabel(p.paymentMethod)}"`,
      `"${(p.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `elaasar-purchases-${todayStr}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير تقرير المشتريات والمصروفات بنجاح!');
  };

  const renderPurchaseCard = (purchase) => {
    const isGoods = purchase.type === 'inventory_goods';
    const isLiquidity = purchase.type === 'cash_liquidity';
    const isInstantLiquidity = purchase.type === 'instant_liquidity';
    const isInstapayLiquidity = purchase.type === 'instapay_liquidity';
    const instantProvLabel = isInstantLiquidity
      ? (getInstantProvider(purchase.instantProvider)?.label || 'فوري/أوباي/مصاري')
      : '';
    const hasDebt = (purchase.remainingAmount || 0) > 0;

    return (
      <div
        key={purchase.id}
        className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-3 relative group hover:border-red-300 dark:hover:border-red-900/50 transition-all"
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            {isGoods ? (
              <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600">
                <Package className="w-4 h-4" />
              </div>
            ) : isLiquidity ? (
              <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600">
                <Coins className="w-4 h-4" />
              </div>
            ) : isInstantLiquidity ? (
              <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600">
                <Zap className="w-4 h-4" />
              </div>
            ) : isInstapayLiquidity ? (
              <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600">
                <Smartphone className="w-4 h-4" />
              </div>
            ) : (
              <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600">
                <Zap className="w-4 h-4" />
              </div>
            )}
            <div>
              <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-200 block">
                {purchase.invoiceNumber}
              </span>
              <span className="text-[10px] text-slate-400">
                {formatDateArabic(purchase.date)}
              </span>
            </div>
          </div>

          <span className={`px-2 py-0.5 text-[10px] font-black rounded-full ${
            purchase.paymentStatus === 'paid'
              ? 'bg-emerald-100 text-emerald-700'
              : purchase.paymentStatus === 'partial'
              ? 'bg-blue-100 text-blue-700'
              : 'bg-amber-100 text-amber-700'
          }`}>
            {purchase.paymentStatus === 'paid' ? 'خالص' : purchase.paymentStatus === 'partial' ? 'جزئي' : 'آجل'}
          </span>
        </div>

        <div>
          <div className="font-black text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{purchase.supplierName}</span>
          </div>
          <p className="text-xs text-slate-500 mt-1 truncate">
            {isLiquidity ? (
              <span className="text-amber-700 dark:text-amber-300 font-bold">
                شحن خط: {formatPhone(purchase.targetWalletPhone || '')} (+{formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})
              </span>
            ) : isInstantLiquidity ? (
              <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                شحن {instantProvLabel}: {purchase.targetInstantAccountLabel || purchase.targetInstantAccountPhone || ''} (+{formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})
              </span>
            ) : isInstapayLiquidity ? (
              <span className="text-blue-700 dark:text-blue-300 font-bold">
                شحن إنستاباي: {purchase.targetInstapayAccountName || 'إنستاباي'} (+{formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})
              </span>
            ) : (
              <>
                {purchase.items?.[0]?.name || 'بند عام'}
                {purchase.items?.length > 1 && ` (+${purchase.items.length - 1} أصناف إضافية)`}
              </>
            )}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-center text-[11px] sm:text-xs">
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block">الإجمالي:</span>
            <span className="font-bold text-slate-900 dark:text-slate-100 font-mono break-words block" dir="ltr">{formatCurrency(purchase.totalAmount)}</span>
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block">المسدد:</span>
            <span className="font-bold text-emerald-600 font-mono break-words block" dir="ltr">{formatCurrency(purchase.paidAmount)}</span>
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 block">المتبقي:</span>
            <span className={`font-black font-mono break-words block ${hasDebt ? 'text-red-600' : 'text-slate-400'}`} dir="ltr">
              {hasDebt ? formatCurrency(purchase.remainingAmount) : '0'}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[10px] text-slate-400">
            وسيلة الدفع: {
              purchase.paymentMethod === 'credit' ? 'آجل' :
              purchase.paymentMethod === 'partial' ? 'جزئي' :
              getPaymentMethodLabel(purchase.paymentMethod)
            }
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleOpenDetails(purchase)}
              className="px-2.5 py-1 text-xs font-bold text-red-600 bg-red-50 dark:bg-red-950/40 rounded-lg hover:bg-red-100"
            >
              التفاصيل
            </button>
            {hasDebt && (
              <button
                type="button"
                onClick={() => handleSettleSupplier(purchase)}
                className="px-2.5 py-1 text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg hover:bg-emerald-100"
              >
                سداد
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-view-fade">
      
      {/* 1. Header Bar with Quick Action Buttons */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5 sm:gap-4 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm">
        <div className="min-w-0">
          <div className="flex items-start sm:items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-red-600 to-rose-600 text-white shadow-md shadow-red-600/25 shrink-0">
              <ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2">
                <span>إدارة المشتريات والمصروفات والتوريدات</span>
                <span className="text-[11px] sm:text-xs px-2.5 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 font-bold shrink-0">
                  {purchases.length} فاتورة
                </span>
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                متابعة فواتير البضاعة، زيادة المخزون، حسابات الموردين والآجل، ومصروفات التشغيل
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full xl:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveModal('addPurchase')}
            className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white text-xs sm:text-sm font-black shadow-md shadow-red-600/25 transition-all whitespace-nowrap"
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
            className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white text-xs sm:text-sm font-black shadow-md shadow-amber-500/25 transition-all whitespace-nowrap"
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>+ شراء أرصدة</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('addExpense')}
            className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:from-amber-600 hover:to-rose-700 text-white text-xs sm:text-sm font-black shadow-md shadow-amber-500/20 transition-all whitespace-nowrap"
          >
            <Zap className="w-4 h-4 shrink-0" />
            <span>+ مصروف عام</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
            title="تصدير تقرير إكسيل / CSV"
          >
            <Download className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>تصدير تقرير</span>
          </button>
        </div>
      </div>

      {/* 2. KPI Summary Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-5 gap-2.5 sm:gap-4">
        
        {/* Card 1: Month Purchases */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              إجمالي مشتريات الشهر
            </span>
            <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100">
            {formatCurrency(monthPurchasesAmount)}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
            <span>مشتريات اليوم:</span>
            <span className="font-bold text-slate-800 dark:text-slate-200">{formatCurrency(todayPurchasesAmount)}</span>
          </div>
        </div>

        {/* Card 2: Cash, Instant & InstaPay Liquidity */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-amber-200/80 dark:border-amber-900/50 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              شراء أرصدة (كاش وفوري وإنستاباي)
            </span>
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
              <Coins className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-amber-600 dark:text-amber-400">
            {formatCurrency((cashLiquidityPurchasesTotal || 0) + (instantLiquidityPurchasesTotal || 0) + (instapayLiquidityPurchasesTotal || 0))}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between gap-1">
            <span>العمليات:</span>
            <span className="font-bold text-amber-600 truncate">
              {purchases.filter(p => p.type === 'cash_liquidity').length} كاش • {purchases.filter(p => p.type === 'instant_liquidity').length} فوري • {purchases.filter(p => p.type === 'instapay_liquidity').length} إنستاباي
            </span>
          </div>
        </div>

        {/* Card 3: Inventory Purchases (Capital invested in goods) */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              بضاعة المخزن
            </span>
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
              <Package className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-blue-600 dark:text-blue-400">
            {formatCurrency(inventoryPurchasesTotal)}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
            <span>إجمالي الأصناف:</span>
            <span className="font-bold text-slate-800 dark:text-slate-200">{inventory.length} صنف</span>
          </div>
        </div>

        {/* Card 4: Supplier Debts (الآجل المستحق على المحل) */}
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              ديون الموردين (الآجل)
            </span>
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className={`text-lg sm:text-xl font-black ${totalSupplierDebt > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}>
            {formatCurrency(totalSupplierDebt)}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
            <span>موردين لهم آجل:</span>
            <span className="font-bold text-amber-600">
              {supplierStatuses.filter(s => s.effectiveType === 'دائن').length} مورد
            </span>
          </div>
        </div>

        {/* Card 5: Operating Expenses */}
        <div className="col-span-2 md:col-span-1 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              المصروفات العامة
            </span>
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="text-lg sm:text-xl font-black text-rose-600 dark:text-rose-400">
            {formatCurrency(generalExpensesTotal)}
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex items-center justify-between">
            <span>مصاريف تشغيل:</span>
            <span className="font-bold text-slate-800 dark:text-slate-200">
              {purchases.filter(p => p.type === 'general_expense').length} حركة
            </span>
          </div>
        </div>

      </div>

      {/* 3. Sub-Tabs Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => { setActiveSubTab('invoices'); setCurrentPage(1); }}
          className={`py-2 px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 transition-all ${
            activeSubTab === 'invoices'
              ? 'bg-red-600 text-white shadow-md shadow-red-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ShoppingBag className="w-4 h-4 shrink-0" />
          <span>سجل فواتير المشتريات ({filteredPurchases.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('suppliers')}
          className={`py-2 px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 transition-all ${
            activeSubTab === 'suppliers'
              ? 'bg-red-600 text-white shadow-md shadow-red-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span>الموردون والتحويلات ({supplierStatuses.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('analytics')}
          className={`py-2 px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 transition-all ${
            activeSubTab === 'analytics'
              ? 'bg-red-600 text-white shadow-md shadow-red-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <PieChart className="w-4 h-4 shrink-0" />
          <span>تحليلات صافي الأرباح</span>
        </button>
      </div>

      {/* 4. Sub-Tab 1: Invoices List View */}
      {activeSubTab === 'invoices' && (
        <div className="space-y-4">
          
          {/* Filters Bar */}
          <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              
              {/* Search */}
              <div className="lg:col-span-4 relative">
                <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                  placeholder="بحث برقم الفاتورة، اسم المورد، الصنف..."
                  className="w-full pl-3 pr-9 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              {/* Type Filter */}
              <div className="lg:col-span-3">
                <select
                  value={typeFilter}
                  onChange={(e) => { setTypeFilter(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                >
                  <option value="all">جميع الأنواع (بضاعة، أرصدة ومصروفات)</option>
                  <option value="inventory_goods">بضاعة ومخزون فقط</option>
                  <option value="cash_liquidity">شراء رصيد فودافون كاش ومحافظ</option>
                  <option value="instant_liquidity">شراء رصيد أوباي / مصاري / فوري</option>
                  <option value="instapay_liquidity">شراء رصيد إنستاباي (InstaPay)</option>
                  <option value="general_expense">مشتريات ومصروفات عامة</option>
                </select>
              </div>

              {/* Status Filter */}
              <div className="lg:col-span-3">
                <select
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                >
                  <option value="all">جميع حالات السداد</option>
                  <option value="paid">مسدد بالكامل</option>
                  <option value="partial">مسدد جزئياً</option>
                  <option value="unpaid">آجل بالكامل</option>
                  <option value="debt">به متبقي آجل فقط</option>
                </select>
              </div>

              {/* Date Filter */}
              <div className="lg:col-span-2">
                <select
                  value={dateFilter}
                  onChange={(e) => { setDateFilter(e.target.value); setCurrentPage(1); }}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                >
                  <option value="all">كل الفترات</option>
                  <option value="today">اليوم</option>
                  <option value="week">آخر 7 أيام</option>
                  <option value="month">هذا الشهر</option>
                </select>
              </div>

            </div>

            {/* View Mode Toggle & Counter */}
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-xs">
              <span className="text-slate-500 text-[11px]">
                تم العثور على <span className="font-bold text-slate-800 dark:text-slate-200">{filteredPurchases.length}</span> فاتورة
              </span>

              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`p-1 rounded-md transition-colors ${
                    viewMode === 'table' ? 'bg-white dark:bg-slate-700 text-red-600 shadow-xs' : 'text-slate-500'
                  }`}
                  title="عرض جدول"
                >
                  <TableIcon className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`p-1 rounded-md transition-colors ${
                    viewMode === 'cards' ? 'bg-white dark:bg-slate-700 text-red-600 shadow-xs' : 'text-slate-500'
                  }`}
                  title="عرض بطاقات"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Invoices Content */}
          {filteredPurchases.length === 0 ? (
            <div className="p-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800">
              <ShoppingBag className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
              <h3 className="text-base font-bold text-slate-700 dark:text-slate-300">
                لا توجد فواتير مطابقة لخيارات البحث أو الفلترة
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                اضغط على "+ فاتورة مشتريات بضاعة" أو "+ تسجيل مصروف عام" لإضافة أول فاتورة
              </p>
            </div>
          ) : viewMode === 'table' ? (
            <>
              {/* Mobile Cards fallback (< md) even when Table View is active */}
              <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
                {paginatedPurchases.map(renderPurchaseCard)}
              </div>

              {/* Desktop & Tablet Table View (md+) */}
              <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 font-black border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-3 px-3.5 whitespace-nowrap">الفاتورة / المرجع</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">المورد / الجهة</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">النوع والتاريخ</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">البنود والأصناف</th>
                      <th className="py-3 px-3.5 text-center whitespace-nowrap">إجمالي الفاتورة</th>
                      <th className="py-3 px-3.5 text-center whitespace-nowrap">المسدد</th>
                      <th className="py-3 px-3.5 text-center whitespace-nowrap">المتبقي (الآجل)</th>
                      <th className="py-3 px-3.5 text-center whitespace-nowrap">طريقة الدفع</th>
                      <th className="py-3 px-3.5 text-center whitespace-nowrap">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {paginatedPurchases.map((purchase) => {
                      const isGoods = purchase.type === 'inventory_goods';
                      const isLiquidity = purchase.type === 'cash_liquidity';
                      const isInstantLiquidity = purchase.type === 'instant_liquidity';
                      const isInstapayLiquidity = purchase.type === 'instapay_liquidity';
                      const instantProvLabel = isInstantLiquidity
                        ? (getInstantProvider(purchase.instantProvider)?.label || 'فوري/أوباي/مصاري')
                        : '';
                      const itemsCount = purchase.items?.length || 0;
                      const hasDebt = (purchase.remainingAmount || 0) > 0;

                      return (
                        <tr 
                          key={purchase.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          {/* Invoice Number */}
                          <td className="py-3 px-3.5 font-bold">
                            <div className="flex items-center gap-1.5">
                              {isGoods ? (
                                <Package className="w-4 h-4 text-red-500 shrink-0" />
                              ) : isLiquidity ? (
                                <Coins className="w-4 h-4 text-amber-500 shrink-0" />
                              ) : isInstantLiquidity ? (
                                <Zap className="w-4 h-4 text-emerald-500 shrink-0" />
                              ) : isInstapayLiquidity ? (
                                <Smartphone className="w-4 h-4 text-blue-500 shrink-0" />
                              ) : (
                                <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                              )}
                              <span className="font-mono text-slate-900 dark:text-slate-100">
                                {purchase.invoiceNumber}
                              </span>
                            </div>
                          </td>

                          {/* Supplier */}
                          <td className="py-3 px-3.5">
                            <div className="font-bold text-slate-900 dark:text-slate-100 truncate max-w-[160px]">
                              {purchase.supplierName}
                            </div>
                            {purchase.supplierPhone && (
                              <span className="text-[10px] text-slate-400 font-mono" dir="ltr">
                                {formatPhone(purchase.supplierPhone)}
                              </span>
                            )}
                          </td>

                          {/* Type & Date */}
                          <td className="py-3 px-3.5">
                            <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              isGoods 
                                ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400' 
                                : isLiquidity
                                ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                                : isInstantLiquidity
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                                : isInstapayLiquidity
                                ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800'
                                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                            }`}>
                              {isGoods ? 'بضاعة مخزون' : isLiquidity ? 'شراء رصيد كاش' : isInstantLiquidity ? `شراء رصيد ${instantProvLabel}` : isInstapayLiquidity ? 'شراء رصيد إنستاباي' : 'مصروف عام'}
                            </span>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {formatDateArabic(purchase.date)}
                            </div>
                          </td>

                          {/* Items Preview */}
                          <td className="py-3 px-3.5">
                            <div className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[180px]">
                              {isLiquidity ? (
                                <span className="text-amber-700 dark:text-amber-300">
                                  شحن خط: {formatPhone(purchase.targetWalletPhone || '')} (+{formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})
                                </span>
                              ) : isInstantLiquidity ? (
                                <span className="text-emerald-700 dark:text-emerald-300">
                                  شحن {instantProvLabel}: {purchase.targetInstantAccountLabel || purchase.targetInstantAccountPhone || ''} (+{formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})
                                </span>
                              ) : isInstapayLiquidity ? (
                                <span className="text-blue-700 dark:text-blue-300">
                                  شحن إنستاباي: {purchase.targetInstapayAccountName || 'إنستاباي'} (+{formatCurrency(purchase.purchasedCashAmount || purchase.totalAmount)})
                                </span>
                              ) : (
                                purchase.items?.[0]?.name || 'بند عام'
                              )}
                            </div>
                            {itemsCount > 1 && !isLiquidity && !isInstantLiquidity && !isInstapayLiquidity && (
                              <span className="text-[10px] text-red-600 dark:text-red-400 font-bold">
                                + {itemsCount - 1} أصناف إضافية
                              </span>
                            )}
                          </td>

                          {/* Total Amount */}
                          <td className="py-3 px-3.5 text-center font-black text-slate-900 dark:text-slate-100">
                            {formatCurrency(purchase.totalAmount)}
                          </td>

                          {/* Paid */}
                          <td className="py-3 px-3.5 text-center font-bold text-emerald-600">
                            {formatCurrency(purchase.paidAmount)}
                          </td>

                          {/* Remaining Debt */}
                          <td className="py-3 px-3.5 text-center font-black">
                            {hasDebt ? (
                              <span className="text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-2 py-0.5 rounded-md">
                                {formatCurrency(purchase.remainingAmount)}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-normal">خالص</span>
                            )}
                          </td>

                          {/* Payment Method Badge */}
                          <td className="py-3 px-3.5 text-center">
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
                              {
                                purchase.paymentMethod === 'credit' ? 'آجل' :
                                purchase.paymentMethod === 'partial' ? 'جزئي' :
                                getPaymentMethodLabel(purchase.paymentMethod)
                              }
                            </span>
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-3.5 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenDetails(purchase)}
                                className="p-1.5 text-slate-500 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                                title="عرض تفاصيل الفاتورة"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {hasDebt && (
                                <button
                                  type="button"
                                  onClick={() => handleSettleSupplier(purchase)}
                                  className="p-1.5 text-emerald-600 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-bold"
                                  title="سداد دفعة من الآجل"
                                >
                                  <CreditCard className="w-4 h-4" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleDelete(purchase)}
                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30"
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
            /* Cards View */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {paginatedPurchases.map(renderPurchaseCard)}
            </div>
          )}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between p-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs">
              <span className="text-slate-500">
                صفحة <span className="font-bold text-slate-800 dark:text-slate-200">{currentPage}</span> من {totalPages}
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:pointer-events-none hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:pointer-events-none hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

        </div>
      )}

      {/* 5. Sub-Tab 2: Focused Suppliers Summary (حالة كل مورد دائن/مدين + التحويلات من الموردين فقط) */}
      {activeSubTab === 'suppliers' && (
        <div className="space-y-6">
          {/* Quick Info Banner */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>حالة الموردين والتحويلات الواردة</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                عرض مختصر لحالة كل مورد (دائن / مدين / خالص) وسجل التحويلات من الموردين. للإدارة الكاملة افتح دليل الموردين.
              </p>
            </div>
            {onNavigateToSuppliers && (
              <button
                type="button"
                onClick={onNavigateToSuppliers}
                className="btn-interactive inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs shrink-0"
              >
                <span>فتح دليل الموردين الكامل</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Section A: حالة كل مورد (دائن / مدين / عادي) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                {[
                  { id: 'all', label: `الكل (${supplierStatuses.length})`, activeCls: 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900' },
                  { id: 'دائن', label: `دائن (${supplierStatuses.filter(s => s.effectiveType === 'دائن').length})`, activeCls: 'bg-emerald-600 text-white' },
                  { id: 'مدين', label: `مدين (${supplierStatuses.filter(s => s.effectiveType === 'مدين').length})`, activeCls: 'bg-rose-600 text-white' },
                  { id: 'عادي', label: `خالص (${supplierStatuses.filter(s => s.effectiveType === 'عادي').length})`, activeCls: 'bg-blue-600 text-white' }
                ].map(pill => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setSupplierStatusFilter(pill.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                      supplierStatusFilter === pill.id
                        ? `${pill.activeCls} shadow-2xs`
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-64">
                <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={supplierTabSearch}
                  onChange={(e) => setSupplierTabSearch(e.target.value)}
                  placeholder="بحث باسم المورد أو الرقم..."
                  className="w-full pl-3 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </div>
            </div>

            {filteredSupplierStatuses.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                لا يوجد موردون مطابقون حالياً.
              </div>
            ) : (
              <>
                {/* Mobile Cards (< md) */}
                <div className="md:hidden">
                  {filteredSupplierStatuses.map(item => (
                    <div
                      key={item.supplier.id}
                      className={`p-4 space-y-2.5 border-b-[3px] last:border-b-0 ${
                        item.effectiveType === 'دائن'
                          ? 'border-b-emerald-400/85 dark:border-b-emerald-700/75'
                          : item.effectiveType === 'مدين'
                          ? 'border-b-rose-400/85 dark:border-b-rose-700/75'
                          : 'border-b-blue-400/85 dark:border-b-blue-700/75'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-black text-sm text-slate-900 dark:text-white truncate">
                            {item.supplier.name}
                          </div>
                          {(item.supplier.phone || item.supplier.whatsappPhone) && (
                            <span className="text-[11px] font-mono text-slate-400 block" dir="ltr">
                              {formatPhone(item.supplier.phone || item.supplier.whatsappPhone)}
                            </span>
                          )}
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                          item.effectiveType === 'دائن'
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                            : item.effectiveType === 'مدين'
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                            : 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                        }`}>
                          {item.effectiveType === 'دائن'
                            ? `دائن: ${formatCurrency(item.remainingCreditor)}`
                            : item.effectiveType === 'مدين'
                            ? `مدين: ${formatCurrency(item.debtorBalance)}`
                            : 'خالص (0 ج.م)'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                        <div>
                          <span className="text-[10px] text-slate-400 block">التوريدات والتحويلات</span>
                          <span className="font-mono font-bold text-blue-700 dark:text-blue-300" dir="ltr">
                            {formatCurrency(item.allOwed)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">المسدد</span>
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                            {formatCurrency(item.allPaid)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop & Tablet Table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-3 px-4">#</th>
                        <th className="py-3 px-4">المورد</th>
                        <th className="py-3 px-4">إجمالي التوريدات/التحويلات</th>
                        <th className="py-3 px-4">إجمالي المسدد</th>
                        <th className="py-3 px-4">الحالة والرصيد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSupplierStatuses.map((item, idx) => (
                        <tr
                          key={item.supplier.id}
                          className={`border-r-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 ${
                            item.effectiveType === 'دائن'
                              ? 'border-r-emerald-500'
                              : item.effectiveType === 'مدين'
                              ? 'border-r-rose-500'
                              : 'border-r-blue-400'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-3 px-4">
                            <div className="font-black text-slate-900 dark:text-white text-sm">{item.supplier.name}</div>
                            {(item.supplier.phone || item.supplier.whatsappPhone) && (
                              <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                                {formatPhone(item.supplier.phone || item.supplier.whatsappPhone)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-blue-700 dark:text-blue-300" dir="ltr">
                            {formatCurrency(item.allOwed)}
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                            {formatCurrency(item.allPaid)}
                          </td>
                          <td className="py-3 px-4">
                            {item.effectiveType === 'دائن' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-black font-mono" dir="ltr">
                                <span>دائن ({formatCurrency(item.remainingCreditor)})</span>
                              </span>
                            ) : item.effectiveType === 'مدين' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-black font-mono" dir="ltr">
                                <span>مدين ({formatCurrency(item.debtorBalance)})</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-black">
                                خالص (0 ج.م)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Section B: التحويلات الخاصة من الموردين */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <ArrowDownToLine className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>التحويلات الواردة من الموردين ({filteredSupplierTransfers.length})</span>
                </h3>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={transferSupplierFilter}
                  onChange={(e) => setTransferSupplierFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100"
                >
                  <option value="all">كل الموردين</option>
                  {(suppliers || []).map(sup => (
                    <option key={sup.id} value={sup.id}>{sup.name}</option>
                  ))}
                </select>

                <div className="relative sm:w-56">
                  <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={transferSearch}
                    onChange={(e) => setTransferSearch(e.target.value)}
                    placeholder="بحث في التحويلات أو الكود..."
                    className="w-full pl-3 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                  />
                </div>
              </div>
            </div>

            {filteredSupplierTransfers.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                لا توجد تحويلات مسجلة من الموردين تطابق البحث.
              </div>
            ) : (
              <>
                {/* Mobile Cards (< md) */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredSupplierTransfers.slice(0, 50).map(tr => (
                    <div key={tr.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-black text-xs text-blue-700 dark:text-blue-300 block truncate">
                            من المورد: {tr.supplierName}
                          </span>
                          <span className="font-bold text-sm text-slate-900 dark:text-white block truncate">
                            {tr.recipientName || tr.clientName || 'تحويل رصيد'}
                          </span>
                          {tr.recipientPhone && (
                            <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                              {formatPhone(tr.recipientPhone)}
                            </span>
                          )}
                        </div>
                        <div className="text-left shrink-0">
                          <span className="font-mono text-sm font-black text-slate-900 dark:text-white block" dir="ltr">
                            {formatCurrency(tr.amount)}
                          </span>
                          <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                            tr.paymentStatus === 'paid'
                              ? 'bg-emerald-100 text-emerald-700'
                              : tr.paymentStatus === 'partial'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-rose-100 text-rose-700'
                          }`}>
                            {tr.paymentStatus === 'paid' ? 'مسدد' : tr.paymentStatus === 'partial' ? 'جزئي' : 'آجل'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>{formatDateTimeArabic(tr.date || tr.createdAt)}</span>
                        {tr.transactionCode && <span className="font-mono font-bold text-slate-600 dark:text-slate-300">{tr.transactionCode}</span>}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop & Tablet Table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="py-3 px-4">التاريخ والوقت</th>
                        <th className="py-3 px-4">المورد</th>
                        <th className="py-3 px-4">الوجهة / المستلم</th>
                        <th className="py-3 px-4">مبلغ التحويلة</th>
                        <th className="py-3 px-4 text-center">سداد المورد</th>
                        <th className="py-3 px-4">الكود / الملاحظات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSupplierTransfers.slice(0, 50).map(tr => (
                        <tr key={tr.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                            {formatDateTimeArabic(tr.date || tr.createdAt)}
                          </td>
                          <td className="py-3 px-4 font-black text-blue-700 dark:text-blue-300">
                            {tr.supplierName}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {tr.recipientName || tr.clientName || 'شحن'}
                            </div>
                            {tr.recipientPhone && (
                              <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                                {formatPhone(tr.recipientPhone)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                            {formatCurrency(tr.amount)}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                              tr.paymentStatus === 'paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : tr.paymentStatus === 'partial'
                                ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}>
                              {tr.paymentStatus === 'paid' ? 'مسدد' : tr.paymentStatus === 'partial' ? 'سداد جزئي' : 'آجل على المحل'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-500 max-w-xs truncate" title={tr.notes}>
                            {tr.transactionCode ? <span className="font-mono font-bold text-slate-700 dark:text-slate-300 ml-1.5">{tr.transactionCode}</span> : null}
                            {tr.notes || (!tr.transactionCode ? '—' : '')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 6. Sub-Tab 3: Net Profit & Analytics View */}
      {activeSubTab === 'analytics' && (
        <div className="space-y-5">
          
          {/* Main Profit Calculation Hero Box */}
          <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white shadow-xl space-y-5 border border-slate-700">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-700 pb-4">
              <div>
                <h2 className="text-lg sm:text-xl font-black flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
                  <span>تحليل وحساب صافي الربح التشغيلي للمحل</span>
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  معادلة المحاسبة الموحّدة: (ربح المبيعات + عمولات الكاش + أرباح تحويلات الموردين + فارق شراء الكاش + عمولات الوارد) - المصروفات العامة
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
                <div className="inline-flex items-center bg-white/10 p-1 rounded-xl text-[11px] font-bold">
                  {[
                    { key: 'today', label: 'اليوم' },
                    { key: 'week', label: '7 أيام' },
                    { key: 'month', label: 'هذا الشهر' },
                    { key: 'all', label: 'كل الفترات' },
                  ].map(p => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setAnalyticsPeriod(p.key)}
                      className={`px-2.5 py-1 rounded-lg transition-all ${
                        analyticsPeriod === p.key
                          ? 'bg-white text-slate-900 font-black shadow-xs'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-xs text-slate-400 block">
                    صافي الربح الفعلي ({analyticsPeriod === 'today' ? 'اليوم' : analyticsPeriod === 'week' ? 'آخر 7 أيام' : analyticsPeriod === 'month' ? 'هذا الشهر' : 'كل الفترات'}):
                  </span>
                  <span className={`text-xl sm:text-3xl font-black font-mono ${
                    analyticsData.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`} dir="ltr">
                    {formatCurrency(analyticsData.netProfit)}
                  </span>
                </div>
              </div>
            </div>

            {/* Visual Formula Columns */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 text-center">
              
              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                <span className="text-[11px] text-slate-400 block mb-1">1. صافي ربح بيع البضاعة</span>
                <span className={`text-base sm:text-lg font-black font-mono block ${analyticsData.grossProductProfit >= 0 ? 'text-emerald-300' : 'text-rose-300'}`} dir="ltr">
                  {analyticsData.grossProductProfit >= 0 ? '+' : ''}{formatCurrency(analyticsData.grossProductProfit)}
                </span>
                <span className="text-[10px] text-slate-400 block mt-1">
                  مبيعات {formatCurrency(analyticsData.totalSalesRevenue)} • تكلفة {formatCurrency(analyticsData.totalSalesCost)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                <span className="text-[11px] text-slate-400 block mb-1">2. عمولات التحويلات والشحن</span>
                <span className="text-base sm:text-lg font-black text-emerald-300 font-mono block" dir="ltr">
                  + {formatCurrency(analyticsData.transferFees)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                <span className="text-[11px] text-slate-400 block mb-1">3. أرباح تحويلات الموردين</span>
                <span className="text-base sm:text-lg font-black text-emerald-300 font-mono block" dir="ltr">
                  + {formatCurrency(analyticsData.supplierTransferProfit)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                <span className="text-[11px] text-slate-400 block mb-1">4. فارق شراء رصيد الكاش</span>
                <span className="text-base sm:text-lg font-black text-amber-300 font-mono block" dir="ltr">
                  + {formatCurrency(analyticsData.liquidityMargin)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                <span className="text-[11px] text-slate-400 block mb-1">5. عمولات الوارد</span>
                <span className="text-base sm:text-lg font-black text-blue-300 font-mono block" dir="ltr">
                  + {formatCurrency(analyticsData.inboundProfit)}
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-400/20">
                <span className="text-[11px] text-rose-200 block mb-1">6. المصروفات التشغيلية</span>
                <span className="text-base sm:text-lg font-black text-rose-300 font-mono block" dir="ltr">
                  - {formatCurrency(analyticsData.storeExpenses)}
                </span>
              </div>

            </div>
          </div>

          {/* Breakdown of General Expenses by Category */}
          <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
            <h3 className="text-sm font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <PieChart className="w-4 h-4 text-red-600" />
              <span>توزيع المصروفات العامة حسب البند</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Object.entries(analyticsData.expenseByCategory).map(([catId, amount]) => {
                const percent = analyticsData.storeExpenses > 0 ? Math.round((amount / analyticsData.storeExpenses) * 100) : 0;

                const categoryLabels = {
                  electricity: 'كهرباء ومرافق',
                  rent: 'إيجار المحل',
                  maintenance: 'صيانة وتجهيزات',
                  hospitality: 'بوفيه ومشروبات',
                  printing: 'أكياس ومطبوعات ودعاية',
                  salaries: 'رواتب وعمالة',
                  transport: 'شحن ونقل',
                  internet: 'إنترنت واشتراكات',
                  other: 'نثريات ومصروفات أخرى'
                };

                return (
                  <div 
                    key={catId} 
                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {categoryLabels[catId] || catId}
                      </span>
                      <span className="font-black text-slate-900 dark:text-slate-100">
                        {formatCurrency(amount)}
                      </span>
                    </div>

                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                      <div 
                        className="h-full bg-gradient-to-r from-red-500 to-amber-500 rounded-full"
                        style={{ width: `${percent}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>نسبة من إجمالي المصاريف</span>
                      <span className="font-bold">{percent}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      )}

    </div>
  );
}
