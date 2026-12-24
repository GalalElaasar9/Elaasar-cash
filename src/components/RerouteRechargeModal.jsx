import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import {
  formatCurrency,
  formatPhoneLtr,
  calculateWalletStats,
  cleanEgyptianPhone,
  convertArabicDigits,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianNetworkName,
  calculateMultiplierCommission,
  getShopWalletCostRate,
  calculateShopSaleProfit,
  resolveEntityCommissionPreset
} from '../utils/formatters';
import { INSTANT_PROVIDERS } from '../utils/instantBalance';
import { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import { ClientCommissionControl, SupplierClientCommissionPanel, useClientCommission, InstapayFeeControl, calculateInstapayFee } from './CommissionControl';
import SearchableSupplierSelect from './SearchableSupplierSelect';
import NumericInput from './NumericInput';
import { resolveRechargeCurrentSource, resolveRerouteTargetWallet } from '../utils/rechargeReroute';
import {
  ArrowLeftRight,
  X,
  AlertCircle,
  AlertTriangle,
  Store,
  Truck,
  Phone,
  Search,
  Check,
  ChevronDown,
  Zap,
  CheckCircle2,
  RotateCcw,
  Coins
} from 'lucide-react';

export default function RerouteRechargeModal() {
  const {
    activeModal,
    setActiveModal,
    modalData,
    setModalData,
    transactions = [],
    clients = [],
    suppliers = [],
    shopWallets = [],
    instapayAccounts = [],
    instantBalanceAccounts = [],
    treasury = {},
    rerouteClientRecharge,
    showToast,
    hasPermission
  } = useCash();

  const canViewCostAndProfit = hasPermission
    ? (hasPermission('viewCostPrices') && hasPermission('viewProfits'))
    : true;
  const canUseSupplierRecharge = hasPermission ? hasPermission('allowPurchasesAndSuppliers') : true;

  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);
  const tx = activeModal === 'rerouteRecharge' ? modalData?.tx || null : null;

  const client = useMemo(
    () =>
      tx
        ? clients.find(
            c =>
              c.id === (tx.clientId || tx.customerId) ||
              (!tx.isShopWallet && tx.walletId && (c.wallets || []).some(w => w.id === tx.walletId))
          ) || null
        : null,
    [clients, tx]
  );

  const walletShiftLabels = useMemo(() => {
    const map = {};
    if (client?.dailyShift?.isActive && client.dailyShift.shiftId) {
      map[client.dailyShift.shiftId] = `${client.dailyShift.title || 'يومية مفتوحة'} (مفتوحة)`;
    }
    for (const c of client?.dailyClosings || []) {
      if (c?.shiftId) {
        map[c.shiftId] = c.title || `يومية ${c.sequenceNumber || ''}`.trim();
      }
    }
    return map;
  }, [client]);

  const sortedClientWallets = useMemo(() => {
    const list = Array.isArray(client?.wallets) ? client.wallets : [];
    if (!tx?.shiftId) return list;
    // Strictly show wallets belonging to the transaction's own shift (plus untagged legacy wallets)
    // so old closed-shift multi-day numbers are never selected or polluted by mistake.
    const sameOrUntagged = list.filter(w => w && (!w.shiftId || w.shiftId === tx.shiftId));
    const rank = (w) => (w?.shiftId === tx.shiftId ? 0 : 1);
    return [...sameOrUntagged].sort((a, b) => rank(a) - rank(b));
  }, [client?.wallets, tx?.shiftId]);

  const currentInfo = useMemo(
    () =>
      resolveRechargeCurrentSource(tx, {
        transactions,
        suppliers,
        shopWallets,
        instapayAccounts,
        instantBalanceAccounts
      }),
    [tx, transactions, suppliers, shopWallets, instapayAccounts, instantBalanceAccounts]
  );

  const [refundAccountId, setRefundAccountId] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [nextSource, setNextSource] = useState('supplier'); // 'supplier' | 'shop_balances' | 'unregistered_client'
  const [targetPhone, setTargetPhone] = useState('');
  const [targetWalletId, setTargetWalletId] = useState('');
  const [walletSearch, setWalletSearch] = useState('');
  const [isWalletDropdownOpen, setIsWalletDropdownOpen] = useState(false);

  // Supplier options
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [supplierPayStatus, setSupplierPayStatus] = useState('deferred');
  const [supplierPayMethod, setSupplierPayMethod] = useState('cash');
  const [supplierPayWalletId, setSupplierPayWalletId] = useState('');
  const [supplierPayInstapayId, setSupplierPayInstapayId] = useState('');
  const [supplierPayInstantId, setSupplierPayInstantId] = useState('');
  const [supplierCode, setSupplierCode] = useState('');
  const supplierCommission = useClientCommission('none', '0.99');
  const supplierClientCommission = useClientCommission('none', '0.995');

  // Shop balance options
  const [srcShopChannel, setSrcShopChannel] = useState('vodafone_cash');
  const [srcShopWalletId, setSrcShopWalletId] = useState('');
  const [srcInstapayId, setSrcInstapayId] = useState('');
  const [srcInstantAccountId, setSrcInstantAccountId] = useState('');
  const shopBalanceCommission = useClientCommission('none', '0.995');

  // Unregistered client options
  const [unregisteredPhone, setUnregisteredPhone] = useState('');
  const [unregisteredPayMethod, setUnregisteredPayMethod] = useState('cash');
  const [unregisteredInstapayId, setUnregisteredInstapayId] = useState('');
  const [unregisteredInstapayFeeRate, setUnregisteredInstapayFeeRate] = useState('5');
  const unregSourceCommission = useClientCommission('deduct', '0.99');
  const unregClientCommission = useClientCommission('none', '0.995');

  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleClose = () => {
    setActiveModal(null);
    setModalData(null);
  };

  const shouldRender = useDialogPresence(activeModal === 'rerouteRecharge', dialogRef, {
    onRequestClose: handleClose
  });

  // Reset form defaults cleanly whenever opening for a transaction
  useEffect(() => {
    if (activeModal !== 'rerouteRecharge' || !tx) return;
    submitLockRef.current = false;

    const info = resolveRechargeCurrentSource(tx, {
      transactions,
      suppliers,
      shopWallets,
      instapayAccounts,
      instantBalanceAccounts
    });
    setRefundAccountId(info.detectedAccountId || '');
    const initialRawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
    setAmountInput(initialRawAmt > 0 ? String(initialRawAmt) : '');
    const initialWallet =
      client?.wallets?.find(w => w.id === tx.walletId) ||
      resolveRerouteTargetWallet(client, {
        targetWalletId: tx.walletId || '',
        targetPhone: tx.walletPhone || '',
        txShiftId: tx.shiftId || null
      }) ||
      null;
    setTargetWalletId(initialWallet?.id || tx.walletId || '');
    setTargetPhone(tx.walletPhone || initialWallet?.phoneNumber || '');
    setWalletSearch('');
    setIsWalletDropdownOpen(false);

    // Default active tab to the exact current funding source (let user switch if desired)
    const defaultNext =
      info.sourceType === 'supplier' && canUseSupplierRecharge
        ? 'supplier'
        : info.sourceType === 'shop_balances'
        ? 'shop_balances'
        : info.sourceType === 'unregistered_client'
        ? 'unregistered_client'
        : (canUseSupplierRecharge && suppliers.length > 0 ? 'supplier' : 'shop_balances');
    setNextSource(defaultNext);

    const defSup =
      info.supplierObj ||
      suppliers[0] ||
      null;
    setSelectedSupplierId(defSup?.id || '');
    const supPreset = resolveEntityCommissionPreset(defSup);
    const clientPreset = resolveEntityCommissionPreset(client);
    supplierCommission.reset(supPreset.mode, supPreset.factor);

    // Keep transaction's existing client commission preset by default so client balance doesn't shift unintentionally
    if (tx.hasPresetClientCommission && tx.clientCommissionMode && tx.clientCommissionMode !== 'none') {
      supplierClientCommission.reset(tx.clientCommissionMode, String(tx.clientCommissionFactor || clientPreset.factor || '0.995'));
      shopBalanceCommission.reset(tx.clientCommissionMode, String(tx.clientCommissionFactor || clientPreset.factor || '0.995'));
      unregClientCommission.reset(tx.clientCommissionMode, String(tx.clientCommissionFactor || clientPreset.factor || '0.995'));
    } else {
      supplierClientCommission.reset(clientPreset.mode, clientPreset.factor);
      shopBalanceCommission.reset(clientPreset.mode, clientPreset.factor);
      unregClientCommission.reset(clientPreset.mode, clientPreset.factor);
    }

    const prevTr = info.supplierTransferRecord;
    setSupplierPayStatus(prevTr?.paymentStatus === 'paid' ? 'paid' : 'deferred');
    setSupplierPayMethod(prevTr?.supplierPayMethod || 'cash');
    setSupplierPayWalletId(prevTr?.supplierPayWalletId || shopWallets[0]?.id || '');
    setSupplierPayInstapayId(prevTr?.supplierPayInstapayAccountId || instapayAccounts.find(a => a.isDefault)?.id || instapayAccounts[0]?.id || '');
    setSupplierPayInstantId(prevTr?.supplierPayInstantBalanceAccountId || '');
    setSupplierCode(prevTr?.transactionCode || '');

    setSrcShopChannel(info.sourceType === 'shop_balances' && info.sourceChannel ? info.sourceChannel : 'vodafone_cash');
    setSrcShopWalletId(
      info.sourceType === 'shop_balances' && info.detectedAccountKind === 'shopWallet' && info.detectedAccountId
        ? info.detectedAccountId
        : (shopWallets[0]?.id || '')
    );
    setSrcInstapayId(
      info.sourceType === 'shop_balances' && info.detectedAccountKind === 'instapay' && info.detectedAccountId
        ? info.detectedAccountId
        : (instapayAccounts.find(a => a.isDefault)?.id || instapayAccounts[0]?.id || '')
    );
    setSrcInstantAccountId(
      info.sourceType === 'shop_balances' && info.detectedAccountKind === 'instantBalance' && info.detectedAccountId
        ? info.detectedAccountId
        : ''
    );

    setUnregisteredPhone(tx.unregisteredPhone || '');
    setUnregisteredPayMethod(tx.unregisteredPayMethod || 'cash');
    setUnregisteredInstapayId(
      tx.unregisteredInstapayAccountId ||
      instapayAccounts.find(a => a.isDefault)?.id ||
      instapayAccounts[0]?.id ||
      ''
    );
    setUnregisteredInstapayFeeRate(
      tx.unregisteredInstapayFeeRate != null ? String(tx.unregisteredInstapayFeeRate) : '5'
    );
    unregSourceCommission.reset(
      tx.unregisteredCommissionMode || 'deduct',
      String(tx.unregisteredCommissionFactor || '0.99')
    );

    setNotes('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal, tx?.id]);

  const cleanTargetPhone = cleanEgyptianPhone(targetPhone);
  const matchedOwnWallet = useMemo(
    () =>
      cleanTargetPhone
        ? resolveRerouteTargetWallet(client, {
            targetWalletId,
            targetPhone: cleanTargetPhone,
            txShiftId: tx?.shiftId || null
          })
        : null,
    [client, targetWalletId, cleanTargetPhone, tx?.shiftId]
  );

  if (!shouldRender || !tx) return null;

  const origRawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
  const parsedAmountNum = Number(convertArabicDigits(String(amountInput || '')).replace(/,/g, '').trim());
  const isAmountValid = Number.isFinite(parsedAmountNum) && parsedAmountNum > 0;
  const rawAmt = isAmountValid ? Number(parsedAmountNum.toFixed(2)) : 0;
  const amountChanged = isAmountValid && Math.abs(rawAmt - origRawAmt) > 0.009;
  const amountDelta = Number((rawAmt - origRawAmt).toFixed(2));

  // Helpers accounting for refund returning to the same account when re-routing within same channel
  const refundShopId = currentInfo.detectedAccountKind === 'shopWallet' ? (refundAccountId || currentInfo.detectedAccountId) : null;
  const refundInstaId = currentInfo.detectedAccountKind === 'instapay' ? (refundAccountId || currentInfo.detectedAccountId) : null;
  const refundInstantId = currentInfo.detectedAccountKind === 'instantBalance' ? (refundAccountId || currentInfo.detectedAccountId) : null;

  const getEffShopBal = (w) => (Number(w?.balance) || 0) + (w?.id === refundShopId ? currentInfo.refundAmount : 0);
  const getEffInstaBal = (acc) =>
    (acc ? (Number(acc.balance) || 0) : (Number(treasury?.instapay) || 0)) +
    (acc?.id === refundInstaId ? currentInfo.refundAmount : 0);
  const getEffInstantBal = (acc) => (Number(acc?.balance) || 0) + (acc?.id === refundInstantId ? currentInfo.refundAmount : 0);
  const effDrawerCash = (Number(treasury?.drawerCash) || 0) + (currentInfo.detectedAccountKind === 'drawerCash' ? currentInfo.refundAmount : 0);

  // Shop balances state
  const srcShopWalletObj = shopWallets.find(w => w.id === srcShopWalletId) || shopWallets[0] || null;
  const srcInstapayObj = instapayAccounts.find(a => a.id === srcInstapayId) || instapayAccounts.find(a => a.isDefault) || instapayAccounts[0] || null;
  const isSrcInstant = isInstantMethodKey(srcShopChannel);
  const resolvedSrcInstantAcc = isSrcInstant
    ? (getMasterAccountsForProvider(instantBalanceAccounts, srcShopChannel).find(a => a.id === srcInstantAccountId) ||
       getMasterAccountsForProvider(instantBalanceAccounts, srcShopChannel)[0] ||
       null)
    : null;
  const srcShopCostInfo = srcShopWalletObj ? getShopWalletCostRate(srcShopWalletObj) : { costRate: 1, hasCostBasis: false };
  const shopBalCommCalc = calculateMultiplierCommission(rawAmt, shopBalanceCommission.mode, shopBalanceCommission.factor);
  const effectiveShopVodafoneClientAmt = shopBalanceCommission.mode !== 'none' ? shopBalCommCalc.finalAmount : rawAmt;
  const srcShopSaleEval = srcShopWalletObj
    ? calculateShopSaleProfit({
        faceAmount: rawAmt,
        saleAmount: effectiveShopVodafoneClientAmt,
        costRate: srcShopCostInfo.costRate
      })
    : null;

  let shopSourceInsufficient = false;
  let shopSourceErrorMsg = '';
  if (nextSource === 'shop_balances' && rawAmt > 0) {
    if (srcShopChannel === 'vodafone_cash') {
      if (!srcShopWalletObj) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = 'لا توجد خطوط محل مسجلة.';
      } else if (rawAmt > getEffShopBal(srcShopWalletObj)) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = `رصيد خط المحل المتاح (${formatCurrency(getEffShopBal(srcShopWalletObj))}) أقل من المبلغ (${formatCurrency(rawAmt)}).`;
      }
    } else if (srcShopChannel === 'instapay') {
      const avail = getEffInstaBal(srcInstapayObj);
      if (rawAmt > avail) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = `رصيد إنستاباي المتاح (${formatCurrency(avail)}) أقل من المبلغ.`;
      }
    } else if (isSrcInstant) {
      if (!resolvedSrcInstantAcc) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = 'لا يوجد رقم ماستر مسجل لهذه الخدمة.';
      } else if (rawAmt > getEffInstantBal(resolvedSrcInstantAcc)) {
        shopSourceInsufficient = true;
        shopSourceErrorMsg = `رصيد الماستر (${formatCurrency(getEffInstantBal(resolvedSrcInstantAcc))}) أقل من المبلغ.`;
      }
    }
  }

  // Supplier state
  const selectedSupplierObj = suppliers.find(s => s.id === selectedSupplierId) || null;
  const handleSelectSupplier = (sid) => {
    setSelectedSupplierId(sid);
    const sup = suppliers.find(s => s.id === sid);
    const preset = resolveEntityCommissionPreset(sup);
    supplierCommission.reset(preset.mode, preset.factor);
  };
  const supplierCommCalc = calculateMultiplierCommission(rawAmt, supplierCommission.mode, supplierCommission.factor);
  const supplierClientCommCalc = calculateMultiplierCommission(rawAmt, supplierClientCommission.mode, supplierClientCommission.factor);
  const effectiveSupplierAmt = supplierCommission.mode === 'none' ? rawAmt : supplierCommCalc.finalAmount;
  const effectiveSupplierClientAmt = supplierClientCommission.mode === 'none' ? rawAmt : supplierClientCommCalc.finalAmount;
  const supplierImmediateInstant = supplierPayStatus === 'paid' && isInstantMethodKey(supplierPayMethod);
  const resolvedSupplierInstantAcc = supplierImmediateInstant
    ? (getMasterAccountsForProvider(instantBalanceAccounts, supplierPayMethod).find(a => a.id === supplierPayInstantId) ||
       getMasterAccountsForProvider(instantBalanceAccounts, supplierPayMethod)[0] ||
       null)
    : null;

  // Unregistered client state
  const cleanUnregPhone = cleanEgyptianPhone(unregisteredPhone);
  const hasUnregPhoneInput = cleanUnregPhone.length > 0;
  const unregPhoneError = cleanUnregPhone.length >= 3 ? getEgyptianPhoneError(cleanUnregPhone) : null;
  const unregPhoneCarrier = hasUnregPhoneInput ? getEgyptianNetworkName(cleanUnregPhone) : null;
  const isUnregPhoneValid = !hasUnregPhoneInput || isValidEgyptianPhone(cleanUnregPhone);
  const unregSourceCommCalc = calculateMultiplierCommission(rawAmt, unregSourceCommission.mode, unregSourceCommission.factor);
  const effectiveUnregPayoutAmt = unregSourceCommission.mode !== 'none' ? unregSourceCommCalc.finalAmount : rawAmt;
  const unregClientCommCalc = calculateMultiplierCommission(rawAmt, unregClientCommission.mode, unregClientCommission.factor);
  const effectiveUnregClientAmt = unregClientCommission.mode !== 'none' ? unregClientCommCalc.finalAmount : rawAmt;
  const unregInstapayObj = instapayAccounts.find(a => a.id === unregisteredInstapayId) || instapayAccounts.find(a => a.isDefault) || instapayAccounts[0] || null;
  const unregInstapayCalc = calculateInstapayFee(effectiveUnregPayoutAmt, unregisteredInstapayFeeRate);
  const unregTotalToDeduct = unregisteredPayMethod === 'instapay' ? unregInstapayCalc.totalWithFee : effectiveUnregPayoutAmt;
  const unregSourceInsufficient =
    nextSource === 'unregistered_client' &&
    (unregisteredPayMethod === 'cash'
      ? unregTotalToDeduct > effDrawerCash
      : unregTotalToDeduct > getEffInstaBal(unregInstapayObj));

  const origWalletPhoneClean = cleanEgyptianPhone(tx.walletPhone || client?.wallets?.find(w => w.id === tx.walletId)?.phoneNumber || '');
  const hasTargetPhoneInput = cleanTargetPhone.length > 0;
  const targetPhoneError = hasTargetPhoneInput
    ? (cleanTargetPhone.length >= 3 ? getEgyptianPhoneError(cleanTargetPhone) : getEgyptianPhoneError(cleanTargetPhone))
    : (origWalletPhoneClean ? 'يرجى إدخال رقم الخط الجديد (11 رقماً)' : null);
  const targetPhoneCarrier = hasTargetPhoneInput ? getEgyptianNetworkName(cleanTargetPhone) : null;
  const targetPhoneValid =
    (!origWalletPhoneClean && !hasTargetPhoneInput) ||
    isValidEgyptianPhone(cleanTargetPhone);

  const isFormBlocked =
    !isAmountValid ||
    !targetPhoneValid ||
    (nextSource === 'supplier' && (!selectedSupplierObj || (supplierImmediateInstant && !resolvedSupplierInstantAcc))) ||
    (nextSource === 'shop_balances' && shopSourceInsufficient) ||
    (nextSource === 'unregistered_client' && (!isUnregPhoneValid || unregSourceInsufficient));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (activeModal !== 'rerouteRecharge' || isFormBlocked || isSubmitting || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;

    setIsSubmitting(true);
    try {
      let payload = {
        nextSource,
        refundAccountId: refundAccountId || null,
        rawAmount: rawAmt,
        targetWalletPhone: cleanTargetPhone,
        targetWalletId: matchedOwnWallet?.id || (cleanTargetPhone === origWalletPhoneClean ? targetWalletId : null),
        notes: notes.trim()
      };

      if (nextSource === 'supplier') {
        payload = {
          ...payload,
          supplierId: selectedSupplierObj.id,
          supplierAmount: effectiveSupplierAmt,
          supplierCommissionMode: supplierCommCalc.effectiveMode,
          supplierCommissionAmt: supplierCommCalc.commissionAmount,
          supplierPayStatus,
          supplierPayMethod,
          supplierPayWalletId: supplierPayMethod === 'vodafone_cash' ? supplierPayWalletId : null,
          supplierPayInstapayAccountId: supplierPayMethod === 'instapay' ? supplierPayInstapayId : null,
          supplierPayInstantBalanceAccountId: supplierImmediateInstant ? (resolvedSupplierInstantAcc?.id || null) : null,
          supplierCode,
          clientAmount: effectiveSupplierClientAmt,
          hasPresetClientCommission: true,
          clientCommissionMode: supplierClientCommission.mode !== 'none' ? supplierClientCommCalc.effectiveMode : 'none',
          clientCommissionFactor: supplierClientCommission.mode !== 'none' ? supplierClientCommission.factor : null,
          clientCommissionAmt: supplierClientCommission.mode !== 'none' ? supplierClientCommCalc.commissionAmount : 0
        };
      } else if (nextSource === 'shop_balances') {
        const isVf = srcShopChannel === 'vodafone_cash';
        payload = {
          ...payload,
          sourceChannel: srcShopChannel,
          sourceShopWalletId: isVf ? (srcShopWalletObj?.id || null) : null,
          sourceInstapayAccountId: srcShopChannel === 'instapay' ? (srcInstapayObj?.id || null) : null,
          sourceInstantBalanceAccountId: isSrcInstant ? (resolvedSrcInstantAcc?.id || null) : null,
          clientAmount: isVf ? effectiveShopVodafoneClientAmt : rawAmt,
          hasPresetClientCommission: Boolean(isVf && shopBalanceCommission.mode !== 'none'),
          clientCommissionMode: isVf && shopBalanceCommission.mode !== 'none' ? shopBalCommCalc.effectiveMode : 'none',
          clientCommissionFactor: isVf && shopBalanceCommission.mode !== 'none' ? shopBalanceCommission.factor : null,
          clientCommissionAmt: isVf && shopBalanceCommission.mode !== 'none' ? shopBalCommCalc.commissionAmount : 0,
          shopSaleCostRate: isVf && srcShopSaleEval ? srcShopCostInfo.costRate : null,
          shopSaleCostBasis: isVf && srcShopSaleEval ? srcShopSaleEval.costBasis : null,
          shopSaleAmount: isVf && srcShopSaleEval ? srcShopSaleEval.saleAmount : null,
          shopSaleProfit: isVf && srcShopSaleEval ? srcShopSaleEval.profit : null
        };
      } else {
        payload = {
          ...payload,
          unregisteredPhone: cleanUnregPhone,
          unregisteredPayMethod,
          unregisteredInstapayAccountId: unregisteredPayMethod === 'instapay' ? (unregInstapayObj?.id || null) : null,
          unregisteredInstapayFeeRate: unregisteredPayMethod === 'instapay' ? (Number(unregisteredInstapayFeeRate) || 0) : 0,
          unregisteredInstapayFeeAmount: unregisteredPayMethod === 'instapay' ? unregInstapayCalc.feeAmount : 0,
          unregisteredPayoutAmount: effectiveUnregPayoutAmt,
          unregisteredCommissionMode: unregSourceCommission.mode !== 'none' ? unregSourceCommCalc.effectiveMode : 'none',
          unregisteredCommissionFactor: unregSourceCommission.mode !== 'none' ? unregSourceCommission.factor : null,
          unregisteredCommissionAmt: unregSourceCommission.mode !== 'none' ? unregSourceCommCalc.commissionAmount : 0,
          clientAmount: effectiveUnregClientAmt,
          hasPresetClientCommission: true,
          clientCommissionMode: unregClientCommission.mode !== 'none' ? unregClientCommCalc.effectiveMode : 'none',
          clientCommissionFactor: unregClientCommission.mode !== 'none' ? unregClientCommission.factor : null,
          clientCommissionAmt: unregClientCommission.mode !== 'none' ? unregClientCommCalc.commissionAmount : 0
        };
      }

      const result = rerouteClientRecharge(tx.id, payload);
      if (result) {
        didComplete = true;
        handleClose();
      }
    } finally {
      setIsSubmitting(false);
      if (!didComplete) submitLockRef.current = false;
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="reroute-recharge-title"
      className="fixed inset-0 m-auto z-50 w-[calc(100%-1.5rem)] sm:w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-4 sm:p-5 bg-gradient-to-l from-blue-900 via-slate-900 to-slate-950 text-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-blue-500/25 text-blue-300 shrink-0">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 id="reroute-recharge-title" className="text-sm sm:text-base font-black truncate">
              تعديل مسار ومصدر الشحن
            </h2>
            <p className="text-[11px] text-slate-300 truncate">
              {client?.name || tx.customerName || 'العميل'} • {tx.walletPhone || tx.walletLabel} • مبلغ الشحن:{' '}
              <strong className="font-mono text-emerald-300">{formatCurrency(origRawAmt)}</strong>
              {amountChanged && (
                <span className="text-amber-300 font-mono font-black">
                  {' '}← {formatCurrency(rawAmt)}
                </span>
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="p-1.5 text-slate-300 hover:text-white rounded-lg shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 max-h-[80vh] overflow-y-auto">
        {/* Current Source & Automatic Reversal Summary */}
        <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-blue-900 dark:text-blue-200">المسار المسجّل حالياً:</span>
            <span className="px-2.5 py-0.5 rounded-lg bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-black">
              {currentInfo.label}
            </span>
          </div>
          <div className="flex items-start gap-2 text-[11px] font-bold text-blue-800 dark:text-blue-300">
            <RotateCcw className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
            <span>{currentInfo.refundSummary}</span>
          </div>

          {currentInfo.needsRefundAccountPicker && (
            <div className="pt-1 space-y-1">
              <label className="block text-[11px] font-black text-blue-900 dark:text-blue-200">
                اختر الحساب الذي سيُردّ إليه الرصيد السابق ({formatCurrency(currentInfo.refundAmount)}):
              </label>
              {currentInfo.detectedAccountKind === 'shopWallet' && (
                <select
                  value={refundAccountId}
                  onChange={(e) => setRefundAccountId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl"
                >
                  {shopWallets.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.label} ({formatPhoneLtr(w.phoneNumber)}) — {formatCurrency(w.balance || 0)}
                    </option>
                  ))}
                </select>
              )}
              {currentInfo.detectedAccountKind === 'instapay' && (
                <select
                  value={refundAccountId}
                  onChange={(e) => setRefundAccountId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl"
                >
                  {instapayAccounts.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountName}{acc.handle ? ` (${acc.handle})` : ''} — {formatCurrency(acc.balance || 0)}
                    </option>
                  ))}
                </select>
              )}
              {currentInfo.detectedAccountKind === 'instantBalance' && (
                <select
                  value={refundAccountId}
                  onChange={(e) => setRefundAccountId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700 rounded-xl"
                >
                  {getMasterAccountsForProvider(instantBalanceAccounts, currentInfo.sourceChannel).map(acc => (
                    <option key={acc.id} value={acc.id}>
                      {acc.label?.trim() || acc.phoneNumber} — {formatCurrency(acc.balance || 0)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Recharge Amount Editor */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="reroute-raw-amount" className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>مبلغ الشحن الأساسي (قبل العمولة)</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {amountChanged && (
                <>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-black ${
                      amountDelta > 0
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                    }`}
                    dir="ltr"
                  >
                    {amountDelta > 0 ? `+${formatCurrency(amountDelta)}` : formatCurrency(amountDelta)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAmountInput(String(origRawAmt))}
                    className="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"
                  >
                    إرجاع ({formatCurrency(origRawAmt)})
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="relative">
            <NumericInput
              id="reroute-raw-amount"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="أدخل مبلغ الشحن..."
              dir="ltr"
              className={`w-full pl-14 pr-3.5 py-2 text-sm font-mono font-black rounded-xl bg-white dark:bg-slate-900 border transition-colors focus:outline-none ${
                !isAmountValid
                  ? 'border-rose-400 dark:border-rose-700 text-rose-700 dark:text-rose-300 focus:ring-2 focus:ring-rose-500/20'
                  : 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20'
              }`}
            />
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400 pointer-events-none">
              ج.م
            </span>
          </div>

          {!isAmountValid ? (
            <p className="text-[11px] font-black text-rose-600 dark:text-rose-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>يرجى إدخال مبلغ شحن صحيح أكبر من صفر.</span>
            </p>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              عند تعديل المبلغ، يتم استرداد المبلغ القديم ({formatCurrency(origRawAmt)}) من المسار السابق وخصم/حساب المبلغ الجديد ({formatCurrency(rawAmt)}) في المسار المختار تلقائياً.
            </p>
          )}
        </div>

        {/* Target Client Wallet / Phone Number Editor */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>رقم خط العميل المستلم للشحنة</span>
            </label>
            {targetPhoneCarrier?.name && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                {targetPhoneCarrier.name}
              </span>
            )}
          </div>

          {sortedClientWallets.length > 0 && (() => {
            const rawQ = walletSearch.trim().toLowerCase();
            const normQ = convertArabicDigits(rawQ);
            const digitQ = normQ.replace(/\D/g, '');
            const cleanQ = cleanEgyptianPhone(normQ);
            const filteredWallets = rawQ
              ? sortedClientWallets.filter(w => {
                  const phoneClean = cleanEgyptianPhone(w.phoneNumber || '');
                  const phoneDigits = String(w.phoneNumber || '').replace(/\D/g, '');
                  const label = (w.label || '').toLowerCase();
                  return (
                    label.includes(rawQ) ||
                    (w.phoneNumber || '').toLowerCase().includes(normQ) ||
                    (digitQ && phoneDigits.includes(digitQ)) ||
                    (cleanQ && phoneClean.includes(cleanQ))
                  );
                })
              : sortedClientWallets;
            const exactWalletMatch = digitQ
              ? sortedClientWallets.some(w => String(w.phoneNumber || '').replace(/\D/g, '') === digitQ)
              : false;
            const showOptionsList = isWalletDropdownOpen || rawQ.length > 0;

            return (
              <div className="space-y-1.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={walletSearch}
                    onFocus={() => setIsWalletDropdownOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWalletSearch(val);
                      setIsWalletDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (filteredWallets.length > 0) {
                          const picked = filteredWallets[0];
                          setTargetWalletId(picked.id);
                          setTargetPhone(picked.phoneNumber || '');
                          setIsWalletDropdownOpen(false);
                        } else if (digitQ.length >= 3) {
                          setTargetWalletId('');
                          setTargetPhone(digitQ);
                          setIsWalletDropdownOpen(false);
                        }
                      }
                    }}
                    placeholder="ابحث في أرقام العميل المسجلة أو اكتب رقماً..."
                    className="w-full pr-8 pl-8 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                  />
                  {walletSearch && (
                    <button
                      type="button"
                      onClick={() => setWalletSearch('')}
                      className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute left-2 top-1/2 -translate-y-1/2"
                      title="مسح البحث"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Custom Select Trigger */}
                <button
                  type="button"
                  onClick={() => setIsWalletDropdownOpen(prev => !prev)}
                  className="w-full px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl text-slate-900 dark:text-white flex items-center justify-between gap-2 hover:border-blue-400 transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    {matchedOwnWallet ? (
                      <>
                        <span className="font-mono font-black text-blue-700 dark:text-blue-300" dir="ltr">
                          {formatPhoneLtr(matchedOwnWallet.phoneNumber)}
                        </span>
                        {matchedOwnWallet.label && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            — {matchedOwnWallet.label}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-slate-600 dark:text-slate-300 truncate">
                        -- اختيار رقم من محافظ العميل ({sortedClientWallets.length}) --
                      </span>
                    )}
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${showOptionsList ? 'rotate-180' : ''}`}
                  />
                </button>

                {/* Scrollable Select Options with max-height */}
                {showOptionsList && (
                  <div className="max-h-40 overflow-y-auto space-y-1 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 shadow-sm">
                    {filteredWallets.map((w) => {
                      const isSelected = matchedOwnWallet?.id === w.id;
                      const wCarrier = getEgyptianNetworkName(w.phoneNumber);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => {
                            setTargetWalletId(w.id);
                            setTargetPhone(w.phoneNumber || '');
                            setIsWalletDropdownOpen(false);
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-right flex items-center justify-between gap-2 text-xs transition-all border ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50/90 dark:bg-blue-950/60 text-blue-900 dark:text-blue-100'
                              : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                              isSelected ? 'bg-blue-600 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-transparent'
                            }`}>
                              <Check className="w-3 h-3" />
                            </span>
                            <span className="font-mono font-bold shrink-0" dir="ltr">
                              {formatPhoneLtr(w.phoneNumber)}
                            </span>
                            {w.label && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                ({w.label})
                              </span>
                            )}
                            {w.shiftId && walletShiftLabels[w.shiftId] && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                                  tx?.shiftId && w.shiftId === tx.shiftId
                                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {walletShiftLabels[w.shiftId]}
                              </span>
                            )}
                          </div>
                          {wCarrier?.name && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 shrink-0">
                              {wCarrier.name}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {digitQ.length >= 3 && !exactWalletMatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setTargetWalletId('');
                          setTargetPhone(digitQ);
                          setIsWalletDropdownOpen(false);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg text-right flex items-center justify-between gap-2 text-xs bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 transition-colors"
                      >
                        <span className="font-bold">استخدام الرقم المكتوب كرقم جديد:</span>
                        <span className="font-mono font-black" dir="ltr">{digitQ}</span>
                      </button>
                    )}

                    {filteredWallets.length === 0 && digitQ.length < 3 && (
                      <p className="py-2.5 text-center text-[11px] font-bold text-slate-400">
                        لا توجد أرقام مطابقة للبحث — يمكنك كتابة الرقم الجديد في الخانة أدناه.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="space-y-1">
            <input
              type="tel"
              dir="ltr"
              value={targetPhone}
              onChange={(e) => {
                setTargetPhone(e.target.value);
                setTargetWalletId('');
              }}
              placeholder="01XXXXXXXXX"
              className={`w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold bg-white dark:bg-slate-900 border rounded-xl focus:outline-none ${
                targetPhoneError
                  ? 'border-rose-400 focus:border-rose-500 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 focus:border-blue-500 text-slate-900 dark:text-white'
              }`}
            />
            {targetPhoneError ? (
              <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{targetPhoneError}</span>
              </p>
            ) : cleanTargetPhone && cleanTargetPhone !== origWalletPhoneClean ? (
              <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                {matchedOwnWallet
                  ? `سيتم نقل العملية إلى محفظة العميل (${matchedOwnWallet.label || formatPhoneLtr(matchedOwnWallet.phoneNumber)}).`
                  : 'رقم جديد — سيتم حفظه كمحفظة جديدة لهذا العميل وربط العملية به فوراً.'}
              </p>
            ) : null}
          </div>
        </div>

        {/* Target New Source Picker */}
        <div className="space-y-3">
          <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
            اختر المسار والمصدر الجديد للعملية:
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {canUseSupplierRecharge && (
              <button
                type="button"
                onClick={() => setNextSource('supplier')}
                className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  nextSource === 'supplier'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                }`}
              >
                <Truck className="w-4 h-4 shrink-0" />
                <span>تحويل إلى مورد</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setNextSource('shop_balances')}
              className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                nextSource === 'shop_balances'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              <Store className="w-4 h-4 shrink-0" />
              <span>تحويل إلى المحل</span>
            </button>

            <button
              type="button"
              onClick={() => setNextSource('unregistered_client')}
              className={`p-2.5 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                nextSource === 'unregistered_client'
                  ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
              }`}
            >
              <Phone className="w-4 h-4 shrink-0" />
              <span>عميل غير مسجل</span>
            </button>
          </div>

          {/* TARGET 1: SUPPLIER */}
          {nextSource === 'supplier' && (
            <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 animate-fadeIn">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  اختر المورد المطلوب تحويل العملية لحسابه *:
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
                    baseAmount={rawAmt}
                    supplierCommission={supplierCommission}
                    clientCommission={supplierClientCommission}
                  />

                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                    <label className="block text-[11px] font-black text-slate-700 dark:text-slate-300">
                      حالة السداد للمورد:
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
                          <option value="cash">كاش الدرج ({formatCurrency(effDrawerCash)})</option>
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
                                {w.label} ({formatPhoneLtr(w.phoneNumber)}) — {formatCurrency(getEffShopBal(w))}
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
                                {acc.accountName}{acc.handle ? ` (${acc.handle})` : ''} — {formatCurrency(getEffInstaBal(acc))}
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
                                {acc.label?.trim() || acc.phoneNumber} — {formatCurrency(getEffInstantBal(acc))}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                  </div>

                  <input
                    type="text"
                    value={supplierCode}
                    onChange={(e) => setSupplierCode(e.target.value)}
                    placeholder="كود عملية المورد (اختياري)"
                    className="w-full px-3 py-2 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                  />
                </>
              )}
            </div>
          )}

          {/* TARGET 2: SHOP BALANCES */}
          {nextSource === 'shop_balances' && (
            <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 animate-fadeIn">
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
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>

              {srcShopChannel === 'vodafone_cash' && (
                <div className="space-y-2.5">
                  <select
                    value={srcShopWalletObj?.id || ''}
                    onChange={(e) => setSrcShopWalletId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl"
                  >
                    {shopWallets.map((w) => {
                      const wSt = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                      return (
                        <option key={w.id} value={w.id}>
                          {w.label || 'خط المحل'} ({formatPhoneLtr(w.phoneNumber)}) — متاح: {formatCurrency(getEffShopBal(w))} | حد اليوم: {formatCurrency(wSt.remainingDailyTransfer)}
                        </option>
                      );
                    })}
                  </select>

                  <ClientCommissionControl
                    compact={false}
                    allowNone
                    title="عمولة البيع:"
                    baseAmount={rawAmt}
                    commission={shopBalanceCommission}
                    summaryLabel="على العميل"
                  />

                  {canViewCostAndProfit && srcShopSaleEval && (
                    <div className={`p-2.5 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
                      srcShopSaleEval.isLoss
                        ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 text-rose-700 dark:text-rose-200'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 text-emerald-800 dark:text-emerald-200'
                    }`}>
                      <span>التكلفة: <strong className="font-mono">{formatCurrency(srcShopSaleEval.costBasis)}</strong></span>
                      <span className="font-mono font-black" dir="ltr">
                        {srcShopSaleEval.profit >= 0 ? `ربح: +${formatCurrency(srcShopSaleEval.profit)}` : `خسارة: ${formatCurrency(srcShopSaleEval.profit)}`}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {srcShopChannel === 'instapay' && (
                <select
                  value={srcInstapayObj?.id || ''}
                  onChange={(e) => setSrcInstapayId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl"
                >
                  {instapayAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountName}{acc.handle ? ` (${acc.handle})` : ''} — المتاح: {formatCurrency(getEffInstaBal(acc))}
                    </option>
                  ))}
                </select>
              )}

              {isSrcInstant && (
                <select
                  value={resolvedSrcInstantAcc?.id || ''}
                  onChange={(e) => setSrcInstantAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl"
                >
                  {getMasterAccountsForProvider(instantBalanceAccounts, srcShopChannel).map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.label?.trim() || acc.phoneNumber} ({acc.phoneNumber}) — المتاح: {formatCurrency(getEffInstantBal(acc))}
                    </option>
                  ))}
                </select>
              )}

              {shopSourceInsufficient && (
                <p className="text-[11px] font-black text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 px-3 py-2 rounded-xl flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{shopSourceErrorMsg}</span>
                </p>
              )}
            </div>
          )}

          {/* TARGET 3: UNREGISTERED CLIENT */}
          {nextSource === 'unregistered_client' && (
            <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 animate-fadeIn">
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
                  placeholder="01XXXXXXXXX (اختياري)"
                  className="w-full px-3.5 py-2 text-sm font-black font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
                />
                {unregPhoneError && (
                  <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1">{unregPhoneError}</p>
                )}
              </div>

              <SupplierClientCommissionPanel
                baseAmount={rawAmt}
                supplierCommission={unregSourceCommission}
                clientCommission={unregClientCommission}
                sourceTitle="نسبة المحاسبة للعميل غير المسجل:"
                sourceSummaryLabel="صرف للعميل"
                sourceTotalLabel="الصرف لغير المسجل"
                clientTitle="نسبة العميل المسجل (اختياري):"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUnregisteredPayMethod('cash')}
                  className={`p-2.5 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-0.5 ${
                    unregisteredPayMethod === 'cash'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span>نقدي (كاش الدرج)</span>
                  <span className="text-[10px] font-mono">{formatCurrency(effDrawerCash)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUnregisteredPayMethod('instapay')}
                  className={`p-2.5 rounded-xl border text-xs font-black flex flex-col items-center justify-center gap-0.5 ${
                    unregisteredPayMethod === 'instapay'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <span>إنستاباي</span>
                  <span className="text-[10px] font-mono">{formatCurrency(getEffInstaBal(unregInstapayObj))}</span>
                </button>
              </div>

              {unregisteredPayMethod === 'instapay' && (
                <div className="space-y-2">
                  {instapayAccounts.length > 0 && (
                    <select
                      value={unregInstapayObj?.id || ''}
                      onChange={(e) => setUnregisteredInstapayId(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl"
                    >
                      {instapayAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountName}{acc.handle ? ` (${acc.handle})` : ''} — المتاح: {formatCurrency(getEffInstaBal(acc))}
                        </option>
                      ))}
                    </select>
                  )}
                  <InstapayFeeControl
                    amount={effectiveUnregPayoutAmt}
                    feeRate={unregisteredInstapayFeeRate}
                    setFeeRate={setUnregisteredInstapayFeeRate}
                  />
                </div>
              )}

              {unregSourceInsufficient && (
                <p className="text-[11px] font-black text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 px-3 py-2 rounded-xl flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>الرصيد المتاح لا يكفي لسداد العميل غير المسجل ({formatCurrency(unregTotalToDeduct)}).</span>
                </p>
              )}
            </div>
          )}

          {/* Optional notes override */}
          <div>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات إضافية (اختياري — اتركه فارغاً لتحديث البيان تلقائياً)"
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={isFormBlocked || isSubmitting}
            className="btn-interactive inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black shadow-sm"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>تأكيد تعديل المسار والأرصدة</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
