import {
  calculateWalletStats,
  calculateMultiplierCommission,
  resolveEntityCommissionPreset,
  normalizeClientTier
} from './formatters';
import {
  INSTANT_PROVIDERS,
  calculateInstantLiquidityCost,
  calculateBalancePurchaseCost
} from './instantBalance';
import {
  createDefaultVariantRow,
  getPurchaseItemTotalQuantity,
  validateAndNormalizeItemVariants
} from './purchaseVariants';

export const GOODS_CATEGORIES = [
  { id: 'phones', label: 'أجهزة هواتف ذكية' },
  { id: 'accessories', label: 'إكسسوارات عامة' },
  { id: 'chargers', label: 'شواحن وكابلات' },
  { id: 'earphones', label: 'سماعات وإيربودز' },
  { id: 'cases', label: 'جرابات وكفرات' },
  { id: 'screen_protectors', label: 'اسكرينات حماية' },
  { id: 'powerbanks', label: 'باور بانك وبطاريات' },
  { id: 'memory', label: 'فلاشات وكروت ميموري' },
  { id: 'services', label: 'خطوط وكروت شحن' }
];

export const EXPENSE_CATEGORIES = [
  { id: 'electricity', label: 'كهرباء ومرافق عامة' },
  { id: 'rent', label: 'إيجار المحل' },
  { id: 'maintenance', label: 'صيانة وتجهيزات' },
  { id: 'hospitality', label: 'بوفيه ومشروبات وضيافة' },
  { id: 'printing', label: 'أكياس ومطبوعات ودعاية' },
  { id: 'salaries', label: 'رواتب وعمالة ومكافآت' },
  { id: 'transport', label: 'شحن ونقل وبضاعة' },
  { id: 'internet', label: 'إنترنت واشتراكات هاتف' },
  { id: 'other', label: 'نثريات ومصروفات أخرى' }
];

export function formatLocalDateTimeInput(dateObj = new Date()) {
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const min = String(dateObj.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function buildPurchaseInvoiceNumber(type) {
  let prefix = 'PUR';
  if (type === 'general_expense') prefix = 'EXP';
  else if (type === 'cash_liquidity') prefix = 'CASH';
  else if (type === 'instant_liquidity') prefix = 'INST';
  else if (type === 'instapay_liquidity') prefix = 'INSTA';
  const yyyy = new Date().getFullYear();
  return `${prefix}-${yyyy}-${Math.floor(100 + Math.random() * 900)}`;
}

export function createGoodsPurchaseItem(id, cat = 'accessories', overrides = {}) {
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

export function isInstantPaymentMethodKey(method) {
  return method === 'fawry' || method === 'obay' || method === 'masary';
}

export function computePurchaseMetrics({
  purchaseType,
  items,
  cashCostAmount,
  purchasedCashAmount,
  cashCommissionMode,
  cashCommissionFactor,
  purchasedInstantAmount,
  instantCommissionMode,
  instantCommissionFactor,
  purchasedInstapayAmount,
  instapayBuyCommissionMode,
  instapayBuyCommissionFactor,
  expenseAmount,
  paymentMethod,
  customPaidAmount,
  selectedPaidChannel,
  liquiditySourceType,
  instapayFeeRate,
  calculateInstapayFeeFn,
  walletPayCommissionMode,
  walletPayCommissionFactor,
  selectedWalletId,
  selectedInstapayAccountId,
  selectedInstantAccountId,
  targetWalletId,
  shopWallets = [],
  instapayAccounts = [],
  instantBalanceAccounts = [],
  treasury = {},
  transactions = []
}) {
  const calculatedGoodsTotal = (items || []).reduce((sum, item) => {
    const q = getPurchaseItemTotalQuantity(item);
    const c = Number(item.unitCost) || 0;
    return sum + q * c;
  }, 0);

  const rawCashCost =
    purchaseType === 'cash_liquidity'
      ? Number(cashCostAmount) || Number(purchasedCashAmount) || 0
      : 0;
  const cashCommCalc =
    purchaseType === 'cash_liquidity'
      ? calculateMultiplierCommission(rawCashCost, cashCommissionMode, cashCommissionFactor)
      : { finalAmount: 0, commissionAmount: 0, effectiveMode: 'none' };
  const cashCommissionAmt =
    purchaseType === 'cash_liquidity' && cashCommissionMode !== 'none'
      ? cashCommCalc.commissionAmount
      : 0;
  const effectiveCashCostAmount =
    purchaseType === 'cash_liquidity'
      ? (cashCommissionMode === 'none' ? rawCashCost : cashCommCalc.finalAmount)
      : 0;

  const isInstantLiquidity = purchaseType === 'instant_liquidity';
  const isInstapayLiquidity = purchaseType === 'instapay_liquidity';
  const isBalanceTopUp =
    purchaseType === 'cash_liquidity' || isInstantLiquidity || isInstapayLiquidity;

  const instantCostCalc = isInstantLiquidity
    ? calculateInstantLiquidityCost(
        purchasedInstantAmount,
        instantCommissionMode,
        instantCommissionFactor
      )
    : {
        receivedBalance: 0,
        totalCost: 0,
        commissionAmount: 0,
        effectiveMode: 'deduct',
        factorNum: 0.999,
        spreadProfit: 0
      };

  const instapayBuyCostCalc = isInstapayLiquidity
    ? calculateBalancePurchaseCost(
        purchasedInstapayAmount,
        instapayBuyCommissionMode,
        instapayBuyCommissionFactor
      )
    : {
        receivedBalance: 0,
        totalCost: 0,
        commissionAmount: 0,
        effectiveMode: 'none',
        factorNum: 1,
        spreadProfit: 0
      };

  const totalInvoiceAmount =
    purchaseType === 'inventory_goods'
      ? calculatedGoodsTotal
      : purchaseType === 'cash_liquidity'
      ? effectiveCashCostAmount
      : isInstantLiquidity
      ? instantCostCalc.totalCost
      : isInstapayLiquidity
      ? instapayBuyCostCalc.totalCost
      : Number(expenseAmount) || 0;

  let finalPaidAmount = 0;
  if (
    paymentMethod === 'cash' ||
    paymentMethod === 'wallet' ||
    paymentMethod === 'instapay' ||
    paymentMethod === 'bank' ||
    isInstantPaymentMethodKey(paymentMethod)
  ) {
    finalPaidAmount = totalInvoiceAmount;
  } else if (paymentMethod === 'credit') {
    finalPaidAmount = 0;
  } else if (paymentMethod === 'partial') {
    finalPaidAmount = Math.min(totalInvoiceAmount, Math.max(0, Number(customPaidAmount) || 0));
  }
  const remainingDebt = Math.max(0, totalInvoiceAmount - finalPaidAmount);

  const channelMap = {
    cash: 'drawerCash',
    wallet: 'vodafoneCash',
    instapay: 'instapay',
    bank: 'bankAccounts',
    fawry: 'instantBalance',
    obay: 'instantBalance',
    masary: 'instantBalance'
  };
  const effectivePaidChannel =
    paymentMethod === 'partial'
      ? isInstantPaymentMethodKey(selectedPaidChannel)
        ? 'instantBalance'
        : selectedPaidChannel
      : channelMap[paymentMethod] || 'drawerCash';

  const isCashWalkin = isBalanceTopUp && liquiditySourceType === 'walkin_client';
  const isPayingViaWallet =
    (paymentMethod === 'wallet' ||
      (paymentMethod === 'partial' && selectedPaidChannel === 'vodafoneCash')) &&
    purchaseType !== 'cash_liquidity';
  const isPayingViaInstapay =
    (paymentMethod === 'instapay' ||
      (paymentMethod === 'partial' && selectedPaidChannel === 'instapay')) &&
    !isInstapayLiquidity;
  const isPayingViaInstant =
    (isInstantPaymentMethodKey(paymentMethod) ||
      (paymentMethod === 'partial' && isInstantPaymentMethodKey(selectedPaidChannel))) &&
    !isCashWalkin &&
    !isInstantLiquidity;

  const chosenInstantObj = isPayingViaInstant
    ? instantBalanceAccounts.find((a) => a.id === selectedInstantAccountId) || null
    : null;

  const instapayFeeCalc =
    isBalanceTopUp && isPayingViaInstapay && finalPaidAmount > 0 && calculateInstapayFeeFn
      ? calculateInstapayFeeFn(finalPaidAmount, instapayFeeRate)
      : { feeAmount: 0, rateNum: 0, totalWithFee: finalPaidAmount };
  const totalInstapayWithFee = isPayingViaInstapay ? instapayFeeCalc.totalWithFee : finalPaidAmount;

  const walletCommCalc = isPayingViaWallet
    ? calculateMultiplierCommission(finalPaidAmount, walletPayCommissionMode, walletPayCommissionFactor)
    : { finalAmount: finalPaidAmount, commissionAmount: 0, effectiveMode: 'none' };
  const effectiveWalletPaid =
    isPayingViaWallet && walletPayCommissionMode !== 'none'
      ? walletCommCalc.finalAmount
      : finalPaidAmount;

  const chosenWalletObj = isPayingViaWallet
    ? shopWallets.find((w) => w.id === selectedWalletId) || null
    : null;
  const chosenInstapayObj = isPayingViaInstapay
    ? instapayAccounts.find((a) => a.id === selectedInstapayAccountId) || null
    : null;
  const chosenWalletStats = chosenWalletObj
    ? calculateWalletStats({ ...chosenWalletObj, isShopWallet: true }, transactions)
    : null;

  const purchaseSourceAvailable =
    finalPaidAmount <= 0
      ? Infinity
      : isPayingViaWallet
      ? (chosenWalletObj ? Number(chosenWalletObj.balance) || 0 : Number(treasury?.vodafoneCash) || 0)
      : isPayingViaInstapay
      ? (chosenInstapayObj ? Number(chosenInstapayObj.balance) || 0 : Number(treasury?.instapay) || 0)
      : isPayingViaInstant && chosenInstantObj
      ? Number(chosenInstantObj.balance) || 0
      : Number(treasury?.[effectivePaidChannel]) || 0;

  const effectiveRequiredSourceAmount = isPayingViaInstapay
    ? totalInstapayWithFee
    : isPayingViaWallet
    ? effectiveWalletPaid
    : finalPaidAmount;

  const purchaseSourceLabel = isPayingViaWallet
    ? chosenWalletObj
      ? `خط فودافون كاش (${chosenWalletObj.label})`
      : 'فودافون كاش'
    : isPayingViaInstapay
    ? chosenInstapayObj
      ? `حساب إنستاباي (${chosenInstapayObj.accountName})`
      : 'إنستاباي'
    : isPayingViaInstant
    ? chosenInstantObj
      ? `${chosenInstantObj.label || chosenInstantObj.phoneNumber}`
      : 'رصيد فوري / مصاري / أوباي'
    : effectivePaidChannel === 'bankAccounts'
    ? 'الحساب البنكي'
    : 'كاش الدرج';

  const targetLiquidityWalletObj =
    purchaseType === 'cash_liquidity' && targetWalletId
      ? shopWallets.find((w) => w.id === targetWalletId) || null
      : null;
  const targetLiquidityStats = targetLiquidityWalletObj
    ? calculateWalletStats({ ...targetLiquidityWalletObj, isShopWallet: true }, transactions)
    : null;
  const numPurchasedCash =
    purchaseType === 'cash_liquidity' ? Number(purchasedCashAmount) || 0 : 0;
  const isTargetLiquidityOverCap = Boolean(
    purchaseType === 'cash_liquidity' &&
      targetLiquidityStats &&
      numPurchasedCash > 0 &&
      (numPurchasedCash > targetLiquidityStats.remainingIncomingLimit ||
        (Number(targetLiquidityWalletObj?.balance) || 0) + numPurchasedCash >
          (targetLiquidityStats.monthlyReceiveLimit || 200000))
  );

  const isPurchaseInsufficient =
    effectiveRequiredSourceAmount > 0 &&
    effectiveRequiredSourceAmount > purchaseSourceAvailable;
  const isPurchaseDailyExceeded = Boolean(
    isPayingViaWallet &&
      chosenWalletStats &&
      finalPaidAmount > 0 &&
      finalPaidAmount > chosenWalletStats.remainingDailyTransfer
  );
  const isPurchaseLimitExceeded = Boolean(
    isPayingViaWallet &&
      chosenWalletStats &&
      finalPaidAmount > 0 &&
      (finalPaidAmount > chosenWalletStats.remainingLimit || isPurchaseDailyExceeded)
  );
  const isPurchaseBlocked = isPurchaseInsufficient || isPurchaseLimitExceeded;

  return {
    calculatedGoodsTotal,
    rawCashCost,
    cashCommCalc,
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
    isPayingViaInstant,
    chosenInstantObj,
    instapayFeeCalc,
    totalInstapayWithFee,
    walletCommCalc,
    effectiveWalletPaid,
    chosenWalletObj,
    chosenInstapayObj,
    chosenWalletStats,
    purchaseSourceAvailable,
    effectiveRequiredSourceAmount,
    purchaseSourceLabel,
    targetLiquidityWalletObj,
    targetLiquidityStats,
    isTargetLiquidityOverCap,
    isPurchaseInsufficient,
    isPurchaseDailyExceeded,
    isPurchaseLimitExceeded,
    isPurchaseBlocked
  };
}

export function buildGoodsFinalItems({ items, goodsFocus }) {
  return (items || []).map((it) => {
    const isPhoneSave = goodsFocus === 'phones';
    const effectiveItem = isPhoneSave
      ? it
      : {
          ...it,
          variants: [
            {
              color: '',
              hex: '#1e293b',
              quantity: getPurchaseItemTotalQuantity(it)
            }
          ]
        };
    const normalized = validateAndNormalizeItemVariants(effectiveItem);
    const totalQty = normalized.totalQuantity;
    const unitCost = Number(it.unitCost);
    return {
      productId: it.productId || null,
      name: it.name.trim(),
      category: isPhoneSave
        ? 'phones'
        : (it.category && it.category !== 'phones' ? it.category.trim() : '') || 'accessories',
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
}

export function matchesPurchaseInventoryQuery(product, rawQuery) {
  const q = String(rawQuery || '').trim().toLowerCase();
  if (!q) return false;
  const variantColors = (product?.variants || [])
    .map((v) => v?.color || '')
    .join(' ');
  const haystack = `${product?.name || ''} ${product?.brand || ''} ${product?.storage || ''} ${product?.category || ''} ${variantColors}`.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((tok) => haystack.includes(tok));
}

export function resolveScopedGoodsSearch({ inventory = [], goodsFocus = 'accessories', searchQuery = '' }) {
  const q = String(searchQuery || '').trim();
  if (!q) {
    return { nextFocus: goodsFocus, matches: [], otherTabCount: 0, didAutoSwitch: false };
  }
  const phoneMatches = [];
  const accessoryMatches = [];
  (inventory || []).forEach((p) => {
    if (!matchesPurchaseInventoryQuery(p, q)) return;
    if (p?.category === 'phones') phoneMatches.push(p);
    else accessoryMatches.push(p);
  });

  if (goodsFocus === 'phones') {
    if (phoneMatches.length === 0 && accessoryMatches.length > 0) {
      return {
        nextFocus: 'accessories',
        matches: accessoryMatches,
        otherTabCount: 0,
        didAutoSwitch: true
      };
    }
    return {
      nextFocus: 'phones',
      matches: phoneMatches,
      otherTabCount: accessoryMatches.length,
      didAutoSwitch: false
    };
  }

  if (phoneMatches.length > 0 && accessoryMatches.length === 0) {
    return {
      nextFocus: 'phones',
      matches: phoneMatches,
      otherTabCount: 0,
      didAutoSwitch: true
    };
  }
  return {
    nextFocus: 'accessories',
    matches: accessoryMatches,
    otherTabCount: phoneMatches.length,
    didAutoSwitch: false
  };
}

export function resolveSupplierPurchaseCommission(supplier, purchaseType) {
  const isInstant = purchaseType === 'instant_liquidity';
  const isInstapay = purchaseType === 'instapay_liquidity';
  const fallbackFactor = isInstant ? '1.001' : '0.99';
  const preset = resolveEntityCommissionPreset(supplier, fallbackFactor);
  if (preset.mode !== 'none') {
    if (isInstant) {
      return preset.mode === 'add'
        ? { mode: 'add', factor: preset.factor }
        : { mode: 'none', factor: '1.001' };
    }
    return { mode: preset.mode, factor: preset.factor };
  }
  if (isInstant) return { mode: 'none', factor: '1.001' };
  if (isInstapay) return { mode: 'none', factor: '0.99' };
  return { mode: 'deduct', factor: '0.99' };
}

export function resolveClientPurchaseCommission(client, purchaseType) {
  const isInstapay = purchaseType === 'instapay_liquidity';
  if (!client) {
    return isInstapay ? { mode: 'none', factor: '0.99' } : { mode: 'deduct', factor: '0.99' };
  }
  const tier = normalizeClientTier(client.clientTier);
  if (tier === 'regular') {
    return { mode: 'deduct', factor: '0.99' };
  }
  const preset = resolveEntityCommissionPreset(client, '0.995');
  if (preset.mode !== 'none') {
    return { mode: preset.mode, factor: preset.factor };
  }
  return { mode: 'none', factor: '0.995' };
}

export { INSTANT_PROVIDERS };
