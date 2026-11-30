import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { 
  formatCurrency, 
  calculateWalletStats, 
  formatPhone 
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

export default function SupplierPaymentModal() {
  const { 
    activeModal, 
    setActiveModal, 
    modalData, 
    shopWallets = [], 
    instapayAccounts = [],
    instantBalanceAccounts = [],
    treasury = {},
    transactions, 
    recordSupplierPayment, 
    showToast 
  } = useCash();

  const dialogRef = useRef(null);
  const purchase = modalData?.purchase;

  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [selectedWalletId, setSelectedWalletId] = useState('');
  const [selectedInstapayAccountId, setSelectedInstapayAccountId] = useState('');
  const [selectedInstantAccountId, setSelectedInstantAccountId] = useState('');
  const [notes, setNotes] = useState('');
  // Commission states (for wallet/vodafone cash)
  const [commissionMode, setCommissionMode] = useState('none'); // 'none'|'add'|'deduct'
  const [commissionValue, setCommissionValue] = useState('');
  const [commissionType, setCommissionType] = useState('amount'); // 'amount'|'percent'

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (activeModal === 'supplierPayment') {
      if (!dialog.open) dialog.showModal();

      if (purchase) {
        setAmount(purchase.remainingAmount || '');
        setPaymentMethod('cash');
        setSelectedWalletId(shopWallets?.[0]?.id || '');
        setSelectedInstapayAccountId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
        setSelectedInstantAccountId('');
        setNotes('');
        setCommissionMode('none');
        setCommissionValue('');
        setCommissionType('amount');
      }
    } else {
      if (dialog.open) dialog.close();
    }
  }, [activeModal, modalData, purchase, shopWallets, instapayAccounts]);

  const handleClose = () => {
    setActiveModal(null);
  };

  if (activeModal !== 'supplierPayment' || !purchase) return null;

  const payAmt = Number(amount) || 0;
  const isInstant = isInstantMethodKey(paymentMethod);
  const selectedWalletObj = paymentMethod === 'wallet' ? shopWallets.find(w => w.id === selectedWalletId) : null;
  const selectedInstapayObj = paymentMethod === 'instapay' ? instapayAccounts.find(a => a.id === selectedInstapayAccountId) : null;
  const selectedInstantObj = isInstant ? instantBalanceAccounts.find(a => a.id === selectedInstantAccountId) : null;
  const selectedWalletStats = selectedWalletObj ? calculateWalletStats({ ...selectedWalletObj, isShopWallet: true }, transactions) : null;

  // Commission calculation (wallet only)
  const commissionNum = paymentMethod === 'wallet' ? (Number(commissionValue) || 0) : 0;
  const commissionAmt = paymentMethod === 'wallet' && commissionMode !== 'none'
    ? (commissionType === 'percent' ? (payAmt * commissionNum / 100) : commissionNum)
    : 0;
  const effectivePayAmt = paymentMethod === 'wallet'
    ? (commissionMode === 'deduct' ? Math.max(0, payAmt - commissionAmt) : commissionMode === 'add' ? payAmt + commissionAmt : payAmt)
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

  // Use effectivePayAmt for balance check on wallet (after commission)
  const amtToCheck = paymentMethod === 'wallet' ? effectivePayAmt : payAmt;
  const isInsufficientFunds = amtToCheck > 0 && amtToCheck > sourceAvailableBalance;
  const isWalletDailyExceeded = Boolean(
    paymentMethod === 'wallet' &&
    selectedWalletStats &&
    effectivePayAmt > 0 &&
    effectivePayAmt > selectedWalletStats.remainingDailyTransfer
  );
  const isWalletLimitExceeded = Boolean(
    paymentMethod === 'wallet' &&
    selectedWalletStats &&
    effectivePayAmt > 0 &&
    (effectivePayAmt > selectedWalletStats.remainingLimit || isWalletDailyExceeded)
  );
  const isMissingSubAccount =
    (paymentMethod === 'wallet' && shopWallets.length > 0 && !selectedWalletId) ||
    (paymentMethod === 'instapay' && instapayAccounts.length > 0 && !selectedInstapayAccountId);
  const isMissingInstantAccount = isInstant && getMasterAccountsForProvider(instantBalanceAccounts, paymentMethod).length > 0 && !selectedInstantAccountId;
  const isOverRemainingDebt = payAmt > (Number(purchase.remainingAmount) || 0);
  const isSubmitDisabled = payAmt <= 0 || isOverRemainingDebt || isInsufficientFunds || isWalletLimitExceeded || isMissingSubAccount || isMissingInstantAccount;

  const handleSubmit = (e) => {
    e.preventDefault();

    if (payAmt <= 0) {
      showToast('يرجى إدخال مبلغ سداد صحيح أكبر من صفر', 'error');
      return;
    }

    if (isOverRemainingDebt) {
      showToast(`مبلغ السداد (${formatCurrency(payAmt)}) أكبر من إجمالي الدين المتبقي (${formatCurrency(purchase.remainingAmount)})`, 'error');
      return;
    }

    if (isMissingInstantAccount) {
      showToast('يرجى اختيار حساب ماستر لإتمام السداد', 'error');
      return;
    }

    const channelMap = {
      cash: 'drawerCash',
      wallet: 'vodafoneCash',
      instapay: 'instapay',
      bank: 'bankAccounts',
      fawry: 'instantBalance',
      obay: 'instantBalance',
      masary: 'instantBalance'
    };

    const success = recordSupplierPayment(purchase.id, {
      amount: paymentMethod === 'wallet' ? effectivePayAmt : payAmt,
      paymentMethod,
      paidChannel: channelMap[paymentMethod] || 'drawerCash',
      walletId: paymentMethod === 'wallet' ? selectedWalletId : null,
      instapayAccountId: paymentMethod === 'instapay' ? selectedInstapayAccountId : null,
      instantBalanceAccountId: isInstant ? selectedInstantAccountId : null,
      notes: notes.trim()
    });

    if (success) {
      handleClose();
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
      className="fixed inset-0 m-auto z-50 w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/70 overflow-hidden animate-scale-in"
    >
      <div className="flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-white/20 backdrop-blur-xs">
              <CreditCard className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <h2 id="supplier-payment-title" className="text-base sm:text-lg font-black leading-tight">
                سداد دفعة للمورد / الديون الآجلة
              </h2>
              <p className="text-xs text-emerald-100 font-medium">
                تسوية وسداد دفعة وخصمها من الخزينة ورأس المال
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

          {/* Invoice & Supplier Overview Box */}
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

          {/* Payment Amount Input */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                مبلغ الدفعة المسددة (ج.م) *
              </label>
              <button
                type="button"
                onClick={() => setAmount(purchase.remainingAmount)}
                className="text-[11px] text-emerald-600 dark:text-emerald-400 font-black hover:underline"
              >
                سداد كامل المتبقي ({formatCurrency(purchase.remainingAmount)})
              </button>
            </div>

            <div className="relative">
              <input
                type="number"
                min="1"
                max={purchase.remainingAmount}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="أدخل المبلغ..."
                className="w-full pl-3 pr-9 py-2.5 text-sm sm:text-base bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:outline-none font-black text-emerald-600 dark:text-emerald-400"
                required
              />
              <DollarSign className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Payment Method Selector Grid */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              وسيلة السداد والخزينة المخصوم منها:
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
                <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.drawerCash || 0)}</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('instapay')}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  paymentMethod === 'instapay'
                    ? 'border-purple-500 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-black ring-2 ring-purple-500/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Smartphone className="w-4 h-4 mx-auto mb-1 text-purple-600" />
                <span className="text-xs block font-bold">إنستاباي</span>
                <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.instapay || 0)}</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('bank')}
                className={`p-2.5 rounded-xl border text-center transition-all ${
                  paymentMethod === 'bank'
                    ? 'border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300 font-black ring-2 ring-cyan-500/20'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Landmark className="w-4 h-4 mx-auto mb-1 text-cyan-600" />
                <span className="text-xs block font-bold">حساب بنكي</span>
                <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.bankAccounts || 0)}</span>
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
                <span className="text-[10px] font-mono text-slate-400 block mt-0.5">{formatCurrency(treasury?.vodafoneCash || 0)}</span>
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
              />
            </div>
          </div>

          {/* Wallet selection */}
          {paymentMethod === 'wallet' && (
            <div className="p-3 bg-rose-50/50 dark:bg-rose-950/30 rounded-xl border border-rose-200/80 dark:border-rose-900/50 space-y-3">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-rose-900 dark:text-rose-200">
                  اختر خط فودافون كاش المحوّل منه:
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
                      {w.label} ({formatPhone(w.phoneNumber)}) - رصيد السيولة: {formatCurrency(w.balance || 0)} | متاح تحويل اليوم: {formatCurrency(stats.availableToTransfer)}
                    </option>
                  );
                })}
              </select>

              {/* Commission Section */}
              <div className="border-t border-rose-200/60 dark:border-rose-900/50 pt-2 space-y-2">
                <label className="block text-xs font-bold text-rose-900 dark:text-rose-200">
                  عمولة (اختياري):
                </label>
                <div className="flex gap-1.5">
                  {[
                    { v: 'none', label: 'بدون' },
                    { v: 'add', label: 'إضافة' },
                    { v: 'deduct', label: 'خصم' }
                  ].map(opt => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setCommissionMode(opt.v)}
                      className={`flex-1 py-1.5 rounded-lg text-[11px] font-black border transition-all ${
                        commissionMode === opt.v
                          ? 'bg-rose-500 text-white border-rose-500'
                          : 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {commissionMode !== 'none' && (
                  <div className="flex gap-2 items-center">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={commissionValue}
                      onChange={(e) => setCommissionValue(e.target.value)}
                      placeholder={commissionType === 'percent' ? 'نسبة %' : 'مبلغ ج.م'}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl focus:outline-none font-bold"
                    />
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setCommissionType('amount')}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-black border transition-all ${
                          commissionType === 'amount'
                            ? 'bg-rose-500 text-white border-rose-500'
                            : 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        ج.م
                      </button>
                      <button
                        type="button"
                        onClick={() => setCommissionType('percent')}
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-black border transition-all ${
                          commissionType === 'percent'
                            ? 'bg-rose-500 text-white border-rose-500'
                            : 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        %
                      </button>
                    </div>
                  </div>
                )}

                {/* Commission summary strip */}
                {commissionMode !== 'none' && payAmt > 0 && commissionNum > 0 && (
                  <div className="p-2 rounded-xl bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-[11px] font-bold text-rose-900 dark:text-rose-200 flex items-center justify-between gap-2">
                    <span>
                      {formatCurrency(payAmt)}
                      {commissionMode === 'deduct' ? <Minus className="w-3 h-3 inline mx-1 text-rose-600" /> : <Plus className="w-3 h-3 inline mx-1 text-rose-600" />}
                      {formatCurrency(commissionAmt)} عمولة
                    </span>
                    <span className="font-black text-rose-700 dark:text-rose-300">
                      = {formatCurrency(effectivePayAmt)} المخصوم
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* InstaPay Account selection */}
          {paymentMethod === 'instapay' && (
            <div className="p-3 bg-purple-50/50 dark:bg-purple-950/30 rounded-xl border border-purple-200/80 dark:border-purple-900/50 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-purple-900 dark:text-purple-200">
                  اختر حساب إنستاباي المحوّل منه:
                </label>
                <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400">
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
                  className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800 rounded-xl focus:outline-none font-bold"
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
                  : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-md shadow-emerald-600/25'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>تأكيد خصم وسداد الدفعة</span>
            </button>
          </div>

        </form>
      </div>
    </dialog>
  );
}
