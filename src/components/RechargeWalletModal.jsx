import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import {
  formatCurrency,
  formatPhone,
  calculateWalletStats,
  hasWalletLimit,
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianNetworkName,
  calculateMultiplierCommission,
  getShopWalletCostRate,
  calculateShopSaleProfit,
  resolveEntityCommissionPreset
} from '../utils/formatters';
import { INSTANT_PROVIDERS } from '../utils/instantBalance';
import InstantMasterPicker, { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import { ClientCommissionControl, SupplierClientCommissionPanel, useClientCommission, InstapayFeeControl, calculateInstapayFee } from './CommissionControl';
import SearchableSupplierSelect from './SearchableSupplierSelect';
import NumericInput from './NumericInput';
import {
  ArrowDownToLine,
  X,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Wallet,
  Clock,
  Banknote,
  Smartphone,
  Landmark,
  Store,
  CreditCard,
  Truck,
  Phone,
  Zap
} from 'lucide-react';

export default function RechargeWalletModal() {
  const {
    activeModal,
    setActiveModal,
    modalData,
    setModalData,
    addRecharge,
    addSupplierTransfer,
    clients = [],
    suppliers = [],
    transactions,
    shopWallets = [],
    instapayAccounts = [],
    instantBalanceAccounts = [],
    treasury = {},
    showToast,
    askConfirm,
    hasPermission
  } = useCash();

  const canViewCostAndProfit = hasPermission
    ? (hasPermission('viewCostPrices') && hasPermission('viewProfits'))
    : true;
  const canUseSupplierRecharge = hasPermission ? hasPermission('allowPurchasesAndSuppliers') : true;
  const dialogRef = useRef(null);

  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');

  // 3 Recharge Sources for Client Recharges: 'unregistered_client' | 'shop_balances' | 'supplier'
  const [rechargeSource, setRechargeSource] = useState('unregistered_client');

  // Choice 1: From Shop Balances (فودافون كاش | إنستاباي | فوري | أوباي | مصاري)
  const [srcShopChannel, setSrcShopChannel] = useState('vodafone_cash');
  const [srcShopWalletId, setSrcShopWalletId] = useState('');
  const [srcInstapayId, setSrcInstapayId] = useState('');
  const [srcInstantAccountId, setSrcInstantAccountId] = useState('');
  const shopBalanceCommission = useClientCommission('none', '0.995');

  // Choice 2: From a Registered Supplier
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [supplierCode, setSupplierCode] = useState('');
  const supplierCommission = useClientCommission('none', '0.995');
  const supplierClientCommission = useClientCommission('none', '0.995');
  const [supplierPayStatus, setSupplierPayStatus] = useState('deferred'); // 'deferred' | 'paid'
  const [supplierPayMethod, setSupplierPayMethod] = useState('cash');
  const [supplierPayWalletId, setSupplierPayWalletId] = useState('');
  const [supplierPayInstapayId, setSupplierPayInstapayId] = useState('');
  const [supplierPayInstantId, setSupplierPayInstantId] = useState('');

  // Choice 3: From Unregistered Client (رقم العميل + عمولة 0.99 + نقدي أو إنستاباي + رسوم 5/1000)
  const [unregisteredPhone, setUnregisteredPhone] = useState('');
  const [unregisteredPayMethod, setUnregisteredPayMethod] = useState('cash'); // 'cash' | 'instapay'
  const [unregisteredInstapayId, setUnregisteredInstapayId] = useState('');
  const [unregisteredInstapayFeeRate, setUnregisteredInstapayFeeRate] = useState('5');
  const unregSourceCommission = useClientCommission('deduct', '0.99');
  const unregClientCommission = useClientCommission('none', '0.995');

  // Target Client Settlement Status ('immediate' | 'deferred')
  const [paymentType, setPaymentType] = useState('deferred'); // 'immediate' | 'deferred'
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'instapay' | 'bank' | 'vodafone_cash' | 'fawry' | 'obay' | 'masary'
  const [selectedShopWalletId, setSelectedShopWalletId] = useState('');
  const [selectedInstapayId, setSelectedInstapayId] = useState('');
  const [selectedInstantAccountId, setSelectedInstantAccountId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const wallet = modalData?.wallet;
  const clientName = modalData?.clientName || 'عميل';
  const targetClient = React.useMemo(
    () =>
      (clients || []).find(
        c => c.id === modalData?.clientId || (c.wallets || []).some(w => w.id === wallet?.id)
      ) || null,
    [clients, modalData?.clientId, wallet?.id]
  );
  const stats = wallet ? calculateWalletStats(wallet, transactions) : null;
  const isShopWallet = Boolean(modalData?.isShopWallet || wallet?.isShopWallet);

  const handleSelectSupplier = (supId) => {
    setSelectedSupplierId(supId);
    const sup = suppliers.find(s => s.id === supId);
    const preset = resolveEntityCommissionPreset(sup);
    supplierCommission.reset(preset.mode, preset.factor);
  };

  const resetForm = () => {
    setAmount('');
    setNotes('');
    setRechargeSource('unregistered_client');
    setSrcShopChannel('vodafone_cash');
    shopBalanceCommission.reset('none', '0.995');
    setUnregisteredPhone('');
    setUnregisteredPayMethod('cash');
    setUnregisteredInstapayFeeRate('5');
    unregSourceCommission.reset('deduct', '0.99');
    unregClientCommission.reset('none', '0.995');
    setSupplierCode('');
    supplierCommission.reset('none', '0.995');
    supplierClientCommission.reset('none', '0.995');
    setSupplierPayStatus('deferred');
    setPaymentType('deferred');
    setPaymentMethod('cash');
    submitLockRef.current = false;
  };

  const handleClose = () => {
    setActiveModal(null);
  };

  // Redirect any shop wallet recharge straight into AddPurchaseModal ('addCashLiquidity')
  useEffect(() => {
    if (activeModal === 'rechargeWallet' && wallet && isShopWallet) {
      setModalData({ type: 'cash_liquidity', targetWalletId: wallet.id });
      setActiveModal('addCashLiquidity');
    }
  }, [activeModal, wallet, isShopWallet, setModalData, setActiveModal]);

  const isOpen = activeModal === 'rechargeWallet' && Boolean(wallet) && !isShopWallet;
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
    onExited: resetForm,
  });

  const prevInitKeyRef = useRef(null);
  useEffect(() => {
    if (!isOpen || !wallet) {
      prevInitKeyRef.current = null;
      submitLockRef.current = false;
      return;
    }
    const initKey = `${wallet.id || 'direct'}_${modalData?.clientId || ''}`;
    if (prevInitKeyRef.current === initKey) {
      return;
    }
    prevInitKeyRef.current = initKey;

    const defShopWallet = shopWallets?.[0]?.id || '';
    const defInstapay = instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '';
    const defSup = suppliers?.[0] || null;
    const supPreset = resolveEntityCommissionPreset(defSup);
    const clientPreset = resolveEntityCommissionPreset(targetClient);
    setAmount('');
    setNotes('');
    setRechargeSource('unregistered_client');
    setSrcShopChannel('vodafone_cash');
    setSrcShopWalletId(defShopWallet);
    setSrcInstapayId(defInstapay);
    setSrcInstantAccountId('');
    setSelectedSupplierId(defSup?.id || '');
    setSupplierCode(`SUP-${Math.floor(100000 + Math.random() * 900000)}`);
    supplierCommission.reset(supPreset.mode, supPreset.factor);
    supplierClientCommission.reset(clientPreset.mode, clientPreset.factor);
    shopBalanceCommission.reset(clientPreset.mode, clientPreset.factor);
    setSupplierPayStatus('deferred');
    setSupplierPayMethod('cash');
    setSupplierPayWalletId(defShopWallet);
    setSupplierPayInstapayId(defInstapay);
    setSupplierPayInstantId('');
    setUnregisteredPhone('');
    setUnregisteredPayMethod('cash');
    setUnregisteredInstapayId(defInstapay);
    setUnregisteredInstapayFeeRate('5');
    unregSourceCommission.reset('deduct', '0.99');
    unregClientCommission.reset(clientPreset.mode, clientPreset.factor);
    setPaymentType('deferred');
    setPaymentMethod('cash');
    setSelectedShopWalletId(defShopWallet);
    setSelectedInstapayId(defInstapay);
    setSelectedInstantAccountId('');
  }, [isOpen, wallet, modalData?.clientId, shopWallets, instapayAccounts, suppliers, targetClient]);

  const handleDialogClick = (e) => {
    if (e.target === dialogRef.current) {
      handleClose();
    }
  };

  const numAmount = Number(amount) || 0;
  const isClientWallet = !isShopWallet;
  const isShopCommissionSource = isClientWallet && rechargeSource === 'shop_balances' && (srcShopChannel === 'vodafone_cash' || srcShopChannel === 'instapay');
  const shopBalCommCalc = isShopCommissionSource && shopBalanceCommission.mode !== 'none'
    ? calculateMultiplierCommission(numAmount, shopBalanceCommission.mode, shopBalanceCommission.factor)
    : { finalAmount: numAmount, commissionAmount: 0, effectiveMode: 'none' };
  const effectiveShopVodafoneClientAmt = isShopCommissionSource && shopBalanceCommission.mode !== 'none'
    ? shopBalCommCalc.finalAmount
    : numAmount;
  const effectiveClientPaymentType = rechargeSource === 'unregistered_client' ? 'deferred' : paymentType;
  const isImmediateVodafone = isClientWallet && effectiveClientPaymentType === 'immediate' && paymentMethod === 'vodafone_cash';
  const immediateSettlementBase = isShopCommissionSource ? effectiveShopVodafoneClientAmt : numAmount;
  const effectiveVodafonePaid = isImmediateVodafone ? Number((immediateSettlementBase * 0.99).toFixed(2)) : immediateSettlementBase;
  const vodafoneTaxDiff = isImmediateVodafone ? Math.max(0, Number((immediateSettlementBase - effectiveVodafonePaid).toFixed(2))) : 0;

  // Source 1 (Shop Balances) validation helpers
  const srcShopWalletObj = rechargeSource === 'shop_balances' && srcShopChannel === 'vodafone_cash'
    ? (shopWallets.find(w => w.id === srcShopWalletId) || shopWallets[0] || null)
    : null;
  const srcShopWalletStats = srcShopWalletObj
    ? calculateWalletStats({ ...srcShopWalletObj, isShopWallet: true }, transactions)
    : null;
  const srcInstapayObj = rechargeSource === 'shop_balances' && srcShopChannel === 'instapay'
    ? (instapayAccounts.find(a => a.id === srcInstapayId) || instapayAccounts[0] || null)
    : null;
  const srcShopCostInfo = (srcShopChannel === 'vodafone_cash' && srcShopWalletObj)
    ? getShopWalletCostRate(srcShopWalletObj)
    : { hasCostBasis: false, costRate: 1 };
  const srcShopSaleEval = (isShopCommissionSource && numAmount > 0 && (
    (srcShopChannel === 'vodafone_cash' && srcShopWalletObj) ||
    (srcShopChannel === 'instapay' && srcInstapayObj && shopBalanceCommission.mode !== 'none')
  ))
    ? calculateShopSaleProfit({
        faceAmount: numAmount,
        saleAmount: effectiveShopVodafoneClientAmt,
        costRate: srcShopCostInfo.costRate
      })
    : null;
  const isSrcInstant = rechargeSource === 'shop_balances' && isInstantMethodKey(srcShopChannel);
  const resolvedSrcInstantAcc = isSrcInstant
    ? (getMasterAccountsForProvider(instantBalanceAccounts, srcShopChannel).find(a => a.id === srcInstantAccountId) ||
       getMasterAccountsForProvider(instantBalanceAccounts, srcShopChannel)[0] ||
       null)
    : null;

  let shopSourceInsufficient = false;
  let shopSourceErrorMsg = '';
  if (isClientWallet && rechargeSource === 'shop_balances' && numAmount > 0) {
    if (srcShopChannel === 'vodafone_cash') {
      if (!srcShopWalletObj) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = 'لا يوجد خط محل مسجل لفودافون كاش.';
      } else {
        const wBal = Number(srcShopWalletObj.balance) || 0;
        if (numAmount > wBal) {
          shopSourceInsufficient = true;
          shopSourceErrorMsg = `رصيد خط (${srcShopWalletObj.label}) هو ${formatCurrency(wBal)} ولا يكفي لتحويل ${formatCurrency(numAmount)}.`;
        } else if (srcShopWalletStats && numAmount > srcShopWalletStats.remainingDailyTransfer) {
          shopSourceInsufficient = true;
          shopSourceErrorMsg = `يتجاوز الحد اليومي المتاح لخط (${srcShopWalletObj.label}): متبقي ${formatCurrency(srcShopWalletStats.remainingDailyTransfer)}.`;
        } else if (srcShopWalletStats && numAmount > srcShopWalletStats.remainingLimit) {
          shopSourceInsufficient = true;
          shopSourceErrorMsg = `يتجاوز الليميت الشهري المتاح لخط (${srcShopWalletObj.label}): متبقي ${formatCurrency(srcShopWalletStats.remainingLimit)}.`;
        }
      }
    } else if (srcShopChannel === 'instapay') {
      const ipaAvail = srcInstapayObj ? (Number(srcInstapayObj.balance) || 0) : (Number(treasury?.instapay) || 0);
      if (numAmount > ipaAvail) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = `رصيد إنستاباي المتاح (${formatCurrency(ipaAvail)}) لا يكفي لتحويل ${formatCurrency(numAmount)}.`;
      }
    } else if (isSrcInstant) {
      if (!resolvedSrcInstantAcc) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = 'لا يوجد رقم ماستر مسجل لهذه الخدمة. أضف رقم ماستر أولاً.';
      } else if (numAmount > (Number(resolvedSrcInstantAcc.balance) || 0)) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = `رصيد حساب ${resolvedSrcInstantAcc.label || resolvedSrcInstantAcc.phoneNumber} (${formatCurrency(resolvedSrcInstantAcc.balance || 0)}) لا يكفي.`;
      }
    }
  }

  // Source 3 (Unregistered Client) helpers & validation (phone is optional)
  const cleanUnregPhone = cleanEgyptianPhone(unregisteredPhone);
  const hasUnregPhoneInput = cleanUnregPhone.length > 0;
  const unregPhoneError = hasUnregPhoneInput && cleanUnregPhone.length >= 3 ? getEgyptianPhoneError(cleanUnregPhone) : null;
  const unregPhoneCarrier = hasUnregPhoneInput ? getEgyptianNetworkName(cleanUnregPhone) : null;
  const isUnregPhoneValid = !hasUnregPhoneInput || isValidEgyptianPhone(cleanUnregPhone);
  const unregSourceCommCalc = calculateMultiplierCommission(numAmount, unregSourceCommission.mode, unregSourceCommission.factor);
  const effectiveUnregPayoutAmt = unregSourceCommission.mode !== 'none' ? unregSourceCommCalc.finalAmount : numAmount;
  const unregClientCommCalc = calculateMultiplierCommission(numAmount, unregClientCommission.mode, unregClientCommission.factor);
  const effectiveUnregClientAmt = unregClientCommission.mode !== 'none' ? unregClientCommCalc.finalAmount : numAmount;
  const unregInstapayObj = rechargeSource === 'unregistered_client' && unregisteredPayMethod === 'instapay'
    ? (instapayAccounts.find(a => a.id === unregisteredInstapayId) || instapayAccounts[0] || null)
    : null;
  const unregInstapayCalc = calculateInstapayFee(effectiveUnregPayoutAmt, unregisteredInstapayFeeRate);
  const unregTotalToDeduct = unregisteredPayMethod === 'instapay' ? unregInstapayCalc.totalWithFee : effectiveUnregPayoutAmt;
  const unregSourceAvailable = unregisteredPayMethod === 'instapay'
    ? (unregInstapayObj ? (Number(unregInstapayObj.balance) || 0) : (Number(treasury?.instapay) || 0))
    : (Number(treasury?.drawerCash) || 0);
  const unregSourceInsufficient = Boolean(
    isClientWallet &&
    rechargeSource === 'unregistered_client' &&
    numAmount > 0 &&
    unregTotalToDeduct > unregSourceAvailable
  );

  // Source 2 (Supplier) helper
  const selectedSupplierObj = rechargeSource === 'supplier'
    ? (suppliers.find(s => s.id === selectedSupplierId) || null)
    : null;
  const supplierCommCalc = calculateMultiplierCommission(numAmount, supplierCommission.mode, supplierCommission.factor);
  const supplierClientCommCalc = calculateMultiplierCommission(numAmount, supplierClientCommission.mode, supplierClientCommission.factor);
  const supplierImmediateInstant = rechargeSource === 'supplier' && supplierPayStatus === 'paid' && isInstantMethodKey(supplierPayMethod);
  const resolvedSupplierInstantAcc = supplierImmediateInstant
    ? (getMasterAccountsForProvider(instantBalanceAccounts, supplierPayMethod).find(a => a.id === supplierPayInstantId) ||
       getMasterAccountsForProvider(instantBalanceAccounts, supplierPayMethod)[0] ||
       null)
    : null;

  // Shop line actual liquidity & 200k monthly incoming liquidity limit checks
  const currentShopBalance = isShopWallet ? Math.max(0, Number(wallet?.balance) || 0) : 0;
  const newBalance = isShopWallet ? (currentShopBalance + numAmount) : (stats ? (stats.remainingLimit + numAmount) : 0);
  const remainingShopIncoming = isShopWallet ? (stats?.remainingIncomingLimit ?? 200000) : Infinity;
  const isShopReceiveExhausted = Boolean(isShopWallet && remainingShopIncoming <= 0);
  const isOverShopMonthlyReceive = Boolean(isShopWallet && numAmount > 0 && (numAmount > remainingShopIncoming || newBalance > (stats?.monthlyReceiveLimit || 200000)));

  // When charging a client immediately via a shop Vodafone Cash line, warn if exceeds 200k
  const immediateShopWalletObj = (isClientWallet && effectiveClientPaymentType === 'immediate' && paymentMethod === 'vodafone_cash' && selectedShopWalletId)
    ? shopWallets.find(w => w.id === selectedShopWalletId)
    : null;
  const immediateShopWalletStats = immediateShopWalletObj
    ? calculateWalletStats({ ...immediateShopWalletObj, isShopWallet: true }, transactions)
    : null;
  const isImmediateShopReceiveOver = Boolean(
    immediateShopWalletStats && numAmount > 0 && (numAmount > immediateShopWalletStats.remainingIncomingLimit || ((Number(immediateShopWalletObj?.balance) || 0) + numAmount) > (immediateShopWalletStats.monthlyReceiveLimit || 200000))
  );

  const isOverMaxBalance = false;
  const overBalanceAmount = 0;

  // Client line limits apply ONLY to Vodafone Cash (60k daily recharge, 200k monthly recharge)
  const walletHasLimit = isShopWallet || hasWalletLimit(wallet);
  const clientDailyCap = 60000;
  const clientMonthlyCap = wallet?.totalLimit || 200000;
  const newClientDailyTotal = stats ? stats.todayRecharges + numAmount : 0;
  const newClientMonthTotal = stats ? stats.totalRecharges + numAmount : 0;
  const isOverClientDaily = isClientWallet && walletHasLimit && numAmount > 0 && newClientDailyTotal > clientDailyCap;
  const overClientDailyAmount = isOverClientDaily ? newClientDailyTotal - clientDailyCap : 0;
  const isOverClientMonthly = isClientWallet && walletHasLimit && numAmount > 0 && newClientMonthTotal > clientMonthlyCap;
  const overClientMonthlyAmount = isOverClientMonthly ? newClientMonthTotal - clientMonthlyCap : 0;

  const hasWarning = isShopWallet 
    ? isOverMaxBalance 
    : (isOverClientDaily || isOverClientMonthly);

  const isValidAmount = numAmount > 0;
  const isImmediateInstant = isClientWallet && effectiveClientPaymentType === 'immediate' && isInstantMethodKey(paymentMethod);
  const resolvedInstantAcc = isImmediateInstant
    ? (getMasterAccountsForProvider(instantBalanceAccounts, paymentMethod).find(a => a.id === selectedInstantAccountId) ||
       getMasterAccountsForProvider(instantBalanceAccounts, paymentMethod)[0] ||
       null)
    : null;
  const isMissingInstantMaster = Boolean(isImmediateInstant && !resolvedInstantAcc);

  const isSourceBlocked =
    (isClientWallet && rechargeSource === 'shop_balances' && shopSourceInsufficient) ||
    (isClientWallet && rechargeSource === 'supplier' && (!selectedSupplierObj || (supplierImmediateInstant && !resolvedSupplierInstantAcc))) ||
    (isClientWallet && rechargeSource === 'unregistered_client' && (!isUnregPhoneValid || unregSourceInsufficient));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
      if (!wallet || !isValidAmount) return;
    if (isMissingInstantMaster) {
      showToast('لا يوجد رقم ماستر مسجل لهذه الخدمة. أضف رقم ماستر أولاً.', 'error');
      return;
    }

    if (isClientWallet && rechargeSource === 'shop_balances' && shopSourceInsufficient) {
      showToast(shopSourceErrorMsg || 'الرصيد غير كافٍ في قناة المحل المختارة.', 'error');
      return;
    }

    if (isClientWallet && rechargeSource === 'supplier') {
      if (!selectedSupplierObj) {
        showToast('يرجى اختيار المورد أولاً أو إضافة مورد من قسم حسابات الموردين', 'error');
        return;
      }
      if (supplierImmediateInstant && !resolvedSupplierInstantAcc) {
        showToast('يرجى اختيار حساب الماستر لسداد المورد', 'error');
        return;
      }
      setIsSubmitting(true);
      try {
        const res = addSupplierTransfer(selectedSupplierObj.id, {
          amount: supplierCommission.mode === 'none' ? numAmount : supplierCommCalc.finalAmount,
          rawAmount: numAmount,
          clientRechargeAmount: supplierClientCommission.mode === 'none' ? numAmount : supplierClientCommCalc.finalAmount,
          hasPresetClientCommission: true,
          clientCommissionMode: supplierClientCommCalc.effectiveMode,
          clientCommissionFactor: supplierClientCommission.factor,
          clientCommissionAmt: supplierClientCommCalc.commissionAmount,
          commissionMode: supplierCommCalc.effectiveMode,
          commissionAmt: supplierCommCalc.commissionAmount,
          clientId: modalData?.clientId,
          walletId: wallet.id,
          recipientPhone: wallet.phoneNumber,
          recipientName: clientName,
          transactionCode: supplierCode,
          paymentStatus: supplierPayStatus,
          supplierPaidAmount: supplierPayStatus === 'paid' ? (supplierCommission.mode === 'none' ? numAmount : supplierCommCalc.finalAmount) : 0,
          supplierPayRawAmount: supplierPayStatus === 'paid' ? numAmount : 0,
          supplierPayMethod: supplierPayMethod,
          supplierPayWalletId: supplierPayMethod === 'vodafone_cash' ? supplierPayWalletId : null,
          supplierPayInstapayAccountId: supplierPayMethod === 'instapay' ? supplierPayInstapayId : null,
          supplierPayInstantBalanceAccountId: supplierImmediateInstant ? (resolvedSupplierInstantAcc?.id || null) : null,
          alsoRecordOnClient: true,
          clientPaymentType: paymentType,
          clientImmediateMethod: paymentType === 'immediate' ? paymentMethod : 'cash',
          clientShopWalletId: paymentMethod === 'vodafone_cash' ? selectedShopWalletId : null,
          clientInstapayAccountId: paymentMethod === 'instapay' ? selectedInstapayId : null,
          clientInstantBalanceAccountId: isImmediateInstant ? (resolvedInstantAcc?.id || null) : null,
          notes: notes.trim()
        });
        if (res) {
          didComplete = true;
          handleClose();
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (isClientWallet && rechargeSource === 'unregistered_client') {
      if (hasUnregPhoneInput && !isUnregPhoneValid) {
        showToast(unregPhoneError || 'يرجى إدخال رقم هاتف صحيح للعميل غير المسجل أو تركه فارغاً', 'error');
        return;
      }
      if (unregSourceInsufficient) {
        showToast('الرصيد المتاح لا يكفي لسداد العميل غير المسجل.', 'error');
        return;
      }
    }

    if (isShopCommissionSource && srcShopSaleEval?.isLoss) {
      const confirmedLoss = await askConfirm({
        title: '⚠️ تحذير خسارة في بيع الرصيد!',
        message: `سعر البيع للعميل (${formatCurrency(srcShopSaleEval.saleAmount)}) أقل من تكلفة شراء الرصيد عليك (${formatCurrency(srcShopSaleEval.costBasis)} بمعدل ×${Number(srcShopCostInfo.costRate.toFixed(4))})!`,
        details: `ستحقق هذه العملية خسارة قدرها ${formatCurrency(Math.abs(srcShopSaleEval.profit))}. هل تريد إتمام الشحن رغم الخسارة؟`,
        type: 'danger',
        confirmText: 'نعم، إتمام رغم الخسارة',
        cancelText: 'تراجع وتعديل السعر'
      });
      if (!confirmedLoss) return;
    }

    setIsSubmitting(true);
    try {
      const isInstantNoCommWallet = isClientWallet && ['fawry', 'obay', 'masary', 'opay'].includes(String(wallet?.walletType || '').toLowerCase());
      const isInstantNoCommSource = rechargeSource === 'shop_balances' && ['fawry', 'obay', 'masary', 'opay'].includes(srcShopChannel);
      const forceZeroClientComm = Boolean(isInstantNoCommWallet || isInstantNoCommSource);
      const isUnregSrc = isClientWallet && rechargeSource === 'unregistered_client';
      const finalAmtToClient = forceZeroClientComm
        ? numAmount
        : isShopCommissionSource
        ? effectiveShopVodafoneClientAmt
        : isUnregSrc
        ? effectiveUnregClientAmt
        : numAmount;
      const hasPresetShopBalComm = Boolean(isShopCommissionSource && shopBalanceCommission.mode !== 'none');
      const hasPresetCommFlag = forceZeroClientComm ? true : (isUnregSrc ? true : hasPresetShopBalComm);
      const activeClientCommMode = forceZeroClientComm
        ? 'none'
        : isUnregSrc
        ? (unregClientCommission.mode !== 'none' ? unregClientCommCalc.effectiveMode : 'none')
        : (hasPresetShopBalComm ? shopBalCommCalc.effectiveMode : 'none');
      const activeClientCommFactor = forceZeroClientComm
        ? null
        : isUnregSrc
        ? (unregClientCommission.mode !== 'none' ? unregClientCommission.factor : null)
        : (hasPresetShopBalComm ? shopBalanceCommission.factor : null);
      const activeClientCommAmt = forceZeroClientComm
        ? 0
        : isUnregSrc
        ? (unregClientCommission.mode !== 'none' ? unregClientCommCalc.commissionAmount : 0)
        : (hasPresetShopBalComm ? shopBalCommCalc.commissionAmount : 0);

      const res = addRecharge({
        walletId: wallet.id,
        amount: finalAmtToClient,
        rawAmount: numAmount,
        hasPresetClientCommission: hasPresetCommFlag,
        clientCommissionMode: activeClientCommMode,
        clientCommissionFactor: activeClientCommFactor,
        clientCommissionAmt: activeClientCommAmt,
        shopSaleCostBasis: isShopCommissionSource && srcShopSaleEval ? srcShopSaleEval.costBasis : null,
        shopSaleCostRate: isShopCommissionSource ? srcShopCostInfo.costRate : null,
        shopSaleAmount: isShopCommissionSource && srcShopSaleEval ? srcShopSaleEval.saleAmount : null,
        shopSaleProfit: isShopCommissionSource && srcShopSaleEval ? srcShopSaleEval.profit : null,
        notes,
        paymentType: isClientWallet ? effectiveClientPaymentType : 'deferred',
        paymentMethod: isClientWallet && effectiveClientPaymentType === 'immediate' ? paymentMethod : 'cash',
        rawPaidAmount: finalAmtToClient,
        paidAmount: isImmediateVodafone ? effectiveVodafonePaid : finalAmtToClient,
        shopWalletId: paymentMethod === 'vodafone_cash' ? selectedShopWalletId : null,
        instapayAccountId: paymentMethod === 'instapay' ? selectedInstapayId : null,
        instantBalanceAccountId: isImmediateInstant ? (resolvedInstantAcc?.id || null) : null,
        rechargeSource: isClientWallet ? rechargeSource : 'legacy',
        sourceChannel: rechargeSource === 'shop_balances' ? srcShopChannel : null,
        sourceShopWalletId: rechargeSource === 'shop_balances' && srcShopChannel === 'vodafone_cash' ? (srcShopWalletObj?.id || null) : null,
        sourceInstapayAccountId: rechargeSource === 'shop_balances' && srcShopChannel === 'instapay' ? (srcInstapayObj?.id || null) : null,
        sourceInstantAccountId: isSrcInstant ? (resolvedSrcInstantAcc?.id || null) : null,
        unregisteredPhone: isUnregSrc ? cleanUnregPhone : '',
        unregisteredPayMethod: isUnregSrc ? unregisteredPayMethod : 'cash',
        unregisteredInstapayAccountId: isUnregSrc && unregisteredPayMethod === 'instapay' ? (unregInstapayObj?.id || null) : null,
        unregisteredInstapayFeeRate: isUnregSrc && unregisteredPayMethod === 'instapay' ? unregInstapayCalc.rateNum : 0,
        unregisteredInstapayFeeAmount: isUnregSrc && unregisteredPayMethod === 'instapay' ? unregInstapayCalc.feeAmount : 0,
        unregisteredPayoutAmount: isUnregSrc ? effectiveUnregPayoutAmt : null,
        unregisteredCommissionMode: isUnregSrc && unregSourceCommission.mode !== 'none' ? unregSourceCommCalc.effectiveMode : 'none',
        unregisteredCommissionFactor: isUnregSrc && unregSourceCommission.mode !== 'none' ? unregSourceCommission.factor : null,
        unregisteredCommissionAmt: isUnregSrc && unregSourceCommission.mode !== 'none' ? unregSourceCommCalc.commissionAmount : 0,
      });
      if (res) {
        didComplete = true;
        handleClose();
      }
    } finally {
      setIsSubmitting(false);
    }
    } finally {
      if (!didComplete) submitLockRef.current = false;
    }
  };

  if (!shouldRender || !wallet || !stats) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={handleDialogClick}
      aria-labelledby="recharge-modal-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      {/* Header */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-md">
            <ArrowDownToLine className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 id="recharge-modal-title" className="text-base sm:text-lg font-black">
              {isClientWallet ? 'شحن رصيد لخط العميل' : 'شحن وإضافة رصيد للمحفظة'}
            </h2>
            <p className="text-xs text-emerald-100 mt-0.5">
              {clientName} • <span dir="ltr" className="font-mono">{formatPhone(wallet.phoneNumber)}</span>
            </p>
          </div>
        </div>

        <button
          onClick={handleClose}
          type="button"
          className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Form Content */}
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
        
        {/* Rules & Status Summary Cards */}
        {isClientWallet ? (
          walletHasLimit ? (
            <div className="grid grid-cols-2 gap-2.5">
              {/* Monthly Limit Card */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] sm:text-[11px] text-slate-400 block font-medium">الليميت الشهري (200,000 ج.م):</span>
                <span className={`text-sm sm:text-base font-black font-mono block ${
                  stats.totalRecharges > clientMonthlyCap ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'
                }`}>
                  {formatCurrency(stats.totalRecharges)}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  متبقي للشحن: <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{formatCurrency(Math.max(0, clientMonthlyCap - stats.totalRecharges))}</strong>
                </span>
              </div>

              {/* Daily Limit Card */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] sm:text-[11px] text-slate-400 block font-medium">الحد اليومي (60,000 ج.م/يوم):</span>
                <span className={`text-sm sm:text-base font-black font-mono block ${
                  stats.todayRecharges > clientDailyCap ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}>
                  {formatCurrency(stats.todayRecharges)}
                </span>
                <span className="text-[10px] text-slate-400 block">
                  متبقي اليوم: <strong className="text-emerald-600 dark:text-emerald-400 font-mono">{formatCurrency(Math.max(0, clientDailyCap - stats.todayRecharges))}</strong>
                </span>
              </div>

              {/* Client rules banner */}
              <div className="col-span-2 p-2.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-800/40 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center justify-between font-bold">
                <span>شحن خط العميل: حد يومي 60,000 ج.م • حد شهري 200,000 ج.م</span>
                <span className="text-[10px] text-emerald-600 font-medium">يقبل الزيادة مع التنبيه</span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] sm:text-[11px] text-slate-400 block font-medium">إجمالي الشحن هذا الشهر:</span>
                <span className="text-sm sm:text-base font-black font-mono text-slate-900 dark:text-white block">
                  {formatCurrency(stats.totalRecharges)}
                </span>
                <span className="text-[10px] text-slate-400 block">بدون ليميت شهري</span>
              </div>

              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] sm:text-[11px] text-slate-400 block font-medium">إجمالي الشحن اليوم:</span>
                <span className="text-sm sm:text-base font-black font-mono text-emerald-600 dark:text-emerald-400 block">
                  {formatCurrency(stats.todayRecharges)}
                </span>
                <span className="text-[10px] text-slate-400 block">بدون حد يومي</span>
              </div>
            </div>
          )
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {/* Current Actual Liquidity Balance */}
            <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50">
              <span className="text-[10px] sm:text-[11px] text-rose-600 dark:text-rose-400 block font-bold">رصيد السيولة الفعلي بالخط الآن:</span>
              <span className="text-sm sm:text-base font-black font-mono text-rose-700 dark:text-rose-200">
                {formatCurrency(currentShopBalance)}
              </span>
              <span className="text-[10px] text-slate-400 block">هذا هو الرصيد المتاح للتحويل منه</span>
            </div>

            {/* Today's Total Recharges */}
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <span className="text-[10px] sm:text-[11px] text-slate-400 block font-medium">
                استقبال السيولة الشهري (من {formatCurrency(stats.monthlyReceiveLimit || 200000)}):
              </span>
              <span className={`text-sm sm:text-base font-black font-mono ${isShopReceiveExhausted ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {formatCurrency(stats.totalMonthlyIncoming ?? stats.todayRecharges)}
              </span>
              <span className="text-[10px] text-slate-400 block">
                متبقي للاستقبال: <strong className={`font-mono ${isShopReceiveExhausted ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>{formatCurrency(remainingShopIncoming)}</strong>
                {stats.isCappedByWalletBalance && (
                  <span className="block text-[10px] text-amber-600 dark:text-amber-400 font-bold mt-0.5">
                    (الرصيد الحالي {formatCurrency(currentShopBalance)} يترك {formatCurrency(remainingShopIncoming)} فقط للإكمال)
                  </span>
                )}
              </span>
            </div>

            {/* Monthly Outgoing Limit Info (reference number only — not deducted from actual liquidity balance) */}
            <div className={`col-span-2 p-3 rounded-2xl border flex items-center justify-between text-xs transition-colors ${
              stats.isLocked
                ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/50'
                : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/60'
            }`}>
              <div className="flex items-center gap-2">
                <ShieldCheck className={`w-4 h-4 shrink-0 ${stats.isLocked ? 'text-rose-600' : 'text-slate-400'}`} />
                <span className="text-slate-600 dark:text-slate-400 font-medium">
                  رقم الليميت (مرجعي فقط): <strong className="text-slate-800 dark:text-slate-200 font-mono">{formatCurrency(stats.totalLimit || 200000)}</strong>
                </span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-400 font-medium">
                <span>الليميت ليس رصيداً فعلياً — الذي ينخصم هو السيولة</span>
              </div>
            </div>
          </div>
        )}

        {/* Amount Input */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center justify-between">
            <span>مبلغ الشحن المطلوب إضافته:</span>
            {numAmount > 0 && (
              <span className="text-[11px] font-bold text-slate-500">
                {isClientWallet ? (
                  <>شحن اليوم بعد العملية: <strong className={`font-mono ${isOverClientDaily ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{formatCurrency(newClientDailyTotal)}</strong></>
                ) : (
                  <>الرصيد بعد الشحن: <strong className={`font-mono ${isOverMaxBalance ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{formatCurrency(newBalance)}</strong></>
                )}
              </span>
            )}
          </label>
          <div className="relative">
            <NumericInput
              required
              placeholder="اكتب المبلغ بالجنيه (مثال: 5000)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full pl-12 pr-4 py-3 text-base sm:text-lg font-black font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
              ج.م
            </span>
          </div>
        </div>

        {/* Quick Amount Buttons */}
        <div className="space-y-1.5">
          <span className="text-[10px] text-slate-400 font-bold block">مبالغ سريعة:</span>
          <div className={`grid gap-1.5 ${isClientWallet ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-7'}`}>
            {(isClientWallet
              ? [1000, 2000, 3000, 4000, 5000, 10000, 15000, 20000, 30000, 40000, 50000, 60000]
              : [1000, 2000, 3000, 4000, 5000, 10000, 15000, 20000, 30000, 40000, 50000, 60000, 100000, 200000]
            ).map(val => {
              const isSelectedPreset = Number(amount) === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(String(val))}
                  className={`btn-interactive px-1.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all whitespace-nowrap flex items-center justify-center ${
                    isSelectedPreset
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span className="font-mono">+{formatCurrency(val)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Alerts & Warnings for Client Lines */}
        {isClientWallet && isOverClientDaily && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-bold space-y-1">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-black">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>⚠️ تنبيه: تم تجاوز الحد اليومي للشحن (60,000 ج.م/يوم)</span>
            </div>
            <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 pr-6">
              إجمالي شحن اليوم لهذا الرقم سيصبح <strong className="font-mono text-slate-900 dark:text-white underline">{formatCurrency(newClientDailyTotal)}</strong> (زيادة بمقدار <strong className="font-mono">{formatCurrency(overClientDailyAmount)}</strong> عن الحد اليومي 60 ألف). سيتم تسجيل الشحن بنجاح.
            </p>
          </div>
        )}

        {isClientWallet && isOverClientMonthly && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-bold space-y-1">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-black">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>⚠️ تنبيه: تم تجاوز الليميت الشهري للشحن (200,000 ج.م شهرياً)</span>
            </div>
            <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 pr-6">
              إجمالي الشحن هذا الشهر لهذا الرقم سيصبح <strong className="font-mono text-slate-900 dark:text-white underline">{formatCurrency(newClientMonthTotal)}</strong> (زيادة بمقدار <strong className="font-mono">{formatCurrency(overClientMonthlyAmount)}</strong> عن الليميت الشهري 200 ألف). سيتم تسجيل الشحن بنجاح.
            </p>
          </div>
        )}

        {/* Warning Alert if Shop Line Exceeds 200,000 Liquidity (Allowed with Warning inside popup) */}
        {isShopWallet && (isShopReceiveExhausted || isOverShopMonthlyReceive) && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border-2 border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold space-y-1">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-black">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                ⚠️ تنبيه: هذا الخط سيتجاوز حد الـ {formatCurrency(stats.monthlyReceiveLimit || 200000)} سيولة!
              </span>
            </div>
            <p className="text-[11px] pr-6">
              الخط يقبل المبلغ لكن مع التنبيه: المستلم هذا الشهر <strong className="font-mono">{formatCurrency(stats.totalMonthlyIncoming || 0)}</strong> والرصيد بعد العملية سيصبح <strong className="font-mono">{formatCurrency(newBalance)}</strong>.
            </p>
          </div>
        )}

        {/* Alerts & Warnings for Shop Lines */}
        {isShopWallet && isOverMaxBalance && (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-bold space-y-1">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-black">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>⚠️ تنبيه: تم تجاوز الحد المسموح للمحفظة ({formatCurrency(stats.totalLimit || 200000)})</span>
            </div>
            <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 pr-6">
              إجمالي الرصيد سيصبح <strong className="font-mono text-slate-900 dark:text-white underline">{formatCurrency(newBalance)}</strong> (زيادة بمقدار <strong className="font-mono">{formatCurrency(overBalanceAmount)}</strong> عن الليميت المسموح). سيتم تسجيل الرصيد بنجاح.
            </p>
          </div>
        )}

        {/* 3 Recharge Funding Sources (Client Wallets Only) */}
        {isClientWallet && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
            <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
              مصدر الشحن للعميل (3 اختيارات):
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setRechargeSource('shop_balances')}
                className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  rechargeSource === 'shop_balances'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                <Store className="w-4 h-4 shrink-0" />
                <span>من أرصدة المحل</span>
              </button>

              {canUseSupplierRecharge && (
                <button
                  type="button"
                  onClick={() => setRechargeSource('supplier')}
                  className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                    rechargeSource === 'supplier'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Truck className="w-4 h-4 shrink-0" />
                  <span>من أحد الموردين</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setRechargeSource('unregistered_client')}
                className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  rechargeSource === 'unregistered_client'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                <Phone className="w-4 h-4 shrink-0" />
                <span>من عميل غير مسجل</span>
              </button>
            </div>

            {/* Option 1 UI: From Shop Balances (Vodafone Cash / InstaPay / Fawry / Obay / Masary) */}
            {rechargeSource === 'shop_balances' && (
              <div className="space-y-2.5 pt-1 animate-fadeIn">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
                  اختر رصيد المحل المحوّل منه للعميل:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {[
                    { key: 'vodafone_cash', label: 'فودافون كاش', active: 'bg-rose-600 text-white border-rose-600' },
                    { key: 'instapay', label: 'إنستاباي', active: 'bg-blue-600 text-white border-blue-600' },
                    { key: 'fawry', label: 'فوري', active: 'bg-amber-600 text-white border-amber-600' },
                    { key: 'obay', label: 'أوباي', active: 'bg-blue-600 text-white border-blue-600' },
                    { key: 'masary', label: 'مصاري', active: 'bg-emerald-600 text-white border-emerald-600' },
                  ].map((ch) => (
                    <button
                      key={ch.key}
                      type="button"
                      onClick={() => {
                        setSrcShopChannel(ch.key);
                        if (isInstantMethodKey(ch.key)) {
                          const first = getMasterAccountsForProvider(instantBalanceAccounts, ch.key)[0];
                          setSrcInstantAccountId(first?.id || '');
                        }
                      }}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-black transition-all ${
                        srcShopChannel === ch.key
                          ? `${ch.active} shadow-xs`
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>

                {srcShopChannel === 'vodafone_cash' && (
                  <div className="space-y-2.5">
                    <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/50 space-y-1.5">
                      <label className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2">
                        <span>اختر خط المحل المحوّل منه ({shopWallets.length} خط):</span>
                        {canViewCostAndProfit && srcShopCostInfo.hasCostBasis && (
                          <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300" dir="ltr">
                            تكلفة: ×{Number(srcShopCostInfo.costRate.toFixed(4))}
                          </span>
                        )}
                      </label>
                      <select
                        value={srcShopWalletObj?.id || ''}
                        onChange={(e) => setSrcShopWalletId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl"
                      >
                        {shopWallets.length === 0 && <option value="">-- لا توجد خطوط محل مسجلة --</option>}
                        {shopWallets.map((w) => {
                          const wSt = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                          return (
                            <option key={w.id} value={w.id}>
                              {w.label || 'خط المحل'} ({w.phoneNumber}) — سيولة: {formatCurrency(w.balance || 0)} | متاح تحويل اليوم: {formatCurrency(wSt.remainingDailyTransfer)}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <ClientCommissionControl
                      compact={false}
                      allowNone
                      title="عمولة البيع:"
                      baseAmount={numAmount}
                      commission={shopBalanceCommission}
                      summaryLabel="على العميل"
                    />

                    {srcShopSaleEval && (
                      srcShopSaleEval.isLoss ? (
                        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold space-y-1">
                          <div className="flex items-center justify-between font-black">
                            <span>⚠️ تحذير خسارة في البيع!</span>
                            {canViewCostAndProfit && (
                              <span className="font-mono" dir="ltr">{formatCurrency(srcShopSaleEval.profit)}</span>
                            )}
                          </div>
                          {canViewCostAndProfit ? (
                            <p className="text-[11px]">
                              تكلفة الرصيد عليك <strong>{formatCurrency(srcShopSaleEval.costBasis)}</strong> (×{Number(srcShopCostInfo.costRate.toFixed(4))}) وسعر البيع <strong>{formatCurrency(srcShopSaleEval.saleAmount)}</strong>!
                            </p>
                          ) : (
                            <p className="text-[11px]">
                              سعر البيع أقل من التكلفة المعتمدة — يرجى مراجعة المدير!
                            </p>
                          )}
                        </div>
                      ) : canViewCostAndProfit && srcShopSaleEval.isBreakEven ? (
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-bold flex items-center justify-between gap-2">
                          <span>⚠️ تعادل بدون ربح (نفس نسبة الشراء ×{Number(srcShopCostInfo.costRate.toFixed(4))})</span>
                          <span className="font-mono font-black">0 ج.م</span>
                        </div>
                      ) : canViewCostAndProfit ? (
                        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex items-center justify-between gap-2">
                          <span>التكلفة: <strong className="font-mono">{formatCurrency(srcShopSaleEval.costBasis)}</strong></span>
                          <span className="font-mono font-black" dir="ltr">ربح البيع: +{formatCurrency(srcShopSaleEval.profit)}</span>
                        </div>
                      ) : null
                    )}
                  </div>
                )}

                {srcShopChannel === 'instapay' && (
                  <div className="space-y-2.5">
                    <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-900/50 space-y-1.5">
                      <label className="text-xs font-bold text-blue-900 dark:text-blue-200 block">
                        اختر حساب إنستاباي المحوّل منه ({formatCurrency(treasury?.instapay || 0)}):
                      </label>
                      <select
                        value={srcInstapayObj?.id || ''}
                        onChange={(e) => setSrcInstapayId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl"
                      >
                        {instapayAccounts.length === 0 && <option value="">إجمالي إنستاباي العام ({formatCurrency(treasury?.instapay || 0)})</option>}
                        {instapayAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.accountName}{acc.handle ? ` (${acc.handle})` : ''} — المتاح: {formatCurrency(acc.balance || 0)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <ClientCommissionControl
                      compact={false}
                      allowNone
                      title="عمولة البيع:"
                      baseAmount={numAmount}
                      commission={shopBalanceCommission}
                      summaryLabel="على العميل"
                    />

                    {srcShopSaleEval && (
                      srcShopSaleEval.isLoss ? (
                        <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200 text-xs font-bold space-y-1">
                          <div className="flex items-center justify-between font-black">
                            <span>⚠️ تحذير خسارة في البيع!</span>
                            {canViewCostAndProfit && (
                              <span className="font-mono" dir="ltr">{formatCurrency(srcShopSaleEval.profit)}</span>
                            )}
                          </div>
                          {canViewCostAndProfit ? (
                            <p className="text-[11px]">
                              تكلفة الرصيد عليك <strong>{formatCurrency(srcShopSaleEval.costBasis)}</strong> (×{Number(srcShopCostInfo.costRate.toFixed(4))}) وسعر البيع <strong>{formatCurrency(srcShopSaleEval.saleAmount)}</strong>!
                            </p>
                          ) : (
                            <p className="text-[11px]">
                              سعر البيع أقل من التكلفة المعتمدة — يرجى مراجعة المدير!
                            </p>
                          )}
                        </div>
                      ) : canViewCostAndProfit && srcShopSaleEval.isBreakEven ? (
                        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-bold flex items-center justify-between gap-2">
                          <span>⚠️ تعادل بدون ربح (نفس نسبة الشراء ×{Number(srcShopCostInfo.costRate.toFixed(4))})</span>
                          <span className="font-mono font-black">0 ج.م</span>
                        </div>
                      ) : canViewCostAndProfit ? (
                        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex items-center justify-between gap-2">
                          <span>التكلفة: <strong className="font-mono">{formatCurrency(srcShopSaleEval.costBasis)}</strong></span>
                          <span className="font-mono font-black" dir="ltr">ربح البيع: +{formatCurrency(srcShopSaleEval.profit)}</span>
                        </div>
                      ) : null
                    )}
                  </div>
                )}

                {isSrcInstant && (() => {
                  const masters = getMasterAccountsForProvider(instantBalanceAccounts, srcShopChannel);
                  const provLabel = INSTANT_PROVIDERS[srcShopChannel]?.label || srcShopChannel;
                  return (
                    <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 space-y-1.5">
                      <label className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-amber-600" />
                        <span>اختر حساب ماستر {provLabel} المحوّل منه:</span>
                      </label>
                      {masters.length === 0 ? (
                        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          لا يوجد رقم ماستر مسجل لخدمة {provLabel}. أضفه من قسم الأرصدة الفورية.
                        </p>
                      ) : (
                        <select
                          value={resolvedSrcInstantAcc?.id || ''}
                          onChange={(e) => setSrcInstantAccountId(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl"
                        >
                          {masters.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.label?.trim() || acc.phoneNumber} ({acc.phoneNumber}) — المتاح: {formatCurrency(acc.balance || 0)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })()}

                {shopSourceInsufficient && (
                  <p className="text-[11px] font-black text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 px-3 py-2 rounded-xl flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{shopSourceErrorMsg}</span>
                  </p>
                )}
              </div>
            )}

            {/* Option 2 UI: From Registered Supplier */}
            {rechargeSource === 'supplier' && (
              <div className="space-y-3 pt-1 animate-fadeIn">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    ابحث واختر المورد الذي قام بالشحن للعميل *:
                  </label>
                  <SearchableSupplierSelect
                    suppliers={suppliers}
                    selectedSupplierId={selectedSupplierId}
                    onSelectSupplier={handleSelectSupplier}
                  />
                </div>

                {suppliers.length > 0 && (
                  <>
                    <SupplierClientCommissionPanel
                      baseAmount={numAmount}
                      supplierCommission={supplierCommission}
                      clientCommission={supplierClientCommission}
                    />

                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                      <label className="block text-[11px] font-black text-slate-700 dark:text-slate-300">
                        حالة السداد للمورد عن هذه العملية:
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSupplierPayStatus('deferred')}
                          className={`py-1.5 px-2.5 rounded-lg text-[11px] font-black border transition-all ${
                            supplierPayStatus === 'deferred'
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          آجل في حساب المورد
                        </button>
                        <button
                          type="button"
                          onClick={() => setSupplierPayStatus('paid')}
                          className={`py-1.5 px-2.5 rounded-lg text-[11px] font-black border transition-all ${
                            supplierPayStatus === 'paid'
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          سداد فوري للمورد الآن
                        </button>
                      </div>

                      {supplierPayStatus === 'paid' && (
                        <div className="space-y-2 pt-1">
                          <select
                            value={supplierPayMethod}
                            onChange={(e) => {
                              const m = e.target.value;
                              setSupplierPayMethod(m);
                              if (isInstantMethodKey(m)) {
                                const first = getMasterAccountsForProvider(instantBalanceAccounts, m)[0];
                                setSupplierPayInstantId(first?.id || '');
                              }
                            }}
                            className="w-full px-3 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
                          >
                            <option value="cash">كاش الدرج ({formatCurrency(treasury?.drawerCash || 0)})</option>
                            <option value="vodafone_cash">فودافون كاش ({formatCurrency(treasury?.vodafoneCash || 0)})</option>
                            <option value="instapay">إنستاباي ({formatCurrency(treasury?.instapay || 0)})</option>
                            <option value="bank">حساب بنكي ({formatCurrency(treasury?.bankAccounts || 0)})</option>
                            <option value="fawry">فوري (ماستر)</option>
                            <option value="obay">أوباي (ماستر)</option>
                            <option value="masary">مصاري (ماستر)</option>
                          </select>

                          {supplierPayMethod === 'vodafone_cash' && shopWallets.length > 0 && (
                            <select
                              value={supplierPayWalletId}
                              onChange={(e) => setSupplierPayWalletId(e.target.value)}
                              className="w-full px-3 py-1.5 text-xs font-bold font-mono bg-slate-50 dark:bg-slate-800 border border-rose-200 dark:border-rose-800 rounded-lg"
                            >
                              {shopWallets.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.label} ({w.phoneNumber}) — {formatCurrency(w.balance || 0)}
                                </option>
                              ))}
                            </select>
                          )}

                          {supplierPayMethod === 'instapay' && instapayAccounts.length > 0 && (
                            <select
                              value={supplierPayInstapayId}
                              onChange={(e) => setSupplierPayInstapayId(e.target.value)}
                              className="w-full px-3 py-1.5 text-xs font-bold font-mono bg-slate-50 dark:bg-slate-800 border border-blue-200 dark:border-blue-800 rounded-lg"
                            >
                              {instapayAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.accountName}{acc.handle ? ` (${acc.handle})` : ''} — {formatCurrency(acc.balance || 0)}
                                </option>
                              ))}
                            </select>
                          )}

                          {supplierImmediateInstant && (
                            <select
                              value={resolvedSupplierInstantAcc?.id || ''}
                              onChange={(e) => setSupplierPayInstantId(e.target.value)}
                              className="w-full px-3 py-1.5 text-xs font-bold font-mono bg-slate-50 dark:bg-slate-800 border border-amber-200 dark:border-amber-800 rounded-lg"
                            >
                              {getMasterAccountsForProvider(instantBalanceAccounts, supplierPayMethod).map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.label?.trim() || acc.phoneNumber} — {formatCurrency(acc.balance || 0)}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Option 3 UI: From Unregistered Client */}
            {rechargeSource === 'unregistered_client' && (
              <div className="space-y-3 pt-1 animate-fadeIn">
                <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                  يُقيد المبلغ <strong>كدين على العميل ({clientName})</strong> ويتم خصم سداد العميل غير المسجل من أرصدة المحل.
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      رقم هاتف العميل غير المسجل (اختياري)
                    </label>
                    {unregPhoneCarrier?.name && hasUnregPhoneInput && isUnregPhoneValid && (
                      <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400">
                        ✓ {unregPhoneCarrier.name}
                      </span>
                    )}
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    dir="ltr"
                    value={unregisteredPhone}
                    onChange={(e) => setUnregisteredPhone(cleanEgyptianPhone(e.target.value))}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3.5 py-2 text-sm font-black font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                  {unregPhoneError && (
                    <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">
                      {unregPhoneError}
                    </p>
                  )}
                </div>

                <SupplierClientCommissionPanel
                  baseAmount={numAmount}
                  supplierCommission={unregSourceCommission}
                  clientCommission={unregClientCommission}
                  sourceTitle="نسبة المحاسبة للعميل غير المسجل:"
                  sourceSummaryLabel="صرف للعميل"
                  sourceTotalLabel="الصرف لغير المسجل"
                  clientTitle="نسبة العميل المسجل (اختياري):"
                />

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    طريقة سداد المحل للعميل غير المسجل:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setUnregisteredPayMethod('cash')}
                      className={`p-2.5 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-0.5 transition-all ${
                        unregisteredPayMethod === 'cash'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span>نقدي (كاش الدرج)</span>
                      <span className={`text-[10px] font-mono ${unregisteredPayMethod === 'cash' ? 'text-white/90' : 'text-slate-400'}`}>
                        {formatCurrency(treasury?.drawerCash || 0)}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setUnregisteredPayMethod('instapay')}
                      className={`p-2.5 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-0.5 transition-all ${
                        unregisteredPayMethod === 'instapay'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span>إنستاباي</span>
                      <span className={`text-[10px] font-mono ${unregisteredPayMethod === 'instapay' ? 'text-white/90' : 'text-slate-400'}`}>
                        {formatCurrency(treasury?.instapay || 0)}
                      </span>
                    </button>
                  </div>

                  {unregisteredPayMethod === 'instapay' && (
                    <div className="space-y-2 pt-1">
                      {instapayAccounts.length > 0 && (
                        <select
                          value={unregInstapayObj?.id || ''}
                          onChange={(e) => setUnregisteredInstapayId(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl"
                        >
                          {instapayAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.accountName} ({acc.handle}) — {formatCurrency(acc.balance || 0)}
                            </option>
                          ))}
                        </select>
                      )}

                      <InstapayFeeControl
                        amount={effectiveUnregPayoutAmt}
                        ratePerThousand={unregisteredInstapayFeeRate}
                        onChangeRate={setUnregisteredInstapayFeeRate}
                      />
                    </div>
                  )}

                  {unregSourceInsufficient && (
                    <p className="text-[11px] font-black text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 px-3 py-2 rounded-xl flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>
                        الرصيد المتاح ({formatCurrency(unregSourceAvailable)}) لا يكفي لسداد ({formatCurrency(unregTotalToDeduct)}).
                      </span>
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Pay Now vs Deferred Option (Client Recharges from Shop Balances / Supplier Only) */}
        {isClientWallet && rechargeSource !== 'unregistered_client' && (
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-3">
            <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
              حالة سداد العميل لهذا الشحن:
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentType('immediate')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  paymentType === 'immediate'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/25'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-emerald-50/50'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>سداد في وقتها (فوري)</span>
              </button>
              <button
                type="button"
                onClick={() => setPaymentType('deferred')}
                className={`py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  paymentType === 'deferred'
                    ? 'bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/25'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50/50'
                }`}
              >
                <Clock className="w-4 h-4 shrink-0" />
                <span>آجل (سيسدد لاحقاً)</span>
              </button>
            </div>

            {paymentType === 'immediate' ? (
              <div className="space-y-2.5 pt-1 animate-fadeIn">
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 block">
                  طريقة التحصيل الفوري (مرتبطة برأس المال وخطوط المحل):
                </span>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                      paymentMethod === 'cash'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <Banknote className="w-3.5 h-3.5" />
                      <span>نقدي (كاش)</span>
                    </div>
                    <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                      paymentMethod === 'cash' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                    }`}>
                      {formatCurrency(treasury?.drawerCash || 0)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('vodafone_cash')}
                    className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                      paymentMethod === 'vodafone_cash'
                        ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>فودافون كاش</span>
                      <span
                        className={`text-[9px] px-1 rounded font-mono font-black ${
                          paymentMethod === 'vodafone_cash' ? 'bg-black/20 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                        dir="ltr"
                      >
                        ×0.99
                      </span>
                    </div>
                    <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                      paymentMethod === 'vodafone_cash' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                    }`}>
                      {formatCurrency(treasury?.vodafoneCash || 0)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('instapay')}
                    className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                      paymentMethod === 'instapay'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>إنستاباي</span>
                    </div>
                    <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                      paymentMethod === 'instapay' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                    }`}>
                      {formatCurrency(treasury?.instapay || 0)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('bank')}
                    className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                      paymentMethod === 'bank'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <Landmark className="w-3.5 h-3.5" />
                      <span>تحويل بنكي</span>
                    </div>
                    <span className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded-full ${
                      paymentMethod === 'bank' ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                    }`}>
                      {formatCurrency(treasury?.bankAccounts || 0)}
                    </span>
                  </button>
                </div>

                <InstantMasterPicker
                  paymentMethod={paymentMethod}
                  onSelectMethod={(key, defaultId) => {
                    setPaymentMethod(key);
                    setSelectedInstantAccountId(defaultId || '');
                  }}
                  selectedAccountId={selectedInstantAccountId}
                  onSelectAccountId={setSelectedInstantAccountId}
                  accounts={instantBalanceAccounts}
                />

                {/* Live Calculation Strip for Vodafone Cash + Shop Wallet Selector (exact match to ClientPaymentModal) */}
                {paymentMethod === 'vodafone_cash' && (
                  <div className="space-y-2">
                    {numAmount > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs">
                        <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-200">
                          <Smartphone className="w-4 h-4 text-rose-600 shrink-0" />
                          <span className="font-bold">حساب فودافون كاش (المبلغ المدخل × 0.99):</span>
                        </div>
                        <div className="font-mono font-bold text-rose-900 dark:text-rose-100 flex items-center gap-1.5" dir="ltr">
                          <span>{formatCurrency(numAmount)} × 0.99</span>
                          <span>=</span>
                          <span className="text-sm font-black text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-rose-200 dark:border-rose-800">
                            {formatCurrency(effectiveVodafonePaid)}
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-rose-600" />
                          <span>اختر خط فودافون كاش المستلم (يضاف للخط ولإجمالي فودافون كاش):</span>
                        </label>
                        <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          {shopWallets?.length || 0} خط مسجل
                        </span>
                      </div>
                      <select
                        value={selectedShopWalletId}
                        onChange={(e) => setSelectedShopWalletId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/50"
                      >
                        {(shopWallets || []).length === 0 && (
                          <option value="">-- لا توجد خطوط محل مسجلة (سيتم الإيداع في إجمالي فودافون كاش فقط) --</option>
                        )}
                        {(shopWallets || []).map(w => {
                          const wStats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                          return (
                            <option key={w.id} value={w.id}>
                              {w.label || 'خط المحل'} ({w.phoneNumber}) - رصيد: {formatCurrency(w.balance || 0)} | متاح استقبال: {formatCurrency(wStats.remainingIncomingLimit)}
                            </option>
                          );
                        })}
                      </select>
                      {isImmediateShopReceiveOver && (
                        <p className="text-[11px] font-black text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700">
                          ⚠️ تنبيه: خط المحل ({immediateShopWalletObj?.label}) سيتجاوز حد الـ 200,000 ج.م سيولة! يمكن المتابعة مع التنبيه.
                        </p>
                      )}
                    </div>

                    {vodafoneTaxDiff > 0 && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 font-bold bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-xl">
                        ⚠️ سيتبقى فرق ضريبة فودافون كاش ({formatCurrency(vodafoneTaxDiff)}) مقيداً على حساب العميل للسداد لاحقاً.
                      </p>
                    )}
                  </div>
                )}

                {paymentMethod === 'instapay' && instapayAccounts.length > 0 && (
                  <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                        <span>اختر حساب إنستاباي المستلم:</span>
                      </label>
                      <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300">
                        {instapayAccounts.length} حساب مسجل
                      </span>
                    </div>
                    <select
                      value={selectedInstapayId}
                      onChange={(e) => setSelectedInstapayId(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                    >
                      {instapayAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountName}{acc.handle ? ` - (${acc.handle})` : ''} [المتاح: {formatCurrency(acc.balance || 0)}] {acc.isDefault ? '★ افتراضي' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-amber-700 dark:text-amber-400 font-bold bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-lg">
                سيُقيد المبلغ كآجل في كشف حساب العميل ويمكنه السداد لاحقاً.
              </p>
            )}
          </div>
        )}

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات أو مصدر الشحن (اختياري):
          </label>
          <input
            type="text"
            placeholder="مثال: شحن فوري من المحطة، إيداع كاش من العميل..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 rounded-xl"
          >
            إلغاء
          </button>
          
          <button
            type="submit"
            disabled={!isValidAmount || isSubmitting || isMissingInstantMaster || isSourceBlocked}
            className={`btn-interactive flex items-center gap-1.5 px-6 py-2.5 rounded-xl text-white font-bold text-xs sm:text-sm shadow-md transition-all ${
              isValidAmount && !isSubmitting && !isMissingInstantMaster && !isSourceBlocked
                ? (hasWarning || isOverShopMonthlyReceive || isImmediateShopReceiveOver)
                  ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/30 ring-1 ring-amber-500/40'
                  : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30 ring-1 ring-emerald-500/40'
                : 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed shadow-none'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {isSubmitting
                ? 'جاري الإضافة...'
                : (hasWarning || isOverShopMonthlyReceive || isImmediateShopReceiveOver)
                ? 'تأكيد شحن الرصيد (مع تنبيه التجاوز)'
                : isClientWallet
                ? 'تأكيد شحن الرصيد للعميل'
                : 'تأكيد إضافة الرصيد للمحفظة'}
            </span>
          </button>
        </div>

      </form>
    </dialog>
  );
}
