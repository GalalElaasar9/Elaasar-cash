import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { 
  formatCurrency, 
  cleanEgyptianPhone, 
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  calculateWalletStats,
  formatPhoneLtr,
  calculateMultiplierCommission
} from '../utils/formatters';
import { 
  Package, 
  X, 
  Plus, 
  Trash2, 
  ShoppingBag, 
  Zap, 
  CreditCard, 
  Wallet, 
  Clock, 
  CheckCircle2, 
  AlertCircle,
  Building2,
  Phone,
  MessageSquare,
  FileText,
  DollarSign,
  Layers,
  ChevronDown,
  ArrowRight,
  Coins,
  Smartphone,
  Landmark,
  ShieldCheck,
  Percent,
  Edit2,
  Minus,
  Palette,
  Upload,
  Image as ImageIcon,
  Star,
  Link,
  AlertTriangle,
  Users
} from 'lucide-react';
import InstantMasterPicker, { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import {
  INSTANT_PROVIDERS,
  getInstantTypeLabel,
  DEFAULT_INSTANT_PURCHASE_COMMISSION_FACTOR,
  calculateInstantLiquidityCost,
  calculateBalancePurchaseCost
} from '../utils/instantBalance';
import { ClientCommissionControl, useClientCommission, InstapayFeeControl, calculateInstapayFee } from './CommissionControl';
import SearchableSupplierSelect from './SearchableSupplierSelect';
import SearchableClientSelect from './SearchableClientSelect';
import NumericInput from './NumericInput';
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
  PHONE_MODELS_BY_BRAND,
  ACCESSORY_BRANDS,
  STORAGE_PRESETS
} from './AddProductModal';

const GOODS_CATEGORIES = [
  { id: 'phones', label: 'أجهزة هواتف ذكية' },
  { id: 'accessories', label: 'إكسسوارات عامة' },
  { id: 'chargers', label: 'شواحن وكابلات' },
  { id: 'earphones', label: 'سماعات وإيربودز' },
  { id: 'cases', label: 'جرابات وكفرات' },
  { id: 'screen_protectors', label: 'اسكرينات حماية' },
  { id: 'powerbanks', label: 'باور بانك وبطاريات' },
  { id: 'memory', label: 'فلاشات وكروت ميموري' },
  { id: 'services', label: 'خطوط وكروت شحن' },
];

const EXPENSE_CATEGORIES = [
  { id: 'electricity', label: 'كهرباء ومرافق عامة' },
  { id: 'rent', label: 'إيجار المحل' },
  { id: 'maintenance', label: 'صيانة وتجهيزات' },
  { id: 'hospitality', label: 'بوفيه ومشروبات وضيافة' },
  { id: 'printing', label: 'أكياس ومطبوعات ودعاية' },
  { id: 'salaries', label: 'رواتب وعمالة ومكافآت' },
  { id: 'transport', label: 'شحن ونقل وبضاعة' },
  { id: 'internet', label: 'إنترنت واشتراكات هاتف' },
  { id: 'other', label: 'نثريات ومصروفات أخرى' },
];

function createGoodsPurchaseItem(id, cat = 'accessories', overrides = {}) {
  const isPhone = cat === 'phones';
  const defaultBrand = isPhone ? 'سامسونج (Samsung)' : '';
  return {
    id,
    productId: '',
    name: '',
    category: cat,
    brand: defaultBrand,
    storage: isPhone ? '128GB / 8GB RAM' : '',
    isCustomCategory: false,
    isCustomBrand: false,
    isCustomModel: !isPhone,
    minStockAlert: 5,
    images: [],
    color: '',
    quantity: 1,
    variants: [createDefaultVariantRow()],
    unitCost: '',
    suggestedSalePrice: '',
    ...overrides
  };
}

export default function AddPurchaseModal() {
  const { 
    activeModal, 
    setActiveModal, 
    modalData, 
    inventory, 
    shopWallets = [], 
    instapayAccounts = [],
    instantBalanceAccounts = [],
    treasury = {},
    transactions,
    clients = [],
    suppliers = [],
    addPurchase, 
    updateShopWallet,
    hasPermission,
    uniqueSuppliers,
    askConfirm,
    showToast 
  } = useCash();

  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);

  // Tab: 'inventory_goods' (بضاعة ومخزون) vs 'cash_liquidity' (شراء رصيد فودافون كاش) vs 'instant_liquidity' (أوباي/مصاري/فوري) vs 'general_expense' (مصروفات عامة)
  const [purchaseType, setPurchaseType] = useState('inventory_goods');

  // Common Header State
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [date, setDate] = useState(() => {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  });
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [notes, setNotes] = useState('');

  // Goods Specific State
  const [goodsFocus, setGoodsFocus] = useState('accessories'); // 'phones' | 'accessories'
  const [updateInventory, setUpdateInventory] = useState(true);
  const [items, setItems] = useState(() => [
    createGoodsPurchaseItem(`item-${Date.now()}-1`, 'accessories')
  ]);
  const [expandedItemIds, setExpandedItemIds] = useState({});
  const [imagePanelState, setImagePanelState] = useState({});

  // Cash & Instant Liquidity Specific State (شراء رصيد فودافون كاش + أوباي/مصاري/فوري)
  const [liquiditySourceType, setLiquiditySourceType] = useState('supplier'); // 'supplier' | 'registered_client' | 'walkin_client'
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [targetWalletId, setTargetWalletId] = useState('');
  const [isEditingShopLine, setIsEditingShopLine] = useState(false);
  const [editShopPhone, setEditShopPhone] = useState('');
  const [editShopLabel, setEditShopLabel] = useState('');
  const [purchasedCashAmount, setPurchasedCashAmount] = useState('');
  const [cashCostAmount, setCashCostAmount] = useState('');
  const [isCustomCost, setIsCustomCost] = useState(false);
  const [applyVodafoneDiscount, setApplyVodafoneDiscount] = useState(false); // Commission control handles × 0.99 default
  const [instapayFeeRate, setInstapayFeeRate] = useState('5'); // 5 / 1000 default
  // Commission for cash_liquidity (default ×0.99 deduct), instant_liquidity (default none ×1.001, no deduct) & instapay_liquidity (default none ×0.99 for supplier/registered_client)
  const cashCommission = useClientCommission('deduct', '0.99');
  const [instantProvider, setInstantProvider] = useState('obay'); // 'obay' | 'masary' | 'fawry'
  const [targetInstantAccountId, setTargetInstantAccountId] = useState('');
  const [targetFawryBalanceType, setTargetFawryBalanceType] = useState('main'); // 'main' | 'card_air'
  const [purchasedInstantAmount, setPurchasedInstantAmount] = useState('');
  const instantCommission = useClientCommission('none', '1.001', { allowDeduct: false });
  const [targetInstapayAccountId, setTargetInstapayAccountId] = useState('');
  const [purchasedInstapayAmount, setPurchasedInstapayAmount] = useState('');
  const instapayBuyCommission = useClientCommission('none', '0.99');
  const walletPayCommission = useClientCommission('none', '0.995');

  // General Expense Specific State
  const [expenseCategory, setExpenseCategory] = useState('other');
  const [expenseStatement, setExpenseStatement] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');

  // Payment Options
  // 'cash' (كاش الدرج) | 'instapay' (إنستاباي) | 'bank' (حساب بنكي) | 'wallet' (محفظة كاش للمحل) | 'credit' (آجل بالكامل) | 'partial' (سداد جزئي)
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [selectedWalletId, setSelectedWalletId] = useState('');
  const [selectedInstapayAccountId, setSelectedInstapayAccountId] = useState('');
  const [selectedInstantAccountId, setSelectedInstantAccountId] = useState('');
  const [selectedPaidChannel, setSelectedPaidChannel] = useState('drawerCash');
  const [customPaidAmount, setCustomPaidAmount] = useState('');

  const isOpen =
    activeModal === 'addPurchase' ||
    activeModal === 'addExpense' ||
    activeModal === 'addCashLiquidity' ||
    activeModal === 'addInstantLiquidity' ||
    activeModal === 'addInstapayLiquidity';

  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: () => setActiveModal(null),
  });

  // Initialize or reset when opening
  useEffect(() => {
    if (isOpen) {
      submitLockRef.current = false;

      let defaultType = 'inventory_goods';
      if (activeModal === 'addExpense') defaultType = 'general_expense';
      else if (activeModal === 'addCashLiquidity' || modalData?.type === 'cash_liquidity') defaultType = 'cash_liquidity';
      else if (activeModal === 'addInstantLiquidity' || modalData?.type === 'instant_liquidity') defaultType = 'instant_liquidity';
      else if (activeModal === 'addInstapayLiquidity' || modalData?.type === 'instapay_liquidity') defaultType = 'instapay_liquidity';
      else if (modalData?.type) defaultType = modalData.type;

      setPurchaseType(defaultType);

      const d = new Date();
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      setDate(`${yyyy}-${mm}-${dd}T${hh}:${min}`);

      let prefix = 'PUR';
      if (defaultType === 'general_expense') prefix = 'EXP';
      if (defaultType === 'cash_liquidity') prefix = 'CASH';
      if (defaultType === 'instant_liquidity') prefix = 'INST';
      if (defaultType === 'instapay_liquidity') prefix = 'INSTA';
      setInvoiceNumber(`${prefix}-${yyyy}-${Math.floor(100 + Math.random() * 900)}`);

      const initProv =
        modalData?.instantProvider ||
        (['obay', 'masary', 'fawry'].find(pid => instantBalanceAccounts.some(a => a.provider === pid))) ||
        'obay';
      setInstantProvider(initProv);
      const firstInitInst = instantBalanceAccounts.find(a => a.provider === initProv) || null;
      setTargetInstantAccountId(modalData?.targetInstantAccountId || firstInitInst?.id || '');
      setTargetFawryBalanceType('main');
      setPurchasedInstantAmount(defaultType === 'instant_liquidity' && modalData?.amount ? String(modalData.amount) : '');
      instantCommission.reset('none', '1.001');

      const defaultInstaAccId = modalData?.targetInstapayAccountId || instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '';
      setTargetInstapayAccountId(defaultInstaAccId);
      setPurchasedInstapayAmount(defaultType === 'instapay_liquidity' && modalData?.amount ? String(modalData.amount) : '');
      instapayBuyCommission.reset('none', '0.99');

      setSupplierName(
        modalData?.supplierName ||
        (defaultType === 'cash_liquidity'
          ? 'موزع فودافون كاش المعتمد'
          : defaultType === 'instant_liquidity'
          ? `موزع ${INSTANT_PROVIDERS[initProv]?.label || 'أوباي / مصاري / فوري'}`
          : defaultType === 'instapay_liquidity'
          ? 'موزع إنستاباي'
          : '')
      );
      setSupplierPhone(modalData?.supplierPhone || '');
      setNotes('');
      setUpdateInventory(true);

      const initVariants = resolveInitialItemVariants(
        modalData?.product,
        modalData?.color || '',
        modalData?.quantity || 1
      );
      const initTotalQty = initVariants.reduce((s, v) => s + (Number(v.quantity) || 0), 0);
      const initItemId = `item-${Date.now()}-1`;
      const defaultCat = modalData?.product?.category || modalData?.defaultCategory || 'accessories';
      const initIsPhone = defaultCat === 'phones';
      const defaultBrand = modalData?.product?.brand || (initIsPhone ? 'سامسونج (Samsung)' : '');
      const defaultStorage = modalData?.product?.storage || (initIsPhone ? '128GB / 8GB RAM' : '');
      const knownBrands = initIsPhone ? Object.keys(PHONE_MODELS_BY_BRAND) : ACCESSORY_BRANDS;
      const brandModels = PHONE_MODELS_BY_BRAND[defaultBrand] || [];
      const initName = modalData?.product?.name || '';
      setGoodsFocus(initIsPhone ? 'phones' : 'accessories');
      setImagePanelState({});
      setItems([
        createGoodsPurchaseItem(initItemId, defaultCat, {
          productId: modalData?.product?.id || '',
          name: initName,
          brand: defaultBrand,
          storage: defaultStorage,
          isCustomBrand: Boolean(defaultBrand && !knownBrands.includes(defaultBrand)),
          isCustomModel: !initIsPhone || Boolean(initName && !brandModels.includes(initName)) || brandModels.length === 0,
          minStockAlert: modalData?.product?.minStockAlert ?? 5,
          images: Array.isArray(modalData?.product?.images) ? modalData.product.images : [],
          color: initVariants[0]?.color || modalData?.color || '',
          quantity: initTotalQty,
          variants: initVariants,
          unitCost: modalData?.product?.costPrice || '',
          suggestedSalePrice: modalData?.product?.salePrice || ''
        })
      ]);
      setExpandedItemIds({ [initItemId]: true });

      // Cash liquidity reset
      setLiquiditySourceType('supplier');
      setSelectedSupplierId('');
      setSelectedClientId('');
      setTargetWalletId(modalData?.targetWalletId || shopWallets?.[0]?.id || '');
      const initAmt = modalData?.amount ? String(modalData.amount) : '';
      setPurchasedCashAmount(initAmt);
      setApplyVodafoneDiscount(false);
      setCashCostAmount(initAmt);
      setIsCustomCost(false);
      setInstapayFeeRate('5');

      const isBalanceDefault =
        defaultType === 'cash_liquidity' ||
        defaultType === 'instant_liquidity' ||
        defaultType === 'instapay_liquidity';

      setExpenseCategory('other');
      setExpenseStatement('');
      setExpenseAmount('');
      setPaymentMethod(isBalanceDefault ? 'credit' : 'cash');
      setSelectedPaidChannel('drawerCash');
      setSelectedWalletId(shopWallets?.[0]?.id || '');
      setSelectedInstapayAccountId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
      setSelectedInstantAccountId('');
      setCustomPaidAmount('');
      cashCommission.reset('deduct', '0.99');
      walletPayCommission.reset('none', '0.995');
    }
  }, [isOpen, activeModal, modalData, shopWallets, instapayAccounts]);

  // Update invoice number prefix on tab switch if it wasn't manually customized
  const handleSwitchTab = (newType) => {
    setPurchaseType(newType);
    let prefix = 'PUR';
    if (newType === 'general_expense') prefix = 'EXP';
    if (newType === 'cash_liquidity') prefix = 'CASH';
    if (newType === 'instant_liquidity') prefix = 'INST';
    if (newType === 'instapay_liquidity') prefix = 'INSTA';

    const yyyy = new Date().getFullYear();
    setInvoiceNumber(`${prefix}-${yyyy}-${Math.floor(100 + Math.random() * 900)}`);

    if (newType === 'cash_liquidity') {
      if (liquiditySourceType === 'walkin_client') {
        if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل داخل المحل' || supplierName === 'عميل خارج المحل') {
          setSupplierName('عميل غير مسجل');
        }
      } else if (liquiditySourceType === 'registered_client') {
        const curClient = clients.find(c => c.id === selectedClientId);
        if (curClient) {
          setSupplierName(curClient.name || '');
        } else if (supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل' || supplierName === 'عميل خارج المحل' || supplierName === 'عميل داخل المحل') {
          setSupplierName('');
        }
      } else if (!supplierName.trim() || supplierName.startsWith('موزع ')) {
        setSupplierName('موزع فودافون كاش المعتمد');
      }
      if (paymentMethod === 'wallet') setPaymentMethod('cash');
      if (selectedPaidChannel === 'vodafoneCash') setSelectedPaidChannel('drawerCash');
      if (liquiditySourceType === 'supplier' || liquiditySourceType === 'registered_client') {
        setPaymentMethod('credit');
      } else if (liquiditySourceType === 'walkin_client' && paymentMethod !== 'cash' && paymentMethod !== 'instapay') {
        setPaymentMethod('cash');
      }
    } else if (newType === 'instant_liquidity') {
      const provLabel = INSTANT_PROVIDERS[instantProvider]?.label || 'أوباي / مصاري / فوري';
      setLiquiditySourceType('supplier');
      setSelectedClientId('');
      setPaymentMethod('credit');
      if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل داخل المحل' || supplierName === 'عميل خارج المحل' || supplierName === 'عميل غير مسجل') {
        setSupplierName(`موزع ${provLabel}`);
      }
      const hasCurr = instantBalanceAccounts.some(a => a.id === targetInstantAccountId && a.provider === instantProvider);
      if (!hasCurr) {
        const firstAcc = instantBalanceAccounts.find(a => a.provider === instantProvider);
        setTargetInstantAccountId(firstAcc?.id || '');
      }
    } else if (newType === 'instapay_liquidity') {
      if (liquiditySourceType === 'walkin_client') {
        if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل داخل المحل' || supplierName === 'عميل خارج المحل') {
          setSupplierName('عميل غير مسجل');
        }
      } else if (liquiditySourceType === 'registered_client') {
        const curClient = clients.find(c => c.id === selectedClientId);
        if (curClient) {
          setSupplierName(curClient.name || '');
        } else if (supplierName.startsWith('موزع ') || supplierName === 'عميل غير مسجل' || supplierName === 'عميل خارج المحل' || supplierName === 'عميل داخل المحل') {
          setSupplierName('');
        }
      } else if (!supplierName.trim() || supplierName.startsWith('موزع ')) {
        setSupplierName('موزع إنستاباي');
      }
      const resolvedTargetInstaId = targetInstapayAccountId || instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '';
      if (!targetInstapayAccountId && resolvedTargetInstaId) {
        setTargetInstapayAccountId(resolvedTargetInstaId);
      }
      if (selectedPaidChannel === 'instapay') {
        setSelectedPaidChannel('drawerCash');
      }
      if (liquiditySourceType === 'supplier' || liquiditySourceType === 'registered_client') {
        setPaymentMethod('credit');
        instapayBuyCommission.reset('none', '0.99');
      } else {
        setPaymentMethod('cash');
        instapayBuyCommission.reset('deduct', '0.99');
      }
    } else {
      setPaymentMethod('cash');
    }
  };

  // Calculate live total
  const calculatedGoodsTotal = items.reduce((sum, item) => {
    const q = getPurchaseItemTotalQuantity(item);
    const c = Number(item.unitCost) || 0;
    return sum + (q * c);
  }, 0);

  // Commission calculation for cash_liquidity purchases (unified multiplier control)
  const rawCashCost = purchaseType === 'cash_liquidity' ? (Number(cashCostAmount) || Number(purchasedCashAmount) || 0) : 0;
  const cashCommCalc = purchaseType === 'cash_liquidity'
    ? calculateMultiplierCommission(rawCashCost, cashCommission.mode, cashCommission.factor)
    : { finalAmount: 0, commissionAmount: 0, effectiveMode: 'none' };
  const cashCommissionAmt = purchaseType === 'cash_liquidity' && cashCommission.mode !== 'none'
    ? cashCommCalc.commissionAmount
    : 0;
  const effectiveCashCostAmount = purchaseType === 'cash_liquidity'
    ? (cashCommission.mode === 'none' ? rawCashCost : cashCommCalc.finalAmount)
    : 0;

  // Commission calculation for instant_liquidity (default ×0.999) and instapay_liquidity (editable commission)
  const isInstantLiquidity = purchaseType === 'instant_liquidity';
  const isInstapayLiquidity = purchaseType === 'instapay_liquidity';
  const isBalanceTopUp = purchaseType === 'cash_liquidity' || isInstantLiquidity || isInstapayLiquidity;
  const instantCostCalc = isInstantLiquidity
    ? calculateInstantLiquidityCost(purchasedInstantAmount, instantCommission.mode, instantCommission.factor)
    : { receivedBalance: 0, totalCost: 0, commissionAmount: 0, effectiveMode: 'deduct', factorNum: 0.999, spreadProfit: 0 };
  const instapayBuyCostCalc = isInstapayLiquidity
    ? calculateBalancePurchaseCost(purchasedInstapayAmount, instapayBuyCommission.mode, instapayBuyCommission.factor)
    : { receivedBalance: 0, totalCost: 0, commissionAmount: 0, effectiveMode: 'none', factorNum: 1, spreadProfit: 0 };

  const totalInvoiceAmount = purchaseType === 'inventory_goods' 
    ? calculatedGoodsTotal 
    : purchaseType === 'cash_liquidity'
    ? effectiveCashCostAmount
    : isInstantLiquidity
    ? instantCostCalc.totalCost
    : isInstapayLiquidity
    ? instapayBuyCostCalc.totalCost
    : (Number(expenseAmount) || 0);

  // Calculate paid and remaining based on paymentMethod
  let finalPaidAmount = 0;
  if (paymentMethod === 'cash' || paymentMethod === 'wallet' || paymentMethod === 'instapay' || paymentMethod === 'bank' || isInstantMethodKey(paymentMethod)) {
    finalPaidAmount = totalInvoiceAmount;
  } else if (paymentMethod === 'credit') {
    finalPaidAmount = 0;
  } else if (paymentMethod === 'partial') {
    finalPaidAmount = Math.min(totalInvoiceAmount, Math.max(0, Number(customPaidAmount) || 0));
  }
  const remainingDebt = Math.max(0, totalInvoiceAmount - finalPaidAmount);

  // Determine which channel to debit in treasury
  const channelMap = {
    cash: 'drawerCash',
    wallet: 'vodafoneCash',
    instapay: 'instapay',
    bank: 'bankAccounts',
    fawry: 'instantBalance',
    obay: 'instantBalance',
    masary: 'instantBalance'
  };
  const effectivePaidChannel = paymentMethod === 'partial' 
    ? (isInstantMethodKey(selectedPaidChannel) ? 'instantBalance' : selectedPaidChannel)
    : (channelMap[paymentMethod] || 'drawerCash');

  const isCashWalkin = isBalanceTopUp && liquiditySourceType === 'walkin_client';
  const isPayingViaWallet = (paymentMethod === 'wallet' || (paymentMethod === 'partial' && selectedPaidChannel === 'vodafoneCash')) && purchaseType !== 'cash_liquidity';
  const isPayingViaInstapay = (paymentMethod === 'instapay' || (paymentMethod === 'partial' && selectedPaidChannel === 'instapay')) && !isInstapayLiquidity;
  const isPayingViaInstant = (isInstantMethodKey(paymentMethod) || (paymentMethod === 'partial' && isInstantMethodKey(selectedPaidChannel))) && !isCashWalkin;
  const chosenInstantObj = isPayingViaInstant ? instantBalanceAccounts.find(a => a.id === selectedInstantAccountId) : null;

  const instapayFeeCalc = (isBalanceTopUp && isPayingViaInstapay && finalPaidAmount > 0)
    ? calculateInstapayFee(finalPaidAmount, instapayFeeRate)
    : { feeAmount: 0, rateNum: 0, totalWithFee: finalPaidAmount };
  const totalInstapayWithFee = isPayingViaInstapay ? instapayFeeCalc.totalWithFee : finalPaidAmount;

  const walletCommCalc = isPayingViaWallet
    ? calculateMultiplierCommission(finalPaidAmount, walletPayCommission.mode, walletPayCommission.factor)
    : { finalAmount: finalPaidAmount, commissionAmount: 0, effectiveMode: 'none' };
  const effectiveWalletPaid = isPayingViaWallet && walletPayCommission.mode !== 'none'
    ? walletCommCalc.finalAmount
    : finalPaidAmount;

  // Outbound payment available balance & limit checks
  const chosenWalletObj = isPayingViaWallet ? shopWallets.find(w => w.id === selectedWalletId) : null;
  const chosenInstapayObj = isPayingViaInstapay ? instapayAccounts.find(a => a.id === selectedInstapayAccountId) : null;
  const chosenWalletStats = chosenWalletObj ? calculateWalletStats({ ...chosenWalletObj, isShopWallet: true }, transactions) : null;
  const purchaseSourceAvailable =
    finalPaidAmount <= 0
      ? Infinity
      : isPayingViaWallet
      ? (chosenWalletObj ? (Number(chosenWalletObj.balance) || 0) : (Number(treasury?.vodafoneCash) || 0))
      : isPayingViaInstapay
      ? (chosenInstapayObj ? (Number(chosenInstapayObj.balance) || 0) : (Number(treasury?.instapay) || 0))
      : isPayingViaInstant && chosenInstantObj
      ? (Number(chosenInstantObj.balance) || 0)
      : (Number(treasury?.[effectivePaidChannel]) || 0);
  const effectiveRequiredSourceAmount = isPayingViaInstapay
    ? totalInstapayWithFee
    : isPayingViaWallet
    ? effectiveWalletPaid
    : finalPaidAmount;
  const purchaseSourceLabel = isPayingViaWallet
    ? (chosenWalletObj ? `خط فودافون كاش (${chosenWalletObj.label})` : 'فودافون كاش')
    : isPayingViaInstapay
    ? (chosenInstapayObj ? `حساب إنستاباي (${chosenInstapayObj.accountName})` : 'إنستاباي')
    : isPayingViaInstant
    ? (chosenInstantObj ? `${chosenInstantObj.label || chosenInstantObj.phoneNumber}` : 'رصيد فوري / مصاري / أوباي')
    : effectivePaidChannel === 'bankAccounts'
    ? 'الحساب البنكي'
    : 'كاش الدرج';
  const targetLiquidityWalletObj = purchaseType === 'cash_liquidity' && targetWalletId
    ? shopWallets.find(w => w.id === targetWalletId)
    : null;
  const targetLiquidityStats = targetLiquidityWalletObj
    ? calculateWalletStats({ ...targetLiquidityWalletObj, isShopWallet: true }, transactions)
    : null;
  const numPurchasedCash = purchaseType === 'cash_liquidity' ? (Number(purchasedCashAmount) || 0) : 0;
  const isTargetLiquidityOverCap = Boolean(
    purchaseType === 'cash_liquidity' &&
    targetLiquidityStats &&
    numPurchasedCash > 0 &&
    (numPurchasedCash > targetLiquidityStats.remainingIncomingLimit || ((Number(targetLiquidityWalletObj?.balance) || 0) + numPurchasedCash) > (targetLiquidityStats.monthlyReceiveLimit || 200000))
  );

  const isPurchaseInsufficient = effectiveRequiredSourceAmount > 0 && effectiveRequiredSourceAmount > purchaseSourceAvailable;
  const isPurchaseDailyExceeded = Boolean(isPayingViaWallet && chosenWalletStats && finalPaidAmount > 0 && finalPaidAmount > chosenWalletStats.remainingDailyTransfer);
  const isPurchaseLimitExceeded = Boolean(isPayingViaWallet && chosenWalletStats && finalPaidAmount > 0 && (finalPaidAmount > chosenWalletStats.remainingLimit || isPurchaseDailyExceeded));
  const isPurchaseBlocked = isPurchaseInsufficient || isPurchaseLimitExceeded;

  // Handle adding an item to the invoice (auto-collapses previous items and opens the new one)
  const handleSwitchGoodsFocus = (nextFocus) => {
    setGoodsFocus(nextFocus);
    const targetCat = nextFocus === 'phones' ? 'phones' : 'accessories';
    setItems(prev => prev.map((it) => {
      if (it.productId) {
        const linkedIsPhone = it.category === 'phones';
        if ((nextFocus === 'phones' && !linkedIsPhone) || (nextFocus === 'accessories' && linkedIsPhone)) {
          return createGoodsPurchaseItem(it.id, targetCat);
        }
        return it;
      }
      const totalQty = getPurchaseItemTotalQuantity(it);
      const cleanVariantsForMode = isPhoneTarget =>
        isPhoneTarget ? it.variants : [{ color: '', hex: '#1e293b', quantity: Math.max(1, totalQty) }];
      const hasEnteredPrices = Boolean(it.unitCost || it.suggestedSalePrice);
      const isUntouched = !it.name.trim() || !hasEnteredPrices;
      if (!isUntouched) {
        if (nextFocus === 'accessories') {
          return {
            ...it,
            category: it.category === 'phones' ? 'accessories' : it.category,
            storage: '',
            images: [],
            variants: cleanVariantsForMode(false),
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
        variants: cleanVariantsForMode(isPhone),
        quantity: Math.max(1, totalQty),
        color: isPhone ? it.color : '',
        isCustomBrand: false,
        isCustomModel: !isPhone
      };
    }));
  };

  const handleAddItem = () => {
    const newItemId = `item-${Date.now()}-${items.length + 1}`;
    const defaultCat = goodsFocus === 'phones'
      ? 'phones'
      : (items[items.length - 1]?.category && items[items.length - 1].category !== 'phones'
          ? items[items.length - 1].category
          : 'accessories');
    setItems(prev => [
      ...prev,
      createGoodsPurchaseItem(newItemId, defaultCat)
    ]);
    setExpandedItemIds({ [newItemId]: true });
  };

  const toggleItemAccordion = (itemId) => {
    setExpandedItemIds(prev => {
      const hasAnyExplicit = Object.keys(prev).length > 0;
      const currentlyExpanded = prev[itemId] !== undefined
        ? Boolean(prev[itemId])
        : (!hasAnyExplicit && items[0]?.id === itemId);
      return { ...prev, [itemId]: !currentlyExpanded };
    });
  };

  // Handle updating an item
  const handleItemChange = (id, field, value) => {
    setItems(prev => prev.map(item => {
      if (item.id !== id) return item;

      // If user selected an existing product from dropdown
      if (field === 'productId') {
        const prod = inventory.find(p => p.id === value);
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
        if (value === '__custom__') {
          return {
            ...item,
            category: '',
            isCustomCategory: true
          };
        }
        const nextIsPhone = value === 'phones';
        const nextBrand = nextIsPhone
          ? (PHONE_MODELS_BY_BRAND[item.brand] ? item.brand : 'سامسونج (Samsung)')
          : (PHONE_MODELS_BY_BRAND[item.brand] ? '' : (item.brand || ''));
        return {
          ...item,
          category: value,
          brand: nextBrand,
          storage: nextIsPhone ? (item.storage || '128GB / 8GB RAM') : '',
          isCustomBrand: item.isCustomBrand,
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
            ? (String(value).includes('Apple')
                ? '128GB'
                : (!item.storage || item.storage === '128GB' ? '128GB / 8GB RAM' : item.storage))
            : item.storage;
        const models = PHONE_MODELS_BY_BRAND[value] || [];
        const keepName = !item.isCustomModel && item.category === 'phones' && !models.includes(item.name) ? '' : item.name;
        return {
          ...item,
          brand: value,
          name: keepName,
          storage: nextStorage
        };
      }

      if (field === 'minStockAlert') {
        return {
          ...item,
          minStockAlert: Math.max(1, Number(value) || 1)
        };
      }

      return { ...item, [field]: value };
    }));
  };

  // Item image handlers (matches AddProductModal compression & UX)
  const updateImagePanel = (itemId, patch) => {
    setImagePanelState(prev => ({
      ...prev,
      [itemId]: { showPanel: false, showUrl: false, urlInput: '', ...(prev[itemId] || {}), ...patch }
    }));
  };

  const handleItemImageUpload = async (itemId, e) => {
    const files = Array.from(e.target.files || []).filter(f => f.type?.startsWith('image/'));
    e.target.value = '';
    if (files.length === 0) return;

    const compressedUrls = [];
    for (const file of files) {
      try {
        const dataUrl = await compressImageFileToDataUrl(file);
        if (dataUrl) compressedUrls.push(dataUrl);
      } catch {
        // Ignore single broken file without breaking rest
      }
    }

    if (compressedUrls.length > 0) {
      setItems(prev => prev.map(it =>
        it.id === itemId
          ? { ...it, images: [...(Array.isArray(it.images) ? it.images : []), ...compressedUrls] }
          : it
      ));
      updateImagePanel(itemId, { showPanel: true });
      showToast(`تم رفع وضغط ${compressedUrls.length} صورة للمنتج بنجاح`);
    }
  };

  const handleItemAddImageUrl = (itemId) => {
    const rawUrl = (imagePanelState[itemId]?.urlInput || '').trim();
    if (!rawUrl) return;
    setItems(prev => prev.map(it =>
      it.id === itemId
        ? { ...it, images: [...(Array.isArray(it.images) ? it.images : []), rawUrl] }
        : it
    ));
    updateImagePanel(itemId, { showPanel: true, showUrl: false, urlInput: '' });
    showToast('تمت إضافة رابط الصورة بنجاح');
  };

  const handleItemSetMainImage = (itemId, idx) => {
    if (idx === 0) return;
    setItems(prev => prev.map(it => {
      if (it.id !== itemId || !Array.isArray(it.images)) return it;
      const copy = [...it.images];
      const target = copy.splice(idx, 1)[0];
      return { ...it, images: target ? [target, ...copy] : copy };
    }));
    showToast('تم تعيين الصورة كصورة رئيسية للمنتج');
  };

  const handleItemRemoveImage = (itemId, idx) => {
    setItems(prev => prev.map(it =>
      it.id === itemId
        ? { ...it, images: (it.images || []).filter((_, i) => i !== idx) }
        : it
    ));
  };

  const updateItemVariants = (itemId, updater) => {
    setItems(prev => prev.map(item => {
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
    }));
  };

  const handleAddItemVariant = (itemId) => {
    updateItemVariants(itemId, (vars) => [
      ...vars,
      createDefaultVariantRow({ hex: '#2563eb', quantity: 1 })
    ]);
  };

  const handleUpdateItemVariant = (itemId, vIdx, field, value) => {
    updateItemVariants(itemId, (vars) =>
      vars.map((v, i) =>
        i === vIdx
          ? { ...v, [field]: field === 'quantity' ? Math.max(0, Number(value) || 0) : value }
          : v
      )
    );
  };

  const handleStepItemVariantQty = (itemId, vIdx, delta) => {
    updateItemVariants(itemId, (vars) =>
      vars.map((v, i) =>
        i === vIdx
          ? { ...v, quantity: Math.max(0, (Number(v.quantity) || 0) + delta) }
          : v
      )
    );
  };

  const handlePickItemVariantSwatch = (itemId, vIdx, swatch) => {
    updateItemVariants(itemId, (vars) =>
      vars.map((v, i) =>
        i === vIdx ? { ...v, color: swatch.name, hex: swatch.hex } : v
      )
    );
  };

  const handleQuickAddProductColor = (itemId, prodVar) => {
    const cleanName = (prodVar?.color || '').trim();
    if (!cleanName) return;
    updateItemVariants(itemId, (vars) => {
      const targetKey = cleanName.toLowerCase();
      const existingIdx = vars.findIndex(v => (v.color || '').trim().toLowerCase() === targetKey);
      if (existingIdx !== -1) {
        return vars.map((v, i) =>
          i === existingIdx ? { ...v, quantity: (Number(v.quantity) || 0) + 1 } : v
        );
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

  // Handle removing an item
  const handleRemoveItem = (id) => {
    if (items.length <= 1) {
      showToast('يجب أن تحتوي فاتورة المشتريات على صنف واحد على الأقل', 'error');
      return;
    }
    setItems(prev => {
      const next = prev.filter(item => item.id !== id);
      setExpandedItemIds(exp => {
        const nextExp = { ...exp };
        delete nextExp[id];
        const hasOpen = next.some(it => nextExp[it.id]);
        if (!hasOpen && next[0]) nextExp[next[0].id] = true;
        return nextExp;
      });
      return next;
    });
  };

  const handleClose = () => {
    setActiveModal(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {

    if (purchaseType === 'inventory_goods') {
      if (!supplierName.trim()) {
        showToast('يرجى إدخال اسم المورد أو الشركة الموردة', 'error');
        return;
      }

      // Validate items
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it.name.trim()) {
          setExpandedItemIds(prev => ({ ...prev, [it.id]: true }));
          showToast(`يرجى كتابة اسم الصنف رقم (${i + 1})`, 'error');
          return;
        }
        if (!it.unitCost || Number(it.unitCost) <= 0) {
          setExpandedItemIds(prev => ({ ...prev, [it.id]: true }));
          showToast(`يرجى تحديد سعر الشراء/التكلفة للصنف (${it.name})`, 'error');
          return;
        }
        const variantCheck = validateAndNormalizeItemVariants(it);
        if (!variantCheck.ok) {
          setExpandedItemIds(prev => ({ ...prev, [it.id]: true }));
          if (variantCheck.error === 'missing_color_name') {
            showToast(`يرجى كتابة أسماء الألوان للصنف (${it.name}) عند إضافة أكثر من لون`, 'error');
          } else {
            showToast(`يرجى تحديد عدد القطع (1 على الأقل) للصنف (${it.name})`, 'error');
          }
          return;
        }
      }

      if (totalInvoiceAmount <= 0) {
        showToast('إجمالي الفاتورة يجب أن يكون أكبر من صفر', 'error');
        return;
      }
    } else if (purchaseType === 'cash_liquidity') {
      // Cash liquidity validation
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
      if (isPayingViaInstant && finalPaidAmount > 0 && selectedInstantAccountId === targetInstantAccountId) {
        showToast('لا يمكن السداد من نفس الحساب المستهدف شحنه!', 'error');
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
    } else {
      // General expense validation
      if (!expenseStatement.trim()) {
        showToast('يرجى كتابة بيان المصروف أو تفاصيل المشترى', 'error');
        return;
      }
      if (!expenseAmount || Number(expenseAmount) <= 0) {
        showToast('يرجى إدخال قيمة المصروف بمبلغ صحيح أكبر من صفر', 'error');
        return;
      }
    }

    // Check wallet balance & limit if paid via shop wallet (full or partial)
    if (isPayingViaWallet && finalPaidAmount > 0) {
      if (!selectedWalletId) {
        showToast('يرجى اختيار خط المحل المحول منه المبلغ', 'error');
        return;
      }
      const walletObj = shopWallets.find(w => w.id === selectedWalletId);
      if (walletObj) {
        const wBal = Number(walletObj.balance) || 0;
        if (effectiveWalletPaid > wBal) {
          showToast(`رصيد السيولة في خط ${walletObj.label} (${formatCurrency(wBal)}) لا يكفي لسداد المبلغ المطلوب (${formatCurrency(effectiveWalletPaid)})!`, 'error');
          return;
        }
        const stats = calculateWalletStats({ ...walletObj, isShopWallet: true }, transactions);
        if (effectiveWalletPaid > stats.remainingDailyTransfer) {
          showToast(`الحد اليومي لخط ${walletObj.label} المتبقي (${formatCurrency(stats.remainingDailyTransfer)} من 60 ألف) لا يكفي لسداد (${formatCurrency(effectiveWalletPaid)})!`, 'error');
          return;
        }
        if (effectiveWalletPaid > stats.remainingLimit) {
          showToast(`ليميت محفظة ${walletObj.label} المتبقي (${formatCurrency(stats.remainingLimit)}) لا يكفي لسداد المبلغ المطلوب (${formatCurrency(effectiveWalletPaid)})!`, 'error');
          return;
        }
      }
    }

    // Check InstaPay account balance if paid via instapay (full or partial)
    if (isPayingViaInstapay && finalPaidAmount > 0 && instapayAccounts.length > 0) {
      if (!selectedInstapayAccountId) {
        showToast('يرجى اختيار حساب إنستاباي المراد التحويل منه', 'error');
        return;
      }
      const accObj = instapayAccounts.find(a => a.id === selectedInstapayAccountId);
      if (accObj) {
        const aBal = Number(accObj.balance) || 0;
        if (totalInstapayWithFee > aBal) {
          showToast(`الرصيد المتاح في حساب إنستاباي (${accObj.accountName}) هو (${formatCurrency(aBal)}) ولا يكفي لسداد (${formatCurrency(totalInstapayWithFee)})!`, 'error');
          return;
        }
      }
    }

    // Check Instant Balance account if paying via فوري / أوباي / مصاري
    if (isPayingViaInstant && finalPaidAmount > 0) {
      if (!selectedInstantAccountId) {
        showToast('يرجى اختيار حساب ماستر لإتمام السداد', 'error');
        return;
      }
      const accObj = instantBalanceAccounts.find(a => a.id === selectedInstantAccountId);
      if (accObj) {
        const aBal = Number(accObj.balance) || 0;
        if (finalPaidAmount > aBal) {
          showToast(`الرصيد المتاح في حساب ${accObj.label || accObj.phoneNumber} (${formatCurrency(aBal)}) لا يكفي لسداد (${formatCurrency(finalPaidAmount)})!`, 'error');
          return;
        }
      }
    }

    // Target wallet / instant / instapay account objects
    const targetWalletObj = shopWallets.find(w => w.id === targetWalletId);
    const targetInstantObj = isInstantLiquidity
      ? instantBalanceAccounts.find(a => a.id === targetInstantAccountId)
      : null;
    const targetInstapayObj = isInstapayLiquidity
      ? instapayAccounts.find(a => a.id === targetInstapayAccountId)
      : null;
    const instantProviderLabel = INSTANT_PROVIDERS[instantProvider]?.label || instantProvider;

    // Construct final items payload
    let finalItems = [];
    if (purchaseType === 'inventory_goods') {
      finalItems = items.map(it => {
        const isPhoneSave = goodsFocus === 'phones';
        const effectiveItem = isPhoneSave
          ? it
          : {
              ...it,
              variants: [{ color: '', hex: '#1e293b', quantity: getPurchaseItemTotalQuantity(it) }]
            };
        const normalized = validateAndNormalizeItemVariants(effectiveItem);
        const totalQty = normalized.totalQuantity;
        const unitCost = Number(it.unitCost);
        return {
          productId: it.productId || null,
          name: it.name.trim(),
          category: isPhoneSave ? 'phones' : ((it.category && it.category !== 'phones' ? it.category.trim() : '') || 'accessories'),
          brand: (it.brand || '').trim(),
          storage: isPhoneSave ? (it.storage || '').trim() : '',
          minStockAlert: Math.max(1, Number(it.minStockAlert) || 5),
          images: isPhoneSave && Array.isArray(it.images) ? it.images : [],
          color: normalized.colorSummary,
          variants: normalized.variants,
          quantity: totalQty,
          unitCost,
          totalCost: totalQty * unitCost,
          suggestedSalePrice: Number(it.suggestedSalePrice) || 0
        };
      });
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
    } else {
      finalItems = [
        {
          name: expenseStatement.trim(),
          category: expenseCategory,
          quantity: 1,
          unitCost: Number(expenseAmount),
          totalCost: Number(expenseAmount)
        }
      ];
    }

    const purchasePayload = {
      type: purchaseType,
      goodsCategory: purchaseType === 'inventory_goods' ? goodsFocus : null,
      liquiditySourceType: isBalanceTopUp ? liquiditySourceType : null,
      supplierId: isBalanceTopUp && liquiditySourceType === 'supplier' ? (selectedSupplierId || null) : null,
      clientId: isBalanceTopUp && !isInstantLiquidity && liquiditySourceType === 'registered_client' ? (selectedClientId || null) : null,
      invoiceNumber: invoiceNumber.trim(),
      date,
      supplierName: purchaseType === 'inventory_goods' 
        ? supplierName.trim() 
        : (purchaseType === 'cash_liquidity'
            ? (supplierName.trim() || (liquiditySourceType === 'walkin_client' ? 'عميل غير مسجل' : 'موزع فودافون كاش معتمد'))
            : isInstantLiquidity
            ? (supplierName.trim() || `موزع ${instantProviderLabel}`)
            : isInstapayLiquidity
            ? (supplierName.trim() || (liquiditySourceType === 'walkin_client' ? 'عميل غير مسجل' : 'موزع إنستاباي'))
            : (supplierName.trim() || 'مصروف عام للمحل')),
      supplierPhone: supplierPhone.trim(),
      targetWalletId: purchaseType === 'cash_liquidity' ? targetWalletId : null,
      targetWalletPhone: purchaseType === 'cash_liquidity' ? (targetWalletObj?.phoneNumber || '') : null,
      instantProvider: isInstantLiquidity ? instantProvider : null,
      targetInstantAccountId: isInstantLiquidity ? targetInstantAccountId : null,
      targetInstantBalanceType: isInstantLiquidity && instantProvider === 'fawry' ? targetFawryBalanceType : null,
      targetInstapayAccountId: isInstapayLiquidity ? (targetInstapayAccountId || null) : null,
      purchasedCashAmount: purchaseType === 'cash_liquidity'
        ? Number(purchasedCashAmount)
        : isInstantLiquidity
        ? Number(purchasedInstantAmount)
        : isInstapayLiquidity
        ? Number(purchasedInstapayAmount)
        : 0,
      applyVodafoneDiscount: purchaseType === 'cash_liquidity' ? (applyVodafoneDiscount || cashCommission.mode === 'deduct') : false,
      instapayFeeRate: isBalanceTopUp && isPayingViaInstapay ? instapayFeeCalc.rateNum : 0,
      instapayFeeAmount: isBalanceTopUp && isPayingViaInstapay ? instapayFeeCalc.feeAmount : 0,
      expenseCategory: purchaseType === 'general_expense' ? expenseCategory : null,
      items: finalItems,
      totalAmount: !isBalanceTopUp && isPayingViaWallet && walletPayCommission.mode !== 'none'
        ? (paymentMethod === 'wallet' ? effectiveWalletPaid : totalInvoiceAmount)
        : totalInvoiceAmount,
      paidAmount: isPayingViaWallet ? effectiveWalletPaid : finalPaidAmount,
      remainingAmount: remainingDebt,
      paymentMethod,
      initialPaymentMethod: paymentMethod === 'partial' ? (selectedPaidChannel === 'drawerCash' ? 'cash' : selectedPaidChannel === 'bankAccounts' ? 'bank' : selectedPaidChannel === 'vodafoneCash' ? 'wallet' : selectedPaidChannel) : paymentMethod,
      paidChannel: effectivePaidChannel,
      paidFromWalletId: isPayingViaWallet ? selectedWalletId : null,
      paidFromInstapayAccountId: isPayingViaInstapay ? selectedInstapayAccountId : null,
      paidFromInstantAccountId: isPayingViaInstant ? selectedInstantAccountId : null,
      cashCommissionMode: purchaseType === 'cash_liquidity'
        ? cashCommission.mode
        : isInstantLiquidity
        ? instantCommission.mode
        : isInstapayLiquidity
        ? instapayBuyCommission.mode
        : (isPayingViaWallet ? walletPayCommission.mode : 'none'),
      cashCommissionValue: purchaseType === 'cash_liquidity'
        ? cashCommission.factor
        : isInstantLiquidity
        ? instantCommission.factor
        : isInstapayLiquidity
        ? instapayBuyCommission.factor
        : (isPayingViaWallet ? walletPayCommission.factor : ''),
      cashCommissionType: 'multiplier',
      cashCommissionAmt: purchaseType === 'cash_liquidity'
        ? cashCommissionAmt
        : isInstantLiquidity
        ? instantCostCalc.commissionAmount
        : isInstapayLiquidity
        ? instapayBuyCostCalc.commissionAmount
        : (isPayingViaWallet ? walletCommCalc.commissionAmount : 0),
      rawCashCost: purchaseType === 'cash_liquidity'
        ? rawCashCost
        : isInstantLiquidity
        ? instantCostCalc.receivedBalance
        : isInstapayLiquidity
        ? instapayBuyCostCalc.receivedBalance
        : (isPayingViaWallet ? finalPaidAmount : 0),
      updateInventory: purchaseType === 'inventory_goods' ? updateInventory : false,
      notes: notes.trim()
    };

    if (purchaseType === 'inventory_goods') {
      const losingItems = items.filter(
        it => (Number(it.unitCost) || 0) > 0 && it.suggestedSalePrice !== '' && !isNaN(Number(it.suggestedSalePrice)) && Number(it.suggestedSalePrice) < Number(it.unitCost)
      );
      if (losingItems.length > 0) {
        const namesList = losingItems.map(it => `"${it.name}" (شراء ${formatCurrency(it.unitCost)} ← بيع ${formatCurrency(it.suggestedSalePrice)})`).join('، ');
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

      const saved = addPurchase(purchasePayload);
      if (saved) {
        didComplete = true;
        handleClose();
      }
    } finally {
      if (!didComplete) submitLockRef.current = false;
    }
  };

  if (!shouldRender) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="add-purchase-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-3xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/70 overflow-hidden"
    >
      <div className="flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-red-600 to-rose-600 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/20 backdrop-blur-xs">
              {purchaseType === 'cash_liquidity' ? (
                <Coins className="w-5 h-5 sm:w-6 sm:h-6" />
              ) : isInstapayLiquidity ? (
                <Smartphone className="w-5 h-5 sm:w-6 sm:h-6" />
              ) : purchaseType === 'inventory_goods' ? (
                <ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6" />
              ) : (
                <Zap className="w-5 h-5 sm:w-6 sm:h-6" />
              )}
            </div>
            <div>
              <h2 id="add-purchase-title" className="text-base sm:text-lg font-black leading-tight">
                {purchaseType === 'inventory_goods' 
                  ? 'تسجيل فاتورة مشتريات وتوريد بضاعة' 
                  : purchaseType === 'cash_liquidity'
                  ? 'شراء وتغذية رصيد فودافون كاش ومحافظ'
                  : isInstantLiquidity
                  ? 'شراء رصيد أوباي ومصاري وفوري'
                  : isInstapayLiquidity
                  ? 'شراء وتغذية رصيد إنستاباي (InstaPay)'
                  : 'تسجيل مشتريات ومصروفات عامة للمحل'}
              </h2>
              <p className="text-xs text-rose-100 font-medium">
                {purchaseType === 'inventory_goods' 
                  ? 'إضافة أصناف جديدة أو زيادة رصيد المخزون مع إدارة حساب المورد'
                  : purchaseType === 'cash_liquidity'
                  ? 'شراء سيولة كاش لخطوط المحل وتغذية الخزينة مع خصم القيمة تلقائياً من رأس المال'
                  : isInstantLiquidity
                  ? 'شحن وتغذية حسابات أوباي / مصاري / فوري من الموردين مع إمكانية إضافة عمولة'
                  : isInstapayLiquidity
                  ? 'شحن وتغذية رصيد حساب إنستاباي والخزينة مع إمكانية إضافة أو تغيير العمولة'
                  : 'متابعة مصاريف التشغيل (كهرباء، إيجار، دعاية، نثريات) لحساب صافي الربح'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3-Tab Switcher */}
        <div className="p-2.5 bg-slate-100/90 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleSwitchTab('inventory_goods')}
            className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
              purchaseType === 'inventory_goods'
                ? 'bg-white dark:bg-slate-900 text-red-600 dark:text-red-400 shadow-xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Package className="w-4 h-4 shrink-0" />
            <span className="truncate">بضاعة ومخزون</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isBalanceTopUp) handleSwitchTab('cash_liquidity');
            }}
            className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
              isBalanceTopUp
                ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-xs font-black ring-1 ring-amber-500/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Coins className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="truncate">شراء أرصدة</span>
          </button>

          <button
            type="button"
            onClick={() => handleSwitchTab('general_expense')}
            className={`py-2 px-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all ${
              purchaseType === 'general_expense'
                ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Zap className="w-4 h-4 shrink-0" />
            <span className="truncate">مصروفات عامة</span>
          </button>
        </div>

        {/* Form Body (Scrollable) */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 custom-scrollbar">

          {/* 1. Basic Invoice Info */}
          <div className="bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 space-y-3">
            <h3 className="text-xs font-black text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              <span>بيانات الفاتورة الأساسية</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  رقم الفاتورة / المرجع
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="مثال: PUR-2026-101"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-red-500/20 focus:outline-none font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  تاريخ وتوقيت الشراء
                </label>
                <input
                  type="datetime-local"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-red-500/20 focus:outline-none"
                  required
                />
              </div>
            </div>

            {/* Cash & Instant Liquidity Type & Source Selector */}
            {isBalanceTopUp && (
              <div className="pt-2 space-y-3 border-t border-slate-200/80 dark:border-slate-700/80">
                <div>
                  <label className="block text-xs font-black text-slate-800 dark:text-slate-100 mb-1.5">
                    نوع الرصيد المراد شراؤه:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSwitchTab('cash_liquidity')}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        purchaseType === 'cash_liquidity'
                          ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Coins className="w-4 h-4 shrink-0" />
                      <span>فودافون كاش ومحافظ</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSwitchTab('instant_liquidity')}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        isInstantLiquidity
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Zap className="w-4 h-4 shrink-0" />
                      <span>أوباي / مصاري / فوري</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSwitchTab('instapay_liquidity')}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        isInstapayLiquidity
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span>إنستاباي (InstaPay)</span>
                    </button>
                  </div>
                </div>

                <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
                  {isInstantLiquidity
                    ? 'اختيار المورد لحساب أوباي / مصاري / فوري:'
                    : isInstapayLiquidity
                    ? 'مصدر شراء رصيد إنستاباي:'
                    : 'مصدر شراء الرصيد لشحن خط المحل:'}
                </label>
                {!isInstantLiquidity && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLiquiditySourceType('supplier');
                        setSelectedClientId('');
                        setPaymentMethod('credit');
                        if (isInstapayLiquidity) {
                          instapayBuyCommission.reset('none', '0.99');
                        }
                        if (supplierName === 'عميل داخل المحل' || supplierName === 'عميل خارج المحل' || supplierName === 'عميل غير مسجل' || (selectedClientId && !selectedSupplierId)) {
                          setSupplierName(isInstapayLiquidity ? 'موزع إنستاباي' : 'موزع فودافون كاش المعتمد');
                          setSupplierPhone('');
                        }
                      }}
                      className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        liquiditySourceType === 'supplier'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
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
                        if (isInstapayLiquidity) {
                          instapayBuyCommission.reset('none', '0.99');
                        }
                        const curClient = clients.find(c => c.id === selectedClientId);
                        if (curClient) {
                          setSupplierName(curClient.name || '');
                          setSupplierPhone(curClient.wallets?.[0]?.phoneNumber || curClient.phone || '');
                        } else if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل داخل المحل' || supplierName === 'عميل خارج المحل' || supplierName === 'عميل غير مسجل') {
                          setSupplierName('');
                          setSupplierPhone('');
                        }
                      }}
                      className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        liquiditySourceType === 'registered_client'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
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
                        if (!supplierName.trim() || supplierName.startsWith('موزع ') || supplierName === 'عميل داخل المحل' || supplierName === 'عميل خارج المحل' || selectedClientId) {
                          setSupplierName('عميل غير مسجل');
                          setSupplierPhone('');
                        }
                        if (isInstapayLiquidity || (paymentMethod !== 'cash' && paymentMethod !== 'instapay')) {
                          setPaymentMethod('cash');
                        }
                        if (isInstapayLiquidity) {
                          instapayBuyCommission.reset('deduct', '0.99');
                        }
                      }}
                      className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                        liquiditySourceType === 'walkin_client'
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Phone className="w-4 h-4 shrink-0" />
                      <span>عميل غير مسجل</span>
                    </button>
                  </div>
                )}

                {!isInstantLiquidity && liquiditySourceType === 'registered_client' && (
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                      اختيار عميل مسجل من «دليل العملاء»:
                    </label>
                    <SearchableClientSelect
                      clients={clients}
                      selectedClientId={selectedClientId}
                      accentColor="emerald"
                      onSelectClient={(cid) => {
                        setSelectedClientId(cid);
                        const cli = clients.find((c) => c.id === cid);
                        if (cli) {
                          setSupplierName(cli.name || '');
                          setSupplierPhone(cli.wallets?.[0]?.phoneNumber || cli.phone || '');
                          setPaymentMethod('credit');
                        } else {
                          setSupplierName('');
                          setSupplierPhone('');
                        }
                        if (isInstapayLiquidity) {
                          instapayBuyCommission.reset('none', '0.99');
                        }
                      }}
                    />
                    <p className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      عند اختيار «آجل» أو «سداد جزئي» يتم خصم المتبقي من دين العميل أو ترحيله كرصيد دائن له تلقائياً دون سحب كاش من الدرج.
                    </p>
                  </div>
                )}

                {(isInstantLiquidity || liquiditySourceType === 'supplier') && suppliers.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1.5">
                      اختيار مورد مسجل من «حسابات الموردين» (اختياري):
                    </label>
                    <SearchableSupplierSelect
                      suppliers={suppliers}
                      selectedSupplierId={selectedSupplierId}
                      allowClear
                      clearLabel="-- أو كتابة اسم مورد / موزع آخر يدوياً بالأسفل --"
                      onSelectSupplier={(sid) => {
                        setSelectedSupplierId(sid);
                        if (sid) {
                          setPaymentMethod('credit');
                        }
                        if (isInstapayLiquidity) {
                          instapayBuyCommission.reset('none', '0.99');
                        }
                        const sup = suppliers.find((s) => s.id === sid);
                        if (sup) {
                          setSupplierName(sup.name || '');
                          setSupplierPhone(sup.phone || sup.whatsappPhone || '');
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Supplier / Walk-in Client Information */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
                  <span>
                    {isBalanceTopUp && liquiditySourceType === 'walkin_client'
                      ? 'اسم العميل غير المسجل'
                      : isBalanceTopUp && liquiditySourceType === 'registered_client'
                      ? 'اسم العميل (دليل العملاء)'
                      : 'اسم المورد / الموزع'}{' '}
                    {purchaseType !== 'general_expense' && !(isBalanceTopUp && liquiditySourceType === 'walkin_client') && (
                      <span className="text-red-500">*</span>
                    )}
                  </span>
                  {uniqueSuppliers.length > 0 && !(isBalanceTopUp && (liquiditySourceType === 'walkin_client' || liquiditySourceType === 'registered_client')) && (
                    <span className="text-[10px] text-slate-400">سابقين: {uniqueSuppliers.length}</span>
                  )}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => {
                      if (isBalanceTopUp && liquiditySourceType === 'registered_client') return;
                      setSupplierName(e.target.value);
                      if (selectedSupplierId) setSelectedSupplierId('');
                    }}
                    readOnly={isBalanceTopUp && liquiditySourceType === 'registered_client'}
                    list="suppliers-datalist"
                    placeholder={
                      purchaseType === 'cash_liquidity'
                        ? (liquiditySourceType === 'walkin_client'
                            ? 'عميل غير مسجل (اختياري)'
                            : liquiditySourceType === 'registered_client'
                            ? 'يُملأ تلقائياً باختيار العميل أعلاه'
                            : 'مثال: موزع فودافون كاش المعتمد / الحاج رأفت')
                        : isInstapayLiquidity
                        ? (liquiditySourceType === 'walkin_client'
                            ? 'عميل غير مسجل (اختياري)'
                            : liquiditySourceType === 'registered_client'
                            ? 'يُملأ تلقائياً باختيار العميل أعلاه'
                            : 'مثال: موزع إنستاباي')
                        : isInstantLiquidity
                        ? `مثال: موزع ${INSTANT_PROVIDERS[instantProvider]?.label || 'أوباي / مصاري / فوري'}`
                        : purchaseType === 'inventory_goods'
                        ? 'مثال: شركة الفرسان لتوزيع الهواتف'
                        : 'مثال: شركة الكهرباء أو اسم المحل'
                    }
                    className={`w-full pl-3 pr-8 py-2 text-xs sm:text-sm border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-red-500/20 focus:outline-none ${
                      isBalanceTopUp && liquiditySourceType === 'registered_client'
                        ? 'bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 cursor-default'
                        : 'bg-white dark:bg-slate-800'
                    }`}
                    required={purchaseType !== 'general_expense' && !(isBalanceTopUp && (liquiditySourceType === 'walkin_client' || liquiditySourceType === 'registered_client'))}
                  />
                  <Building2 className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <datalist id="suppliers-datalist">
                    {uniqueSuppliers.map((s, idx) => (
                      <option key={idx} value={s} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {isBalanceTopUp && (liquiditySourceType === 'walkin_client' || liquiditySourceType === 'registered_client')
                    ? 'رقم هاتف العميل'
                    : 'رقم هاتف المورد / الواتساب'}
                </label>
                <div className="relative">
                  <input
                    type="tel"
                    value={supplierPhone}
                    onChange={(e) => setSupplierPhone(e.target.value)}
                    placeholder="010XXXXXXXX"
                    dir="ltr"
                    className="w-full pl-3 pr-8 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-red-500/20 focus:outline-none font-mono"
                  />
                  <Phone className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Specific Section: Cash Liquidity vs Inventory Goods vs General Expense */}

          {/* SECTION A: CASH LIQUIDITY (شراء رصيد فودافون كاش) */}
          {purchaseType === 'cash_liquidity' && (
            <div className="space-y-4 bg-amber-50/70 dark:bg-amber-950/25 p-4 sm:p-5 rounded-2xl border border-amber-300 dark:border-amber-800/60">
              <div className="flex items-center justify-between border-b border-amber-200/80 dark:border-amber-800/60 pb-2.5">
                <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>تفاصيل شراء وتغذية رصيد الكاش الإلكتروني</span>
                </h3>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300">
                  تغذية رصيد خط المحل
                </span>
              </div>

              {/* Target Shop Wallet Line */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    خط ومحفظة المحل المراد شحنها وتغذية رصيدها *
                  </label>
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
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors"
                      title="تعديل رقم واسم خط المحل المختار"
                    >
                      <Edit2 className="w-3 h-3" />
                      <span>{isEditingShopLine ? 'إغلاق التعديل' : 'تعديل رقم الخط'}</span>
                    </button>
                  )}
                </div>
                <select
                  value={targetWalletId}
                  onChange={(e) => {
                    setTargetWalletId(e.target.value);
                    setIsEditingShopLine(false);
                  }}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:outline-none font-bold"
                  required
                >
                  {shopWallets.map(w => {
                    const stats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                    return (
                      <option key={w.id} value={w.id}>
                        {w.label} - ({formatPhoneLtr(w.phoneNumber)}) [رصيد: {formatCurrency(w.balance || 0)} | متاح استقبال شهرياً: {formatCurrency(stats.remainingIncomingLimit)}]
                      </option>
                    );
                  })}
                </select>
                {isEditingShopLine && targetLiquidityWalletObj && (
                  <div className="mt-2 p-3 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 space-y-2 animate-fadeIn">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="tel"
                        maxLength={11}
                        dir="ltr"
                        value={editShopPhone}
                        onChange={(e) => setEditShopPhone(cleanEgyptianPhone(e.target.value))}
                        placeholder="010XXXXXXXX"
                        className="px-3 py-1.5 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-lg text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={editShopLabel}
                        onChange={(e) => setEditShopLabel(e.target.value)}
                        placeholder="مسمى الخط"
                        className="px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setIsEditingShopLine(false)}
                        className="px-3 py-1 text-[11px] font-bold text-slate-500"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const clean = cleanEgyptianPhone(editShopPhone);
                          if (!isValidEgyptianPhone(clean)) {
                            showToast(getEgyptianPhoneError(clean) || 'رقم الخط غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً', 'error');
                            return;
                          }
                          const dup = shopWallets.find(w => w.id !== targetLiquidityWalletObj.id && cleanEgyptianPhone(w.phoneNumber) === clean);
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
                        className="btn-interactive px-3.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-black"
                      >
                        حفظ رقم الخط
                      </button>
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-slate-500 mt-1">
                  💡 سيتم تسجيل حركة توريد لهذا الخط وتحديث رصيد فودافون كاش في الخزينة فورياً.
                </p>
                {isTargetLiquidityOverCap && (
                  <div className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-bold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      ⚠️ تنبيه: هذا الخط ({targetLiquidityWalletObj?.label}) سيتجاوز حد الـ 200,000 ج.م سيولة! يمكنك الاستمرار وإتمام العملية مع التنبيه.
                    </span>
                  </div>
                )}
              </div>

              {/* Purchased Cash Amount & Actual Paid Cost */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    رصيد الكاش المشترى (الرصيد المستلم على الخط) *
                  </label>
                  <div className="relative">
                    <NumericInput
                      value={purchasedCashAmount}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPurchasedCashAmount(val);
                        if (!isCustomCost) {
                          const numV = Number(val) || 0;
                          setCashCostAmount(
                            val === ''
                              ? ''
                              : applyVodafoneDiscount
                              ? String(Number((numV * 0.99).toFixed(2)))
                              : val
                          );
                        }
                      }}
                      placeholder="مثال: 50000"
                      className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:outline-none font-black text-amber-600 dark:text-amber-400"
                      required
                    />
                    <Coins className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>

                  {/* Quick Presets */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {[10000, 25000, 50000, 100000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => {
                          setPurchasedCashAmount(String(amt));
                          if (!isCustomCost) {
                            setCashCostAmount(
                              applyVodafoneDiscount
                                ? String(Number((amt * 0.99).toFixed(2)))
                                : String(amt)
                            );
                          }
                        }}
                        className="px-2 py-0.5 rounded-lg bg-amber-100/70 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold hover:bg-amber-200 transition-colors"
                      >
                        {formatCurrency(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    المبلغ المطلوب سداده (التكلفة) *
                  </label>
                  <div className="relative">
                    <NumericInput
                      value={cashCostAmount}
                      onChange={(e) => {
                        setIsCustomCost(true);
                        setCashCostAmount(e.target.value);
                        cashCommission.selectMode('none');
                      }}
                      placeholder="مثال: 50000"
                      className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:outline-none font-black text-slate-800 dark:text-slate-100"
                      required
                    />
                    <DollarSign className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>

                  {/* Cost ratio preview (profit realized on sale/transfer) */}
                  {Number(purchasedCashAmount) > 0 && Number(effectiveCashCostAmount) > 0 && (
                    <div className="mt-1.5 text-[11px] font-bold">
                      {(() => {
                        const rate = Number((Number(effectiveCashCostAmount) / Number(purchasedCashAmount)).toFixed(4));
                        return Number(purchasedCashAmount) > Number(effectiveCashCostAmount) ? (
                          <span className="text-emerald-600 dark:text-emerald-400 flex flex-wrap items-center gap-1">
                            <span>✓ معدل تكلفة الشراء: <strong className="font-mono" dir="ltr">×{rate}</strong></span>
                            <span>• فارق متوقع عند البيع: +{formatCurrency(Number(purchasedCashAmount) - Number(effectiveCashCostAmount))} (يُحسب وقت البيع)</span>
                          </span>
                        ) : Number(effectiveCashCostAmount) > Number(purchasedCashAmount) ? (
                          <span className="text-rose-500 flex flex-wrap items-center gap-1">
                            <span>معدل تكلفة الشراء: <strong className="font-mono" dir="ltr">×{rate}</strong></span>
                            <span>• تكلفة إضافية: +{formatCurrency(Number(effectiveCashCostAmount) - Number(purchasedCashAmount))}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">معدل التكلفة ×1.0000 (بدون خصم شراء — الربح حسب عمولة البيع)</span>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>

              {/* Commission Section for cash_liquidity */}
              <ClientCommissionControl
                compact={false}
                allowNone
                baseAmount={rawCashCost}
                commission={cashCommission}
                summaryLabel="التكلفة الفعلية"
              />
            </div>
          )}

          {/* SECTION A2: INSTANT BALANCE PURCHASE (شراء رصيد أوباي / مصاري / فوري) */}
          {isInstantLiquidity && (() => {
            const providerAccounts = instantBalanceAccounts.filter(a => a.provider === instantProvider);
            const selectedAcc = providerAccounts.find(a => a.id === targetInstantAccountId) || null;
            const provMeta = INSTANT_PROVIDERS[instantProvider] || INSTANT_PROVIDERS.obay;
            const numInstantAmt = Number(purchasedInstantAmount) || 0;
            return (
              <div className="space-y-4 bg-emerald-50/60 dark:bg-emerald-950/25 p-4 sm:p-5 rounded-2xl border border-emerald-300 dark:border-emerald-800/60">
                <div className="flex items-center justify-between border-b border-emerald-200/80 dark:border-emerald-800/60 pb-2.5">
                  <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>تفاصيل شراء وتغذية رصيد أوباي / مصاري / فوري</span>
                  </h3>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300">
                    بدون عمولة افتراضياً (إمكانية إضافة عمولة)
                  </span>
                </div>

                {/* Provider Selector: أوباي | مصاري | فوري */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    اختر الخدمة المراد شراء رصيد لها *
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { key: 'obay', label: 'أوباي', activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs' },
                      { key: 'masary', label: 'مصاري', activeClass: 'bg-blue-600 text-white border-blue-600 shadow-xs' },
                      { key: 'fawry', label: 'فوري', activeClass: 'bg-amber-600 text-white border-amber-600 shadow-xs' }
                    ].map(({ key, label, activeClass }) => {
                      const active = instantProvider === key;
                      const list = instantBalanceAccounts.filter(a => a.provider === key);
                      const sumBal = list.reduce((s, a) => s + (Number(a.balance) || 0), 0);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setInstantProvider(key);
                            const firstAcc = instantBalanceAccounts.find(a => a.provider === key) || null;
                            setTargetInstantAccountId(firstAcc?.id || '');
                            if (!supplierName.trim() || supplierName.startsWith('موزع ')) {
                              if (liquiditySourceType !== 'walkin_client') {
                                setSupplierName(`موزع ${label}`);
                              }
                            }
                          }}
                          className={`p-2.5 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
                            active
                              ? activeClass
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center gap-1 text-xs font-black">
                            <Zap className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </div>
                          <span className={`text-[10px] font-mono ${active ? 'text-white/90' : 'text-slate-400'}`}>
                            {list.length} حساب • {formatCurrency(sumBal)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Target Account Selector */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      حساب / مكنة {provMeta.label} المستلم للرصيد *
                    </label>
                    <button
                      type="button"
                      onClick={() => setActiveModal('addInstantBalance')}
                      className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
                    >
                      + إضافة رقم {provMeta.label}
                    </button>
                  </div>

                  {providerAccounts.length === 0 ? (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                      <span>لا توجد أرقام مسجلة لـ {provMeta.label} حتى الآن.</span>
                      <button
                        type="button"
                        onClick={() => setActiveModal('addInstantBalance')}
                        className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black"
                      >
                        + تسجيل حساب الآن
                      </button>
                    </div>
                  ) : (
                    <select
                      value={targetInstantAccountId}
                      onChange={(e) => setTargetInstantAccountId(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:outline-none font-bold"
                      required
                    >
                      {providerAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.label?.trim() ? `${acc.label} — ` : ''}{acc.phoneNumber} ({getInstantTypeLabel(acc.numberType)}) — رصيد حالي: {formatCurrency(acc.balance || 0)}
                        </option>
                      ))}
                    </select>
                  )}

                  {selectedAcc && numInstantAmt > 0 && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mt-1.5">
                      💡 الرصيد بعد التغذية:{' '}
                      <span className="font-mono">
                        {formatCurrency(
                          (Number(
                            instantProvider === 'fawry' && targetFawryBalanceType === 'card_air'
                              ? selectedAcc.cardAirBalance
                              : selectedAcc.balance
                          ) || 0) + numInstantAmt
                        )}
                      </span>{' '}
                      (إجمالي رصيد {provMeta.label} في رأس المال يتحدث فورياً)
                    </p>
                  )}
                </div>

                {instantProvider === 'fawry' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      نوع الرصيد المراد تغذيته (فوري):
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTargetFawryBalanceType('main')}
                        className={`py-2 px-3 rounded-xl border text-xs font-black transition-all ${
                          targetFawryBalanceType === 'main'
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        الرصيد الأساسي ({formatCurrency(selectedAcc?.balance || 0)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setTargetFawryBalanceType('card_air')}
                        className={`py-2 px-3 rounded-xl border text-xs font-black transition-all ${
                          targetFawryBalanceType === 'card_air'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        رصيد كارت وهوا ({formatCurrency(selectedAcc?.cardAirBalance || 0)})
                      </button>
                    </div>
                  </div>
                )}

                {/* Purchased Instant Balance Amount */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    قيمة الرصيد المشترى (المستلم في {provMeta.label}) *
                  </label>
                  <div className="relative">
                    <NumericInput
                      value={purchasedInstantAmount}
                      onChange={(e) => setPurchasedInstantAmount(e.target.value)}
                      placeholder="مثال: 10000"
                      className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:outline-none font-black text-emerald-700 dark:text-emerald-400"
                      required
                    />
                    <Zap className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-emerald-500 pointer-events-none" />
                  </div>

                  {/* Quick Presets */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {[5000, 10000, 25000, 50000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setPurchasedInstantAmount(String(amt))}
                        className="px-2 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold hover:bg-emerald-200 transition-colors"
                      >
                        {formatCurrency(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Commission Control (defaults to بدون with add-only option) */}
                <ClientCommissionControl
                  compact={false}
                  allowNone
                  allowDeduct={false}
                  baseAmount={numInstantAmt}
                  commission={instantCommission}
                  title="العمولة:"
                  summaryLabel="التكلفة المطلوب سدادها"
                />

                {numInstantAmt > 0 && instantCostCalc.totalCost > 0 && (
                  <div className="text-[11px] font-bold">
                    {instantCostCalc.spreadProfit > 0 ? (
                      <span className="text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center gap-1">
                        <span>✓ معدل تكلفة الشراء: <strong className="font-mono" dir="ltr">×{instantCostCalc.costRatePerUnit}</strong></span>
                        <span>• وفر / فرق عمولة الشراء: +{formatCurrency(instantCostCalc.spreadProfit)}</span>
                      </span>
                    ) : instantCostCalc.spreadProfit < 0 ? (
                      <span className="text-rose-600 dark:text-rose-400 flex flex-wrap items-center gap-1">
                        <span>معدل تكلفة الشراء: <strong className="font-mono" dir="ltr">×{instantCostCalc.costRatePerUnit}</strong></span>
                        <span>• تكلفة إضافية: +{formatCurrency(Math.abs(instantCostCalc.spreadProfit))}</span>
                      </span>
                    ) : (
                      <span className="text-slate-500">معدل التكلفة ×1.0000 (بدون عمولة شراء)</span>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* SECTION A3: INSTAPAY LIQUIDITY PURCHASE (شراء رصيد إنستاباي) */}
          {isInstapayLiquidity && (() => {
            const selectedTargetInsta = instapayAccounts.find(a => a.id === targetInstapayAccountId) || null;
            const numInstapayAmt = Number(purchasedInstapayAmount) || 0;
            return (
              <div className="space-y-4 bg-blue-50/60 dark:bg-blue-950/25 p-4 sm:p-5 rounded-2xl border border-blue-300 dark:border-blue-800/60">
                <div className="flex items-center justify-between border-b border-blue-200/80 dark:border-blue-800/60 pb-2.5">
                  <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>تفاصيل شراء وتغذية رصيد إنستاباي (InstaPay)</span>
                  </h3>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/80 text-blue-800 dark:text-blue-300">
                    تغذية حساب إنستاباي
                  </span>
                </div>

                {/* Target InstaPay Account Selector */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      حساب إنستاباي المستلم للرصيد *
                    </label>
                    <button
                      type="button"
                      onClick={() => setActiveModal('addInstapayAccount')}
                      className="text-[11px] font-black text-blue-700 dark:text-blue-300 hover:underline shrink-0"
                    >
                      + إضافة حساب إنستاباي
                    </button>
                  </div>

                  {instapayAccounts.length === 0 ? (
                    <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs font-bold text-blue-800 dark:text-blue-200">
                      لا توجد حسابات إنستاباي فرعية مسجلة — سيتم إضافة الرصيد مباشرة إلى إجمالي رصيد إنستاباي العام في الخزينة ({formatCurrency(treasury?.instapay || 0)}).
                    </div>
                  ) : (
                    <select
                      value={targetInstapayAccountId}
                      onChange={(e) => setTargetInstapayAccountId(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none font-bold"
                      required
                    >
                      {instapayAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountName} ({acc.bankName}){acc.handle ? ` - ${acc.handle}` : ''} [المتاح: {formatCurrency(acc.balance || 0)}] {acc.isDefault ? '★ افتراضي' : ''}
                        </option>
                      ))}
                    </select>
                  )}

                  {numInstapayAmt > 0 && (
                    <p className="text-[11px] text-blue-700 dark:text-blue-300 font-bold mt-1.5">
                      💡 الرصيد بعد التغذية:{' '}
                      <span className="font-mono">
                        {formatCurrency((Number(selectedTargetInsta ? selectedTargetInsta.balance : treasury?.instapay) || 0) + numInstapayAmt)}
                      </span>{' '}
                      (يُضاف إلى رصيد إنستاباي ورأس المال فورياً)
                    </p>
                  )}
                </div>

                {/* Purchased InstaPay Balance Amount */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    قيمة رصيد إنستاباي المشترى (المستلم في الحساب) *
                  </label>
                  <div className="relative">
                    <NumericInput
                      value={purchasedInstapayAmount}
                      onChange={(e) => setPurchasedInstapayAmount(e.target.value)}
                      placeholder="مثال: 10000"
                      className="w-full pl-3 pr-9 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none font-black text-blue-700 dark:text-blue-400"
                      required
                    />
                    <Smartphone className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-blue-500 pointer-events-none" />
                  </div>

                  {/* Quick Presets */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    {[5000, 10000, 15000, 20000, 25000, 30000, 40000, 50000, 60000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setPurchasedInstapayAmount(String(amt))}
                        className="px-2 py-0.5 rounded-lg bg-blue-100/80 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 text-[10px] font-bold hover:bg-blue-200 transition-colors"
                      >
                        {formatCurrency(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Commission Control (بدون | إضافة + | خصم - with editable multiplier) */}
                <ClientCommissionControl
                  compact={false}
                  allowNone
                  baseAmount={numInstapayAmt}
                  commission={instapayBuyCommission}
                  title="العمولة:"
                  summaryLabel="التكلفة المطلوب سدادها"
                />

                {numInstapayAmt > 0 && instapayBuyCostCalc.totalCost > 0 && (
                  <div className="text-[11px] font-bold">
                    {instapayBuyCostCalc.spreadProfit > 0 ? (
                      <span className="text-emerald-700 dark:text-emerald-300 flex flex-wrap items-center gap-1">
                        <span>✓ معدل تكلفة الشراء: <strong className="font-mono" dir="ltr">×{instapayBuyCostCalc.costRatePerUnit}</strong></span>
                        <span>• وفر / فرق عمولة الشراء: +{formatCurrency(instapayBuyCostCalc.spreadProfit)}</span>
                      </span>
                    ) : instapayBuyCostCalc.spreadProfit < 0 ? (
                      <span className="text-rose-600 dark:text-rose-400 flex flex-wrap items-center gap-1">
                        <span>معدل تكلفة الشراء: <strong className="font-mono" dir="ltr">×{instapayBuyCostCalc.costRatePerUnit}</strong></span>
                        <span>• تكلفة إضافية: +{formatCurrency(Math.abs(instapayBuyCostCalc.spreadProfit))}</span>
                      </span>
                    ) : (
                      <span className="text-slate-500">معدل التكلفة ×1.0000 (بدون عمولة شراء)</span>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* SECTION B: INVENTORY GOODS */}
          {purchaseType === 'inventory_goods' && (
            <div className="space-y-3.5">
              {/* Goods Focus Switcher: Phones vs Accessories/General Goods */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
                <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
                  نوع الأصناف المشتراة في الفاتورة:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSwitchGoodsFocus('phones')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                      goodsFocus === 'phones'
                        ? 'bg-red-600 text-white border-red-600 shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span>هواتف وموبايلات</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSwitchGoodsFocus('accessories')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                      goodsFocus === 'accessories'
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100 shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Package className="w-4 h-4 shrink-0" />
                    <span>إكسسوارات وبضاعة عامة</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    {goodsFocus === 'phones' ? (
                      <Smartphone className="w-4 h-4 text-red-500" />
                    ) : (
                      <Package className="w-4 h-4 text-red-500" />
                    )}
                    <span>
                      {goodsFocus === 'phones'
                        ? `الهواتف والأصناف المشتراة (${items.length})`
                        : `بنود وأصناف البضاعة المشتراة (${items.length})`}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {goodsFocus === 'phones'
                      ? 'تحكم كامل في الماركة، الموديل، المساحة، الصور، الألوان، وسعر الشراء والبيع'
                      : 'أضف كل الأصناف الواردة في الفاتورة مع التكلفة وسعر البيع للجمهور'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleAddItem}
                  className="btn-interactive flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{goodsFocus === 'phones' ? 'إضافة هاتف آخر' : 'إضافة صنف آخر'}</span>
                </button>
              </div>

              {/* Items Accordion List */}
              <div className="space-y-2.5">
                {items.map((item, index) => {
                  const itemVariants = getPurchaseItemVariants(item);
                  const totalPieces = getPurchaseItemTotalQuantity(item);
                  const unitCostNum = Number(item.unitCost);
                  const hasValidCost = item.unitCost !== '' && !isNaN(unitCostNum) && unitCostNum > 0;
                  const salePriceNum = Number(item.suggestedSalePrice);
                  const hasEnteredSalePrice = item.suggestedSalePrice !== '' && !isNaN(salePriceNum) && salePriceNum >= 0;
                  const itemTotal = totalPieces * (unitCostNum || 0);
                  const unitNetProfit = hasValidCost && hasEnteredSalePrice ? (salePriceNum - unitCostNum) : null;
                  const linkedProduct = item.productId ? inventory.find(p => p.id === item.productId) : null;
                  const hasExplicitExpanded = Object.keys(expandedItemIds).length > 0;
                  const isItemExpanded = expandedItemIds[item.id] !== undefined
                    ? Boolean(expandedItemIds[item.id])
                    : (!hasExplicitExpanded && index === 0);
                  const activeColorsPreview = itemVariants.filter(v => (Number(v.quantity) || 0) > 0 && (v.color || '').trim());
                  const isPhonesMode = goodsFocus === 'phones';
                  const isPhoneItem = isPhonesMode;
                  const brandModels = isPhoneItem ? (PHONE_MODELS_BY_BRAND[item.brand] || []) : [];
                  const itemImages = Array.isArray(item.images) ? item.images : [];
                  const imgPanel = imagePanelState[item.id] || { showPanel: false, showUrl: false, urlInput: '' };
                  const isImagePanelOpen = Boolean(imgPanel.showPanel) || itemImages.length > 0;
                  const scopedInventory = isPhonesMode
                    ? inventory.filter(p => p.category === 'phones')
                    : inventory.filter(p => p.category !== 'phones');
                  const baseAccessoryCategories = GOODS_CATEGORIES.filter(cat => cat.id !== 'phones');
                  const presetCategoryIds = new Set(baseAccessoryCategories.map(c => c.id));
                  const extraSavedCategories = Array.from(
                    new Set(
                      inventory
                        .map(p => (p?.category || '').trim())
                        .filter(c => c && c !== 'phones' && !presetCategoryIds.has(c))
                    )
                  ).map(c => ({ id: c, label: c }));
                  const accessoryCategories = [...baseAccessoryCategories, ...extraSavedCategories];

                  return (
                    <div 
                      key={item.id} 
                      className={`rounded-2xl bg-white dark:bg-slate-800 border transition-all shadow-xs overflow-hidden ${
                        isItemExpanded
                          ? 'border-red-300/80 dark:border-red-900/60'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      {/* Accordion Header */}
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
                        className="w-full p-3 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-50/70 dark:hover:bg-slate-800/70 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="w-5 h-5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-400 text-[10px] flex items-center justify-center font-black shrink-0">
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100 truncate">
                                {item.name.trim() || (isPhoneItem ? `هاتف جديد #${index + 1}` : `صنف جديد #${index + 1}`)}
                              </span>
                              {isPhoneItem && item.storage && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400">
                                  {item.storage}
                                </span>
                              )}
                            </div>
                            {!isItemExpanded && activeColorsPreview.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {activeColorsPreview.map((v, vIdx) => (
                                  <span
                                    key={vIdx}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-900 text-[10px] font-bold text-slate-600 dark:text-slate-300"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full border border-black/15 shrink-0"
                                      style={{ backgroundColor: v.hex || '#1e293b' }}
                                    />
                                    <span>{v.color}:</span>
                                    <span className="font-mono">{v.quantity}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-900 text-[11px] font-bold text-slate-700 dark:text-slate-200 font-mono">
                            {totalPieces} قطعة • {formatCurrency(itemTotal)}
                          </span>
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveItem(item.id);
                              }}
                              className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                              title="حذف هذا الصنف من الفاتورة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <ChevronDown
                            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                              isItemExpanded ? 'rotate-180 text-red-500' : ''
                            }`}
                          />
                        </div>
                      </div>

                      {/* Accordion Body */}
                      <div className={`accordion-wrapper ${isItemExpanded ? 'expanded' : 'collapsed'}`}>
                        <div className="accordion-inner">
                          <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-2 border-t border-slate-100 dark:border-slate-700/60 space-y-3">

                      {/* Inventory Picker (scoped strictly to Phones or Accessories) & Category (Accessories only) */}
                      <div className={`grid grid-cols-1 ${!isPhonesMode ? 'sm:grid-cols-3' : ''} gap-3`}>
                        <div className={!isPhonesMode ? 'sm:col-span-2' : ''}>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                            <span>
                              {isPhonesMode ? 'اختيار هاتف مسجل من المخزون (اختياري)' : 'اختيار من المخزون الحالي (اختياري)'}
                            </span>
                            <span className="text-[10px] text-red-600 dark:text-red-400">لزيادة رصيده</span>
                          </label>
                          <select
                            value={item.productId}
                            onChange={(e) => handleItemChange(item.id, 'productId', e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                          >
                            <option value="">
                              {isPhonesMode
                                ? '-- أو تسجيل هاتف جديد بالأسفل --'
                                : '-- أو إضافة صنف جديد بالأسفل --'}
                            </option>
                            {scopedInventory.map(prod => (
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
                                  setItems(prev => prev.map(it => {
                                    if (it.id !== item.id) return it;
                                    if (!nextCustom) {
                                      return {
                                        ...it,
                                        isCustomCategory: false,
                                        category: accessoryCategories.some(c => c.id === it.category) ? it.category : 'accessories'
                                      };
                                    }
                                    return {
                                      ...it,
                                      isCustomCategory: true,
                                      category: accessoryCategories.some(c => c.id === it.category) ? '' : it.category
                                    };
                                  }));
                                }}
                                className="text-[10px] text-red-600 dark:text-red-400 hover:underline font-semibold"
                              >
                                {item.isCustomCategory ? '📋 اختيار' : '✍️ يدوي'}
                              </button>
                            </label>
                            {!item.isCustomCategory ? (
                              <select
                                value={
                                  accessoryCategories.some(c => c.id === item.category)
                                    ? item.category
                                    : 'accessories'
                                }
                                onChange={(e) => handleItemChange(item.id, 'category', e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold cursor-pointer"
                              >
                                {accessoryCategories.map(cat => (
                                  <option key={cat.id} value={cat.id}>{cat.label}</option>
                                ))}
                                <option value="__custom__">✍️ تصنيف آخر (يدوي)...</option>
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={item.category === 'phones' ? '' : (item.category || '')}
                                onChange={(e) => handleItemChange(item.id, 'category', e.target.value)}
                                placeholder="اكتب التصنيف (مثال: ساعات ذكية)..."
                                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                              />
                            )}
                          </div>
                        )}
                      </div>

                      {/* Brand & Model / Product Name */}
                      {!item.productId && (
                        <div className={`grid grid-cols-1 ${isPhonesMode ? 'sm:grid-cols-2' : 'sm:grid-cols-12'} gap-2.5`}>
                          {/* Brand */}
                          <div className={isPhonesMode ? '' : 'sm:col-span-4'}>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                              <span>الماركة / الشركة:</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextCustom = !item.isCustomBrand;
                                  setItems(prev => prev.map(it => {
                                    if (it.id !== item.id) return it;
                                    if (!nextCustom) {
                                      const fallback = isPhoneItem ? 'سامسونج (Samsung)' : 'أنكر (Anker)';
                                      return { ...it, isCustomBrand: false, brand: fallback };
                                    }
                                    return { ...it, isCustomBrand: true };
                                  }));
                                }}
                                className="text-[10px] text-red-600 dark:text-red-400 hover:underline font-semibold"
                              >
                                {item.isCustomBrand ? '📋 اختيار' : '✍️ يدوي'}
                              </button>
                            </label>
                            {!item.isCustomBrand ? (
                              <select
                                value={
                                  (isPhoneItem ? PHONE_MODELS_BY_BRAND[item.brand] : ACCESSORY_BRANDS.includes(item.brand))
                                    ? item.brand
                                    : (isPhoneItem ? 'سامسونج (Samsung)' : '')
                                }
                                onChange={(e) => handleItemChange(item.id, 'brand', e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold cursor-pointer"
                              >
                                {!isPhoneItem && <option value="">-- اختياري --</option>}
                                {isPhoneItem
                                  ? Object.keys(PHONE_MODELS_BY_BRAND).map(b => (
                                      <option key={b} value={b}>{b}</option>
                                    ))
                                  : ACCESSORY_BRANDS.map(b => (
                                      <option key={b} value={b}>{b}</option>
                                    ))
                                }
                                <option value="__custom__">✍️ ماركة أخرى...</option>
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={item.brand || ''}
                                onChange={(e) => handleItemChange(item.id, 'brand', e.target.value)}
                                placeholder={isPhoneItem ? 'مثال: سامسونج، آبل...' : 'مثال: أنكر، جوي روم...'}
                                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                              />
                            )}
                          </div>

                          {/* Model / Product Name */}
                          <div className={isPhonesMode ? '' : 'sm:col-span-5'}>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                              <span>{isPhoneItem ? 'موديل الهاتف *' : 'اسم الصنف بالكامل *'}</span>
                              {isPhoneItem && brandModels.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleItemChange(item.id, 'isCustomModel', !item.isCustomModel)}
                                  className="text-[10px] text-red-600 dark:text-red-400 hover:underline font-semibold"
                                >
                                  {item.isCustomModel ? '📋 اختيار من القائمة' : '✍️ كتابة يدوية'}
                                </button>
                              )}
                            </label>

                            {isPhoneItem && !item.isCustomModel && brandModels.length > 0 ? (
                              <select
                                value={brandModels.includes(item.name) ? item.name : (item.name ? '__custom__' : '')}
                                onChange={(e) => {
                                  if (e.target.value === '__custom__') {
                                    handleItemChange(item.id, 'isCustomModel', true);
                                  } else {
                                    handleItemChange(item.id, 'name', e.target.value);
                                  }
                                }}
                                className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold cursor-pointer"
                                required
                              >
                                <option value="">-- اختر الموديل ({item.brand}) --</option>
                                {brandModels.map(m => (
                                  <option key={m} value={m}>{m}</option>
                                ))}
                                <option value="__custom__">✍️ موديل آخر (كتابة يدوية)...</option>
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={item.name}
                                onChange={(e) => handleItemChange(item.id, 'name', e.target.value)}
                                placeholder={isPhoneItem ? 'مثال: Samsung Galaxy A55 5G' : 'مثال: شاحن سريع 25W Type-C'}
                                className="w-full px-3 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                                required
                              />
                            )}
                          </div>

                          {/* Min Stock Alert inline in Accessories mode to prevent extra row */}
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
                                  className="w-full pl-9 pr-2.5 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                                />
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                                  قطع
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* If picked from inventory, keep editable product name visible */}
                      {item.productId && (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                            اسم الصنف المحدد بالمخزون *
                          </label>
                          <input
                            type="text"
                            value={item.name}
                            onChange={(e) => handleItemChange(item.id, 'name', e.target.value)}
                            className="w-full px-3 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                            required
                          />
                        </div>
                      )}

                      {/* Storage/RAM + Min Stock Alert (Phones mode new items) */}
                      {!item.productId && isPhonesMode && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                              <span>المساحة والرام:</span>
                              <span className="text-[10px] text-slate-400">اختر أو اكتب</span>
                            </label>
                            <input
                              type="text"
                              list={`storage-presets-${item.id}`}
                              value={item.storage || ''}
                              onChange={(e) => handleItemChange(item.id, 'storage', e.target.value)}
                              placeholder="مثال: 256GB / 8GB RAM"
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                            />
                            <datalist id={`storage-presets-${item.id}`}>
                              {STORAGE_PRESETS.map(s => (
                                <option key={s} value={s} />
                              ))}
                            </datalist>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1 flex items-center justify-between">
                              <span className="flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-amber-500" />
                                <span>تنبيه النواقص عند أقل من:</span>
                              </span>
                              <span className="text-[10px] text-amber-600 font-bold">افتراضي: 5 قطع</span>
                            </label>
                            <div className="relative">
                              <NumericInput
                                allowDecimal={false}
                                value={item.minStockAlert ?? 5}
                                onChange={(e) => handleItemChange(item.id, 'minStockAlert', e.target.value)}
                                className="w-full pl-11 pr-3 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                              />
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                                قطع
                              </span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Quantity (inline in Accessories) + Purchase Cost + Public Sale Price + Live Net Profit / Loss Alert */}
                      <div className="space-y-2">
                        <div className={`grid ${isPhonesMode ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'} gap-2.5`}>
                          {!isPhonesMode && (
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                                الكمية (عدد القطع) *
                              </label>
                              <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden h-[34px] sm:h-[38px]">
                                <button
                                  type="button"
                                  onClick={() => updateItemVariants(item.id, () => [{ color: '', hex: '#1e293b', quantity: Math.max(0, totalPieces - 1) }])}
                                  className="w-9 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
                                  title="تقليل قطعة"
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
                                  className="w-full h-full text-xs sm:text-sm font-black font-mono text-center bg-transparent text-slate-900 dark:text-white focus:outline-none"
                                  required
                                />
                                <button
                                  type="button"
                                  onClick={() => updateItemVariants(item.id, () => [{ color: '', hex: '#1e293b', quantity: totalPieces + 1 }])}
                                  className="w-9 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
                                  title="زيادة قطعة"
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
                              className="w-full px-2.5 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold text-red-600 dark:text-red-400 text-center"
                              required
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
                              className={`w-full px-2.5 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-900 border rounded-xl focus:outline-none font-bold text-center ${
                                unitNetProfit !== null && unitNetProfit < 0
                                  ? 'border-rose-500 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/30'
                                  : 'border-slate-200 dark:border-slate-700 text-emerald-600'
                              }`}
                            />
                          </div>
                        </div>

                        {unitNetProfit !== null && unitNetProfit > 0 && (
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold flex flex-wrap items-center justify-between gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-1.5 rounded-xl">
                            <span>
                              صافي الربح من القطعة: <strong className="font-mono">+{formatCurrency(unitNetProfit)}</strong> ({Math.round((unitNetProfit / unitCostNum) * 100)}%)
                            </span>
                            <span className="font-mono">
                              إجمالي ربح ({totalPieces} قطعة): +{formatCurrency(unitNetProfit * totalPieces)}
                            </span>
                          </div>
                        )}

                        {unitNetProfit !== null && unitNetProfit === 0 && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300 font-bold flex flex-wrap items-center justify-between gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3 py-1.5 rounded-xl">
                            <span>سعر البيع يساوي سعر الشراء تماماً (صافي الربح للقطعة: 0 ج.م)</span>
                          </div>
                        )}

                        {unitNetProfit !== null && unitNetProfit < 0 && (
                          <div className="text-[11px] text-rose-700 dark:text-rose-200 font-black flex flex-wrap items-center justify-between gap-2 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 px-3 py-2 rounded-xl">
                            <span className="flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                              <span>تنبيه: سعر البيع أقل من سعر الشراء! كدا ممكن تخسر {formatCurrency(Math.abs(unitNetProfit))} في كل قطعة</span>
                            </span>
                            <span className="font-mono">
                              إجمالي الخسارة المحتملة: -{formatCurrency(Math.abs(unitNetProfit) * totalPieces)}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Multi-color & Quantity Controller (Phones mode only; Accessories quantity is inline above) */}
                      {isPhonesMode && (
                      <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Palette className="w-3.5 h-3.5 text-red-500 shrink-0" />
                            <span className="text-[11px] font-black text-slate-800 dark:text-slate-200">
                              الألوان وعدد القطع
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-black font-mono text-slate-700 dark:text-slate-200">
                              الإجمالي: {totalPieces} {totalPieces === 1 ? 'قطعة' : 'قطع'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleAddItemVariant(item.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-600 dark:text-red-400 border border-slate-200 dark:border-slate-700 text-[11px] font-black transition-colors"
                          >
                            <Plus className="w-3 h-3" />
                            <span>إضافة لون آخر</span>
                          </button>
                        </div>

                        {/* Existing product stock colors quick-pick */}
                        {linkedProduct?.variants?.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-bold text-slate-400">ألوانه بالمخزون:</span>
                            {linkedProduct.variants.map((pv, pvIdx) => (
                              <button
                                key={`${pv.color}-${pvIdx}`}
                                type="button"
                                onClick={() => handleQuickAddProductColor(item.id, pv)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-red-300 dark:hover:border-red-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 transition-colors"
                                title="اضغط لإضافة قطعة من هذا اللون"
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                                  style={{ backgroundColor: pv.hex || '#1e293b' }}
                                />
                                <span>{pv.color}</span>
                                <span className="text-slate-400 font-mono">({pv.quantity})</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Variant Rows */}
                        <div className="space-y-2">
                          {itemVariants.map((variant, vIdx) => (
                            <div
                              key={vIdx}
                              className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 space-y-2"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                {/* Color Picker + Color Name */}
                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                  <input
                                    type="color"
                                    value={variant.hex || '#1e293b'}
                                    onChange={(e) => handleUpdateItemVariant(item.id, vIdx, 'hex', e.target.value)}
                                    className="w-8 h-8 p-0.5 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer bg-white dark:bg-slate-900 shrink-0"
                                    title="اختيار درجة اللون"
                                  />
                                  <input
                                    type="text"
                                    value={variant.color}
                                    onChange={(e) => handleUpdateItemVariant(item.id, vIdx, 'color', e.target.value)}
                                    placeholder={itemVariants.length > 1 ? 'اسم اللون * (مثال: أسود، أزرق...)' : 'اسم اللون (اختياري، مثال: أسود)'}
                                    className="w-full px-2.5 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500/20"
                                  />
                                </div>

                                {/* Piece Count Stepper + Delete */}
                                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                  <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 overflow-hidden">
                                    <button
                                      type="button"
                                      onClick={() => handleStepItemVariantQty(item.id, vIdx, -1)}
                                      className="w-8 h-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                                      title="تقليل قطعة"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <NumericInput
                                      allowDecimal={false}
                                      value={variant.quantity}
                                      onChange={(e) => handleUpdateItemVariant(item.id, vIdx, 'quantity', e.target.value)}
                                      className="w-14 h-8 text-xs font-black font-mono text-center bg-transparent text-slate-900 dark:text-white focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleStepItemVariantQty(item.id, vIdx, 1)}
                                      className="w-8 h-8 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                                      title="زيادة قطعة"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {itemVariants.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveItemVariant(item.id, vIdx)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                      title="حذف هذا اللون"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Quick Color Swatches */}
                              <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                <span className="text-[10px] text-slate-400 shrink-0">ألوان سريعة:</span>
                                {PALETTE_SWATCHES.map((sw) => {
                                  const isPicked = (variant.color || '').trim() === sw.name;
                                  return (
                                    <button
                                      key={sw.name}
                                      type="button"
                                      onClick={() => handlePickItemVariantSwatch(item.id, vIdx, sw)}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 border transition-colors ${
                                        isPicked
                                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                                          : 'bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <span
                                        className="w-2 h-2 rounded-full border border-black/15 shrink-0"
                                        style={{ backgroundColor: sw.hex }}
                                      />
                                      <span>{sw.name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      )}

                      {/* Product Images Upload / Link (Phones mode only) */}
                      {isPhonesMode && !item.productId && (
                        <div className="rounded-xl bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80 p-2.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => updateImagePanel(item.id, { showPanel: !isImagePanelOpen })}
                              className="inline-flex items-center gap-1.5 text-[11px] font-black text-slate-700 dark:text-slate-200 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                            >
                              <ImageIcon className="w-3.5 h-3.5 text-red-500 shrink-0" />
                              <span>صور المنتج (اختياري)</span>
                              {itemImages.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-600 dark:text-red-300 text-[10px] font-mono">
                                  {itemImages.length}
                                </span>
                              )}
                            </button>

                            <div className="flex items-center gap-1.5">
                              <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-red-300 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors">
                                <Upload className="w-3 h-3 text-red-600 shrink-0" />
                                <span>رفع من الجهاز</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  onChange={(e) => handleItemImageUpload(item.id, e)}
                                  className="hidden"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => updateImagePanel(item.id, { showPanel: true, showUrl: !imgPanel.showUrl })}
                                className={`p-1.5 rounded-lg border text-[11px] transition-colors ${
                                  imgPanel.showUrl
                                    ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-600 dark:text-red-400'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                                title="إضافة رابط صورة خارجي"
                              >
                                <Link className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {imgPanel.showUrl && (
                            <div className="flex items-center gap-2">
                              <input
                                type="url"
                                value={imgPanel.urlInput || ''}
                                onChange={(e) => updateImagePanel(item.id, { urlInput: e.target.value })}
                                placeholder="الصق رابط الصورة المباشر (https://...)..."
                                className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleItemAddImageUrl(item.id)}
                                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold shrink-0"
                              >
                                إضافة
                              </button>
                            </div>
                          )}

                          {isImagePanelOpen && itemImages.length > 0 && (
                            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                              {itemImages.map((img, imgIdx) => (
                                <div
                                  key={imgIdx}
                                  className={`group relative rounded-lg border overflow-hidden aspect-square bg-white dark:bg-slate-900 flex items-center justify-center p-1 ${
                                    imgIdx === 0 ? 'border-red-500 ring-1 ring-red-500/40' : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  <img src={img} alt={`item-${index}-${imgIdx}`} className="w-full h-full object-contain rounded" />
                                  <span className={`absolute top-0.5 right-0.5 px-1 rounded text-[8px] font-black ${
                                    imgIdx === 0 ? 'bg-red-600 text-white' : 'bg-slate-900/80 text-white'
                                  }`}>
                                    {imgIdx === 0 ? 'رئيسية' : imgIdx}
                                  </span>
                                  <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                                    {imgIdx !== 0 && (
                                      <button
                                        type="button"
                                        onClick={() => handleItemSetMainImage(item.id, imgIdx)}
                                        className="p-1 rounded bg-white text-slate-900 hover:text-red-600"
                                        title="تعيين كصورة رئيسية"
                                      >
                                        <Star className="w-3 h-3" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleItemRemoveImage(item.id, imgIdx)}
                                      className="p-1 rounded bg-rose-600 text-white hover:bg-rose-700"
                                      title="حذف الصورة"
                                    >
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
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Checkbox: Auto-update inventory */}
              <label className="flex items-center gap-2 p-3 bg-red-50/60 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateInventory}
                  onChange={(e) => setUpdateInventory(e.target.checked)}
                  className="w-4 h-4 text-red-600 rounded-md focus:ring-red-500"
                />
                <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                  تحديث وزيادة كميات المخزون فورياً عند حفظ الفاتورة (موصى به)
                </span>
              </label>
            </div>
          )}

          {/* SECTION C: GENERAL EXPENSES */}
          {purchaseType === 'general_expense' && (
            <div className="space-y-3 bg-slate-50 dark:bg-slate-800/40 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800">
              <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-500" />
                <span>تفاصيل المصروف أو المشترى العام</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    تصنيف المصروف *
                  </label>
                  <select
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:outline-none font-bold"
                  >
                    {EXPENSE_CATEGORIES.map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    قيمة المصروف (ج.م) *
                  </label>
                  <NumericInput
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    placeholder="مثال: 500"
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:outline-none font-bold text-amber-600 dark:text-amber-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  بيان وتفاصيل المصروف *
                </label>
                <input
                  type="text"
                  value={expenseStatement}
                  onChange={(e) => setExpenseStatement(e.target.value)}
                  placeholder="مثال: فاتورة كهرباء المحل لشهر نوفمبر، أكياس هدايا، صيانة كشافات..."
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500/20 focus:outline-none"
                  required
                />
              </div>
            </div>
          )}

          {/* 3. Payment Method & Settlement (طريقة السداد والخصم من رأس المال) */}
          <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-emerald-600" />
                  <span>طريقة السداد والخصم من الخزينة ورأس المال</span>
                </h3>
                <span className="text-[10px] text-slate-500">
                  سيتم خصم المبلغ المسدد تلقائياً من خزينة المحل المختارة
                </span>
              </div>

              <div className="text-right">
                <span className="text-[10px] text-slate-400 block">إجمالي الفاتورة:</span>
                <span className="text-sm sm:text-base font-black text-red-600 dark:text-red-400">
                  {formatCurrency(totalInvoiceAmount)}
                </span>
              </div>
            </div>

            {/* Payment Method Selector Grid */}
            {(() => {
              const canPayViaInstapayMethod = !isInstapayLiquidity;
              return (
            <div
              className={`grid gap-2 ${
                isCashWalkin
                  ? (canPayViaInstapayMethod ? 'grid-cols-2' : 'grid-cols-1')
                  : (purchaseType === 'cash_liquidity' || !canPayViaInstapayMethod)
                  ? 'grid-cols-2 sm:grid-cols-5'
                  : 'grid-cols-2 sm:grid-cols-6'
              }`}
            >
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  paymentMethod === 'cash'
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-black shadow-xs ring-2 ring-emerald-500/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <DollarSign className="w-4 h-4 mx-auto mb-1 text-emerald-600" />
                <span className="text-xs block">كاش الدرج</span>
                <span className="text-[10px] font-mono opacity-80">{formatCurrency(treasury?.drawerCash || 0)}</span>
              </button>

              {canPayViaInstapayMethod && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod('instapay')}
                  className={`p-2.5 rounded-xl border text-center transition-all ${
                    paymentMethod === 'instapay'
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black shadow-xs ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Smartphone className="w-4 h-4 mx-auto mb-1 text-blue-600" />
                  <span className="text-xs block">إنستاباي</span>
                  <span className="text-[10px] font-mono opacity-80">{formatCurrency(treasury?.instapay || 0)}</span>
                </button>
              )}

              {!isCashWalkin && (
                <>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('bank')}
                    className={`p-2.5 rounded-xl border text-center transition-all ${
                      paymentMethod === 'bank'
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black shadow-xs ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Landmark className="w-4 h-4 mx-auto mb-1 text-blue-600" />
                    <span className="text-xs block">حساب بنكي</span>
                    <span className="text-[10px] font-mono opacity-80">{formatCurrency(treasury?.bankAccounts || 0)}</span>
                  </button>

                  {purchaseType !== 'cash_liquidity' && (
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('wallet')}
                      className={`p-2.5 rounded-xl border text-center transition-all ${
                        paymentMethod === 'wallet'
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-black shadow-xs ring-2 ring-rose-500/20'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Wallet className="w-4 h-4 mx-auto mb-1 text-rose-600" />
                      <span className="text-xs block">فودافون كاش</span>
                      <span className="text-[10px] font-mono opacity-80">{formatCurrency(treasury?.vodafoneCash || 0)}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('partial')}
                    className={`p-2.5 rounded-xl border text-center transition-all ${
                      paymentMethod === 'partial'
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black shadow-xs ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Layers className="w-4 h-4 mx-auto mb-1 text-blue-600" />
                    <span className="text-xs block">سداد جزئي</span>
                    <span className="text-[10px] opacity-75">
                      {isBalanceTopUp && liquiditySourceType === 'registered_client' ? 'جزء + لحساب العميل' : 'جزء + آجل'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('credit')}
                    className={`p-2.5 rounded-xl border text-center transition-all ${
                      paymentMethod === 'credit'
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 font-black shadow-xs ring-2 ring-amber-500/20'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Clock className="w-4 h-4 mx-auto mb-1 text-amber-600" />
                    <span className="text-xs block">آجل بالكامل</span>
                    <span className="text-[10px] opacity-75">
                      {isBalanceTopUp && liquiditySourceType === 'registered_client' ? 'لحساب العميل / خصم دينه' : 'دين على المحل'}
                    </span>
                  </button>
                </>
              )}
            </div>
              );
            })()}

            {/* Instant Balance picker (فوري / أوباي / مصاري) */}
            {!isCashWalkin && (
              <div className="mt-2">
                <InstantMasterPicker
                  paymentMethod={paymentMethod}
                  onSelectMethod={(key, defaultId) => {
                    setPaymentMethod(key);
                    if (defaultId) setSelectedInstantAccountId(defaultId);
                  }}
                  selectedAccountId={selectedInstantAccountId}
                  onSelectAccountId={setSelectedInstantAccountId}
                  accounts={isInstantLiquidity ? instantBalanceAccounts.filter(a => a.id !== targetInstantAccountId) : instantBalanceAccounts}
                />
              </div>
            )}

            {/* Partial Payment Amount and Channel Input */}
            {paymentMethod === 'partial' && (
              <div className="p-3 bg-blue-50/60 dark:bg-blue-950/30 rounded-xl border border-blue-200 dark:border-blue-900/40 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      المبلغ المدفوع حالياً (ج.م) *:
                    </label>
                    <div className="flex items-center gap-2">
                      <NumericInput
                        value={customPaidAmount}
                        onChange={(e) => setCustomPaidAmount(e.target.value)}
                        placeholder="أدخل المبلغ المدفوع..."
                        className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold text-emerald-600"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setCustomPaidAmount(Math.round(totalInvoiceAmount / 2))}
                        className="px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-bold hover:bg-slate-50"
                      >
                        50%
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      الخزينة المخصوم منها الدفعة *:
                    </label>
                    <select
                      value={selectedPaidChannel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedPaidChannel(val);
                        if (isInstantMethodKey(val)) {
                          const pool = isInstantLiquidity
                            ? instantBalanceAccounts.filter(a => a.id !== targetInstantAccountId)
                            : instantBalanceAccounts;
                          const first = getMasterAccountsForProvider(pool, val)[0];
                          setSelectedInstantAccountId(first?.id || '');
                        }
                      }}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none font-bold"
                    >
                      <option value="drawerCash">كاش الدرج والخزينة ({formatCurrency(treasury?.drawerCash || 0)})</option>
                      {!isInstapayLiquidity && (
                        <option value="instapay">حساب إنستاباي ({formatCurrency(treasury?.instapay || 0)})</option>
                      )}
                      <option value="bankAccounts">حساب بنكي ({formatCurrency(treasury?.bankAccounts || 0)})</option>
                      {purchaseType !== 'cash_liquidity' && (
                        <option value="vodafoneCash">فودافون كاش ومحافظ المحمول ({formatCurrency(treasury?.vodafoneCash || 0)})</option>
                      )}
                      {!isCashWalkin && (
                        <>
                          <option value="fawry">فوري (ماستر)</option>
                          <option value="obay">أوباي (ماستر)</option>
                          <option value="masary">مصاري (ماستر)</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {!isCashWalkin && isInstantMethodKey(selectedPaidChannel) && (() => {
                  const pool = isInstantLiquidity
                    ? instantBalanceAccounts.filter(a => a.id !== targetInstantAccountId)
                    : instantBalanceAccounts;
                  const partialMasters = getMasterAccountsForProvider(pool, selectedPaidChannel);
                  const providerName = selectedPaidChannel === 'fawry' ? 'فوري' : selectedPaidChannel === 'obay' ? 'أوباي' : 'مصاري';
                  return (
                    <div className="pt-2 border-t border-blue-200/70 dark:border-blue-800/50 space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        اختر رقم ماستر {providerName} المخصوم منه الدفعة:
                      </label>
                      {partialMasters.length === 0 ? (
                        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          لا يوجد رقم ماستر مسجل لـ {providerName}.
                        </p>
                      ) : (
                        <select
                          value={selectedInstantAccountId}
                          onChange={(e) => setSelectedInstantAccountId(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl focus:outline-none"
                          required
                        >
                          {partialMasters.map(acc => (
                            <option key={acc.id} value={acc.id}>
                              {acc.label?.trim() || acc.phoneNumber} ({acc.phoneNumber}) — رصيد: {formatCurrency(acc.balance)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* InstaPay Account Selection (Full or Partial via InstaPay) */}
            {isPayingViaInstapay && (
              <div className="p-3.5 bg-blue-50/70 dark:bg-blue-950/30 rounded-2xl border border-blue-200 dark:border-blue-900/50 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-blue-600" />
                    <span>اختر حساب إنستاباي المحول منه (يخصم من الحساب ومن إجمالي إنستاباي):</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setActiveModal('addInstapayAccount')}
                    className="text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:underline shrink-0"
                  >
                    + إضافة حساب
                  </button>
                </div>

                {(() => {
                  const sourceInstapayList = isInstapayLiquidity
                    ? instapayAccounts.filter(a => a.id !== targetInstapayAccountId)
                    : instapayAccounts;
                  return sourceInstapayList.length === 0 ? (
                    <div className="text-xs font-bold text-amber-600 dark:text-amber-400 py-1.5">
                      لا توجد حسابات إنستاباي أخرى مسجلة حالياً — سيتم الخصم من إجمالي إنستاباي العام.
                    </div>
                  ) : (
                    <>
                      <select
                        value={selectedInstapayAccountId}
                        onChange={(e) => setSelectedInstapayAccountId(e.target.value)}
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl focus:outline-none font-bold"
                        required
                      >
                        {sourceInstapayList.map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.accountName} ({acc.bankName}){acc.handle ? ` - ${acc.handle}` : ''} [المتاح: {formatCurrency(acc.balance || 0)}] {acc.isDefault ? '★ افتراضي' : ''}
                          </option>
                        ))}
                      </select>
                      {(() => {
                        const chosenAcc = sourceInstapayList.find(a => a.id === selectedInstapayAccountId);
                      if (!chosenAcc) return null;
                      const bal = Number(chosenAcc.balance) || 0;
                      const after = bal - totalInstapayWithFee;
                      return (
                        <div className="flex items-center justify-between text-[11px] px-2 pt-1 text-blue-800 dark:text-blue-300">
                          <span>
                            رصيد الحساب: <strong className="font-mono">{formatCurrency(bal)}</strong>
                          </span>
                          <span className={after < 0 ? 'text-rose-600 font-black' : 'text-emerald-600 dark:text-emerald-400 font-bold'}>
                            المتبقي بالحساب بعد السداد: <strong className="font-mono">{formatCurrency(after)}</strong>
                          </span>
                        </div>
                      );
                    })()}
                  </>
                  );
                })()}

                {isBalanceTopUp && (
                  <InstapayFeeControl
                    amount={finalPaidAmount}
                    ratePerThousand={instapayFeeRate}
                    onChangeRate={setInstapayFeeRate}
                    className="mt-2 bg-white/80 dark:bg-slate-900/70"
                  />
                )}
              </div>
            )}

            {/* Wallet Selection if paying via Shop Wallet (Full or Partial) */}
            {isPayingViaWallet && (
              <div className="p-3.5 bg-rose-50/70 dark:bg-rose-950/30 rounded-2xl border border-rose-200 dark:border-rose-900/50 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-rose-600" />
                    <span>اختر خط فودافون كاش المحول منه (يخصم من الخط ومن إجمالي فودافون كاش):</span>
                  </label>
                  <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    {shopWallets.length} خط متاح
                  </span>
                </div>
                <select
                  value={selectedWalletId}
                  onChange={(e) => setSelectedWalletId(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl focus:outline-none font-bold"
                  required
                >
                  {shopWallets.map(w => {
                    const stats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                    return (
                      <option key={w.id} value={w.id}>
                        {w.label} - ({formatPhoneLtr(w.phoneNumber)}) [السيولة: {formatCurrency(w.balance || 0)} | متاح تحويل اليوم: {formatCurrency(stats.availableToTransfer)}]
                      </option>
                    );
                  })}
                </select>
                {(() => {
                  const chosenWallet = shopWallets.find(w => w.id === selectedWalletId);
                  if (!chosenWallet) return null;
                  const bal = Number(chosenWallet.balance) || 0;
                  const after = bal - effectiveWalletPaid;
                  return (
                    <div className="flex items-center justify-between text-[11px] px-2 pt-1 text-rose-800 dark:text-rose-300">
                      <span>
                        الرصيد الحالي بالخط: <strong className="font-mono">{formatCurrency(bal)}</strong>
                      </span>
                      <span className={after < 0 ? 'text-rose-600 font-black' : 'text-emerald-600 dark:text-emerald-400 font-bold'}>
                        المتبقي بالخط بعد السداد: <strong className="font-mono">{formatCurrency(after)}</strong>
                      </span>
                    </div>
                  );
                })()}

                <div className="pt-2 border-t border-rose-200/60 dark:border-rose-900/50">
                  <ClientCommissionControl
                    compact={false}
                    allowNone
                    baseAmount={finalPaidAmount}
                    commission={walletPayCommission}
                    summaryLabel="المخصوم من الخط"
                  />
                </div>
              </div>
            )}

            {/* Summary Box: Paid vs Remaining */}
            <div className="grid grid-cols-2 gap-3 p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-700">
              <div className="text-center">
                <span className="text-[10px] text-slate-400 block">
                  {instapayFeeCalc.feeAmount > 0 ? 'إجمالي المخصوم (شامل رسوم إنستاباي):' : 'المبلغ المدفوع (مخصوم من رأس المال):'}
                </span>
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(effectiveRequiredSourceAmount)}
                </span>
              </div>
              <div className="text-center border-r border-slate-200 dark:border-slate-800">
                <span className="text-[10px] text-slate-400 block">المتبقي (الآجل على المحل):</span>
                <span className={`text-sm font-black ${remainingDebt > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}>
                  {remainingDebt > 0 ? formatCurrency(remainingDebt) : 'خالص بالكامل'}
                </span>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                ملاحظات أو شروط السداد (اختياري)
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="أي ملاحظات حول الضمان، ميعاد سداد الآجل، تفاصيل التوريد..."
                rows={2}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none resize-none"
              />
            </div>
          </div>

          {/* Insufficient Balance / Limit Alert */}
          {isPurchaseBlocked && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200 flex items-start gap-2.5 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-black">
                  {isPurchaseInsufficient
                    ? `⚠️ الرصيد المتاح في ${purchaseSourceLabel} غير كافٍ لسداد هذه الفاتورة!`
                    : `⚠️ ليميت خط ${chosenWalletObj?.label} المتبقي غير كافٍ!`}
                </div>
                <p className="font-semibold">
                  {isPurchaseInsufficient ? (
                    <>
                      المبلغ المطلوب (<span className="font-mono font-black">{formatCurrency(effectiveRequiredSourceAmount)}</span>) أكبر من المتاح (<span className="font-mono font-black">{formatCurrency(purchaseSourceAvailable)}</span>). يمكنك اختيار حساب آخر أو تسجيل الفاتورة كـ <strong>سداد جزئي / آجل</strong>.
                    </>
                  ) : isPurchaseDailyExceeded ? (
                    <>
                      المتبقي من الحد اليومي للتحويل من الخط (<span className="font-mono font-black">{formatCurrency(chosenWalletStats?.remainingDailyTransfer || 0)}</span> من أصل 60,000 ج.م) أقل من المبلغ المطلوب (<span className="font-mono font-black">{formatCurrency(finalPaidAmount)}</span>).
                    </>
                  ) : (
                    <>
                      المتبقي من الليميت الشهري للمحفظة (<span className="font-mono font-black">{formatCurrency(chosenWalletStats?.remainingLimit || 0)}</span>) أقل من المبلغ المطلوب دفعه (<span className="font-mono font-black">{formatCurrency(finalPaidAmount)}</span>).
                    </>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Footer Submit Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={isPurchaseBlocked}
              className={`btn-interactive flex items-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs sm:text-sm font-black transition-all ${
                isPurchaseBlocked
                  ? 'bg-slate-400 dark:bg-slate-700 opacity-50 cursor-not-allowed shadow-none'
                  : 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 shadow-md shadow-red-600/25'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {purchaseType === 'cash_liquidity'
                  ? 'تأكيد شراء وشحن رصيد الكاش'
                  : isInstantLiquidity
                  ? `تأكيد شراء وشحن رصيد ${INSTANT_PROVIDERS[instantProvider]?.label || 'فوري / أوباي / مصاري'}`
                  : isInstapayLiquidity
                  ? 'تأكيد شراء وشحن رصيد إنستاباي'
                  : 'تأكيد وحفظ الفاتورة'}
              </span>
            </button>
          </div>

        </form>

      </div>
    </dialog>
  );
}
