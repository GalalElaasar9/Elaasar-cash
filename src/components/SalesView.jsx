import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import {
  formatCurrency,
  formatDateArabic,
  convertArabicDigits
} from '../utils/formatters';
import { getMasterAccountsForProvider, isInstantMethodKey } from './InstantMasterPicker';
import InstantMasterPicker from './InstantMasterPicker';
import {
  Receipt,
  Plus,
  Trash2,
  Search,
  UserCheck,
  User,
  Package,
  Printer,
  Copy,
  Check,
  Eye,
  X,
  AlertTriangle,
  Banknote,
  Smartphone,
  Building2,
  CreditCard,
  Zap,
  ChevronRight,
  ChevronLeft,
  Calendar,
  TrendingUp
} from 'lucide-react';

const PAYMENT_METHOD_OPTIONS = [
  { id: 'cash', label: 'الدرج النقدي', icon: Banknote },
  { id: 'vodafone_cash', label: 'فودافون كاش', icon: Smartphone },
  { id: 'instapay', label: 'إنستاباي', icon: Building2 },
  { id: 'bank', label: 'حساب بنكي', icon: CreditCard },
  { id: 'fawry', label: 'فوري', icon: Zap },
  { id: 'obay', label: 'أوباي', icon: Zap },
  { id: 'masary', label: 'مصاري', icon: Zap }
];

const PAYMENT_LABELS = {
  cash: 'نقدي (الدرج)',
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي',
  bank: 'تحويل بنكي',
  fawry: 'فوري',
  obay: 'أوباي',
  masary: 'مصاري',
  deferred: 'آجل بالكامل'
};

const STATUS_BADGE_MAP = {
  paid: {
    label: 'مسددة بالكامل',
    cls: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
  },
  partial: {
    label: 'دفع جزئي',
    cls: 'bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
  },
  unpaid: {
    label: 'آجل على العميل',
    cls: 'bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
  }
};

function getNowInputValue() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

const ITEMS_PER_PAGE = 8;

export default function SalesView() {
  const {
    salesInvoices,
    addSalesInvoice,
    deleteSalesInvoice,
    inventory,
    clients,
    shopWallets,
    instapayAccounts,
    instantBalanceAccounts,
    hasPermission,
    showConfirm,
    showToast
  } = useCash();

  const canSell = hasPermission('allowProductSale');
  const canDelete = hasPermission('allowDelete');
  const canViewCost = hasPermission('viewCostPrices');
  const canViewProfits = hasPermission('viewProfits');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const createDialogRef = useRef(null);
  const detailsDialogRef = useRef(null);

  const handleCloseCreate = () => setIsCreateOpen(false);
  const handleCloseDetails = () => setSelectedInvoice(null);

  const shouldRenderCreate = useDialogPresence(isCreateOpen, createDialogRef, {
    onRequestClose: handleCloseCreate
  });
  const shouldRenderDetails = useDialogPresence(Boolean(selectedInvoice), detailsDialogRef, {
    onRequestClose: handleCloseDetails
  });

  // List Filters & Pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'paid' | 'partial' | 'unpaid'
  const [customerModeFilter, setCustomerModeFilter] = useState('all'); // 'all' | 'client' | 'walkin'
  const [currentPage, setCurrentPage] = useState(1);

  // New Invoice Form State
  const [customerMode, setCustomerMode] = useState('walkin'); // 'walkin' | 'client'
  const [clientId, setClientId] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [invoiceItems, setInvoiceItems] = useState([]);
  const [productSearch, setProductSearch] = useState('');
  const [discount, setDiscount] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('paid'); // 'paid' | 'partial' | 'unpaid'
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [shopWalletId, setShopWalletId] = useState('');
  const [instapayAccountId, setInstapayAccountId] = useState('');
  const [instantBalanceAccountId, setInstantBalanceAccountId] = useState('');
  const [customDate, setCustomDate] = useState(getNowInputValue);
  const [notes, setNotes] = useState('');
  const submitLockRef = useRef(false);

  // Available inventory items (stock > 0)
  const availableProducts = useMemo(() => {
    return (inventory || []).filter((p) => {
      const variantsWithStock = (p.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
      return variantsWithStock.length > 0;
    });
  }, [inventory]);

  const filteredProductsForPicker = useMemo(() => {
    const q = convertArabicDigits(productSearch).trim().toLowerCase();
    if (!q) return availableProducts;
    return availableProducts.filter((p) =>
      `${p.name || ''} ${p.brand || ''} ${p.category || ''}`.toLowerCase().includes(q)
    );
  }, [availableProducts, productSearch]);

  const filteredClientsForSelect = useMemo(() => {
    const q = convertArabicDigits(clientSearch).trim().toLowerCase();
    if (!q) return clients || [];
    return (clients || []).filter((c) => {
      const phones = (c.wallets || []).map((w) => w.phoneNumber || '').join(' ');
      return `${c.name || ''} ${c.whatsappPhone || ''} ${phones}`.toLowerCase().includes(q);
    });
  }, [clients, clientSearch]);

  const selectedClientObj = useMemo(
    () => (clients || []).find((c) => c.id === clientId) || null,
    [clients, clientId]
  );

  // Default sub-account selection when payment method changes
  useEffect(() => {
    if (paymentMethod === 'vodafone_cash' && !shopWalletId && shopWallets?.length > 0) {
      setShopWalletId(shopWallets[0].id);
    }
    if (paymentMethod === 'instapay' && !instapayAccountId && instapayAccounts?.length > 0) {
      setInstapayAccountId(instapayAccounts[0].id);
    }
    if (isInstantMethodKey(paymentMethod)) {
      const masters = getMasterAccountsForProvider(instantBalanceAccounts, paymentMethod);
      if (masters.length > 0 && !masters.some((m) => m.id === instantBalanceAccountId)) {
        setInstantBalanceAccountId(masters[0].id);
      } else if (masters.length === 0) {
        setInstantBalanceAccountId('');
      }
    }
  }, [paymentMethod, shopWallets, instapayAccounts, instantBalanceAccounts, shopWalletId, instapayAccountId, instantBalanceAccountId]);

  const createEmptyLineItem = (preferredProduct = null) => {
    const targetProd = preferredProduct || availableProducts[0] || null;
    const firstVariant = (targetProd?.variants || []).find((v) => (Number(v.quantity) || 0) > 0);
    return {
      key: `line-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      productId: targetProd?.id || '',
      variantColor: firstVariant?.color || '',
      quantity: 1,
      unitPrice: targetProd ? String(Number(targetProd.salePrice) || 0) : ''
    };
  };

  const openCreateModal = () => {
    if (!canSell) {
      showToast('ليس لديك صلاحية إصدار فواتير البيع', 'error');
      return;
    }
    setCustomerMode('walkin');
    setClientId('');
    setClientSearch('');
    setCustomerName('');
    setCustomerPhone('');
    setProductSearch('');
    setInvoiceItems(availableProducts.length > 0 ? [createEmptyLineItem()] : []);
    setDiscount('');
    setPaymentStatus('paid');
    setPaidAmount('');
    setPaymentMethod('cash');
    setShopWalletId(shopWallets?.[0]?.id || '');
    setInstapayAccountId(instapayAccounts?.[0]?.id || '');
    setInstantBalanceAccountId('');
    setCustomDate(getNowInputValue());
    setNotes('');
    submitLockRef.current = false;
    setIsCreateOpen(true);
  };

  const handleAddLineItem = () => {
    setInvoiceItems((prev) => [...prev, createEmptyLineItem(filteredProductsForPicker[0] || availableProducts[0])]);
  };

  const handleQuickAddProduct = (prod) => {
    const firstVar = (prod?.variants || []).find((v) => (Number(v.quantity) || 0) > 0);
    if (!firstVar) return;
    setInvoiceItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.productId === prod.id && it.variantColor === firstVar.color);
      if (existingIdx !== -1) {
        const existing = prev[existingIdx];
        const maxStock = Number(firstVar.quantity) || 0;
        if ((Number(existing.quantity) || 0) + 1 <= maxStock) {
          return prev.map((it, idx) => idx === existingIdx ? { ...it, quantity: Number(it.quantity) + 1 } : it);
        }
      }
      return [...prev, {
        key: `line-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        productId: prod.id,
        variantColor: firstVar.color,
        quantity: 1,
        unitPrice: String(Number(prod.salePrice) || 0)
      }];
    });
  };

  const handleRemoveLineItem = (key) => {
    setInvoiceItems((prev) => prev.filter((it) => it.key !== key));
  };

  const handleUpdateLineItem = (key, patch) => {
    setInvoiceItems((prev) => prev.map((it) => {
      if (it.key !== key) return it;
      const updated = { ...it, ...patch };
      if (patch.productId !== undefined && patch.productId !== it.productId) {
        const prod = availableProducts.find((p) => p.id === patch.productId);
        const firstVar = (prod?.variants || []).find((v) => (Number(v.quantity) || 0) > 0);
        updated.variantColor = firstVar?.color || '';
        updated.unitPrice = prod ? String(Number(prod.salePrice) || 0) : '';
        updated.quantity = 1;
      }
      return updated;
    }));
  };

  // Stock usage map across all lines to prevent over-allocation of same variant
  const allocatedByVariant = useMemo(() => {
    const map = new Map();
    invoiceItems.forEach((it) => {
      if (!it.productId || !it.variantColor) return;
      const k = `${it.productId}:::${it.variantColor}`;
      map.set(k, (map.get(k) || 0) + Math.max(0, Number(it.quantity) || 0));
    });
    return map;
  }, [invoiceItems]);

  // Invoice live math
  const invoiceCalculation = useMemo(() => {
    let subtotal = 0;
    let totalCost = 0;
    let totalQty = 0;
    let hasStockError = false;
    let hasLossWarning = false;

    const enriched = invoiceItems.map((it) => {
      const prod = (inventory || []).find((p) => p.id === it.productId) || null;
      const variant = (prod?.variants || []).find((v) => v.color === it.variantColor) || null;
      const variantStock = Number(variant?.quantity) || 0;
      const totalAllocatedForKey = (it.productId && it.variantColor)
        ? (allocatedByVariant.get(`${it.productId}:::${it.variantColor}`) || 0)
        : 0;
      const qty = Math.max(1, Math.floor(Number(convertArabicDigits(String(it.quantity || '1'))) || 1));
      const unitPrice = Math.max(0, Number(convertArabicDigits(String(it.unitPrice || '0'))) || 0);
      const unitCost = Number(prod?.costPrice) || 0;
      const lineTotal = Number((qty * unitPrice).toFixed(2));
      const lineCost = Number((qty * unitCost).toFixed(2));
      const lineProfit = Number((lineTotal - lineCost).toFixed(2));
      const overStock = !prod || !variant || totalAllocatedForKey > variantStock || qty <= 0;
      const belowCost = unitCost > 0 && unitPrice < unitCost;
      if (overStock) hasStockError = true;
      if (belowCost) hasLossWarning = true;
      subtotal += lineTotal;
      totalCost += lineCost;
      totalQty += qty;
      return {
        ...it,
        prod,
        variant,
        variantStock,
        totalAllocatedForKey,
        qty,
        unitPrice,
        unitCost,
        lineTotal,
        lineCost,
        lineProfit,
        overStock,
        belowCost
      };
    });

    subtotal = Number(subtotal.toFixed(2));
    totalCost = Number(totalCost.toFixed(2));
    const discountNum = Math.min(subtotal, Math.max(0, Number(convertArabicDigits(discount)) || 0));
    const netTotal = Math.max(0, Number((subtotal - discountNum).toFixed(2)));
    const estimatedProfit = Number((netTotal - totalCost).toFixed(2));

    const effectiveStatus = customerMode === 'client' ? paymentStatus : 'paid';
    let effectivePaid = netTotal;
    if (effectiveStatus === 'unpaid') effectivePaid = 0;
    else if (effectiveStatus === 'partial') {
      effectivePaid = Math.min(netTotal, Math.max(0, Number(convertArabicDigits(paidAmount)) || 0));
    }
    const remainingAmount = Math.max(0, Number((netTotal - effectivePaid).toFixed(2)));

    return {
      enriched,
      subtotal,
      totalCost,
      totalQty,
      discountNum,
      netTotal,
      estimatedProfit,
      effectiveStatus,
      effectivePaid,
      remainingAmount,
      hasStockError,
      hasLossWarning
    };
  }, [invoiceItems, inventory, allocatedByVariant, discount, customerMode, paymentStatus, paidAmount]);

  const isMissingInstantMaster = Boolean(
    invoiceCalculation.effectivePaid > 0 &&
    isInstantMethodKey(paymentMethod) &&
    !instantBalanceAccountId
  );

  const isFormValid = Boolean(
    invoiceItems.length > 0 &&
    !invoiceCalculation.hasStockError &&
    invoiceCalculation.netTotal > 0 &&
    (customerMode === 'walkin' || Boolean(clientId)) &&
    !isMissingInstantMaster
  );

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    if (!isFormValid) {
      showToast('يرجى التأكد من الأصناف والكميات وبيانات العميل وطريقة السداد', 'error');
      return;
    }

    const doSubmit = () => {
      submitLockRef.current = true;
      try {
        const res = addSalesInvoice({
          customerMode,
          clientId: customerMode === 'client' ? clientId : null,
          customerName,
          customerPhone,
          items: invoiceCalculation.enriched.map((it) => ({
            productId: it.productId,
            variantColor: it.variantColor,
            quantity: it.qty,
            unitPrice: it.unitPrice
          })),
          discount: invoiceCalculation.discountNum,
          paymentStatus: invoiceCalculation.effectiveStatus,
          paidAmount: invoiceCalculation.effectivePaid,
          paymentMethod,
          shopWalletId: paymentMethod === 'vodafone_cash' ? shopWalletId : null,
          instapayAccountId: paymentMethod === 'instapay' ? instapayAccountId : null,
          instantBalanceAccountId: isInstantMethodKey(paymentMethod) ? instantBalanceAccountId : null,
          notes,
          date: customDate ? new Date(customDate).toISOString() : null
        });
        if (res) {
          setIsCreateOpen(false);
          setSelectedInvoice(res);
        }
      } finally {
        submitLockRef.current = false;
      }
    };

    if (canViewCost && (invoiceCalculation.hasLossWarning || invoiceCalculation.estimatedProfit < 0)) {
      showConfirm({
        title: '⚠️ تنبيه: سعر البيع أقل من التكلفة',
        message: `بعض الأصناف أو إجمالي الفاتورة أقل من سعر التكلفة! صافي التقدير: ${formatCurrency(invoiceCalculation.estimatedProfit)}. هل تريد المتابعة وإصدار الفاتورة؟`,
        confirmText: 'متابعة الإصدار',
        cancelText: 'مراجعة الأسعار',
        type: 'warning',
        onConfirm: doSubmit
      });
      return;
    }

    doSubmit();
  };

  // Invoices Dashboard Stats & Filtering
  const invoiceStats = useMemo(() => {
    const list = salesInvoices || [];
    return {
      count: list.length,
      totalSales: list.reduce((s, inv) => s + (Number(inv.netTotal) || 0), 0),
      totalCollected: list.reduce((s, inv) => s + (Number(inv.paidAmount) || 0), 0),
      totalRemaining: list.reduce((s, inv) => s + (Number(inv.remainingAmount) || 0), 0),
      totalProfit: list.reduce((s, inv) => s + (Number(inv.totalProfit) || 0), 0),
      totalUnits: list.reduce((s, inv) => s + (Number(inv.itemsCount) || 0), 0)
    };
  }, [salesInvoices]);

  const filteredInvoices = useMemo(() => {
    const q = convertArabicDigits(searchTerm).trim().toLowerCase();
    return (salesInvoices || [])
      .filter((inv) => {
        if (statusFilter !== 'all' && inv.paymentStatus !== statusFilter) return false;
        if (customerModeFilter !== 'all' && inv.customerMode !== customerModeFilter) return false;
        if (!q) return true;
        const itemsText = (inv.items || []).map((i) => `${i.productName || ''} ${i.variantColor || ''}`).join(' ');
        return `${inv.invoiceNumber || ''} ${inv.customerName || ''} ${inv.customerPhone || ''} ${itemsText} ${inv.notes || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [salesInvoices, searchTerm, statusFilter, customerModeFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, customerModeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedInvoices = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredInvoices.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredInvoices, safePage]);

  const handleCopySummary = (inv) => {
    const lines = [
      `🧾 *فاتورة مبيعات - الأعصر كاش*`,
      `رقم الفاتورة: *${inv.invoiceNumber}*`,
      `التاريخ: ${formatDateArabic(inv.date)} - ${inv.time || ''}`,
      `العميل: *${inv.customerName}*${inv.customerPhone ? ` (${inv.customerPhone})` : ''}`,
      `──────────`,
      ...(inv.items || []).map((it, idx) =>
        `${idx + 1}. ${it.productName} (${it.variantColor}) × ${it.quantity} = ${formatCurrency(it.lineTotal)}`
      ),
      `──────────`,
      ...(Number(inv.discount) > 0 ? [`الخصم: ${formatCurrency(inv.discount)}`] : []),
      `الإجمالي النهائي: *${formatCurrency(inv.netTotal)}*`,
      `المدفوع: ${formatCurrency(inv.paidAmount)} (${PAYMENT_LABELS[inv.paymentMethod] || inv.paymentMethod})`,
      ...(Number(inv.remainingAmount) > 0 ? [`المتبقي (آجل): *${formatCurrency(inv.remainingAmount)}*`] : ['الحالة: خالصة بالكامل ✓'])
    ].join('\n');

    navigator.clipboard?.writeText(lines);
    setCopiedId(inv.id);
    showToast('تم نسخ تفاصيل الفاتورة للواتساب');
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDeleteInvoice = (inv) => {
    if (!canDelete) return;
    showConfirm({
      title: `حذف الفاتورة (${inv.invoiceNumber})؟`,
      message: `سيتم إعادة (${inv.itemsCount || 0}) قطعة إلى المخزون وعكس أي مبالغ محصلة (${formatCurrency(inv.paidAmount)}) أو مديونية مسجلة (${formatCurrency(inv.remainingAmount)}). هل تريد التأكيد؟`,
      confirmText: 'حذف وعكس الفاتورة',
      cancelText: 'تراجع',
      type: 'danger',
      onConfirm: () => {
        if (deleteSalesInvoice(inv.id) && selectedInvoice?.id === inv.id) {
          setSelectedInvoice(null);
        }
      }
    });
  };

  return (
    <div className="space-y-5 animate-view-fade" dir="rtl">
      {/* Page Header */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-red-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Receipt className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              فواتير البيع للعملاء
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-bold mt-0.5">
              إصدار فواتير بيع متعددة الأصناف من مخزون المحل لعملاء الدليل أو النقدي
            </p>
          </div>
        </div>

        {canSell && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-sm shadow-sm transition-all active:scale-95 shrink-0"
          >
            <Plus className="w-5 h-5" />
            <span>فاتورة بيع جديدة</span>
          </button>
        )}
      </div>

      {/* KPI Summary Cards (Strict 5-Family Palette) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-black text-slate-500 dark:text-slate-400">إجمالي فواتير المبيعات</span>
            <span className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </span>
          </div>
          <p className="text-xl font-black text-slate-900 dark:text-white font-mono">
            {formatCurrency(invoiceStats.totalSales)}
          </p>
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
            {invoiceStats.count} فاتورة • {invoiceStats.totalUnits} قطعة
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-black text-slate-500 dark:text-slate-400">المبالغ المحصلة للخزينة</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Banknote className="w-4 h-4" />
            </span>
          </div>
          <p className="text-xl font-black text-emerald-700 dark:text-emerald-400 font-mono">
            {formatCurrency(invoiceStats.totalCollected)}
          </p>
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
            مضاف للأرصدة والقنوات المستلمة
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-black text-slate-500 dark:text-slate-400">الآجل (متبقي على العملاء)</span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </span>
          </div>
          <p className="text-xl font-black text-amber-700 dark:text-amber-400 font-mono">
            {formatCurrency(invoiceStats.totalRemaining)}
          </p>
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
            مقيد بكشوف حسابات العملاء
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-black text-slate-500 dark:text-slate-400">
              {canViewProfits ? 'صافي ربح الفواتير' : 'متوسط قيمة الفاتورة'}
            </span>
            <span className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <p className={`text-xl font-black font-mono ${
            canViewProfits
              ? invoiceStats.totalProfit >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
              : 'text-slate-900 dark:text-white'
          }`}>
            {canViewProfits
              ? formatCurrency(invoiceStats.totalProfit)
              : formatCurrency(invoiceStats.count > 0 ? invoiceStats.totalSales / invoiceStats.count : 0)}
          </p>
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
            {canViewProfits ? 'بعد احتساب الخصومات والتكلفة' : 'معدل الفاتورة الواحدة'}
          </p>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ابحث برقم الفاتورة، اسم العميل، الهاتف، أو اسم الجهاز..."
            className="w-full pr-10 pl-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'paid', label: 'مسددة' },
            { id: 'partial', label: 'جزئي' },
            { id: 'unpaid', label: 'آجل' }
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all border ${
                statusFilter === opt.id
                  ? 'bg-red-600 text-white border-red-600 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {opt.label}
            </button>
          ))}

          <select
            value={customerModeFilter}
            onChange={(e) => setCustomerModeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs font-black bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 focus:outline-none"
          >
            <option value="all">كل العملاء</option>
            <option value="client">عملاء الدليل</option>
            <option value="walkin">عملاء نقدي</option>
          </select>
        </div>
      </div>

      {/* Invoices List */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {filteredInvoices.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
              <Receipt className="w-7 h-7" />
            </div>
            <p className="text-base font-black text-slate-700 dark:text-slate-200">
              لا توجد فواتير بيع مسجلة مطابقة للبحث
            </p>
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
              يمكنك إصدار أول فاتورة بيع للعميل مباشرة واختيار الأصناف والكميات من المخزون.
            </p>
            {canSell && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>إنشاء فاتورة بيع</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">رقم الفاتورة / التاريخ</th>
                    <th className="py-3.5 px-4">العميل</th>
                    <th className="py-3.5 px-4">الأصناف</th>
                    <th className="py-3.5 px-4">الإجمالي</th>
                    <th className="py-3.5 px-4">المدفوع / القناة</th>
                    <th className="py-3.5 px-4">المتبقي والحالة</th>
                    <th className="py-3.5 px-4 text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {paginatedInvoices.map((inv) => {
                    const statusBadge = STATUS_BADGE_MAP[inv.paymentStatus] || STATUS_BADGE_MAP.paid;
                    return (
                      <tr
                        key={inv.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-black text-slate-900 dark:text-white font-mono text-xs">
                            {inv.invoiceNumber}
                          </p>
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                            {formatDateArabic(inv.date)} {inv.time ? `• ${inv.time}` : ''}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              inv.customerMode === 'client'
                                ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}>
                              {inv.customerMode === 'client' ? <UserCheck className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
                            </span>
                            <div>
                              <p className="font-black text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
                                {inv.customerName}
                              </p>
                              {inv.customerPhone && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                  {inv.customerPhone}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                            {(inv.items || [])[0]?.productName || '—'}
                            {(inv.items || []).length > 1 ? ` (+${inv.items.length - 1} أصناف أخرى)` : ''}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                            إجمالي القطع: {inv.itemsCount || 0}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono">
                          <p className="font-black text-slate-900 dark:text-white">
                            {formatCurrency(inv.netTotal)}
                          </p>
                          {Number(inv.discount) > 0 && (
                            <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">
                              خصم {formatCurrency(inv.discount)}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-black text-emerald-700 dark:text-emerald-400 font-mono">
                            {formatCurrency(inv.paidAmount)}
                          </p>
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            {PAYMENT_LABELS[inv.paymentMethod] || inv.paymentMethod}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-black border ${statusBadge.cls}`}>
                            {statusBadge.label}
                          </span>
                          {Number(inv.remainingAmount) > 0 && (
                            <p className="text-xs font-black text-rose-600 dark:text-rose-400 font-mono mt-1">
                              متبقي: {formatCurrency(inv.remainingAmount)}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedInvoice(inv)}
                              title="عرض وطباعة الفاتورة"
                              className="p-2 rounded-xl bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-900/30 text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400 transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopySummary(inv)}
                              title="نسخ ملخص للواتساب"
                              className="p-2 rounded-xl bg-slate-100 hover:bg-emerald-50 dark:bg-slate-800 dark:hover:bg-emerald-900/30 text-slate-600 hover:text-emerald-600 dark:text-slate-300 dark:hover:text-emerald-400 transition-colors"
                            >
                              {copiedId === inv.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteInvoice(inv)}
                                title="حذف الفاتورة وإرجاع المخزون"
                                className="p-2 rounded-xl bg-slate-100 hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-900/30 text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedInvoices.map((inv) => {
                const statusBadge = STATUS_BADGE_MAP[inv.paymentStatus] || STATUS_BADGE_MAP.paid;
                return (
                  <div key={inv.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-black text-slate-900 dark:text-white text-sm">{inv.customerName}</p>
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 font-mono">
                          {inv.invoiceNumber} • {formatDateArabic(inv.date)}
                        </p>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${statusBadge.cls}`}>
                        {statusBadge.label}
                      </span>
                    </div>

                    <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 text-xs space-y-1">
                      {(inv.items || []).map((it, idx) => (
                        <div key={idx} className="flex justify-between font-bold text-slate-700 dark:text-slate-200">
                          <span>{it.productName} ({it.variantColor}) × {it.quantity}</span>
                          <span className="font-mono">{formatCurrency(it.lineTotal)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 font-bold">الإجمالي: </span>
                        <span className="font-black text-slate-900 dark:text-white font-mono">{formatCurrency(inv.netTotal)}</span>
                        {Number(inv.remainingAmount) > 0 && (
                          <span className="block text-rose-600 dark:text-rose-400 font-black font-mono mt-0.5">
                            متبقي: {formatCurrency(inv.remainingAmount)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-black text-xs"
                        >
                          تفاصيل
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteInvoice(inv)}
                            className="p-1.5 rounded-xl bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                <span>
                  صفحة {safePage} من {totalPages} ({filteredInvoices.length} فاتورة)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* ============================================================
          CREATE SALES INVOICE MODAL (Native Top-Layer <dialog> matching site modals)
         ============================================================ */}
      {shouldRenderCreate && (
        <dialog
          ref={createDialogRef}
          onClick={(e) => {
            if (e.target === createDialogRef.current) handleCloseCreate();
          }}
          aria-labelledby="sales-create-modal-title"
          dir="rtl"
          className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-3xl lg:max-w-4xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
        >
          {/* Modal Header */}
          <div className="p-5 sm:p-6 bg-gradient-to-r from-red-600 to-rose-700 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-md">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <h2 id="sales-create-modal-title" className="text-lg sm:text-xl font-black">
                  إصدار فاتورة بيع جديدة من المحل
                </h2>
                <p className="text-xs text-white/80 mt-0.5">
                  خصم تلقائي من المخزون وإضافة المبيعات للخزينة أو حساب العميل
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseCreate}
              className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleCreateSubmit} noValidate className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* 1. Customer Selection */}
              <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/80 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-700 dark:text-slate-200">نوع العميل</span>
                  <div className="inline-flex p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerMode('walkin');
                        setPaymentStatus('paid');
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                        customerMode === 'walkin'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      <span>عميل نقدي (خارجي)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomerMode('client')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all flex items-center gap-1.5 ${
                        customerMode === 'client'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>عميل مسجل بدليل العملاء</span>
                    </button>
                  </div>
                </div>

                {customerMode === 'walkin' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 mb-1">
                        اسم العميل (اختياري)
                      </label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="مثال: عميل نقدي / محمد أحمد"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 mb-1">
                        رقم الهاتف (اختياري)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(convertArabicDigits(e.target.value))}
                        placeholder="01xxxxxxxxx"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono text-slate-900 dark:text-white text-right"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 mb-1">
                          بحث سريع في العملاء
                        </label>
                        <input
                          type="text"
                          value={clientSearch}
                          onChange={(e) => setClientSearch(e.target.value)}
                          placeholder="ابحث بالاسم أو رقم المحفظة..."
                          className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 mb-1">
                          اختيار العميل <span className="text-rose-500">*</span>
                        </label>
                        <select
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-black text-slate-900 dark:text-white"
                        >
                          <option value="">-- اختر العميل من القائمة --</option>
                          {filteredClientsForSelect.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.clientType || 'عادي'})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {selectedClientObj && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-200/80 dark:border-blue-800/60 text-xs font-bold text-blue-800 dark:text-blue-200">
                        <span>العميل: {selectedClientObj.name} — الحالة الحالية: {selectedClientObj.clientType || 'عادي'}</span>
                        <span className="font-mono">
                          {(Number(selectedClientObj.excessDebt) || 0) > 0
                            ? `مديونية إضافية: ${formatCurrency(selectedClientObj.excessDebt)}`
                            : (Number(selectedClientObj.excessCredit) || 0) > 0
                            ? `رصيد دائن: ${formatCurrency(selectedClientObj.excessCredit)}`
                            : 'جاهز لتسجيل الفاتورة'}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Invoice Items Builder */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Package className="w-4 h-4 text-red-600" />
                    <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">أصناف الفاتورة</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="تصفية منتجات المخزون..."
                      className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddLineItem}
                      disabled={availableProducts.length === 0}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-black transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة صنف</span>
                    </button>
                  </div>
                </div>

                {/* Quick Pick Chips when products match search */}
                {filteredProductsForPicker.length > 0 && productSearch.trim() && (
                  <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                    {filteredProductsForPicker.slice(0, 6).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleQuickAddProduct(p)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        + {p.name} ({formatCurrency(p.salePrice)})
                      </button>
                    ))}
                  </div>
                )}

                {availableProducts.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-center text-xs font-black text-amber-800 dark:text-amber-200">
                    لا توجد منتجات متوفرة برصيد في المخزون حالياً. يرجى إضافة بضاعة من سجل المشتريات أو المخزون أولاً.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {invoiceCalculation.enriched.map((item, idx) => {
                      const variantsWithStock = (item.prod?.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
                      return (
                        <div
                          key={item.key}
                          className={`p-3.5 rounded-2xl border transition-all ${
                            item.overStock
                              ? 'bg-rose-50/70 dark:bg-rose-900/20 border-rose-300 dark:border-rose-800'
                              : 'bg-white dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                            <div className="sm:col-span-4">
                              <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 mb-1">
                                الصنف #{idx + 1}
                              </label>
                              <select
                                value={item.productId}
                                onChange={(e) => handleUpdateLineItem(item.key, { productId: e.target.value })}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white"
                              >
                                <option value="">-- اختر الصنف --</option>
                                {availableProducts.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({p.totalQuantity || 0} متاح)
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 mb-1">
                                اللون / المواصفة
                              </label>
                              <select
                                value={item.variantColor}
                                onChange={(e) => handleUpdateLineItem(item.key, { variantColor: e.target.value })}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white"
                              >
                                <option value="">-- اللون --</option>
                                {variantsWithStock.map((v) => (
                                  <option key={v.color} value={v.color}>
                                    {v.color} ({v.quantity} قطعة)
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 mb-1">
                                الكمية (متاح {item.variantStock})
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                inputMode="numeric"
                                value={item.quantity}
                                onChange={(e) => handleUpdateLineItem(item.key, { quantity: convertArabicDigits(e.target.value).replace(/[^0-9]/g, '') })}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black font-mono text-center text-slate-900 dark:text-white"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 mb-1">
                                سعر القطعة (ج.م)
                              </label>
                              <input
                                type="text"
                                dir="ltr"
                                inputMode="decimal"
                                value={item.unitPrice}
                                onChange={(e) => handleUpdateLineItem(item.key, { unitPrice: convertArabicDigits(e.target.value).replace(/[^0-9.]/g, '') })}
                                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black font-mono text-center text-slate-900 dark:text-white"
                              />
                            </div>

                            <div className="sm:col-span-1 flex items-center justify-between sm:justify-end gap-2">
                              <span className="sm:hidden text-xs font-black font-mono text-slate-800 dark:text-slate-200">
                                {formatCurrency(item.lineTotal)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveLineItem(item.key)}
                                disabled={invoiceItems.length <= 1}
                                className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 disabled:opacity-30 transition-colors"
                                title="إزالة الصنف"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                            <span className="text-slate-500 dark:text-slate-400">
                              إجمالي السطر: <strong className="font-mono text-slate-900 dark:text-white">{formatCurrency(item.lineTotal)}</strong>
                            </span>
                            {canViewCost && item.prod && (
                              <span className={item.belowCost ? 'text-rose-600 dark:text-rose-400 flex items-center gap-1' : 'text-emerald-600 dark:text-emerald-400'}>
                                {item.belowCost && <AlertTriangle className="w-3.5 h-3.5" />}
                                تكلفة القطعة: {formatCurrency(item.unitCost)} • ربح السطر: {formatCurrency(item.lineProfit)}
                              </span>
                            )}
                            {item.overStock && (
                              <span className="text-rose-600 dark:text-rose-400 font-black">
                                الكمية المطلوبة ({item.totalAllocatedForKey}) تتجاوز المتاح في المخزون ({item.variantStock})
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Payment & Discount Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                  <h4 className="text-xs font-black text-slate-700 dark:text-slate-200">السداد والتحصيل</h4>

                  {customerMode === 'client' && (
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'paid', label: 'مدفوعة بالكامل' },
                        { id: 'partial', label: 'دفع جزئي' },
                        { id: 'unpaid', label: 'آجل بالكامل' }
                      ].map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setPaymentStatus(st.id)}
                          className={`py-2 px-2 rounded-xl text-[11px] font-black border transition-all ${
                            paymentStatus === st.id
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {customerMode === 'client' && paymentStatus === 'partial' && (
                    <div>
                      <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300 mb-1">
                        المبلغ المدفوع الآن (ج.م)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="decimal"
                        value={paidAmount}
                        onChange={(e) => setPaidAmount(convertArabicDigits(e.target.value).replace(/[^0-9.]/g, ''))}
                        placeholder="0"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-black font-mono text-slate-900 dark:text-white"
                      />
                    </div>
                  )}

                  {invoiceCalculation.effectivePaid > 0 && (
                    <div className="space-y-2.5">
                      <label className="block text-[11px] font-black text-slate-600 dark:text-slate-300">
                        قناة استلام المبلغ ({formatCurrency(invoiceCalculation.effectivePaid)})
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {PAYMENT_METHOD_OPTIONS.map((opt) => {
                          const Icon = opt.icon;
                          const active = paymentMethod === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setPaymentMethod(opt.id)}
                              className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-black border transition-all ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {paymentMethod === 'vodafone_cash' && (
                        <select
                          value={shopWalletId}
                          onChange={(e) => setShopWalletId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white"
                        >
                          <option value="">-- اختر خط المحل المستلم (اختياري) --</option>
                          {(shopWallets || []).map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.label} - {w.phoneNumber} ({formatCurrency(w.balance || 0)})
                            </option>
                          ))}
                        </select>
                      )}

                      {paymentMethod === 'instapay' && (
                        <select
                          value={instapayAccountId}
                          onChange={(e) => setInstapayAccountId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white"
                        >
                          <option value="">-- اختر حساب إنستاباي المستلم --</option>
                          {(instapayAccounts || []).map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.accountName} ({formatCurrency(a.balance || 0)})
                            </option>
                          ))}
                        </select>
                      )}

                      {isInstantMethodKey(paymentMethod) && (
                        <InstantMasterPicker
                          provider={paymentMethod}
                          accounts={instantBalanceAccounts}
                          selectedAccountId={instantBalanceAccountId}
                          onChange={setInstantBalanceAccountId}
                        />
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 mb-1">
                        تاريخ الفاتورة
                      </label>
                      <div className="relative">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="datetime-local"
                          value={customDate}
                          onChange={(e) => setCustomDate(e.target.value)}
                          className="w-full pr-8 pl-2 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 dark:text-slate-400 mb-1">
                        ملاحظات الفاتورة
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="ضمان، مرفقات، ملاحظة..."
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Totals Card */}
                <div className="bg-slate-900 dark:bg-slate-950 text-white rounded-2xl p-5 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                      <span>إجمالي الأصناف ({invoiceCalculation.totalQty} قطعة)</span>
                      <span className="font-mono text-sm text-white">{formatCurrency(invoiceCalculation.subtotal)}</span>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-xs font-bold text-slate-300">
                      <span>خصم إضافي على الفاتورة (ج.م)</span>
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="decimal"
                        value={discount}
                        onChange={(e) => setDiscount(convertArabicDigits(e.target.value).replace(/[^0-9.]/g, ''))}
                        placeholder="0"
                        className="w-28 px-2.5 py-1.5 rounded-xl bg-slate-800 border border-slate-700 text-white font-mono font-black text-center text-xs"
                      />
                    </div>

                    <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
                      <span className="text-sm font-black text-slate-200">الصافي المستحق</span>
                      <span className="text-2xl font-black font-mono text-emerald-400">
                        {formatCurrency(invoiceCalculation.netTotal)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                      <div className="p-2.5 rounded-xl bg-slate-800/80">
                        <span className="text-slate-400 block text-[10px]">المدفوع الآن</span>
                        <span className="font-black font-mono text-emerald-400 text-sm">
                          {formatCurrency(invoiceCalculation.effectivePaid)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-800/80">
                        <span className="text-slate-400 block text-[10px]">المتبقي آجل</span>
                        <span className={`font-black font-mono text-sm ${invoiceCalculation.remainingAmount > 0 ? 'text-amber-400' : 'text-slate-300'}`}>
                          {formatCurrency(invoiceCalculation.remainingAmount)}
                        </span>
                      </div>
                    </div>

                    {canViewProfits && (
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-slate-400 font-bold">تقدير صافي الربح:</span>
                        <span className={`font-black font-mono ${invoiceCalculation.estimatedProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {formatCurrency(invoiceCalculation.estimatedProfit)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="submit"
                      disabled={!isFormValid}
                      className="flex-1 py-3 px-4 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-black text-sm transition-all flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4" />
                      <span>اعتماد وإصدار الفاتورة</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCloseCreate}
                      className="py-3 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm transition-all"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              </div>
            </form>
        </dialog>
      )}

      {/* ============================================================
          INVOICE DETAILS & PRINT PREVIEW MODAL (Native Top-Layer <dialog>)
         ============================================================ */}
      {shouldRenderDetails && selectedInvoice && (
        <dialog
          ref={detailsDialogRef}
          onClick={(e) => {
            if (e.target === detailsDialogRef.current) handleCloseDetails();
          }}
          aria-labelledby="sales-details-modal-title"
          dir="rtl"
          className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-2xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
        >
          <div className="p-5 sm:p-6 bg-gradient-to-r from-red-600 to-rose-700 text-white flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-md">
                <Receipt className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-white/80">فاتورة بيع معتمدة</p>
                <h3 id="sales-details-modal-title" className="text-lg font-black font-mono">
                  {selectedInvoice.invoiceNumber}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseDetails}
              className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 sm:p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-4 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 font-bold block">العميل</span>
                  <span className="font-black text-slate-900 dark:text-white text-sm">{selectedInvoice.customerName}</span>
                  {selectedInvoice.customerPhone && (
                    <span className="block font-mono text-slate-500 mt-0.5">{selectedInvoice.customerPhone}</span>
                  )}
                </div>
                <div className="text-left">
                  <span className="text-slate-500 dark:text-slate-400 font-bold block">التاريخ والوقت</span>
                  <span className="font-black text-slate-900 dark:text-white">
                    {formatDateArabic(selectedInvoice.date)} {selectedInvoice.time ? `• ${selectedInvoice.time}` : ''}
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    بواسطة: {selectedInvoice.performedBy || 'صاحب المحل'}
                  </span>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-black">
                    <tr>
                      <th className="py-2.5 px-3">الصنف</th>
                      <th className="py-2.5 px-3">الكمية</th>
                      <th className="py-2.5 px-3">سعر الوحدة</th>
                      <th className="py-2.5 px-3 text-left">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(selectedInvoice.items || []).map((it, i) => (
                      <tr key={i} className="font-bold text-slate-800 dark:text-slate-200">
                        <td className="py-2.5 px-3">
                          {it.productName} <span className="text-slate-500 font-normal">({it.variantColor})</span>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{it.quantity}</td>
                        <td className="py-2.5 px-3 font-mono">{formatCurrency(it.unitPrice)}</td>
                        <td className="py-2.5 px-3 font-mono text-left font-black">{formatCurrency(it.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2 text-sm border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="flex justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>المجموع قبل الخصم</span>
                  <span className="font-mono">{formatCurrency(selectedInvoice.subtotal)}</span>
                </div>
                {Number(selectedInvoice.discount) > 0 && (
                  <div className="flex justify-between text-xs font-bold text-amber-600 dark:text-amber-400">
                    <span>الخصم</span>
                    <span className="font-mono">-{formatCurrency(selectedInvoice.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black text-slate-900 dark:text-white">
                  <span>الإجمالي النهائي</span>
                  <span className="font-mono">{formatCurrency(selectedInvoice.netTotal)}</span>
                </div>
                <div className="flex justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <span>المدفوع ({PAYMENT_LABELS[selectedInvoice.paymentMethod] || selectedInvoice.paymentMethod})</span>
                  <span className="font-mono">{formatCurrency(selectedInvoice.paidAmount)}</span>
                </div>
                {Number(selectedInvoice.remainingAmount) > 0 && (
                  <div className="flex justify-between text-xs font-black text-rose-600 dark:text-rose-400">
                    <span>المتبقي (آجل على العميل)</span>
                    <span className="font-mono">{formatCurrency(selectedInvoice.remainingAmount)}</span>
                  </div>
                )}
                {selectedInvoice.notes && (
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 pt-1">
                    ملاحظات: {selectedInvoice.notes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleCopySummary(selectedInvoice)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                >
                  <Copy className="w-4 h-4" />
                  <span>نسخ للواتساب</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print?.()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة</span>
                </button>
                <button
                  type="button"
                  onClick={handleCloseDetails}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
                >
                  إغلاق
                </button>
              </div>
            </div>
        </dialog>
      )}
    </div>
  );
}
