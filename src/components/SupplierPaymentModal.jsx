import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import NumericInput from './NumericInput';
import { 
  formatCurrency, 
  calculateWalletStats, 
  formatPhone,
  formatPhoneLtr,
  calculateMultiplierCommission
} from '../utils/formatters';
import { 
  CreditCard, 
  X, 
  DollarSign, 
  Wallet, 
  CheckCircle2, 
  Building2, 
  FileText,
  Smartphone,
  Landmark,
  AlertTriangle,
  Percent,
  Minus,
  Plus
} from 'lucide-react';
import InstantMasterPicker, { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import { ClientCommissionControl, useClientCommission } from './CommissionControl';
import { computeSupplierAccounts } from '../utils/supplierAccounting';
import CrossEntityDestinationPicker from './CrossEntityDestinationPicker';

export default function SupplierPaymentModal() {
  const { 
    activeModal, 
    setActiveModal, 
    modalData, 
    suppliers = [],
    clients = [],
    purchases = [],
    shopWallets = [], 
    instapayAccounts = [],
    instantBalanceAccounts = [],
    treasury = {},
    transactions, 
    recordSupplierPayment, 
    addSupplierPayment,
    showToast 
  } = useCash();

  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);
  const purchase = modalData?.purchase || null;
  const targetSupplier = modalData?.supplier || null;
  const isPurchaseMode = Boolean(purchase);
  const isSupplierMode = !purchase && Boolean(targetSupplier);

  const liveSupplierAccount = isSupplierMode
    ? computeSupplierAccounts({
        suppliers: suppliers.some(s => s.id === targetSupplier.id)
          ? suppliers.filter(s => s.id === targetSupplier.id)
          : [targetSupplier],
        purchases,
        timeRange: 'all'
      })[0] || null
    : null;
  const supplierNetBalance = isSupplierMode
    ? Number(liveSupplierAccount?.netBalance ?? modalData?.netBalance ?? targetSupplier?.netBalance ?? 0)
    : 0;
  const isDebtorCollection = isSupplierMode && supplierNetBalance < 0;

  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [selectedWalletId, setSelectedWalletId] = useState('');
  const [selectedInstapayAccountId, setSelectedInstapayAccountId] = useState('');
  const [selectedInstantAccountId, setSelectedInstantAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentDestination, setPaymentDestination] = useState('shop'); // 'shop' | 'client' | 'supplier'
  const [selectedPayToClientId, setSelectedPayToClientId] = useState('');
  const [selectedPayToSupplierId, setSelectedPayToSupplierId] = useState('');
  // Commission state (unified multiplier control)
  const walletCommission = useClientCommission('none', '0.995');

  const handleClose = () => {
    setActiveModal(null);
  };

  const isOpen = activeModal === 'supplierPayment' && Boolean(purchase || targetSupplier);
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
  });

  useEffect(() => {
    if (isOpen && (purchase || targetSupplier)) {
      submitLockRef.current = false;
      if (purchase) {
        setAmount(purchase.remainingAmount || '');
      } else {
        const absBal = Math.abs(supplierNetBalance);
        setAmount(absBal > 0 ? String(absBal) : '');
      }
      setPaymentMethod('cash');
      setSelectedWalletId(shopWallets?.[0]?.id || '');
      setSelectedInstapayAccountId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
      setSelectedInstantAccountId('');
      setNotes('');
      setPaymentDestination('shop');
      setSelectedPayToClientId('');
      setSelectedPayToSupplierId('');
      walletCommission.reset('none', '0.995');
    }
  }, [isOpen, purchase?.id, targetSupplier?.id]);

  if (!shouldRender || (!purchase && !targetSupplier)) return null;

  const payAmt = Number(amount) || 0;
  const isCrossEntity = isSupplierMode && paymentDestination !== 'shop';
  const isPayToClient = isSupplierMode && paymentDestination === 'client';
  const isPayToOtherSupplier = isSupplierMode && paymentDestination === 'supplier';
  const isInstant = isInstantMethodKey(paymentMethod);
  const selectedWalletObj = !isCrossEntity && paymentMethod === 'wallet' ? shopWallets.find(w => w.id === selectedWalletId) : null;
  const selectedInstapayObj = !isCrossEntity && paymentMethod === 'instapay' ? instapayAccounts.find(a => a.id === selectedInstapayAccountId) : null;
  const selectedInstantObj = !isCrossEntity && isInstant ? instantBalanceAccounts.find(a => a.id === selectedInstantAccountId) : null;
  const selectedWalletStats = selectedWalletObj ? calculateWalletStats({ ...selectedWalletObj, isShopWallet: true }, transactions) : null;

  // Commission calculation (wallet)
  const walletCommCalc = paymentMethod === 'wallet'
    ? calculateMultiplierCommission(payAmt, walletCommission.mode, walletCommission.factor)
    : { finalAmount: payAmt, commissionAmount: 0, effectiveMode: 'none' };
  const effectivePayAmt = paymentMethod === 'wallet' && walletCommission.mode !== 'none'
    ? walletCommCalc.finalAmount
    : payAmt;

  const sourceAvailableBalance =
    paymentMethod === 'cash'
      ? (Number(treasury?.drawerCash) || 0)
      : paymentMethod === 'bank'
      ? (Number(treasury?.bankAccounts) || 0)
      : paymentMethod === 'wallet'
      ? (selectedWalletObj ? (Number(selectedWalletObj.balance) || 0) : (Number(treasury?.vodafoneCash) || 0))
      : paymentMethod === 'instapay'
      ? (selectedInstapayObj ? (Number(selectedInstapayObj.balance) || 0) : (Number(treasury?.instapay) || 0))
      : isInstant && selectedInstantObj
      ? (Number(selectedInstantObj.balance) || 0)
      : 0;

  const sourceLabel =
    paymentMethod === 'cash'
      ? 'كاش الدرج'
      : paymentMethod === 'bank'
      ? 'الحساب البنكي'
      : paymentMethod === 'wallet'
      ? (selectedWalletObj ? `خط فودافون كاش (${selectedWalletObj.label})` : 'فودافون كاش')
      : paymentMethod === 'instapay'
      ? (selectedInstapayObj ? `حساب إنستاباي (${selectedInstapayObj.accountName})` : 'إنستاباي')
      : isInstant
      ? (paymentMethod === 'fawry' ? 'فوري' : paymentMethod === 'obay' ? 'أوباي' : 'مصاري')
      : paymentMethod;

  // Balance & limit checks apply to outbound payments (not inbound collections or cross-entity settlements)
  const amtToCheck = isSupplierMode ? payAmt : (paymentMethod === 'wallet' ? effectivePayAmt : payAmt);
  const isInsufficientFunds = !isCrossEntity && !isDebtorCollection && amtToCheck > 0 && amtToCheck > sourceAvailableBalance;
  const walletCheckAmt = isSupplierMode ? payAmt : effectivePayAmt;
  const isWalletDailyExceeded = Boolean(
    !isCrossEntity &&
    !isDebtorCollection &&
    paymentMethod === 'wallet' &&
    selectedWalletStats &&
    walletCheckAmt > 0 &&
    walletCheckAmt > selectedWalletStats.remainingDailyTransfer
  );
  const isWalletLimitExceeded = Boolean(
    !isCrossEntity &&
    !isDebtorCollection &&
    paymentMethod === 'wallet' &&
    selectedWalletStats &&
    walletCheckAmt > 0 &&
    (walletCheckAmt > selectedWalletStats.remainingLimit || isWalletDailyExceeded)
  );
  const isMissingSubAccount = !isCrossEntity && (
    (paymentMethod === 'wallet' && shopWallets.length > 0 && !selectedWalletId) ||
    (paymentMethod === 'instapay' && instapayAccounts.length > 0 && !selectedInstapayAccountId)
  );
  const isMissingInstantAccount = !isCrossEntity && isInstant && getMasterAccountsForProvider(instantBalanceAccounts, paymentMethod).length > 0 && !selectedInstantAccountId;
  const isMissingCrossTarget =
    (isPayToClient && !selectedPayToClientId) ||
    (isPayToOtherSupplier && !selectedPayToSupplierId);
  const isOverRemainingDebt = isPurchaseMode && payAmt > (Number(purchase.remainingAmount) || 0);
  const isSubmitDisabled = payAmt <= 0 || isOverRemainingDebt || isInsufficientFunds || isWalletLimitExceeded || isMissingSubAccount || isMissingInstantAccount || isMissingCrossTarget;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
      if (payAmt <= 0) {
        showToast('يرجى إدخال مبلغ صحيح أكبر من صفر', 'error');
        return;
      }

      if (isOverRemainingDebt) {
        showToast(`مبلغ السداد (${formatCurrency(payAmt)}) أكبر من إجمالي الدين المتبقي (${formatCurrency(purchase.remainingAmount)})`, 'error');
        return;
      }

      if (!isCrossEntity && isMissingInstantAccount) {
        showToast('يرجى اختيار حساب ماستر لإتمام العملية', 'error');
        return;
      }
      if (isPayToClient && !selectedPayToClientId) {
        showToast('يرجى اختيار العميل المسدد له', 'error');
        return;
      }
      if (isPayToOtherSupplier && !selectedPayToSupplierId) {
        showToast('يرجى اختيار المورد المسدد له', 'error');
        return;
      }

      let success = false;
      if (isPurchaseMode) {
        const channelMap = {
          cash: 'drawerCash',
          wallet: 'vodafoneCash',
          instapay: 'instapay',
          bank: 'bankAccounts',
          fawry: 'instantBalance',
          obay: 'instantBalance',
          masary: 'instantBalance'
        };

        success = Boolean(recordSupplierPayment(purchase.id, {
          amount: paymentMethod === 'wallet' ? effectivePayAmt : payAmt,
          paymentMethod,
          paidChannel: channelMap[paymentMethod] || 'drawerCash',
          walletId: paymentMethod === 'wallet' ? selectedWalletId : null,
          instapayAccountId: paymentMethod === 'instapay' ? selectedInstapayAccountId : null,
          instantBalanceAccountId: isInstant ? selectedInstantAccountId : null,
          notes: notes.trim()
        }));
      } else if (isSupplierMode) {
        success = Boolean(addSupplierPayment(targetSupplier.id, {
          amount: paymentMethod === 'wallet' ? effectivePayAmt : payAmt,
          rawAmount: payAmt,
          paymentMethod: paymentMethod === 'wallet' ? 'vodafone_cash' : paymentMethod,
          shopWalletId: !isCrossEntity && paymentMethod === 'wallet' ? selectedWalletId : null,
          instapayAccountId: !isCrossEntity && paymentMethod === 'instapay' ? selectedInstapayAccountId : null,
          instantBalanceAccountId: !isCrossEntity && isInstant ? selectedInstantAccountId : null,
          commissionMode: paymentMethod === 'wallet' ? walletCommCalc.effectiveMode : 'none',
          commissionAmt: paymentMethod === 'wallet' && walletCommission.mode !== 'none' ? walletCommCalc.commissionAmount : 0,
          isDebtorCollection,
          payToClientId: isPayToClient ? selectedPayToClientId : null,
          payToSupplierId: isPayToOtherSupplier ? selectedPayToSupplierId : null,
          notes: notes.trim()
        }));
      }

      if (success) {
        didComplete = true;
        handleClose();
      }
    } finally {
      if (!didComplete) submitLockRef.current = false;
    }
  };

  const methodBtn = (key, label, icon, colorClass, activeColorClass) => (
    <button
      type="button"
      onClick={() => setPaymentMethod(key)}
      className={`p-2.5 rounded-xl border text-center transition-all ${
        paymentMethod === key
          ? `${activeColorClass} font-black ring-2`
          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
      }`}
    >
      {icon}
      <span className="text-xs block font-bold">{label}</span>
    </button>
  );

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="supplier-payment-title"
      className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-2xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/70 overflow-hidden"
    >
      <div className="flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/20 backdrop-blur-xs">
              <CreditCard className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <h2 id="supplier-payment-title" className="text-base sm:text-lg font-black leading-tight">
                {isSupplierMode
                  ? (isDebtorCollection ? `تحصيل رصيد من المورد: ${targetSupplier.name}` : `سداد للمورد: ${targetSupplier.name}`)
                  : 'سداد دفعة للمورد / الديون الآجلة'}
              </h2>
              <p className="text-xs text-emerald-100 font-medium">
                {isSupplierMode
                  ? (isDebtorCollection ? 'تحصيل مستحقاتنا لدى المورد وإضافتها للخزينة' : 'تسوية وسداد للمورد وخصمها من الخزينة ورأس المال')
                  : 'تسوية وسداد دفعة وخصمها من الخزينة ورأس المال'}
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto">

          {/* Invoice / Supplier Overview Box */}
          {isPurchaseMode ? (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-slate-500" />
                  <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100">
                    {purchase.supplierName}
                  </span>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                  {purchase.invoiceNumber}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 text-center">
                <div>
                  <span className="text-[10px] text-slate-400 block">إجمالي الفاتورة:</span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {formatCurrency(purchase.totalAmount)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">المسدد سابقاً:</span>
                  <span className="text-xs font-bold text-emerald-600">
                    {formatCurrency(purchase.paidAmount)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">المتبقي المطلوب:</span>
                  <span className="text-xs font-black text-red-600 dark:text-red-400">
                    {formatCurrency(purchase.remainingAmount)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                    {targetSupplier.name}
                  </span>
                </div>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-md shrink-0 ${
                  supplierNetBalance > 0
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    : supplierNetBalance < 0
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                }`}>
                  {supplierNetBalance > 0 ? 'له مستحقات' : supplierNetBalance < 0 ? 'عليه رصيد لنا' : 'حساب متزن'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/60 dark:border-slate-700/60 text-center">
                <div>
                  <span className="text-[10px] text-slate-400 block">إجمالي التوريدات:</span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {formatCurrency(liveSupplierAccount?.allOwed || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">إجمالي المدفوعات:</span>
                  <span className="text-xs font-bold text-emerald-600">
                    {formatCurrency(liveSupplierAccount?.allPaid || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">
                    {supplierNetBalance < 0 ? 'المستحق لنا:' : 'المستحق للمورد:'}
                  </span>
                  <span className={`text-xs font-black ${
                    supplierNetBalance < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : supplierNetBalance > 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}>
                    {formatCurrency(Math.abs(supplierNetBalance))}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Payment Amount Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {isDebtorCollection ? 'مبلغ التحصيل من المورد (ج.م) *' : 'مبلغ الدفعة المسددة (ج.م) *'}
              </label>
              {isPurchaseMode ? (
                <button
                  type="button"
                  onClick={() => setAmount(purchase.remainingAmount)}
                  className="text-[11px] text-emerald-600 dark:text-emerald-400 font-black hover:underline"
                >
                  سداد كامل المتبقي ({formatCurrency(purchase.remainingAmount)})
                </button>
              ) : supplierNetBalance !== 0 ? (
                <button
                  type="button"
                  onClick={() => setAmount(String(Math.abs(supplierNetBalance)))}
                  className="text-[11px] text-emerald-600 dark:text-emerald-400 font-black hover:underline"
                >
                  {isDebtorCollection ? 'تحصيل كامل' : 'سداد كامل'} ({formatCurrency(Math.abs(supplierNetBalance))})
                </button>
              ) : null}
            </div>

            <div className="relative">
              <NumericInput
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="أدخل المبلغ..."
                className="w-full pl-3 pr-9 py-2.5 text-sm sm:text-base bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:outline-none font-black text-emerald-600 dark:text-emerald-400"
                required
              />
              <DollarSign className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Cross-entity destination picker for Supplier mode */}
          {isSupplierMode && (
            <CrossEntityDestinationPicker
              destination={paymentDestination}
              onChangeDestination={(next) => {
                setPaymentDestination(next);
                if (next === 'shop') {
                  setSelectedPayToClientId('');
                  setSelectedPayToSupplierId('');
                }
              }}
              title="جهة السداد / التحصيل"
              shopLabel={isDebtorCollection ? 'تحصيل للمحل' : 'سداد من المحل'}
              clientLabel="المورد يسد لعميل"
              supplierLabel="المورد يسد لمورد آخر"
              clients={clients}
              suppliers={suppliers}
              excludeSupplierId={targetSupplier?.id}
              selectedClientId={selectedPayToClientId}
              onSelectClientId={setSelectedPayToClientId}
              selectedSupplierId={selectedPayToSupplierId}
              onSelectSupplierId={setSelectedPayToSupplierId}
              effectiveAmount={paymentMethod === 'wallet' ? effectivePayAmt : payAmt}
              clientBannerText="الفلوس مش هتدخل الخزينة: يُسجَّل للمورد أنه سدّ لعميل، ويصبح العميل مديناً بالمبلغ للمحل."
              supplierBannerText="الفلوس مش هتدخل الخزينة: يُسجَّل تسديد من هذا المورد إلى المورد المختار تلقائياً."
            />
          )}

          {/* Payment Method Selector Grid */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {isCrossEntity ? 'طريقة الدفع المسجلة:' : isDebtorCollection ? 'وسيلة التحصيل والخزينة المضاف إليها:' : 'وسيلة السداد والخزينة المخصوم منها:'}
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('cash')}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  paymentMethod === 'cash'
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-black ring-2 ring-emerald-500/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <DollarSign className="w-4 h-4 mx-auto mb-1 text-emerald-600" />
                <span className="text-xs block font-bold">كاش الدرج</span>
                {!isCrossEntity && <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.drawerCash || 0)}</span>}
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('instapay')}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  paymentMethod === 'instapay'
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black ring-2 ring-blue-500/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Smartphone className="w-4 h-4 mx-auto mb-1 text-blue-600" />
                <span className="text-xs block font-bold">إنستاباي</span>
                {!isCrossEntity && <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.instapay || 0)}</span>}
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('bank')}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  paymentMethod === 'bank'
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black ring-2 ring-blue-500/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Landmark className="w-4 h-4 mx-auto mb-1 text-blue-600" />
                <span className="text-xs block font-bold">حساب بنكي</span>
                {!isCrossEntity && <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.bankAccounts || 0)}</span>}
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('wallet')}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  paymentMethod === 'wallet'
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-black ring-2 ring-rose-500/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Wallet className="w-4 h-4 mx-auto mb-1 text-rose-600" />
                <span className="text-xs block font-bold">فودافون كاش</span>
                {!isCrossEntity && <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.vodafoneCash || 0)}</span>}
              </button>
            </div>

            {/* Instant Balance picker (فوري / أوباي / مصاري) */}
            <div className="mt-2">
              <InstantMasterPicker
                paymentMethod={paymentMethod}
                onSelectMethod={(key, defaultId) => {
                  setPaymentMethod(key);
                  if (defaultId) setSelectedInstantAccountId(defaultId);
                }}
                selectedAccountId={selectedInstantAccountId}
                onSelectAccountId={setSelectedInstantAccountId}
                accounts={instantBalanceAccounts}
                showMasterSelect={!isCrossEntity}
                showBalances={!isCrossEntity}
              />
            </div>
          </div>

          {/* Wallet selection */}
          {paymentMethod === 'wallet' && (
            <div className="p-3 bg-rose-50/50 dark:bg-rose-950/30 rounded-xl border border-rose-200/80 dark:border-rose-900/50 space-y-3">
              {!isCrossEntity && (
                <>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-rose-900 dark:text-rose-200">
                      {isDebtorCollection ? 'اختر خط فودافون كاش المحصّل عليه:' : 'اختر خط فودافون كاش المحوّل منه:'}
                    </label>
                    <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                      {shopWallets.length} خط
                    </span>
                  </div>
                  <select
                    value={selectedWalletId}
                    onChange={(e) => setSelectedWalletId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl focus:outline-none font-bold"
                    required
                  >
                    {shopWallets.map(w => {
                      const stats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                      return (
                        <option key={w.id} value={w.id}>
                          {w.label} ({formatPhoneLtr(w.phoneNumber)}) - رصيد السيولة: {formatCurrency(w.balance || 0)} | متاح تحويل اليوم: {formatCurrency(stats.availableToTransfer)}
                        </option>
                      );
                    })}
                  </select>
                </>
              )}

              {/* Commission Section */}
              <div className={!isCrossEntity ? 'border-t border-rose-200/60 dark:border-rose-900/50 pt-2' : ''}>
                <ClientCommissionControl
                  compact={false}
                  allowNone
                  baseAmount={payAmt}
                  commission={walletCommission}
                  summaryLabel={isCrossEntity ? 'المسدد' : isDebtorCollection ? 'المحصّل' : 'المخصوم'}
                />
              </div>
            </div>
          )}

          {/* InstaPay Account selection */}
          {!isCrossEntity && paymentMethod === 'instapay' && (
            <div className="p-3 bg-blue-50/50 dark:bg-blue-950/30 rounded-xl border border-blue-200/80 dark:border-blue-900/50 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-blue-900 dark:text-blue-200">
                  {isDebtorCollection ? 'اختر حساب إنستاباي المحوّل إليه:' : 'اختر حساب إنستاباي المحوّل منه:'}
                </label>
                <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">
                  {instapayAccounts.length} حساب
                </span>
              </div>
              {instapayAccounts.length === 0 ? (
                <div className="text-xs text-amber-600 font-bold py-2">
                  لا توجد حسابات إنستاباي مسجلة حالياً — سيتم الخصم من إجمالي رصيد إنستاباي العام فقط.
                </div>
              ) : (
                <select
                  value={selectedInstapayAccountId}
                  onChange={(e) => setSelectedInstapayAccountId(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl focus:outline-none font-bold"
                  required
                >
                  {instapayAccounts.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountName} — المتاح: {formatCurrency(acc.balance || 0)} {acc.isDefault ? '★' : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              ملاحظات السداد (اختياري)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: تحويل إنستاباي مرجعي 98451، إيصال نقدية..."
              className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none"
            />
          </div>

          {/* Insufficient Balance / Limit Alert */}
          {(isInsufficientFunds || isWalletLimitExceeded) && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200 flex items-start gap-2.5 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-black">
                  {isInsufficientFunds
                    ? `⚠️ الرصيد المتاح في ${sourceLabel} غير كافٍ!`
                    : `⚠️ ليميت خط ${selectedWalletObj?.label} غير كافٍ!`}
                </div>
                <p className="font-semibold leading-relaxed">
                  {isInsufficientFunds ? (
                    <>
                      المبلغ المطلوب سداده (<span className="font-mono font-black">{formatCurrency(amtToCheck)}</span>) أكبر من الرصيد المتاح حالياً (<span className="font-mono font-black">{formatCurrency(sourceAvailableBalance)}</span>) — ينقصك <span className="font-mono font-black">{formatCurrency(amtToCheck - sourceAvailableBalance)}</span>. يرجى تقليل المبلغ أو اختيار حساب آخر.
                    </>
                  ) : isWalletDailyExceeded ? (
                    <>
                      المتبقي من الحد اليومي للخط (<span className="font-mono font-black">{formatCurrency(selectedWalletStats?.remainingDailyTransfer || 0)}</span> من 60 ألف) أقل من المبلغ المطلوب (<span className="font-mono font-black">{formatCurrency(effectivePayAmt)}</span>).
                    </>
                  ) : (
                    <>
                      المتبقي من الليميت الشهري (<span className="font-mono font-black">{formatCurrency(selectedWalletStats?.remainingLimit || 0)}</span>) أقل من المبلغ المطلوب (<span className="font-mono font-black">{formatCurrency(effectivePayAmt)}</span>).
                    </>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Submit */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={isSubmitDisabled}
              className={`btn-interactive flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-black transition-all ${
                isSubmitDisabled
                  ? 'bg-slate-400 dark:bg-slate-700 opacity-50 cursor-not-allowed shadow-none'
                  : 'bg-gradient-to-r from-emerald-600 to-emerald-600 hover:from-emerald-700 hover:to-emerald-700 shadow-md shadow-emerald-600/25'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {isPayToClient
                  ? 'تأكيد التسديد للعميل'
                  : isPayToOtherSupplier
                  ? 'تأكيد التسديد للمورد الآخر'
                  : isDebtorCollection
                  ? 'تأكيد التحصيل والإضافة'
                  : 'تأكيد خصم وسداد الدفعة'}
              </span>
            </button>
          </div>

        </form>
      </div>
    </dialog>
  );
}
