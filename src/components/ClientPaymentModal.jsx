import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import {
  formatCurrency,
  formatPhone,
  formatTimeArabic,
  getTodayString,
  calculateWalletStats
} from '../utils/formatters';
import { INSTANT_PROVIDERS } from '../utils/instantBalance';
import {
  Wallet,
  X,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Calendar,
  CreditCard,
  Banknote,
  Smartphone,
  ArrowDownCircle,
  Sparkles,
  HandCoins,
  Coins,
  Store,
  Users,
  Search,
  Zap,
  ShieldCheck
} from 'lucide-react';

const CLASSIC_METHODS = [
  { key: 'cash', label: 'نقدي (كاش)', Icon: Banknote, theme: 'emerald' },
  { key: 'vodafone_cash', label: 'فودافون كاش', Icon: Smartphone, badge: '×0.99', theme: 'rose' },
  { key: 'instapay', label: 'إنستاباي', Icon: CreditCard, theme: 'purple' },
  { key: 'bank', label: 'تحويل بنكي', Icon: CreditCard, theme: 'blue' }
];

const INSTANT_MASTER_METHODS = [
  { key: 'fawry', label: 'فوري', theme: 'amber' },
  { key: 'obay', label: 'أوباي', theme: 'emerald' },
  { key: 'masary', label: 'مصاري', theme: 'cyan' }
];

const METHOD_ACTIVE_STYLES = {
  emerald: 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/20',
  rose: 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-600/20',
  purple: 'bg-purple-600 text-white border-purple-600 shadow-sm shadow-purple-600/20',
  blue: 'bg-blue-600 text-white border-blue-600 shadow-sm shadow-blue-600/20',
  amber: 'bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/20',
  cyan: 'bg-teal-600 text-white border-teal-600 shadow-sm shadow-teal-600/20'
};

export default function ClientPaymentModal() {
  const {
    transactions,
    activeModal,
    setActiveModal,
    modalData,
    addClientPayment,
    updateClient,
    archiveClientCycle,
    treasury,
    shopWallets,
    instapayAccounts,
    instantBalanceAccounts = [],
    clients = [],
    showToast
  } = useCash();

  const dialogRef = useRef(null);

  const client = modalData?.client;
  const currentBalance = Number(modalData?.currentDebt) || 0;
  const clientType = modalData?.clientType || client?.clientType || 'مدين';
  const isCreditor = Boolean(modalData?.isCreditor || clientType === 'دائن');

  const getTodayISO = () => getTodayString();
  const getCurrentTimeStr = () => {
    const d = new Date();
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  };

  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [time, setTime] = useState(getCurrentTimeStr());
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'vodafone_cash' | 'instapay' | 'bank' | 'fawry' | 'obay' | 'masary'
  const [selectedShopWalletId, setSelectedShopWalletId] = useState('');
  const [selectedInstapayAccountId, setSelectedInstapayAccountId] = useState('');
  const [selectedInstantAccountId, setSelectedInstantAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentDestination, setPaymentDestination] = useState('shop'); // 'shop' | 'other_client'
  const [selectedPayToClientId, setSelectedPayToClientId] = useState('');
  const [payToSearch, setPayToSearch] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (activeModal === 'clientPayment' && client) {
      if (!dialog.open) dialog.showModal();
      setAmount('');
      setDate(getTodayISO());
      setTime(getCurrentTimeStr());
      setPaymentMethod('cash');
      setSelectedShopWalletId(shopWallets?.[0]?.id || '');
      setSelectedInstapayAccountId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
      setSelectedInstantAccountId('');
      setNotes('');
      setPaymentDestination('shop');
      setSelectedPayToClientId('');
      setPayToSearch('');
    } else if (dialog.open) {
      dialog.close();
    }
  }, [activeModal, client, instapayAccounts, shopWallets]);

  const handleClose = () => {
    setActiveModal(null);
    setAmount('');
    setNotes('');
  };

  const handleDialogClick = (e) => {
    if (e.target === dialogRef.current) {
      handleClose();
    }
  };

  const handleSelectMethod = (methodKey) => {
    setPaymentMethod(methodKey);
    if (['fawry', 'obay', 'masary'].includes(methodKey)) {
      const firstMaster = (instantBalanceAccounts || []).find(
        acc => acc.provider === methodKey && acc.numberType === 'master'
      );
      setSelectedInstantAccountId(firstMaster?.id || '');
    }
  };

  const rawInputAmount = Number(amount) || 0;
  const isPayToOtherClient = Boolean(!isCreditor && paymentDestination === 'other_client');
  const isVodafoneCash = !isPayToOtherClient && paymentMethod === 'vodafone_cash';
  const isInstantMasterMethod = !isPayToOtherClient && ['fawry', 'obay', 'masary'].includes(paymentMethod);

  // Filter strictly to master accounts (`numberType === 'master'`) for the selected provider
  const masterInstantAccounts = isInstantMasterMethod
    ? (instantBalanceAccounts || []).filter(
        acc => acc.provider === paymentMethod && acc.numberType === 'master'
      )
    : [];
  const selectedInstantAcc = isInstantMasterMethod
    ? (masterInstantAccounts.find(acc => acc.id === selectedInstantAccountId) || masterInstantAccounts[0] || null)
    : null;

  // عند التسديد فودافون كاش يتم ضرب المبلغ المسدد المكتوب بالإنبوت في 0.99
  const effectiveAmount = isVodafoneCash ? (rawInputAmount * 0.99) : rawInputAmount;
  const isValidAmount = rawInputAmount > 0;

  const selectedPayToClient = isPayToOtherClient
    ? clients.find(c => c.id === selectedPayToClientId)
    : null;
  const otherClients = (clients || []).filter(c => c.id !== client?.id);
  const filteredPayToClients = otherClients.filter(c => {
    if (!payToSearch.trim()) return true;
    const q = payToSearch.trim().toLowerCase();
    return (c.name || '').toLowerCase().includes(q) ||
      (c.wallets || []).some(w => (w.phoneNumber || '').includes(q) || (w.label || '').toLowerCase().includes(q));
  });

  // Outbound balance & shop limit check
  const selectedWalletObj = isVodafoneCash ? shopWallets?.find(w => w.id === selectedShopWalletId) : null;
  const selectedWalletStats = selectedWalletObj ? calculateWalletStats({ ...selectedWalletObj, isShopWallet: true }, transactions) : null;
  const selectedInstapayObj = !isPayToOtherClient && paymentMethod === 'instapay'
    ? instapayAccounts?.find(a => a.id === selectedInstapayAccountId)
    : null;

  const creditorAvailableBalance =
    paymentMethod === 'cash'
      ? (Number(treasury?.drawerCash) || 0)
      : paymentMethod === 'bank'
      ? (Number(treasury?.bankAccounts) || 0)
      : isVodafoneCash
      ? (selectedWalletObj ? (Number(selectedWalletObj.balance) || 0) : (Number(treasury?.vodafoneCash) || 0))
      : paymentMethod === 'instapay'
      ? (selectedInstapayObj ? (Number(selectedInstapayObj.balance) || 0) : (Number(treasury?.instapay) || 0))
      : isInstantMasterMethod
      ? (selectedInstantAcc ? (Number(selectedInstantAcc.balance) || 0) : 0)
      : 0;

  const instantProviderLabel = isInstantMasterMethod
    ? (INSTANT_PROVIDERS[paymentMethod]?.label || paymentMethod)
    : '';

  const creditorSourceLabel =
    paymentMethod === 'cash'
      ? 'كاش الدرج'
      : paymentMethod === 'bank'
      ? 'الحساب البنكي'
      : isVodafoneCash
      ? (selectedWalletObj ? `خط فودافون كاش (${selectedWalletObj.label})` : 'فودافون كاش')
      : isInstantMasterMethod
      ? (selectedInstantAcc ? `${instantProviderLabel} ماستر (${selectedInstantAcc.label?.trim() || selectedInstantAcc.phoneNumber})` : `${instantProviderLabel} ماستر`)
      : (selectedInstapayObj ? `حساب إنستاباي (${selectedInstapayObj.accountName})` : 'إنستاباي');

  const isMissingMasterAccount = Boolean(isInstantMasterMethod && !selectedInstantAcc);
  const isCreditorInsufficient = Boolean(isCreditor && rawInputAmount > 0 && rawInputAmount > creditorAvailableBalance);
  const isCreditorDailyOver = Boolean(isCreditor && isVodafoneCash && selectedWalletStats && rawInputAmount > selectedWalletStats.remainingDailyTransfer);
  const isCreditorMonthlyOver = Boolean(isCreditor && isVodafoneCash && selectedWalletStats && rawInputAmount > selectedWalletStats.remainingLimit);
  const isCollectionReceiveOver = Boolean(
    !isCreditor &&
    !isPayToOtherClient &&
    isVodafoneCash &&
    selectedWalletStats &&
    rawInputAmount > 0 &&
    (rawInputAmount > selectedWalletStats.remainingIncomingLimit ||
      ((Number(selectedWalletObj?.balance) || 0) + rawInputAmount) > (selectedWalletStats.monthlyReceiveLimit || 200000))
  );
  const isShopWalletActionBlocked = isCreditorInsufficient || isCreditorDailyOver || isCreditorMonthlyOver || isMissingMasterAccount;

  // Real-time calculation based on effective credited amount
  const isPayingMore = currentBalance > 0 && effectiveAmount > currentBalance;
  const excess = isPayingMore ? (effectiveAmount - currentBalance) : 0;
  const isExactPayment = currentBalance > 0 && Math.abs(effectiveAmount - currentBalance) < 0.01;
  const remainingAfter = currentBalance > effectiveAmount ? (currentBalance - effectiveAmount) : 0;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!client || !isValidAmount) return;

    if (isMissingMasterAccount) {
      showToast(`لا يوجد رقم ماستر محدد لخدمة ${instantProviderLabel}. أضف رقم ماستر أولاً.`, 'error');
      return;
    }
    if (isCreditorInsufficient) {
      showToast(`رصيد السيولة الفعلي المتاح في ${creditorSourceLabel} (${formatCurrency(creditorAvailableBalance)}) أقل من المبلغ المطلوب صرفه!`, 'error');
      return;
    }
    if (isCreditorDailyOver) {
      showToast(`المبلغ يتجاوز الحد اليومي المتاح للتحويل من خط ${selectedWalletObj.label} (${formatCurrency(selectedWalletStats.remainingDailyTransfer)} من 60 ألف)!`, 'error');
      return;
    }
    if (isCreditorMonthlyOver) {
      showToast(`المبلغ يتجاوز الليميت الشهري المتبقي لخط ${selectedWalletObj.label} (${formatCurrency(selectedWalletStats.remainingLimit)})!`, 'error');
      return;
    }
    if (isPayToOtherClient && !selectedPayToClientId) {
      showToast('اختر العميل الذي تم التسديد له', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      let paymentDate = new Date();
      const todayStr = getTodayISO();
      const now = new Date();
      const currentTimeStr = getCurrentTimeStr();

      if (date === todayStr && time === currentTimeStr) {
        paymentDate = now;
      } else if (date && time) {
        paymentDate = new Date(`${date}T${time}:00`);
        if (date === todayStr && Math.abs(now.getTime() - paymentDate.getTime()) < 60000) {
          paymentDate = now;
        }
      } else if (date) {
        paymentDate = new Date(`${date}T12:00:00`);
      }

      const effectiveMethod = isPayToOtherClient ? 'other_client' : paymentMethod;
      const defaultNote = isCreditor
        ? (isVodafoneCash
            ? `صرف مستحقات للعميل الدائن فودافون كاش (${formatCurrency(rawInputAmount)} × 0.99 = ${formatCurrency(effectiveAmount)})`
            : isInstantMasterMethod
            ? `صرف مستحقات للعميل الدائن عبر ${instantProviderLabel} ماستر (${selectedInstantAcc?.phoneNumber})`
            : 'صرف وسداد مستحقات للعميل الدائن من المحل')
        : isPayToOtherClient
        ? `سداد عبر تحويل للعميل (${selectedPayToClient?.name || 'عميل آخر'}) — أصبح مديناً لصاحب المحل`
        : (isVodafoneCash
            ? `سداد فودافون كاش (${formatCurrency(rawInputAmount)} × 0.99 = ${formatCurrency(effectiveAmount)})`
            : isInstantMasterMethod
            ? `سداد عبر ${instantProviderLabel} ماستر (${selectedInstantAcc?.phoneNumber})`
            : 'سداد دفعة من الحساب الآجل');

      const paymentTx = addClientPayment({
        clientId: client.id,
        amount: effectiveAmount,
        rawAmount: rawInputAmount,
        paymentMethod: effectiveMethod,
        shopWalletId: isVodafoneCash && selectedShopWalletId ? selectedShopWalletId : null,
        instapayAccountId: !isPayToOtherClient && paymentMethod === 'instapay' && selectedInstapayAccountId ? selectedInstapayAccountId : null,
        instantBalanceAccountId: isInstantMasterMethod && selectedInstantAcc ? selectedInstantAcc.id : null,
        payToClientId: isPayToOtherClient ? selectedPayToClientId : null,
        isCreditorPayout: isCreditor,
        excessDebt: (isCreditor && isPayingMore) ? excess : 0,
        excessCredit: (!isCreditor && isPayingMore) ? excess : 0,
        creditBefore: isCreditor ? currentBalance : 0,
        debtBefore: !isCreditor ? currentBalance : 0,
        notes: notes.trim() || defaultNote,
        date: paymentDate,
        time: time
      });

      if (!paymentTx) return;

      const safeSettledTime = Math.max(Date.now(), paymentDate.getTime());
      const safeSettledISO = new Date(safeSettledTime).toISOString();

      if (isCreditor) {
        if (isPayingMore) {
          const excessAmount = excess;
          const payoutISO = safeSettledISO;

          updateClient(client.id, {
            clientType: 'مدين',
            excessDebt: excessAmount,
            excessDebtDate: payoutISO,
            settledAt: payoutISO,
            excessCredit: 0,
            excessCreditDate: null,
            commissionPercent: 1,
            commissionMode: 'none'
          });

          try {
            localStorage.setItem(`elaasar_client_type_${client.id}`, 'مدين');
            localStorage.setItem(`elaasar_client_excess_debt_${client.id}`, String(excessAmount));
            localStorage.setItem(`elaasar_client_excess_debt_date_${client.id}`, payoutISO);
            localStorage.setItem(`elaasar_client_settled_at_${client.id}`, payoutISO);
            localStorage.removeItem(`elaasar_client_excess_credit_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_credit_date_${client.id}`);
            localStorage.setItem(`elaasar_client_commission_${client.id}`, '1');
            localStorage.setItem(`elaasar_client_commission_mode_${client.id}`, 'none');
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'مدين', clientId: client.id } }));
          } catch (err) {
            console.error(err);
          }

          archiveClientCycle({
            transactionId: paymentTx?.id,
            clientId: client.id,
            clientName: client.name,
            cycleType: 'صرف مستحقات دائن بزيادة (تحويل لمدين)',
            creditBefore: currentBalance,
            debtBefore: 0,
            amountPaid: effectiveAmount,
            rawAmount: rawInputAmount,
            paymentMethod: effectiveMethod,
            excessAmount: excessAmount,
            finalBalance: excessAmount,
            resultingType: 'مدين',
            isClosedCycle: true,
            notes: notes.trim() || `صرف مستحقات للعميل الدائن (${formatCurrency(effectiveAmount)}) وتجاوز رصيده الدائن بمقدار ${formatCurrency(excessAmount)} ج.م، تم تحويله إلى مدين بالمبلغ الزائد فقط`,
            date: paymentDate,
            time
          });

          showToast(
            isVodafoneCash
              ? `⚠️ تم صرف ${formatCurrency(rawInputAmount)} فودافون كاش (الصافي بعد × 0.99: ${formatCurrency(effectiveAmount)}) للعميل! المبلغ أكبر من رصيده الدائن بمقدار ${formatCurrency(excess)}. تم تحويل العميل تلقائياً إلى "مدين" والدين المستحق عليه هو المبلغ الزائد: ${formatCurrency(excess)} فقط!`
              : `⚠️ تم صرف ${formatCurrency(effectiveAmount)} للعميل في تمام ${time}! المبلغ أكبر من رصيده الدائن بمقدار ${formatCurrency(excess)}. تم تحويل العميل تلقائياً إلى "مدين" والدين المستحق عليه هو المبلغ الزائد: ${formatCurrency(excess)} فقط!`,
            'warning'
          );
        } else if (isExactPayment || remainingAfter === 0) {
          const settledISO = safeSettledISO;
          updateClient(client.id, {
            clientType: 'عادي',
            settledAt: settledISO,
            excessDebt: 0,
            excessDebtDate: null,
            excessCredit: 0,
            excessCreditDate: null
          });
          try {
            localStorage.setItem(`elaasar_client_type_${client.id}`, 'عادي');
            localStorage.setItem(`elaasar_client_settled_at_${client.id}`, settledISO);
            localStorage.removeItem(`elaasar_client_excess_debt_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_debt_date_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_credit_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_credit_date_${client.id}`);
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'عادي', clientId: client.id } }));
          } catch (e) {
            console.error(e);
          }

          archiveClientCycle({
            transactionId: paymentTx?.id,
            clientId: client.id,
            clientName: client.name,
            cycleType: 'صرف مستحقات دائن وتصفير الحساب',
            creditBefore: currentBalance,
            debtBefore: 0,
            amountPaid: effectiveAmount,
            rawAmount: rawInputAmount,
            paymentMethod: effectiveMethod,
            excessAmount: 0,
            finalBalance: 0,
            resultingType: 'عادي',
            isClosedCycle: true,
            notes: notes.trim() || `صرف كامل مستحقات العميل الدائن (${formatCurrency(effectiveAmount)}) وتصفير حسابه بالكامل ليصبح عميل عادي (0 ج.م)`,
            date: paymentDate,
            time
          });

          showToast(
            isVodafoneCash
              ? `تم صرف كامل مستحقات العميل الدائن بنجاح (${formatCurrency(rawInputAmount)} فودافون كاش × 0.99 = ${formatCurrency(effectiveAmount)}) في تمام ${time}! رصيد الحساب أصبح 0 ج.م وتم تحويله تلقائياً إلى "عميل عادي"`
              : `تم صرف كامل مستحقات العميل الدائن (${formatCurrency(effectiveAmount)}) في تمام ${time} بنجاح! رصيد الحساب أصبح 0 ج.م وتم تحويله تلقائياً إلى "عميل عادي"`,
            'success'
          );
        } else {
          archiveClientCycle({
            transactionId: paymentTx?.id,
            clientId: client.id,
            clientName: client.name,
            cycleType: 'صرف دفعة لمستحق دائن',
            creditBefore: currentBalance,
            debtBefore: 0,
            amountPaid: effectiveAmount,
            rawAmount: rawInputAmount,
            paymentMethod: effectiveMethod,
            excessAmount: 0,
            finalBalance: remainingAfter,
            resultingType: 'دائن',
            isClosedCycle: false,
            notes: notes.trim() || `صرف دفعة جزئية (${formatCurrency(effectiveAmount)}) للعميل الدائن، المتبقي له في رصيده: ${formatCurrency(remainingAfter)} ج.م`,
            date: paymentDate,
            time
          });

          showToast(
            isVodafoneCash
              ? `تم صرف ${formatCurrency(rawInputAmount)} فودافون كاش (الصافي: ${formatCurrency(effectiveAmount)}) للعميل الدائن في تمام ${time}. المتبقي له في رصيده: ${formatCurrency(remainingAfter)}`
              : `تم صرف ${formatCurrency(effectiveAmount)} للعميل الدائن في تمام ${time}. المتبقي له في رصيده: ${formatCurrency(remainingAfter)}`,
            'info'
          );
        }
      } else {
        if (isPayingMore) {
          const excessCreditAmount = excess;
          const paymentISO = safeSettledISO;

          updateClient(client.id, {
            clientType: 'دائن',
            excessCredit: excessCreditAmount,
            excessCreditDate: paymentISO,
            settledAt: paymentISO,
            excessDebt: null,
            excessDebtDate: null
          });
          try {
            localStorage.setItem(`elaasar_client_type_${client.id}`, 'دائن');
            localStorage.setItem(`elaasar_client_excess_credit_${client.id}`, String(excessCreditAmount));
            localStorage.setItem(`elaasar_client_excess_credit_date_${client.id}`, paymentISO);
            localStorage.setItem(`elaasar_client_settled_at_${client.id}`, paymentISO);
            localStorage.removeItem(`elaasar_client_excess_debt_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_debt_date_${client.id}`);
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'دائن', clientId: client.id } }));
          } catch (err) {
            console.error(err);
          }

          archiveClientCycle({
            transactionId: paymentTx?.id,
            clientId: client.id,
            clientName: client.name,
            cycleType: 'سداد مديونية مع فائض (تحويل لدائن)',
            debtBefore: currentBalance,
            creditBefore: 0,
            amountPaid: effectiveAmount,
            rawAmount: rawInputAmount,
            paymentMethod: effectiveMethod,
            excessAmount: excessCreditAmount,
            finalBalance: excessCreditAmount,
            resultingType: 'دائن',
            isClosedCycle: true,
            notes: notes.trim() || `سداد كامل المديونية السابقة (${formatCurrency(currentBalance)}) ودفع زيادة بمقدار ${formatCurrency(excessCreditAmount)} ج.م، تم تحويله إلى دائن برصيد الفائض فقط`,
            date: paymentDate,
            time
          });

          showToast(
            isVodafoneCash
              ? `🎉 تم سداد ${formatCurrency(rawInputAmount)} فودافون كاش (الصافي بعد × 0.99: ${formatCurrency(effectiveAmount)}) في تمام ${time}! المبلغ أكبر من المستحق بمقدار ${formatCurrency(excess)}. تم تحويل العميل تلقائياً إلى "دائن" وله رصيد مستحق: ${formatCurrency(excess)}!`
              : `🎉 تم تسجيل سداد ${formatCurrency(effectiveAmount)} في تمام ${time}! المبلغ أكبر من المستحق بمقدار ${formatCurrency(excess)}. تم تحويل العميل تلقائياً إلى "دائن" وله رصيد مستحق: ${formatCurrency(excess)}!`,
            'success'
          );
        } else if (isExactPayment || remainingAfter === 0) {
          const settledISO = safeSettledISO;
          updateClient(client.id, {
            clientType: 'عادي',
            settledAt: settledISO,
            excessDebt: 0,
            excessDebtDate: null,
            excessCredit: 0,
            excessCreditDate: null
          });
          try {
            localStorage.setItem(`elaasar_client_type_${client.id}`, 'عادي');
            localStorage.setItem(`elaasar_client_settled_at_${client.id}`, settledISO);
            localStorage.removeItem(`elaasar_client_excess_debt_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_debt_date_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_credit_${client.id}`);
            localStorage.removeItem(`elaasar_client_excess_credit_date_${client.id}`);
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'عادي', clientId: client.id } }));
          } catch (e) {
            console.error(e);
          }

          archiveClientCycle({
            transactionId: paymentTx?.id,
            clientId: client.id,
            clientName: client.name,
            cycleType: 'سداد كامل المديونية وتصفير الحساب',
            debtBefore: currentBalance,
            creditBefore: 0,
            amountPaid: effectiveAmount,
            rawAmount: rawInputAmount,
            paymentMethod: effectiveMethod,
            excessAmount: 0,
            finalBalance: 0,
            resultingType: 'عادي',
            isClosedCycle: true,
            notes: notes.trim() || `سداد كامل المبلغ المطلوب (${formatCurrency(effectiveAmount)}) وتصفير الحساب ليصبح عميل عادي (0 ج.م)`,
            date: paymentDate,
            time
          });

          showToast(
            isVodafoneCash
              ? `تم سداد كامل المطلوب بنجاح (${formatCurrency(rawInputAmount)} فودافون كاش × 0.99 = ${formatCurrency(effectiveAmount)}) في تمام ${time}! رصيد الحساب الآن: 0 ج.م وتم تحويل العميل تلقائياً إلى "عميل عادي"`
              : `تم سداد كامل المبلغ المستحق (${formatCurrency(effectiveAmount)}) في تمام ${time} بنجاح! رصيد الحساب الآن: 0 ج.م وتم تحويل العميل تلقائياً إلى "عميل عادي"`,
            'success'
          );
        } else {
          if (client.excessDebt) {
            const nextExcess = Math.max(0, client.excessDebt - effectiveAmount);
            if (nextExcess === 0) {
              const settledISO = safeSettledISO;
              updateClient(client.id, {
                clientType: 'عادي',
                settledAt: settledISO,
                excessDebt: 0,
                excessDebtDate: null
              });
              try {
                localStorage.setItem(`elaasar_client_type_${client.id}`, 'عادي');
                localStorage.setItem(`elaasar_client_settled_at_${client.id}`, settledISO);
                localStorage.removeItem(`elaasar_client_excess_debt_${client.id}`);
                localStorage.removeItem(`elaasar_client_excess_debt_date_${client.id}`);
                window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'عادي', clientId: client.id } }));
              } catch (e) {
                console.error(e);
              }

              archiveClientCycle({
                transactionId: paymentTx?.id,
                clientId: client.id,
                clientName: client.name,
                cycleType: 'سداد كامل المبلغ الزائد وتصفير الحساب',
                debtBefore: client.excessDebt,
                creditBefore: 0,
                amountPaid: effectiveAmount,
                rawAmount: rawInputAmount,
                paymentMethod: effectiveMethod,
                excessAmount: 0,
                finalBalance: 0,
                resultingType: 'عادي',
                isClosedCycle: true,
                notes: notes.trim() || `سداد كامل المبلغ الزائد المطلوب (${formatCurrency(effectiveAmount)}) وتصفير الحساب ليصبح عميل عادي (0 ج.م)`,
                date: paymentDate,
                time
              });
            } else {
              updateClient(client.id, { excessDebt: nextExcess });
              try {
                localStorage.setItem(`elaasar_client_excess_debt_${client.id}`, String(nextExcess));
              } catch (e) {
                console.error(e);
              }

              archiveClientCycle({
                transactionId: paymentTx?.id,
                clientId: client.id,
                clientName: client.name,
                cycleType: 'سداد دفعة من المبلغ الزائد',
                debtBefore: client.excessDebt,
                creditBefore: 0,
                amountPaid: effectiveAmount,
                rawAmount: rawInputAmount,
                paymentMethod: effectiveMethod,
                excessAmount: 0,
                finalBalance: nextExcess,
                resultingType: 'مدين',
                isClosedCycle: false,
                notes: notes.trim() || `سداد دفعة (${formatCurrency(effectiveAmount)}) من المبلغ الزائد، المتبقي: ${formatCurrency(nextExcess)} ج.م`,
                date: paymentDate,
                time
              });
            }
          } else {
            archiveClientCycle({
              transactionId: paymentTx?.id,
              clientId: client.id,
              clientName: client.name,
              cycleType: 'سداد دفعة من الحساب',
              debtBefore: currentBalance,
              creditBefore: 0,
              amountPaid: effectiveAmount,
              rawAmount: rawInputAmount,
              paymentMethod: effectiveMethod,
              excessAmount: 0,
              finalBalance: remainingAfter,
              resultingType: 'مدين',
              isClosedCycle: false,
              notes: notes.trim() || `سداد دفعة جزئية (${formatCurrency(effectiveAmount)}) من الحساب الآجل، المتبقي على العميل: ${formatCurrency(remainingAfter)} ج.م`,
              date: paymentDate,
              time
            });
          }

          const displayTime12 = formatTimeArabic(time || paymentDate);
          showToast(
            isVodafoneCash
              ? `تم سداد ${formatCurrency(rawInputAmount)} فودافون كاش (الصافي المسدد: ${formatCurrency(effectiveAmount)}) في تمام ${displayTime12}. المتبقي على العميل: ${formatCurrency(remainingAfter)}`
              : `تم تسجيل سداد جزئي بقيمة ${formatCurrency(effectiveAmount)} في تمام ${displayTime12}. المتبقي على العميل: ${formatCurrency(remainingAfter)}`,
            'info'
          );
        }
      }

      handleClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  if (activeModal !== 'clientPayment' || !client) return null;

  const classicBalances = {
    cash: Number(treasury?.drawerCash) || 0,
    vodafone_cash: Number(treasury?.vodafoneCash) || 0,
    instapay: Number(treasury?.instapay) || 0,
    bank: Number(treasury?.bankAccounts) || 0
  };

  const getMasterStatsByProvider = (providerId) => {
    const list = (instantBalanceAccounts || []).filter(
      acc => acc.provider === providerId && acc.numberType === 'master'
    );
    const total = list.reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);
    return { count: list.length, total };
  };

  const channelNamesMap = {
    cash: 'كاش الدرج',
    vodafone_cash: 'فودافون كاش',
    instapay: 'إنستاباي',
    bank: 'الحسابات البنكية',
    fawry: 'فوري (ماستر)',
    obay: 'أوباي (ماستر)',
    masary: 'مصاري (ماستر)'
  };

  const activeChannelName = channelNamesMap[paymentMethod] || 'الخزينة';
  const activeChannelBalance = isInstantMasterMethod
    ? (selectedInstantAcc ? Number(selectedInstantAcc.balance) || 0 : 0)
    : (classicBalances[paymentMethod] || 0);

  return (
    <dialog
      ref={dialogRef}
      onClick={handleDialogClick}
      aria-labelledby="client-payment-title"
      className="fixed inset-0 m-auto z-50 w-[95vw] max-w-4xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <form onSubmit={handleSubmit} className="flex flex-col max-h-[90vh]">
        {/* Header */}
        <div
          className={`px-5 sm:px-6 py-4 text-white flex items-center justify-between shrink-0 ${
            isCreditor
              ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700'
              : 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-md shrink-0">
              {isCreditor ? <HandCoins className="w-5 h-5 text-white" /> : <Wallet className="w-5 h-5 text-white" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="client-payment-title" className="text-base sm:text-lg font-bold truncate">
                  {isCreditor ? 'صرف مستحقات عميل دائن' : 'تسجيل سداد مديونية عميل'}
                </h2>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/20 font-bold">
                  {client.name}
                </span>
              </div>
              <p className="text-xs text-white/85 mt-0.5 truncate">
                {isCreditor
                  ? 'صرف من خزينة المحل أو خطوطه إلى العميل الدائن'
                  : 'استلام دفعة من العميل أو تحويلها لعميل آخر'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-left bg-black/15 px-3.5 py-1.5 rounded-xl border border-white/15">
              <span className="text-[10px] text-white/80 block">
                {isCreditor ? 'المستحق للعميل' : 'المطلوب سداده'}
              </span>
              <span className="font-mono text-base font-black text-white" dir="ltr">
                {formatCurrency(currentBalance)}
              </span>
            </div>

            <button
              onClick={handleClose}
              type="button"
              className="p-2 text-white/80 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body — Spacious 2-Column Layout on Desktop */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* RIGHT COLUMN (5 cols): Balance card on mobile, Amount, Date/Time, Notes */}
            <div className="lg:col-span-5 space-y-4">
              {/* Mobile balance summary (shown on small screens since header badge is sm:block) */}
              <div className="sm:hidden p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-slate-500 block font-bold">
                    {isCreditor ? 'الرصيد الدائن للعميل:' : 'المطلوب سداده حالياً:'}
                  </span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{client.name}</span>
                </div>
                <div className={`font-mono text-lg font-black ${isCreditor ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`} dir="ltr">
                  {formatCurrency(currentBalance)}
                </div>
              </div>

              {isCreditor && (
                <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 flex items-center gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                  <ArrowDownCircle className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>يتم خصم المبلغ المصروف من رصيد العميل الدائن طرف المحل.</span>
                </div>
              )}

              {/* Amount Input */}
              <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70 space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isCreditor ? 'المبلغ المصروف للعميل (ج.م) *' : 'مبلغ السداد المستلم (ج.م) *'}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="any"
                    min="1"
                    required
                    autoFocus
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0"
                    className="w-full pl-14 pr-4 py-3 text-2xl font-black font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 select-none">
                    ج.م
                  </span>
                </div>

                {/* Live Calculation Strip for Vodafone Cash × 0.99 */}
                {isVodafoneCash && rawInputAmount > 0 && (
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs">
                    <span className="font-bold text-rose-800 dark:text-rose-200">الصافي (× 0.99):</span>
                    <div className="font-mono font-bold text-rose-900 dark:text-rose-100 flex items-center gap-1.5" dir="ltr">
                      <span className="text-[11px] opacity-80">{formatCurrency(rawInputAmount)} × 0.99 =</span>
                      <span className="text-sm font-black text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-rose-200 dark:border-rose-800">
                        {formatCurrency(effectiveAmount)}
                      </span>
                    </div>
                  </div>
                )}

                {/* Quick Presets */}
                {currentBalance > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAmount(String(currentBalance))}
                      className="btn-interactive px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                    >
                      {isCreditor ? 'صرف الكل' : 'كامل المبلغ'} ({formatCurrency(currentBalance)})
                    </button>
                    {currentBalance > 200 && (
                      <button
                        type="button"
                        onClick={() => setAmount(String(Math.round(currentBalance / 2)))}
                        className="btn-interactive px-2.5 py-1 text-[11px] font-bold rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                      >
                        النصف
                      </button>
                    )}
                    {['1000', '5000', '10000'].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAmount(val)}
                        className="btn-interactive px-2 py-1 text-[11px] font-bold rounded-lg bg-white hover:bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-mono"
                      >
                        {Number(val).toLocaleString('en-US')}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Date & Time */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    <span>التاريخ</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>الوقت</span>
                  </label>
                  <input
                    type="time"
                    required
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  ملاحظات العملية (اختياري)
                </label>
                <input
                  type="text"
                  placeholder={isCreditor ? 'مثال: صرف رصيد باليد، تحويل...' : 'مثال: استلمت في المحل، تحويل...'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                />
              </div>

              {/* Live Client Balance Outcome Preview */}
              {isValidAmount && (
                <div className="animate-in fade-in duration-200">
                  {isCreditor ? (
                    isPayingMore ? (
                      <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 space-y-1 text-xs text-rose-900 dark:text-rose-200">
                        <div className="font-black flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>تجاوز الرصيد الدائن — سيتحول إلى مدين بـ {formatCurrency(excess)}</span>
                        </div>
                      </div>
                    ) : isExactPayment ? (
                      <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center gap-2 text-xs text-blue-800 dark:text-blue-200 font-bold">
                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                        <span>صرف كامل المستحقات وتصفير الحساب (عميل عادي)</span>
                      </div>
                    ) : (
                      <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between text-xs text-blue-900 dark:text-blue-200">
                        <span className="font-bold">المتبقي للعميل الدائن:</span>
                        <strong className="font-mono text-sm font-black" dir="ltr">{formatCurrency(remainingAfter)}</strong>
                      </div>
                    )
                  ) : isPayingMore ? (
                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 space-y-1 text-xs text-emerald-900 dark:text-emerald-200">
                      <div className="font-black flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span>فائض سداد — سيتحول إلى دائن برصيد {formatCurrency(excess)}</span>
                      </div>
                    </div>
                  ) : isExactPayment ? (
                    <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>سداد كامل المديونية وتصفير الحساب (عميل عادي)</span>
                    </div>
                  ) : (
                    <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200">
                      <span className="font-bold">المتبقي على العميل بعد السداد:</span>
                      <strong className="font-mono text-sm font-black" dir="ltr">{formatCurrency(remainingAfter)}</strong>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* LEFT COLUMN (7 cols): Destination & Payment Method */}
            <div className="lg:col-span-7 space-y-4">
              {/* Destination Segmented Control (for debtors) */}
              {!isCreditor && (
                <div className="p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 grid grid-cols-2 gap-1 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setPaymentDestination('shop')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      paymentDestination === 'shop'
                        ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>تسديد لخزينة وحسابات المحل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentDestination('other_client')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                      paymentDestination === 'other_client'
                        ? 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>تحويل السداد لعميل آخر</span>
                  </button>
                </div>
              )}

              {/* Pay To Other Client Panel */}
              {isPayToOtherClient ? (
                <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 space-y-3">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                    لن يدخل المبلغ خزينة المحل — سيتم ترحيله كمديونية على العميل المختار أدناه.
                  </p>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={payToSearch}
                      onChange={(e) => setPayToSearch(e.target.value)}
                      placeholder="ابحث باسم العميل أو رقم المحفظة..."
                      className="w-full pl-3 pr-9 py-2.5 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl text-slate-900 dark:text-white"
                    />
                  </div>
                  <select
                    value={selectedPayToClientId}
                    onChange={(e) => setSelectedPayToClientId(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs font-bold bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl text-slate-800 dark:text-slate-200"
                  >
                    <option value="">-- اختر العميل المسدد له --</option>
                    {filteredPayToClients.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.clientType ? `(${c.clientType})` : ''}
                      </option>
                    ))}
                  </select>
                  {selectedPayToClient && (
                    <div className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/60 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-900 dark:text-amber-200">
                      بعد التأكيد: يصبح <strong>{selectedPayToClient.name}</strong> مديناً للمحل بمبلغ {formatCurrency(effectiveAmount || 0)}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {/* Group 1: Classic Treasury Methods */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        خزائن المحل الرئيسية
                      </span>
                      <span className="text-[10px] text-slate-400 font-semibold">تحديث فوري</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {CLASSIC_METHODS.map(({ key, label, Icon, badge, theme }) => {
                        const active = paymentMethod === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSelectMethod(key)}
                            className={`p-2.5 rounded-2xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                              active
                                ? METHOD_ACTIVE_STYLES[theme]
                                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-1">
                              <Icon className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{label}</span>
                              {badge && (
                                <span
                                  className={`text-[9px] px-1 rounded font-mono font-black ${
                                    active ? 'bg-black/20 text-white' : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                  }`}
                                  dir="ltr"
                                >
                                  {badge}
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                                active ? 'bg-black/20 text-white' : 'text-slate-500 dark:text-slate-400 bg-slate-200/70 dark:bg-slate-700/80'
                              }`}
                            >
                              {formatCurrency(classicBalances[key])}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Group 2: Instant Balance Master Lines (فوري / أوباي / مصاري) */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-teal-600" />
                        <span>فوري / أوباي / مصاري</span>
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 font-bold">
                        الأرقام الماستر فقط
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {INSTANT_MASTER_METHODS.map(({ key, label, theme }) => {
                        const active = paymentMethod === key;
                        const stats = getMasterStatsByProvider(key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSelectMethod(key)}
                            className={`p-2.5 rounded-2xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                              active
                                ? METHOD_ACTIVE_STYLES[theme]
                                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>{label}</span>
                            </div>
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                                active
                                  ? 'bg-black/20 text-white'
                                  : stats.count > 0
                                  ? 'text-teal-700 dark:text-teal-300 bg-teal-100/70 dark:bg-teal-950/60'
                                  : 'text-slate-400 bg-slate-200/60 dark:bg-slate-700'
                              }`}
                            >
                              {stats.count > 0 ? `${stats.count} ماستر • ${formatCurrency(stats.total)}` : 'لا يوجد ماستر'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Contextual Selector: Vodafone Cash Shop Lines */}
                  {paymentMethod === 'vodafone_cash' && (
                    <div className="p-3.5 rounded-2xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-rose-600" />
                          <span>{isCreditor ? 'اختر خط المحل المحول منه:' : 'اختر خط المحل المستلم:'}</span>
                        </label>
                        <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          {shopWallets?.length || 0} خط
                        </span>
                      </div>
                      <select
                        value={selectedShopWalletId}
                        onChange={(e) => setSelectedShopWalletId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                      >
                        {(shopWallets || []).length === 0 && (
                          <option value="">-- لا توجد خطوط محل مسجلة --</option>
                        )}
                        {(shopWallets || []).map(w => {
                          const stats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                          return (
                            <option key={w.id} value={w.id}>
                              {w.label || 'خط المحل'} ({w.phoneNumber}) — رصيد: {formatCurrency(w.balance || 0)} | {isCreditor ? `متاح تحويل: ${formatCurrency(stats.remainingLimit)}` : `متاح استقبال: ${formatCurrency(stats.remainingIncomingLimit)}`}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  {/* Contextual Selector: InstaPay Account */}
                  {paymentMethod === 'instapay' && (
                    <div className="p-3.5 rounded-2xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5 text-purple-600" />
                          <span>{isCreditor ? 'اختر حساب إنستاباي المحول منه:' : 'اختر حساب إنستاباي المستلم:'}</span>
                        </label>
                        <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300">
                          {instapayAccounts?.length || 0} حساب
                        </span>
                      </div>
                      <select
                        value={selectedInstapayAccountId}
                        onChange={(e) => setSelectedInstapayAccountId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/40"
                      >
                        {(instapayAccounts || []).map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.accountName} - ({acc.handle}) [المتاح: {formatCurrency(acc.balance || 0)}] {acc.isDefault ? '★ افتراضي' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Contextual Selector: Master Numbers ONLY for فوري / أوباي / مصاري */}
                  {isInstantMasterMethod && (
                    <div className="p-3.5 rounded-2xl bg-teal-50/60 dark:bg-teal-950/25 border border-teal-200 dark:border-teal-800/60 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-teal-900 dark:text-teal-200 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-teal-600" />
                          <span>
                            {isCreditor
                              ? `اختر رقم ${instantProviderLabel} الماستر المحول منه:`
                              : `اختر رقم ${instantProviderLabel} الماستر المستلم:`}
                          </span>
                        </label>
                        <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300">
                          {masterInstantAccounts.length} رقم ماستر
                        </span>
                      </div>

                      {masterInstantAccounts.length === 0 ? (
                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs font-bold text-amber-900 dark:text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p>لا توجد أرقام ماستر مسجلة لـ {instantProviderLabel} حتى الآن.</p>
                            <p className="text-[11px] font-normal text-amber-800/90 dark:text-amber-300/80 mt-0.5">
                              أضف رقماً بنوع <strong>ماستر</strong> من قسم المخزون ← رصيد فوري ومصاري وأوباي.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                          {masterInstantAccounts.map(acc => {
                            const isSelected = selectedInstantAcc?.id === acc.id;
                            return (
                              <button
                                key={acc.id}
                                type="button"
                                onClick={() => setSelectedInstantAccountId(acc.id)}
                                className={`text-right p-2.5 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                                  isSelected
                                    ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border-teal-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:border-teal-400'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold ${
                                      isSelected
                                        ? 'bg-white/20 text-white'
                                        : 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300'
                                    }`}>
                                      ماستر
                                    </span>
                                    <span className="text-xs font-bold truncate">
                                      {acc.label?.trim() || instantProviderLabel}
                                    </span>
                                  </div>
                                  <div className={`font-mono text-xs font-bold mt-1 ${isSelected ? 'text-white/95' : 'text-slate-600 dark:text-slate-300'}`} dir="ltr">
                                    {formatPhone(acc.phoneNumber) || acc.phoneNumber}
                                  </div>
                                </div>

                                <div className="text-left shrink-0">
                                  <span className={`text-[10px] block ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>الرصيد</span>
                                  <span className="font-mono text-xs font-black" dir="ltr">
                                    {formatCurrency(acc.balance || 0)}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Compact Treasury / Account Live Impact Banner */}
                  <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 text-xs ${
                    isCreditor
                      ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-900/40'
                      : 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-900/40'
                  }`}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Coins className={`w-4 h-4 shrink-0 ${isCreditor ? 'text-rose-600' : 'text-emerald-600'}`} />
                      <span className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {isCreditor ? (
                          <>سيتم صرف <b className="text-rose-600 font-mono font-black">{rawInputAmount > 0 ? formatCurrency(rawInputAmount) : '0 ج.م'}</b> وخصمها من <b>{creditorSourceLabel}</b></>
                        ) : (
                          <>سيتم تحصيل <b className="text-emerald-600 font-mono font-black">{rawInputAmount > 0 ? formatCurrency(rawInputAmount) : '0 ج.م'}</b> وإيداعها في <b>{isInstantMasterMethod ? creditorSourceLabel : activeChannelName}</b></>
                        )}
                      </span>
                    </div>
                    <div className="text-left shrink-0">
                      <span className="text-[10px] text-slate-400 block">الرصيد الحالي</span>
                      <span className="text-xs font-mono font-black text-slate-800 dark:text-slate-200" dir="ltr">
                        {formatCurrency(activeChannelBalance)}
                      </span>
                    </div>
                  </div>

                  {/* Validation & Soft Warnings */}
                  {isCreditorInsufficient && (
                    <div role="alert" className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 flex items-start gap-2 text-xs">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="block">الرصيد المتاح في {creditorSourceLabel} غير كافٍ للصرف</strong>
                        <span>المطلوب ({formatCurrency(rawInputAmount)}) أكبر من المتاح ({formatCurrency(creditorAvailableBalance)}).</span>
                      </div>
                    </div>
                  )}

                  {isCollectionReceiveOver && (
                    <div role="alert" className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 flex items-start gap-2 text-xs">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="block">تنبيه: خط ({selectedWalletObj?.label}) سيتجاوز 200,000 ج.م سيولة</strong>
                        <span>سيتم قبول التحصيل وحفظ العملية مع التنبيه.</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/95 flex items-center justify-between gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            {isValidAmount ? (
              <span>
                الصافي المسجل بالحساب:{' '}
                <strong className="font-mono text-slate-900 dark:text-white">{formatCurrency(effectiveAmount)}</strong>
              </span>
            ) : (
              <span>أدخل المبلغ واختر طريقة السداد للمتابعة</span>
            )}
          </div>

          <div className="flex items-center gap-2.5 mr-auto">
            <button
              type="button"
              onClick={handleClose}
              className="btn-interactive px-4 py-2.5 text-xs font-bold rounded-xl bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={!isValidAmount || isSubmitting || isShopWalletActionBlocked || (isPayToOtherClient && !selectedPayToClientId)}
              className={`btn-interactive flex items-center gap-1.5 px-6 py-2.5 text-xs font-bold rounded-xl text-white shadow-md transition-all ${
                !isValidAmount || isSubmitting || isShopWalletActionBlocked || (isPayToOtherClient && !selectedPayToClientId)
                  ? 'opacity-50 cursor-not-allowed bg-slate-400 shadow-none'
                  : isCreditor
                  ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/30'
                  : isPayToOtherClient
                  ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/30'
                  : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30'
              }`}
            >
              {isCreditor ? <ArrowDownCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{isCreditor ? 'تأكيد وصرف المبلغ للعميل' : isPayToOtherClient ? 'تأكيد التسديد لعميل آخر' : 'تأكيد وتسجيل السداد'}</span>
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
