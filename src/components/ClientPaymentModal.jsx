import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { formatCurrency, formatTimeArabic, getTodayString, calculateWalletStats, getPaymentMethodLabel } from '../utils/formatters';
import { INSTANT_PROVIDERS } from '../utils/instantBalance';
import { findRecentMatchingClientPayment } from '../utils/purchaseClientCredit';
import NumericInput from './NumericInput';
import CrossEntityDestinationPicker from './CrossEntityDestinationPicker';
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
  Zap
} from 'lucide-react';
import InstantMasterPicker from './InstantMasterPicker';

const CLASSIC_METHODS = [
  { key: 'cash', label: 'نقدي (كاش)', Icon: Banknote, activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm' },
  { key: 'vodafone_cash', label: 'فودافون كاش', Icon: Smartphone, badge: '×0.99', activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm' },
  { key: 'instapay', label: 'إنستاباي', Icon: CreditCard, activeClass: 'bg-blue-600 text-white border-blue-600 shadow-sm' },
  { key: 'bank', label: 'تحويل بنكي', Icon: CreditCard, activeClass: 'bg-blue-600 text-white border-blue-600 shadow-sm' }
];

const CROSS_ENTITY_METHODS = [
  { key: 'cash', label: 'نقدي (كاش)', Icon: Banknote, activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm' },
  { key: 'instapay', label: 'إنستاباي', Icon: CreditCard, activeClass: 'bg-blue-600 text-white border-blue-600 shadow-sm' },
  { key: 'bank', label: 'تحويل بنكي', Icon: CreditCard, activeClass: 'bg-blue-600 text-white border-blue-600 shadow-sm' },
  { key: 'fawry', label: 'فوري', Icon: Zap, activeClass: 'bg-amber-600 text-white border-amber-600 shadow-sm' }
];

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
    suppliers = [],
    askConfirm,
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
  const openedTimeRef = useRef(time);
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'vodafone_cash' | 'instapay' | 'bank' | 'fawry' | 'obay' | 'masary'
  const [selectedShopWalletId, setSelectedShopWalletId] = useState('');
  const [selectedInstapayAccountId, setSelectedInstapayAccountId] = useState('');
  const [selectedInstantAccountId, setSelectedInstantAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [paymentDestination, setPaymentDestination] = useState('shop'); // 'shop' | 'client' | 'supplier'
  const [selectedPayToClientId, setSelectedPayToClientId] = useState('');
  const [selectedPayToSupplierId, setSelectedPayToSupplierId] = useState('');

  const resetForm = () => {
    setAmount('');
    setNotes('');
    submitLockRef.current = false;
  };

  const handleClose = () => {
    setActiveModal(null);
  };

  const isOpen = activeModal === 'clientPayment' && Boolean(client);
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
    onExited: resetForm,
  });

  useEffect(() => {
    if (isOpen && client) {
      const initTime = getCurrentTimeStr();
      openedTimeRef.current = initTime;
      setAmount('');
      setDate(getTodayISO());
      setTime(initTime);
      setPaymentMethod('cash');
      setSelectedShopWalletId(shopWallets?.[0]?.id || '');
      setSelectedInstapayAccountId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
      setSelectedInstantAccountId('');
      setNotes('');
      setPaymentDestination('shop');
      setSelectedPayToClientId('');
      setSelectedPayToSupplierId('');
    }
  }, [isOpen, client, instapayAccounts, shopWallets]);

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
  const isPayToOtherClient = Boolean(!isCreditor && paymentDestination === 'client');
  const isPayToSupplier = Boolean(!isCreditor && paymentDestination === 'supplier');
  const isCrossEntity = isPayToOtherClient || isPayToSupplier;
  const isVodafoneCash = paymentMethod === 'vodafone_cash';
  const isInstantMasterMethod = !isCrossEntity && ['fawry', 'obay', 'masary'].includes(paymentMethod);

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
  const selectedPayToSupplier = isPayToSupplier
    ? suppliers.find(s => s.id === selectedPayToSupplierId)
    : null;

  // Outbound balance & shop limit check (only when settling directly with shop)
  const selectedWalletObj = !isCrossEntity && isVodafoneCash ? shopWallets?.find(w => w.id === selectedShopWalletId) : null;
  const selectedWalletStats = selectedWalletObj ? calculateWalletStats({ ...selectedWalletObj, isShopWallet: true }, transactions) : null;
  const selectedInstapayObj = !isCrossEntity && paymentMethod === 'instapay'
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
      ? (selectedInstantAcc ? `رصيد ${instantProviderLabel} (${selectedInstantAcc.label?.trim() || selectedInstantAcc.phoneNumber})` : `رصيد ${instantProviderLabel}`)
      : (selectedInstapayObj ? `حساب إنستاباي (${selectedInstapayObj.accountName})` : 'إنستاباي');

  const isMissingMasterAccount = Boolean(isInstantMasterMethod && !selectedInstantAcc);
  const isCreditorInsufficient = Boolean(isCreditor && rawInputAmount > 0 && rawInputAmount > creditorAvailableBalance);
  const isCreditorDailyOver = Boolean(isCreditor && isVodafoneCash && selectedWalletStats && rawInputAmount > selectedWalletStats.remainingDailyTransfer);
  const isCreditorMonthlyOver = Boolean(isCreditor && isVodafoneCash && selectedWalletStats && rawInputAmount > selectedWalletStats.remainingLimit);
  const isCollectionReceiveOver = Boolean(
    !isCreditor &&
    !isCrossEntity &&
    isVodafoneCash &&
    selectedWalletStats &&
    rawInputAmount > 0 &&
    (rawInputAmount > selectedWalletStats.remainingIncomingLimit ||
      ((Number(selectedWalletObj?.balance) || 0) + rawInputAmount) > (selectedWalletStats.monthlyReceiveLimit || 200000))
  );
  const isShopWalletActionBlocked = !isCrossEntity && (isCreditorInsufficient || isCreditorDailyOver || isCreditorMonthlyOver || isMissingMasterAccount);

  // Real-time calculation based on effective credited amount
  const isPayingMore = currentBalance > 0 && effectiveAmount > currentBalance;
  const excess = isPayingMore ? (effectiveAmount - currentBalance) : 0;
  const isExactPayment = currentBalance > 0 && Math.abs(effectiveAmount - currentBalance) < 0.01;
  const remainingAfter = currentBalance > effectiveAmount ? (currentBalance - effectiveAmount) : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
      if (!client || !isValidAmount) return;

    if (!isCrossEntity && isMissingMasterAccount) {
      showToast(`لا يوجد رقم ماستر مسجل لـ ${instantProviderLabel}. أضف رقم ماستر أولاً.`, 'error');
      return;
    }
    if (!isCrossEntity && isCreditorInsufficient) {
      showToast(`رصيد السيولة الفعلي المتاح في ${creditorSourceLabel} (${formatCurrency(creditorAvailableBalance)}) أقل من المبلغ المطلوب صرفه!`, 'error');
      return;
    }
    if (!isCrossEntity && isCreditorDailyOver) {
      showToast(`المبلغ يتجاوز الحد اليومي المتاح للتحويل من خط ${selectedWalletObj.label} (${formatCurrency(selectedWalletStats.remainingDailyTransfer)} من 60 ألف)!`, 'error');
      return;
    }
    if (!isCrossEntity && isCreditorMonthlyOver) {
      showToast(`المبلغ يتجاوز الليميت الشهري المتبقي لخط ${selectedWalletObj.label} (${formatCurrency(selectedWalletStats.remainingLimit)})!`, 'error');
      return;
    }
    if (isPayToOtherClient && !selectedPayToClientId) {
      showToast('اختر العميل الذي تم التسديد له', 'error');
      return;
    }
    if (isPayToSupplier && !selectedPayToSupplierId) {
      showToast('اختر المورد الذي تم التسديد له', 'error');
      return;
    }

    const effectiveMethodCheck = paymentMethod || 'cash';
    const recentDup = findRecentMatchingClientPayment(
      transactions,
      {
        clientId: client.id,
        amount: effectiveAmount,
        paymentMethod: effectiveMethodCheck,
        isCreditorPayout: isCreditor,
        payToClientId: isPayToOtherClient ? selectedPayToClientId : null,
        payToSupplierId: isPayToSupplier ? selectedPayToSupplierId : null
      },
      30000
    );
    let allowDuplicateSubmit = false;
    if (recentDup) {
      const confirmRepeat = askConfirm
        ? await askConfirm({
            title: 'تنبيه: تم رصد عملية سداد متطابقة قبل قليل',
            message: `تم تسجيل سداد مطابق بمبلغ ${formatCurrency(effectiveAmount)} للعميل "${client.name}" بنفس الطريقة منذ لحظات.`,
            details: 'تأكد من عدم تكرار السداد حتى لا يتضاعف الخصم أو تزيد الأرصدة بالخطأ. هل تريد المتابعة على أي حال؟',
            type: 'warning',
            confirmText: 'نعم، تسجيل عملية جديدة',
            cancelText: 'إلغاء ومنع التكرار'
          })
        : false;
      if (!confirmRepeat) return;
      allowDuplicateSubmit = true;
    }

    setIsSubmitting(true);
    try {
      let paymentDate = new Date();
      const todayStr = getTodayISO();
      const now = new Date();
      const currentTimeStr = getCurrentTimeStr();

      if (date === todayStr && (time === currentTimeStr || time === openedTimeRef.current)) {
        paymentDate = now;
      } else if (date && time) {
        paymentDate = new Date(`${date}T${time}:00`);
        if (date === todayStr && Math.abs(now.getTime() - paymentDate.getTime()) < 60000) {
          paymentDate = now;
        }
      } else if (date) {
        paymentDate = new Date(`${date}T12:00:00`);
      }

      const effectiveMethod = effectiveMethodCheck;
      const defaultNote = isCreditor
        ? (isVodafoneCash
            ? `صرف مستحقات للعميل الدائن فودافون كاش (${formatCurrency(rawInputAmount)} × 0.99 = ${formatCurrency(effectiveAmount)})`
            : isInstantMasterMethod
            ? `صرف مستحقات للعميل الدائن عبر ${instantProviderLabel} ماستر (${selectedInstantAcc?.phoneNumber})`
            : 'صرف وسداد مستحقات للعميل الدائن من المحل')
        : isPayToOtherClient
        ? `سداد عبر تحويل للعميل (${selectedPayToClient?.name || 'عميل آخر'}) — ${getPaymentMethodLabel(effectiveMethod)}`
        : isPayToSupplier
        ? `سداد محوّل للمورد (${selectedPayToSupplier?.name || 'مورد'}) — ${getPaymentMethodLabel(effectiveMethod)}`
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
        shopWalletId: !isCrossEntity && isVodafoneCash && selectedShopWalletId ? selectedShopWalletId : null,
        instapayAccountId: !isCrossEntity && paymentMethod === 'instapay' && selectedInstapayAccountId ? selectedInstapayAccountId : null,
        instantBalanceAccountId: !isCrossEntity && isInstantMasterMethod && selectedInstantAcc ? selectedInstantAcc.id : null,
        payToClientId: isPayToOtherClient ? selectedPayToClientId : null,
        payToSupplierId: isPayToSupplier ? selectedPayToSupplierId : null,
        isCreditorPayout: isCreditor,
        excessDebt: (isCreditor && isPayingMore) ? excess : 0,
        excessCredit: (!isCreditor && isPayingMore) ? excess : 0,
        creditBefore: isCreditor ? currentBalance : 0,
        debtBefore: !isCreditor ? currentBalance : 0,
        notes: notes.trim() || defaultNote,
        allowDuplicate: allowDuplicateSubmit,
        date: paymentDate,
        time: time
      });

      if (!paymentTx || !paymentTx.id || paymentTx.verifiedCommitted === false) {
        return;
      }

      const committedDate = paymentTx.date ? new Date(paymentTx.date) : paymentDate;
      const safeSettledTime = Math.max(Date.now(), committedDate.getTime());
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
            date: committedDate,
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
            date: committedDate,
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
            date: committedDate,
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
            excessDebt: 0,
            excessDebtDate: null
          });
          try {
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'دائن', clientId: client.id } }));
          } catch (err) {
            console.error(err);
          }

          const crossCycleLabel = isPayToOtherClient
            ? `سداد لعميل آخر (${selectedPayToClient?.name || 'عميل'}) — مع فائض (دائن)`
            : isPayToSupplier
            ? `سداد للمورد (${selectedPayToSupplier?.name || 'مورد'}) — مع فائض (دائن)`
            : 'سداد مديونية مع فائض (تحويل لدائن)';

          archiveClientCycle({
            transactionId: paymentTx?.id,
            clientId: client.id,
            clientName: client.name,
            cycleType: crossCycleLabel,
            debtBefore: currentBalance,
            creditBefore: 0,
            amountPaid: effectiveAmount,
            rawAmount: rawInputAmount,
            paymentMethod: effectiveMethod,
            excessAmount: excessCreditAmount,
            finalBalance: excessCreditAmount,
            resultingType: 'دائن',
            isClosedCycle: true,
            notes: notes.trim() || defaultNote || `سداد كامل المديونية السابقة (${formatCurrency(currentBalance)}) ودفع زيادة بمقدار ${formatCurrency(excessCreditAmount)} ج.م، تم تحويله إلى دائن برصيد الفائض فقط`,
            date: committedDate,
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
            window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'عادي', clientId: client.id } }));
          } catch (e) {
            console.error(e);
          }

          const exactCycleLabel = isPayToOtherClient
            ? `سداد لعميل آخر (${selectedPayToClient?.name || 'عميل'}) — وتصفير الحساب`
            : isPayToSupplier
            ? `سداد للمورد (${selectedPayToSupplier?.name || 'مورد'}) — وتصفير الحساب`
            : 'سداد كامل المديونية وتصفير الحساب';

          archiveClientCycle({
            transactionId: paymentTx?.id,
            clientId: client.id,
            clientName: client.name,
            cycleType: exactCycleLabel,
            debtBefore: currentBalance,
            creditBefore: 0,
            amountPaid: effectiveAmount,
            rawAmount: rawInputAmount,
            paymentMethod: effectiveMethod,
            excessAmount: 0,
            finalBalance: 0,
            resultingType: 'عادي',
            isClosedCycle: true,
            notes: notes.trim() || defaultNote || `سداد كامل المبلغ المطلوب (${formatCurrency(effectiveAmount)}) وتصفير الحساب ليصبح عميل عادي (0 ج.م)`,
            date: committedDate,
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
            const nextExcess = Math.max(0, Number((currentBalance - effectiveAmount).toFixed(2)));
            if (nextExcess === 0 || remainingAfter === 0) {
              const settledISO = safeSettledISO;
              updateClient(client.id, {
                clientType: 'عادي',
                settledAt: settledISO,
                excessDebt: 0,
                excessDebtDate: null
              });
              try {
                window.dispatchEvent(new CustomEvent('elaasar_client_type_changed', { detail: { resultingType: 'عادي', clientId: client.id } }));
              } catch (e) {
                console.error(e);
              }

              const excessZeroCycle = isPayToOtherClient
                ? `سداد لعميل آخر (${selectedPayToClient?.name || 'عميل'}) — وتصفير الحساب`
                : isPayToSupplier
                ? `سداد للمورد (${selectedPayToSupplier?.name || 'مورد'}) — وتصفير الحساب`
                : 'سداد كامل المبلغ الزائد وتصفير الحساب';

              archiveClientCycle({
                transactionId: paymentTx?.id,
                clientId: client.id,
                clientName: client.name,
                cycleType: excessZeroCycle,
                debtBefore: currentBalance,
                creditBefore: 0,
                amountPaid: effectiveAmount,
                rawAmount: rawInputAmount,
                paymentMethod: effectiveMethod,
                excessAmount: 0,
                finalBalance: 0,
                resultingType: 'عادي',
                isClosedCycle: true,
                notes: notes.trim() || defaultNote || `سداد كامل المبلغ الزائد المطلوب (${formatCurrency(effectiveAmount)}) وتصفير الحساب ليصبح عميل عادي (0 ج.م)`,
                date: committedDate,
                time
              });
            } else {
              // Do not mutate client.excessDebt here because addClientPayment already created
              // an active client_payment transaction that resolveClientLedgerSnapshot subtracts once.
              const excessPartCycle = isPayToOtherClient
                ? `سداد لعميل آخر (${selectedPayToClient?.name || 'عميل'})`
                : isPayToSupplier
                ? `سداد للمورد (${selectedPayToSupplier?.name || 'مورد'})`
                : 'سداد دفعة من المبلغ الزائد';

              archiveClientCycle({
                transactionId: paymentTx?.id,
                clientId: client.id,
                clientName: client.name,
                cycleType: excessPartCycle,
                debtBefore: currentBalance,
                creditBefore: 0,
                amountPaid: effectiveAmount,
                rawAmount: rawInputAmount,
                paymentMethod: effectiveMethod,
                excessAmount: 0,
                finalBalance: nextExcess,
                resultingType: 'مدين',
                isClosedCycle: false,
                notes: notes.trim() || defaultNote || `سداد دفعة (${formatCurrency(effectiveAmount)}) من المبلغ الزائد، المتبقي: ${formatCurrency(nextExcess)} ج.م`,
                date: committedDate,
                time
              });
            }
          } else {
            const partialCycleLabel = isPayToOtherClient
              ? `سداد لعميل آخر (${selectedPayToClient?.name || 'عميل'})`
              : isPayToSupplier
              ? `سداد للمورد (${selectedPayToSupplier?.name || 'مورد'})`
              : 'سداد دفعة من الحساب';

            archiveClientCycle({
              transactionId: paymentTx?.id,
              clientId: client.id,
              clientName: client.name,
              cycleType: partialCycleLabel,
              debtBefore: currentBalance,
              creditBefore: 0,
              amountPaid: effectiveAmount,
              rawAmount: rawInputAmount,
              paymentMethod: effectiveMethod,
              excessAmount: 0,
              finalBalance: remainingAfter,
              resultingType: 'مدين',
              isClosedCycle: false,
              notes: notes.trim() || defaultNote || `سداد دفعة جزئية (${formatCurrency(effectiveAmount)}) من الحساب الآجل، المتبقي على العميل: ${formatCurrency(remainingAfter)} ج.م`,
              date: committedDate,
              time
            });
          }

          const displayTime12 = formatTimeArabic(time || committedDate);
          showToast(
            isVodafoneCash
              ? `تم سداد ${formatCurrency(rawInputAmount)} فودافون كاش (الصافي المسدد: ${formatCurrency(effectiveAmount)}) في تمام ${displayTime12}. المتبقي: ${formatCurrency(remainingAfter)} — ✓ تم تسميع السداد في الحساب`
              : `تم تسجيل سداد جزئي بقيمة ${formatCurrency(effectiveAmount)} في تمام ${displayTime12}. المتبقي: ${formatCurrency(remainingAfter)} — ✓ تم تسميع السداد في الحساب`,
            'info'
          );
        }
      }

      didComplete = true;
      handleClose();
    } finally {
      setIsSubmitting(false);
    }
    } finally {
      if (!didComplete) submitLockRef.current = false;
    }
  };

  if (!shouldRender || !client) return null;

  const classicBalances = {
    cash: Number(treasury?.drawerCash) || 0,
    vodafone_cash: Number(treasury?.vodafoneCash) || 0,
    instapay: Number(treasury?.instapay) || 0,
    bank: Number(treasury?.bankAccounts) || 0
  };

  const getMasterBalanceByProvider = (providerId) =>
    (instantBalanceAccounts || [])
      .filter(acc => acc.provider === providerId && acc.numberType === 'master')
      .reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);

  return (
    <dialog
      ref={dialogRef}
      onClick={handleDialogClick}
      aria-labelledby="client-payment-title"
      className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-2xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      {/* Header */}
      <div className={`p-5 text-white flex items-center justify-between transition-all ${
        isCreditor
          ? 'bg-gradient-to-r from-blue-600 via-blue-600 to-blue-700'
          : 'bg-gradient-to-r from-emerald-600 via-emerald-600 to-emerald-700'
      }`}>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-md">
            {isCreditor ? <HandCoins className="w-5 h-5 text-white" /> : <Wallet className="w-5 h-5 text-white" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 id="client-payment-title" className="text-base sm:text-lg font-bold">
                {isCreditor ? 'صرف مستحقات عميل دائن' : 'تسجيل سداد لحساب العميل'}
              </h2>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/20 font-black">
                {isCreditor ? 'دائن' : 'مدين'}
              </span>
            </div>
            <p className="text-xs text-white/85 mt-0.5">
              {isCreditor
                ? 'صرف رصيد مستحق للعميل من حسابات المحل'
                : 'تحصيل دفعة للمحل أو تحويلها لعميل آخر أو مورد'}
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

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
        {/* Client Balance Summary Box */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between">
          <div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-bold">العميل:</span>
            <strong className="text-base font-black text-slate-900 dark:text-white">{client.name}</strong>
          </div>

          <div className="text-left">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-bold">
              {isCreditor ? 'المستحق للعميل:' : 'المطلوب سداده:'}
            </span>
            <div className={`font-mono text-xl font-black ${
              isCreditor ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`} dir="ltr">
              {formatCurrency(currentBalance)}
            </div>
          </div>
        </div>

        {/* Input: Payment Amount */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            {isCreditor ? 'المبلغ المصروف للعميل (ج.م) *' : 'مبلغ السداد المستلم (ج.م) *'}
          </label>
          <div className="relative">
            <NumericInput
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="مثال: 10000"
              className="w-full pl-14 pr-4 py-3 text-lg font-black font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 select-none">
              ج.م
            </span>
          </div>

          {/* Live Calculation Strip for Vodafone Cash */}
          {isVodafoneCash && rawInputAmount > 0 && (
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs mt-2">
              <div className="flex items-center gap-1.5 text-rose-800 dark:text-rose-200">
                <Smartphone className="w-4 h-4 text-rose-600 shrink-0" />
                <span className="font-bold">الصافي (× 0.99):</span>
              </div>
              <div className="font-mono font-bold text-rose-900 dark:text-rose-100 flex items-center gap-1.5" dir="ltr">
                <span>{formatCurrency(rawInputAmount)} × 0.99 =</span>
                <span className="text-sm font-black text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-rose-200 dark:border-rose-800 shadow-2xs">
                  {formatCurrency(effectiveAmount)}
                </span>
              </div>
            </div>
          )}

          {/* Quick Selection Buttons */}
          {currentBalance > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <button
                type="button"
                onClick={() => setAmount(String(currentBalance))}
                className="btn-interactive px-2.5 py-1 text-xs font-bold rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
              >
                {isCreditor ? `كامل الرصيد (${formatCurrency(currentBalance)})` : `كامل المبلغ (${formatCurrency(currentBalance)})`}
              </button>

              {currentBalance > 200 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(Math.round(currentBalance / 2)))}
                  className="btn-interactive px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  نصف المبلغ ({formatCurrency(Math.round(currentBalance / 2))})
                </button>
              )}

              {['1000', '5000', '10000'].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(val)}
                  className="btn-interactive px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  {Number(val).toLocaleString('en-US')} ج.م
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Date and Time Fields */}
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

        {!isCreditor && (
          <CrossEntityDestinationPicker
            destination={paymentDestination}
            onChangeDestination={(next) => {
              setPaymentDestination(next);
              if (next === 'shop') {
                setSelectedPayToClientId('');
                setSelectedPayToSupplierId('');
              } else if (['vodafone_cash', 'obay', 'masary'].includes(paymentMethod)) {
                setPaymentMethod('cash');
                setSelectedInstantAccountId('');
              }
            }}
            title="جهة التسديد"
            shopLabel="تسديد للمحل"
            clientLabel="تسديد لعميل آخر"
            supplierLabel="تسديد لمورد"
            clients={clients}
            suppliers={suppliers}
            excludeClientId={client?.id}
            selectedClientId={selectedPayToClientId}
            onSelectClientId={setSelectedPayToClientId}
            selectedSupplierId={selectedPayToSupplierId}
            onSelectSupplierId={setSelectedPayToSupplierId}
            effectiveAmount={effectiveAmount}
            clientBannerText="الفلوس مش هتدخل الخزينة؛ العميل المسدد له هيبقى مدين بالمبلغ للمحل."
            supplierBannerText="الفلوس مش هتدخل الخزينة؛ سيتم تسديد المبلغ لحساب المورد المختار وتخفيض مستحقاته."
          />
        )}

        {/* Payment Method Selector (Always visible, including cross-entity settlements) */}
        <div className="space-y-2.5">
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
            طريقة الدفع
          </label>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(isCrossEntity ? CROSS_ENTITY_METHODS : CLASSIC_METHODS).map(({ key, label, Icon, badge, activeClass }) => {
              const active = paymentMethod === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectMethod(key)}
                  className={`p-2.5 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                    active
                      ? activeClass
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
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
                  {!isCrossEntity && (
                    <span className={`text-[10px] font-mono font-bold px-1.5 rounded-full ${
                      active ? 'bg-black/20 text-white' : 'text-slate-500 dark:text-slate-400 bg-slate-200/60 dark:bg-slate-700'
                    }`}>
                      {formatCurrency(classicBalances[key])}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* فوري / أوباي / مصاري (للسداد للمحل فقط) */}
          {!isCrossEntity && (
            <InstantMasterPicker
              paymentMethod={paymentMethod}
              onSelectMethod={(key, defaultId) => {
                setPaymentMethod(key);
                setSelectedInstantAccountId(defaultId || '');
              }}
              selectedAccountId={selectedInstantAccountId}
              onSelectAccountId={setSelectedInstantAccountId}
              accounts={instantBalanceAccounts}
              showMasterSelect={!isCrossEntity}
              showBalances={!isCrossEntity}
              selectLabel={
                isCreditor
                  ? `رقم ${instantProviderLabel} الماستر المحول منه:`
                  : `رقم ${instantProviderLabel} الماستر المستلم:`
              }
            />
          )}

          {/* Shop Line Selector for Vodafone Cash */}
          {!isCrossEntity && paymentMethod === 'vodafone_cash' && (
            <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                  <Store className="w-3.5 h-3.5 text-rose-600" />
                  <span>{isCreditor ? 'خط فودافون كاش المحول منه:' : 'خط فودافون كاش المستلم:'}</span>
                </label>
                <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                  {shopWallets?.length || 0} خط
                </span>
              </div>
              <select
                value={selectedShopWalletId}
                onChange={(e) => setSelectedShopWalletId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/50"
              >
                {(shopWallets || []).length === 0 && (
                  <option value="">-- لا توجد خطوط محل مسجلة --</option>
                )}
                {(shopWallets || []).map(w => {
                  const stats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                  return (
                    <option key={w.id} value={w.id}>
                      {w.label || 'خط المحل'} ({w.phoneNumber}) - رصيد: {formatCurrency(w.balance || 0)} | {isCreditor ? `سحب شهري: ${formatCurrency(stats.remainingLimit)}` : `متاح استقبال: ${formatCurrency(stats.remainingIncomingLimit)}`}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* InstaPay Account Selector */}
          {!isCrossEntity && paymentMethod === 'instapay' && (
            <div className="p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                  <span>{isCreditor ? 'حساب إنستاباي المحول منه:' : 'حساب إنستاباي المستلم:'}</span>
                </label>
                <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300">
                  {instapayAccounts?.length || 0} حساب
                </span>
              </div>
              <select
                value={selectedInstapayAccountId}
                onChange={(e) => setSelectedInstapayAccountId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {(instapayAccounts || []).map(acc => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountName}{acc.handle ? ` - (${acc.handle})` : ''} [المتاح: {formatCurrency(acc.balance || 0)}] {acc.isDefault ? '★ افتراضي' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Channel / Method Live Strip */}
          {isCrossEntity ? (
            <div className="p-3 rounded-2xl border bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="text-slate-700 dark:text-slate-300 font-bold">
                  طريقة الدفع: <b className="text-slate-900 dark:text-white">{getPaymentMethodLabel(paymentMethod)}</b> (تحويل مباشر خارج الخزينة)
                </span>
              </div>
              <span className="font-mono font-black text-amber-600 dark:text-amber-400" dir="ltr">
                {rawInputAmount > 0 ? formatCurrency(effectiveAmount) : '0 ج.م'}
              </span>
            </div>
          ) : (() => {
            const chName = isInstantMasterMethod
              ? `رصيد ${instantProviderLabel}`
              : paymentMethod === 'cash'
              ? 'كاش الدرج'
              : paymentMethod === 'vodafone_cash'
              ? 'فودافون كاش'
              : paymentMethod === 'instapay'
              ? 'إنستاباي'
              : 'الحسابات البنكية';
            const chBal = isInstantMasterMethod
              ? (selectedInstantAcc ? Number(selectedInstantAcc.balance) || 0 : getMasterBalanceByProvider(paymentMethod))
              : (classicBalances[paymentMethod] || 0);
            const isShort = isCreditor && rawInputAmount > chBal;

            return (
              <div className="space-y-1.5">
                <div className={`p-3 rounded-2xl border flex items-center justify-between text-xs ${
                  isCreditor
                    ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-900/40'
                    : 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-900/40'
                }`}>
                  <div className="flex items-center gap-2">
                    <Coins className={`w-4 h-4 shrink-0 ${isCreditor ? 'text-rose-600' : 'text-emerald-600'}`} />
                    <span className="text-slate-700 dark:text-slate-300">
                      {isCreditor ? (
                        <>خصم <b className="text-rose-600 font-mono font-black">{rawInputAmount > 0 ? formatCurrency(rawInputAmount) : '0 ج.م'}</b> من <b>{chName}</b></>
                      ) : (
                        <>إيداع <b className="text-emerald-600 font-mono font-black">{rawInputAmount > 0 ? formatCurrency(rawInputAmount) : '0 ج.م'}</b> في <b>{chName}</b></>
                      )}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] text-slate-400 block">{chName}</span>
                    <span className="text-xs font-mono font-black text-slate-800 dark:text-slate-200" dir="ltr">
                      {formatCurrency(chBal)}
                    </span>
                  </div>
                </div>

                {isShort && (
                  <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-[11px] font-bold text-amber-800 dark:text-amber-200 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>الرصيد المتاح في {chName} ({formatCurrency(chBal)}) أقل من المطلوب صرفه ({formatCurrency(rawInputAmount)}).</span>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات (اختياري)
          </label>
          <input
            type="text"
            placeholder={isCreditor ? 'مثال: صرف باليد، تحويل...' : 'مثال: استلمت باليد، تحويل...'}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
          />
        </div>

        {/* Live Calculation Summary Box */}
        {isValidAmount && (
          <div className="animate-in fade-in duration-200">
            {isCreditor ? (
              isPayingMore ? (
                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 space-y-1 text-xs text-rose-900 dark:text-rose-200">
                  <div className="flex items-center gap-2 text-rose-800 dark:text-rose-300 font-black">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>تجاوز الرصيد الدائن — سيتحول إلى مدين بمبلغ {formatCurrency(excess)}</span>
                  </div>
                </div>
              ) : isExactPayment ? (
                <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-800 flex items-center gap-2 text-xs text-blue-800 dark:text-blue-200 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>صرف كامل المستحقات وتصفير الحساب (عميل عادي)</span>
                </div>
              ) : (
                <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-300 dark:border-blue-800 flex items-center justify-between text-xs text-blue-900 dark:text-blue-200">
                  <span className="font-bold">المتبقي للعميل الدائن:</span>
                  <strong className="font-mono text-base font-black text-blue-800 dark:text-blue-200" dir="ltr">
                    {formatCurrency(remainingAfter)}
                  </strong>
                </div>
              )
            ) : isPayingMore ? (
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 space-y-1 text-xs text-emerald-900 dark:text-emerald-200">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-black">
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>فائض سداد — سيتحول إلى دائن بمبلغ {formatCurrency(excess)}</span>
                </div>
              </div>
            ) : isExactPayment ? (
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>سداد كامل المطلوب وتصفير الحساب (عميل عادي)</span>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200">
                <span className="font-bold">المتبقي على العميل بعد السداد:</span>
                <strong className="font-mono text-base font-black text-amber-800 dark:text-amber-200" dir="ltr">
                  {formatCurrency(remainingAfter)}
                </strong>
              </div>
            )}
          </div>
        )}

        {/* Validation Alerts */}
        {isCreditorInsufficient && (
          <div role="alert" className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200 flex items-start gap-2 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>الرصيد المتاح في {creditorSourceLabel} ({formatCurrency(creditorAvailableBalance)}) أقل من المبلغ المطلوب ({formatCurrency(rawInputAmount)}).</span>
          </div>
        )}

        {isCollectionReceiveOver && (
          <div role="alert" className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 flex items-start gap-2 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>تنبيه: خط ({selectedWalletObj?.label}) سيتجاوز 200,000 ج.م سيولة وسيتم حفظ العملية مع التنبيه.</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            className="btn-interactive px-4 py-2.5 text-xs font-bold rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
          >
            إلغاء
          </button>

          <button
            type="submit"
            disabled={!isValidAmount || isSubmitting || isShopWalletActionBlocked || (isPayToOtherClient && !selectedPayToClientId) || (isPayToSupplier && !selectedPayToSupplierId)}
            className={`btn-interactive flex items-center gap-1.5 px-6 py-2.5 text-xs font-bold rounded-xl text-white shadow-md transition-all ${
              !isValidAmount || isSubmitting || isShopWalletActionBlocked || (isPayToOtherClient && !selectedPayToClientId) || (isPayToSupplier && !selectedPayToSupplierId)
                ? 'opacity-50 cursor-not-allowed bg-slate-400 shadow-none'
                : isCreditor
                ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/30'
                : isPayToOtherClient
                ? 'bg-amber-600 hover:bg-amber-700 shadow-amber-600/30'
                : isPayToSupplier
                ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-600/30'
                : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30'
            }`}
          >
            {isCreditor ? <ArrowDownCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>
              {isCreditor
                ? 'تأكيد وصرف المبلغ'
                : isPayToOtherClient
                ? 'تأكيد التسديد لعميل آخر'
                : isPayToSupplier
                ? 'تأكيد التسديد للمورد'
                : 'تأكيد وتسجيل السداد'}
            </span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
