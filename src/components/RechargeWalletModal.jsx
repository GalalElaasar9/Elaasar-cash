import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { formatCurrency, formatPhone, calculateWalletStats } from '../utils/formatters';
import InstantMasterPicker, { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import { ArrowDownToLine, X, AlertTriangle, CheckCircle2, ShieldCheck, Wallet, Clock, Banknote, Smartphone, Landmark, Store, CreditCard } from 'lucide-react';

export default function RechargeWalletModal() {
  const { activeModal, setActiveModal, modalData, addRecharge, transactions, shopWallets = [], instapayAccounts = [], instantBalanceAccounts = [], treasury = {}, showToast } = useCash();
  const dialogRef = useRef(null);

  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentType, setPaymentType] = useState('deferred'); // 'immediate' | 'deferred'
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'instapay' | 'bank' | 'vodafone_cash' | 'fawry' | 'obay' | 'masary'
  const [selectedShopWalletId, setSelectedShopWalletId] = useState('');
  const [selectedInstapayId, setSelectedInstapayId] = useState('');
  const [selectedInstantAccountId, setSelectedInstantAccountId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const wallet = modalData?.wallet;
  const clientName = modalData?.clientName || 'عميل';
  const stats = wallet ? calculateWalletStats(wallet, transactions) : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (activeModal === 'rechargeWallet' && wallet) {
      if (!dialog.open) dialog.showModal();
      setAmount('');
      setNotes('');
      setPaymentType('deferred');
      setPaymentMethod('cash');
      setSelectedShopWalletId(shopWallets?.[0]?.id || '');
      setSelectedInstapayId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
      setSelectedInstantAccountId('');
    } else {
      if (dialog.open) dialog.close();
    }
  }, [activeModal, wallet, shopWallets, instapayAccounts]);

  const handleClose = () => {
    setActiveModal(null);
    setAmount('');
    setNotes('');
    setPaymentType('deferred');
    setPaymentMethod('cash');
  };

  const handleDialogClick = (e) => {
    if (e.target === dialogRef.current) {
      handleClose();
    }
  };

  const numAmount = Number(amount) || 0;
  const isShopWallet = Boolean(modalData?.isShopWallet || wallet?.isShopWallet);
  const isClientWallet = !isShopWallet;
  const isImmediateVodafone = isClientWallet && paymentType === 'immediate' && paymentMethod === 'vodafone_cash';
  const effectiveVodafonePaid = isImmediateVodafone ? Number((numAmount * 0.99).toFixed(2)) : numAmount;
  const vodafoneTaxDiff = isImmediateVodafone ? Math.max(0, Number((numAmount - effectiveVodafonePaid).toFixed(2))) : 0;

  // Shop line actual liquidity & 200k monthly incoming liquidity limit checks
  const currentShopBalance = isShopWallet ? Math.max(0, Number(wallet?.balance) || 0) : 0;
  const newBalance = isShopWallet ? (currentShopBalance + numAmount) : (stats ? (stats.remainingLimit + numAmount) : 0);
  const remainingShopIncoming = isShopWallet ? (stats?.remainingIncomingLimit ?? 200000) : Infinity;
  const isShopReceiveExhausted = Boolean(isShopWallet && remainingShopIncoming <= 0);
  const isOverShopMonthlyReceive = Boolean(isShopWallet && numAmount > 0 && (numAmount > remainingShopIncoming || newBalance > (stats?.monthlyReceiveLimit || 200000)));

  // When charging a client immediately via a shop Vodafone Cash line, warn if exceeds 200k
  const immediateShopWalletObj = (isClientWallet && paymentType === 'immediate' && paymentMethod === 'vodafone_cash' && selectedShopWalletId)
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

  // Client line limits (60k daily recharge, 200k monthly recharge)
  const clientDailyCap = 60000;
  const clientMonthlyCap = wallet?.totalLimit || 200000;
  const newClientDailyTotal = stats ? stats.todayRecharges + numAmount : 0;
  const newClientMonthTotal = stats ? stats.totalRecharges + numAmount : 0;
  const isOverClientDaily = isClientWallet && numAmount > 0 && newClientDailyTotal > clientDailyCap;
  const overClientDailyAmount = isOverClientDaily ? newClientDailyTotal - clientDailyCap : 0;
  const isOverClientMonthly = isClientWallet && numAmount > 0 && newClientMonthTotal > clientMonthlyCap;
  const overClientMonthlyAmount = isOverClientMonthly ? newClientMonthTotal - clientMonthlyCap : 0;

  const hasWarning = isShopWallet 
    ? isOverMaxBalance 
    : (isOverClientDaily || isOverClientMonthly);

  const isValidAmount = numAmount > 0;
  const isImmediateInstant = isClientWallet && paymentType === 'immediate' && isInstantMethodKey(paymentMethod);
  const resolvedInstantAcc = isImmediateInstant
    ? (getMasterAccountsForProvider(instantBalanceAccounts, paymentMethod).find(a => a.id === selectedInstantAccountId) ||
       getMasterAccountsForProvider(instantBalanceAccounts, paymentMethod)[0] ||
       null)
    : null;
  const isMissingInstantMaster = Boolean(isImmediateInstant && !resolvedInstantAcc);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!wallet || !isValidAmount) return;
    if (isMissingInstantMaster) {
      showToast('لا يوجد رقم ماستر مسجل لهذه الخدمة. أضف رقم ماستر أولاً.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = addRecharge({
        walletId: wallet.id,
        amount: numAmount,
        notes,
        paymentType: isClientWallet ? paymentType : 'deferred',
        paymentMethod: isClientWallet && paymentType === 'immediate' ? paymentMethod : 'cash',
        rawPaidAmount: numAmount,
        paidAmount: isImmediateVodafone ? effectiveVodafonePaid : numAmount,
        shopWalletId: paymentMethod === 'vodafone_cash' ? selectedShopWalletId : null,
        instapayAccountId: paymentMethod === 'instapay' ? selectedInstapayId : null,
        instantBalanceAccountId: isImmediateInstant ? (resolvedInstantAcc?.id || null) : null
      });
      if (res) {
        handleClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (activeModal !== 'rechargeWallet' || !wallet || !stats) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={handleDialogClick}
      aria-labelledby="recharge-modal-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      {/* Header */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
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
              <span className="text-[10px] sm:text-[11px] text-slate-400 block font-medium">استقبال السيولة الشهري (من 200 ألف):</span>
              <span className={`text-sm sm:text-base font-black font-mono ${isShopReceiveExhausted ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {formatCurrency(stats.totalMonthlyIncoming ?? stats.todayRecharges)}
              </span>
              <span className="text-[10px] text-slate-400 block">
                متبقي للاستقبال: <strong className={`font-mono ${isShopReceiveExhausted ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>{formatCurrency(remainingShopIncoming)}</strong>
              </span>
            </div>

            {/* Monthly Outgoing Limit Info (purely counter, independent of liquidity) */}
            <div className={`col-span-2 p-3 rounded-2xl border flex items-center justify-between text-xs transition-colors ${
              stats.isLocked
                ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-800/50'
                : 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/40'
            }`}>
              <div className="flex items-center gap-2">
                <ShieldCheck className={`w-4 h-4 shrink-0 ${stats.isLocked ? 'text-rose-600' : 'text-emerald-600'}`} />
                <span className="text-slate-700 dark:text-slate-300 font-bold">
                  حد السحب الشهري للخط: {formatCurrency(stats.totalLimit || 200000)}
                </span>
              </div>
              <div className="flex items-center gap-1 font-bold">
                <span className={stats.isLocked ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-300'}>
                  متبقي ليميت سحب: <strong className="font-mono">{formatCurrency(stats.remainingLimit)}</strong>
                </span>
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
            <input
              type="number"
              min="1"
              step="any"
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
          <div className="flex flex-wrap gap-1.5">
            {(isClientWallet ? [1000, 2000, 5000, 10000, 20000, 60000] : [10000, 20000, 30000, 50000, 100000, 200000]).map(val => (
              <button
                key={val}
                type="button"
                onClick={() => setAmount(String(val))}
                className="btn-interactive px-2.5 py-1 rounded-xl text-xs font-bold border transition-all bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
              >
                <span className="font-mono">+{formatCurrency(val)}</span>
              </button>
            ))}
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

        {/* Pay Now vs Deferred Option (Client Recharges Only) */}
        {isClientWallet && (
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
                        ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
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
                  <div className="p-3 rounded-2xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-900/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-purple-600" />
                        <span>اختر حساب إنستاباي المستلم:</span>
                      </label>
                      <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300">
                        {instapayAccounts.length} حساب مسجل
                      </span>
                    </div>
                    <select
                      value={selectedInstapayId}
                      onChange={(e) => setSelectedInstapayId(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                    >
                      {instapayAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountName} - ({acc.handle}) [المتاح: {formatCurrency(acc.balance || 0)}] {acc.isDefault ? '★ افتراضي' : ''}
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
            disabled={!isValidAmount || isSubmitting || isMissingInstantMaster}
            className={`btn-interactive flex items-center gap-1.5 px-6 py-2.5 rounded-xl text-white font-bold text-xs sm:text-sm shadow-md transition-all ${
              isValidAmount && !isSubmitting && !isMissingInstantMaster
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
