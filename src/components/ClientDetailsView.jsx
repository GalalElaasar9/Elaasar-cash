import React, { useState, useMemo, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import {
  formatCurrency,
  formatPhone,
  formatDateArabic,
  formatBusinessDayArabic,
  getTodayString,
  calculateWalletStats,
  calculateClientCycleTotals,
  buildWhatsAppUrl,
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  resolveWalletCarrier,
  isNameClientWalletType,
  resolveClientWalletRechargeNavigation,
  getPaginationItems
} from '../utils/formatters';
import {
  buildEntityDayShiftsAndUnshifted,
  buildClientSingleShiftWhatsApp,
  buildClientFullDayWhatsApp,
  getClientShiftOperations,
  auditClientShiftWhatsApp,
  auditClientFullDayWhatsApp
} from '../utils/entityDetails';
import { formatRerouteNotesText } from '../utils/rechargeReroute';
import { usePersistedEntityFilter } from '../hooks/usePersistedEntityFilter';
import DailyShiftButton from './DailyShiftButton';
import EntityShiftCard from './EntityShiftCard';
import MoveShiftDateModal from './MoveShiftDateModal';
import ActiveDaysFilterBar from './ActiveDaysFilterBar';
import EntitySwitcherPopover from './EntitySwitcherPopover';
import {
  ArrowRight,
  Users,
  Calendar,
  Wallet,
  Plus,
  MessageCircle,
  Copy,
  Check,
  Edit2,
  Smartphone,
  Percent,
  Layers,
  AlertCircle,
  X,
  Table,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Search,
  Trash2
} from 'lucide-react';

export default function ClientDetailsView({ clientId, onSelectClient, onBack }) {
  const {
    clients = [],
    transactions = [],
    instapayAccounts = [],
    instantBalanceAccounts = [],
    updateClient,
    setActiveModal,
    setModalData,
    showToast,
    askConfirm,
    startClientDailyShift,
    closeClientDailyShift,
    renameClientDailyShiftOrClosing,
    reopenClientDailyShift,
    moveClientClosedDailyShift,
    deleteClientDailyShift,
    deleteTransaction,
    hasPermission
  } = useCash();

  const canEdit = hasPermission ? hasPermission('allowEdit') : true;
  const canDelete = hasPermission ? hasPermission('allowDelete') : true;
  const canClientPayment = hasPermission ? hasPermission('allowClientPayment') : true;
  const canNewTransfer = hasPermission ? hasPermission('allowNewTransfer') : true;
  const canDailyShifts = hasPermission ? hasPermission('allowDailyShifts') : true;
  const canReopenAndMoveShifts = hasPermission ? hasPermission('allowReopenAndMoveShifts') : true;

  const client = useMemo(
    () => clients.find(c => c.id === clientId) || clients[0] || null,
    [clients, clientId]
  );

  const todayKey = getTodayString();
  const [selectedDayKey, setSelectedDayKey] = usePersistedEntityFilter(
    'elaasar_client_details_day_',
    client?.id,
    () => (client?.dailyShift?.isActive ? client.dailyShift.businessDate : todayKey)
  );
  const [copiedDay, setCopiedDay] = useState(false);
  const [isEditingWhatsapp, setIsEditingWhatsapp] = useState(false);
  const [whatsappInput, setWhatsappInput] = useState('');
  const [whatsappError, setWhatsappError] = useState('');
  const [walletsViewMode, setWalletsViewMode] = useState(() => {
    try {
      return localStorage.getItem('elaasar_client_details_wallets_view') || 'table';
    } catch {
      return 'table';
    }
  });
  const [walletPage, setWalletPage] = useState(1);
  const [walletSearchQuery, setWalletSearchQuery] = useState('');
  const [copiedWalletPhone, setCopiedWalletPhone] = useState('');
  const [moveShiftTarget, setMoveShiftTarget] = useState(null);

  useEffect(() => {
    if (!client) return;
    setWhatsappInput(client.whatsappPhone || '');
    setIsEditingWhatsapp(false);
    setWhatsappError('');
    setWalletPage(1);
    setWalletSearchQuery('');
  }, [client?.id]);

  // Compute live authoritative active-cycle balance for this client (consistent with ClientCard)
  const clientStatus = useMemo(() => {
    if (!client) return null;
    const wallets = client.wallets || [];
    const walletIds = new Set(wallets.map(w => w.id));
    const settledTs = client.settledAt ? new Date(client.settledAt).getTime() : 0;
    const clientType = client.clientType || localStorage.getItem(`elaasar_client_type_${client.id}`) || 'عادي';
    const excessCredit = Number(client.excessCredit) || 0;
    const excessDebt = Number(client.excessDebt) || 0;
    const hasExcessCredit = clientType === 'دائن' && excessCredit > 0;
    const hasExcessDebt = !hasExcessCredit && clientType === 'مدين' && excessDebt > 0;

    let cutoff = settledTs;
    if (hasExcessCredit && client.excessCreditDate) cutoff = new Date(client.excessCreditDate).getTime();
    else if (hasExcessDebt && client.excessDebtDate) cutoff = new Date(client.excessDebtDate).getTime();

    const lastPaymentIdx = transactions.findIndex(
      t => (t.clientId === client.id || t.customerId === client.id) && t.type === 'client_payment'
    );
    const isTxActive = (t) => {
      if (t.isSettled) return false;
      if (cutoff === 0) return true;
      if (new Date(t.date).getTime() > cutoff) return true;
      if (t.type === 'recharge' || t.type === 'limit_reset') {
        if (lastPaymentIdx !== -1 && transactions.indexOf(t) < lastPaymentIdx) return true;
        if (t.id && Number(t.id.replace('tx-rc-', '')) > cutoff) return true;
      }
      return false;
    };

    const commissionMode = client.commissionMode || localStorage.getItem(`elaasar_client_commission_mode_${client.id}`) || 'deduct';
    const commissionPercent = client.commissionPercent || localStorage.getItem(`elaasar_client_commission_${client.id}`) || '0.995';

    const activeRecharges = transactions.filter(
      t =>
        (walletIds.has(t.walletId) || (!t.isShopWallet && (t.customerId === client.id || t.clientId === client.id))) &&
        (t.type === 'recharge' || t.type === 'limit_reset') &&
        isTxActive(t)
    );
    const activePayments = transactions.filter(
      t => (t.clientId === client.id || t.customerId === client.id) && t.type === 'client_payment' && !t.isSettled && (cutoff === 0 || new Date(t.date).getTime() > cutoff)
    );
    const assignedDebts = transactions
      .filter(t => t.clientId === client.id && t.type === 'assigned_debt' && !t.isSettled && (cutoff === 0 || new Date(t.date).getTime() > cutoff))
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);

    const totals = calculateClientCycleTotals(activeRecharges, commissionMode, commissionPercent);
    const postRechargesAmt = activeRecharges.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const paidSum = activePayments.filter(t => !t.isCreditorPayout).reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const payoutSum = activePayments.filter(t => t.isCreditorPayout).reduce((s, t) => s + (Number(t.amount) || 0), 0);

    let remainingDebt = 0;
    let creditAmount = 0;
    let effectiveType = clientType;

    if (hasExcessDebt) {
      remainingDebt = Math.max(0, excessDebt + postRechargesAmt - paidSum);
      effectiveType = remainingDebt > 0 ? 'مدين' : 'عادي';
    } else if (hasExcessCredit) {
      const remCredit = excessCredit - postRechargesAmt - payoutSum + paidSum;
      if (remCredit > 0) {
        creditAmount = remCredit;
        effectiveType = 'دائن';
      } else {
        remainingDebt = Math.abs(remCredit);
        effectiveType = remainingDebt > 0 ? 'مدين' : 'عادي';
      }
    } else {
      const net = totals.finalAmount + assignedDebts - paidSum + payoutSum;
      if (net > 0) {
        remainingDebt = net;
        effectiveType = 'مدين';
      } else if (net < 0) {
        creditAmount = Math.abs(net);
        effectiveType = 'دائن';
      } else {
        effectiveType = 'عادي';
      }
    }

    return {
      commissionMode,
      commissionPercent,
      baseAmount: totals.baseAmount,
      finalAmount: totals.finalAmount,
      commissionAmount: totals.commissionAmount,
      paidAmount: paidSum,
      remainingDebt: Number(remainingDebt.toFixed(2)),
      creditAmount: Number(creditAmount.toFixed(2)),
      effectiveType,
      wallets
    };
  }, [client, transactions]);

  const { shiftCards, unshiftedItems, availableDayKeys } = useMemo(() => {
    if (!client || !clientStatus) {
      return { shiftCards: [], unshiftedItems: [], availableDayKeys: [] };
    }
    return buildEntityDayShiftsAndUnshifted({
      entity: client,
      transactions,
      dayKey: selectedDayKey,
      kind: 'client',
      commissionMode: clientStatus.commissionMode,
      commissionPercent: clientStatus.commissionPercent
    });
  }, [client, clientStatus, transactions, selectedDayKey]);

  const activeDailyShift = client?.dailyShift?.isActive ? client.dailyShift : null;

  const handleToggleShift = async () => {
    if (!client || !clientStatus) return;
    if (!activeDailyShift) {
      startClientDailyShift?.(client.id);
      return;
    }
    const openOps = getClientShiftOperations({
      client,
      transactions,
      activeShift: activeDailyShift,
      commissionMode: clientStatus.commissionMode,
      commissionPercent: clientStatus.commissionPercent
    });

    const confirmed = await askConfirm({
      title: `تقفيل ${activeDailyShift.title || 'يومية العميل'}: ${client.name}`,
      message: `سيتم غلق وحفظ هذه اليومية بتاريخ (${activeDailyShift.businessDateLabel}) بجميع تفاصيلها وحتى هذه اللحظة.`,
      details: `شحنات هذه اليومية: ${formatCurrency(openOps.netRechargesAmount)} (${openOps.rechargesCount} عملية) | السداد فيها: ${formatCurrency(openOps.paymentsAmount)} | المتبقي الحالي على العميل: ${formatCurrency(clientStatus.remainingDebt)}`,
      type: 'info',
      confirmText: 'تأكيد تقفيل اليومية',
      cancelText: 'تراجع'
    });

    if (confirmed) {
      closeClientDailyShift?.(client.id, {
        dayRechargesCount: openOps.rechargesCount,
        dayRechargesAmount: openOps.netRechargesAmount,
        dayRawRechargesAmount: openOps.rawRechargesAmount,
        dayPaymentsAmount: openOps.paymentsAmount,
        closingRemainingDebt: clientStatus.remainingDebt,
        closingCreditExcess: clientStatus.creditAmount
      });
    }
  };

  const handleRenameShift = (shiftCard, newTitle) => {
    if (!client) return false;
    return renameClientDailyShiftOrClosing?.(client.id, shiftCard.id, newTitle, shiftCard.isOpen);
  };

  const handleReopenShift = async (shiftCard) => {
    if (!client || !shiftCard || shiftCard.isOpen) return;
    if (activeDailyShift) {
      showToast(
        `يوجد "${activeDailyShift.title || 'يومية مفتوحة'}" حالياً للعميل — يرجى تقفيلها أولاً قبل فتح يومية أخرى`,
        'warning'
      );
      return;
    }
    const confirmed = await askConfirm({
      title: `إعادة فتح ${shiftCard.title || 'اليومية'}: ${client.name}`,
      message: `سيتم إعادة فتح يومية (${shiftCard.businessDateLabel}) لتتمكن من إضافة عمليات شحن أو سداد جديدة بداخلها ثم تقفيلها مرة أخرى.`,
      details: `العمليات الحالية في اليومية: ${shiftCard.rechargesCount || 0} شحنات — الإجمالي: ${formatCurrency(shiftCard.netRechargesAmount || 0)}`,
      type: 'info',
      confirmText: 'نعم، افتح اليومية للإضافة',
      cancelText: 'تراجع'
    });
    if (confirmed) {
      reopenClientDailyShift?.(client.id, shiftCard.id || shiftCard.shiftId);
    }
  };

  const handleDeleteShift = async (shiftCard) => {
    if (!shiftCard) return;
    const opsCount = (Array.isArray(shiftCard.items) ? shiftCard.items.length : 0) ||
      ((shiftCard.rechargesCount || 0) + (shiftCard.paymentsCount || 0));
    const netAmt = Number(shiftCard.netRechargesAmount) || 0;
    const paidAmt = Number(shiftCard.paymentsAmount) || 0;
    const detailsNote = opsCount > 0
      ? `تحتوي هذه اليومية على ${opsCount} عملية مسجلة (شحنات صافي: ${formatCurrency(netAmt)} — سداد: ${formatCurrency(paidAmt)}). عند التأكيد سيتم حذف اليومية وحذف وعكس جميع مبالغها بالكامل من حساب العميل والخزينة والمحافظ والموردين المرتبطين.`
      : 'هذه اليومية فارغة ولا تحتوي على أي عمليات أو مبالغ مسجلة.';
    const confirmed = await askConfirm({
      title: `حذف ${shiftCard.title || 'اليومية'} وجميع مبالغها`,
      message: `هل تريد بالتأكيد حذف "${shiftCard.title}" (${shiftCard.businessDateLabel || shiftCard.businessDate || ''}) للعميل "${client.name}"؟`,
      details: detailsNote,
      type: 'danger',
      confirmText: 'حذف اليومية ومبالغها',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      deleteClientDailyShift?.(
        client.id,
        shiftCard.isOpen ? shiftCard.shiftId : (shiftCard.id || shiftCard.shiftId),
        Boolean(shiftCard.isOpen)
      );
    }
  };

  const handleOpenQuickRecharge = () => {
    if (!client || !clientStatus?.wallets?.[0]) return;
    const nav = resolveClientWalletRechargeNavigation(clientStatus.wallets[0], client, {
      instapayAccounts,
      instantBalanceAccounts
    });
    setModalData(nav.modalData);
    setActiveModal(nav.modalName);
  };

  const handleOpenQuickPayment = () => {
    if (!client || !clientStatus) return;
    const isCred = clientStatus.effectiveType === 'دائن';
    setModalData({
      client,
      currentDebt: isCred ? clientStatus.creditAmount : clientStatus.remainingDebt,
      creditAmount: clientStatus.creditAmount,
      currentPaid: clientStatus.paidAmount,
      clientType: clientStatus.effectiveType,
      isCreditor: isCred
    });
    setActiveModal('clientPayment');
  };

  const targetWhatsAppPhone = client?.whatsappPhone || client?.wallets?.[0]?.phoneNumber || '';

  const handleDeleteOperation = async (item, shiftCard = null) => {
    if (!item?.id || !deleteTransaction) return;
    const kindLabel =
      item.kind === 'recharge'
        ? 'شحن رصيد'
        : item.kind === 'payout'
        ? 'صرف دائن'
        : item.kind === 'assigned_debt'
        ? 'تحويل دين'
        : 'سداد';
    const amtText = formatCurrency(item.rawAmount ?? item.amount ?? 0);
    const shiftNote = shiftCard && !shiftCard.isOpen
      ? `داخل ${shiftCard.title} (المغلقة) — سيتم تعديل إجمالي الشحن والسداد والرصيد عند الغلق تلقائياً.`
      : 'سيتم حذف هذه العملية وعكس أثرها المالي على حساب العميل واليومية والخزينة/المحافظ المرتبطة تلقائياً.';
    const confirmed = await askConfirm({
      title: `حذف عملية ${kindLabel}`,
      message: `هل تريد بالتأكيد حذف عملية "${kindLabel}" بقيمة (${amtText})${item.phone ? ` للخط (${formatPhone(item.phone)})` : ''}؟`,
      details: shiftNote,
      type: 'danger',
      confirmText: 'حذف العملية وتعديل الحسابات',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      deleteTransaction(item.id);
    }
  };

  const handleSendShiftWhatsApp = async (shiftCard) => {
    if (!client || !clientStatus) return;
    if (!targetWhatsAppPhone) {
      showToast('يرجى إضافة رقم واتساب أو رقم محفظة للعميل أولاً', 'warning');
      return;
    }
    const audit = auditClientShiftWhatsApp({ shiftCard, clientWallets: client.wallets });
    let targetCard = audit.verifiedShiftCard || shiftCard;
    if (!audit.isValid) {
      const foreignText = audit.extraneousPhones.length > 0
        ? `أرقام غير موجودة في هذه اليومية: ${audit.extraneousPhones.join('، ')}`
        : 'عدم تطابق مجموع العمليات مع أرقام اليومية';
      const confirmed = await askConfirm({
        title: `⚠️ تنبيه: التحقق من أرقام ${shiftCard.title}`,
        message: `تم اكتشاف رقم أو عملية غير تابعة لأرقام هذه اليومية قبل الإرسال (${foreignText}).`,
        details: `المجموع قبل الاستبعاد: ${formatCurrency(audit.expectedRawTotal)} | المجموع الصحيح لأرقام اليومية فقط: ${formatCurrency(audit.verifiedRawTotal)}`,
        type: 'danger',
        confirmText: 'إرسال أرقام اليومية الصحيحة فقط',
        cancelText: 'إلغاء للمراجعة'
      });
      if (!confirmed) return;
    }
    const text = buildClientSingleShiftWhatsApp({
      clientName: client.name,
      shiftCard: targetCard,
      currentRemainingDebt: clientStatus.remainingDebt,
      currentCreditExcess: clientStatus.creditAmount
    });
    window.open(buildWhatsAppUrl(targetWhatsAppPhone, text), '_blank');
    showToast(`جاري إرسال تفاصيل ${shiftCard.title} إلى ${client.name}`);
  };

  const handleCopyShiftWhatsApp = async (shiftCard) => {
    if (!client || !clientStatus) return;
    const audit = auditClientShiftWhatsApp({ shiftCard, clientWallets: client.wallets });
    const targetCard = audit.verifiedShiftCard || shiftCard;
    if (!audit.isValid) {
      const foreignText = audit.extraneousPhones.length > 0
        ? `أرقام غير موجودة في هذه اليومية: ${audit.extraneousPhones.join('، ')}`
        : 'عدم تطابق مجموع العمليات مع أرقام اليومية';
      const confirmed = await askConfirm({
        title: `⚠️ تنبيه: تم اكتشاف خطأ في أرقام ${shiftCard.title}`,
        message: `يوجد رقم غير موجود في أرقام هذه اليومية (${foreignText}) وقد يؤثر على المجموع النهائي!`,
        details: `المجموع المسجل: ${formatCurrency(audit.expectedRawTotal)} | مجموع أرقام اليومية الصحيحة فقط: ${formatCurrency(audit.verifiedRawTotal)}`,
        type: 'danger',
        confirmText: 'نسخ أرقام اليومية الصحيحة فقط',
        cancelText: 'إلغاء للمراجعة'
      });
      if (!confirmed) return;
    }
    const text = buildClientSingleShiftWhatsApp({
      clientName: client.name,
      shiftCard: targetCard,
      currentRemainingDebt: clientStatus.remainingDebt,
      currentCreditExcess: clientStatus.creditAmount
    });
    navigator.clipboard.writeText(text);
    showToast(`تم التحقق من أرقام وترتيب ${shiftCard.title} ونسخ الرسالة بنجاح`);
  };

  const fullDayAudit = useMemo(() => {
    if (!client) return { isValid: true, issues: [], verifiedShiftCards: shiftCards };
    return auditClientFullDayWhatsApp({ shiftCards, clientWallets: client.wallets });
  }, [client, shiftCards]);

  const fullDayWhatsAppText = useMemo(() => {
    if (!client || !clientStatus) return '';
    return buildClientFullDayWhatsApp({
      clientName: client.name,
      dayKey: selectedDayKey,
      dayLabel: selectedDayKey === 'all' ? 'كل الأيام' : formatBusinessDayArabic(selectedDayKey),
      shiftCards: fullDayAudit.verifiedShiftCards,
      unshiftedItems,
      currentRemainingDebt: clientStatus.remainingDebt,
      currentCreditExcess: clientStatus.creditAmount
    });
  }, [client, clientStatus, selectedDayKey, fullDayAudit.verifiedShiftCards, unshiftedItems]);

  const handleSendFullDayWhatsApp = async () => {
    if (!client) return;
    if (!targetWhatsAppPhone) {
      showToast('يرجى إضافة رقم واتساب أو رقم محفظة للعميل أولاً', 'warning');
      return;
    }
    if (!fullDayAudit.isValid) {
      const issuesSummary = fullDayAudit.issues
        .map(iss => `${iss.shiftTitle}: (${iss.extraneousPhones.join('، ') || 'عدم تطابق المجموع'})`)
        .join(' | ');
      const confirmed = await askConfirm({
        title: '⚠️ تنبيه: يوجد رقم غير موجود في يومية التقرير',
        message: `تم اكتشاف رقم خارج أرقام اليومية: ${issuesSummary}.`,
        details: 'سيتم استبعاد أي رقم غير مسجل داخل اليومية من الفاتورة عند الإرسال.',
        type: 'danger',
        confirmText: 'إرسال الأرقام الصحيحة فقط',
        cancelText: 'إلغاء للمراجعة'
      });
      if (!confirmed) return;
    }
    window.open(buildWhatsAppUrl(targetWhatsAppPhone, fullDayWhatsAppText), '_blank');
    showToast(`جاري إرسال تقرير اليوم بالكامل إلى ${client.name}`);
  };

  const handleCopyFullDay = async () => {
    if (!fullDayAudit.isValid) {
      const issuesSummary = fullDayAudit.issues
        .map(iss => `${iss.shiftTitle}: (${iss.extraneousPhones.join('، ') || 'عدم تطابق المجموع'})`)
        .join(' | ');
      const confirmed = await askConfirm({
        title: '⚠️ تنبيه: يوجد رقم غير موجود في يومية التقرير',
        message: `تم اكتشاف رقم غير تابع لأرقام اليومية قبل النسخ: ${issuesSummary}.`,
        details: 'تم تنقيح الرسالة لتشمل فقط الأرقام المسجلة فعلياً داخل كل يومية وبترتيبها.',
        type: 'danger',
        confirmText: 'نسخ التقرير المنقّح بالترتيب الصحيح',
        cancelText: 'إلغاء للمراجعة'
      });
      if (!confirmed) return;
    }
    navigator.clipboard.writeText(fullDayWhatsAppText);
    setCopiedDay(true);
    showToast('تم التحقق من أرقام اليوميات ونسخ التقرير بالترتيب الصحيح');
    setTimeout(() => setCopiedDay(false), 2000);
  };

  const handleSaveWhatsapp = () => {
    if (!client) return;
    const trimmed = whatsappInput.trim();
    if (!trimmed) {
      updateClient(client.id, { whatsappPhone: '' });
      setIsEditingWhatsapp(false);
      setWhatsappError('');
      showToast('تم مسح رقم الواتساب');
      return;
    }
    const clean = cleanEgyptianPhone(trimmed);
    if (!isValidEgyptianPhone(clean)) {
      setWhatsappError(getEgyptianPhoneError(clean) || 'رقم مصري غير صحيح');
      return;
    }
    updateClient(client.id, { whatsappPhone: clean });
    setIsEditingWhatsapp(false);
    setWhatsappError('');
    showToast(`تم حفظ رقم الواتساب: ${clean}`);
  };

  const handleToggleWalletsViewMode = (mode) => {
    setWalletsViewMode(mode);
    setWalletPage(1);
    try {
      localStorage.setItem('elaasar_client_details_wallets_view', mode);
    } catch {}
  };

  const handleCopyWalletPhone = (phone) => {
    if (!phone) return;
    navigator.clipboard.writeText(phone);
    setCopiedWalletPhone(phone);
    showToast('تم نسخ رقم المحفظة');
    setTimeout(() => setCopiedWalletPhone(''), 1800);
  };

  const walletsPerPage = walletsViewMode === 'table' ? 5 : 6;
  const filteredWallets = useMemo(() => {
    const all = clientStatus?.wallets || [];
    const q = walletSearchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((w) => {
      const phone = String(w.phoneNumber || '').toLowerCase();
      const label = String(w.label || '').toLowerCase();
      const carrier = (resolveWalletCarrier(w) || getEgyptianCarrier(w.phoneNumber))?.name?.toLowerCase() || '';
      return phone.includes(q) || label.includes(q) || carrier.includes(q);
    });
  }, [clientStatus?.wallets, walletSearchQuery]);

  const totalWalletPages = Math.max(1, Math.ceil(filteredWallets.length / walletsPerPage));
  const safeWalletPage = Math.min(Math.max(1, walletPage), totalWalletPages);
  const paginatedWallets = useMemo(() => {
    const start = (safeWalletPage - 1) * walletsPerPage;
    return filteredWallets.slice(start, start + walletsPerPage);
  }, [filteredWallets, safeWalletPage, walletsPerPage]);

  if (!client || !clientStatus) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 space-y-3">
        <AlertCircle className="w-10 h-10 text-slate-400 mx-auto" />
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">لم يتم العثور على العميل المحدد.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black"
        >
          العودة لدليل العملاء
        </button>
      </div>
    );
  }

  return (
    <section className="w-full max-w-full overflow-x-hidden space-y-4 sm:space-y-5 animate-view-fade">
      {/* Top Bar: Back + Client Switcher */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBack}
              className="btn-interactive inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-black border border-slate-200 dark:border-slate-700 shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة لدليل العملاء</span>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-red-600 to-rose-600 text-white font-black flex items-center justify-center shadow-sm shrink-0">
                {client.name?.charAt(0) || 'ع'}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-xl font-black text-slate-900 dark:text-white break-words">
                    تفاصيل العميل: {client.name}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black border ${
                      clientStatus.effectiveType === 'دائن'
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : clientStatus.effectiveType === 'مدين'
                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {clientStatus.effectiveType}
                  </span>
                  {canDailyShifts && (
                    <DailyShiftButton entity={client} labelPrefix="يومية العميل" onToggle={handleToggleShift} />
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Percent className="w-3 h-3 text-blue-500" />
                    <span>
                      {clientStatus.commissionMode === 'add' ? 'إضافة' : 'خصم'} × {clientStatus.commissionPercent}
                    </span>
                  </span>
                  <span>•</span>
                  <span>{clientStatus.wallets.length} محافظ مسجلة</span>
                  <span>•</span>
                  {isEditingWhatsapp ? (
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="tel"
                        dir="ltr"
                        value={whatsappInput}
                        onChange={(e) => setWhatsappInput(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="px-2 py-0.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-emerald-400 rounded-lg w-32"
                      />
                      <button type="button" onClick={handleSaveWhatsapp} className="text-emerald-600 p-0.5">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingWhatsapp(false);
                          setWhatsappError('');
                        }}
                        className="text-slate-400 p-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      {whatsappError && <span className="text-rose-600 text-[10px] font-bold">{whatsappError}</span>}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                      <MessageCircle className="w-3 h-3" />
                      <span dir={targetWhatsAppPhone ? 'ltr' : undefined}>
                        {targetWhatsAppPhone ? formatPhone(targetWhatsAppPhone) : 'بدون رقم واتساب'}
                      </span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setWhatsappInput(client.whatsappPhone || '');
                            setIsEditingWhatsapp(true);
                          }}
                          className="text-slate-400 hover:text-emerald-600 p-0.5"
                          title="تعديل رقم الواتساب"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 shrink-0">
            <EntitySwitcherPopover
              items={clients}
              selectedId={client.id}
              onSelect={(id) => onSelectClient?.(id)}
              kind="client"
              accent="indigo"
            />

            {canClientPayment && (
              <button
                type="button"
                onClick={handleOpenQuickPayment}
                className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>تسجيل سداد</span>
              </button>
            )}

            {canNewTransfer && clientStatus.wallets[0] && (
              <button
                type="button"
                onClick={handleOpenQuickRecharge}
                className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>شحن رصيد</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Status KPI Summary */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-3">
          <div className="min-w-0 p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60">
            <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 block">شحن الدورة الحالية</span>
            <span className="font-mono font-black text-sm sm:text-lg text-blue-900 dark:text-white block break-words" dir="ltr">
              {formatCurrency(clientStatus.baseAmount)}
            </span>
            <span className="block text-[10px] text-blue-600 dark:text-blue-400 font-bold break-words" dir="ltr">
              بعد العمولة: {formatCurrency(clientStatus.finalAmount)}
            </span>
          </div>

          <div className="min-w-0 p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block">المسدد في الدورة</span>
            <span className="font-mono font-black text-sm sm:text-lg text-emerald-700 dark:text-emerald-300 block break-words" dir="ltr">
              {formatCurrency(clientStatus.paidAmount)}
            </span>
          </div>

          <div className="min-w-0 p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60">
            <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 block">
              {clientStatus.creditAmount > 0 ? 'رصيد دائن للعميل' : 'المتبقي المطلوب (الآجل)'}
            </span>
            <span className="font-mono font-black text-sm sm:text-lg text-rose-700 dark:text-rose-300 block break-words" dir="ltr">
              {clientStatus.creditAmount > 0
                ? `+${formatCurrency(clientStatus.creditAmount)}`
                : formatCurrency(clientStatus.remainingDebt)}
            </span>
          </div>

          <div className="min-w-0 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">اليوميات المحفوظة</span>
            <span className="font-mono font-black text-sm sm:text-lg text-slate-900 dark:text-white block">
              {(client.dailyClosings || []).length} يومية مغلقة
            </span>
            {activeDailyShift && (
              <span className="block text-[10px] font-black text-emerald-600 dark:text-emerald-400 truncate">
                + يومية مفتوحة حالياً
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Day Controller & Full-Day WhatsApp Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-800 dark:text-white">
              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>التحكم في العرض حسب اليوم:</span>
            </span>

            <input
              type="date"
              value={selectedDayKey === 'all' ? '' : selectedDayKey}
              onChange={(e) => setSelectedDayKey(e.target.value || 'all')}
              className="w-full sm:w-auto px-2.5 py-1.5 text-xs font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />

            <button
              type="button"
              onClick={() => setSelectedDayKey(todayKey)}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-xl text-xs font-black transition-all truncate max-w-full sm:max-w-none ${
                selectedDayKey === todayKey
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
              title={`اليوم (${formatDateArabic(new Date())})`}
            >
              اليوم ({formatDateArabic(new Date())})
            </button>

            <button
              type="button"
              onClick={() => setSelectedDayKey('all')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-xl text-xs font-black transition-all whitespace-nowrap ${
                selectedDayKey === 'all'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              كل الأيام
            </button>
          </div>

          <div className="w-full lg:w-auto flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSendFullDayWhatsApp}
              className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>إرسال تفاصيل اليوم بالكامل واتساب ({shiftCards.length} يومية)</span>
            </button>
            <button
              type="button"
              onClick={handleCopyFullDay}
              className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-black whitespace-nowrap"
            >
              {copiedDay ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>نسخ التقرير الكامل</span>
            </button>
          </div>
        </div>

        {/* Quick Pills + Searchable Popover for Active Days */}
        <ActiveDaysFilterBar
          availableDayKeys={availableDayKeys}
          selectedDayKey={selectedDayKey}
          onSelectDay={setSelectedDayKey}
        />
      </div>

      {/* Shifts Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <span>
              اليوميات المسجلة ({selectedDayKey === 'all' ? 'كل الأيام' : formatBusinessDayArabic(selectedDayKey)})
            </span>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
              {shiftCards.length}
            </span>
          </h3>
        </div>

        {shiftCards.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 text-center border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
            <p className="text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
              لا توجد يوميات مفتوحة أو مغلقة في هذا التاريخ للعميل &quot;{client.name}&quot;.
            </p>
            {!activeDailyShift && canDailyShifts && (
              <button
                type="button"
                onClick={() => startClientDailyShift?.(client.id)}
                className="btn-interactive inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
              >
                <span>بدء يومية جديدة الآن</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {shiftCards.map((sc) => (
              <EntityShiftCard
                key={sc.id}
                shiftCard={sc}
                kind="client"
                onRenameShift={canDailyShifts ? handleRenameShift : undefined}
                onCloseOpenShift={sc.isOpen && canDailyShifts ? handleToggleShift : undefined}
                onReopenShift={!sc.isOpen && canReopenAndMoveShifts ? handleReopenShift : undefined}
                onMoveShift={!sc.isOpen && canReopenAndMoveShifts ? (card) => setMoveShiftTarget(card) : undefined}
                onQuickAddRecharge={sc.isOpen && canNewTransfer && clientStatus.wallets[0] ? handleOpenQuickRecharge : undefined}
                onQuickAddPayment={sc.isOpen && canClientPayment ? handleOpenQuickPayment : undefined}
                onSendWhatsApp={handleSendShiftWhatsApp}
                onCopyWhatsApp={handleCopyShiftWhatsApp}
                onDeleteShift={canDelete ? handleDeleteShift : undefined}
                onDeleteItem={canDelete ? handleDeleteOperation : undefined}
              />
            ))}
          </div>
        )}
      </div>

      {/* Unshifted Operations on Selected Day (if any happened outside open/closed shifts) */}
      {unshiftedItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h4 className="text-xs sm:text-sm font-black text-slate-800 dark:text-white">
              عمليات إضافية في نفس الفترة (خارج اليوميات المغلقة/المفتوحة) — {unshiftedItems.length} عملية
            </h4>
          </div>
          <div className="overflow-auto max-h-[420px] w-full">
            <table className="w-full min-w-[640px] text-right border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3 w-10 text-center whitespace-nowrap">#</th>
                  <th className="py-2 px-3 whitespace-nowrap">التاريخ / الوقت</th>
                  <th className="py-2 px-3 whitespace-nowrap">النوع</th>
                  <th className="py-2 px-3 whitespace-nowrap">الرقم</th>
                  <th className="py-2 px-3 whitespace-nowrap">المبلغ</th>
                  <th className="py-2 px-3">الملاحظات</th>
                  {canDelete && (
                    <th className="py-2 px-3 w-12 text-center whitespace-nowrap">حذف</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {unshiftedItems.map((it, idx) => (
                  <tr key={it.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 text-center font-mono text-slate-400 whitespace-nowrap">{idx + 1}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDateArabic(it.date)} • {it.time}
                    </td>
                    <td className="py-2 px-3 font-bold whitespace-nowrap">
                      {it.kind === 'recharge' ? 'شحن رصيد' : it.kind === 'payout' ? 'صرف دائن' : 'سداد'}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold whitespace-nowrap" dir="ltr">
                      {it.phone ? formatPhone(it.phone) : '—'}
                    </td>
                    <td className="py-2 px-3 font-mono font-black text-blue-600 dark:text-blue-400 whitespace-nowrap" dir="ltr">
                      {formatCurrency(it.rawAmount ?? it.amount)}
                    </td>
                    <td className="py-2 px-3 text-slate-500 max-w-xs break-words">
                      {formatRerouteNotesText(it.notes, it.rerouteNote) || '—'}
                    </td>
                    {canDelete && (
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        {it.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteOperation(it, null)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors inline-flex items-center justify-center"
                            title="حذف العملية وعكس أثرها من الحسابات"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : null}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Client Registered Wallets Overview (Priority: Table View + Cards View + Pagination) */}
      {clientStatus.wallets.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <h3 className="text-xs sm:text-sm font-black text-slate-800 dark:text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-red-600" />
              <span>محافظ وخطوط العميل المسجلة ({clientStatus.wallets.length})</span>
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              {clientStatus.wallets.length > 3 && (
                <div className="relative flex-1 sm:flex-initial">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={walletSearchQuery}
                    onChange={(e) => {
                      setWalletSearchQuery(e.target.value);
                      setWalletPage(1);
                    }}
                    placeholder="بحث بالرقم أو المسمى..."
                    className="w-full sm:w-48 pr-8 pl-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-red-500/30"
                  />
                </div>
              )}

              <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl border border-slate-200/80 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => handleToggleWalletsViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black transition-all ${
                    walletsViewMode === 'table'
                      ? 'bg-white dark:bg-slate-700 text-red-600 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                  title="عرض كجدول (الافتراضي)"
                >
                  <Table className="w-3.5 h-3.5" />
                  <span>جدول</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleWalletsViewMode('grid')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black transition-all ${
                    walletsViewMode === 'grid'
                      ? 'bg-white dark:bg-slate-700 text-red-600 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                  title="عرض ككروت"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>كروت</span>
                </button>
              </div>
            </div>
          </div>

          {filteredWallets.length === 0 ? (
            <div className="py-8 text-center text-xs font-bold text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
              لا توجد محافظ مطابقة لنتيجة البحث &quot;{walletSearchQuery}&quot;.
            </div>
          ) : walletsViewMode === 'table' ? (
            /* Responsive Overflow-Auto Table View */
            <div className="overflow-auto max-h-[420px] w-full rounded-xl border border-slate-200/90 dark:border-slate-700/80">
              <table className="w-full min-w-[680px] text-right border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-100/95 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[11px] font-black border-b border-slate-200/80 dark:border-slate-700">
                    <th className="py-2.5 px-3 text-center w-12 whitespace-nowrap">#</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">رقم المحفظة والشبكة</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">المسمى</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">شحن اليوم (حد 60,000 ج.م)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">الشهر / متبقي الليميت الشهري</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {paginatedWallets.map((w, idx) => {
                    const st = calculateWalletStats(w, transactions);
                    const carrier = resolveWalletCarrier(w) || getEgyptianCarrier(w.phoneNumber);
                    const isNameAcc = isNameClientWalletType(w.walletType);
                    const hasLim = st.hasLimit !== false;
                    const rowNum = (safeWalletPage - 1) * walletsPerPage + idx + 1;
                    const monthlyPct = hasLim && st.clientMonthlyLimit > 0 ? Math.min(100, (st.totalRecharges / st.clientMonthlyLimit) * 100) : 0;
                    return (
                      <tr key={w.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-400 whitespace-nowrap">
                          {rowNum}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className={`${isNameAcc ? '' : 'font-mono'} font-black text-sm text-slate-900 dark:text-white`} dir={isNameAcc ? 'rtl' : 'ltr'}>
                              {formatPhone(w.phoneNumber)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyWalletPhone(w.phoneNumber)}
                              className="p-1 rounded text-slate-400 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                              title="نسخ الرقم"
                            >
                              {copiedWalletPhone === w.phoneNumber ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {carrier && (
                              <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/40">
                                {carrier.name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {w.label || 'محفظة العميل'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono font-black text-slate-800 dark:text-slate-200">
                            {formatCurrency(st.todayRecharges)}
                            {hasLim && <span className="text-[10px] text-slate-400 font-normal mr-1">/ 60,000 ج.م</span>}
                          </div>
                          {hasLim ? (
                            <div
                              className={`text-[10px] font-mono ${
                                st.isClientDailyOver
                                  ? 'text-amber-600 dark:text-amber-400 font-bold'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {st.isClientDailyOver
                                ? `تجاوز (+${formatCurrency(st.clientDailyOverAmount)})`
                                : `باقي اليوم: ${formatCurrency(st.remainingClientDaily)}`}
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-400">بدون ليميت</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 min-w-[200px]">
                          {hasLim ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono font-black text-slate-800 dark:text-slate-200">
                                  {formatCurrency(st.totalRecharges)}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {monthlyPct.toFixed(0)}%
                                </span>
                              </div>
                              <div className="w-full bg-slate-200 dark:bg-slate-700 h-1.5 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    st.isClientMonthlyOver ? 'bg-amber-500' : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${monthlyPct}%` }}
                                />
                              </div>
                              <div className="flex items-center justify-between text-[10px] gap-2 whitespace-nowrap">
                                <span className="text-slate-400">الليميت: {formatCurrency(st.clientMonthlyLimit)}</span>
                                <span
                                  className={`font-black ${
                                    st.isClientMonthlyOver
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                >
                                  {st.isClientMonthlyOver
                                    ? `تجاوز: +${formatCurrency(st.clientMonthlyOverAmount)}`
                                    : `متبقي: ${formatCurrency(st.remainingClientMonthly)}`}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <div className="font-mono font-black text-slate-800 dark:text-slate-200">
                                {formatCurrency(st.totalRecharges)}
                              </div>
                              <div className="text-[10px] text-slate-400">بدون ليميت شهري</div>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            /* Cards View */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {paginatedWallets.map((w, idx) => {
                const st = calculateWalletStats(w, transactions);
                const carrier = resolveWalletCarrier(w) || getEgyptianCarrier(w.phoneNumber);
                const isNameAcc = isNameClientWalletType(w.walletType);
                const hasLim = st.hasLimit !== false;
                const cardNum = (safeWalletPage - 1) * walletsPerPage + idx + 1;
                return (
                  <div
                    key={w.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-900 dark:bg-slate-700 text-white text-[10px] font-mono font-black shrink-0">
                          {isNameAcc ? `حساب ${cardNum}` : `رقم ${cardNum}`}
                        </span>
                        <span className={`${isNameAcc ? '' : 'font-mono'} font-black text-slate-900 dark:text-white`} dir={isNameAcc ? 'rtl' : 'ltr'}>
                          {formatPhone(w.phoneNumber)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyWalletPhone(w.phoneNumber)}
                          className="p-1 rounded text-slate-400 hover:text-emerald-600 transition-colors"
                          title="نسخ"
                        >
                          {copiedWalletPhone === w.phoneNumber ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-400 font-bold mt-0.5">
                        {carrier?.name || w.label || 'محفظة'} • اليوم: {formatCurrency(st.todayRecharges)} • الشهر: {formatCurrency(st.totalRecharges)}
                      </div>
                    </div>
                    <div className="text-left">
                      {hasLim ? (
                        <>
                          <span className="text-[10px] text-slate-400 block">
                            {st.isClientMonthlyOver ? 'تجاوز الليميت الشهري' : 'متبقي الليميت الشهري'}
                          </span>
                          <span
                            className={`font-mono font-black ${
                              st.isClientMonthlyOver
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                            dir="ltr"
                          >
                            {st.isClientMonthlyOver
                              ? `+${formatCurrency(st.clientMonthlyOverAmount)}`
                              : formatCurrency(st.remainingClientMonthly)}
                          </span>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            باقي اليوم: {formatCurrency(st.remainingClientDaily)}
                          </span>
                        </>
                      ) : (
                        <span className="text-[10px] font-bold text-slate-400 block">بدون ليميت</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Bar */}
          {filteredWallets.length > 0 && (
            <div className="bg-slate-50/80 dark:bg-slate-800/40 rounded-xl p-2.5 sm:p-3 border border-slate-200/80 dark:border-slate-700/70 flex flex-col sm:flex-row items-center justify-between gap-2.5">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 text-center sm:text-right">
                <span>عرض من </span>
                <strong className="text-slate-900 dark:text-white font-mono">
                  {(safeWalletPage - 1) * walletsPerPage + 1}
                </strong>
                <span> إلى </span>
                <strong className="text-slate-900 dark:text-white font-mono">
                  {Math.min(filteredWallets.length, safeWalletPage * walletsPerPage)}
                </strong>
                <span> من إجمالي </span>
                <strong className="text-red-600 dark:text-red-400 font-mono">
                  {filteredWallets.length}
                </strong>
                <span> {filteredWallets.length === 1 ? 'محفظة' : 'محفظة/خط'}</span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWalletPage(prev => Math.max(1, prev - 1))}
                  disabled={safeWalletPage <= 1}
                  className="btn-interactive flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-xs"
                  title="الصفحة السابقة"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span>السابق</span>
                </button>

                <div className="flex flex-wrap items-center justify-center gap-1">
                  {getPaginationItems(safeWalletPage, totalWalletPages, 8).map((item) => {
                    if (typeof item === 'string') {
                      return (
                        <span key={item} className="px-1 text-xs font-black text-slate-400 select-none">
                          ...
                        </span>
                      );
                    }
                    const isActive = item === safeWalletPage;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setWalletPage(item)}
                        className={`btn-interactive w-7 h-7 sm:w-8 sm:h-8 rounded-xl font-bold font-mono text-xs flex items-center justify-center transition-all ${
                          isActive
                            ? 'bg-gradient-to-r from-red-600 to-rose-600 text-white shadow-xs shadow-red-600/30'
                            : 'bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setWalletPage(prev => Math.min(totalWalletPages, prev + 1))}
                  disabled={safeWalletPage >= totalWalletPages}
                  className="btn-interactive flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-xs"
                  title="الصفحة التالية"
                >
                  <span>التالي</span>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      <MoveShiftDateModal
        isOpen={Boolean(moveShiftTarget)}
        onClose={() => setMoveShiftTarget(null)}
        kind="client"
        shiftTitle={moveShiftTarget?.title || 'اليومية'}
        entityName={client?.name || ''}
        currentBusinessDate={moveShiftTarget?.businessDate || ''}
        currentBusinessDateLabel={moveShiftTarget?.businessDateLabel || ''}
        detailsText={
          moveShiftTarget
            ? `شحنات هذه اليومية: ${formatCurrency(moveShiftTarget.netRechargesAmount || 0)} (${moveShiftTarget.rechargesCount || 0} عملية) | السداد: ${formatCurrency(moveShiftTarget.paymentsAmount || 0)}`
            : ''
        }
        onConfirm={(targetDateKey) => {
          if (!moveShiftTarget || !client) return false;
          const moved = moveClientClosedDailyShift?.(
            client.id,
            moveShiftTarget.id || moveShiftTarget.shiftId,
            targetDateKey
          );
          if (moved && selectedDayKey !== 'all') {
            setSelectedDayKey(targetDateKey);
          }
          return Boolean(moved);
        }}
      />
    </section>
  );
}
