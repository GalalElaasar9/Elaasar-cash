import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { Popover } from '../design-system';
import { getInstantProvider, getInstantTypeLabel } from '../utils/instantBalance';
import {
  formatCurrency,
  formatDateArabic,
  formatPhone,
  formatPhoneLtr,
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  calculateWalletStats,
  getTodayString,
  getLocalDateString,
  getPaymentMethodLabel,
  getPaginationItems
} from '../utils/formatters';
import { storage } from '../utils/storage';
import { compressImageFileToDataUrl } from '../utils/imageCompression';
import {
  PALETTE_SWATCHES,
  createDefaultVariantRow,
  resolveInitialItemVariants,
  getPurchaseItemVariants,
  getPurchaseItemTotalQuantity,
  validateAndNormalizeItemVariants
} from '../utils/purchaseVariants';
import {
  GOODS_CATEGORIES,
  INSTANT_PROVIDERS,
  formatLocalDateTimeInput,
  buildPurchaseInvoiceNumber,
  createGoodsPurchaseItem,
  computePurchaseMetrics,
  buildGoodsFinalItems,
  resolveScopedGoodsSearch,
  resolveSupplierPurchaseCommission,
  resolveClientPurchaseCommission
} from '../utils/purchaseFormUtils';
import {
  readPinnedQuickPurchaseProductIds,
  readHiddenQuickPurchaseProductIds,
  togglePinnedQuickPurchaseProductId,
  hideQuickPurchaseProductId,
  buildQuickBalanceKey,
  readPinnedQuickPurchaseBalanceKeys,
  togglePinnedQuickPurchaseBalanceKey
} from '../utils/quickSellPrefs';
import {
  PHONE_MODELS_BY_BRAND,
  ACCESSORY_BRANDS,
  STORAGE_PRESETS
} from './AddProductModal';
import {
  ClientCommissionControl,
  useClientCommission,
  InstapayFeeControl
} from './CommissionControl';
import SearchableSupplierSelect from './SearchableSupplierSelect';
import SearchableClientSelect from './SearchableClientSelect';
import NumericInput from './NumericInput';
import QuickSectionPagination from './QuickSectionPagination';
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
  ChevronDown,
  Coins,
  Smartphone,
  X,
  RotateCcw,
  ArrowUpRight,
  ArrowRight,
  History,
  Plus,
  Minus,
  Check,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  CreditCard,
  DollarSign,
  Landmark,
  Wallet,
  Layers,
  Users,
  Phone,
  Edit2,
  Palette,
  Upload,
  Image as ImageIcon,
  Star,
  Flame,
  Link
} from 'lucide-react';

const SPLIT_WIDTH_STORAGE_KEY = 'elaasar_cash_purchases_split_width_v1';
const DEFAULT_WORKSPACE_PCT = 56;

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

function calcInstapayFeeSimple(amount, ratePerThousand = '5') {
  const amt = Math.max(0, Number(amount) || 0);
  const rateNum = Math.min(10, Math.max(0, Number(ratePerThousand) || 0));
  if (amt <= 0 || rateNum <= 0) return { feeAmount: 0, rateNum, totalWithFee: amt };
  const feeAmount = Number(((amt / 1000) * rateNum).toFixed(2));
  return {
    feeAmount,
    rateNum,
    totalWithFee: Number((amt + feeAmount).toFixed(2))
  };
}

export default function PurchasesView({ onNavigateToSuppliers }) {
  const {
    purchases = [],
    inventory = [],
    shopWallets = [],
    instapayAccounts = [],
    instantBalanceAccounts = [],
    treasury = {},
    transactions = [],
    clients = [],
    suppliers = [],
    uniqueSuppliers = [],
    addPurchase,
    deletePurchase,
    updateShopWallet,
    hasPermission,
    setActiveModal,
    setModalData,
    todayPurchasesAmount,
    monthPurchasesAmount,
    totalSupplierDebt,
    generalExpensesTotal,
    cashLiquidityPurchasesTotal,
    instantLiquidityPurchasesTotal,
    instapayLiquidityPurchasesTotal,
    purchaseDraft,
    setPurchaseDraft,
    showToast,
    askConfirm
  } = useCash();

  const canManagePurchases = hasPermission ? hasPermission('allowPurchasesAndSuppliers') : true;

  // View Navigation & Resizable Split Layout (mirrors SalesView)
  const [activeView, setActiveView] = useState(() => (canManagePurchases ? 'pos' : 'history'));
  const [openStatKeys, setOpenStatKeys] = useState([]);
  const [lastIssuedPurchase, setLastIssuedPurchase] = useState(null);
  const workspaceRef = useRef(null);
  const invoiceSectionRef = useRef(null);
  const submitLockRef = useRef(false);

  const [catalogWidthPct, setCatalogWidthPct] = useState(() => {
    const raw = Number(storage.getScopedMeta(SPLIT_WIDTH_STORAGE_KEY, String(DEFAULT_WORKSPACE_PCT)));
    return Number.isFinite(raw) ? Math.min(72, Math.max(35, raw)) : DEFAULT_WORKSPACE_PCT;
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
      const distanceFromRight = rect.right - clientX;
      const nextPct = Math.round(Math.min(72, Math.max(35, (distanceFromRight / rect.width) * 100)) * 10) / 10;
      setCatalogWidthPct(nextPct);
    };

    const handleMouseMove = (ev) => updateWidthFromClientX(ev.clientX);
    const handleTouchMove = (ev) => {
      if (ev.touches?.[0]) updateWidthFromClientX(ev.touches[0].clientX);
    };
    const stopResize = () => setIsResizingSplit(false);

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
    setCatalogWidthPct(DEFAULT_WORKSPACE_PCT);
  };

  const toggleStatKey = (key) => {
    setOpenStatKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  // ==========================================
  // PURCHASE COMPOSER STATE (Preserves 100% of Purchases Logic)
  // ==========================================
  const [purchaseType, setPurchaseType] = useState(() =>
    purchaseDraft?.purchaseType && purchaseDraft.purchaseType !== 'general_expense'
      ? purchaseDraft.purchaseType
      : 'inventory_goods'
  );
  const [invoiceNumber, setInvoiceNumber] = useState(
    () => purchaseDraft?.invoiceNumber || buildPurchaseInvoiceNumber('inventory_goods')
  );
  const [isCustomDateManual, setIsCustomDateManual] = useState(false);
  const [date, setDate] = useState(() => formatLocalDateTimeInput());

  useEffect(() => {
    if (isCustomDateManual) return undefined;
    const syncLiveClock = () => {
      const nowStr = formatLocalDateTimeInput();
      setDate((prev) => (prev === nowStr ? prev : nowStr));
    };
    syncLiveClock();
    const timerId = setInterval(syncLiveClock, 5000);
    return () => clearInterval(timerId);
  }, [isCustomDateManual]);
  const [supplierName, setSupplierName] = useState(() => purchaseDraft?.supplierName || '');
  const [supplierPhone, setSupplierPhone] = useState(() => purchaseDraft?.supplierPhone || '');
  const [notes, setNotes] = useState(() => purchaseDraft?.notes || '');

  // Goods Specific State
  const [goodsFocus, setGoodsFocus] = useState(() => purchaseDraft?.goodsFocus || 'accessories');
  const [goodsSearch, setGoodsSearch] = useState('');
  const [goodsSearchLimit, setGoodsSearchLimit] = useState(40);
  const [pinnedQuickPurchaseIds, setPinnedQuickPurchaseIds] = useState(() => readPinnedQuickPurchaseProductIds());
  const [hiddenQuickPurchaseIds, setHiddenQuickPurchaseIds] = useState(() => readHiddenQuickPurchaseProductIds());
  const [pinnedQuickPurchaseBalanceKeys, setPinnedQuickPurchaseBalanceKeys] = useState(() => readPinnedQuickPurchaseBalanceKeys());
  const [quickPurchaseFilterType, setQuickPurchaseFilterType] = useState('all'); // 'all' | 'product' | 'balance'
  const [quickPurchaseSearch, setQuickPurchaseSearch] = useState('');
  const [quickPurchasePage, setQuickPurchasePage] = useState(1);
  const [isQuickPurchasesOpen, setIsQuickPurchasesOpen] = useState(true);
  const [showQuickBalancePicker, setShowQuickBalancePicker] = useState(false);
  const goodsSearchInputRef = useRef(null);
  const [updateInventory, setUpdateInventory] = useState(() =>
    purchaseDraft?.updateInventory !== undefined ? purchaseDraft.updateInventory : true
  );
  const [items, setItems] = useState(() =>
    Array.isArray(purchaseDraft?.items) && purchaseDraft.items.length > 0
      ? purchaseDraft.items
      : [createGoodsPurchaseItem(`item-${Date.now()}-1`, 'accessories')]
  );
  const [expandedItemIds, setExpandedItemIds] = useState(() => {
    if (purchaseDraft?.expandedItemIds) return purchaseDraft.expandedItemIds;
    return {};
  });
  const [imagePanelState, setImagePanelState] = useState({});

  // Cash / Instant / InstaPay Liquidity Specific State
  const [liquiditySourceType, setLiquiditySourceType] = useState(() => purchaseDraft?.liquiditySourceType || 'supplier');
  const [selectedSupplierId, setSelectedSupplierId] = useState(() => purchaseDraft?.selectedSupplierId || '');
  const [selectedClientId, setSelectedClientId] = useState(() => purchaseDraft?.selectedClientId || '');
  const [targetWalletId, setTargetWalletId] = useState(
    () => purchaseDraft?.targetWalletId || shopWallets?.[0]?.id || ''
  );
  const [isEditingShopLine, setIsEditingShopLine] = useState(false);
  const [editShopPhone, setEditShopPhone] = useState('');
  const [editShopLabel, setEditShopLabel] = useState('');
  const [purchasedCashAmount, setPurchasedCashAmount] = useState(() => purchaseDraft?.purchasedCashAmount || '');
  const [cashCostAmount, setCashCostAmount] = useState(() => purchaseDraft?.cashCostAmount || '');
  const [isCustomCost, setIsCustomCost] = useState(() => Boolean(purchaseDraft?.isCustomCost));
  const [instapayFeeRate, setInstapayFeeRate] = useState(() => purchaseDraft?.instapayFeeRate || '5');
  const cashCommission = useClientCommission(
    purchaseDraft?.cashCommissionMode || 'deduct',
    purchaseDraft?.cashCommissionFactor || '0.99'
  );

  const [instantProvider, setInstantProvider] = useState(() => {
    if (purchaseDraft?.instantProvider) return purchaseDraft.instantProvider;
    return ['obay', 'masary', 'fawry'].find((pid) => instantBalanceAccounts.some((a) => a.provider === pid)) || 'obay';
  });
  const [targetInstantAccountId, setTargetInstantAccountId] = useState(() => {
    if (purchaseDraft?.targetInstantAccountId) return purchaseDraft.targetInstantAccountId;
    const initProv = ['obay', 'masary', 'fawry'].find((pid) => instantBalanceAccounts.some((a) => a.provider === pid)) || 'obay';
    return instantBalanceAccounts.find((a) => a.provider === initProv)?.id || '';
  });
  const [purchasedInstantAmount, setPurchasedInstantAmount] = useState(() => purchaseDraft?.purchasedInstantAmount || '');
  const instantCommission = useClientCommission(
    purchaseDraft?.instantCommissionMode || 'none',
    purchaseDraft?.instantCommissionFactor || '1.001',
    { allowDeduct: false }
  );

  const [targetInstapayAccountId, setTargetInstapayAccountId] = useState(
    () =>
      purchaseDraft?.targetInstapayAccountId ||
      instapayAccounts?.find((a) => a.isDefault)?.id ||
      instapayAccounts?.[0]?.id ||
      ''
  );
  const [purchasedInstapayAmount, setPurchasedInstapayAmount] = useState(
    () => purchaseDraft?.purchasedInstapayAmount || ''
  );
  const instapayBuyCommission = useClientCommission(
    purchaseDraft?.instapayBuyCommissionMode || 'none',
    purchaseDraft?.instapayBuyCommissionFactor || '0.99'
  );
  const walletPayCommission = useClientCommission(
    purchaseDraft?.walletPayCommissionMode || 'none',
    purchaseDraft?.walletPayCommissionFactor || '0.995'
  );

  // Payment State (Cash Drawer, InstaPay, Bank, Vodafone Cash, Partial, Credit — no Fawry/Masary/OPay)
  const [paymentMethod, setPaymentMethod] = useState(() => {
    const pm = purchaseDraft?.paymentMethod || 'cash';
    return pm === 'fawry' || pm === 'obay' || pm === 'masary' ? 'cash' : pm;
  });
  const [selectedWalletId, setSelectedWalletId] = useState(
    () => purchaseDraft?.selectedWalletId || shopWallets?.[0]?.id || ''
  );
  const [selectedInstapayAccountId, setSelectedInstapayAccountId] = useState(
    () =>
      purchaseDraft?.selectedInstapayAccountId ||
      instapayAccounts?.find((a) => a.isDefault)?.id ||
      instapayAccounts?.[0]?.id ||
      ''
  );
  const [selectedPaidChannel, setSelectedPaidChannel] = useState(() => {
    const ch = purchaseDraft?.selectedPaidChannel || 'drawerCash';
    return ch === 'fawry' || ch === 'obay' || ch === 'masary' ? 'drawerCash' : ch;
  });
  const [customPaidAmount, setCustomPaidAmount] = useState(() => purchaseDraft?.customPaidAmount || '');

  // Sync defaults if accounts load later
  useEffect(() => {
    if (!targetWalletId && shopWallets.length > 0) setTargetWalletId(shopWallets[0].id);
    if (!selectedWalletId && shopWallets.length > 0) setSelectedWalletId(shopWallets[0].id);
  }, [shopWallets, targetWalletId, selectedWalletId]);

  useEffect(() => {
    if (instapayAccounts.length > 0) {
      const defId = instapayAccounts.find((a) => a.isDefault)?.id || instapayAccounts[0].id;
      if (!targetInstapayAccountId) setTargetInstapayAccountId(defId);
      if (!selectedInstapayAccountId) setSelectedInstapayAccountId(defId);
    }
  }, [instapayAccounts, targetInstapayAccountId, selectedInstapayAccountId]);

  // Persist draft across tab switches
  useEffect(() => {
    setPurchaseDraft?.({
      purchaseType,
      invoiceNumber,
      date,
      supplierName,
      supplierPhone,
      notes,
      goodsFocus,
      updateInventory,
      items,
      expandedItemIds,
      liquiditySourceType,
      selectedSupplierId,
      selectedClientId,
      targetWalletId,
      purchasedCashAmount,
      cashCostAmount,
      isCustomCost,
      instapayFeeRate,
      cashCommissionMode: cashCommission.mode,
      cashCommissionFactor: cashCommission.factor,
      instantProvider,
      targetInstantAccountId,
      purchasedInstantAmount,
      instantCommissionMode: instantCommission.mode,
      instantCommissionFactor: instantCommission.factor,
      targetInstapayAccountId,
      purchasedInstapayAmount,
      instapayBuyCommissionMode: instapayBuyCommission.mode,
      instapayBuyCommissionFactor: instapayBuyCommission.factor,
      walletPayCommissionMode: walletPayCommission.mode,
      walletPayCommissionFactor: walletPayCommission.factor,
      paymentMethod,
      selectedWalletId,
      selectedInstapayAccountId,
      selectedPaidChannel,
      customPaidAmount
    });
  }, [
    purchaseType,
    invoiceNumber,
    date,
    supplierName,
    supplierPhone,
    notes,
    goodsFocus,
    updateInventory,
    items,
    expandedItemIds,
    liquiditySourceType,
    selectedSupplierId,
    selectedClientId,
    targetWalletId,
    purchasedCashAmount,
    cashCostAmount,
    isCustomCost,
    instapayFeeRate,
    cashCommission.mode,
    cashCommission.factor,
    instantProvider,
    targetInstantAccountId,
    purchasedInstantAmount,
    instantCommission.mode,
    instantCommission.factor,
    targetInstapayAccountId,
    purchasedInstapayAmount,
    instapayBuyCommission.mode,
    instapayBuyCommission.factor,
    walletPayCommission.mode,
    walletPayCommission.factor,
    paymentMethod,
    selectedWalletId,
    selectedInstapayAccountId,
    selectedPaidChannel,
    customPaidAmount,
    setPurchaseDraft
  ]);

  const metrics = useMemo(
    () =>
      computePurchaseMetrics({
        purchaseType,
        items,
        cashCostAmount,
        purchasedCashAmount,
        cashCommissionMode: cashCommission.mode,
        cashCommissionFactor: cashCommission.factor,
        purchasedInstantAmount,
        instantCommissionMode: instantCommission.mode,
        instantCommissionFactor: instantCommission.factor,
        purchasedInstapayAmount,
        instapayBuyCommissionMode: instapayBuyCommission.mode,
        instapayBuyCommissionFactor: instapayBuyCommission.factor,
        expenseAmount: 0,
        paymentMethod,
        customPaidAmount,
        selectedPaidChannel,
        liquiditySourceType,
        instapayFeeRate,
        calculateInstapayFeeFn: calcInstapayFeeSimple,
        walletPayCommissionMode: walletPayCommission.mode,
        walletPayCommissionFactor: walletPayCommission.factor,
        selectedWalletId,
        selectedInstapayAccountId,
        selectedInstantAccountId: '',
        targetWalletId,
        shopWallets,
        instapayAccounts,
        instantBalanceAccounts,
        treasury,
        transactions
      }),
    [
      purchaseType,
      items,
      cashCostAmount,
      purchasedCashAmount,
      cashCommission.mode,
      cashCommission.factor,
      purchasedInstantAmount,
      instantCommission.mode,
      instantCommission.factor,
      purchasedInstapayAmount,
      instapayBuyCommission.mode,
      instapayBuyCommission.factor,
      paymentMethod,
      customPaidAmount,
      selectedPaidChannel,
      liquiditySourceType,
      instapayFeeRate,
      walletPayCommission.mode,
      walletPayCommission.factor,
      selectedWalletId,
      selectedInstapayAccountId,
      targetWalletId,
      shopWallets,
      instapayAccounts,
      instantBalanceAccounts,
      treasury,
      transactions
    ]
  );

  const {
    rawCashCost,
    cashCommissionAmt,
    effectiveCashCostAmount,
    isInstantLiquidity,
    isInstapayLiquidity,
    isBalanceTopUp,
    instantCostCalc,
    instapayBuyCostCalc,
    totalInvoiceAmount,
    finalPaidAmount,
    remainingDebt,
    effectivePaidChannel,
    isCashWalkin,
    isPayingViaWallet,
    isPayingViaInstapay,
    instapayFeeCalc,
    totalInstapayWithFee,
    walletCommCalc,
    effectiveWalletPaid,
    chosenWalletObj,
    chosenWalletStats,
    purchaseSourceAvailable,
    effectiveRequiredSourceAmount,
    purchaseSourceLabel,
    targetLiquidityWalletObj,
    isTargetLiquidityOverCap,
    isPurchaseInsufficient,
    isPurchaseDailyExceeded,
    isPurchaseBlocked
  } = metrics;

  const resetPurchaseComposer = (nextType = purchaseType) => {
    const safeType = nextType === 'general_expense' ? 'inventory_goods' : nextType;
    const newItemId = `item-${Date.now()}-1`;
    setPurchaseType(safeType);
    setInvoiceNumber(buildPurchaseInvoiceNumber(safeType));
    setIsCustomDateManual(false);
    setDate(formatLocalDateTimeInput());
    setSelectedSupplierId('');
    setSelectedClientId('');
    setLiquiditySourceType('supplier');
    if (safeType === 'cash_liquidity') setSupplierName('موزع فودافون كاش المعتمد');
    else if (safeType === 'instant_liquidity') {
      setSupplierName(`موزع ${INSTANT_PROVIDERS[instantProvider]?.label || 'أوباي / مصاري / فوري'}`);
    } else if (safeType === 'instapay_liquidity') setSupplierName('موزع إنستاباي');
    else setSupplierName('');
    setSupplierPhone('');
    setNotes('');
    setGoodsSearch('');
    setGoodsSearchLimit(40);
    setUpdateInventory(true);
    const cat = goodsFocus === 'phones' ? 'phones' : 'accessories';
    setItems([createGoodsPurchaseItem(newItemId, cat)]);
    setExpandedItemIds({ [newItemId]: true });
    setImagePanelState({});
    setPurchasedCashAmount('');
    setCashCostAmount('');
    setIsCustomCost(false);
    setPurchasedInstantAmount('');
    setPurchasedInstapayAmount('');
    const isBal =
      safeType === 'cash_liquidity' ||
      safeType === 'instant_liquidity' ||
      safeType === 'instapay_liquidity';
    setPaymentMethod(isBal ? 'credit' : 'cash');
    setSelectedPaidChannel('drawerCash');
    setCustomPaidAmount('');
    cashCommission.reset('deduct', '0.99');
    instantCommission.reset('none', '1.001');
    instapayBuyCommission.reset('none', '0.99');
    walletPayCommission.reset('none', '0.995');
  };

  const handleSwitchType = (newType) => {
    setPurchaseType(newType);
    setInvoiceNumber(buildPurchaseInvoiceNumber(newType));

    if (newType === 'cash_liquidity') {
      if (liquiditySourceType === 'walkin_client') {
        if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل داخل المحل' || supplierName === 'عميل خارج المحل') {
          setSupplierName('عميل غير مسجل');
        }
      } else if (liquiditySourceType === 'registered_client') {
        const curClient = clients.find((c) => c.id === selectedClientId);
        if (curClient) setSupplierName(curClient.name || '');
        else if (supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل') setSupplierName('');
      } else if (!supplierName.trim() || supplierName.startsWith('موزع ')) {
        setSupplierName('موزع فودافون كاش المعتمد');
      }
      if (paymentMethod === 'wallet') setPaymentMethod('cash');
      if (selectedPaidChannel === 'vodafoneCash') setSelectedPaidChannel('drawerCash');
      if (liquiditySourceType === 'supplier' || liquiditySourceType === 'registered_client') {
        setPaymentMethod('credit');
        if (liquiditySourceType === 'registered_client') {
          const curClient = clients.find((c) => c.id === selectedClientId) || null;
          const cliComm = resolveClientPurchaseCommission(curClient, 'cash_liquidity');
          cashCommission.reset(cliComm.mode, cliComm.factor);
        } else {
          const curSup = suppliers.find((s) => s.id === selectedSupplierId) || null;
          const supComm = resolveSupplierPurchaseCommission(curSup, 'cash_liquidity');
          cashCommission.reset(supComm.mode, supComm.factor);
        }
      } else if (liquiditySourceType === 'walkin_client' && paymentMethod !== 'cash' && paymentMethod !== 'instapay') {
        setPaymentMethod('cash');
      }
    } else if (newType === 'instant_liquidity') {
      const provLabel = INSTANT_PROVIDERS[instantProvider]?.label || 'أوباي / مصاري / فوري';
      setLiquiditySourceType('supplier');
      setSelectedClientId('');
      setPaymentMethod('credit');
      if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل') {
        setSupplierName(`موزع ${provLabel}`);
      }
      const hasCurr = instantBalanceAccounts.some((a) => a.id === targetInstantAccountId && a.provider === instantProvider);
      if (!hasCurr) {
        const firstAcc = instantBalanceAccounts.find((a) => a.provider === instantProvider);
        setTargetInstantAccountId(firstAcc?.id || '');
      }
      const curSup = suppliers.find((s) => s.id === selectedSupplierId) || null;
      const supComm = resolveSupplierPurchaseCommission(curSup, 'instant_liquidity');
      instantCommission.reset(supComm.mode, supComm.factor);
    } else if (newType === 'instapay_liquidity') {
      if (liquiditySourceType === 'walkin_client') {
        if (!supplierName.trim() || supplierName.startsWith('موزع ')) setSupplierName('عميل غير مسجل');
      } else if (liquiditySourceType === 'registered_client') {
        const curClient = clients.find((c) => c.id === selectedClientId);
        if (curClient) setSupplierName(curClient.name || '');
        else if (supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل') setSupplierName('');
      } else if (!supplierName.trim() || supplierName.startsWith('موزع ')) {
        setSupplierName('موزع إنستاباي');
      }
      const resolvedTargetInstaId =
        targetInstapayAccountId || instapayAccounts?.find((a) => a.isDefault)?.id || instapayAccounts?.[0]?.id || '';
      if (!targetInstapayAccountId && resolvedTargetInstaId) setTargetInstapayAccountId(resolvedTargetInstaId);
      if (selectedPaidChannel === 'instapay') setSelectedPaidChannel('drawerCash');
      if (liquiditySourceType === 'supplier' || liquiditySourceType === 'registered_client') {
        setPaymentMethod('credit');
        if (liquiditySourceType === 'registered_client') {
          const curClient = clients.find((c) => c.id === selectedClientId) || null;
          const cliComm = resolveClientPurchaseCommission(curClient, 'instapay_liquidity');
          instapayBuyCommission.reset(cliComm.mode, cliComm.factor);
        } else {
          const curSup = suppliers.find((s) => s.id === selectedSupplierId) || null;
          const supComm = resolveSupplierPurchaseCommission(curSup, 'instapay_liquidity');
          instapayBuyCommission.reset(supComm.mode, supComm.factor);
        }
      } else {
        setPaymentMethod('cash');
        instapayBuyCommission.reset('deduct', '0.99');
      }
    } else {
      if (supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل') {
        setSupplierName('');
        setSupplierPhone('');
      }
      setPaymentMethod('cash');
    }
  };

  // Goods Handlers
  const handleSwitchGoodsFocus = (nextFocus) => {
    setGoodsFocus(nextFocus);
    setGoodsSearchLimit(40);
    const targetCat = nextFocus === 'phones' ? 'phones' : 'accessories';
    setItems((prev) =>
      prev.map((it) => {
        if (it.productId) {
          const linkedIsPhone = it.category === 'phones';
          if ((nextFocus === 'phones' && !linkedIsPhone) || (nextFocus === 'accessories' && linkedIsPhone)) {
            return createGoodsPurchaseItem(it.id, targetCat);
          }
          return it;
        }
        const totalQty = getPurchaseItemTotalQuantity(it);
        const hasEnteredPrices = Boolean(it.unitCost || it.suggestedSalePrice);
        const isUntouched = !it.name.trim() || !hasEnteredPrices;
        if (!isUntouched) {
          if (nextFocus === 'accessories') {
            return {
              ...it,
              category: it.category === 'phones' ? 'accessories' : it.category,
              storage: '',
              images: [],
              variants: [{ color: '', hex: '#1e293b', quantity: Math.max(1, totalQty) }],
              quantity: Math.max(1, totalQty),
              color: '',
              isCustomModel: true
            };
          }
          if (nextFocus === 'phones' && it.category !== 'phones') {
            return { ...it, category: 'phones', storage: it.storage || '128GB / 8GB RAM' };
          }
          return it;
        }
        const isPhone = targetCat === 'phones';
        return {
          ...it,
          category: targetCat,
          name: '',
          brand: isPhone ? 'سامسونج (Samsung)' : '',
          storage: isPhone ? '128GB / 8GB RAM' : '',
          images: isPhone ? it.images : [],
          variants: isPhone ? it.variants : [{ color: '', hex: '#1e293b', quantity: Math.max(1, totalQty) }],
          quantity: Math.max(1, totalQty),
          color: isPhone ? it.color : '',
          isCustomBrand: false,
          isCustomModel: !isPhone
        };
      })
    );
  };

  const handleQuickAddInventoryProduct = (prod) => {
    if (!prod) return;
    if (purchaseType !== 'inventory_goods') {
      handleSwitchType('inventory_goods');
    }
    const isPhone = prod.category === 'phones';
    if (isPhone && goodsFocus !== 'phones') setGoodsFocus('phones');
    if (!isPhone && goodsFocus !== 'accessories') setGoodsFocus('accessories');

    // If first item is untouched blank slot, replace it; otherwise if product already added, focus it; else append
    const existingIdx = items.findIndex((it) => it.productId === prod.id);
    if (existingIdx !== -1) {
      const targetId = items[existingIdx].id;
      setExpandedItemIds({ [targetId]: true });
      showToast(`الصنف "${prod.name}" موجود بالفعل في الفاتورة — يمكنك زيادة الكمية أو الألوان`, 'info');
      return;
    }

    const nextVariants = resolveInitialItemVariants(prod, '', 1);
    const knownBrands = isPhone ? Object.keys(PHONE_MODELS_BY_BRAND) : ACCESSORY_BRANDS;
    const modelsList = PHONE_MODELS_BY_BRAND[prod.brand] || [];
    const newItemData = {
      productId: prod.id,
      name: prod.name,
      category: prod.category || 'accessories',
      brand: prod.brand || '',
      storage: prod.storage || '',
      isCustomBrand: Boolean(prod.brand && !knownBrands.includes(prod.brand)),
      isCustomModel: !isPhone || !modelsList.includes(prod.name),
      minStockAlert: prod.minStockAlert ?? 5,
      images: Array.isArray(prod.images) ? prod.images : [],
      color: nextVariants[0]?.color || '',
      quantity: nextVariants.reduce((s, v) => s + (Number(v.quantity) || 0), 0) || 1,
      variants: nextVariants,
      unitCost: prod.costPrice || '',
      suggestedSalePrice: prod.salePrice || ''
    };

    const firstBlank = items.length === 1 && !items[0].productId && !items[0].name.trim() && !items[0].unitCost;
    if (firstBlank) {
      const replacedId = items[0].id;
      setItems([{ ...createGoodsPurchaseItem(replacedId, prod.category || 'accessories', newItemData) }]);
      setExpandedItemIds({ [replacedId]: true });
    } else {
      const newId = `item-${Date.now()}-${items.length + 1}`;
      setItems((prev) => [...prev, createGoodsPurchaseItem(newId, prod.category || 'accessories', newItemData)]);
      setExpandedItemIds({ [newId]: true });
    }
  };

  const handleAddItem = () => {
    const newItemId = `item-${Date.now()}-${items.length + 1}`;
    const defaultCat =
      goodsFocus === 'phones'
        ? 'phones'
        : items[items.length - 1]?.category && items[items.length - 1].category !== 'phones'
        ? items[items.length - 1].category
        : 'accessories';
    setItems((prev) => [...prev, createGoodsPurchaseItem(newItemId, defaultCat)]);
    setExpandedItemIds({ [newItemId]: true });
  };

  const toggleItemAccordion = (itemId) => {
    setExpandedItemIds((prev) => {
      const hasAnyExplicit = Object.keys(prev).length > 0;
      const currentlyExpanded =
        prev[itemId] !== undefined ? Boolean(prev[itemId]) : !hasAnyExplicit && items[0]?.id === itemId;
      return { ...prev, [itemId]: !currentlyExpanded };
    });
  };

  const handleItemChange = (id, field, value) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'productId') {
          const prod = inventory.find((p) => p.id === value);
          if (prod) {
            const nextVariants = resolveInitialItemVariants(prod, '', 1);
            const prodCat = prod.category || 'accessories';
            const isPhone = prodCat === 'phones';
            const knownBrands = isPhone ? Object.keys(PHONE_MODELS_BY_BRAND) : ACCESSORY_BRANDS;
            const modelsList = PHONE_MODELS_BY_BRAND[prod.brand] || [];
            return {
              ...item,
              productId: prod.id,
              name: prod.name,
              category: prodCat,
              brand: prod.brand || '',
              storage: prod.storage || '',
              isCustomBrand: Boolean(prod.brand && !knownBrands.includes(prod.brand)),
              isCustomModel: !isPhone || !modelsList.includes(prod.name),
              minStockAlert: prod.minStockAlert ?? 5,
              images: Array.isArray(prod.images) ? prod.images : [],
              color: nextVariants[0]?.color || '',
              quantity: nextVariants.reduce((s, v) => s + (Number(v.quantity) || 0), 0) || 1,
              variants: nextVariants,
              unitCost: prod.costPrice || '',
              suggestedSalePrice: prod.salePrice || ''
            };
          }
          return { ...item, productId: '' };
        }
        if (field === 'category') {
          if (value === '__custom__') return { ...item, category: '', isCustomCategory: true };
          const nextIsPhone = value === 'phones';
          const nextBrand = nextIsPhone
            ? (PHONE_MODELS_BY_BRAND[item.brand] ? item.brand : 'سامسونج (Samsung)')
            : (PHONE_MODELS_BY_BRAND[item.brand] ? '' : item.brand || '');
          return {
            ...item,
            category: value,
            brand: nextBrand,
            storage: nextIsPhone ? (item.storage || '128GB / 8GB RAM') : '',
            isCustomModel: !nextIsPhone
          };
        }
        if (field === 'brand') {
          if (value === '__custom__') {
            return {
              ...item,
              brand: '',
              isCustomBrand: true,
              isCustomModel: item.category === 'phones' ? true : item.isCustomModel
            };
          }
          const nextStorage =
            item.category === 'phones'
              ? String(value).includes('Apple')
                ? '128GB'
                : !item.storage || item.storage === '128GB'
                ? '128GB / 8GB RAM'
                : item.storage
              : item.storage;
          const models = PHONE_MODELS_BY_BRAND[value] || [];
          const keepName =
            !item.isCustomModel && item.category === 'phones' && !models.includes(item.name) ? '' : item.name;
          return { ...item, brand: value, name: keepName, storage: nextStorage };
        }
        if (field === 'minStockAlert') return { ...item, minStockAlert: Math.max(1, Number(value) || 1) };
        return { ...item, [field]: value };
      })
    );
  };

  const updateImagePanel = (itemId, patch) => {
    setImagePanelState((prev) => ({
      ...prev,
      [itemId]: { showPanel: false, showUrl: false, urlInput: '', ...(prev[itemId] || {}), ...patch }
    }));
  };

  const handleItemImageUpload = async (itemId, e) => {
    const files = Array.from(e.target.files || []).filter((f) => f.type?.startsWith('image/'));
    e.target.value = '';
    if (files.length === 0) return;
    const compressedUrls = [];
    for (const file of files) {
      try {
        const dataUrl = await compressImageFileToDataUrl(file);
        if (dataUrl) compressedUrls.push(dataUrl);
      } catch {
        // Ignore invalid image
      }
    }
    if (compressedUrls.length > 0) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === itemId
            ? { ...it, images: [...(Array.isArray(it.images) ? it.images : []), ...compressedUrls] }
            : it
        )
      );
      updateImagePanel(itemId, { showPanel: true });
      showToast(`تم رفع وضغط ${compressedUrls.length} صورة للمنتج بنجاح`);
    }
  };

  const handleItemAddImageUrl = (itemId) => {
    const rawUrl = (imagePanelState[itemId]?.urlInput || '').trim();
    if (!rawUrl) return;
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId ? { ...it, images: [...(Array.isArray(it.images) ? it.images : []), rawUrl] } : it
      )
    );
    updateImagePanel(itemId, { showPanel: true, showUrl: false, urlInput: '' });
    showToast('تمت إضافة رابط الصورة بنجاح');
  };

  const handleItemSetMainImage = (itemId, idx) => {
    if (idx === 0) return;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId || !Array.isArray(it.images)) return it;
        const copy = [...it.images];
        const target = copy.splice(idx, 1)[0];
        return { ...it, images: target ? [target, ...copy] : copy };
      })
    );
  };

  const handleItemRemoveImage = (itemId, idx) => {
    setItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, images: (it.images || []).filter((_, i) => i !== idx) } : it))
    );
  };

  const updateItemVariants = (itemId, updater) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const curVariants = getPurchaseItemVariants(item);
        const nextVariants = updater(curVariants);
        const nextQty = nextVariants.reduce((sum, v) => sum + Math.max(0, Number(v.quantity) || 0), 0);
        return {
          ...item,
          variants: nextVariants,
          quantity: nextQty,
          color: nextVariants[0]?.color || ''
        };
      })
    );
  };

  const handleAddItemVariant = (itemId) => {
    updateItemVariants(itemId, (vars) => [...vars, createDefaultVariantRow({ hex: '#2563eb', quantity: 1 })]);
  };

  const handleUpdateItemVariant = (itemId, vIdx, field, value) => {
    updateItemVariants(itemId, (vars) =>
      vars.map((v, i) => (i === vIdx ? { ...v, [field]: field === 'quantity' ? Math.max(0, Number(value) || 0) : value } : v))
    );
  };

  const handleStepItemVariantQty = (itemId, vIdx, delta) => {
    updateItemVariants(itemId, (vars) =>
      vars.map((v, i) => (i === vIdx ? { ...v, quantity: Math.max(0, (Number(v.quantity) || 0) + delta) } : v))
    );
  };

  const handlePickItemVariantSwatch = (itemId, vIdx, swatch) => {
    updateItemVariants(itemId, (vars) =>
      vars.map((v, i) => (i === vIdx ? { ...v, color: swatch.name, hex: swatch.hex } : v))
    );
  };

  const handleQuickAddProductColor = (itemId, prodVar) => {
    const cleanName = (prodVar?.color || '').trim();
    if (!cleanName) return;
    updateItemVariants(itemId, (vars) => {
      const targetKey = cleanName.toLowerCase();
      const existingIdx = vars.findIndex((v) => (v.color || '').trim().toLowerCase() === targetKey);
      if (existingIdx !== -1) {
        return vars.map((v, i) => (i === existingIdx ? { ...v, quantity: (Number(v.quantity) || 0) + 1 } : v));
      }
      if (vars.length === 1 && !(vars[0].color || '').trim()) {
        return [{ color: cleanName, hex: prodVar.hex || '#1e293b', quantity: Math.max(1, Number(vars[0].quantity) || 1) }];
      }
      return [...vars, createDefaultVariantRow({ color: cleanName, hex: prodVar.hex || '#1e293b', quantity: 1 })];
    });
  };

  const handleRemoveItemVariant = (itemId, vIdx) => {
    updateItemVariants(itemId, (vars) => (vars.length <= 1 ? vars : vars.filter((_, i) => i !== vIdx)));
  };

  const handleRemoveItem = (id) => {
    if (items.length <= 1) {
      showToast('يجب أن تحتوي فاتورة المشتريات على صنف واحد على الأقل', 'error');
      return;
    }
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      setExpandedItemIds((exp) => {
        const nextExp = { ...exp };
        delete nextExp[id];
        const hasOpen = next.some((it) => nextExp[it.id]);
        if (!hasOpen && next[0]) nextExp[next[0].id] = true;
        return nextExp;
      });
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    try {
      if (purchaseType === 'inventory_goods') {
        if (!supplierName.trim()) {
          showToast('يرجى إدخال اسم المورد أو الشركة الموردة', 'error');
          return;
        }
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (!it.name.trim()) {
            setExpandedItemIds({ [it.id]: true });
            showToast(`يرجى كتابة اسم الصنف رقم (${i + 1})`, 'error');
            return;
          }
          if (!it.unitCost || Number(it.unitCost) <= 0) {
            setExpandedItemIds({ [it.id]: true });
            showToast(`يرجى تحديد سعر الشراء/التكلفة للصنف (${it.name})`, 'error');
            return;
          }
          const variantCheck = validateAndNormalizeItemVariants(it);
          if (!variantCheck.ok) {
            setExpandedItemIds({ [it.id]: true });
            showToast(
              variantCheck.error === 'missing_color_name'
                ? `يرجى كتابة أسماء الألوان للصنف (${it.name}) عند إضافة أكثر من لون`
                : `يرجى تحديد عدد القطع (1 على الأقل) للصنف (${it.name})`,
              'error'
            );
            return;
          }
        }
        if (totalInvoiceAmount <= 0) {
          showToast('إجمالي الفاتورة يجب أن يكون أكبر من صفر', 'error');
          return;
        }
      } else if (purchaseType === 'cash_liquidity') {
        if (liquiditySourceType === 'registered_client' && !selectedClientId) {
          showToast('يرجى اختيار العميل من «عميل من دليل العملاء» أولاً', 'error');
          return;
        }
        if (!targetWalletId) {
          showToast('يرجى اختيار خط ومحفظة المحل المراد شحنها وتغذية رصيدها', 'error');
          return;
        }
        if (!purchasedCashAmount || Number(purchasedCashAmount) <= 0) {
          showToast('يرجى إدخال رصيد الكاش المشترى بمبلغ صحيح أكبر من صفر', 'error');
          return;
        }
        if (totalInvoiceAmount <= 0) {
          showToast('إجمالي التكلفة المطلوب سدادها يجب أن يكون أكبر من صفر', 'error');
          return;
        }
      } else if (isInstantLiquidity) {
        if (!targetInstantAccountId) {
          const provLabel = INSTANT_PROVIDERS[instantProvider]?.label || 'فوري / أوباي / مصاري';
          showToast(`يرجى اختيار حساب ${provLabel} المراد شحنه وتغذية رصيده`, 'error');
          return;
        }
        if (!purchasedInstantAmount || Number(purchasedInstantAmount) <= 0) {
          showToast('يرجى إدخال قيمة الرصيد المشترى بمبلغ صحيح أكبر من صفر', 'error');
          return;
        }
        if (totalInvoiceAmount <= 0) {
          showToast('إجمالي التكلفة المطلوب سدادها يجب أن يكون أكبر من صفر', 'error');
          return;
        }
      } else if (isInstapayLiquidity) {
        if (liquiditySourceType === 'registered_client' && !selectedClientId) {
          showToast('يرجى اختيار العميل من «عميل من دليل العملاء» أولاً', 'error');
          return;
        }
        if (instapayAccounts.length > 0 && !targetInstapayAccountId) {
          showToast('يرجى اختيار حساب إنستاباي المراد شحنه وتغذية رصيده', 'error');
          return;
        }
        if (!purchasedInstapayAmount || Number(purchasedInstapayAmount) <= 0) {
          showToast('يرجى إدخال قيمة رصيد إنستاباي المشترى بمبلغ صحيح أكبر من صفر', 'error');
          return;
        }
        if (totalInvoiceAmount <= 0) {
          showToast('إجمالي التكلفة المطلوب سدادها يجب أن يكون أكبر من صفر', 'error');
          return;
        }
        if (isPayingViaInstapay && finalPaidAmount > 0 && (!targetInstapayAccountId || selectedInstapayAccountId === targetInstapayAccountId)) {
          showToast('لا يمكن السداد من نفس حساب إنستاباي المستهدف شحنه!', 'error');
          return;
        }
      }

      if (isPayingViaWallet && finalPaidAmount > 0) {
        if (!selectedWalletId) {
          showToast('يرجى اختيار خط المحل المحول منه المبلغ', 'error');
          return;
        }
        const walletObj = shopWallets.find((w) => w.id === selectedWalletId);
        if (walletObj) {
          const wBal = Number(walletObj.balance) || 0;
          if (effectiveWalletPaid > wBal) {
            showToast(`رصيد السيولة في خط ${walletObj.label} (${formatCurrency(wBal)}) لا يكفي لسداد (${formatCurrency(effectiveWalletPaid)})!`, 'error');
            return;
          }
          const stats = calculateWalletStats({ ...walletObj, isShopWallet: true }, transactions);
          if (effectiveWalletPaid > stats.remainingDailyTransfer) {
            showToast(`الحد اليومي لخط ${walletObj.label} المتبقي (${formatCurrency(stats.remainingDailyTransfer)}) لا يكفي لسداد (${formatCurrency(effectiveWalletPaid)})!`, 'error');
            return;
          }
          if (effectiveWalletPaid > stats.remainingLimit) {
            showToast(`ليميت محفظة ${walletObj.label} المتبقي (${formatCurrency(stats.remainingLimit)}) لا يكفي لسداد (${formatCurrency(effectiveWalletPaid)})!`, 'error');
            return;
          }
        }
      }

      if (isPayingViaInstapay && finalPaidAmount > 0 && instapayAccounts.length > 0) {
        if (!selectedInstapayAccountId) {
          showToast('يرجى اختيار حساب إنستاباي المراد التحويل منه', 'error');
          return;
        }
        const accObj = instapayAccounts.find((a) => a.id === selectedInstapayAccountId);
        if (accObj && totalInstapayWithFee > (Number(accObj.balance) || 0)) {
          showToast(`الرصيد المتاح في حساب إنستاباي (${accObj.accountName}) لا يكفي لسداد (${formatCurrency(totalInstapayWithFee)})!`, 'error');
          return;
        }
      }

      const targetWalletObj = shopWallets.find((w) => w.id === targetWalletId);
      const targetInstantObj = isInstantLiquidity
        ? instantBalanceAccounts.find((a) => a.id === targetInstantAccountId)
        : null;
      const targetInstapayObj = isInstapayLiquidity
        ? instapayAccounts.find((a) => a.id === targetInstapayAccountId)
        : null;
      const instantProviderLabel = INSTANT_PROVIDERS[instantProvider]?.label || instantProvider;

      let finalItems = [];
      if (purchaseType === 'inventory_goods') {
        finalItems = buildGoodsFinalItems({ items, goodsFocus });
      } else if (purchaseType === 'cash_liquidity') {
        finalItems = [
          {
            name: `شحن وتغذية رصيد فودافون كاش لمحفظة ${targetWalletObj?.label || 'المحل'} (${targetWalletObj?.phoneNumber || ''})`,
            category: 'services',
            quantity: 1,
            unitCost: totalInvoiceAmount,
            totalCost: totalInvoiceAmount,
            purchasedCashAmount: Number(purchasedCashAmount)
          }
        ];
      } else if (isInstantLiquidity) {
        finalItems = [
          {
            name: `شحن وتغذية رصيد ${instantProviderLabel} (${targetInstantObj?.label?.trim() || targetInstantObj?.phoneNumber || ''})`,
            category: 'services',
            quantity: 1,
            unitCost: totalInvoiceAmount,
            totalCost: totalInvoiceAmount,
            purchasedCashAmount: Number(purchasedInstantAmount)
          }
        ];
      } else if (isInstapayLiquidity) {
        finalItems = [
          {
            name: `شحن وتغذية رصيد إنستاباي (${targetInstapayObj?.accountName || 'إجمالي إنستاباي العام'})`,
            category: 'services',
            quantity: 1,
            unitCost: totalInvoiceAmount,
            totalCost: totalInvoiceAmount,
            purchasedCashAmount: Number(purchasedInstapayAmount)
          }
        ];
      }

      if (purchaseType === 'inventory_goods') {
        const losingItems = items.filter(
          (it) =>
            (Number(it.unitCost) || 0) > 0 &&
            it.suggestedSalePrice !== '' &&
            !isNaN(Number(it.suggestedSalePrice)) &&
            Number(it.suggestedSalePrice) < Number(it.unitCost)
        );
        if (losingItems.length > 0) {
          const namesList = losingItems
            .map((it) => `"${it.name}" (شراء ${formatCurrency(it.unitCost)} ← بيع ${formatCurrency(it.suggestedSalePrice)})`)
            .join('، ');
          const confirmed = await askConfirm({
            title: '⚠️ تحذير: سعر البيع أقل من سعر الشراء (خسارة)',
            message: `يوجد (${losingItems.length}) صنف في الفاتورة سعر بيعه المقترح أقل من سعر شرائه!`,
            details: `الأصناف: ${namesList}. هل تريد تسجيل فاتورة المشتريات بهذه الأسعار؟`,
            type: 'danger',
            confirmText: 'نعم، تسجيل الفاتورة رغم الخسارة',
            cancelText: 'تراجع وتعديل الأسعار'
          });
          if (!confirmed) return;
        }
      }

      const submitDateIso =
        isCustomDateManual && date
          ? date
          : new Date().toISOString();

      const purchasePayload = {
        type: purchaseType,
        goodsCategory: purchaseType === 'inventory_goods' ? goodsFocus : null,
        liquiditySourceType: isBalanceTopUp ? liquiditySourceType : null,
        supplierId: (purchaseType === 'inventory_goods' || (isBalanceTopUp && liquiditySourceType === 'supplier')) ? (selectedSupplierId || null) : null,
        clientId: isBalanceTopUp && !isInstantLiquidity && liquiditySourceType === 'registered_client' ? (selectedClientId || null) : null,
        invoiceNumber: invoiceNumber.trim(),
        date: submitDateIso,
        supplierName:
          purchaseType === 'inventory_goods'
            ? supplierName.trim()
            : purchaseType === 'cash_liquidity'
            ? supplierName.trim() || (liquiditySourceType === 'walkin_client' ? 'عميل غير مسجل' : 'موزع فودافون كاش معتمد')
            : isInstantLiquidity
            ? supplierName.trim() || `موزع ${instantProviderLabel}`
            : supplierName.trim() || (liquiditySourceType === 'walkin_client' ? 'عميل غير مسجل' : 'موزع إنستاباي'),
        supplierPhone: supplierPhone.trim(),
        targetWalletId: purchaseType === 'cash_liquidity' ? targetWalletId : null,
        targetWalletPhone: purchaseType === 'cash_liquidity' ? (targetWalletObj?.phoneNumber || '') : null,
        instantProvider: isInstantLiquidity ? instantProvider : null,
        targetInstantAccountId: isInstantLiquidity ? targetInstantAccountId : null,
        targetInstantBalanceType: null,
        targetInstapayAccountId: isInstapayLiquidity ? (targetInstapayAccountId || null) : null,
        purchasedCashAmount:
          purchaseType === 'cash_liquidity'
            ? Number(purchasedCashAmount)
            : isInstantLiquidity
            ? Number(purchasedInstantAmount)
            : isInstapayLiquidity
            ? Number(purchasedInstapayAmount)
            : 0,
        applyVodafoneDiscount: purchaseType === 'cash_liquidity' ? cashCommission.mode === 'deduct' : false,
        instapayFeeRate: isBalanceTopUp && isPayingViaInstapay ? instapayFeeCalc.rateNum : 0,
        instapayFeeAmount: isBalanceTopUp && isPayingViaInstapay ? instapayFeeCalc.feeAmount : 0,
        expenseCategory: null,
        items: finalItems,
        totalAmount:
          !isBalanceTopUp && isPayingViaWallet && walletPayCommission.mode !== 'none'
            ? paymentMethod === 'wallet'
              ? effectiveWalletPaid
              : totalInvoiceAmount
            : totalInvoiceAmount,
        paidAmount: isPayingViaWallet ? effectiveWalletPaid : finalPaidAmount,
        remainingAmount: remainingDebt,
        paymentMethod,
        initialPaymentMethod:
          paymentMethod === 'partial'
            ? selectedPaidChannel === 'drawerCash'
              ? 'cash'
              : selectedPaidChannel === 'bankAccounts'
              ? 'bank'
              : selectedPaidChannel === 'vodafoneCash'
              ? 'wallet'
              : selectedPaidChannel
            : paymentMethod,
        paidChannel: effectivePaidChannel,
        paidFromWalletId: isPayingViaWallet ? selectedWalletId : null,
        paidFromInstapayAccountId: isPayingViaInstapay ? selectedInstapayAccountId : null,
        paidFromInstantAccountId: null,
        cashCommissionMode:
          purchaseType === 'cash_liquidity'
            ? cashCommission.mode
            : isInstantLiquidity
            ? instantCommission.mode
            : isInstapayLiquidity
            ? instapayBuyCommission.mode
            : isPayingViaWallet
            ? walletPayCommission.mode
            : 'none',
        cashCommissionValue:
          purchaseType === 'cash_liquidity'
            ? cashCommission.factor
            : isInstantLiquidity
            ? instantCommission.factor
            : isInstapayLiquidity
            ? instapayBuyCommission.factor
            : isPayingViaWallet
            ? walletPayCommission.factor
            : '',
        cashCommissionType: 'multiplier',
        cashCommissionAmt:
          purchaseType === 'cash_liquidity'
            ? cashCommissionAmt
            : isInstantLiquidity
            ? instantCostCalc.commissionAmount
            : isInstapayLiquidity
            ? instapayBuyCostCalc.commissionAmount
            : isPayingViaWallet
            ? walletCommCalc.commissionAmount
            : 0,
        rawCashCost:
          purchaseType === 'cash_liquidity'
            ? rawCashCost
            : isInstantLiquidity
            ? instantCostCalc.receivedBalance
            : isInstapayLiquidity
            ? instapayBuyCostCalc.receivedBalance
            : isPayingViaWallet
            ? finalPaidAmount
            : 0,
        updateInventory: purchaseType === 'inventory_goods' ? updateInventory : false,
        notes: notes.trim()
      };

      const saved = addPurchase(purchasePayload);
      if (saved) {
        setLastIssuedPurchase(saved);
        resetPurchaseComposer(purchaseType);
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  // ==========================================
  // HISTORY & STATS LOGIC (with Day Filter)
  // ==========================================
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState(''); // '' | 'YYYY-MM-DD'
  const [viewMode, setViewMode] = useState('table');
  const [currentPage, setCurrentPage] = useState(1);

  const ITEMS_PER_PAGE = 10;
  const todayStr = getTodayString();

  const dayScopedPurchases = useMemo(() => {
    if (!dateFilter) return purchases;
    return purchases.filter((p) => {
      const pDateStr = p.date ? getLocalDateString(p.date) : '';
      return pDateStr === dateFilter;
    });
  }, [purchases, dateFilter]);

  const summaryStats = useMemo(() => {
    let totalAmount = 0;
    let liquidityCount = 0;
    let totalLiquidityAmount = 0;
    let expenseCount = 0;
    let totalExpenseAmount = 0;
    let unpaidCount = 0;
    let scopedSupplierDebt = 0;

    for (const p of dayScopedPurchases) {
      totalAmount += Number(p.totalAmount) || 0;
      if (p.type === 'cash_liquidity' || p.type === 'instant_liquidity' || p.type === 'instapay_liquidity') {
        liquidityCount += 1;
        totalLiquidityAmount += Number(p.totalAmount) || 0;
      } else if (p.type === 'general_expense') {
        expenseCount += 1;
        totalExpenseAmount += Number(p.totalAmount) || 0;
      }
      if ((Number(p.remainingAmount) || 0) > 0 && !p.clientId && p.liquiditySourceType !== 'registered_client') {
        unpaidCount += 1;
        scopedSupplierDebt += Number(p.remainingAmount) || 0;
      }
    }

    const allTimeLiquidityAmount =
      (Number(cashLiquidityPurchasesTotal) || 0) +
      (Number(instantLiquidityPurchasesTotal) || 0) +
      (Number(instapayLiquidityPurchasesTotal) || 0);

    return {
      count: dayScopedPurchases.length,
      totalAmount,
      liquidityCount,
      totalLiquidityAmount: dateFilter ? totalLiquidityAmount : allTimeLiquidityAmount,
      expenseCount,
      totalExpenseAmount: dateFilter ? totalExpenseAmount : (Number(generalExpensesTotal) || 0),
      unpaidCount,
      debtAmount: dateFilter ? scopedSupplierDebt : (Number(totalSupplierDebt) || 0)
    };
  }, [
    dayScopedPurchases,
    dateFilter,
    cashLiquidityPurchasesTotal,
    instantLiquidityPurchasesTotal,
    instapayLiquidityPurchasesTotal,
    generalExpensesTotal,
    totalSupplierDebt
  ]);

  const filteredPurchases = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return dayScopedPurchases.filter((p) => {
      if (query) {
        const invNum = (p.invoiceNumber || '').toLowerCase();
        const supName = (p.supplierName || '').toLowerCase();
        const notesText = (p.notes || '').toLowerCase();
        const hasItem = (p.items || []).some((item) => (item.name || '').toLowerCase().includes(query));
        if (!invNum.includes(query) && !supName.includes(query) && !notesText.includes(query) && !hasItem) {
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
      return true;
    });
  }, [dayScopedPurchases, searchQuery, typeFilter, statusFilter]);

  const totalPages = Math.ceil(filteredPurchases.length / ITEMS_PER_PAGE) || 1;
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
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
    Boolean(searchQuery.trim()) || typeFilter !== 'all' || statusFilter !== 'all' || Boolean(dateFilter);

  const resetFilters = () => {
    setSearchQuery('');
    setTypeFilter('all');
    setStatusFilter('all');
    setDateFilter('');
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

  const handleGoodsSearchChange = (nextSearch) => {
    setGoodsSearch(nextSearch);
    setGoodsSearchLimit(40);
    const resolution = resolveScopedGoodsSearch({
      inventory,
      goodsFocus,
      searchQuery: nextSearch
    });
    if (resolution.didAutoSwitch && resolution.nextFocus !== goodsFocus) {
      handleSwitchGoodsFocus(resolution.nextFocus);
    }
  };

  // Quick Purchases Section (pinned + frequently purchased products, minus user-hidden ones)
  const togglePinQuickPurchaseProduct = (prod) => {
    if (!prod?.id) return;
    const { nextIds, added } = togglePinnedQuickPurchaseProductId(prod.id);
    setPinnedQuickPurchaseIds(nextIds);
    setHiddenQuickPurchaseIds(readHiddenQuickPurchaseProductIds());
    showToast(
      added
        ? `تمت إضافة "${prod.name}" إلى المشتريات السريعة`
        : `تمت إزالة "${prod.name}" من المشتريات السريعة`
    );
  };

  const removeProductFromQuickPurchases = (prod) => {
    if (!prod?.id) return;
    if (pinnedQuickPurchaseIds.includes(prod.id)) {
      const { nextIds } = togglePinnedQuickPurchaseProductId(prod.id);
      setPinnedQuickPurchaseIds(nextIds);
    }
    const nextHidden = hideQuickPurchaseProductId(prod.id);
    setHiddenQuickPurchaseIds(nextHidden);
    showToast(`تمت إزالة "${prod.name}" من المشتريات السريعة`);
  };

  const availablePurchaseBalances = useMemo(() => {
    const list = [];
    (shopWallets || []).forEach((w) => {
      list.push({
        key: buildQuickBalanceKey('vodafone_cash', w.id, 'main'),
        balanceKind: 'vodafone_cash',
        accountId: w.id,
        providerLabel: 'فودافون كاش',
        name: w.label?.trim() || w.phoneNumber || 'خط فودافون كاش',
        subLabel: formatPhoneLtr(w.phoneNumber),
        availableBalance: Number(w.balance) || 0
      });
    });
    (instantBalanceAccounts || []).forEach((acc) => {
      const provLabel = getInstantProvider(acc.provider)?.label || acc.provider;
      list.push({
        key: buildQuickBalanceKey('instant', acc.id, 'main'),
        balanceKind: 'instant',
        accountId: acc.id,
        provider: acc.provider,
        providerLabel: provLabel,
        name: acc.label?.trim() || acc.phoneNumber || `حساب ${provLabel}`,
        subLabel: `${acc.phoneNumber || ''} (${getInstantTypeLabel(acc.numberType)})`.trim(),
        availableBalance: Number(acc.balance) || 0
      });
    });
    if ((instapayAccounts || []).length > 0) {
      instapayAccounts.forEach((acc) => {
        list.push({
          key: buildQuickBalanceKey('instapay', acc.id, 'main'),
          balanceKind: 'instapay',
          accountId: acc.id,
          providerLabel: 'إنستاباي',
          name: acc.accountName || 'حساب إنستاباي',
          subLabel: acc.bankName || 'إنستاباي',
          availableBalance: Number(acc.balance) || 0
        });
      });
    } else {
      list.push({
        key: buildQuickBalanceKey('instapay', '__global_instapay__', 'main'),
        balanceKind: 'instapay',
        accountId: '__global_instapay__',
        providerLabel: 'إنستاباي',
        name: 'إجمالي إنستاباي العام',
        subLabel: 'رصيد إنستاباي',
        availableBalance: Number(treasury?.instapay) || 0
      });
    }
    return list;
  }, [shopWallets, instantBalanceAccounts, instapayAccounts, treasury?.instapay]);

  const togglePinQuickPurchaseBalance = (balOrKey, fallbackLabel = '') => {
    const key = typeof balOrKey === 'string' ? balOrKey : balOrKey?.key;
    const label = typeof balOrKey === 'string' ? fallbackLabel : balOrKey?.name;
    if (!key) return;
    const { nextIds, added } = togglePinnedQuickPurchaseBalanceKey(key);
    setPinnedQuickPurchaseBalanceKeys(nextIds);
    showToast(
      added
        ? `تمت إضافة رصيد "${label || 'الحساب'}" إلى المشتريات السريعة`
        : `تمت إزالة رصيد "${label || 'الحساب'}" من المشتريات السريعة`
    );
  };

  const handleQuickSelectPurchaseBalance = (bal) => {
    if (!bal) return;
    setIsEditingShopLine(false);
    if (bal.balanceKind === 'vodafone_cash') {
      if (purchaseType !== 'cash_liquidity') handleSwitchType('cash_liquidity');
      setTargetWalletId(bal.accountId);
    } else if (bal.balanceKind === 'instant') {
      if (purchaseType !== 'instant_liquidity') handleSwitchType('instant_liquidity');
      setInstantProvider(bal.provider);
      setTargetInstantAccountId(bal.accountId);
      if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل') {
        setSupplierName(`موزع ${bal.providerLabel}`);
      }
    } else if (bal.balanceKind === 'instapay') {
      if (purchaseType !== 'instapay_liquidity') handleSwitchType('instapay_liquidity');
      setTargetInstapayAccountId(bal.accountId === '__global_instapay__' ? '' : bal.accountId);
    }
  };

  const quickPurchaseItems = useMemo(() => {
    const freqMap = new Map();
    (purchases || []).forEach((p) => {
      if (p?.type !== 'inventory_goods') return;
      (p.items || []).forEach((it) => {
        if (!it?.productId) return;
        const prev = freqMap.get(it.productId) || { count: 0, qty: 0 };
        freqMap.set(it.productId, {
          count: prev.count + 1,
          qty: prev.qty + (Number(it.quantity) || 1)
        });
      });
    });

    const pinnedBalEntries = pinnedQuickPurchaseBalanceKeys
      .map((key) => availablePurchaseBalances.find((b) => b.key === key))
      .filter(Boolean)
      .map((bal) => ({
        itemType: 'balance',
        key: `bal:${bal.key}`,
        bal,
        isPinned: true
      }));

    const pinnedSet = new Set(pinnedQuickPurchaseIds);
    const hiddenSet = new Set(hiddenQuickPurchaseIds);
    const statsList = (inventory || []).map((prod) => {
      const st = freqMap.get(prod.id) || { count: 0, qty: 0 };
      const totalStock = Number(prod.totalQuantity) || 0;
      return {
        itemType: 'product',
        key: `prod:${prod.id}`,
        prod,
        isPinned: pinnedSet.has(prod.id),
        repeatCount: st.count,
        boughtQty: st.qty,
        totalStock
      };
    });

    const pinnedEntries = pinnedQuickPurchaseIds
      .map((id) => statsList.find((x) => x.prod.id === id))
      .filter(Boolean);

    const repeatedEntries = statsList
      .filter((x) => !pinnedSet.has(x.prod.id) && !hiddenSet.has(x.prod.id) && x.repeatCount > 0)
      .sort((a, b) => b.repeatCount - a.repeatCount || a.totalStock - b.totalStock || b.boughtQty - a.boughtQty)
      .slice(0, 20);

    return [...pinnedBalEntries, ...pinnedEntries, ...repeatedEntries];
  }, [purchases, inventory, pinnedQuickPurchaseIds, hiddenQuickPurchaseIds, pinnedQuickPurchaseBalanceKeys, availablePurchaseBalances]);

  const quickPurchaseCounts = useMemo(() => {
    let products = 0;
    let balances = 0;
    quickPurchaseItems.forEach((entry) => {
      if (entry.itemType === 'balance') balances += 1;
      else products += 1;
    });
    return { total: quickPurchaseItems.length, products, balances };
  }, [quickPurchaseItems]);

  const filteredQuickPurchaseItems = useMemo(() => {
    const q = quickPurchaseSearch.trim().toLowerCase();
    return quickPurchaseItems.filter((entry) => {
      if (quickPurchaseFilterType !== 'all' && entry.itemType !== quickPurchaseFilterType) return false;
      if (!q) return true;
      if (entry.itemType === 'balance') {
        const b = entry.bal;
        return `${b.name || ''} ${b.providerLabel || ''} ${b.subLabel || ''}`.toLowerCase().includes(q);
      }
      return `${entry.prod.name || ''} ${entry.prod.brand || ''} ${entry.prod.storage || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [quickPurchaseItems, quickPurchaseFilterType, quickPurchaseSearch]);

  const QUICK_PURCHASE_PAGE_SIZE = 10;
  const quickPurchaseTotalPages = Math.max(
    1,
    Math.ceil(filteredQuickPurchaseItems.length / QUICK_PURCHASE_PAGE_SIZE)
  );
  const safeQuickPurchasePage = Math.min(quickPurchasePage, quickPurchaseTotalPages);
  const paginatedQuickPurchaseItems = useMemo(
    () =>
      filteredQuickPurchaseItems.slice(
        (safeQuickPurchasePage - 1) * QUICK_PURCHASE_PAGE_SIZE,
        safeQuickPurchasePage * QUICK_PURCHASE_PAGE_SIZE
      ),
    [filteredQuickPurchaseItems, safeQuickPurchasePage]
  );

  // Filtered quick inventory matches for goods mode (no 8-item cap; auto-switches across phones/accessories)
  const goodsSearchMeta = useMemo(
    () => resolveScopedGoodsSearch({ inventory, goodsFocus, searchQuery: goodsSearch }),
    [inventory, goodsFocus, goodsSearch]
  );
  const scopedQuickInventory = goodsSearchMeta.matches;
  const visibleQuickInventory = useMemo(
    () => scopedQuickInventory.slice(0, goodsSearchLimit),
    [scopedQuickInventory, goodsSearchLimit]
  );
  const otherTabSearchCount = goodsSearchMeta.otherTabCount;

  // ==========================================
  // HEADER CARD (Exact SalesView 2-Row Structure)
  // ==========================================
  const headerCard = (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-200/70 dark:border-red-900 flex items-center justify-center shrink-0">
            {activeView === 'history' ? <History className="w-4 h-4" /> : <ShoppingBag className="w-4 h-4" />}
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
              {activeView === 'history' ? 'سجل المشتريات والمصروفات' : 'نقطة الشراء وفواتير المشتريات'}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-bold">
              {activeView === 'history'
                ? 'عرض وبحث وسداد وتصدير فواتير الشراء والأرصدة والمصروفات'
                : 'تسجيل فواتير البضاعة وشراء الأرصدة والمصروفات مع عرض الفاتورة جانباً'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeView === 'pos' ? (
            <button
              type="button"
              onClick={() => setActiveView('history')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-black transition-colors shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              <span>سجل المشتريات</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white/15 text-[10px] font-mono">
                {purchases.length}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleExportCSV}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 text-xs font-black transition-colors shrink-0"
                title="تصدير الفواتير الحالية CSV"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span className="hidden sm:inline">تصدير</span>
              </button>
              {canManagePurchases && (
                <button
                  type="button"
                  onClick={() => setActiveView('pos')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black transition-colors shrink-0"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>العودة لفاتورة الشراء</span>
                </button>
              )}
            </>
          )}

          {activeView === 'pos' && (
            <button
              type="button"
              onClick={() => invoiceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="lg:hidden inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs transition-colors shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>({purchaseType === 'inventory_goods' ? items.length : 1})</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
          <button
            type="button"
            onClick={() => {
              setDateFilter('');
              setCurrentPage(1);
            }}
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
            onClick={() => {
              setDateFilter(todayStr);
              setCurrentPage(1);
            }}
            className={`h-7 px-2.5 rounded-lg text-[11px] font-black transition-all ${
              dateFilter === todayStr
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
            onChange={(e) => {
              setDateFilter(e.target.value);
              setCurrentPage(1);
            }}
            title="تحديد يوم معين"
            aria-label="تحديد يوم معين"
            className="h-7 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-red-500 cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {[
            {
              key: 'purchases',
              title: 'عرض إجمالي المشتريات',
              Icon: ShoppingBag,
              activeCls: 'bg-red-600 text-white border-red-600',
              idleCls: 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
            },
            {
              key: 'liquidity',
              title: 'عرض شراء الأرصدة',
              Icon: Coins,
              activeCls: 'bg-emerald-600 text-white border-emerald-600',
              idleCls: 'bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/70'
            },
            {
              key: 'expenses',
              title: 'عرض المصروفات العامة',
              Icon: Zap,
              activeCls: 'bg-amber-600 text-white border-amber-600',
              idleCls: 'bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100/70'
            },
            {
              key: 'debt',
              title: 'عرض آجل الموردين',
              Icon: Clock,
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
            {openStatKeys.includes('purchases') && (
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-500 dark:text-slate-400 block">
                    {dateFilter ? `مشتريات اليوم (${summaryStats.count})` : `مشتريات الشهر (${summaryStats.count})`}
                  </span>
                  {!dateFilter && (
                    <span className="text-[10px] text-slate-400 font-bold">
                      اليوم: {formatCurrency(todayPurchasesAmount)}
                    </span>
                  )}
                </div>
                <span className="font-black font-mono text-slate-900 dark:text-white" dir="ltr">
                  {formatCurrency(dateFilter ? summaryStats.totalAmount : monthPurchasesAmount)}
                </span>
              </div>
            )}
            {openStatKeys.includes('liquidity') && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300 block">شراء الأرصدة</span>
                  <span className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 font-bold">
                    {summaryStats.liquidityCount} حركة
                  </span>
                </div>
                <span className="font-black font-mono text-emerald-700 dark:text-emerald-300" dir="ltr">
                  {formatCurrency(summaryStats.totalLiquidityAmount)}
                </span>
              </div>
            )}
            {openStatKeys.includes('expenses') && (
              <div className="px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-amber-700 dark:text-amber-300 block">المصروفات العامة</span>
                  <span className="text-[10px] text-amber-600/80 dark:text-amber-400/80 font-bold">
                    {summaryStats.expenseCount} بند
                  </span>
                </div>
                <span className="font-black font-mono text-amber-700 dark:text-amber-300" dir="ltr">
                  {formatCurrency(summaryStats.totalExpenseAmount)}
                </span>
              </div>
            )}
            {openStatKeys.includes('debt') && (
              <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-slate-500 dark:text-slate-400 block">آجل الموردين</span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <span className="text-slate-400 font-bold">{summaryStats.unpaidCount} فاتورة</span>
                    {onNavigateToSuppliers && (
                      <button
                        type="button"
                        onClick={onNavigateToSuppliers}
                        className="inline-flex items-center gap-0.5 font-black text-red-600 hover:underline"
                      >
                        <span>الموردون</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <span
                  className={`font-black font-mono ${
                    summaryStats.debtAmount > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                  dir="ltr"
                >
                  {formatCurrency(summaryStats.debtAmount)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  // ==========================================
  // HISTORY CARD / MOBILE ITEM RENDERER
  // ==========================================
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
            <span
              className={`font-black font-mono block truncate ${
                hasDebt
                  ? isClientCredited
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-red-600 dark:text-red-400'
                  : 'text-slate-400'
              }`}
              dir="ltr"
            >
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
    <div className={`${activeView === 'pos' && canManagePurchases ? 'space-y-4 lg:space-y-0' : 'space-y-4'} animate-view-fade`} dir="rtl">
      {activeView === 'history' && headerCard}

      {/* ============================================================
          POS SPLIT WORKSPACE: RIGHT (Type Tabs & Item Prep) | LEFT (Fixed Full-Height Side Purchase Invoice)
         ============================================================ */}
      {activeView === 'pos' && canManagePurchases && (
        <div
          ref={workspaceRef}
          style={{
            '--purchase-catalog-w': `${catalogWidthPct}%`,
            '--purchase-invoice-w': `${100 - catalogWidthPct}%`
          }}
          className="flex flex-col lg:flex-row items-start lg:items-stretch gap-3 lg:gap-0 lg:h-[calc(100vh-2rem)] lg:overflow-hidden"
        >
          {/* RIGHT PANEL: Purchase Type + Preparation Workspace (independently scrollable) */}
          <div
            className="w-full lg:w-[var(--purchase-catalog-w)] min-w-0 lg:h-full lg:overflow-y-auto space-y-3 pl-0.5"
          >
            {headerCard}

            {lastIssuedPurchase && (
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-black text-emerald-800 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    تم تسجيل فاتورة ({lastIssuedPurchase.invoiceNumber}) بإجمالي {formatCurrency(lastIssuedPurchase.totalAmount)} بنجاح!
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenDetails(lastIssuedPurchase)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition-colors"
                >
                  عرض التفاصيل
                </button>
              </div>
            )}

            {/* Purchase Type Tabs (4 Modes — General Expenses moved to Sales Page Drawer Quick Action) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  { id: 'inventory_goods', label: 'بضاعة ومخزون', Icon: Package, activeCls: 'bg-red-600 text-white border-red-600 shadow-xs' },
                  { id: 'cash_liquidity', label: 'فودافون كاش', Icon: Coins, activeCls: 'bg-amber-600 text-white border-amber-600 shadow-xs' },
                  { id: 'instant_liquidity', label: 'أوباي / مصاري / فوري', Icon: Zap, activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs' },
                  { id: 'instapay_liquidity', label: 'إنستاباي', Icon: Smartphone, activeCls: 'bg-blue-600 text-white border-blue-600 shadow-xs' }
                ].map((tab) => {
                  const IconComp = tab.Icon;
                  const active = purchaseType === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSwitchType(tab.id)}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-black transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                        active
                          ? tab.activeCls
                          : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <IconComp className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Purchases Section (المشتريات السريعة - منتجات وأرصدة) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setIsQuickPurchasesOpen((v) => !v)}
                  className="flex items-center gap-2 min-w-0 text-right"
                >
                  <span className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200/70 dark:border-amber-900/60 flex items-center justify-center shrink-0">
                    <Flame className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-black text-slate-900 dark:text-white leading-tight flex items-center gap-1">
                      <span>المشتريات السريعة ({quickPurchaseCounts.total})</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                          isQuickPurchasesOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </h3>
                    <p className="text-[10px] font-bold text-slate-400 truncate">
                      اضغط للاختيار الفوري • أضف المنتجات والأرصدة بـ ★ وأزلها بـ ×
                    </p>
                  </div>
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  {quickPurchaseCounts.products > 0 && quickPurchaseCounts.balances > 0 && (
                    <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                      {[
                        { id: 'all', label: `الكل (${quickPurchaseCounts.total})` },
                        { id: 'product', label: `منتجات (${quickPurchaseCounts.products})` },
                        { id: 'balance', label: `أرصدة (${quickPurchaseCounts.balances})` }
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setQuickPurchaseFilterType(tab.id);
                            setQuickPurchasePage(1);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black transition-colors ${
                            quickPurchaseFilterType === tab.id
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsQuickPurchasesOpen(true);
                      if (purchaseType !== 'inventory_goods') handleSwitchType('inventory_goods');
                      setTimeout(() => goodsSearchInputRef.current?.focus(), 0);
                    }}
                    title="ابحث عن منتج واضغط على ★ لإضافته للمشتريات السريعة"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60 hover:bg-amber-100 text-[10px] font-black transition-colors"
                  >
                    <Star className="w-3 h-3 fill-current" />
                    <span>+ منتج</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsQuickPurchasesOpen(true);
                      setShowQuickBalancePicker((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-black transition-colors ${
                      showQuickBalancePicker
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/60 hover:bg-blue-100'
                    }`}
                  >
                    <Wallet className="w-3 h-3" />
                    <span>{showQuickBalancePicker ? 'إغلاق الأرصدة' : '+ إضافة رصيد'}</span>
                  </button>
                </div>
              </div>

              {showQuickBalancePicker && (
                <div className="p-2 rounded-xl bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200/80 dark:border-blue-800/60 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-black text-blue-800 dark:text-blue-200">
                    <span>اختر الأرصدة لإضافتها أو إزالتها من المشتريات السريعة:</span>
                    <button
                      type="button"
                      onClick={() => setShowQuickBalancePicker(false)}
                      className="text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {availablePurchaseBalances.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-500">لا توجد محافظ أو حسابات أرصدة متاحة.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                      {availablePurchaseBalances.map((bal) => {
                        const isPinnedBal = pinnedQuickPurchaseBalanceKeys.includes(bal.key);
                        return (
                          <button
                            key={bal.key}
                            type="button"
                            onClick={() => togglePinQuickPurchaseBalance(bal)}
                            className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                              isPinnedBal
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                            }`}
                          >
                            <Star className={`w-3 h-3 shrink-0 ${isPinnedBal ? 'fill-current text-amber-300' : 'text-slate-400'}`} />
                            <span>{bal.providerLabel}: {bal.name}</span>
                            <span className={`font-mono text-[10px] ${isPinnedBal ? 'text-blue-100' : 'text-slate-400'}`}>
                              ({formatCurrency(bal.availableBalance)})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {isQuickPurchasesOpen && (
                <>
                  {quickPurchaseCounts.total > 6 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={quickPurchaseSearch}
                        onChange={(e) => {
                          setQuickPurchaseSearch(e.target.value);
                          setQuickPurchasePage(1);
                        }}
                        placeholder="فلترة داخل المشتريات السريعة..."
                        className="w-full h-7 pr-8 pl-7 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                      />
                      {quickPurchaseSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setQuickPurchaseSearch('');
                            setQuickPurchasePage(1);
                          }}
                          title="مسح الفلتر"
                          className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute left-2 top-1/2 -translate-y-1/2 rounded"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {quickPurchaseItems.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center space-y-0.5">
                      <p className="text-[11px] font-black text-slate-600 dark:text-slate-300">
                        لا توجد مشتريات سريعة بعد
                      </p>
                      <p className="text-[10px] font-bold text-slate-400">
                        اضغط «+ إضافة رصيد» لتثبيت خطوط فودافون كاش وفوري وإنستاباي، أو ابحث عن منتج واضغط ★
                      </p>
                    </div>
                  ) : filteredQuickPurchaseItems.length === 0 ? (
                    <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      لا توجد عناصر مطابقة داخل المشتريات السريعة
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-x-auto max-h-72 overflow-y-auto bg-white dark:bg-slate-900">
                        <table className="w-full text-right text-xs border-collapse">
                          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-[11px] font-black text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                            <tr>
                              <th className="py-1.5 px-2.5 w-8 text-center text-slate-400">#</th>
                              <th className="py-1.5 px-2.5">المنتج / الرصيد</th>
                              <th className="py-1.5 px-2.5 text-center whitespace-nowrap">المتاح</th>
                              <th className="py-1.5 px-2.5 text-center whitespace-nowrap">التكلفة / النوع</th>
                              <th className="py-1.5 px-2.5 text-center w-20 whitespace-nowrap">إجراء</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {paginatedQuickPurchaseItems.map((entry, idx) => {
                              const rowNumber =
                                (safeQuickPurchasePage - 1) * QUICK_PURCHASE_PAGE_SIZE + idx + 1;

                              if (entry.itemType === 'balance') {
                                const bal = entry.bal;
                                const isActiveBalance =
                                  (bal.balanceKind === 'vodafone_cash' &&
                                    purchaseType === 'cash_liquidity' &&
                                    targetWalletId === bal.accountId) ||
                                  (bal.balanceKind === 'instant' &&
                                    isInstantLiquidity &&
                                    instantProvider === bal.provider &&
                                    targetInstantAccountId === bal.accountId) ||
                                  (bal.balanceKind === 'instapay' &&
                                    isInstapayLiquidity &&
                                    (bal.accountId === '__global_instapay__'
                                      ? !targetInstapayAccountId
                                      : targetInstapayAccountId === bal.accountId));
                                return (
                                  <tr
                                    key={entry.key}
                                    onClick={() => handleQuickSelectPurchaseBalance(bal)}
                                    className={`cursor-pointer transition-colors ${
                                      isActiveBalance
                                        ? 'bg-blue-50/80 dark:bg-blue-950/35 hover:bg-blue-50'
                                        : 'bg-blue-50/20 dark:bg-blue-950/10 hover:bg-blue-50/50 dark:hover:bg-blue-950/25'
                                    }`}
                                  >
                                    <td className="py-1.5 px-2.5 text-center font-mono text-[11px] font-bold text-slate-400">
                                      {rowNumber}
                                    </td>
                                    <td className="py-1.5 px-2.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="px-1.5 py-0.2 rounded-md bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-[9px] font-black shrink-0">
                                          {bal.providerLabel}
                                        </span>
                                        <span dir="auto" className="font-black text-slate-900 dark:text-white">
                                          {bal.name}
                                        </span>
                                        {bal.subLabel && (
                                          <span className="text-[10px] font-bold text-slate-400">
                                            ({bal.subLabel})
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                      <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-800/60 font-mono font-black text-[10px] text-blue-700 dark:text-blue-300">
                                        {formatCurrency(bal.availableBalance)}
                                      </span>
                                    </td>
                                    <td className="py-1.5 px-2.5 text-center text-[10px] font-bold text-blue-700 dark:text-blue-300 whitespace-nowrap">
                                      شراء رصيد
                                    </td>
                                    <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                      <div className="inline-flex items-center justify-center gap-1">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleQuickSelectPurchaseBalance(bal);
                                          }}
                                          title="شراء وتغذية الرصيد"
                                          className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                                            isActiveBalance
                                              ? 'bg-blue-600 text-white'
                                              : 'bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600 hover:text-white'
                                          }`}
                                        >
                                          {isActiveBalance ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            togglePinQuickPurchaseBalance(bal);
                                          }}
                                          title="إزالة من المشتريات السريعة"
                                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              }

                              const { prod, isPinned, repeatCount, totalStock } = entry;
                              const inInvoice =
                                purchaseType === 'inventory_goods' &&
                                items.some((it) => it.productId === prod.id);
                              return (
                                <tr
                                  key={entry.key}
                                  onClick={() => handleQuickAddInventoryProduct(prod)}
                                  className={`cursor-pointer transition-colors ${
                                    inInvoice
                                      ? 'bg-emerald-50/75 dark:bg-emerald-950/30 hover:bg-emerald-50'
                                      : isPinned
                                      ? 'bg-amber-50/30 dark:bg-amber-950/10 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                                  }`}
                                >
                                  <td className="py-1.5 px-2.5 text-center font-mono text-[11px] font-bold text-slate-400">
                                    {rowNumber}
                                  </td>
                                  <td className="py-1.5 px-2.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      {isPinned && (
                                        <Star className="w-3 h-3 text-amber-500 fill-current shrink-0" />
                                      )}
                                      <span dir="auto" className="font-black text-slate-900 dark:text-white">
                                        {prod.name}
                                      </span>
                                      {(prod.storage || prod.brand) && (
                                        <span className="text-[10px] font-bold text-slate-400">
                                          ({prod.storage || prod.brand})
                                        </span>
                                      )}
                                      {repeatCount > 0 && (
                                        <span className="px-1 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[9px] font-bold">
                                          ×{repeatCount}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-black font-mono ${
                                        totalStock === 0
                                          ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                                          : totalStock <= 2
                                          ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      {totalStock === 0 ? 'نفد (0)' : `متاح ${totalStock}`}
                                    </span>
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                    <span className="px-1.5 py-0.5 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200/70 dark:border-red-900/50 font-mono font-black text-[10px] text-red-700 dark:text-red-300">
                                      {formatCurrency(prod.costPrice || 0)}
                                    </span>
                                  </td>
                                  <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                                    <div className="inline-flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleQuickAddInventoryProduct(prod);
                                        }}
                                        title="إضافة للفاتورة"
                                        className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                                          inInvoice
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-red-600/10 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white'
                                        }`}
                                      >
                                        {inInvoice ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          removeProductFromQuickPurchases(prod);
                                        }}
                                        title="إزالة من المشتريات السريعة"
                                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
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
                        totalItems={filteredQuickPurchaseItems.length}
                        pageSize={QUICK_PURCHASE_PAGE_SIZE}
                        currentPage={safeQuickPurchasePage}
                        onPageChange={setQuickPurchasePage}
                        accent="red"
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            {/* WORKSPACE A: INVENTORY GOODS (هواتف وإكسسوارات) */}
            {purchaseType === 'inventory_goods' && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                {/* Goods Focus Switcher + Search + Add New Item */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="grid grid-cols-2 gap-1.5 p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => handleSwitchGoodsFocus('phones')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        goodsFocus === 'phones'
                          ? 'bg-red-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>هواتف وموبايلات</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchGoodsFocus('accessories')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        goodsFocus === 'accessories'
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
                      }`}
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>إكسسوارات وبضاعة</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddItem}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200/80 dark:border-red-900/50 hover:bg-red-100 text-xs font-black transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{goodsFocus === 'phones' ? 'إضافة هاتف آخر' : 'إضافة صنف آخر'}</span>
                  </button>
                </div>

                {/* Quick Search in Existing Inventory */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={goodsSearchInputRef}
                      type="text"
                      value={goodsSearch}
                      onChange={(e) => handleGoodsSearchChange(e.target.value)}
                      placeholder={
                        goodsFocus === 'phones'
                          ? 'ابحث في المخزون لإضافة هاتف أو إكسسوار وتزويد رصيده سريعاً...'
                          : 'ابحث في المخزون لإضافة منتج أو هاتف وتزويد رصيده سريعاً...'
                      }
                      className="w-full pr-9 pl-8 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-red-500"
                    />
                    {goodsSearch && (
                      <button
                        type="button"
                        onClick={() => handleGoodsSearchChange('')}
                        className="p-1 text-slate-400 hover:text-slate-700 absolute left-2 top-1/2 -translate-y-1/2"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {goodsSearch.trim() && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700 overflow-hidden">
                      <div className="px-2.5 py-1.5 border-b border-slate-200/70 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white/70 dark:bg-slate-900/50">
                        <span className="font-black text-slate-700 dark:text-slate-200">
                          {scopedQuickInventory.length > 0
                            ? `نتائج البحث في ${goodsFocus === 'phones' ? 'الهواتف' : 'الإكسسوارات والبضاعة'} (${scopedQuickInventory.length})`
                            : 'لا توجد منتجات مطابقة في الهواتف أو الإكسسوارات'}
                        </span>
                        {otherTabSearchCount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSwitchGoodsFocus(goodsFocus === 'phones' ? 'accessories' : 'phones')}
                            className="px-2 py-0.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border border-red-200/80 dark:border-red-900/60 font-black hover:bg-red-100 transition-colors"
                          >
                            عرض ({otherTabSearchCount}) في {goodsFocus === 'phones' ? 'إكسسوارات وبضاعة' : 'الهواتف والموبايلات'}
                          </button>
                        )}
                      </div>

                      {scopedQuickInventory.length > 0 && (
                        <div className="p-1.5 space-y-1.5 max-h-80 overflow-y-auto">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {visibleQuickInventory.map((prod) => {
                              const alreadyAdded = items.some((it) => it.productId === prod.id);
                              const isPinnedQuick = pinnedQuickPurchaseIds.includes(prod.id);
                              return (
                                <div
                                  key={prod.id}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => handleQuickAddInventoryProduct(prod)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleQuickAddInventoryProduct(prod);
                                    }
                                  }}
                                  className={`p-2 rounded-xl border text-right flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                    alreadyAdded
                                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-red-400'
                                  }`}
                                >
                                  <div className="min-w-0 flex items-center gap-1.5 flex-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        togglePinQuickPurchaseProduct(prod);
                                      }}
                                      title={isPinnedQuick ? 'إزالة من المشتريات السريعة' : 'إضافة للمشتريات السريعة'}
                                      className={`p-1 rounded-md transition-colors shrink-0 ${
                                        isPinnedQuick
                                          ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                                          : 'text-slate-300 hover:text-amber-500 dark:text-slate-600'
                                      }`}
                                    >
                                      <Star className={`w-3.5 h-3.5 ${isPinnedQuick ? 'fill-current' : ''}`} />
                                    </button>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                                          {prod.name}
                                        </span>
                                        {alreadyAdded && (
                                          <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white text-[9px] font-black shrink-0">
                                            مضاف
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] font-bold text-slate-400 block truncate">
                                        {prod.storage ? `${prod.storage} • ` : prod.brand ? `${prod.brand} • ` : ''}
                                        متاح: {prod.totalQuantity} • بيع: {formatCurrency(prod.salePrice || 0)}
                                      </span>
                                    </div>
                                  </div>
                                  <span className="px-2 py-0.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 font-mono text-[11px] font-black shrink-0">
                                    {formatCurrency(prod.costPrice || 0)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {scopedQuickInventory.length > goodsSearchLimit && (
                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 pb-0.5">
                              <button
                                type="button"
                                onClick={() => setGoodsSearchLimit((prev) => prev + 40)}
                                className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-red-400 text-[11px] font-black text-slate-700 dark:text-slate-200 transition-colors"
                              >
                                عرض 40 إضافية ({scopedQuickInventory.length - goodsSearchLimit} متبقي)
                              </button>
                              <button
                                type="button"
                                onClick={() => setGoodsSearchLimit(scopedQuickInventory.length)}
                                className="px-3 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-[11px] font-black text-red-600 dark:text-red-400 hover:bg-red-100 transition-colors"
                              >
                                عرض الكل ({scopedQuickInventory.length})
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Items Accordion List */}
                <div className="space-y-2.5 max-h-[56vh] overflow-y-auto pr-0.5">
                  {items.map((item, index) => {
                    const itemVariants = getPurchaseItemVariants(item);
                    const totalPieces = getPurchaseItemTotalQuantity(item);
                    const unitCostNum = Number(item.unitCost);
                    const hasValidCost = item.unitCost !== '' && !isNaN(unitCostNum) && unitCostNum > 0;
                    const salePriceNum = Number(item.suggestedSalePrice);
                    const hasEnteredSalePrice = item.suggestedSalePrice !== '' && !isNaN(salePriceNum) && salePriceNum >= 0;
                    const itemTotal = totalPieces * (unitCostNum || 0);
                    const unitNetProfit = hasValidCost && hasEnteredSalePrice ? salePriceNum - unitCostNum : null;
                    const linkedProduct = item.productId ? inventory.find((p) => p.id === item.productId) : null;
                    const hasExplicitExpanded = Object.keys(expandedItemIds).length > 0;
                    const isItemExpanded =
                      expandedItemIds[item.id] !== undefined
                        ? Boolean(expandedItemIds[item.id])
                        : !hasExplicitExpanded && index === 0;
                    const isPhonesMode = goodsFocus === 'phones';
                    const isPhoneItem = isPhonesMode;
                    const brandModels = isPhoneItem ? PHONE_MODELS_BY_BRAND[item.brand] || [] : [];
                    const itemImages = Array.isArray(item.images) ? item.images : [];
                    const imgPanel = imagePanelState[item.id] || { showPanel: false, showUrl: false, urlInput: '' };
                    const isImagePanelOpen = Boolean(imgPanel.showPanel) || itemImages.length > 0;
                    const scopedInventory = isPhonesMode
                      ? inventory.filter((p) => p.category === 'phones')
                      : inventory.filter((p) => p.category !== 'phones');
                    const baseAccessoryCategories = GOODS_CATEGORIES.filter((cat) => cat.id !== 'phones');
                    const presetCategoryIds = new Set(baseAccessoryCategories.map((c) => c.id));
                    const extraSavedCategories = Array.from(
                      new Set(
                        inventory
                          .map((p) => (p?.category || '').trim())
                          .filter((c) => c && c !== 'phones' && !presetCategoryIds.has(c))
                      )
                    ).map((c) => ({ id: c, label: c }));
                    const accessoryCategories = [...baseAccessoryCategories, ...extraSavedCategories];

                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl bg-slate-50/70 dark:bg-slate-800/60 border transition-all overflow-hidden ${
                          isItemExpanded
                            ? 'border-red-300 dark:border-red-800'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleItemAccordion(item.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleItemAccordion(item.id);
                            }
                          }}
                          className="w-full px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-100/70 dark:hover:bg-slate-800 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-5 h-5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 text-[10px] flex items-center justify-center font-black shrink-0">
                              {index + 1}
                            </span>
                            <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                              {item.name.trim() || (isPhoneItem ? `هاتف جديد #${index + 1}` : `صنف جديد #${index + 1}`)}
                            </span>
                            {isPhoneItem && item.storage && (
                              <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 text-[10px] font-mono font-bold text-slate-500">
                                {item.storage}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {linkedProduct && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  togglePinQuickPurchaseProduct(linkedProduct);
                                }}
                                title={
                                  pinnedQuickPurchaseIds.includes(linkedProduct.id)
                                    ? 'إزالة من المشتريات السريعة'
                                    : 'إضافة للمشتريات السريعة'
                                }
                                className={`p-1 rounded-lg transition-colors ${
                                  pinnedQuickPurchaseIds.includes(linkedProduct.id)
                                    ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                                    : 'text-slate-400 hover:text-amber-500'
                                }`}
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    pinnedQuickPurchaseIds.includes(linkedProduct.id) ? 'fill-current' : ''
                                  }`}
                                />
                              </button>
                            )}
                            <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 font-mono border border-slate-200/70 dark:border-slate-700">
                              {totalPieces} × {formatCurrency(unitCostNum || 0)} = {formatCurrency(itemTotal)}
                            </span>
                            {items.length > 1 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveItem(item.id);
                                }}
                                className="p-1 text-slate-400 hover:text-red-600 rounded-lg"
                                title="حذف الصنف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <ChevronDown
                              className={`w-4 h-4 text-slate-400 transition-transform ${
                                isItemExpanded ? 'rotate-180 text-red-500' : ''
                              }`}
                            />
                          </div>
                        </div>

                        {isItemExpanded && (
                          <div className="px-3.5 pb-3.5 pt-2.5 bg-white dark:bg-slate-900 border-t border-slate-200/70 dark:border-slate-700/60 space-y-3">
                            <div className={`grid grid-cols-1 ${!isPhonesMode ? 'sm:grid-cols-3' : ''} gap-2.5`}>
                              <div className={!isPhonesMode ? 'sm:col-span-2' : ''}>
                                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                                  <span>{isPhonesMode ? 'اختيار هاتف مسجل من المخزون (اختياري)' : 'اختيار من المخزون الحالي (اختياري)'}</span>
                                  <span className="text-[10px] text-red-600">لزيادة رصيده</span>
                                </label>
                                <select
                                  value={item.productId}
                                  onChange={(e) => handleItemChange(item.id, 'productId', e.target.value)}
                                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                                >
                                  <option value="">
                                    {isPhonesMode ? '-- أو تسجيل هاتف جديد بالأسفل --' : '-- أو إضافة صنف جديد بالأسفل --'}
                                  </option>
                                  {scopedInventory.map((prod) => (
                                    <option key={prod.id} value={prod.id}>
                                      {prod.name}{prod.storage ? ` (${prod.storage})` : ''} — المتاح: {prod.totalQuantity} | تكلفة: {prod.costPrice} ج.م
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {!isPhonesMode && (
                                <div>
                                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                                    <span>التصنيف</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextCustom = !item.isCustomCategory;
                                        setItems((prev) =>
                                          prev.map((it) => {
                                            if (it.id !== item.id) return it;
                                            if (!nextCustom) {
                                              return {
                                                ...it,
                                                isCustomCategory: false,
                                                category: accessoryCategories.some((c) => c.id === it.category) ? it.category : 'accessories'
                                              };
                                            }
                                            return {
                                              ...it,
                                              isCustomCategory: true,
                                              category: accessoryCategories.some((c) => c.id === it.category) ? '' : it.category
                                            };
                                          })
                                        );
                                      }}
                                      className="text-[10px] text-red-600 hover:underline font-bold"
                                    >
                                      {item.isCustomCategory ? 'اختيار' : 'يدوي'}
                                    </button>
                                  </label>
                                  {!item.isCustomCategory ? (
                                    <select
                                      value={accessoryCategories.some((c) => c.id === item.category) ? item.category : 'accessories'}
                                      onChange={(e) => handleItemChange(item.id, 'category', e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                                    >
                                      {accessoryCategories.map((cat) => (
                                        <option key={cat.id} value={cat.id}>{cat.label}</option>
                                      ))}
                                      <option value="__custom__">تصنيف آخر (يدوي)...</option>
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      value={item.category === 'phones' ? '' : item.category || ''}
                                      onChange={(e) => handleItemChange(item.id, 'category', e.target.value)}
                                      placeholder="اكتب التصنيف..."
                                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                                    />
                                  )}
                                </div>
                              )}
                            </div>

                            {!item.productId ? (
                              <div className={`grid grid-cols-1 ${isPhonesMode ? 'sm:grid-cols-2' : 'sm:grid-cols-12'} gap-2.5`}>
                                <div className={isPhonesMode ? '' : 'sm:col-span-4'}>
                                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                                    <span>الماركة / الشركة:</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextCustom = !item.isCustomBrand;
                                        setItems((prev) =>
                                          prev.map((it) => {
                                            if (it.id !== item.id) return it;
                                            if (!nextCustom) {
                                              return { ...it, isCustomBrand: false, brand: isPhoneItem ? 'سامسونج (Samsung)' : 'أنكر (Anker)' };
                                            }
                                            return { ...it, isCustomBrand: true };
                                          })
                                        );
                                      }}
                                      className="text-[10px] text-red-600 hover:underline font-bold"
                                    >
                                      {item.isCustomBrand ? 'اختيار' : 'يدوي'}
                                    </button>
                                  </label>
                                  {!item.isCustomBrand ? (
                                    <select
                                      value={
                                        (isPhoneItem ? PHONE_MODELS_BY_BRAND[item.brand] : ACCESSORY_BRANDS.includes(item.brand))
                                          ? item.brand
                                          : isPhoneItem
                                          ? 'سامسونج (Samsung)'
                                          : ''
                                      }
                                      onChange={(e) => handleItemChange(item.id, 'brand', e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                                    >
                                      {!isPhoneItem && <option value="">-- اختياري --</option>}
                                      {isPhoneItem
                                        ? Object.keys(PHONE_MODELS_BY_BRAND).map((b) => <option key={b} value={b}>{b}</option>)
                                        : ACCESSORY_BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
                                      <option value="__custom__">ماركة أخرى...</option>
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      value={item.brand || ''}
                                      onChange={(e) => handleItemChange(item.id, 'brand', e.target.value)}
                                      placeholder={isPhoneItem ? 'مثال: سامسونج، آبل...' : 'مثال: أنكر، جوي روم...'}
                                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                                    />
                                  )}
                                </div>

                                <div className={isPhonesMode ? '' : 'sm:col-span-5'}>
                                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                                    <span>{isPhoneItem ? 'موديل الهاتف *' : 'اسم الصنف بالكامل *'}</span>
                                    {isPhoneItem && brandModels.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => handleItemChange(item.id, 'isCustomModel', !item.isCustomModel)}
                                        className="text-[10px] text-red-600 hover:underline font-bold"
                                      >
                                        {item.isCustomModel ? 'اختيار من القائمة' : 'كتابة يدوية'}
                                      </button>
                                    )}
                                  </label>
                                  {isPhoneItem && !item.isCustomModel && brandModels.length > 0 ? (
                                    <select
                                      value={brandModels.includes(item.name) ? item.name : item.name ? '__custom__' : ''}
                                      onChange={(e) => {
                                        if (e.target.value === '__custom__') handleItemChange(item.id, 'isCustomModel', true);
                                        else handleItemChange(item.id, 'name', e.target.value);
                                      }}
                                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                                    >
                                      <option value="">-- اختر الموديل ({item.brand}) --</option>
                                      {brandModels.map((m) => <option key={m} value={m}>{m}</option>)}
                                      <option value="__custom__">موديل آخر (كتابة يدوية)...</option>
                                    </select>
                                  ) : (
                                    <input
                                      type="text"
                                      value={item.name}
                                      onChange={(e) => handleItemChange(item.id, 'name', e.target.value)}
                                      placeholder={isPhoneItem ? 'مثال: Samsung Galaxy A55 5G' : 'مثال: شاحن سريع 25W Type-C'}
                                      className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                                    />
                                  )}
                                </div>

                                {!isPhonesMode && (
                                  <div className="sm:col-span-3">
                                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                                      <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                                      <span className="truncate">تنبيه النواقص</span>
                                    </label>
                                    <div className="relative">
                                      <NumericInput
                                        allowDecimal={false}
                                        value={item.minStockAlert ?? 5}
                                        onChange={(e) => handleItemChange(item.id, 'minStockAlert', e.target.value)}
                                        className="w-full pl-9 pr-2.5 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                                      />
                                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                                        قطع
                                      </span>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                                  اسم الصنف المحدد بالمخزون *
                                </label>
                                <input
                                  type="text"
                                  value={item.name}
                                  onChange={(e) => handleItemChange(item.id, 'name', e.target.value)}
                                  className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                                />
                              </div>
                            )}

                            {!item.productId && isPhonesMode && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                                    المساحة والرام:
                                  </label>
                                  <input
                                    type="text"
                                    list={`pv-storage-presets-${item.id}`}
                                    value={item.storage || ''}
                                    onChange={(e) => handleItemChange(item.id, 'storage', e.target.value)}
                                    placeholder="مثال: 256GB / 8GB RAM"
                                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                                  />
                                  <datalist id={`pv-storage-presets-${item.id}`}>
                                    {STORAGE_PRESETS.map((s) => <option key={s} value={s} />)}
                                  </datalist>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3 text-amber-500" />
                                    <span>تنبيه النواقص (افتراضي 5)</span>
                                  </label>
                                  <NumericInput
                                    allowDecimal={false}
                                    value={item.minStockAlert ?? 5}
                                    onChange={(e) => handleItemChange(item.id, 'minStockAlert', e.target.value)}
                                    className="w-full px-2.5 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                                  />
                                </div>
                              </div>
                            )}

                            {/* Quantity (Accessories) + Cost + Sale Price */}
                            <div className="space-y-2">
                              <div className={`grid ${isPhonesMode ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'} gap-2.5`}>
                                {!isPhonesMode && (
                                  <div>
                                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                                      الكمية (عدد القطع) *
                                    </label>
                                    <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden h-[34px]">
                                      <button
                                        type="button"
                                        onClick={() => updateItemVariants(item.id, () => [{ color: '', hex: '#1e293b', quantity: Math.max(0, totalPieces - 1) }])}
                                        className="w-8 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <NumericInput
                                        allowDecimal={false}
                                        value={totalPieces}
                                        onChange={(e) => {
                                          const nextQty = Math.max(0, Number(e.target.value) || 0);
                                          updateItemVariants(item.id, () => [{ color: '', hex: '#1e293b', quantity: nextQty }]);
                                        }}
                                        className="w-full h-full text-xs font-black font-mono text-center bg-transparent text-slate-900 dark:text-white focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => updateItemVariants(item.id, () => [{ color: '', hex: '#1e293b', quantity: totalPieces + 1 }])}
                                        className="w-8 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-700"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )}

                                <div>
                                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                                    سعر الشراء للقطعة *
                                  </label>
                                  <NumericInput
                                    value={item.unitCost}
                                    onChange={(e) => handleItemChange(item.id, 'unitCost', e.target.value)}
                                    placeholder="ج.م"
                                    className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold text-red-600 text-center"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                                    سعر البيع للجمهور
                                  </label>
                                  <NumericInput
                                    value={item.suggestedSalePrice}
                                    onChange={(e) => handleItemChange(item.id, 'suggestedSalePrice', e.target.value)}
                                    placeholder="ج.م"
                                    className={`w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border rounded-xl focus:outline-none font-bold text-center ${
                                      unitNetProfit !== null && unitNetProfit < 0
                                        ? 'border-rose-500 text-rose-600'
                                        : 'border-slate-200 dark:border-slate-700 text-emerald-600'
                                    }`}
                                  />
                                </div>
                              </div>

                              {unitNetProfit !== null && unitNetProfit > 0 && (
                                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold flex flex-wrap items-center justify-between gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 px-2.5 py-1 rounded-xl">
                                  <span>ربح القطعة: <strong className="font-mono">+{formatCurrency(unitNetProfit)}</strong></span>
                                  <span className="font-mono">الإجمالي: +{formatCurrency(unitNetProfit * totalPieces)}</span>
                                </div>
                              )}
                              {unitNetProfit !== null && unitNetProfit < 0 && (
                                <div className="text-[11px] text-rose-700 dark:text-rose-200 font-black flex items-center gap-1.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 px-2.5 py-1.5 rounded-xl">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  <span>تنبيه: سعر البيع أقل من سعر الشراء بمقدار {formatCurrency(Math.abs(unitNetProfit))}!</span>
                                </div>
                              )}
                            </div>

                            {/* Multi-color Controller (Phones Mode) */}
                            {isPhonesMode && (
                              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5">
                                    <Palette className="w-3.5 h-3.5 text-red-500" />
                                    <span className="text-[11px] font-black text-slate-800 dark:text-slate-200">
                                      الألوان وعدد القطع ({totalPieces})
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleAddItemVariant(item.id)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 text-red-600 border border-slate-200 dark:border-slate-700 text-[10px] font-black"
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>إضافة لون</span>
                                  </button>
                                </div>

                                {linkedProduct?.variants?.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] font-bold text-slate-400">ألوانه:</span>
                                    {linkedProduct.variants.map((pv, pvIdx) => (
                                      <button
                                        key={`${pv.color}-${pvIdx}`}
                                        type="button"
                                        onClick={() => handleQuickAddProductColor(item.id, pv)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200"
                                      >
                                        <span className="w-2 h-2 rounded-full border border-black/15" style={{ backgroundColor: pv.hex || '#1e293b' }} />
                                        <span>{pv.color} ({pv.quantity})</span>
                                      </button>
                                    ))}
                                  </div>
                                )}

                                <div className="space-y-1.5">
                                  {itemVariants.map((variant, vIdx) => (
                                    <div key={vIdx} className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <input
                                          type="color"
                                          value={variant.hex || '#1e293b'}
                                          onChange={(e) => handleUpdateItemVariant(item.id, vIdx, 'hex', e.target.value)}
                                          className="w-7 h-7 p-0.5 rounded border border-slate-300 dark:border-slate-600 cursor-pointer shrink-0"
                                        />
                                        <input
                                          type="text"
                                          value={variant.color}
                                          onChange={(e) => handleUpdateItemVariant(item.id, vIdx, 'color', e.target.value)}
                                          placeholder={itemVariants.length > 1 ? 'اسم اللون *' : 'اسم اللون (اختياري)'}
                                          className="flex-1 min-w-[100px] px-2 py-1 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none"
                                        />
                                        <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden">
                                          <button
                                            type="button"
                                            onClick={() => handleStepItemVariantQty(item.id, vIdx, -1)}
                                            className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70"
                                          >
                                            <Minus className="w-3 h-3" />
                                          </button>
                                          <NumericInput
                                            allowDecimal={false}
                                            value={variant.quantity}
                                            onChange={(e) => handleUpdateItemVariant(item.id, vIdx, 'quantity', e.target.value)}
                                            className="w-11 h-7 text-xs font-black font-mono text-center bg-transparent focus:outline-none"
                                          />
                                          <button
                                            type="button"
                                            onClick={() => handleStepItemVariantQty(item.id, vIdx, 1)}
                                            className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70"
                                          >
                                            <Plus className="w-3 h-3" />
                                          </button>
                                        </div>
                                        {itemVariants.length > 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveItemVariant(item.id, vIdx)}
                                            className="p-1 text-slate-400 hover:text-rose-600"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                        {PALETTE_SWATCHES.map((sw) => (
                                          <button
                                            key={sw.name}
                                            type="button"
                                            onClick={() => handlePickItemVariantSwatch(item.id, vIdx, sw)}
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 border ${
                                              (variant.color || '').trim() === sw.name
                                                ? 'bg-slate-900 text-white border-slate-900'
                                                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                            }`}
                                          >
                                            <span className="w-2 h-2 rounded-full border border-black/15" style={{ backgroundColor: sw.hex }} />
                                            <span>{sw.name}</span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Images Upload (Phones Mode new items) */}
                            {isPhonesMode && !item.productId && (
                              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 p-2 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => updateImagePanel(item.id, { showPanel: !isImagePanelOpen })}
                                    className="inline-flex items-center gap-1.5 text-[11px] font-black text-slate-700 dark:text-slate-200"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5 text-red-500" />
                                    <span>صور المنتج ({itemImages.length})</span>
                                  </button>
                                  <div className="flex items-center gap-1.5">
                                    <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold cursor-pointer">
                                      <Upload className="w-3 h-3 text-red-600" />
                                      <span>رفع</span>
                                      <input type="file" accept="image/*" multiple onChange={(e) => handleItemImageUpload(item.id, e)} className="hidden" />
                                    </label>
                                    <button
                                      type="button"
                                      onClick={() => updateImagePanel(item.id, { showPanel: true, showUrl: !imgPanel.showUrl })}
                                      className="p-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                                      title="رابط صورة"
                                    >
                                      <Link className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                                {imgPanel.showUrl && (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="url"
                                      value={imgPanel.urlInput || ''}
                                      onChange={(e) => updateImagePanel(item.id, { urlInput: e.target.value })}
                                      placeholder="https://..."
                                      className="flex-1 px-2 py-1 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleItemAddImageUrl(item.id)}
                                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold"
                                    >
                                      إضافة
                                    </button>
                                  </div>
                                )}
                                {isImagePanelOpen && itemImages.length > 0 && (
                                  <div className="grid grid-cols-5 gap-1.5">
                                    {itemImages.map((img, imgIdx) => (
                                      <div key={imgIdx} className="group relative rounded-lg border border-slate-200 dark:border-slate-700 aspect-square bg-white dark:bg-slate-900 p-1">
                                        <img src={img} alt={`item-${index}-${imgIdx}`} className="w-full h-full object-contain rounded" />
                                        <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1 rounded-lg">
                                          {imgIdx !== 0 && (
                                            <button type="button" onClick={() => handleItemSetMainImage(item.id, imgIdx)} className="p-1 rounded bg-white text-slate-900">
                                              <Star className="w-3 h-3" />
                                            </button>
                                          )}
                                          <button type="button" onClick={() => handleItemRemoveImage(item.id, imgIdx)} className="p-1 rounded bg-rose-600 text-white">
                                            <Trash2 className="w-3 h-3" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <label className="flex items-center gap-2 p-2.5 bg-red-50/60 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40 rounded-xl cursor-pointer">
                  <input
                    type="checkbox"
                    checked={updateInventory}
                    onChange={(e) => setUpdateInventory(e.target.checked)}
                    className="w-4 h-4 text-red-600 rounded"
                  />
                  <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                    تحديث وزيادة كميات المخزون فورياً عند حفظ الفاتورة
                  </span>
                </label>
              </div>
            )}

            {/* WORKSPACE B: BALANCE TOP-UP MODES (Cash / Instant / InstaPay Liquidity) */}
            {isBalanceTopUp && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-4">
                {/* 3 Source Selector Tabs (or Supplier picker for Instant Liquidity) */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
                    {isInstantLiquidity
                      ? 'مصدر شراء رصيد أوباي / مصاري / فوري:'
                      : isInstapayLiquidity
                      ? 'مصدر شراء رصيد إنستاباي:'
                      : 'مصدر شراء رصيد فودافون كاش:'}
                  </label>

                  {!isInstantLiquidity && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setLiquiditySourceType('supplier');
                          setSelectedClientId('');
                          setPaymentMethod('credit');
                          if (isInstapayLiquidity) instapayBuyCommission.reset('none', '0.99');
                          if (
                            supplierName === 'عميل داخل المحل' ||
                            supplierName === 'عميل خارج المحل' ||
                            supplierName === 'عميل غير مسجل' ||
                            (selectedClientId && !selectedSupplierId)
                          ) {
                            setSupplierName(isInstapayLiquidity ? 'موزع إنستاباي' : 'موزع فودافون كاش المعتمد');
                            setSupplierPhone('');
                          }
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                          liquiditySourceType === 'supplier'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Building2 className="w-4 h-4 shrink-0" />
                        <span>من أحد الموردين</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLiquiditySourceType('registered_client');
                          setSelectedSupplierId('');
                          setPaymentMethod('credit');
                          const curClient = clients.find((c) => c.id === selectedClientId) || null;
                          if (curClient) {
                            setSupplierName(curClient.name || '');
                            setSupplierPhone(curClient.wallets?.[0]?.phoneNumber || curClient.phone || '');
                          } else if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل') {
                            setSupplierName('');
                            setSupplierPhone('');
                          }
                          const cliComm = resolveClientPurchaseCommission(curClient, purchaseType);
                          if (purchaseType === 'cash_liquidity') {
                            cashCommission.reset(cliComm.mode, cliComm.factor);
                          } else if (isInstapayLiquidity) {
                            instapayBuyCommission.reset(cliComm.mode, cliComm.factor);
                          }
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                          liquiditySourceType === 'registered_client'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Users className="w-4 h-4 shrink-0" />
                        <span>عميل من دليل العملاء</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setLiquiditySourceType('walkin_client');
                          setSelectedSupplierId('');
                          setSelectedClientId('');
                          if (!supplierName.trim() || supplierName.startsWith('موزع ') || selectedClientId) {
                            setSupplierName('عميل غير مسجل');
                            setSupplierPhone('');
                          }
                          if (isInstapayLiquidity || (paymentMethod !== 'cash' && paymentMethod !== 'instapay')) {
                            setPaymentMethod('cash');
                          }
                          if (isInstapayLiquidity) instapayBuyCommission.reset('deduct', '0.99');
                        }}
                        className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                          liquiditySourceType === 'walkin_client'
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Phone className="w-4 h-4 shrink-0" />
                        <span>عميل غير مسجل</span>
                      </button>
                    </div>
                  )}

                  {!isInstantLiquidity && liquiditySourceType === 'registered_client' && (
                    <div className="space-y-1.5">
                      <SearchableClientSelect
                        clients={clients}
                        selectedClientId={selectedClientId}
                        accentColor="emerald"
                        onSelectClient={(cid) => {
                          setSelectedClientId(cid);
                          const cli = clients.find((c) => c.id === cid) || null;
                          if (cli) {
                            setSupplierName(cli.name || '');
                            setSupplierPhone(cli.wallets?.[0]?.phoneNumber || cli.phone || '');
                            setPaymentMethod('credit');
                          } else {
                            setSupplierName('');
                            setSupplierPhone('');
                          }
                          const cliComm = resolveClientPurchaseCommission(cli, purchaseType);
                          if (purchaseType === 'cash_liquidity') {
                            cashCommission.reset(cliComm.mode, cliComm.factor);
                          } else if (isInstapayLiquidity) {
                            instapayBuyCommission.reset(cliComm.mode, cliComm.factor);
                          }
                        }}
                      />
                      <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        عند اختيار «آجل» أو «سداد جزئي» يتم خصم المتبقي من دين العميل أو ترحيله كرصيد دائن له تلقائياً.
                      </p>
                    </div>
                  )}

                  {(isInstantLiquidity || liquiditySourceType === 'supplier') && suppliers.length > 0 && (
                    <SearchableSupplierSelect
                      suppliers={suppliers}
                      selectedSupplierId={selectedSupplierId}
                      allowClear
                      clearLabel="-- أو كتابة اسم مورد / موزع آخر يدوياً في الفاتورة --"
                      onSelectSupplier={(sid) => {
                        setSelectedSupplierId(sid);
                        if (sid) setPaymentMethod('credit');
                        const sup = suppliers.find((s) => s.id === sid) || null;
                        if (sup) {
                          setSupplierName(sup.name || '');
                          setSupplierPhone(sup.phone || sup.whatsappPhone || '');
                        }
                        const supComm = resolveSupplierPurchaseCommission(sup, purchaseType);
                        if (purchaseType === 'cash_liquidity') {
                          cashCommission.reset(supComm.mode, supComm.factor);
                        } else if (isInstantLiquidity) {
                          instantCommission.reset(supComm.mode, supComm.factor);
                        } else if (isInstapayLiquidity) {
                          instapayBuyCommission.reset(supComm.mode, supComm.factor);
                        }
                      }}
                    />
                  )}
                </div>

                {/* B1: Cash Liquidity (Vodafone Cash) */}
                {purchaseType === 'cash_liquidity' && (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          خط ومحفظة المحل المراد شحنها وتغذيتها *
                        </label>
                        <div className="flex items-center gap-1.5">
                          {targetLiquidityWalletObj && (() => {
                            const wBalKey = buildQuickBalanceKey('vodafone_cash', targetLiquidityWalletObj.id, 'main');
                            const isPinnedW = pinnedQuickPurchaseBalanceKeys.includes(wBalKey);
                            return (
                              <button
                                type="button"
                                onClick={() => togglePinQuickPurchaseBalance(wBalKey, targetLiquidityWalletObj.label || targetLiquidityWalletObj.phoneNumber)}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border transition-colors ${
                                  isPinnedW
                                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                                }`}
                              >
                                <Star className={`w-3 h-3 ${isPinnedW ? 'fill-current text-amber-500' : ''}`} />
                                <span>{isPinnedW ? 'في السريع' : 'تثبيت بالسريع'}</span>
                              </button>
                            );
                          })()}
                          {targetLiquidityWalletObj && (!hasPermission || hasPermission('allowManageWalletsAndTreasury')) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!isEditingShopLine) {
                                  setEditShopPhone(targetLiquidityWalletObj.phoneNumber || '');
                                  setEditShopLabel(targetLiquidityWalletObj.label || '');
                                  setIsEditingShopLine(true);
                                } else {
                                  setIsEditingShopLine(false);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
                            >
                              <Edit2 className="w-3 h-3" />
                              <span>{isEditingShopLine ? 'إغلاق' : 'تعديل الخط'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <select
                        value={targetWalletId}
                        onChange={(e) => {
                          setTargetWalletId(e.target.value);
                          setIsEditingShopLine(false);
                        }}
                        className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold focus:outline-none"
                      >
                        {shopWallets.map((w) => {
                          const stats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                          return (
                            <option key={w.id} value={w.id}>
                              {w.label} - ({formatPhoneLtr(w.phoneNumber)}) [رصيد: {formatCurrency(w.balance || 0)} | متاح استقبال: {formatCurrency(stats.remainingIncomingLimit)}]
                            </option>
                          );
                        })}
                      </select>

                      {isEditingShopLine && targetLiquidityWalletObj && (
                        <div className="mt-2 p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="tel"
                              maxLength={11}
                              dir="ltr"
                              value={editShopPhone}
                              onChange={(e) => setEditShopPhone(cleanEgyptianPhone(e.target.value))}
                              placeholder="010XXXXXXXX"
                              className="px-2.5 py-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-lg"
                            />
                            <input
                              type="text"
                              value={editShopLabel}
                              onChange={(e) => setEditShopLabel(e.target.value)}
                              placeholder="مسمى الخط"
                              className="px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-lg"
                            />
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button type="button" onClick={() => setIsEditingShopLine(false)} className="px-2.5 py-1 text-[11px] font-bold text-slate-500">
                              إلغاء
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const clean = cleanEgyptianPhone(editShopPhone);
                                if (!isValidEgyptianPhone(clean)) {
                                  showToast(getEgyptianPhoneError(clean) || 'رقم الخط غير صحيح!', 'error');
                                  return;
                                }
                                const dup = shopWallets.find((w) => w.id !== targetLiquidityWalletObj.id && cleanEgyptianPhone(w.phoneNumber) === clean);
                                if (dup) {
                                  showToast(`هذا الرقم (${clean}) مسجل بالفعل للخط "${dup.label}"`, 'error');
                                  return;
                                }
                                const carrierObj = getEgyptianCarrier(clean, targetLiquidityWalletObj.carrier);
                                const ok = updateShopWallet(targetLiquidityWalletObj.id, {
                                  phoneNumber: clean,
                                  carrier: carrierObj?.id || '',
                                  label: editShopLabel.trim() || targetLiquidityWalletObj.label
                                });
                                if (ok !== false) setIsEditingShopLine(false);
                              }}
                              className="px-3 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-black"
                            >
                              حفظ
                            </button>
                          </div>
                        </div>
                      )}

                      {isTargetLiquidityOverCap && (
                        <div className="mt-2 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-bold flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>تنبيه: هذا الخط ({targetLiquidityWalletObj?.label}) سيتجاوز حد الـ 200,000 ج.م سيولة!</span>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          رصيد الكاش المشترى (المستلم على الخط) *
                        </label>
                        <NumericInput
                          value={purchasedCashAmount}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPurchasedCashAmount(val);
                            if (!isCustomCost) setCashCostAmount(val);
                          }}
                          placeholder="مثال: 50000"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-black text-amber-600"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          الأصل قبل العمولة (التكلفة الأساسية) *
                        </label>
                        <NumericInput
                          value={cashCostAmount}
                          onChange={(e) => {
                            setIsCustomCost(true);
                            setCashCostAmount(e.target.value);
                            cashCommission.selectMode('none');
                          }}
                          placeholder="مثال: 50000"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-black"
                        />
                        {Number(purchasedCashAmount) > 0 && Number(effectiveCashCostAmount) > 0 && (
                          <p className="text-[11px] font-bold mt-1.5 text-emerald-600 dark:text-emerald-400">
                            معدل التكلفة: <span className="font-mono" dir="ltr">×{Number((Number(effectiveCashCostAmount) / Number(purchasedCashAmount)).toFixed(4))}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <ClientCommissionControl
                      compact={false}
                      allowNone
                      baseAmount={rawCashCost}
                      commission={cashCommission}
                      summaryLabel="التكلفة الفعلية"
                    />
                  </div>
                )}

                {/* B2: Instant Liquidity (Obay / Masary / Fawry) */}
                {isInstantLiquidity && (() => {
                  const providerAccounts = instantBalanceAccounts.filter((a) => a.provider === instantProvider);
                  const selectedAcc = providerAccounts.find((a) => a.id === targetInstantAccountId) || null;
                  const provMeta = INSTANT_PROVIDERS[instantProvider] || INSTANT_PROVIDERS.obay;
                  const numInstantAmt = Number(purchasedInstantAmount) || 0;
                  return (
                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { key: 'obay', label: 'أوباي', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                          { key: 'masary', label: 'مصاري', activeCls: 'bg-blue-600 text-white border-blue-600' },
                          { key: 'fawry', label: 'فوري', activeCls: 'bg-amber-600 text-white border-amber-600' }
                        ].map(({ key, label, activeCls }) => {
                          const active = instantProvider === key;
                          const list = instantBalanceAccounts.filter((a) => a.provider === key);
                          const sumBal = list.reduce((s, a) => s + (Number(a.balance) || 0), 0);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => {
                                setInstantProvider(key);
                                const firstAcc = instantBalanceAccounts.find((a) => a.provider === key) || null;
                                setTargetInstantAccountId(firstAcc?.id || '');
                                if (!supplierName.trim() || supplierName.startsWith('موزع ')) {
                                  setSupplierName(`موزع ${label}`);
                                }
                              }}
                              className={`p-2 rounded-xl border text-center transition-all ${
                                active ? activeCls : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <div className="text-xs font-black">{label}</div>
                              <div className={`text-[10px] font-mono ${active ? 'text-white/90' : 'text-slate-400'}`}>
                                {list.length} • {formatCurrency(sumBal)}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            حساب / مكنة {provMeta.label} المستلم *
                          </label>
                          <div className="flex items-center gap-1.5">
                            {selectedAcc && (() => {
                              const accBalKey = buildQuickBalanceKey('instant', selectedAcc.id, 'main');
                              const isPinnedAcc = pinnedQuickPurchaseBalanceKeys.includes(accBalKey);
                              return (
                                <button
                                  type="button"
                                  onClick={() => togglePinQuickPurchaseBalance(accBalKey, selectedAcc.label?.trim() || selectedAcc.phoneNumber || provMeta.label)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border transition-colors ${
                                    isPinnedAcc
                                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                                  }`}
                                >
                                  <Star className={`w-3 h-3 ${isPinnedAcc ? 'fill-current text-amber-500' : ''}`} />
                                  <span>{isPinnedAcc ? 'في السريع' : 'تثبيت بالسريع'}</span>
                                </button>
                              );
                            })()}
                            <button
                              type="button"
                              onClick={() => setActiveModal('addInstantBalance')}
                              className="text-[11px] font-black text-emerald-600 hover:underline"
                            >
                              + إضافة رقم {provMeta.label}
                            </button>
                          </div>
                        </div>
                        {providerAccounts.length === 0 ? (
                          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200">
                            لا توجد أرقام مسجلة لـ {provMeta.label}.
                          </div>
                        ) : (
                          <select
                            value={targetInstantAccountId}
                            onChange={(e) => setTargetInstantAccountId(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold focus:outline-none"
                          >
                            {providerAccounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.label?.trim() ? `${acc.label} — ` : ''}{acc.phoneNumber} ({getInstantTypeLabel(acc.numberType)}) — {formatCurrency(acc.balance || 0)}
                              </option>
                            ))}
                          </select>
                        )}
                        {selectedAcc && numInstantAmt > 0 && (
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mt-1">
                            الرصيد بعد التغذية: <span className="font-mono">{formatCurrency((Number(selectedAcc.balance) || 0) + numInstantAmt)}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          قيمة الرصيد المشترى (المستلم في {provMeta.label}) *
                        </label>
                        <NumericInput
                          value={purchasedInstantAmount}
                          onChange={(e) => setPurchasedInstantAmount(e.target.value)}
                          placeholder="مثال: 10000"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-black text-emerald-700"
                        />
                      </div>

                      <ClientCommissionControl
                        compact={false}
                        allowNone
                        allowDeduct={false}
                        baseAmount={numInstantAmt}
                        commission={instantCommission}
                        title="العمولة:"
                        summaryLabel="التكلفة المطلوب سدادها"
                      />
                    </div>
                  );
                })()}

                {/* B3: InstaPay Liquidity */}
                {isInstapayLiquidity && (() => {
                  const selectedTargetInsta = instapayAccounts.find((a) => a.id === targetInstapayAccountId) || null;
                  const numInstapayAmt = Number(purchasedInstapayAmount) || 0;
                  return (
                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                            حساب إنستاباي المستلم للرصيد *
                          </label>
                          <div className="flex items-center gap-1.5">
                            {(() => {
                              const instaKey = buildQuickBalanceKey(
                                'instapay',
                                selectedTargetInsta ? selectedTargetInsta.id : '__global_instapay__',
                                'main'
                              );
                              const isPinnedInsta = pinnedQuickPurchaseBalanceKeys.includes(instaKey);
                              return (
                                <button
                                  type="button"
                                  onClick={() => togglePinQuickPurchaseBalance(instaKey, selectedTargetInsta?.accountName || 'إجمالي إنستاباي العام')}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black border transition-colors ${
                                    isPinnedInsta
                                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                                  }`}
                                >
                                  <Star className={`w-3 h-3 ${isPinnedInsta ? 'fill-current text-amber-500' : ''}`} />
                                  <span>{isPinnedInsta ? 'في السريع' : 'تثبيت بالسريع'}</span>
                                </button>
                              );
                            })()}
                            <button
                              type="button"
                              onClick={() => setActiveModal('addInstapayAccount')}
                              className="text-[11px] font-black text-blue-600 hover:underline"
                            >
                              + إضافة حساب إنستاباي
                            </button>
                          </div>
                        </div>
                        {instapayAccounts.length === 0 ? (
                          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-bold text-blue-800 dark:text-blue-200">
                            سيُضاف الرصيد مباشرة إلى إجمالي إنستاباي العام ({formatCurrency(treasury?.instapay || 0)}).
                          </div>
                        ) : (
                          <select
                            value={targetInstapayAccountId}
                            onChange={(e) => setTargetInstapayAccountId(e.target.value)}
                            className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold focus:outline-none"
                          >
                            {instapayAccounts.map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.accountName} ({acc.bankName}) — {formatCurrency(acc.balance || 0)} {acc.isDefault ? '★' : ''}
                              </option>
                            ))}
                          </select>
                        )}
                        {numInstapayAmt > 0 && (
                          <p className="text-[11px] text-blue-700 dark:text-blue-300 font-bold mt-1">
                            الرصيد بعد التغذية:{' '}
                            <span className="font-mono">
                              {formatCurrency((Number(selectedTargetInsta ? selectedTargetInsta.balance : treasury?.instapay) || 0) + numInstapayAmt)}
                            </span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                          قيمة رصيد إنستاباي المشترى *
                        </label>
                        <NumericInput
                          value={purchasedInstapayAmount}
                          onChange={(e) => setPurchasedInstapayAmount(e.target.value)}
                          placeholder="مثال: 10000"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-black text-blue-700"
                        />
                      </div>

                      <ClientCommissionControl
                        compact={false}
                        allowNone
                        baseAmount={numInstapayAmt}
                        commission={instapayBuyCommission}
                        title="العمولة:"
                        summaryLabel="التكلفة المطلوب سدادها"
                      />

                      {numInstapayAmt > 0 && instapayBuyCostCalc.spreadProfit > 0 && (
                        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          ✓ ربح شراء إنستاباي (يُضاف للأرباح فوراً): +{formatCurrency(instapayBuyCostCalc.spreadProfit)}
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* RESIZABLE DIVIDER HANDLE (Exact SalesView Split Drag) */}
          <div
            role="separator"
            aria-orientation="vertical"
            title="اسحب لتغيير عرض الفاتورة • اضغط مرتين للوضع الافتراضي"
            onMouseDown={startResizeSplit}
            onTouchStart={startResizeSplit}
            onDoubleClick={resetSplitWidth}
            className="hidden lg:flex w-3.5 self-stretch items-center justify-center cursor-col-resize group select-none shrink-0 z-10"
          >
            <div
              className={`w-1 h-16 rounded-full transition-colors ${
                isResizingSplit ? 'bg-red-500 h-24' : 'bg-slate-200 dark:bg-slate-700 group-hover:bg-red-400'
              }`}
            />
          </div>

          {/* LEFT PANEL: Fixed Full-Height Side Purchase Invoice */}
          <div
            ref={invoiceSectionRef}
            className="w-full lg:w-[calc(var(--purchase-invoice-w)-14px)] min-w-0 lg:h-full lg:sticky lg:top-4"
          >
            <form
              onSubmit={handleSubmit}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden lg:h-full flex flex-col"
            >
              {/* Side Invoice Header */}
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-50/70 dark:bg-slate-900">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight truncate">
                      فاتورة المشتريات الحالية
                    </h2>
                    <input
                      type="text"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                      className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 bg-transparent focus:outline-none focus:text-red-600 w-32"
                      title="رقم الفاتورة / المرجع"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => resetPurchaseComposer(purchaseType)}
                  title="تفريغ الفاتورة"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-2.5 space-y-2 lg:flex-1 lg:min-h-0 flex flex-col">
                {/* 1. Supplier / Source Inputs */}
                <div className="space-y-1.5 pb-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <div className="flex items-center gap-1 min-w-0">
                      <div className="relative flex-1 min-w-0">
                        <input
                          type="text"
                          list="pv-suppliers-datalist"
                          value={supplierName}
                          readOnly={isBalanceTopUp && liquiditySourceType === 'registered_client'}
                          onChange={(e) => {
                            if (isBalanceTopUp && liquiditySourceType === 'registered_client') return;
                            setSupplierName(e.target.value);
                            if (selectedSupplierId) setSelectedSupplierId('');
                          }}
                          placeholder={
                            isBalanceTopUp && liquiditySourceType === 'walkin_client'
                              ? 'عميل غير مسجل (اختياري)'
                              : 'اسم المورد / الموزع *'
                          }
                          className={`w-full h-8 px-2.5 rounded-lg border text-xs font-bold focus:outline-none ${
                            isBalanceTopUp && liquiditySourceType === 'registered_client'
                              ? 'bg-slate-100 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:border-red-500'
                          }`}
                        />
                        <datalist id="pv-suppliers-datalist">
                          {uniqueSuppliers.map((s, idx) => <option key={idx} value={s} />)}
                        </datalist>
                      </div>
                      {suppliers.length > 0 && !(isBalanceTopUp && liquiditySourceType !== 'supplier') && (
                        <Popover
                          variant="menu"
                          size="md"
                          placement="bottom-start"
                          className="p-2.5 w-80 max-w-[calc(100vw-2rem)] max-h-[min(70vh,24rem)] overflow-y-auto"
                          trigger={({ triggerProps, isOpen }) => (
                            <button
                              type="button"
                              {...triggerProps}
                              title={`اختيار من جميع الموردين المسجلين (${suppliers.length})`}
                              className={`h-8 px-2 rounded-lg border text-[10px] font-black inline-flex items-center gap-1 shrink-0 transition-colors ${
                                selectedSupplierId
                                  ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-blue-400'
                              }`}
                            >
                              <Building2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="font-mono">{suppliers.length}</span>
                              <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                            </button>
                          )}
                        >
                          {({ close }) => (
                            <div dir="rtl">
                              <SearchableSupplierSelect
                                suppliers={suppliers}
                                selectedSupplierId={selectedSupplierId}
                                allowClear
                                clearLabel="-- أو كتابة اسم مورد / موزع آخر يدوياً --"
                                onSelectSupplier={(sid) => {
                                  setSelectedSupplierId(sid);
                                  const sup = suppliers.find((s) => s.id === sid) || null;
                                  if (sup) {
                                    setSupplierName(sup.name || '');
                                    setSupplierPhone(sup.phone || sup.whatsappPhone || '');
                                    if (isBalanceTopUp) {
                                      setPaymentMethod('credit');
                                      const supComm = resolveSupplierPurchaseCommission(sup, purchaseType);
                                      if (purchaseType === 'cash_liquidity') cashCommission.reset(supComm.mode, supComm.factor);
                                      else if (isInstantLiquidity) instantCommission.reset(supComm.mode, supComm.factor);
                                      else if (isInstapayLiquidity) instapayBuyCommission.reset(supComm.mode, supComm.factor);
                                    }
                                  }
                                  close();
                                }}
                              />
                            </div>
                          )}
                        </Popover>
                      )}
                    </div>
                    <input
                      type="tel"
                      dir="ltr"
                      value={supplierPhone}
                      onChange={(e) => setSupplierPhone(e.target.value)}
                      placeholder="هاتف المورد / العميل (اختياري)"
                      className="w-full h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold font-mono text-slate-900 dark:text-white text-right focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>

                {/* 2. Scrollable Invoice Items Summary */}
                <div className="lg:flex-1 lg:min-h-0 overflow-y-auto space-y-1.5 pr-0.5 max-h-[260px] lg:max-h-none">
                  {purchaseType === 'inventory_goods' ? (
                    items.map((it, idx) => {
                      const qty = getPurchaseItemTotalQuantity(it);
                      const cost = Number(it.unitCost) || 0;
                      const lineTotal = qty * cost;
                      const vars = getPurchaseItemVariants(it).filter((v) => (Number(v.quantity) || 0) > 0 && (v.color || '').trim());
                      const isExp = Boolean(expandedItemIds[it.id]);
                      return (
                        <div
                          key={it.id}
                          onClick={() => setExpandedItemIds({ [it.id]: true })}
                          className={`p-2 rounded-xl border cursor-pointer transition-colors ${
                            isExp
                              ? 'bg-red-50/50 dark:bg-red-950/20 border-red-200 dark:border-red-900/60'
                              : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <span className="text-xs font-black text-slate-900 dark:text-white block truncate">
                                {idx + 1}. {it.name.trim() || 'صنف غير مسمى'}
                              </span>
                              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                {qty} قطعة × {formatCurrency(cost)}
                                {vars.length > 0 ? ` • ${vars.map((v) => `${v.color}(${v.quantity})`).join('، ')}` : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-xs font-black font-mono text-red-600 dark:text-red-400">
                                {formatCurrency(lineTotal)}
                              </span>
                              {items.length > 1 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemoveItem(it.id);
                                  }}
                                  className="p-0.5 text-slate-400 hover:text-rose-600"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between font-black text-slate-900 dark:text-white">
                        <span>
                          {purchaseType === 'cash_liquidity'
                            ? 'شراء رصيد فودافون كاش'
                            : isInstantLiquidity
                            ? `شراء رصيد ${INSTANT_PROVIDERS[instantProvider]?.label || 'فوري / أوباي'}`
                            : 'شراء رصيد إنستاباي'}
                        </span>
                        <span className="font-mono text-emerald-600">
                          {formatCurrency(
                            purchaseType === 'cash_liquidity'
                              ? Number(purchasedCashAmount) || 0
                              : isInstantLiquidity
                              ? Number(purchasedInstantAmount) || 0
                              : Number(purchasedInstapayAmount) || 0
                          )}
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {purchaseType === 'cash_liquidity'
                          ? `الخط المستهدف: ${targetLiquidityWalletObj ? `${targetLiquidityWalletObj.label} (${targetLiquidityWalletObj.phoneNumber})` : '—'}`
                          : isInstantLiquidity
                          ? `الحساب المستهدف: ${instantBalanceAccounts.find((a) => a.id === targetInstantAccountId)?.label || instantBalanceAccounts.find((a) => a.id === targetInstantAccountId)?.phoneNumber || '—'}`
                          : `الحساب المستهدف: ${instapayAccounts.find((a) => a.id === targetInstapayAccountId)?.accountName || 'إجمالي إنستاباي'}`}
                      </p>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-700 font-bold">
                        <span className="text-slate-600 dark:text-slate-300">التكلفة المطلوبة:</span>
                        <span className="font-mono font-black text-red-600">{formatCurrency(totalInvoiceAmount)}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Sticky Bottom Footer: Payment Methods, Date, Notes, Totals & Submit */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2 shrink-0">
                  {/* Payment Method Pills (Honoring exact Purchases Rules) */}
                  {(() => {
                    const canPayViaInstapayMethod = !isInstapayLiquidity;
                    return (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPaymentMethod('cash')}
                            className={`flex-1 min-w-fit px-2 py-1 rounded-lg border text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                              paymentMethod === 'cash'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <DollarSign className="w-3 h-3" />
                            <span>الدرج</span>
                          </button>

                          {canPayViaInstapayMethod && (
                            <button
                              type="button"
                              onClick={() => setPaymentMethod('instapay')}
                              className={`flex-1 min-w-fit px-2 py-1 rounded-lg border text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                                paymentMethod === 'instapay'
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <Smartphone className="w-3 h-3" />
                              <span>إنستاباي</span>
                            </button>
                          )}

                          {!isCashWalkin && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPaymentMethod('bank')}
                                className={`flex-1 min-w-fit px-2 py-1 rounded-lg border text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                                  paymentMethod === 'bank'
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <Landmark className="w-3 h-3" />
                                <span>بنكي</span>
                              </button>

                              {purchaseType !== 'cash_liquidity' && (
                                <button
                                  type="button"
                                  onClick={() => setPaymentMethod('wallet')}
                                  className={`flex-1 min-w-fit px-2 py-1 rounded-lg border text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                                    paymentMethod === 'wallet'
                                      ? 'bg-rose-600 text-white border-rose-600'
                                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <Wallet className="w-3 h-3" />
                                  <span>فودافون كاش</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setPaymentMethod('partial')}
                                className={`flex-1 min-w-fit px-2 py-1 rounded-lg border text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                                  paymentMethod === 'partial'
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <Layers className="w-3 h-3" />
                                <span>جزئي</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setPaymentMethod('credit')}
                                className={`flex-1 min-w-fit px-2 py-1 rounded-lg border text-[11px] font-black transition-all flex items-center justify-center gap-1 ${
                                  paymentMethod === 'credit'
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                <span>آجل</span>
                              </button>
                            </>
                          )}
                        </div>

                        {/* Partial Sub-panel */}
                        {paymentMethod === 'partial' && (
                          <div className="p-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 space-y-1.5">
                            <div className="grid grid-cols-2 gap-1.5">
                              <div className="flex items-center gap-1">
                                <NumericInput
                                  value={customPaidAmount}
                                  onChange={(e) => setCustomPaidAmount(e.target.value)}
                                  placeholder="المدفوع..."
                                  className="w-full px-2 py-1 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                                />
                                <button
                                  type="button"
                                  onClick={() => setCustomPaidAmount(String(Math.round(totalInvoiceAmount / 2)))}
                                  className="px-1.5 py-1 text-[10px] font-black bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shrink-0"
                                >
                                  50%
                                </button>
                              </div>
                              <select
                                value={selectedPaidChannel}
                                onChange={(e) => setSelectedPaidChannel(e.target.value)}
                                className="w-full px-2 py-1 text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
                              >
                                <option value="drawerCash">كاش الدرج</option>
                                {!isInstapayLiquidity && <option value="instapay">إنستاباي</option>}
                                <option value="bankAccounts">حساب بنكي</option>
                                {purchaseType !== 'cash_liquidity' && <option value="vodafoneCash">فودافون كاش</option>}
                              </select>
                            </div>
                          </div>
                        )}

                        {/* InstaPay Source Picker */}
                        {isPayingViaInstapay && (
                          <div className="p-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 space-y-1.5">
                            {(() => {
                              const sourceInstapayList = isInstapayLiquidity
                                ? instapayAccounts.filter((a) => a.id !== targetInstapayAccountId)
                                : instapayAccounts;
                              return sourceInstapayList.length > 0 ? (
                                <select
                                  value={selectedInstapayAccountId}
                                  onChange={(e) => setSelectedInstapayAccountId(e.target.value)}
                                  className="w-full px-2 py-1 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-lg"
                                >
                                  {sourceInstapayList.map((acc) => (
                                    <option key={acc.id} value={acc.id}>
                                      {acc.accountName} ({formatCurrency(acc.balance || 0)})
                                    </option>
                                  ))}
                                </select>
                              ) : null;
                            })()}
                            {isBalanceTopUp && (
                              <InstapayFeeControl
                                amount={finalPaidAmount}
                                ratePerThousand={instapayFeeRate}
                                onChangeRate={setInstapayFeeRate}
                                className="bg-white/80 dark:bg-slate-900/70"
                              />
                            )}
                          </div>
                        )}

                        {/* Shop Wallet Source Picker */}
                        {isPayingViaWallet && (
                          <div className="p-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 space-y-1.5">
                            <select
                              value={selectedWalletId}
                              onChange={(e) => setSelectedWalletId(e.target.value)}
                              className="w-full px-2 py-1 text-xs font-bold bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg"
                            >
                              {shopWallets.map((w) => {
                                const stats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                                return (
                                  <option key={w.id} value={w.id}>
                                    {w.label} ({formatCurrency(w.balance || 0)} | متاح اليوم: {formatCurrency(stats.availableToTransfer)})
                                  </option>
                                );
                              })}
                            </select>
                            <ClientCommissionControl
                              compact={false}
                              allowNone
                              baseAmount={finalPaidAmount}
                              commission={walletPayCommission}
                              summaryLabel="المخصوم من الخط"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Date & Notes */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                    <input
                      type="datetime-local"
                      value={date}
                      onChange={(e) => {
                        setIsCustomDateManual(true);
                        setDate(e.target.value);
                      }}
                      className="sm:col-span-6 w-full h-8 px-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-mono font-bold text-slate-900 dark:text-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="ملاحظات (اختياري)..."
                      className="sm:col-span-6 w-full h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>

                  {/* Totals Card */}
                  <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                    <div className="flex items-center justify-between text-xs font-black">
                      <span className="text-slate-700 dark:text-slate-200">إجمالي الفاتورة</span>
                      <span className="font-mono text-sm text-red-600 dark:text-red-400">
                        {formatCurrency(totalInvoiceAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold pt-1 border-t border-slate-200/70 dark:border-slate-700">
                      <span className="text-emerald-700 dark:text-emerald-400">
                        المدفوع: <span className="font-mono font-black">{formatCurrency(effectiveRequiredSourceAmount)}</span>
                      </span>
                      <span className={remainingDebt > 0 ? 'text-amber-600 dark:text-amber-400 font-black' : 'text-slate-400'}>
                        {remainingDebt > 0
                          ? `${isBalanceTopUp && liquiditySourceType === 'registered_client' ? 'لحساب العميل' : 'المتبقي'}: ${formatCurrency(remainingDebt)}`
                          : 'خالص'}
                      </span>
                    </div>
                  </div>

                  {/* Insufficient / Limit Alert */}
                  {isPurchaseBlocked && (
                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-[11px] font-bold flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                      <span>
                        {isPurchaseInsufficient
                          ? `رصيد ${purchaseSourceLabel} (${formatCurrency(purchaseSourceAvailable)}) أقل من المطلوب (${formatCurrency(effectiveRequiredSourceAmount)})`
                          : isPurchaseDailyExceeded
                          ? `المتبقي من الحد اليومي للخط (${formatCurrency(chosenWalletStats?.remainingDailyTransfer || 0)}) غير كافٍ`
                          : `الليميت الشهري المتبقي (${formatCurrency(chosenWalletStats?.remainingLimit || 0)}) غير كافٍ`}
                      </span>
                    </div>
                  )}

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={isPurchaseBlocked}
                    className="w-full py-2 px-3 rounded-xl disabled:opacity-40 bg-red-600 hover:bg-red-700 text-white font-black text-xs shadow-xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {purchaseType === 'cash_liquidity'
                        ? 'تأكيد شراء وشحن رصيد الكاش'
                        : isInstantLiquidity
                        ? `تأكيد شراء رصيد ${INSTANT_PROVIDERS[instantProvider]?.label || 'فوري / أوباي'}`
                        : isInstapayLiquidity
                        ? 'تأكيد شراء وشحن رصيد إنستاباي'
                        : 'تأكيد وحفظ فاتورة المشتريات'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================
          PURCHASES HISTORY & FILTERS PAGE (سجل المشتريات)
         ============================================================ */}
      {activeView === 'history' && (
        <div className="space-y-3">
          {/* Type Pills & Search / Status Filter Bar */}
          <div className="bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2.5">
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

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-2 lg:col-span-6 relative">
                <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="بحث باسم المورد، رقم الفاتورة، أو الصنف..."
                  className="w-full pl-8 pr-9 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setCurrentPage(1);
                    }}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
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

              <div className="lg:col-span-3 flex items-center justify-between lg:justify-end gap-2">
                <span className="text-[11px] font-bold text-slate-500">
                  {filteredPurchases.length} فاتورة
                </span>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40"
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
                  >
                    <TableIcon className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('cards')}
                    className={`p-1.5 rounded-md transition-colors ${
                      viewMode === 'cards' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {filteredPurchases.length === 0 ? (
            <div className="p-10 text-center bg-white dark:bg-slate-900 rounded-2xl border border-dashed border-slate-300 dark:border-slate-800 space-y-2.5">
              <ShoppingBag className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600" />
              <h3 className="text-sm sm:text-base font-black text-slate-700 dark:text-slate-300">
                {hasActiveFilters ? 'لا توجد فواتير مطابقة لخيارات البحث' : 'لا توجد مشتريات أو مصروفات مسجلة بعد'}
              </h3>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-black"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>عرض كل الفواتير</span>
                </button>
              )}
            </div>
          ) : viewMode === 'table' ? (
            <>
              <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
                {paginatedPurchases.map(renderPurchaseCard)}
              </div>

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
                          <tr key={purchase.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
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
                                <span
                                  className={`inline-block font-mono font-black px-2.5 py-0.5 rounded-lg ${
                                    isClientCredited
                                      ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40'
                                      : 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40'
                                  }`}
                                  dir="ltr"
                                >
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
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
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
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
