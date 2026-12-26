import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import {
  formatCurrency,
  formatDateArabic,
  convertArabicDigits,
  normalizeClientTier,
  calculateMultiplierCommission,
  buildWhatsAppUrl,
  getTodayString,
  getLocalDateString,
  computeSalesInvoiceSettlement
} from '../utils/formatters';
import { storage } from '../utils/storage';
import { getInstantProvider } from '../utils/instantBalance';
import {
  EXPENSE_CATEGORIES,
  buildPurchaseInvoiceNumber,
  formatLocalDateTimeInput
} from '../utils/purchaseFormUtils';
import {
  readPinnedQuickProductIds,
  readPinnedQuickBalanceKeys,
  readHiddenQuickProductIds,
  togglePinnedQuickProductId,
  togglePinnedQuickBalanceKey,
  hideQuickProductId
} from '../utils/quickSellPrefs';
import { ClientCommissionControl, useClientCommission } from './CommissionControl';
import ElaasarLogo from './ElaasarLogo';
import QuickSectionPagination from './QuickSectionPagination';
import {
  Receipt,
  Trash2,
  Search,
  UserCheck,
  User,
  Printer,
  Copy,
  Check,
  Eye,
  X,
  AlertTriangle,
  Banknote,
  Smartphone,
  Building2,
  ChevronRight,
  ChevronLeft,
  Zap,
  Flame,
  Package,
  Plus,
  Minus,
  RotateCcw,
  Wallet,
  Clock,
  TrendingUp,
  Star,
  History,
  Pencil,
  ArrowRight,
  MessageCircle
} from 'lucide-react';

const PAYMENT_METHOD_OPTIONS = [
  { id: 'cash', label: 'الدرج', icon: Banknote },
  { id: 'vodafone_cash', label: 'فودافون كاش', icon: Smartphone },
  { id: 'instapay', label: 'إنستاباي', icon: Building2 }
];

const PAYMENT_LABELS = {
  cash: 'نقدي (الدرج)',
  vodafone_cash: 'فودافون كاش',
  instapay: 'إنستاباي',
  split: 'دفع متعدد',
  bank: 'تحويل بنكي',
  fawry: 'فوري',
  obay: 'أوباي',
  masary: 'مصاري',
  deferred: 'آجل بالكامل'
};

function formatInvoicePaymentText(inv) {
  if (!inv) return '';
  if (Array.isArray(inv.paymentSplits) && inv.paymentSplits.length > 1) {
    return inv.paymentSplits
      .map((sp) => `${PAYMENT_LABELS[sp.method] || sp.method}: ${formatCurrency(sp.amount)}`)
      .join(' + ');
  }
  return PAYMENT_LABELS[inv.paymentMethod] || inv.paymentMethod || '';
}

const STATUS_BADGE_MAP = {
  paid: {
    label: 'مسددة',
    cls: 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
  },
  partial: {
    label: 'جزئي',
    cls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
  },
  unpaid: {
    label: 'آجل',
    cls: 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
  }
};

const SEARCH_SCOPE_TABS = [
  { id: 'all', label: 'الكل' },
  { id: 'products', label: 'منتجات' },
  { id: 'balances', label: 'أرصدة' }
];

const BALANCE_PROVIDER_FILTERS = [
  { id: 'all', label: 'كل الأرصدة' },
  { id: 'vodafone_cash', label: 'فودافون كاش' },
  { id: 'instapay', label: 'إنستاباي' },
  { id: 'bank', label: 'بنكي' },
  { id: 'fawry', label: 'فوري' },
  { id: 'masary', label: 'مصاري' },
  { id: 'obay', label: 'أوباي' }
];

const SPLIT_WIDTH_STORAGE_KEY = 'elaasar_sales_catalog_pct_v1';
const DEFAULT_CATALOG_PCT = 58;

function getNowInputValue() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

function toDateTimeLocalValue(isoStr) {
  const d = isoStr ? new Date(isoStr) : new Date();
  if (Number.isNaN(d.getTime())) return getNowInputValue();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 16);
}

const ITEMS_PER_PAGE = 8;

export default function SalesView() {
  const {
    salesInvoices,
    addSalesInvoice,
    updateSalesInvoice,
    renameSalesInvoice,
    updateSalesInvoiceCustomerName,
    deleteSalesInvoice,
    salesInvoiceDraft,
    setSalesInvoiceDraft,
    inventory,
    clients,
    shopWallets,
    instapayAccounts,
    bankAccountsList = [],
    instantBalanceAccounts = [],
    treasury = {},
    addPurchase,
    hasPermission,
    askConfirm,
    showToast
  } = useCash();

  const canSell = hasPermission('allowProductSale');
  const canEdit = hasPermission('allowEdit');
  const canDelete = hasPermission('allowDelete');
  const canViewCost = hasPermission('viewCostPrices');
  const canViewProfits = hasPermission('viewProfits');
  const canManagePurchases = hasPermission('allowPurchasesAndSuppliers');

  const [activeView, setActiveView] = useState(() => (canSell ? 'pos' : 'history'));
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [isRenamingModalInvoice, setIsRenamingModalInvoice] = useState(false);
  const [modalRenameDraft, setModalRenameDraft] = useState('');
  const [isEditingModalCustomer, setIsEditingModalCustomer] = useState(false);
  const [modalCustomerDraft, setModalCustomerDraft] = useState('');
  const [printCustomerOverride, setPrintCustomerOverride] = useState('');
  const [showQuickExpenseModal, setShowQuickExpenseModal] = useState(false);
  const [quickExpCategory, setQuickExpCategory] = useState('other');
  const [quickExpStatement, setQuickExpStatement] = useState('');
  const [quickExpAmount, setQuickExpAmount] = useState('');
  const [quickExpNotes, setQuickExpNotes] = useState('');
  const quickExpDialogRef = useRef(null);
  const shouldRenderQuickExpense = useDialogPresence(showQuickExpenseModal, quickExpDialogRef, {
    onRequestClose: () => setShowQuickExpenseModal(false)
  });
  const [copiedId, setCopiedId] = useState(null);
  const [openStatKeys, setOpenStatKeys] = useState([]); // Collapsible top 4 stat boxes (icons only by default)
  const [pinnedQuickIds, setPinnedQuickIds] = useState(() => readPinnedQuickProductIds());
  const [pinnedQuickBalanceKeys, setPinnedQuickBalanceKeys] = useState(() => readPinnedQuickBalanceKeys());
  const [hiddenQuickIds, setHiddenQuickIds] = useState(() => readHiddenQuickProductIds());
  const detailsDialogRef = useRef(null);
  const invoiceSectionRef = useRef(null);
  const workspaceRef = useRef(null);
  const [catalogWidthPct, setCatalogWidthPct] = useState(() => {
    const raw = Number(storage.getScopedMeta(SPLIT_WIDTH_STORAGE_KEY, String(DEFAULT_CATALOG_PCT)));
    return Number.isFinite(raw) ? Math.min(72, Math.max(35, raw)) : DEFAULT_CATALOG_PCT;
  });
  const [isResizingSplit, setIsResizingSplit] = useState(false);

  useEffect(() => {
    if (!isResizingSplit) return undefined;
    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    const updateWidthFromClientX = (clientX) => {
      if (!workspaceRef.current || typeof clientX !== 'number') return;
      const rect = workspaceRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      // In RTL, catalog is anchored on the right edge
      const distanceFromRight = rect.right - clientX;
      const nextPct = Math.round(Math.min(72, Math.max(35, (distanceFromRight / rect.width) * 100)) * 10) / 10;
      setCatalogWidthPct(nextPct);
    };

    const handleMouseMove = (ev) => updateWidthFromClientX(ev.clientX);
    const handleTouchMove = (ev) => {
      if (ev.touches?.[0]) updateWidthFromClientX(ev.touches[0].clientX);
    };
    const stopResize = () => {
      setIsResizingSplit(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('mouseup', stopResize);
    window.addEventListener('touchend', stopResize);

    return () => {
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('mouseup', stopResize);
      window.removeEventListener('touchend', stopResize);
    };
  }, [isResizingSplit]);

  useEffect(() => {
    storage.setScopedMeta(SPLIT_WIDTH_STORAGE_KEY, String(catalogWidthPct));
  }, [catalogWidthPct]);

  const startResizeSplit = (e) => {
    e.preventDefault();
    setIsResizingSplit(true);
  };

  const resetSplitWidth = () => {
    setCatalogWidthPct(DEFAULT_CATALOG_PCT);
  };

  const toggleStatKey = (key) => {
    setOpenStatKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleCloseDetails = () => {
    setSelectedInvoice(null);
    setIsRenamingModalInvoice(false);
    setIsEditingModalCustomer(false);
    setPrintCustomerOverride('');
  };

  useEffect(() => {
    setIsRenamingModalInvoice(false);
    setIsEditingModalCustomer(false);
    setPrintCustomerOverride('');
  }, [selectedInvoice?.id]);
  const shouldRenderDetails = useDialogPresence(Boolean(selectedInvoice), detailsDialogRef, {
    onRequestClose: handleCloseDetails
  });

  // Catalog & History Filters
  const [catalogTab, setCatalogTab] = useState('all'); // 'all' | 'phones' | 'accessories' | 'balances'
  const [balanceProviderFilter, setBalanceProviderFilter] = useState('all'); // 'all' | 'vodafone_cash' | 'instapay' | 'bank' | 'fawry' | 'masary' | 'obay'
  const [productSearch, setProductSearch] = useState('');
  const [quickFilterType, setQuickFilterType] = useState('all'); // 'all' | 'product' | 'balance'
  const [quickFilterSearch, setQuickFilterSearch] = useState('');
  const [quickPage, setQuickPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState(''); // '' (كل الأيام) | 'YYYY-MM-DD'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'paid' | 'partial' | 'unpaid'
  const [customerModeFilter, setCustomerModeFilter] = useState('all'); // 'all' | 'client' | 'walkin'
  const [currentPage, setCurrentPage] = useState(1);

  // Side POS Invoice Form State (persisted in CashContext draft across page switches)
  const [customerMode, setCustomerMode] = useState(() => salesInvoiceDraft?.customerMode || 'walkin');
  const [clientId, setClientId] = useState(() => salesInvoiceDraft?.clientId || '');
  const [clientSearch, setClientSearch] = useState(() => salesInvoiceDraft?.clientSearch || '');
  const [customerName, setCustomerName] = useState(() => salesInvoiceDraft?.customerName || '');
  const [customerPhone, setCustomerPhone] = useState(() => salesInvoiceDraft?.customerPhone || '');
  const [invoiceItems, setInvoiceItems] = useState(() =>
    Array.isArray(salesInvoiceDraft?.invoiceItems) ? salesInvoiceDraft.invoiceItems : []
  );
  const [discount, setDiscount] = useState(() => salesInvoiceDraft?.discount || '');
  const [paymentStatus, setPaymentStatus] = useState(() => salesInvoiceDraft?.paymentStatus || 'paid');
  const [paidAmount, setPaidAmount] = useState(() => salesInvoiceDraft?.paidAmount || '');
  const [selectedMethods, setSelectedMethods] = useState(() => {
    if (Array.isArray(salesInvoiceDraft?.selectedMethods) && salesInvoiceDraft.selectedMethods.length > 0) {
      return salesInvoiceDraft.selectedMethods;
    }
    return [salesInvoiceDraft?.paymentMethod && salesInvoiceDraft.paymentMethod !== 'split' ? salesInvoiceDraft.paymentMethod : 'cash'];
  });
  const [splitAmounts, setSplitAmounts] = useState(() => ({
    cash: salesInvoiceDraft?.splitAmounts?.cash || '',
    vodafone_cash: salesInvoiceDraft?.splitAmounts?.vodafone_cash || '',
    instapay: salesInvoiceDraft?.splitAmounts?.instapay || ''
  }));
  const [vfCustomWalletAmount, setVfCustomWalletAmount] = useState(
    () => salesInvoiceDraft?.vfCustomWalletAmount || ''
  );
  const paymentMethod = selectedMethods.length > 1 ? 'split' : (selectedMethods[0] || 'cash');
  const [shopWalletId, setShopWalletId] = useState(
    () => salesInvoiceDraft?.shopWalletId ?? shopWallets?.[0]?.id ?? ''
  );
  const [instapayAccountId, setInstapayAccountId] = useState(
    () => salesInvoiceDraft?.instapayAccountId ?? instapayAccounts?.[0]?.id ?? ''
  );
  const vodafoneCommissionCtrl = useClientCommission(
    salesInvoiceDraft?.vodafoneMode || 'deduct',
    salesInvoiceDraft?.vodafoneFactor || '0.99',
    { allowAdd: false }
  );
  const [customDate, setCustomDate] = useState(() =>
    salesInvoiceDraft?.isCustomDateManual && salesInvoiceDraft?.customDate
      ? salesInvoiceDraft.customDate
      : getNowInputValue()
  );
  const [isCustomDateManual, setIsCustomDateManual] = useState(() =>
    Boolean(salesInvoiceDraft?.isCustomDateManual)
  );
  const [invoiceName, setInvoiceName] = useState(() => salesInvoiceDraft?.invoiceName || '');
  const [notes, setNotes] = useState(() => salesInvoiceDraft?.notes || '');
  const [lastIssuedInvoice, setLastIssuedInvoice] = useState(null);
  const submitLockRef = useRef(false);
  const paidInputRef = useRef(null);

  // Keep invoice timestamp synced with live clock continuously unless manually overridden
  useEffect(() => {
    if (isCustomDateManual) return undefined;
    const syncLiveClock = () => {
      const next = getNowInputValue();
      setCustomDate((prev) => (prev === next ? prev : next));
    };
    syncLiveClock();
    const timer = window.setInterval(syncLiveClock, 10000);
    window.addEventListener('focus', syncLiveClock);
    document.addEventListener('visibilitychange', syncLiveClock);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncLiveClock);
      document.removeEventListener('visibilitychange', syncLiveClock);
    };
  }, [isCustomDateManual]);

  // Keep unfinished new invoice draft alive in CashContext when navigating between pages
  useEffect(() => {
    if (typeof setSalesInvoiceDraft !== 'function' || editingInvoice) return;
    const isEmptyDraft =
      invoiceItems.length === 0 &&
      customerMode === 'walkin' &&
      !clientId &&
      !clientSearch &&
      !customerName &&
      !customerPhone &&
      !discount &&
      paymentStatus === 'paid' &&
      !paidAmount &&
      selectedMethods.length === 1 &&
      selectedMethods[0] === 'cash' &&
      !vfCustomWalletAmount &&
      !isCustomDateManual &&
      !invoiceName &&
      !notes;
    if (isEmptyDraft) {
      setSalesInvoiceDraft(null);
      return;
    }
    setSalesInvoiceDraft({
      customerMode,
      clientId,
      clientSearch,
      customerName,
      customerPhone,
      invoiceItems,
      discount,
      paymentStatus,
      paidAmount,
      paymentMethod,
      selectedMethods,
      splitAmounts,
      vfCustomWalletAmount,
      shopWalletId,
      instapayAccountId,
      vodafoneMode: vodafoneCommissionCtrl.mode,
      vodafoneFactor: vodafoneCommissionCtrl.factor,
      customDate,
      isCustomDateManual,
      invoiceName,
      notes
    });
  }, [
    customerMode,
    clientId,
    clientSearch,
    customerName,
    customerPhone,
    invoiceItems,
    discount,
    paymentStatus,
    paidAmount,
    paymentMethod,
    selectedMethods,
    splitAmounts,
    vfCustomWalletAmount,
    shopWalletId,
    instapayAccountId,
    vodafoneCommissionCtrl.mode,
    vodafoneCommissionCtrl.factor,
    customDate,
    isCustomDateManual,
    invoiceName,
    notes,
    editingInvoice,
    setSalesInvoiceDraft
  ]);

  // While editing an existing invoice, restore its own deducted stock & balances into view-only availability
  const editingRestoredProductQtyMap = useMemo(() => {
    const map = new Map();
    if (!editingInvoice) return map;
    (editingInvoice.items || []).forEach((it) => {
      if (it?.itemType === 'balance' || !it?.productId || !it?.variantColor) return;
      const k = `${it.productId}:::${it.variantColor}`;
      map.set(k, (map.get(k) || 0) + (Number(it.quantity) || 0));
    });
    return map;
  }, [editingInvoice]);

  const editingRestoredBalanceMap = useMemo(() => {
    const map = new Map();
    if (!editingInvoice) return map;
    (editingInvoice.items || []).forEach((it) => {
      if (it?.itemType !== 'balance' || !it?.accountId) return;
      const k = `${it.balanceKind}:::${it.accountId}:::${it.balanceTarget || 'main'}`;
      map.set(k, (map.get(k) || 0) + (Number(it.amount) || 0));
    });
    return map;
  }, [editingInvoice]);

  const effectiveInventory = useMemo(() => {
    if (!editingInvoice || editingRestoredProductQtyMap.size === 0) return inventory || [];
    return (inventory || []).map((p) => {
      const variants = (p.variants || []).map((v) => {
        const addBack = editingRestoredProductQtyMap.get(`${p.id}:::${v.color}`) || 0;
        if (!addBack) return v;
        return { ...v, quantity: (Number(v.quantity) || 0) + addBack };
      });
      return {
        ...p,
        variants,
        totalQuantity: variants.reduce((s, v) => s + (Number(v.quantity) || 0), 0)
      };
    });
  }, [inventory, editingInvoice, editingRestoredProductQtyMap]);

  // Available inventory items (stock > 0)
  const availableProducts = useMemo(() => {
    return (effectiveInventory || []).filter((p) => {
      const variantsWithStock = (p.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
      return variantsWithStock.length > 0;
    });
  }, [effectiveInventory]);

  // All sellable shop balances (Vodafone Cash, InstaPay, Bank Accounts, Fawry / OPay / Masary)
  const availableBalances = useMemo(() => {
    const list = [];

    (shopWallets || []).forEach((w) => {
      const key = `vodafone_cash:::${w.id}:::main`;
      const bal = (Number(w?.balance) || 0) + (editingRestoredBalanceMap.get(key) || 0);
      if (bal <= 0) return;
      list.push({
        key,
        filterKey: 'vodafone_cash',
        balanceKind: 'vodafone_cash',
        accountId: w.id,
        balanceTarget: 'main',
        providerLabel: 'فودافون كاش',
        name: w.label?.trim() || w.phoneNumber || 'خط فودافون كاش',
        subLabel: w.phoneNumber || 'محفظة محل',
        availableBalance: bal,
        costRate: Number(w.balance) > 0 && w.costBalance !== undefined && w.costBalance !== null
          ? (Number(w.costBalance) || 0) / Number(w.balance)
          : (Number(w.lastCostRate) > 0 ? Number(w.lastCostRate) : 1)
      });
    });

    (instapayAccounts || []).forEach((a) => {
      const key = `instapay:::${a.id}:::main`;
      const bal = (Number(a?.balance) || 0) + (editingRestoredBalanceMap.get(key) || 0);
      if (bal <= 0) return;
      list.push({
        key,
        filterKey: 'instapay',
        balanceKind: 'instapay',
        accountId: a.id,
        balanceTarget: 'main',
        providerLabel: 'إنستاباي',
        name: a.accountName || a.bankName || 'حساب إنستاباي',
        subLabel: [a.bankName, a.handle || a.phone].filter(Boolean).join(' • ') || 'إنستاباي',
        availableBalance: bal,
        costRate: Number(a.balance) > 0 && a.costBalance !== undefined && a.costBalance !== null
          ? (Number(a.costBalance) || 0) / Number(a.balance)
          : (Number(a.lastCostRate) > 0 ? Number(a.lastCostRate) : 1)
      });
    });

    (bankAccountsList || []).forEach((b) => {
      const key = `bank:::${b.id}:::main`;
      const bal = (Number(b?.balance) || 0) + (editingRestoredBalanceMap.get(key) || 0);
      if (bal <= 0) return;
      list.push({
        key,
        filterKey: 'bank',
        balanceKind: 'bank',
        accountId: b.id,
        balanceTarget: 'main',
        providerLabel: 'حساب بنكي',
        name: b.accountName || b.bankName || 'حساب بنكي',
        subLabel: [b.bankName, b.accountNumber].filter(Boolean).join(' • ') || 'بنكي',
        availableBalance: bal,
        costRate: 1
      });
    });

    (instantBalanceAccounts || []).forEach((acc) => {
      const provLabel = getInstantProvider(acc.provider)?.label || acc.provider || 'رصيد فوري';
      const baseName = acc.label?.trim() || acc.phoneNumber || provLabel;
      const key = `instant:::${acc.id}:::main`;
      const mainBal = (Number(acc?.balance) || 0) + (editingRestoredBalanceMap.get(key) || 0);
      if (mainBal > 0) {
        list.push({
          key,
          filterKey: acc.provider || 'fawry',
          balanceKind: 'instant',
          accountId: acc.id,
          balanceTarget: 'main',
          providerLabel: provLabel,
          name: baseName,
          subLabel: acc.phoneNumber || provLabel,
          availableBalance: mainBal,
          costRate: Number(acc?.balance) > 0 && acc.costBalance !== undefined && acc.costBalance !== null
            ? (Number(acc.costBalance) || 0) / Number(acc.balance)
            : (Number(acc.lastCostRate) > 0 ? Number(acc.lastCostRate) : 1)
        });
      }
    });

    return list;
  }, [shopWallets, instapayAccounts, bankAccountsList, instantBalanceAccounts, editingRestoredBalanceMap]);

  // Quick Products & Balances section: Pinned items + repeated products (minus user-removed ones)
  const togglePinQuickProduct = (prod) => {
    if (!prod?.id) return;
    const { nextIds, added } = togglePinnedQuickProductId(prod.id);
    setPinnedQuickIds(nextIds);
    setHiddenQuickIds(readHiddenQuickProductIds());
    showToast(
      added
        ? `تمت إضافة "${prod.name}" للمنتجات السريعة`
        : `تمت إزالة "${prod.name}" من المنتجات السريعة`
    );
  };

  const togglePinQuickBalance = (bal) => {
    if (!bal?.key) return;
    const { nextKeys, added } = togglePinnedQuickBalanceKey(bal.key);
    setPinnedQuickBalanceKeys(nextKeys);
    showToast(
      added
        ? `تمت إضافة رصيد "${bal.name}" للسريع`
        : `تمت إزالة رصيد "${bal.name}" من السريع`
    );
  };

  const removeProductFromQuick = (prod) => {
    if (!prod?.id) return;
    if (pinnedQuickIds.includes(prod.id)) {
      const { nextIds } = togglePinnedQuickProductId(prod.id);
      setPinnedQuickIds(nextIds);
    }
    const nextHidden = hideQuickProductId(prod.id);
    setHiddenQuickIds(nextHidden);
    showToast(`تمت إزالة "${prod.name}" من المنتجات السريعة`);
  };

  const quickItems = useMemo(() => {
    const freqMap = new Map();
    (salesInvoices || []).forEach((inv) => {
      (inv.items || []).forEach((it) => {
        if (!it?.productId || it.itemType === 'balance') return;
        const prev = freqMap.get(it.productId) || { count: 0, qty: 0 };
        freqMap.set(it.productId, {
          count: prev.count + 1,
          qty: prev.qty + (Number(it.quantity) || 1)
        });
      });
    });

    const hiddenSet = new Set(hiddenQuickIds);
    const pinnedProdSet = new Set(pinnedQuickIds);

    const pinnedBalances = pinnedQuickBalanceKeys
      .map((key) => availableBalances.find((b) => b.key === key))
      .filter(Boolean)
      .map((bal) => ({ kind: 'balance', key: bal.key, bal, isPinned: true }));

    const withStats = availableProducts.map((p) => {
      const stat = freqMap.get(p.id) || { count: 0, qty: 0 };
      const totalStock = (p.variants || []).reduce((s, v) => s + (Number(v.quantity) || 0), 0);
      return {
        kind: 'product',
        key: `prod:${p.id}`,
        prod: p,
        isPinned: pinnedProdSet.has(p.id),
        repeatCount: stat.count,
        soldQty: stat.qty,
        totalStock
      };
    });

    const pinnedProds = pinnedQuickIds
      .map((id) => withStats.find((x) => x.prod.id === id))
      .filter(Boolean);

    const repeatedProds = withStats
      .filter((x) => !pinnedProdSet.has(x.prod.id) && !hiddenSet.has(x.prod.id) && x.repeatCount > 0)
      .sort((a, b) => b.repeatCount - a.repeatCount || b.soldQty - a.soldQty || b.totalStock - a.totalStock)
      .slice(0, 20);

    return [...pinnedBalances, ...pinnedProds, ...repeatedProds];
  }, [salesInvoices, availableProducts, availableBalances, pinnedQuickIds, pinnedQuickBalanceKeys, hiddenQuickIds]);

  const quickItemCounts = useMemo(() => {
    let products = 0;
    let balances = 0;
    quickItems.forEach((it) => {
      if (it.kind === 'balance') balances += 1;
      else products += 1;
    });
    return { total: quickItems.length, products, balances };
  }, [quickItems]);

  const filteredQuickItems = useMemo(() => {
    const q = convertArabicDigits(quickFilterSearch).trim().toLowerCase();
    return quickItems.filter((entry) => {
      if (quickFilterType !== 'all' && entry.kind !== quickFilterType) return false;
      if (!q) return true;
      if (entry.kind === 'balance') {
        const b = entry.bal;
        return `${b.name || ''} ${b.providerLabel || ''} ${b.subLabel || ''}`.toLowerCase().includes(q);
      }
      const p = entry.prod;
      return `${p.name || ''} ${p.brand || ''} ${p.category || ''}`.toLowerCase().includes(q);
    });
  }, [quickItems, quickFilterType, quickFilterSearch]);

  const QUICK_PAGE_SIZE = 10;
  const quickTotalPages = Math.max(1, Math.ceil(filteredQuickItems.length / QUICK_PAGE_SIZE));
  const safeQuickPage = Math.min(quickPage, quickTotalPages);
  const paginatedQuickItems = useMemo(
    () =>
      filteredQuickItems.slice(
        (safeQuickPage - 1) * QUICK_PAGE_SIZE,
        safeQuickPage * QUICK_PAGE_SIZE
      ),
    [filteredQuickItems, safeQuickPage]
  );

  const hasActiveSearch = Boolean(
    productSearch.trim() || catalogTab === 'balances' || balanceProviderFilter !== 'all'
  );

  const filteredProductsForCatalog = useMemo(() => {
    if (catalogTab === 'balances') return [];
    const q = convertArabicDigits(productSearch).trim().toLowerCase();
    if (!q) return [];
    return availableProducts.filter((p) => {
      const variantColors = (p.variants || [])
        .filter((v) => (Number(v.quantity) || 0) > 0)
        .map((v) => v.color || '')
        .join(' ');
      return `${p.name || ''} ${p.brand || ''} ${p.category || ''} ${variantColors}`
        .toLowerCase()
        .includes(q);
    });
  }, [availableProducts, catalogTab, productSearch]);

  const filteredBalancesForCatalog = useMemo(() => {
    if (catalogTab === 'products') return [];
    const q = convertArabicDigits(productSearch).trim().toLowerCase();
    if (!q && catalogTab !== 'balances' && balanceProviderFilter === 'all') return [];
    return availableBalances.filter((b) => {
      if (balanceProviderFilter !== 'all' && b.filterKey !== balanceProviderFilter) return false;
      if (!q) return true;
      return `${b.name} ${b.providerLabel} ${b.subLabel}`.toLowerCase().includes(q);
    });
  }, [availableBalances, catalogTab, balanceProviderFilter, productSearch]);

  // Only regular clients ("عملاء عاديين") appear in sales invoice customer selection
  const regularClients = useMemo(() => {
    return (clients || []).filter((c) => normalizeClientTier(c?.clientTier) === 'regular');
  }, [clients]);

  const filteredClientsForSelect = useMemo(() => {
    const q = convertArabicDigits(clientSearch).trim().toLowerCase();
    if (!q) return regularClients;
    return regularClients.filter((c) => {
      const phones = (c.wallets || []).map((w) => w.phoneNumber || '').join(' ');
      return `${c.name || ''} ${c.whatsappPhone || ''} ${phones}`.toLowerCase().includes(q);
    });
  }, [regularClients, clientSearch]);

  const selectedClientObj = useMemo(
    () => regularClients.find((c) => c.id === clientId) || null,
    [regularClients, clientId]
  );

  // Default sub-account selection when payment method changes
  useEffect(() => {
    if (selectedMethods.includes('vodafone_cash') && !shopWalletId && shopWallets?.length > 0) {
      setShopWalletId(shopWallets[0].id);
    }
    if (selectedMethods.includes('instapay') && !instapayAccountId && instapayAccounts?.length > 0) {
      setInstapayAccountId(instapayAccounts[0].id);
    }
  }, [selectedMethods, shopWallets, instapayAccounts, shopWalletId, instapayAccountId]);

  const resetSideInvoice = () => {
    setEditingInvoice(null);
    setCustomerMode('walkin');
    setClientId('');
    setClientSearch('');
    setCustomerName('');
    setCustomerPhone('');
    setInvoiceItems([]);
    setDiscount('');
    setPaymentStatus('paid');
    setPaidAmount('');
    setSelectedMethods(['cash']);
    setSplitAmounts({ cash: '', vodafone_cash: '', instapay: '' });
    setVfCustomWalletAmount('');
    setShopWalletId(shopWallets?.[0]?.id || '');
    setInstapayAccountId(instapayAccounts?.[0]?.id || '');
    vodafoneCommissionCtrl.reset('deduct', '0.99');
    setIsCustomDateManual(false);
    setCustomDate(getNowInputValue());
    setInvoiceName('');
    setNotes('');
    if (typeof setSalesInvoiceDraft === 'function') {
      setSalesInvoiceDraft(null);
    }
    submitLockRef.current = false;
  };

  const navigateSalesView = (nextView) => {
    setActiveView(nextView);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleStartEditInvoice = (inv) => {
    if (!canEdit || !canSell || !inv) {
      showToast('ليس لديك صلاحية تعديل الفواتير', 'error');
      return;
    }
    const mode = inv.customerMode === 'client' ? 'client' : 'walkin';
    const nominalPaidFromSplits =
      Array.isArray(inv.paymentSplits) && inv.paymentSplits.length > 0
        ? Number(inv.paymentSplits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0).toFixed(2))
        : (Number(inv.paidAmount) || 0);
    const nextStatus =
      mode === 'client'
        ? (nominalPaidFromSplits <= 0
            ? 'unpaid'
            : nominalPaidFromSplits < (Number(inv.netTotal) || 0) - 0.01
            ? 'partial'
            : 'paid')
        : 'paid';
    const mappedItems = (inv.items || []).map((it, idx) => {
      if (it?.itemType === 'balance') {
        return {
          key: `edit-bal-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
          itemType: 'balance',
          balanceKind: it.balanceKind,
          accountId: it.accountId,
          balanceTarget: it.balanceTarget || 'main',
          amount: String(Number(it.amount) || ''),
          unitPrice: String(Number(it.unitPrice) ?? ''),
          priceTouched: true
        };
      }
      return {
        key: `edit-line-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
        itemType: 'product',
        productId: it.productId,
        variantColor: it.variantColor || '',
        quantity: Math.max(1, Number(it.quantity) || 1),
        unitPrice: String(Number(it.unitPrice) ?? '')
      };
    });

    setEditingInvoice(inv);
    setCustomerMode(mode);
    setClientId(mode === 'client' ? (inv.clientId || '') : '');
    setClientSearch('');
    setCustomerName(mode === 'walkin' ? (inv.customerName && inv.customerName !== 'عميل نقدي' ? inv.customerName : '') : '');
    setCustomerPhone(mode === 'walkin' ? (inv.customerPhone || '') : '');
    setInvoiceItems(mappedItems);
    setDiscount(Number(inv.discount) > 0 ? String(inv.discount) : '');
    setPaymentStatus(nextStatus);
    setPaidAmount(mode === 'client' ? String(nominalPaidFromSplits) : '');

    if (Array.isArray(inv.paymentSplits) && inv.paymentSplits.length > 0) {
      const methods = Array.from(new Set(inv.paymentSplits.map((sp) => sp.method).filter((m) => ['cash', 'vodafone_cash', 'instapay'].includes(m))));
      const nextMethods = methods.length > 0 ? methods : ['cash'];
      setSelectedMethods(nextMethods);
      const nextSplits = { cash: '', vodafone_cash: '', instapay: '' };
      inv.paymentSplits.forEach((sp) => {
        if (sp?.method && nextSplits[sp.method] !== undefined) {
          nextSplits[sp.method] = String(Number(sp.amount) || 0);
        }
      });
      setSplitAmounts(nextSplits);
      const vfSp = inv.paymentSplits.find((sp) => sp.method === 'vodafone_cash');
      if (vfSp && Number(vfSp.amount) > 0) {
        const collected = Number(vfSp.collectedAmount ?? vfSp.amount) || 0;
        const comm = Number(vfSp.commission) || 0;
        if (comm < 0) {
          const ratio = collected / Number(vfSp.amount);
          vodafoneCommissionCtrl.reset('deduct', String(Number(ratio.toFixed(4))));
        } else {
          vodafoneCommissionCtrl.reset('none', '0.99');
        }
        setVfCustomWalletAmount(comm !== 0 ? String(collected) : '');
      } else {
        vodafoneCommissionCtrl.reset('deduct', '0.99');
        setVfCustomWalletAmount('');
      }
      setShopWalletId(vfSp?.shopWalletId || inv.shopWalletId || shopWallets?.[0]?.id || '');
      const instaSp = inv.paymentSplits.find((sp) => sp.method === 'instapay');
      setInstapayAccountId(instaSp?.instapayAccountId || inv.instapayAccountId || instapayAccounts?.[0]?.id || '');
    } else {
      const singleMethod = inv.paymentMethod && inv.paymentMethod !== 'deferred' && inv.paymentMethod !== 'split' ? inv.paymentMethod : 'cash';
      setSelectedMethods([singleMethod]);
      setSplitAmounts({ cash: '', vodafone_cash: '', instapay: '' });
      setShopWalletId(inv.shopWalletId || shopWallets?.[0]?.id || '');
      setInstapayAccountId(inv.instapayAccountId || instapayAccounts?.[0]?.id || '');

      if (singleMethod === 'vodafone_cash' && Number(inv.paidAmount) > 0) {
        const collected = Number(inv.walletCollectedAmount ?? (Number(inv.paidAmount) + Number(inv.vodafoneCommission || 0)));
        if (Number(inv.vodafoneCommission) < 0) {
          const ratio = collected / Number(inv.paidAmount);
          vodafoneCommissionCtrl.reset('deduct', String(Number(ratio.toFixed(4))));
        } else {
          vodafoneCommissionCtrl.reset('none', '0.99');
        }
        setVfCustomWalletAmount(Number(inv.vodafoneCommission) !== 0 ? String(collected) : '');
      } else {
        vodafoneCommissionCtrl.reset('deduct', '0.99');
        setVfCustomWalletAmount('');
      }
    }

    setIsCustomDateManual(true);
    setCustomDate(toDateTimeLocalValue(inv.date));
    setInvoiceName(inv.invoiceName || '');
    setNotes(inv.notes || '');
    setSelectedInvoice(null);
    setLastIssuedInvoice(null);
    navigateSalesView('pos');
    showToast(`وضع تعديل الفاتورة (${inv.invoiceNumber}) — عدّل البنود ثم اضغط حفظ التعديل`, 'info');
  };

  const handleAddProductToInvoice = (prod, preferredColor = null) => {
    if (!canSell) {
      showToast('ليس لديك صلاحية إصدار فواتير البيع', 'error');
      return;
    }
    const variantsWithStock = (prod?.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
    if (variantsWithStock.length === 0) return;

    const getAllocatedInList = (list, color) =>
      list
        .filter((it) => it.itemType !== 'balance' && it.productId === prod.id && it.variantColor === color)
        .reduce((s, it) => s + (Number(it.quantity) || 0), 0);

    const targetVar = preferredColor
      ? variantsWithStock.find((v) => v.color === preferredColor) || variantsWithStock[0]
      : (
          variantsWithStock.find((v) => (Number(v.quantity) || 0) - getAllocatedInList(invoiceItems, v.color) > 0) ||
          variantsWithStock[0]
        );
    if (!targetVar) return;

    const maxStock = Number(targetVar.quantity) || 0;
    const allocatedInTarget = getAllocatedInList(invoiceItems, targetVar.color);
    if (allocatedInTarget + 1 > maxStock) {
      showToast(
        preferredColor
          ? `تم الوصول للحد الأقصى المتاح من ${prod.name} (${targetVar.color})`
          : `تم الوصول للحد الأقصى المتاح من جميع ألوان ${prod.name}`,
        'warning'
      );
      return;
    }

    setInvoiceItems((prev) => {
      const existingIdx = prev.findIndex(
        (it) => it.itemType !== 'balance' && it.productId === prod.id && it.variantColor === targetVar.color
      );
      if (existingIdx !== -1) {
        const currentAlloc = getAllocatedInList(prev, targetVar.color);
        if (currentAlloc + 1 <= maxStock) {
          return prev.map((it, idx) => (idx === existingIdx ? { ...it, quantity: Number(it.quantity) + 1 } : it));
        }
      }
      return [
        ...prev,
        {
          key: `line-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          itemType: 'product',
          productId: prod.id,
          variantColor: targetVar.color,
          quantity: 1,
          unitPrice: String(Number(prod.salePrice) || 0)
        }
      ];
    });
  };

  const handleAddProductVariantLine = (afterKey, prod) => {
    if (!canSell || !prod) return;
    const variantsWithStock = (prod?.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
    if (variantsWithStock.length === 0) return;

    const currentRow = invoiceItems.find((it) => it.key === afterKey);
    const getAllocated = (color) =>
      invoiceItems
        .filter((it) => it.itemType !== 'balance' && it.productId === prod.id && it.variantColor === color)
        .reduce((s, it) => s + (Number(it.quantity) || 0), 0);

    const nextVar =
      variantsWithStock.find(
        (v) => v.color !== currentRow?.variantColor && (Number(v.quantity) || 0) - getAllocated(v.color) > 0
      ) ||
      variantsWithStock.find((v) => (Number(v.quantity) || 0) - getAllocated(v.color) > 0);

    if (!nextVar) {
      showToast(`لا توجد كمية متبقية من ألوان أخرى لـ ${prod.name}`, 'warning');
      return;
    }

    const newRow = {
      key: `line-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      itemType: 'product',
      productId: prod.id,
      variantColor: nextVar.color,
      quantity: 1,
      unitPrice: currentRow?.unitPrice || String(Number(prod.salePrice) || 0)
    };

    setInvoiceItems((prev) => {
      const idx = prev.findIndex((it) => it.key === afterKey);
      if (idx === -1) return [...prev, newRow];
      return [...prev.slice(0, idx + 1), newRow, ...prev.slice(idx + 1)];
    });
  };

  const handleAddBalanceToInvoice = (balItem) => {
    if (!canSell) {
      showToast('ليس لديك صلاحية إصدار فواتير البيع', 'error');
      return;
    }
    if (!balItem || balItem.availableBalance <= 0) return;

    setInvoiceItems((prev) => {
      const existing = prev.find(
        (it) =>
          it.itemType === 'balance' &&
          it.balanceKind === balItem.balanceKind &&
          it.accountId === balItem.accountId &&
          it.balanceTarget === balItem.balanceTarget
      );
      if (existing) {
        showToast(`"${balItem.name}" مضاف بالفعل في الفاتورة — يمكنك تعديل قيمة الرصيد مباشرة`, 'info');
        return prev;
      }
      return [
        ...prev,
        {
          key: `bal-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          itemType: 'balance',
          balanceKind: balItem.balanceKind,
          accountId: balItem.accountId,
          balanceTarget: balItem.balanceTarget,
          amount: '',
          unitPrice: '',
          priceTouched: false
        }
      ];
    });
  };

  const handleRemoveLineItem = (key) => {
    setInvoiceItems((prev) => prev.filter((it) => it.key !== key));
  };

  const handleUpdateLineItem = (key, patch) => {
    setInvoiceItems((prev) =>
      prev.map((it) => {
        if (it.key !== key) return it;
        const updated = { ...it, ...patch };
        if (it.itemType === 'balance') {
          if (patch.amount !== undefined && !updated.priceTouched && patch.unitPrice === undefined) {
            updated.unitPrice = patch.amount;
          }
          if (patch.unitPrice !== undefined) {
            updated.priceTouched = true;
          }
          return updated;
        }
        if (patch.productId !== undefined && patch.productId !== it.productId) {
          const prod = availableProducts.find((p) => p.id === patch.productId);
          const firstVar = (prod?.variants || []).find((v) => (Number(v.quantity) || 0) > 0);
          updated.variantColor = firstVar?.color || '';
          updated.unitPrice = prod ? String(Number(prod.salePrice) || 0) : '';
          updated.quantity = 1;
        } else if (patch.variantColor !== undefined && patch.variantColor !== it.variantColor) {
          const prod = availableProducts.find((p) => p.id === updated.productId);
          const targetVar = (prod?.variants || []).find((v) => v.color === patch.variantColor);
          const otherAllocated = prev
            .filter((o) => o.key !== key && o.itemType !== 'balance' && o.productId === updated.productId && o.variantColor === patch.variantColor)
            .reduce((s, o) => s + (Number(o.quantity) || 0), 0);
          const maxForColor = Math.max(1, (Number(targetVar?.quantity) || 1) - otherAllocated);
          if ((Number(updated.quantity) || 1) > maxForColor) {
            updated.quantity = maxForColor;
          }
        }
        return updated;
      })
    );
  };

  // Stock & Balance usage maps across all lines to prevent over-allocation
  const allocatedByVariant = useMemo(() => {
    const map = new Map();
    invoiceItems.forEach((it) => {
      if (it.itemType === 'balance' || !it.productId || !it.variantColor) return;
      const k = `${it.productId}:::${it.variantColor}`;
      map.set(k, (map.get(k) || 0) + Math.max(0, Number(it.quantity) || 0));
    });
    return map;
  }, [invoiceItems]);

  const allocatedByBalanceKey = useMemo(() => {
    const map = new Map();
    invoiceItems.forEach((it) => {
      if (it.itemType !== 'balance' || !it.accountId) return;
      const k = `${it.balanceKind}:::${it.accountId}:::${it.balanceTarget || 'main'}`;
      map.set(k, (map.get(k) || 0) + Math.max(0, Number(convertArabicDigits(String(it.amount || '0'))) || 0));
    });
    return map;
  }, [invoiceItems]);

  // Invoice live math
  const invoiceCalculation = useMemo(() => {
    let subtotal = 0;
    let totalCost = 0;
    let totalQty = 0;
    let selectedItemsCount = 0;
    let hasStockError = false;
    let hasLossWarning = false;

    const enriched = invoiceItems.map((it) => {
      if (it.itemType === 'balance') {
        const balKey = `${it.balanceKind}:::${it.accountId}:::${it.balanceTarget || 'main'}`;
        const balAcc = availableBalances.find((b) => b.key === balKey) || null;
        const availableBal = Number(balAcc?.availableBalance) || 0;
        const totalAllocatedBal = allocatedByBalanceKey.get(balKey) || 0;
        const amountNum = Math.max(0, Number(convertArabicDigits(String(it.amount || '0'))) || 0);
        const unitPrice = Math.max(0, Number(convertArabicDigits(String(it.unitPrice || '0'))) || 0);
        const lineCost = Number((amountNum * (Number(balAcc?.costRate) || 1)).toFixed(2));
        const lineTotal = Number(unitPrice.toFixed(2));
        const invalidBal = !balAcc || amountNum <= 0 || totalAllocatedBal > availableBal + 0.009;
        const belowCost = amountNum > 0 && lineCost > 0 && lineTotal < lineCost;
        if (balAcc && amountNum > 0) selectedItemsCount += 1;
        if (invalidBal) hasStockError = true;
        if (belowCost) hasLossWarning = true;
        subtotal += lineTotal;
        totalCost += lineCost;
        if (balAcc && amountNum > 0) totalQty += 1;

        return {
          ...it,
          isSelected: Boolean(balAcc && amountNum > 0),
          balAcc,
          availableBal,
          amountNum,
          qty: 1,
          unitPrice,
          unitCost: lineCost,
          lineTotal,
          lineCost,
          overStock: invalidBal,
          belowCost
        };
      }

      const isSelected = Boolean(it.productId);
      const prod = isSelected ? (effectiveInventory || []).find((p) => p.id === it.productId) || null : null;
      const variant = prod ? (prod.variants || []).find((v) => v.color === it.variantColor) || null : null;
      const variantStock = Number(variant?.quantity) || 0;
      const totalAllocatedForKey =
        it.productId && it.variantColor
          ? allocatedByVariant.get(`${it.productId}:::${it.variantColor}`) || 0
          : 0;
      const qty = Math.max(1, Math.floor(Number(convertArabicDigits(String(it.quantity || '1'))) || 1));
      const unitPrice = Math.max(0, Number(convertArabicDigits(String(it.unitPrice || '0'))) || 0);
      const unitCost = Number(prod?.costPrice) || 0;
      const lineTotal = isSelected ? Number((qty * unitPrice).toFixed(2)) : 0;
      const lineCost = isSelected ? Number((qty * unitCost).toFixed(2)) : 0;
      const overStock = isSelected && (!prod || !variant || totalAllocatedForKey > variantStock || qty <= 0);
      const belowCost = isSelected && unitCost > 0 && unitPrice < unitCost;
      if (isSelected) selectedItemsCount += 1;
      if (overStock) hasStockError = true;
      if (belowCost) hasLossWarning = true;
      subtotal += lineTotal;
      totalCost += lineCost;
      if (isSelected) totalQty += qty;
      return {
        ...it,
        isSelected,
        prod,
        variant,
        variantStock,
        totalAllocatedForKey,
        qty,
        unitPrice,
        unitCost,
        lineTotal,
        lineCost,
        overStock,
        belowCost
      };
    });

    subtotal = Number(subtotal.toFixed(2));
    totalCost = Number(totalCost.toFixed(2));
    const discountNum = Math.min(subtotal, Math.max(0, Number(convertArabicDigits(discount)) || 0));
    const netTotal = Math.max(0, Number((subtotal - discountNum).toFixed(2)));
    const isBelowTotalCost = totalCost > 0 && netTotal < totalCost;

    const effectiveStatus = customerMode === 'client' ? paymentStatus : 'paid';
    const isSplitMode = selectedMethods.length > 1;
    let effectivePaid = netTotal;
    if (effectiveStatus === 'unpaid') effectivePaid = 0;
    else if (effectiveStatus === 'partial') {
      effectivePaid = Math.min(netTotal, Math.max(0, Number(convertArabicDigits(paidAmount)) || 0));
    }
    const remainingAmount = Math.max(0, Number((netTotal - effectivePaid).toFixed(2)));

    const resolvedSplits =
      effectivePaid <= 0
        ? []
        : isSplitMode
        ? selectedMethods.map((mId) => {
            const amt = Math.max(0, Number(convertArabicDigits(splitAmounts[mId] || '0')) || 0);
            return { method: mId, amount: Number(amt.toFixed(2)) };
          })
        : [{ method: selectedMethods[0] || 'cash', amount: Number(effectivePaid.toFixed(2)) }];

    const splitTotalPaid = Number(resolvedSplits.reduce((s, sp) => s + sp.amount, 0).toFixed(2));
    const vfShareAmount =
      resolvedSplits.find((sp) => sp.method === 'vodafone_cash')?.amount || 0;
    const resolvedVodafoneMode = vodafoneCommissionCtrl.mode === 'add' ? 'deduct' : vodafoneCommissionCtrl.mode;
    const vodafoneCommCalc =
      vfShareAmount > 0
        ? calculateMultiplierCommission(vfShareAmount, resolvedVodafoneMode, vodafoneCommissionCtrl.factor)
        : { finalAmount: 0, commissionAmount: 0, effectiveMode: 'none' };
    const autoVfWalletAmount =
      vfShareAmount > 0
        ? Math.max(0, Math.min(vfShareAmount, Number(vodafoneCommCalc.finalAmount.toFixed(2))))
        : 0;
    const hasManualVfAmount = vfCustomWalletAmount !== '';
    const vfCollectedAmount =
      vfShareAmount > 0
        ? (hasManualVfAmount
            ? Math.max(0, Number(convertArabicDigits(vfCustomWalletAmount)) || 0)
            : autoVfWalletAmount)
        : 0;
    const vodafoneCommission =
      vfShareAmount > 0
        ? Number((vfCollectedAmount - vfShareAmount).toFixed(2))
        : 0;
    const walletCollectedAmount = Number(
      resolvedSplits
        .reduce((s, sp) => s + (sp.method === 'vodafone_cash' ? vfCollectedAmount : sp.amount), 0)
        .toFixed(2)
    );
    const hasSplitMismatch =
      effectivePaid > 0 &&
      isSplitMode &&
      Math.abs(splitTotalPaid - effectivePaid) > 0.05 &&
      !(
        vodafoneCommission < 0 &&
        splitTotalPaid >= effectivePaid - 0.05 &&
        walletCollectedAmount <= effectivePaid + 0.05 &&
        (customerMode === 'client' || Math.abs(walletCollectedAmount - effectivePaid) <= 0.05)
      );
    const {
      settledPaidAmount,
      remainingAmount: settledRemainingAmount,
      paymentStatus: settledPaymentStatus
    } = computeSalesInvoiceSettlement({
      netTotal,
      nominalPaid: effectivePaid,
      walletCollectedAmount: effectivePaid > 0 ? walletCollectedAmount : 0,
      isClientMode: customerMode === 'client'
    });
    const enrichedSplits = resolvedSplits
      .filter((sp) => sp.amount > 0)
      .map((sp) => ({
        method: sp.method,
        amount: sp.amount,
        walletDepositAmount: sp.amount,
        collectedAmount: sp.method === 'vodafone_cash' ? vfCollectedAmount : sp.amount,
        commission: sp.method === 'vodafone_cash' ? vodafoneCommission : 0,
        shopWalletId: sp.method === 'vodafone_cash' ? shopWalletId : null,
        instapayAccountId: sp.method === 'instapay' ? instapayAccountId : null
      }));

    return {
      enriched,
      selectedItemsCount,
      subtotal,
      totalCost,
      totalQty,
      discountNum,
      netTotal,
      isBelowTotalCost,
      effectiveStatus,
      settledPaymentStatus,
      effectivePaid,
      effectiveCollectedPaid: settledPaidAmount,
      remainingAmount: settledRemainingAmount,
      isSplitMode,
      splitTotalPaid,
      hasSplitMismatch,
      vfShareAmount,
      autoVfWalletAmount,
      vfCollectedAmount,
      vodafoneCommission,
      walletCollectedAmount,
      enrichedSplits,
      hasStockError,
      hasLossWarning
    };
  }, [
    invoiceItems,
    effectiveInventory,
    availableBalances,
    allocatedByVariant,
    allocatedByBalanceKey,
    discount,
    customerMode,
    paymentStatus,
    paidAmount,
    selectedMethods,
    splitAmounts,
    vfCustomWalletAmount,
    shopWalletId,
    instapayAccountId,
    vodafoneCommissionCtrl.mode,
    vodafoneCommissionCtrl.factor
  ]);

  const vfCommissionProxy = useMemo(
    () => ({
      ...vodafoneCommissionCtrl,
      selectMode: (nextMode) => {
        setVfCustomWalletAmount('');
        vodafoneCommissionCtrl.selectMode(nextMode);
      },
      changeFactor: (val) => {
        setVfCustomWalletAmount('');
        vodafoneCommissionCtrl.changeFactor(val);
      }
    }),
    [vodafoneCommissionCtrl]
  );

  // Payment method toggles & split amount handlers
  const handleSelectSingleMethod = (methodId) => {
    setSelectedMethods([methodId]);
    setSplitAmounts({ cash: '', vodafone_cash: '', instapay: '' });
    if (methodId !== 'vodafone_cash') setVfCustomWalletAmount('');
  };

  const handleAddSplitMethod = (methodId) => {
    setSelectedMethods((prev) => {
      if (prev.includes(methodId)) return prev;
      const next = [...prev, methodId];
      if (prev.length === 1) {
        const prevId = prev[0];
        const targetTotal = invoiceCalculation.effectivePaid;
        setSplitAmounts((cur) => ({
          ...cur,
          [prevId]: targetTotal > 0 ? String(targetTotal) : '',
          [methodId]: ''
        }));
      }
      return next;
    });
  };

  const handleRemoveSplitMethod = (methodId) => {
    setSelectedMethods((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((m) => m !== methodId);
      setSplitAmounts((cur) => {
        const updated = { ...cur, [methodId]: '' };
        if (next.length === 1) {
          return { cash: '', vodafone_cash: '', instapay: '' };
        }
        return updated;
      });
      if (methodId === 'vodafone_cash') setVfCustomWalletAmount('');
      return next;
    });
  };

  const handleSplitAmountChange = (methodId, rawVal) => {
    const cleaned = convertArabicDigits(rawVal).replace(/[^0-9.]/g, '');
    const typedNum = Number(cleaned) || 0;
    const resolvedVfMode = vodafoneCommissionCtrl.mode === 'add' ? 'deduct' : vodafoneCommissionCtrl.mode;
    const calcVfNet = (nominal) => {
      if (nominal <= 0) return 0;
      const calc = calculateMultiplierCommission(nominal, resolvedVfMode, vodafoneCommissionCtrl.factor);
      return Math.max(0, Math.min(nominal, Number(calc.finalAmount.toFixed(2))));
    };
    setSplitAmounts((prev) => {
      const next = { ...prev, [methodId]: cleaned };
      if (customerMode === 'walkin' && selectedMethods.length === 2) {
        const otherId = selectedMethods.find((m) => m !== methodId);
        if (otherId) {
          if (methodId === 'vodafone_cash') {
            const effVf = vfCustomWalletAmount !== ''
              ? Math.max(0, Number(convertArabicDigits(vfCustomWalletAmount)) || 0)
              : calcVfNet(typedNum);
            const remainder = Math.max(0, Number((invoiceCalculation.netTotal - effVf).toFixed(2)));
            next[otherId] = String(remainder);
          } else if (otherId === 'vodafone_cash') {
            const existingVf = Number(convertArabicDigits(String(prev.vodafone_cash || '0'))) || 0;
            const existingVfNet = vfCustomWalletAmount !== ''
              ? Math.max(0, Number(convertArabicDigits(vfCustomWalletAmount)) || 0)
              : calcVfNet(existingVf);
            if (!(existingVf > 0 && Math.abs(existingVfNet + typedNum - invoiceCalculation.netTotal) <= 0.05)) {
              const remainder = Math.max(0, Number((invoiceCalculation.netTotal - typedNum).toFixed(2)));
              next[otherId] = String(remainder);
            }
          } else {
            const remainder = Math.max(0, Number((invoiceCalculation.netTotal - typedNum).toFixed(2)));
            next[otherId] = String(remainder);
          }
        }
      }
      if (customerMode === 'client') {
        const net = invoiceCalculation.netTotal;
        const totalSplits = selectedMethods.reduce(
          (sum, id) => sum + (Number(convertArabicDigits(String(next[id] || '0'))) || 0),
          0
        );
        const clampedTotal = net > 0 ? Math.min(net, Number(totalSplits.toFixed(2))) : Number(totalSplits.toFixed(2));
        setPaidAmount(String(clampedTotal));
        if (clampedTotal <= 0) setPaymentStatus('unpaid');
        else if (net > 0 && clampedTotal < net) setPaymentStatus('partial');
        else if (net > 0 && clampedTotal >= net) setPaymentStatus('paid');
      }
      return next;
    });
  };

  // Keep paidAmount and client paymentStatus synchronized when netTotal changes
  useEffect(() => {
    if (customerMode !== 'client') return;
    const net = invoiceCalculation.netTotal;
    if (paymentStatus === 'paid') {
      const synced = net > 0 ? String(net) : '';
      setPaidAmount((prev) => (prev === synced ? prev : synced));
    } else if (paymentStatus === 'partial' && net > 0) {
      setPaidAmount((prev) => {
        const cur = Number(convertArabicDigits(String(prev || '0'))) || 0;
        if (cur >= net) {
          setPaymentStatus('paid');
          return String(net);
        }
        return prev;
      });
    }
  }, [customerMode, paymentStatus, invoiceCalculation.netTotal]);

  const handlePaidAmountChange = (rawVal) => {
    const cleaned = convertArabicDigits(rawVal).replace(/[^0-9.]/g, '');
    setPaidAmount(cleaned);
    const num = Number(cleaned) || 0;
    const net = invoiceCalculation.netTotal;
    if (!cleaned || num <= 0) {
      setPaymentStatus('unpaid');
    } else if (net > 0 && num < net) {
      setPaymentStatus('partial');
    } else if (net > 0 && num >= net) {
      setPaymentStatus('paid');
    } else {
      setPaymentStatus('partial');
    }
  };

  const handleSelectPaymentStatus = (nextStatus) => {
    const net = invoiceCalculation.netTotal;
    setPaymentStatus(nextStatus);
    if (nextStatus === 'paid') {
      setPaidAmount(net > 0 ? String(net) : '');
      if (
        net > 0 &&
        selectedMethods.includes('vodafone_cash') &&
        vodafoneCommissionCtrl.mode !== 'none' &&
        vfCustomWalletAmount === ''
      ) {
        showToast(
          'ملاحظة: وجود خصم عمولة فودافون كاش يُبقي فرق العمولة كمتبقي على العميل فتصبح الحالة «دفع جزئي» — اختر «بدون» أو أدخل صافي التحصيل كاملاً للسداد الكامل',
          'info'
        );
      }
    } else if (nextStatus === 'unpaid') {
      setPaidAmount('0');
    } else {
      setPaidAmount((prev) => {
        const cur = Number(convertArabicDigits(String(prev || '0'))) || 0;
        return cur > 0 && (net <= 0 || cur < net) ? prev : '';
      });
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => paidInputRef.current?.focus());
      }
    }
  };

  const handleCustomDateChange = (rawVal) => {
    if (!rawVal) {
      setIsCustomDateManual(false);
      setCustomDate(getNowInputValue());
      return;
    }
    setIsCustomDateManual(true);
    setCustomDate(rawVal);
  };

  const submitBlockReason = useMemo(() => {
    if (!canSell) return 'ليس لديك صلاحية إصدار فواتير البيع';
    if (invoiceItems.length === 0) return '';
    if (invoiceCalculation.selectedItemsCount !== invoiceItems.length) {
      return 'يرجى إدخال قيمة أو إكمال بيانات جميع بنود الفاتورة';
    }
    if (invoiceCalculation.hasStockError) {
      return 'توجد كمية أو قيمة رصيد غير مكتملة أو تتجاوز المتاح';
    }
    if (invoiceCalculation.netTotal <= 0) {
      return 'صافي الفاتورة يجب أن يكون أكبر من صفر';
    }
    if (customerMode === 'client' && !clientId) {
      return 'يرجى اختيار العميل العادي المسجل لإتمام الفاتورة';
    }
    if (invoiceCalculation.hasSplitMismatch) {
      return 'تأكد من توزيع المبالغ على وسائل الدفع بحيث يطابق المطلوب سداده';
    }
    return '';
  }, [
    canSell,
    invoiceItems.length,
    invoiceCalculation.selectedItemsCount,
    invoiceCalculation.hasStockError,
    invoiceCalculation.netTotal,
    invoiceCalculation.hasSplitMismatch,
    customerMode,
    clientId
  ]);

  const isFormValid = Boolean(
    canSell &&
      invoiceItems.length > 0 &&
      invoiceCalculation.selectedItemsCount === invoiceItems.length &&
      !invoiceCalculation.hasStockError &&
      !invoiceCalculation.hasSplitMismatch &&
      invoiceCalculation.netTotal > 0 &&
      (customerMode === 'walkin' || Boolean(clientId))
  );

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || !canSell) return;
    if (!isFormValid) {
      showToast('يرجى التأكد من الأصناف أو الأرصدة والكميات وبيانات العميل وطريقة السداد', 'error');
      return;
    }

    const doSubmit = () => {
      submitLockRef.current = true;
      try {
        const invoicePayload = {
          customerMode,
          clientId: customerMode === 'client' ? clientId : null,
          customerName,
          customerPhone,
          items: invoiceCalculation.enriched
            .filter((it) => it.isSelected)
            .map((it) =>
              it.itemType === 'balance'
                ? {
                    itemType: 'balance',
                    balanceKind: it.balanceKind,
                    accountId: it.accountId,
                    balanceTarget: it.balanceTarget || 'main',
                    amount: it.amountNum,
                    unitPrice: it.unitPrice
                  }
                : {
                    itemType: 'product',
                    productId: it.productId,
                    variantColor: it.variantColor,
                    quantity: it.qty,
                    unitPrice: it.unitPrice
                  }
            ),
          discount: invoiceCalculation.discountNum,
          paymentStatus: invoiceCalculation.effectiveStatus,
          paidAmount: invoiceCalculation.effectivePaid,
          paymentMethod,
          paymentSplits: invoiceCalculation.enrichedSplits,
          vodafoneCommission: invoiceCalculation.vodafoneCommission,
          shopWalletId: selectedMethods.includes('vodafone_cash') ? shopWalletId : null,
          instapayAccountId: selectedMethods.includes('instapay') ? instapayAccountId : null,
          invoiceName,
          notes,
          date:
            isCustomDateManual && customDate
              ? new Date(customDate).toISOString()
              : new Date().toISOString()
        };
        const res = editingInvoice
          ? updateSalesInvoice(editingInvoice.id, invoicePayload)
          : addSalesInvoice(invoicePayload);
        if (res) {
          setLastIssuedInvoice(res);
          resetSideInvoice();
        }
      } finally {
        submitLockRef.current = false;
      }
    };

    if (canViewCost && (invoiceCalculation.hasLossWarning || invoiceCalculation.isBelowTotalCost)) {
      const confirmed = await askConfirm({
        title: '⚠️ تنبيه: سعر البيع أقل من التكلفة',
        message: 'بعض الأصناف أو إجمالي الفاتورة أقل من سعر التكلفة المسجل! هل تريد المتابعة وحفظ الفاتورة؟',
        confirmText: editingInvoice ? 'حفظ التعديل' : 'متابعة الإصدار',
        cancelText: 'مراجعة الأسعار',
        type: 'warning'
      });
      if (!confirmed) return;
    }

    doSubmit();
  };

  // Invoices Dashboard Stats & Filtering
  const todayKey = getTodayString();
  const getInvoiceDateKey = (inv) => inv?.dateOnly || (inv?.date ? getLocalDateString(inv.date) : '');

  const dayScopedInvoices = useMemo(() => {
    const list = salesInvoices || [];
    if (!dateFilter) return list;
    return list.filter((inv) => getInvoiceDateKey(inv) === dateFilter);
  }, [salesInvoices, dateFilter]);

  const invoiceStats = useMemo(() => {
    const list = dayScopedInvoices;
    return {
      count: list.length,
      totalAllCount: (salesInvoices || []).length,
      totalSales: list.reduce((s, inv) => s + (Number(inv.netTotal) || 0), 0),
      totalCollected: list.reduce((s, inv) => s + (Number(inv.paidAmount) || 0), 0),
      totalRemaining: list.reduce((s, inv) => s + (Number(inv.remainingAmount) || 0), 0),
      totalProfit: list.reduce((s, inv) => s + (Number(inv.totalProfit) || 0), 0),
      totalUnits: list.reduce((s, inv) => s + (Number(inv.itemsCount) || 0), 0)
    };
  }, [dayScopedInvoices, salesInvoices]);

  const filteredInvoices = useMemo(() => {
    const q = convertArabicDigits(searchTerm).trim().toLowerCase();
    return dayScopedInvoices
      .filter((inv) => {
        if (statusFilter !== 'all' && inv.paymentStatus !== statusFilter) return false;
        if (customerModeFilter !== 'all' && inv.customerMode !== customerModeFilter) return false;
        if (!q) return true;
        const itemsText = (inv.items || []).map((i) => `${i.productName || ''} ${i.variantColor || ''}`).join(' ');
        return `${inv.invoiceNumber || ''} ${inv.invoiceName || ''} ${inv.customerName || ''} ${inv.customerPhone || ''} ${itemsText} ${inv.notes || ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [dayScopedInvoices, searchTerm, statusFilter, customerModeFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, customerModeFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedInvoices = useMemo(() => {
    const start = (safePage - 1) * ITEMS_PER_PAGE;
    return filteredInvoices.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredInvoices, safePage]);

  const resolveInvoiceWhatsAppPhone = (inv) => {
    if (!inv) return '';
    let candidate = inv.customerPhone || '';
    if (!candidate && inv.customerMode === 'client' && inv.clientId) {
      const clientObj = (clients || []).find((c) => c.id === inv.clientId);
      candidate = clientObj?.whatsappPhone || clientObj?.wallets?.[0]?.phoneNumber || '';
    }
    return buildWhatsAppUrl(candidate) ? candidate : '';
  };

  const buildSalesInvoiceWhatsAppMessage = (inv) => {
    const waPhone = resolveInvoiceWhatsAppPhone(inv);
    const itemsLines = (inv.items || []).map((it, idx) => {
      if (it.itemType === 'balance') {
        return `${idx + 1}. *${it.productName}* — *${formatCurrency(it.lineTotal)}*`;
      }
      const variantTxt = it.variantColor ? ` (${it.variantColor})` : '';
      return `${idx + 1}. *${it.productName}*${variantTxt}\n   ${it.quantity} × ${formatCurrency(it.unitPrice)} = *${formatCurrency(it.lineTotal)}*`;
    });

    return [
      `🧾 *فاتورة مبيعات — الأعصر لخدمات المحمول*`,
      `━━━━━━━━━━━━━━━━━━━━`,
      ...(inv.invoiceName
        ? [`📄 *الفاتورة:* ${inv.invoiceName} (${inv.invoiceNumber})`]
        : [`📄 *رقم الفاتورة:* ${inv.invoiceNumber}`]),
      `📅 *التاريخ:* ${formatDateArabic(inv.date)}${inv.time ? ` • ${inv.time}` : ''}`,
      `👤 *العميل:* ${inv.customerName}${waPhone ? ` (${waPhone})` : ''}`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `🛍️ *تفاصيل الأصناف (${inv.itemsCount || (inv.items || []).length} بند):*`,
      ...itemsLines,
      `━━━━━━━━━━━━━━━━━━━━`,
      ...(Number(inv.discount) > 0
        ? [
            `💵 *المجموع قبل الخصم:* ${formatCurrency(inv.subtotal)}`,
            `🏷️ *الخصم:* -${formatCurrency(inv.discount)}`
          ]
        : []),
      `✅ *الإجمالي النهائي:* *${formatCurrency(inv.netTotal)}*`,
      `💳 *المدفوع:* ${formatCurrency(inv.paidAmount)} (${formatInvoicePaymentText(inv)})`,
      ...(Number(inv.remainingAmount) > 0
        ? [`⏳ *المتبقي (آجل):* *${formatCurrency(inv.remainingAmount)}*`]
        : [`✨ *الحالة:* مسددة بالكامل ✓`]),
      ...(inv.notes ? [`📝 *ملاحظات:* ${inv.notes}`] : []),
      `━━━━━━━━━━━━━━━━━━━━`,
      `شكراً لتعاملكم مع *الأعصر لخدمات المحمول*`
    ].join('\n');
  };

  const handleCopySummary = (inv) => {
    const text = buildSalesInvoiceWhatsAppMessage(inv);
    navigator.clipboard?.writeText(text);
    setCopiedId(inv.id);
    showToast('تم نسخ تفاصيل الفاتورة للواتساب');
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleSendWhatsApp = (inv) => {
    const phone = resolveInvoiceWhatsAppPhone(inv);
    if (!phone) {
      showToast('لا يوجد رقم واتساب مسجل لهذه الفاتورة', 'info');
      return;
    }
    const url = buildWhatsAppUrl(phone, buildSalesInvoiceWhatsAppMessage(inv));
    if (!url) {
      showToast('رقم الهاتف غير صالح لإرسال رسالة واتساب', 'warning');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleDeleteInvoice = async (inv) => {
    if (!canDelete || !inv) return;
    const reversedCollected = Number(inv.walletCollectedAmount ?? inv.paidAmount) || 0;
    const confirmed = await askConfirm({
      title: `حذف الفاتورة (${inv.invoiceNumber})؟`,
      message: `سيتم إعادة (${inv.itemsCount || 0}) بند/قطعة إلى المخزون والأرصدة وعكس أي مبالغ محصلة (${formatCurrency(reversedCollected)}) أو مديونية مسجلة (${formatCurrency(inv.remainingAmount)}).`,
      confirmText: 'حذف وعكس الفاتورة',
      cancelText: 'تراجع',
      type: 'danger'
    });
    if (confirmed && deleteSalesInvoice(inv.id)) {
      if (selectedInvoice?.id === inv.id) setSelectedInvoice(null);
      if (lastIssuedInvoice?.id === inv.id) setLastIssuedInvoice(null);
      if (editingInvoice?.id === inv.id) resetSideInvoice();
    }
  };

  const headerCard = (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-900 flex items-center justify-center shrink-0">
              {activeView === 'history' ? <History className="w-4 h-4" /> : <Receipt className="w-4 h-4" />}
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                {activeView === 'history' ? 'سجل الفواتير' : 'نقطة البيع وفواتير المحل'}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
                {activeView === 'history'
                  ? 'عرض وبحث وطباعة وتعديل وحذف فواتير البيع المسجلة'
                  : 'بيع مباشر للأجهزة والإكسسوارات والأرصدة مع عرض الفاتورة جانباً'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canManagePurchases && (
              <button
                type="button"
                onClick={() => {
                  setQuickExpCategory('other');
                  setQuickExpStatement('');
                  setQuickExpAmount('');
                  setQuickExpNotes('');
                  setShowQuickExpenseModal(true);
                }}
                title="تسجيل مصروف عام وخصمه من نقدية الدرج مباشرة"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-black transition-colors shrink-0"
              >
                <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>+ مصروف عام</span>
              </button>
            )}

            {activeView === 'pos' ? (
              <button
                type="button"
                onClick={() => navigateSalesView('history')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-black transition-colors shrink-0"
              >
                <History className="w-3.5 h-3.5" />
                <span>سجل الفواتير</span>
                <span className="px-1.5 py-0.5 rounded-md bg-white/15 text-[10px] font-mono">
                  {invoiceStats.count}
                </span>
              </button>
            ) : (
              canSell && (
                <button
                  type="button"
                  onClick={() => navigateSalesView('pos')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black transition-colors shrink-0"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>{editingInvoice ? `متابعة تعديل (${editingInvoice.invoiceNumber})` : 'العودة للفواتير'}</span>
                </button>
              )
            )}

            {activeView === 'pos' && (
              <button
                type="button"
                onClick={() => invoiceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="lg:hidden inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs transition-colors shrink-0"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>({invoiceItems.length})</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-black transition-all ${
                !dateFilter
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              كل الأيام
            </button>
            <button
              type="button"
              onClick={() => setDateFilter(todayKey)}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-black transition-all ${
                dateFilter === todayKey
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              اليوم
            </button>
            <input
              type="date"
              dir="ltr"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              title="تحديد يوم معين"
              aria-label="تحديد يوم معين"
              className="h-7 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-red-500 cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {[
              {
                key: 'sales',
                label: 'المبيعات',
                title: 'عرض إجمالي المبيعات',
                Icon: Receipt,
                activeCls: 'bg-red-600 text-white border-red-600',
                idleCls: 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
              },
              {
                key: 'collected',
                label: 'المحصل',
                title: 'عرض إجمالي المحصل',
                Icon: Banknote,
                activeCls: 'bg-emerald-600 text-white border-emerald-600',
                idleCls: 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/70'
              },
              {
                key: 'remaining',
                label: 'الآجل',
                title: 'عرض إجمالي الآجل',
                Icon: Clock,
                activeCls: 'bg-amber-600 text-white border-amber-600',
                idleCls: 'bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100/70'
              },
              {
                key: 'profit',
                label: canViewProfits ? 'صافي الربح' : 'إجمالي البنود',
                title: canViewProfits ? 'عرض صافي الربح' : 'عرض إجمالي البنود',
                Icon: canViewProfits ? TrendingUp : Package,
                activeCls: 'bg-blue-600 text-white border-blue-600',
                idleCls: 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
              }
            ].map((item) => {
              const IconComp = item.Icon;
              const isOpen = openStatKeys.includes(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleStatKey(item.key)}
                  title={item.title}
                  aria-label={item.title}
                  aria-pressed={isOpen}
                  className={`p-2 rounded-xl border transition-colors ${isOpen ? item.activeCls : item.idleCls}`}
                >
                  <IconComp className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </div>

        {openStatKeys.length > 0 && (
          <div className="space-y-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
            {dateFilter && (
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                <span>إحصائيات يوم: <strong className="text-slate-800 dark:text-slate-100">{formatDateArabic(dateFilter)}</strong></span>
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="text-red-600 hover:underline font-black"
                >
                  إلغاء تحديد اليوم
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
            {openStatKeys.includes('sales') && (
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500 dark:text-slate-400">المبيعات ({invoiceStats.count})</span>
                <span className="font-black font-mono text-slate-900 dark:text-white">
                  {formatCurrency(invoiceStats.totalSales)}
                </span>
              </div>
            )}
            {openStatKeys.includes('collected') && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800 flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-700 dark:text-emerald-300">المحصل</span>
                <span className="font-black font-mono text-emerald-700 dark:text-emerald-300">
                  {formatCurrency(invoiceStats.totalCollected)}
                </span>
              </div>
            )}
            {openStatKeys.includes('remaining') && (
              <div className="px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800 flex items-center justify-between gap-2">
                <span className="font-bold text-amber-700 dark:text-amber-300">الآجل</span>
                <span className="font-black font-mono text-amber-700 dark:text-amber-300">
                  {formatCurrency(invoiceStats.totalRemaining)}
                </span>
              </div>
            )}
            {openStatKeys.includes('profit') && (
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-500 dark:text-slate-400">
                  {canViewProfits ? 'صافي الربح' : 'إجمالي البنود'}
                </span>
                <span className={`font-black font-mono ${
                  canViewProfits
                    ? invoiceStats.totalProfit >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}>
                  {canViewProfits ? formatCurrency(invoiceStats.totalProfit) : `${invoiceStats.totalUnits} بند`}
                </span>
              </div>
            )}
            </div>
          </div>
        )}
      </div>
  );

  return (
    <>
    <div className={`${activeView === 'pos' && canSell ? 'space-y-4 lg:space-y-0' : 'space-y-4'} ${shouldRenderDetails && selectedInvoice ? 'print:hidden' : ''} animate-view-fade`} dir="rtl">
      {activeView === 'history' && headerCard}

      {/* ============================================================
          POS SPLIT WORKSPACE: RIGHT (Header + Search + Quick Products) | LEFT (Fixed Full-Height Side Invoice)
         ============================================================ */}
      {activeView === 'pos' && canSell && (
        <div
          ref={workspaceRef}
          style={{
            '--sales-catalog-w': `${catalogWidthPct}%`,
            '--sales-invoice-w': `${100 - catalogWidthPct}%`
          }}
          className="flex flex-col lg:flex-row items-start lg:items-stretch gap-3 lg:gap-0 lg:h-[calc(100vh-2rem)] lg:overflow-hidden"
        >
          {/* RIGHT COLUMN: Header Card + Search Bar + Quick Products/Balances (independently scrollable) */}
          <div className="w-full lg:w-[var(--sales-catalog-w)] min-w-0 lg:h-full lg:overflow-y-auto space-y-3 pl-0.5">
            {headerCard}
            {/* 1. Search Input Bar (above quick area for Products & Balances) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (
                          productSearch.trim() &&
                          filteredProductsForCatalog.length === 1 &&
                          filteredBalancesForCatalog.length === 0
                        ) {
                          handleAddProductToInvoice(filteredProductsForCatalog[0]);
                          setProductSearch('');
                        }
                      }
                    }}
                    placeholder="ابحث باسم المنتج أو الموديل أو الرصيد لإضافته للفاتورة..."
                    className="w-full pr-9 pl-8 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                  {productSearch && (
                    <button
                      type="button"
                      onClick={() => setProductSearch('')}
                      title="مسح البحث"
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute left-1.5 top-1/2 -translate-y-1/2 rounded"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {SEARCH_SCOPE_TABS.map((tab) => {
                    const active = catalogTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setCatalogTab(tab.id);
                          if (tab.id !== 'balances' && tab.id !== 'all') {
                            setBalanceProviderFilter('all');
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-black border transition-colors ${
                          active
                            ? 'bg-red-600 text-white border-red-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(catalogTab === 'balances' || (catalogTab === 'all' && productSearch.trim())) && availableBalances.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {BALANCE_PROVIDER_FILTERS.map((pf) => {
                    const count =
                      pf.id === 'all'
                        ? availableBalances.length
                        : availableBalances.filter((b) => b.filterKey === pf.id).length;
                    if (pf.id !== 'all' && count === 0) return null;
                    const active = balanceProviderFilter === pf.id;
                    return (
                      <button
                        key={pf.id}
                        type="button"
                        onClick={() => setBalanceProviderFilter(pf.id)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black border transition-colors ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/30'
                        }`}
                      >
                        {pf.label} ({count})
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Search Results Panel (shown only when typing or selecting balances) */}
              {hasActiveSearch && (
                <div className="pt-1 space-y-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-black text-slate-600 dark:text-slate-300">
                      نتائج البحث ({filteredProductsForCatalog.length + filteredBalancesForCatalog.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setProductSearch('');
                        setCatalogTab('all');
                        setBalanceProviderFilter('all');
                      }}
                      className="text-rose-600 dark:text-rose-400 font-black hover:underline"
                    >
                      إغلاق النتائج
                    </button>
                  </div>

                  {filteredProductsForCatalog.length === 0 && filteredBalancesForCatalog.length === 0 ? (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                      لا توجد منتجات أو أرصدة مطابقة للبحث الحالي
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[24rem] lg:max-h-[calc(100vh-16rem)] overflow-y-auto pl-1">
                      {filteredBalancesForCatalog.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {filteredBalancesForCatalog.map((bal) => {
                            const isAdded = invoiceItems.some(
                              (it) =>
                                it.itemType === 'balance' &&
                                it.balanceKind === bal.balanceKind &&
                                it.accountId === bal.accountId &&
                                it.balanceTarget === bal.balanceTarget
                            );
                            const isBalPinned = pinnedQuickBalanceKeys.includes(bal.key);
                            return (
                              <div
                                key={bal.key}
                                role="button"
                                tabIndex={0}
                                onClick={() => handleAddBalanceToInvoice(bal)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleAddBalanceToInvoice(bal);
                                  }
                                }}
                                className={`text-right px-2.5 py-1.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                                  isAdded
                                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-300 dark:border-blue-800'
                                    : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:bg-blue-50/40'
                                }`}
                              >
                                <div className="min-w-0 flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      togglePinQuickBalance(bal);
                                    }}
                                    title={isBalPinned ? 'إزالة من السريع' : 'إضافة للسريع'}
                                    className={`p-0.5 rounded transition-colors shrink-0 ${
                                      isBalPinned ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500 dark:text-slate-600'
                                    }`}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${isBalPinned ? 'fill-current' : ''}`} />
                                  </button>
                                  <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200 text-[10px] font-black shrink-0">
                                    {bal.providerLabel}
                                  </span>
                                  <span className="font-black text-[11px] text-slate-900 dark:text-white truncate">
                                    {bal.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                                    {formatCurrency(bal.availableBalance)}
                                  </span>
                                  <span className={`w-5 h-5 rounded-md flex items-center justify-center text-white ${isAdded ? 'bg-emerald-600' : 'bg-blue-600'}`}>
                                    {isAdded ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {filteredProductsForCatalog.length > 0 && (
                        <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                          {filteredProductsForCatalog.map((p) => {
                            const variantsWithStock = (p.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
                            const totalStock = variantsWithStock.reduce((s, v) => s + (Number(v.quantity) || 0), 0);
                            const inInvoiceQty = invoiceItems
                              .filter((it) => it.itemType !== 'balance' && it.productId === p.id)
                              .reduce((s, it) => s + (Number(it.quantity) || 0), 0);
                            const isPinned = pinnedQuickIds.includes(p.id);

                            return (
                              <div
                                key={p.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                  handleAddProductToInvoice(p);
                                  if (filteredProductsForCatalog.length + filteredBalancesForCatalog.length <= 1) {
                                    setProductSearch('');
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    handleAddProductToInvoice(p);
                                    if (filteredProductsForCatalog.length + filteredBalancesForCatalog.length <= 1) {
                                      setProductSearch('');
                                    }
                                  }
                                }}
                                className="px-2.5 py-1.5 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors cursor-pointer flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      togglePinQuickProduct(p);
                                    }}
                                    title={isPinned ? 'إزالة من المنتجات السريعة' : 'إضافة للمنتجات السريعة'}
                                    className={`p-1 rounded-md transition-colors shrink-0 ${
                                      isPinned
                                        ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                                        : 'text-slate-300 hover:text-amber-500 dark:text-slate-600'
                                    }`}
                                  >
                                    <Star className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
                                  </button>

                                  <span className="font-black text-xs text-slate-900 dark:text-white truncate max-w-[14rem]">
                                    {p.name}
                                  </span>

                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                      totalStock <= 2
                                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {totalStock}
                                  </span>

                                  {variantsWithStock.length > 1 && (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {variantsWithStock.map((v) => {
                                        const inColorQty = invoiceItems
                                          .filter((it) => it.itemType !== 'balance' && it.productId === p.id && it.variantColor === v.color)
                                          .reduce((s, it) => s + (Number(it.quantity) || 0), 0);
                                        const remaining = Math.max(0, (Number(v.quantity) || 0) - inColorQty);
                                        return (
                                          <button
                                            key={v.color}
                                            type="button"
                                            disabled={remaining <= 0}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleAddProductToInvoice(p, v.color);
                                              if (filteredProductsForCatalog.length + filteredBalancesForCatalog.length <= 1) {
                                                setProductSearch('');
                                              }
                                            }}
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded border text-[10px] font-bold transition-colors ${
                                              inColorQty > 0
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : remaining <= 0
                                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 opacity-60 cursor-not-allowed'
                                                : 'bg-slate-50 dark:bg-slate-800 hover:bg-emerald-600 hover:text-white border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                            }`}
                                          >
                                            {v.hex && (
                                              <span
                                                className="w-2 h-2 rounded-full border border-black/15 shrink-0"
                                                style={{ backgroundColor: v.hex }}
                                              />
                                            )}
                                            <span>{v.color} ({remaining})</span>
                                            {inColorQty > 0 && <span className="font-mono text-[9px] font-black">×{inColorQty}</span>}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {inInvoiceQty > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10px] font-black">
                                      ×{inInvoiceQty}
                                    </span>
                                  )}
                                  <span className="font-mono font-black text-xs text-emerald-700 dark:text-emerald-400">
                                    {formatCurrency(p.salePrice)}
                                  </span>
                                  <span className="w-5 h-5 rounded-md bg-emerald-600 text-white flex items-center justify-center">
                                    <Plus className="w-3 h-3" />
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Quick Products & Balances Section (ONLY what's shown by default on invoice page) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-900/60 flex items-center justify-center shrink-0">
                    <Flame className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                      المنتجات والأرصدة السريعة ({quickItemCounts.total})
                    </h2>
                    <p className="text-[10px] font-bold text-slate-400 truncate">
                      اضغط على أي بطاقة لإضافتها فوراً • الإضافة من قائمة المنتجات ★ والإزالة بـ ×
                    </p>
                  </div>
                </div>

                {(quickItemCounts.products > 0 && quickItemCounts.balances > 0) && (
                  <div className="inline-flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 shrink-0">
                    {[
                      { id: 'all', label: `الكل (${quickItemCounts.total})` },
                      { id: 'product', label: `منتجات (${quickItemCounts.products})` },
                      { id: 'balance', label: `أرصدة (${quickItemCounts.balances})` }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setQuickFilterType(tab.id);
                          setQuickPage(1);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-colors ${
                          quickFilterType === tab.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {quickItemCounts.total > 6 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={quickFilterSearch}
                    onChange={(e) => {
                      setQuickFilterSearch(e.target.value);
                      setQuickPage(1);
                    }}
                    placeholder="فلترة سريعة داخل المنتجات والأرصدة السريعة..."
                    className="w-full h-8 pr-8 pl-7 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                  />
                  {quickFilterSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickFilterSearch('');
                        setQuickPage(1);
                      }}
                      title="مسح الفلتر"
                      className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute left-2 top-1/2 -translate-y-1/2 rounded"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}

              {quickItems.length === 0 ? (
                <div className="p-5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-1">
                  <p className="text-xs font-black text-slate-600 dark:text-slate-300">
                    لا توجد منتجات أو أرصدة سريعة حالياً
                  </p>
                  <p className="text-[11px] font-bold text-slate-400">
                    ابحث في الخانة بالأعلى أو اضغط على أيقونة ★ في صفحة قائمة المنتجات والأرصدة لإضافتها هنا
                  </p>
                </div>
              ) : filteredQuickItems.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                  لا توجد عناصر مطابقة للفلتر داخل السريع
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-x-auto max-h-[26rem] overflow-y-auto">
                    <table className="w-full text-right text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-[11px] font-black text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2 px-2.5 w-8 text-center text-slate-400">#</th>
                          <th className="py-2 px-2.5">المنتج / الرصيد</th>
                          <th className="py-2 px-2.5 text-center whitespace-nowrap">المتاح</th>
                          <th className="py-2 px-2.5 text-center whitespace-nowrap">السعر</th>
                          <th className="py-2 px-2.5 text-center w-24 whitespace-nowrap">إجراء</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedQuickItems.map((entry, idx) => {
                          const rowNumber = (safeQuickPage - 1) * QUICK_PAGE_SIZE + idx + 1;
                          if (entry.kind === 'balance') {
                            const bal = entry.bal;
                            const isAdded = invoiceItems.some(
                              (it) =>
                                it.itemType === 'balance' &&
                                it.balanceKind === bal.balanceKind &&
                                it.accountId === bal.accountId &&
                                it.balanceTarget === bal.balanceTarget
                            );
                            return (
                              <tr
                                key={entry.key}
                                onClick={() => handleAddBalanceToInvoice(bal)}
                                className={`cursor-pointer transition-colors ${
                                  isAdded
                                    ? 'bg-blue-50/75 dark:bg-blue-950/30 hover:bg-blue-50'
                                    : 'bg-blue-50/20 dark:bg-blue-950/10 hover:bg-blue-50/50 dark:hover:bg-blue-950/25'
                                }`}
                              >
                                <td className="py-2 px-2.5 text-center font-mono text-[11px] font-bold text-slate-400">
                                  {rowNumber}
                                </td>
                                <td className="py-2 px-2.5">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="px-1.5 py-0.2 rounded-md bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[9px] font-black shrink-0">
                                      {bal.providerLabel}
                                    </span>
                                    <span dir="auto" className="font-black text-slate-900 dark:text-white">
                                      {bal.name}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                  <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-800/60 font-mono font-black text-[11px] text-blue-700 dark:text-blue-300">
                                    {formatCurrency(bal.availableBalance)}
                                  </span>
                                </td>
                                <td className="py-2 px-2.5 text-center text-[11px] font-bold text-slate-400 whitespace-nowrap">
                                  رصيد
                                </td>
                                <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                  <div className="inline-flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleAddBalanceToInvoice(bal);
                                      }}
                                      title="إضافة للفاتورة"
                                      className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors ${
                                        isAdded
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white'
                                      }`}
                                    >
                                      {isAdded ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        togglePinQuickBalance(bal);
                                      }}
                                      title="إزالة من السريع"
                                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          }

                          const { prod, isPinned, repeatCount, totalStock } = entry;
                          const quickVariantsWithStock = (prod.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
                          const addedQty = invoiceItems
                            .filter((it) => it.itemType !== 'balance' && it.productId === prod.id)
                            .reduce((s, it) => s + (Number(it.quantity) || 0), 0);

                          return (
                            <tr
                              key={entry.key}
                              onClick={() => handleAddProductToInvoice(prod)}
                              className={`cursor-pointer transition-colors ${
                                addedQty > 0
                                  ? 'bg-emerald-50/75 dark:bg-emerald-950/30 hover:bg-emerald-50'
                                  : isPinned
                                  ? 'bg-amber-50/30 dark:bg-amber-950/10 hover:bg-emerald-50/40'
                                  : 'bg-white dark:bg-slate-900 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20'
                              }`}
                            >
                              <td className="py-2 px-2.5 text-center font-mono text-[11px] font-bold text-slate-400">
                                {rowNumber}
                              </td>
                              <td className="py-2 px-2.5">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {isPinned && (
                                      <Star className="w-3 h-3 text-amber-500 fill-current shrink-0" />
                                    )}
                                    <span dir="auto" className="font-black text-slate-900 dark:text-white">
                                      {prod.name}
                                    </span>
                                    {repeatCount > 0 && (
                                      <span className="px-1.5 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[9px] font-bold">
                                        ×{repeatCount}
                                      </span>
                                    )}
                                  </div>
                                  {quickVariantsWithStock.length > 1 && (
                                    <div className="flex flex-wrap gap-1">
                                      {quickVariantsWithStock.map((v) => {
                                        const inColorQty = invoiceItems
                                          .filter((it) => it.itemType !== 'balance' && it.productId === prod.id && it.variantColor === v.color)
                                          .reduce((s, it) => s + (Number(it.quantity) || 0), 0);
                                        const remaining = Math.max(0, (Number(v.quantity) || 0) - inColorQty);
                                        return (
                                          <button
                                            key={v.color}
                                            type="button"
                                            disabled={remaining <= 0}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleAddProductToInvoice(prod, v.color);
                                            }}
                                            title={`إضافة قطعة بلون ${v.color}`}
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md border text-[10px] font-bold transition-colors ${
                                              inColorQty > 0
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : remaining <= 0
                                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 opacity-60 cursor-not-allowed'
                                                : 'bg-white dark:bg-slate-900 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                            }`}
                                          >
                                            {v.hex && (
                                              <span
                                                className="w-2 h-2 rounded-full border border-black/15 shrink-0"
                                                style={{ backgroundColor: v.hex }}
                                              />
                                            )}
                                            <span>{v.color}</span>
                                            <span className="font-mono text-[9px] opacity-85">({remaining})</span>
                                            {inColorQty > 0 && <span className="font-mono text-[9px] font-black">×{inColorQty}</span>}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black font-mono ${
                                    totalStock <= 2
                                      ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {totalStock} قطعة
                                </span>
                              </td>
                              <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 font-mono font-black text-[11px] text-emerald-700 dark:text-emerald-300">
                                  {formatCurrency(prod.salePrice)}
                                </span>
                              </td>
                              <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                <div className="inline-flex items-center justify-center gap-1">
                                  {addedQty > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-black font-mono">
                                      ×{addedQty}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleAddProductToInvoice(prod);
                                    }}
                                    title="إضافة للفاتورة"
                                    className="w-6 h-6 rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white flex items-center justify-center transition-colors"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeProductFromQuick(prod);
                                    }}
                                    title="إزالة من المنتجات السريعة"
                                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <QuickSectionPagination
                    totalItems={filteredQuickItems.length}
                    pageSize={QUICK_PAGE_SIZE}
                    currentPage={safeQuickPage}
                    onPageChange={setQuickPage}
                    accent="emerald"
                  />
                </div>
              )}
            </div>
          </div>

          {/* DRAGGABLE RESIZER HANDLE (Desktop lg+) */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="التحكم في عرض البضاعة والفاتورة"
            onMouseDown={startResizeSplit}
            onTouchStart={startResizeSplit}
            onDoubleClick={resetSplitWidth}
            title="اسحب بالماوس لتغيير العرض (ضغط مزدوج لإعادة الضبط)"
            className="hidden lg:flex w-3.5 shrink-0 self-stretch cursor-col-resize items-center justify-center group select-none"
          >
            <span
              className={`w-1 h-16 rounded-full transition-colors ${
                isResizingSplit
                  ? 'bg-red-600'
                  : 'bg-slate-200 dark:bg-slate-700 group-hover:bg-red-500'
              }`}
            />
          </div>

          {/* LEFT COLUMN: Fixed Full-Page-Height Embedded Side Invoice */}
          <div ref={invoiceSectionRef} className="w-full lg:w-[calc(var(--sales-invoice-w)-14px)] min-w-0 lg:h-full lg:sticky lg:top-4">
            <form
              onSubmit={handleCreateSubmit}
              noValidate
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden lg:h-full flex flex-col"
            >
              {/* Side Invoice Header */}
              <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                      editingInvoice
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
                        : 'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                    }`}
                  >
                    {editingInvoice ? <Pencil className="w-3.5 h-3.5" /> : <Receipt className="w-3.5 h-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight truncate">
                        {editingInvoice ? `تعديل فاتورة ${editingInvoice.invoiceNumber}` : 'فاتورة البيع الحالية'}
                      </h2>
                      {editingInvoice && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[9px] font-black shrink-0">
                          وضع التعديل
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-bold text-slate-400">
                      {invoiceItems.length === 0
                        ? 'اختر من المنتجات السريعة أو البحث'
                        : `${invoiceCalculation.selectedItemsCount} بند جاهز ${editingInvoice ? 'لحفظ التعديل' : 'للاعتماد'}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="text"
                    value={invoiceName}
                    onChange={(e) => setInvoiceName(e.target.value)}
                    placeholder={
                      editingInvoice
                        ? `اسم (${editingInvoice.invoiceNumber})`
                        : 'اسم الفاتورة (اختياري)'
                    }
                    aria-label="اسم الفاتورة"
                    className="w-28 sm:w-36 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-red-500"
                  />

                  {(invoiceItems.length > 0 || editingInvoice) && (
                    <button
                      type="button"
                      onClick={resetSideInvoice}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black transition-colors shrink-0 ${
                        editingInvoice
                          ? 'bg-amber-100 hover:bg-amber-200 dark:bg-amber-900/40 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                          : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{editingInvoice ? 'إلغاء التعديل' : 'تفريغ'}</span>
                    </button>
                  )}
                </div>
              </div>

              {lastIssuedInvoice && invoiceItems.length === 0 && (
                <div className="mx-3 mt-2 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2 text-xs shrink-0">
                  <div className="min-w-0">
                    <span className="font-black text-emerald-800 dark:text-emerald-200 block truncate">
                      ✓ تم حفظ {lastIssuedInvoice.invoiceName || lastIssuedInvoice.invoiceNumber}
                    </span>
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 font-mono">
                      {formatCurrency(lastIssuedInvoice.netTotal)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {resolveInvoiceWhatsAppPhone(lastIssuedInvoice) && (
                      <button
                        type="button"
                        onClick={() => handleSendWhatsApp(lastIssuedInvoice)}
                        title="إرسال الفاتورة للعميل عبر واتساب"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>واتساب</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(lastIssuedInvoice)}
                      className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/60 text-[10px] font-black"
                    >
                      عرض / طباعة
                    </button>
                    <button
                      type="button"
                      onClick={() => setLastIssuedInvoice(null)}
                      className="p-1 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 rounded-lg"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="p-2.5 space-y-2 lg:flex-1 lg:min-h-0 flex flex-col">
                {/* 1. Customer Selection */}
                <div className="space-y-1.5 pb-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <div className="grid grid-cols-2 w-full gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerMode('walkin');
                        setPaymentStatus('paid');
                        setPaidAmount('');
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        customerMode === 'walkin'
                          ? 'bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
                      }`}
                    >
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span>عميل نقدي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCustomerMode('client')}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-black transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        customerMode === 'client'
                          ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">عميل عادي مسجل ({regularClients.length})</span>
                    </button>
                  </div>

                  {customerMode === 'walkin' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 items-center">
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="اكتب اسم العميل ليظهر في الفاتورة..."
                        className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(convertArabicDigits(e.target.value))}
                        placeholder="رقم الهاتف / واتساب (اختياري)"
                        className="w-full h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold font-mono text-slate-900 dark:text-white placeholder:text-slate-400 text-right focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">
                        <div className="sm:col-span-5 relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={clientSearch}
                            onChange={(e) => setClientSearch(e.target.value)}
                            placeholder="بحث عن عميل..."
                            className="w-full h-8 pr-7 pl-6 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
                          />
                          {clientSearch && (
                            <button
                              type="button"
                              onClick={() => setClientSearch('')}
                              title="مسح البحث"
                              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute left-1.5 top-1/2 -translate-y-1/2 rounded"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <select
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          className={`sm:col-span-7 w-full h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:border-blue-500 ${
                            clientId
                              ? 'font-black text-slate-900 dark:text-white'
                              : 'font-bold text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          <option value="">
                            {regularClients.length === 0
                              ? 'لا يوجد عملاء عاديين مسجلين'
                              : 'اختر العميل العادي...'}
                          </option>
                          {filteredClientsForSelect.map((c) => (
                            <option key={c.id} value={c.id} className="text-slate-900 dark:text-white font-bold">
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      {selectedClientObj && (
                        <div className="px-2.5 py-1 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900 text-[11px] font-bold text-blue-800 dark:text-blue-200 flex items-center justify-between">
                          <span className="truncate">العميل: {selectedClientObj.name}</span>
                          <span className="px-1.5 py-0.2 rounded bg-white/80 dark:bg-slate-900/60 border border-blue-200/70 dark:border-blue-800 text-[10px] font-black shrink-0">
                            {selectedClientObj.clientType || 'عادي'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Side Invoice Lines (Products + Balances) */}
                {invoiceItems.length === 0 ? (
                  <div className="py-6 px-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 text-center space-y-1 lg:flex-1 flex flex-col items-center justify-center">
                    <Receipt className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                    <p className="text-xs font-black text-slate-600 dark:text-slate-300">
                      الفاتورة فارغة حالياً
                    </p>
                    <p className="text-[10px] font-bold text-slate-400">
                      اضغط على أي منتج أو رصيد من اليمين لإضافته هنا فوراً
                    </p>
                  </div>
                ) : (
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 min-h-[140px] max-h-64 lg:max-h-none lg:flex-1 lg:min-h-[150px] overflow-y-auto">
                    {invoiceCalculation.enriched.map((item, idx) => {
                      if (item.itemType === 'balance') {
                        return (
                          <div
                            key={item.key}
                            className={`p-2.5 space-y-2 text-xs ${
                              item.overStock ? 'bg-rose-50/60 dark:bg-rose-950/20' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-[11px] text-slate-400">{idx + 1}.</span>
                                  <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200 text-[10px] font-black">
                                    {item.balAcc?.providerLabel || 'رصيد'}
                                  </span>
                                  <span className="font-black text-slate-900 dark:text-white truncate">
                                    {item.balAcc?.name || 'حساب رصيد'}
                                  </span>
                                </div>
                                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                  متاح في الحساب: {formatCurrency(item.availableBal)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveLineItem(item.key)}
                                className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
                                title="حذف البند"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">
                                  قيمة الرصيد
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  inputMode="decimal"
                                  placeholder="مثال: 500"
                                  value={item.amount}
                                  onChange={(e) =>
                                    handleUpdateLineItem(item.key, {
                                      amount: convertArabicDigits(e.target.value).replace(/[^0-9.]/g, '')
                                    })
                                  }
                                  className={`w-full px-2 py-1 rounded-lg border text-xs font-black font-mono text-center ${
                                    item.overStock
                                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-700 dark:text-rose-300'
                                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                                  }`}
                                />
                              </div>
                              <div>
                                <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-0.5">
                                  سعر البيع
                                </label>
                                <input
                                  type="text"
                                  dir="ltr"
                                  inputMode="decimal"
                                  placeholder="0"
                                  value={item.unitPrice}
                                  onChange={(e) =>
                                    handleUpdateLineItem(item.key, {
                                      unitPrice: convertArabicDigits(e.target.value).replace(/[^0-9.]/g, '')
                                    })
                                  }
                                  className={`w-full px-2 py-1 rounded-lg border text-xs font-black font-mono text-center ${
                                    canViewCost && item.belowCost
                                      ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-400 text-amber-800 dark:text-amber-300'
                                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                                  }`}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      }

                      const variantsWithStock = (item.prod?.variants || []).filter((v) => (Number(v.quantity) || 0) > 0);
                      const getMaxForLineColor = (color) => {
                        const vObj = variantsWithStock.find((v) => v.color === color);
                        const vStock = Number(vObj?.quantity) || 0;
                        const totalAlloc = allocatedByVariant.get(`${item.productId}:::${color}`) || 0;
                        const thisLineAlloc = color === item.variantColor ? (Number(item.qty) || 0) : 0;
                        return Math.max(0, vStock - (totalAlloc - thisLineAlloc));
                      };
                      const maxForSelectedColor = getMaxForLineColor(item.variantColor);
                      const otherAvailableVariants = variantsWithStock.filter(
                        (v) => v.color !== item.variantColor && getMaxForLineColor(v.color) > 0
                      );
                      return (
                        <div
                          key={item.key}
                          className={`p-2.5 space-y-2 text-xs ${
                            item.overStock ? 'bg-rose-50/60 dark:bg-rose-950/20' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-black text-slate-900 dark:text-white block truncate">
                                <span className="font-mono text-[11px] text-slate-400 ml-1">{idx + 1}.</span>
                                {item.prod?.name || 'منتج'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {otherAvailableVariants.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleAddProductVariantLine(item.key, item.prod)}
                                  title="إضافة قطعة بلون آخر من نفس الجهاز"
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-black transition-colors"
                                >
                                  <Plus className="w-2.5 h-2.5" />
                                  <span>لون آخر</span>
                                </button>
                              )}
                              <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                                {formatCurrency(item.lineTotal)}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveLineItem(item.key)}
                                className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                title="حذف الصنف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-12 gap-1.5 items-center">
                            <select
                              value={item.variantColor}
                              onChange={(e) => handleUpdateLineItem(item.key, { variantColor: e.target.value })}
                              className="col-span-5 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-900 dark:text-white"
                            >
                              {variantsWithStock.map((v) => {
                                const avail = getMaxForLineColor(v.color);
                                return (
                                  <option
                                    key={v.color}
                                    value={v.color}
                                    disabled={avail <= 0 && v.color !== item.variantColor}
                                  >
                                    {v.color} ({avail})
                                  </option>
                                );
                              })}
                            </select>

                            <div className="col-span-3 flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLineItem(item.key, {
                                    quantity: Math.max(1, (Number(item.quantity) || 1) - 1)
                                  })
                                }
                                className="px-1.5 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="text"
                                dir="ltr"
                                inputMode="numeric"
                                value={item.quantity}
                                onChange={(e) =>
                                  handleUpdateLineItem(item.key, {
                                    quantity: convertArabicDigits(e.target.value).replace(/[^0-9]/g, '')
                                  })
                                }
                                className="w-full py-1 text-center font-mono font-black text-xs bg-transparent text-slate-900 dark:text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLineItem(item.key, {
                                    quantity: Math.min(Math.max(1, maxForSelectedColor), (Number(item.quantity) || 1) + 1)
                                  })
                                }
                                className="px-1.5 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            <div className="col-span-4 relative">
                              <input
                                type="text"
                                dir="ltr"
                                inputMode="decimal"
                                placeholder="السعر"
                                title={canViewCost && item.prod ? `التكلفة: ${formatCurrency(item.unitCost)}` : ''}
                                value={item.unitPrice}
                                onChange={(e) =>
                                  handleUpdateLineItem(item.key, {
                                    unitPrice: convertArabicDigits(e.target.value).replace(/[^0-9.]/g, '')
                                  })
                                }
                                className={`w-full px-2 py-1 rounded-lg border text-xs font-black font-mono text-center ${
                                  canViewCost && item.belowCost
                                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-400 text-amber-800 dark:text-amber-300'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
                                }`}
                              />
                              {canViewCost && item.belowCost && (
                                <AlertTriangle
                                  className="w-3 h-3 text-amber-500 absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                  title="أقل من التكلفة"
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {invoiceCalculation.hasStockError && invoiceItems.length > 0 && (
                  <p className="text-[11px] font-black text-rose-600 dark:text-rose-400">
                    ⚠️ تأكد من الكميات أو مبالغ الأرصدة — يوجد قيمة غير مكتملة أو تتجاوز المتاح.
                  </p>
                )}
              </div>

              {/* 3 & 4. Sticky Bottom Footer: Payment Controls, Totals & Submit */}
              <div className="bg-slate-50/90 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 shrink-0 max-h-[42vh] lg:max-h-[46%] overflow-y-auto">
                {/* 3. Payment Controls */}
                <div className="px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-700 space-y-1.5">
                  {customerMode === 'client' && (() => {
                    const displayedStatus =
                      invoiceCalculation.netTotal > 0
                        ? invoiceCalculation.settledPaymentStatus
                        : paymentStatus;
                    return (
                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                        {[
                          { id: 'paid', label: 'مدفوعة بالكامل' },
                          { id: 'partial', label: 'دفع جزئي' },
                          { id: 'unpaid', label: 'آجل بالكامل' }
                        ].map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => handleSelectPaymentStatus(st.id)}
                            className={`px-1.5 py-1 rounded-md text-[11px] font-black transition-all text-center whitespace-nowrap ${
                              displayedStatus === st.id
                                ? st.id === 'partial'
                                  ? 'bg-amber-600 text-white shadow-xs'
                                  : 'bg-red-600 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    );
                  })()}

                  {invoiceCalculation.effectivePaid > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {PAYMENT_METHOD_OPTIONS.map((opt) => {
                          const Icon = opt.icon;
                          const active = selectedMethods.includes(opt.id);
                          return (
                            <div
                              key={opt.id}
                              className={`flex-1 min-w-fit inline-flex items-stretch rounded-lg border overflow-hidden transition-all ${
                                active
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : 'bg-slate-50/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  invoiceCalculation.isSplitMode && !active
                                    ? handleAddSplitMethod(opt.id)
                                    : handleSelectSingleMethod(opt.id)
                                }
                                className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-black whitespace-nowrap transition-colors ${
                                  active
                                    ? 'text-white'
                                    : 'hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30 hover:text-emerald-700'
                                }`}
                              >
                                <Icon className="w-3 h-3 shrink-0" />
                                <span>{opt.label}</span>
                              </button>
                              {!active && (
                                <button
                                  type="button"
                                  onClick={() => handleAddSplitMethod(opt.id)}
                                  title={`إضافة ${opt.label} للدفع المتعدد`}
                                  className="px-1.5 border-r border-slate-200 dark:border-slate-700 text-[11px] font-black text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors"
                                >
                                  +
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {invoiceCalculation.isSplitMode && (
                        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="font-black text-slate-700 dark:text-slate-200">
                              توزيع المدفوع على الوسائل
                            </span>
                            <span
                              className={`font-mono font-black px-1.5 py-0.5 rounded ${
                                invoiceCalculation.hasSplitMismatch
                                  ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                                  : 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {formatCurrency(
                                invoiceCalculation.vodafoneCommission !== 0
                                  ? invoiceCalculation.walletCollectedAmount
                                  : invoiceCalculation.splitTotalPaid
                              )}{' '}
                              / {formatCurrency(invoiceCalculation.effectivePaid)}
                            </span>
                          </div>
                          <div className="space-y-1">
                            {selectedMethods.map((methodId) => {
                              const opt = PAYMENT_METHOD_OPTIONS.find((o) => o.id === methodId);
                              const Icon = opt?.icon;
                              const otherSum = selectedMethods
                                .filter((id) => id !== methodId)
                                .reduce((s, id) => {
                                  if (id === 'vodafone_cash' && methodId !== 'vodafone_cash') {
                                    return s + invoiceCalculation.vfCollectedAmount;
                                  }
                                  return s + (parseFloat(splitAmounts[id]) || 0);
                                }, 0);
                              const rem = Math.max(0, Math.round((invoiceCalculation.effectivePaid - otherSum) * 100) / 100);
                              const curVal = parseFloat(splitAmounts[methodId]) || 0;
                              return (
                                <div key={methodId} className="flex items-center gap-1.5">
                                  <span className="inline-flex items-center gap-1 min-w-[84px] text-[11px] font-bold text-slate-700 dark:text-slate-200 shrink-0">
                                    {Icon && <Icon className="w-3 h-3 text-emerald-600 shrink-0" />}
                                    <span>{opt?.label || methodId}</span>
                                  </span>
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={splitAmounts[methodId] ?? ''}
                                    onChange={(e) => handleSplitAmountChange(methodId, e.target.value)}
                                    placeholder="0"
                                    className="flex-1 min-w-0 px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                                  />
                                  {Math.abs(curVal - rem) > 0.01 && (
                                    <button
                                      type="button"
                                      onClick={() => handleSplitAmountChange(methodId, String(rem))}
                                      className="px-1.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-black whitespace-nowrap hover:bg-emerald-100"
                                    >
                                      الباقي
                                    </button>
                                  )}
                                  {selectedMethods.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveSplitMethod(methodId)}
                                      title="إزالة وسيلة الدفع"
                                      className="px-1.5 py-1 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-black"
                                    >
                                      ×
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {invoiceCalculation.hasSplitMismatch && (
                            <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              مجموع المبالغ الموزعة يجب أن يساوي المدفوع ({formatCurrency(invoiceCalculation.effectivePaid)})
                            </p>
                          )}
                        </div>
                      )}

                      {selectedMethods.includes('vodafone_cash') && (
                        <div className="space-y-1.5">
                          <select
                            value={shopWalletId}
                            onChange={(e) => setShopWalletId(e.target.value)}
                            className="w-full px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="">-- اختر خط المحل (اختياري) --</option>
                            {(shopWallets || []).map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.label} - {w.phoneNumber} ({formatCurrency(w.balance || 0)})
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50">
                            <span className="text-[10px] font-black text-emerald-900 dark:text-emerald-200 whitespace-nowrap shrink-0">
                              المحسوب بالفاتورة
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={vfCustomWalletAmount}
                              onChange={(e) => setVfCustomWalletAmount(e.target.value)}
                              placeholder={`${invoiceCalculation.autoVfWalletAmount}`}
                              className="flex-1 min-w-0 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-xs font-mono font-black text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                            />
                            {invoiceCalculation.vfShareAmount > 0 && (
                              <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
                                للخط: {formatCurrency(invoiceCalculation.vfShareAmount)}
                              </span>
                            )}
                            {vfCustomWalletAmount !== '' && (
                              <button
                                type="button"
                                onClick={() => setVfCustomWalletAmount('')}
                                className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 whitespace-nowrap shrink-0"
                              >
                                افتراضي
                              </button>
                            )}
                          </div>

                          <ClientCommissionControl
                            compact={true}
                            allowNone
                            allowAdd={false}
                            title="عمولة فودافون كاش:"
                            baseAmount={invoiceCalculation.vfShareAmount}
                            commission={vfCommissionProxy}
                            summaryLabel="المحسوب للفاتورة"
                          />
                        </div>
                      )}

                      {selectedMethods.includes('instapay') && (
                        <select
                          value={instapayAccountId}
                          onChange={(e) => setInstapayAccountId(e.target.value)}
                          className="w-full px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="">-- اختر حساب إنستاباي --</option>
                          {(instapayAccounts || []).map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.accountName} ({formatCurrency(a.balance || 0)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                    {customerMode === 'client' && (
                      <div className="sm:col-span-5 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 focus-within:border-emerald-500">
                        <span className="text-[10px] font-black text-slate-500 dark:text-slate-400 shrink-0">
                          المدفوع
                        </span>
                        <input
                          ref={paidInputRef}
                          type="text"
                          dir="ltr"
                          inputMode="decimal"
                          value={paidAmount}
                          onChange={(e) => handlePaidAmountChange(e.target.value)}
                          placeholder="0"
                          aria-label="المبلغ المدفوع من العميل"
                          className="w-full min-w-0 bg-transparent text-xs font-black font-mono text-center text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                    )}
                    <input
                      type="datetime-local"
                      value={customDate}
                      onChange={(e) => handleCustomDateChange(e.target.value)}
                      className={`${
                        customerMode === 'client' ? 'sm:col-span-7' : 'sm:col-span-6'
                      } w-full px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:border-emerald-500`}
                    />
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="ملاحظات (اختياري)..."
                      className={`${
                        customerMode === 'client' ? 'sm:col-span-12' : 'sm:col-span-6'
                      } w-full px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500`}
                    />
                  </div>
                </div>

                {/* 4. Receipt Totals & Submit */}
                <div className="px-3 py-2 space-y-1.5">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <span>المجموع ({invoiceCalculation.totalQty} بند)</span>
                      <span className="font-mono font-black text-slate-800 dark:text-slate-100">
                        {formatCurrency(invoiceCalculation.subtotal)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      <span>الخصم (ج.م)</span>
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="decimal"
                        value={discount}
                        onChange={(e) => setDiscount(convertArabicDigits(e.target.value).replace(/[^0-9.]/g, ''))}
                        placeholder="0"
                        className="w-20 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono font-black text-center text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-black text-slate-900 dark:text-white text-xs">الصافي</span>
                        <span className="text-base font-black font-mono text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(invoiceCalculation.netTotal)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-bold pt-0.5 border-t border-slate-100 dark:border-slate-800">
                        <span className="text-slate-500 dark:text-slate-400">
                          المدفوع: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{formatCurrency(invoiceCalculation.effectiveCollectedPaid)}</strong>
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          المتبقي: <strong className={`font-mono ${invoiceCalculation.remainingAmount > 0 ? 'text-rose-600 dark:text-rose-400 font-black' : 'text-slate-600 dark:text-slate-300'}`}>{formatCurrency(invoiceCalculation.remainingAmount)}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {submitBlockReason && (
                    <p className="text-[10px] font-black text-rose-600 dark:text-rose-400 text-center bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-lg px-2 py-1">
                      {submitBlockReason}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={!isFormValid}
                    className={`w-full py-2 px-3 rounded-xl disabled:opacity-40 text-white font-black text-xs shadow-xs transition-colors flex items-center justify-center gap-1.5 ${
                      editingInvoice ? 'bg-blue-600 hover:bg-blue-700' : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{editingInvoice ? 'حفظ تعديل الفاتورة' : 'اعتماد وإصدار الفاتورة'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          SALES INVOICES HISTORY & FILTERS PAGE (سجل الفواتير)
         ============================================================ */}
      {activeView === 'history' && (
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5 items-stretch md:items-center justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث في سجل الفواتير برقم الفاتورة، العميل، أو الصنف..."
              className="w-full pr-9 pl-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-red-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'paid', label: 'مسددة' },
              ...(customerModeFilter !== 'walkin'
                ? [
                    { id: 'partial', label: 'جزئي' },
                    { id: 'unpaid', label: 'آجل' }
                  ]
                : [])
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors border ${
                  statusFilter === opt.id
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}

            <select
              value={customerModeFilter}
              onChange={(e) => {
                const nextMode = e.target.value;
                setCustomerModeFilter(nextMode);
                if (nextMode === 'walkin' && (statusFilter === 'partial' || statusFilter === 'unpaid')) {
                  setStatusFilter('all');
                }
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-black bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 focus:outline-none"
            >
              <option value="all">كل العملاء</option>
              <option value="client">العملاء العاديين</option>
              <option value="walkin">عملاء نقدي</option>
            </select>
          </div>
        </div>

        {/* Invoices Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          {filteredInvoices.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Receipt className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                {(salesInvoices || []).length > 0
                  ? 'لا توجد فواتير مطابقة لليوم أو الفلتر المحدد'
                  : 'لا توجد فواتير مسجلة'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-bold">
                {(salesInvoices || []).length > 0
                  ? 'جرّب تغيير التاريخ أو مسح الفلاتر لعرض جميع الفواتير.'
                  : 'اضغط على زر العودة للفواتير لإصدار أول فاتورة بيع من المحل.'}
              </p>
              {(salesInvoices || []).length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter('');
                    setSearchTerm('');
                    setStatusFilter('all');
                    setCustomerModeFilter('all');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>عرض كل الفواتير</span>
                </button>
              ) : (
                canSell && (
                  <button
                    type="button"
                    onClick={() => navigateSalesView('pos')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إصدار فاتورة جديدة</span>
                  </button>
                )
              )}
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] font-black text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4">الفاتورة</th>
                      <th className="py-3 px-4">العميل</th>
                      <th className="py-3 px-4">الأصناف</th>
                      <th className="py-3 px-4">الإجمالي</th>
                      <th className="py-3 px-4">المدفوع</th>
                      <th className="py-3 px-4">الحالة</th>
                      <th className="py-3 px-4 text-center">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
                    {paginatedInvoices.map((inv) => {
                      const statusBadge = STATUS_BADGE_MAP[inv.paymentStatus] || STATUS_BADGE_MAP.paid;
                      return (
                        <tr
                          key={inv.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <span className="font-black text-slate-900 dark:text-white text-xs block">
                              {inv.invoiceName || inv.invoiceNumber}
                            </span>
                            {inv.invoiceName && (
                              <span className="font-mono text-[10px] font-bold text-slate-400 block">
                                {inv.invoiceNumber}
                              </span>
                            )}
                            <span className="text-[11px] font-bold text-slate-400">
                              {formatDateArabic(inv.date)}{inv.time ? ` • ${inv.time}` : ''}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              {inv.customerMode === 'client' ? (
                                <UserCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                              ) : (
                                <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <div>
                                <span className="font-black text-slate-800 dark:text-slate-100 block text-xs">
                                  {inv.customerName}
                                </span>
                                {inv.customerPhone && (
                                  <span className="text-[11px] text-slate-400 font-mono">
                                    {inv.customerPhone}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-800 dark:text-slate-200 text-xs block">
                              {(inv.items || [])[0]?.productName || '—'}
                              {(inv.items || []).length > 1 ? ` (+${inv.items.length - 1})` : ''}
                            </span>
                            <span className="text-[11px] text-slate-400 font-bold">
                              {inv.itemsCount || 0} بند
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono">
                            <span className="font-black text-slate-900 dark:text-white block text-xs sm:text-sm">
                              {formatCurrency(inv.netTotal)}
                            </span>
                            {Number(inv.discount) > 0 && (
                              <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">
                                خصم {formatCurrency(inv.discount)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-black text-emerald-700 dark:text-emerald-400 font-mono block text-xs sm:text-sm">
                              {formatCurrency(inv.paidAmount)}
                            </span>
                            <span className="text-[11px] font-bold text-slate-400 block">
                              {formatInvoicePaymentText(inv)}
                            </span>
                            {Number(inv.vodafoneCommission) !== 0 && (
                              <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 font-mono block">
                                {Number(inv.vodafoneCommission) > 0 ? '+' : '-'}عمولة {formatCurrency(Math.abs(Number(inv.vodafoneCommission)))}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-black border ${statusBadge.cls}`}>
                              {statusBadge.label}
                            </span>
                            {Number(inv.remainingAmount) > 0 && (
                              <span className="block text-[11px] font-black text-rose-600 dark:text-rose-400 font-mono mt-0.5">
                                متبقي {formatCurrency(inv.remainingAmount)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedInvoice(inv)}
                                title="عرض الفاتورة"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              {canEdit && canSell && (
                                <button
                                  type="button"
                                  onClick={() => handleStartEditInvoice(inv)}
                                  title="تعديل الفاتورة"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {resolveInvoiceWhatsAppPhone(inv) && (
                                <button
                                  type="button"
                                  onClick={() => handleSendWhatsApp(inv)}
                                  title="إرسال عبر واتساب"
                                  className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                                >
                                  <MessageCircle className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopySummary(inv)}
                                title="نسخ للواتساب"
                                className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                              >
                                {copiedId === inv.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                              </button>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteInvoice(inv)}
                                  title="حذف وعكس الفاتورة"
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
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

              {/* Mobile List */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedInvoices.map((inv) => {
                  const statusBadge = STATUS_BADGE_MAP[inv.paymentStatus] || STATUS_BADGE_MAP.paid;
                  return (
                    <div key={inv.id} className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-black text-slate-900 dark:text-white text-sm">{inv.customerName}</p>
                          <p className="text-[11px] font-bold text-slate-400">
                            {inv.invoiceName ? `${inv.invoiceName} (${inv.invoiceNumber})` : inv.invoiceNumber} • {formatDateArabic(inv.date)}
                          </p>
                        </div>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 font-bold flex items-center justify-between">
                        <span>
                          {(inv.items || [])[0]?.productName || '—'}
                          {(inv.items || []).length > 1 ? ` (+${inv.items.length - 1})` : ''} • {inv.itemsCount || 0} بند
                        </span>
                        <span className="font-black font-mono text-slate-900 dark:text-white">
                          {formatCurrency(inv.netTotal)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="font-bold text-slate-500 dark:text-slate-400">
                          {Number(inv.remainingAmount) > 0 ? (
                            <span className="text-rose-600 dark:text-rose-400 font-black font-mono">
                              متبقي: {formatCurrency(inv.remainingAmount)}
                            </span>
                          ) : (
                            <span>مدفوع: {formatCurrency(inv.paidAmount)}</span>
                          )}
                          <span className="text-[10px] text-slate-400 block">{formatInvoicePaymentText(inv)}</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedInvoice(inv)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-black text-xs"
                          >
                            عرض
                          </button>
                          {resolveInvoiceWhatsAppPhone(inv) && (
                            <button
                              type="button"
                              onClick={() => handleSendWhatsApp(inv)}
                              title="إرسال عبر واتساب"
                              className="p-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                          )}
                          {canEdit && canSell && (
                            <button
                              type="button"
                              onClick={() => handleStartEditInvoice(inv)}
                              title="تعديل الفاتورة"
                              className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 font-black text-xs inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>تعديل</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteInvoice(inv)}
                              className="p-1 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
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
                <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                  <span>
                    صفحة {safePage} من {totalPages}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      )}

      </div>

      {/* ============================================================
          QUICK GENERAL EXPENSE MODAL (خصم مباشر من نقدية الدرج)
         ============================================================ */}
      {shouldRenderQuickExpense && (
        <dialog
          ref={quickExpDialogRef}
          onClick={(e) => {
            if (e.target === quickExpDialogRef.current) setShowQuickExpenseModal(false);
          }}
          aria-labelledby="sales-quick-expense-title"
          dir="rtl"
          className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-md bg-white dark:bg-slate-900 rounded-2xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden print:hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 id="sales-quick-expense-title" className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                  تسجيل مصروف عام سريع
                </h3>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  يُخصم مباشرة من نقدية الدرج ويُحفظ في سجل المشتريات
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowQuickExpenseModal(false)}
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanStatement = quickExpStatement.trim();
              const expAmt = Number(quickExpAmount) || 0;
              const drawerAvail = Math.max(0, Number(treasury?.drawerCash) || 0);
              if (!cleanStatement) {
                showToast('يرجى كتابة بيان وتفاصيل المصروف', 'error');
                return;
              }
              if (expAmt <= 0) {
                showToast('يرجى إدخال قيمة المصروف بشكل صحيح أكبر من صفر', 'error');
                return;
              }
              if (expAmt > drawerAvail) {
                showToast(`نقدية الدرج المتاحة (${formatCurrency(drawerAvail)}) لا تكفي لخصم (${formatCurrency(expAmt)})!`, 'error');
                return;
              }
              const saved = addPurchase?.({
                type: 'general_expense',
                invoiceNumber: buildPurchaseInvoiceNumber('general_expense'),
                date: formatLocalDateTimeInput(),
                supplierName: 'مصروف عام للمحل',
                expenseCategory: quickExpCategory,
                items: [
                  {
                    name: cleanStatement,
                    category: quickExpCategory,
                    quantity: 1,
                    unitCost: expAmt,
                    totalCost: expAmt
                  }
                ],
                totalAmount: expAmt,
                paidAmount: expAmt,
                remainingAmount: 0,
                paymentMethod: 'cash',
                paidChannel: 'drawerCash',
                updateInventory: false,
                notes: quickExpNotes.trim()
              });
              if (saved) {
                setShowQuickExpenseModal(false);
              }
            }}
            className="p-5 space-y-3.5"
          >
            <div className="px-3 py-2 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-800 dark:text-emerald-200">نقدية الدرج المتاحة حالياً:</span>
              <span className="font-mono font-black text-emerald-700 dark:text-emerald-400">
                {formatCurrency(treasury?.drawerCash || 0)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                تصنيف المصروف *
              </label>
              <select
                value={quickExpCategory}
                onChange={(e) => setQuickExpCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                بيان المصروف *
              </label>
              <input
                type="text"
                autoFocus
                value={quickExpStatement}
                onChange={(e) => setQuickExpStatement(e.target.value)}
                placeholder="مثال: فاتورة كهرباء، ضيافة، صيانة، نثريات..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                المبلغ المخصوم من الدرج (ج.م) *
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={quickExpAmount}
                onChange={(e) => setQuickExpAmount(convertArabicDigits(e.target.value))}
                placeholder="0"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-black text-amber-600 dark:text-amber-400 focus:outline-none focus:border-amber-500"
                required
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {[50, 100, 250, 500, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setQuickExpAmount(String(amt))}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-bold hover:bg-amber-100 dark:hover:bg-amber-950/40"
                  >
                    {formatCurrency(amt)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                ملاحظات (اختياري)
              </label>
              <input
                type="text"
                value={quickExpNotes}
                onChange={(e) => setQuickExpNotes(e.target.value)}
                placeholder="أي تفاصيل إضافية..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowQuickExpenseModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-black"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={(Number(quickExpAmount) || 0) > (Number(treasury?.drawerCash) || 0)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>تأكيد وخصم من الدرج</span>
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* ============================================================
          INVOICE DETAILS & PRINT PREVIEW MODAL
         ============================================================ */}
      {shouldRenderDetails && selectedInvoice && (
        <dialog
          ref={detailsDialogRef}
          onClick={(e) => {
            if (e.target === detailsDialogRef.current) handleCloseDetails();
          }}
          aria-labelledby="sales-details-modal-title"
          dir="rtl"
          className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-3xl lg:max-w-4xl bg-white dark:bg-slate-900 rounded-2xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden print:static print:inset-auto print:m-0 print:w-full print:max-w-full print:border-0 print:shadow-none print:rounded-none print:overflow-visible print:bg-white"
        >
          <div className="flex flex-col max-h-[90vh] overflow-hidden print:block print:max-h-none print:overflow-visible">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 print:border-slate-300 print:px-4 print:py-3">
              <div className="flex items-center gap-3 min-w-0">
                <ElaasarLogo size="lg" hideText showSubtitle={false} className="cursor-default pointer-events-none shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-tight print:text-black">
                    الأعصر
                  </h2>
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-tight mt-0.5 print:text-slate-700">
                    إدارة أ/ أحمد الأعصر
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <div className="min-w-0 text-left">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {selectedInvoice.invoiceName ? `فاتورة مبيعات • ${selectedInvoice.invoiceNumber}` : 'فاتورة مبيعات'}
                  </p>
                  {isRenamingModalInvoice ? (
                    <div className="flex items-center gap-1.5 mt-0.5 print:hidden">
                      <input
                        type="text"
                        autoFocus
                        value={modalRenameDraft}
                        onChange={(e) => setModalRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const updated = renameSalesInvoice(selectedInvoice.id, modalRenameDraft);
                            if (updated) {
                              setSelectedInvoice(updated);
                              if (lastIssuedInvoice?.id === updated.id) setLastIssuedInvoice(updated);
                            }
                            setIsRenamingModalInvoice(false);
                          } else if (e.key === 'Escape') {
                            setIsRenamingModalInvoice(false);
                          }
                        }}
                        placeholder={`اسم الفاتورة (${selectedInvoice.invoiceNumber})...`}
                        className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updated = renameSalesInvoice(selectedInvoice.id, modalRenameDraft);
                          if (updated) {
                            setSelectedInvoice(updated);
                            if (lastIssuedInvoice?.id === updated.id) setLastIssuedInvoice(updated);
                          }
                          setIsRenamingModalInvoice(false);
                        }}
                        title="حفظ الاسم"
                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsRenamingModalInvoice(false)}
                        title="إلغاء"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-end gap-1.5">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalRenameDraft(selectedInvoice.invoiceName || '');
                            setIsRenamingModalInvoice(true);
                          }}
                          title="تعديل اسم الفاتورة"
                          className="p-1 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors shrink-0 print:hidden"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <h3 id="sales-details-modal-title" className="text-sm font-black text-slate-900 dark:text-white truncate print:text-black">
                        {selectedInvoice.invoiceName || selectedInvoice.invoiceNumber}
                      </h3>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCloseDetails}
                  className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 print:hidden"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 flex-1 min-h-0 flex flex-col gap-3.5 overflow-hidden print:block print:overflow-visible print:space-y-3 print:p-3">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 text-xs shrink-0 print:bg-slate-50 print:border print:border-slate-200">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 font-bold block">العميل</span>
                  {isEditingModalCustomer ? (
                    <div className="flex items-center gap-1 mt-1 print:hidden">
                      <input
                        type="text"
                        autoFocus
                        value={modalCustomerDraft}
                        onChange={(e) => setModalCustomerDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const cleanCust = modalCustomerDraft.trim();
                            if (canEdit) {
                              const updated = updateSalesInvoiceCustomerName(selectedInvoice.id, cleanCust);
                              if (updated) {
                                setSelectedInvoice(updated);
                                if (lastIssuedInvoice?.id === updated.id) setLastIssuedInvoice(updated);
                              }
                              setPrintCustomerOverride('');
                            } else {
                              setPrintCustomerOverride(cleanCust);
                            }
                            setIsEditingModalCustomer(false);
                          } else if (e.key === 'Escape') {
                            setIsEditingModalCustomer(false);
                          }
                        }}
                        placeholder="اكتب اسم العميل..."
                        className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const cleanCust = modalCustomerDraft.trim();
                          if (canEdit) {
                            const updated = updateSalesInvoiceCustomerName(selectedInvoice.id, cleanCust);
                            if (updated) {
                              setSelectedInvoice(updated);
                              if (lastIssuedInvoice?.id === updated.id) setLastIssuedInvoice(updated);
                            }
                            setPrintCustomerOverride('');
                          } else {
                            setPrintCustomerOverride(cleanCust);
                          }
                          setIsEditingModalCustomer(false);
                        }}
                        title="حفظ اسم العميل"
                        className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingModalCustomer(false)}
                        title="إلغاء"
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-slate-900 dark:text-white text-sm print:text-black">
                        {printCustomerOverride || selectedInvoice.customerName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const current = printCustomerOverride || selectedInvoice.customerName || '';
                          setModalCustomerDraft(current === 'عميل نقدي' ? '' : current);
                          setIsEditingModalCustomer(true);
                        }}
                        title="كتابة أو تعديل اسم العميل"
                        className="p-1 rounded-md text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors shrink-0 print:hidden"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  {selectedInvoice.customerPhone && (
                    <span className="block font-mono text-slate-500 mt-0.5">{selectedInvoice.customerPhone}</span>
                  )}
                </div>
                <div className="text-left">
                  <span className="text-slate-500 dark:text-slate-400 font-bold block">التاريخ والوقت</span>
                  <span className="font-black text-slate-900 dark:text-white print:text-black">
                    {formatDateArabic(selectedInvoice.date)}{selectedInvoice.time ? ` • ${selectedInvoice.time}` : ''}
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    {selectedInvoice.performedBy || 'صاحب المحل'} • {(selectedInvoice.items || []).length} بند
                  </span>
                </div>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl flex-1 min-h-0 overflow-y-auto print:overflow-visible print:max-h-none print:border-slate-300">
                <table className="w-full text-right text-xs sm:text-[13px]">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700 print:static">
                    <tr>
                      <th className="py-2 px-3 w-8 text-center text-slate-400">#</th>
                      <th className="py-2 px-3">البند</th>
                      <th className="py-2 px-3 text-center whitespace-nowrap">الكمية</th>
                      <th className="py-2 px-3 text-center whitespace-nowrap">السعر</th>
                      <th className="py-2 px-3 text-left whitespace-nowrap">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(selectedInvoice.items || []).map((it, i) => (
                      <tr key={i} className="font-bold text-slate-800 dark:text-slate-200 print:text-black">
                        <td className="py-2 px-3 text-center font-mono text-[11px] text-slate-400">{i + 1}</td>
                        <td className="py-2 px-3">
                          {it.productName} <span className="text-slate-400 font-normal">({it.variantColor})</span>
                        </td>
                        <td className="py-2 px-3 text-center font-mono whitespace-nowrap">{it.quantity}</td>
                        <td className="py-2 px-3 text-center font-mono whitespace-nowrap">{formatCurrency(it.unitPrice)}</td>
                        <td className="py-2 px-3 font-mono text-left font-black whitespace-nowrap">{formatCurrency(it.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1.5 text-xs border-t border-slate-200 dark:border-slate-800 pt-3 shrink-0">
                <div className="flex justify-between font-bold text-slate-500 dark:text-slate-400">
                  <span>المجموع قبل الخصم</span>
                  <span className="font-mono whitespace-nowrap">{formatCurrency(selectedInvoice.subtotal)}</span>
                </div>
                {Number(selectedInvoice.discount) > 0 && (
                  <div className="flex justify-between font-bold text-amber-600 dark:text-amber-400">
                    <span>الخصم</span>
                    <span className="font-mono whitespace-nowrap">-{formatCurrency(selectedInvoice.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black text-slate-900 dark:text-white pt-1 print:text-black">
                  <span>الإجمالي النهائي</span>
                  <span className="font-mono whitespace-nowrap">{formatCurrency(selectedInvoice.netTotal)}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-700 dark:text-emerald-400">
                  <span>المدفوع ({formatInvoicePaymentText(selectedInvoice)})</span>
                  <span className="font-mono whitespace-nowrap">{formatCurrency(selectedInvoice.paidAmount)}</span>
                </div>
                {Number(selectedInvoice.vodafoneCommission) !== 0 && (
                  <>
                    <div className="flex justify-between font-bold text-rose-700 dark:text-rose-400">
                      <span>عمولة فودافون كاش</span>
                      <span className="font-mono whitespace-nowrap" dir="ltr">
                        {Number(selectedInvoice.vodafoneCommission) > 0 ? '+' : '-'}
                        {formatCurrency(Math.abs(Number(selectedInvoice.vodafoneCommission)))}
                      </span>
                    </div>
                    <div className="flex justify-between font-black text-rose-800 dark:text-rose-300">
                      <span>المحسوب في الفاتورة بعد العمولة</span>
                      <span className="font-mono whitespace-nowrap">
                        {formatCurrency(selectedInvoice.walletCollectedAmount ?? (Number(selectedInvoice.paidAmount) + Number(selectedInvoice.vodafoneCommission)))}
                      </span>
                    </div>
                  </>
                )}
                {Number(selectedInvoice.remainingAmount) > 0 && (
                  <div className="flex justify-between font-black text-rose-600 dark:text-rose-400">
                    <span>المتبقي (آجل)</span>
                    <span className="font-mono whitespace-nowrap">{formatCurrency(selectedInvoice.remainingAmount)}</span>
                  </div>
                )}
                {selectedInvoice.notes && (
                  <p className="text-slate-500 dark:text-slate-400 pt-1">
                    ملاحظات: {selectedInvoice.notes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800 shrink-0 print:hidden">
                <div className="flex flex-wrap items-center gap-1.5">
                  {resolveInvoiceWhatsAppPhone(selectedInvoice) && (
                    <button
                      type="button"
                      onClick={() => handleSendWhatsApp(selectedInvoice)}
                      title={`إرسال للرقم ${resolveInvoiceWhatsAppPhone(selectedInvoice)}`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>إرسال واتساب</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopySummary(selectedInvoice)}
                    title="نسخ نص الفاتورة للواتساب"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-black transition-colors"
                  >
                    {copiedId === selectedInvoice.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === selectedInvoice.id ? 'تم النسخ' : 'نسخ'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print?.()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>طباعة</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {canEdit && canSell && (
                    <button
                      type="button"
                      onClick={() => handleStartEditInvoice(selectedInvoice)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-xs font-black transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteInvoice(selectedInvoice)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-black transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCloseDetails}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black transition-colors"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
