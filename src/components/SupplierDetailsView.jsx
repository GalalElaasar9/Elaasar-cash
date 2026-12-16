import React, { useState, useMemo } from 'react';
import { useCash } from '../context/CashContext';
import {
  formatCurrency,
  formatPhone,
  formatDateArabic,
  formatBusinessDayArabic,
  getTodayString,
  buildWhatsAppUrl,
  formatCommissionBadgeText,
  getPaymentMethodLabel
} from '../utils/formatters';
import {
  computeSupplierAccounts,
  buildSupplierDailyShiftCloseSummary
} from '../utils/supplierAccounting';
import {
  buildEntityDayShiftsAndUnshifted,
  buildSupplierSingleShiftWhatsApp,
  buildSupplierFullDayWhatsApp
} from '../utils/entityDetails';
import { usePersistedEntityFilter } from '../hooks/usePersistedEntityFilter';
import DailyShiftButton from './DailyShiftButton';
import EntityShiftCard from './EntityShiftCard';
import MoveShiftDateModal from './MoveShiftDateModal';
import ActiveDaysFilterBar from './ActiveDaysFilterBar';
import EntitySwitcherPopover from './EntitySwitcherPopover';
import {
  ArrowRight,
  Truck,
  Calendar,
  Phone,
  MessageCircle,
  Copy,
  Check,
  Wallet,
  Send,
  Layers,
  AlertCircle,
  Trash2
} from 'lucide-react';

export default function SupplierDetailsView({ supplierId, onSelectSupplier, onBack }) {
  const {
    suppliers = [],
    purchases = [],
    showToast,
    askConfirm,
    startSupplierDailyShift,
    closeSupplierDailyShift,
    renameSupplierDailyShiftOrClosing,
    reopenSupplierDailyShift,
    moveSupplierClosedDailyShift,
    deleteSupplierDailyShift,
    deleteSupplierTransfer,
    deleteSupplierPayment,
    deletePurchase,
    hasPermission,
    setActiveModal,
    setModalData
  } = useCash();

  const canDelete = hasPermission ? hasPermission('allowDelete') : true;
  const canPurchasesAndSuppliers = hasPermission ? hasPermission('allowPurchasesAndSuppliers') : true;
  const canReopenAndMoveShifts = hasPermission ? hasPermission('allowReopenAndMoveShifts') : true;

  const supplierAccounts = useMemo(
    () => computeSupplierAccounts({ suppliers, purchases, timeRange: 'all' }),
    [suppliers, purchases]
  );

  const accountItem = useMemo(
    () => supplierAccounts.find(a => a.id === supplierId || a.supplier?.id === supplierId) || supplierAccounts[0] || null,
    [supplierAccounts, supplierId]
  );
  const supplier = accountItem?.supplier || suppliers.find(s => s.id === supplierId) || suppliers[0] || null;

  const todayKey = getTodayString();
  const [selectedDayKey, setSelectedDayKey] = usePersistedEntityFilter(
    'elaasar_supplier_details_day_',
    supplier?.id,
    () => (supplier?.dailyShift?.isActive ? supplier.dailyShift.businessDate : todayKey)
  );
  const [copiedDay, setCopiedDay] = useState(false);
  const [moveShiftTarget, setMoveShiftTarget] = useState(null);

  const { shiftCards, unshiftedItems, availableDayKeys } = useMemo(() => {
    if (!supplier) {
      return { shiftCards: [], unshiftedItems: [], availableDayKeys: [] };
    }
    return buildEntityDayShiftsAndUnshifted({
      entity: supplier,
      supplierAccount: accountItem,
      purchases,
      dayKey: selectedDayKey,
      kind: 'supplier'
    });
  }, [supplier, accountItem, purchases, selectedDayKey]);

  const activeDailyShift = supplier?.dailyShift?.isActive ? supplier.dailyShift : null;

  const handleToggleShift = async () => {
    if (!supplier || !accountItem) return;
    if (!activeDailyShift) {
      startSupplierDailyShift?.(supplier.id);
      return;
    }
    const closePayload = buildSupplierDailyShiftCloseSummary(accountItem);
    if (!closePayload) return;

    const confirmed = await askConfirm({
      title: `تقفيل ${activeDailyShift.title || 'يومية المورد'}: ${supplier.name}`,
      message: closePayload.confirmMessage,
      details: 'سيتم حفظ كافة تفاصيل وعمليات هذه اليومية حتى لحظة الغلق في سجل المورد.',
      type: 'info',
      confirmText: 'تأكيد تقفيل اليوم',
      cancelText: 'تراجع'
    });

    if (confirmed) {
      closeSupplierDailyShift?.(supplier.id, closePayload.summary);
    }
  };

  const handleRenameShift = (shiftCard, newTitle) => {
    if (!supplier) return false;
    return renameSupplierDailyShiftOrClosing?.(supplier.id, shiftCard.id, newTitle, shiftCard.isOpen);
  };

  const handleReopenShift = async (shiftCard) => {
    if (!supplier || !shiftCard || shiftCard.isOpen) return;
    if (activeDailyShift) {
      showToast(
        `يوجد "${activeDailyShift.title || 'يومية مفتوحة'}" حالياً للمورد — يرجى تقفيلها أولاً قبل فتح يومية أخرى`,
        'warning'
      );
      return;
    }
    const confirmed = await askConfirm({
      title: `إعادة فتح ${shiftCard.title || 'اليومية'}: ${supplier.name}`,
      message: `سيتم إعادة فتح يومية (${shiftCard.businessDateLabel}) لتتمكن من إضافة عمليات توريد أو سداد جديدة بداخلها ثم تقفيلها مرة أخرى.`,
      details: `العمليات الحالية في اليومية: ${shiftCard.operationsCount || 0} عملية — الإجمالي: ${formatCurrency(shiftCard.operationsAmount || 0)}`,
      type: 'info',
      confirmText: 'نعم، افتح اليومية للإضافة',
      cancelText: 'تراجع'
    });
    if (confirmed) {
      reopenSupplierDailyShift?.(supplier.id, shiftCard.id || shiftCard.shiftId);
    }
  };

  const handleDeleteShift = async (shiftCard) => {
    if (!shiftCard) return;
    const opsCount = (Array.isArray(shiftCard.items) ? shiftCard.items.length : 0) || (shiftCard.operationsCount || 0);
    const opsAmt = Number(shiftCard.operationsAmount) || 0;
    const paidAmt = Number(shiftCard.paymentsAmount) || 0;
    const detailsNote = opsCount > 0
      ? `تحتوي هذه اليومية على ${opsCount} حركة مسجلة (تحويلات/فواتير: ${formatCurrency(opsAmt)} — مدفوعات: ${formatCurrency(paidAmt)}). عند التأكيد سيتم حذف اليومية وحذف وعكس جميع مبالغها بالكامل من حساب المورد والخزينة والمحافظ وحسابات العملاء المرتبطة.`
      : 'هذه اليومية فارغة ولا تحتوي على أي حركات أو مبالغ مسجلة.';
    const confirmed = await askConfirm({
      title: `حذف ${shiftCard.title || 'اليومية'} وجميع مبالغها`,
      message: `هل تريد بالتأكيد حذف "${shiftCard.title}" (${shiftCard.businessDateLabel || shiftCard.businessDate || ''}) للمورد "${supplier.name}"؟`,
      details: detailsNote,
      type: 'danger',
      confirmText: 'حذف اليومية ومبالغها',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      deleteSupplierDailyShift?.(
        supplier.id,
        shiftCard.isOpen ? shiftCard.shiftId : (shiftCard.id || shiftCard.shiftId),
        Boolean(shiftCard.isOpen)
      );
    }
  };

  const targetWhatsAppPhone = supplier?.whatsappPhone || supplier?.phone || '';

  const handleDeleteOperation = async (item, shiftCard = null) => {
    if (!item?.id || !supplier) return;
    const kindLabel =
      item.kind === 'transfer'
        ? 'تحويل'
        : item.kind === 'purchase'
        ? 'فاتورة مشتريات'
        : item.kind === 'collection'
        ? 'تحصيل من المورد'
        : 'سداد للمورد';
    const amtText = formatCurrency(item.rawAmount ?? item.amount ?? 0);
    const shiftNote = shiftCard && !shiftCard.isOpen
      ? `داخل ${shiftCard.title} (المغلقة) — سيتم تعديل إجمالي التوريدات والمدفوعات وصافي الرصيد عند الغلق تلقائياً.`
      : 'سيتم حذف هذه العملية وعكس أثرها المالي من حساب المورد واليومية والخزينة والعملاء المرتبطين تلقائياً.';
    const confirmed = await askConfirm({
      title: `حذف عملية ${kindLabel}`,
      message: `هل تريد بالتأكيد حذف عملية "${kindLabel}" بقيمة (${amtText})؟`,
      details: shiftNote,
      type: 'danger',
      confirmText: 'حذف العملية وتعديل الحسابات',
      cancelText: 'إلغاء'
    });
    if (!confirmed) return;

    if (item.kind === 'transfer') {
      deleteSupplierTransfer?.(supplier.id, item.id);
    } else if (item.kind === 'purchase') {
      deletePurchase?.(item.purchaseId || item.id);
    } else {
      deleteSupplierPayment?.(supplier.id, item.id);
    }
  };

  const handleSendShiftWhatsApp = (shiftCard) => {
    if (!supplier || !accountItem) return;
    if (!targetWhatsAppPhone) {
      showToast(`لا يوجد رقم واتساب أو هاتف مسجل للمورد "${supplier.name}"`, 'warning');
      return;
    }
    const text = buildSupplierSingleShiftWhatsApp({
      supplierName: supplier.name,
      shiftCard,
      netBalance: accountItem.netBalance
    });
    window.open(buildWhatsAppUrl(targetWhatsAppPhone, text), '_blank');
    showToast(`جاري إرسال تفاصيل ${shiftCard.title} إلى ${supplier.name}`);
  };

  const handleCopyShiftWhatsApp = (shiftCard) => {
    if (!supplier || !accountItem) return;
    const text = buildSupplierSingleShiftWhatsApp({
      supplierName: supplier.name,
      shiftCard,
      netBalance: accountItem.netBalance
    });
    navigator.clipboard.writeText(text);
    showToast(`تم نسخ تفاصيل ${shiftCard.title}`);
  };

  const fullDayWhatsAppText = useMemo(() => {
    if (!supplier || !accountItem) return '';
    return buildSupplierFullDayWhatsApp({
      supplierName: supplier.name,
      dayKey: selectedDayKey,
      dayLabel: selectedDayKey === 'all' ? 'كل الأيام' : formatBusinessDayArabic(selectedDayKey),
      shiftCards,
      unshiftedItems,
      netBalance: accountItem.netBalance
    });
  }, [supplier, accountItem, selectedDayKey, shiftCards, unshiftedItems]);

  const handleSendFullDayWhatsApp = () => {
    if (!supplier) return;
    if (!targetWhatsAppPhone) {
      showToast(`لا يوجد رقم واتساب أو هاتف مسجل للمورد "${supplier.name}"`, 'warning');
      return;
    }
    window.open(buildWhatsAppUrl(targetWhatsAppPhone, fullDayWhatsAppText), '_blank');
    showToast(`جاري إرسال تقرير اليوم بالكامل للمورد "${supplier.name}"`);
  };

  const handleCopyFullDay = () => {
    navigator.clipboard.writeText(fullDayWhatsAppText);
    setCopiedDay(true);
    showToast('تم نسخ تقرير اليوم بالكامل');
    setTimeout(() => setCopiedDay(false), 2000);
  };

  if (!supplier || !accountItem) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 space-y-3">
        <AlertCircle className="w-10 h-10 text-slate-400 mx-auto" />
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">لم يتم العثور على المورد المحدد.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-black"
        >
          العودة لدليل الموردين
        </button>
      </div>
    );
  }

  const netBal = Number(accountItem.netBalance) || 0;
  const rateBadge = formatCommissionBadgeText(supplier.defaultCommissionMode, supplier.defaultCommissionFactor);

  return (
    <section className="w-full max-w-full overflow-x-hidden space-y-4 sm:space-y-5 animate-view-fade">
      {/* Top Bar: Back + Supplier Switcher */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBack}
              className="btn-interactive inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-white text-xs font-black border border-slate-200 dark:border-slate-700 shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة لدليل الموردين</span>
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 text-white font-black flex items-center justify-center shadow-sm shrink-0">
                {supplier.name?.charAt(0) || 'م'}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-xl font-black text-slate-900 dark:text-white break-words">
                    تفاصيل المورد: {supplier.name}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black border ${
                      netBal > 0.009
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : netBal < -0.009
                        ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                        : 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                    }`}
                  >
                    {netBal > 0.009 ? 'دائن (له مستحقات)' : netBal < -0.009 ? 'مدين (عليه للمحل)' : 'خالص (0 ج.م)'}
                  </span>
                  {canPurchasesAndSuppliers && (
                    <DailyShiftButton entity={supplier} labelPrefix="يومية المورد" onToggle={handleToggleShift} />
                  )}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                  {supplier.phone && (
                    <span className="inline-flex items-center gap-1 font-mono font-bold" dir="ltr">
                      <Phone className="w-3 h-3 text-blue-500" />
                      {formatPhone(supplier.phone)}
                    </span>
                  )}
                  {targetWhatsAppPhone && (
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                      <MessageCircle className="w-3 h-3" />
                      {formatPhone(targetWhatsAppPhone)}
                    </span>
                  )}
                  {rateBadge && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-mono font-black" dir="ltr">
                      {rateBadge}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 shrink-0">
            <EntitySwitcherPopover
              items={suppliers}
              selectedId={supplier.id}
              onSelect={(id) => onSelectSupplier?.(id)}
              kind="supplier"
              accent="blue"
            />

            <button
              type="button"
              onClick={() => {
                setModalData({ supplier, netBalance: netBal });
                setActiveModal('supplierPayment');
              }}
              className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>{netBal < 0 ? 'تحصيل من المورد' : 'سداد للمورد'}</span>
            </button>
          </div>
        </div>

        {/* Supplier Live Status KPI Cards */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 sm:gap-3">
          <div className="min-w-0 p-3 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60">
            <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 block">إجمالي التوريدات/التحويلات</span>
            <span className="font-mono font-black text-sm sm:text-lg text-blue-900 dark:text-white block break-words" dir="ltr">
              {formatCurrency(accountItem.allOwed || 0)}
            </span>
            <span className="block text-[10px] text-blue-600 dark:text-blue-400 font-bold">
              {(accountItem.operations || []).length} عملية مسجلة
            </span>
          </div>

          <div className="min-w-0 p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block">إجمالي المدفوعات</span>
            <span className="font-mono font-black text-sm sm:text-lg text-emerald-700 dark:text-emerald-300 block break-words" dir="ltr">
              {formatCurrency(accountItem.allPaid || 0)}
            </span>
          </div>

          <div className="min-w-0 p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/60">
            <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 block">
              {netBal > 0 ? 'المتبقي للمورد (دائن)' : netBal < 0 ? 'المتبقي على المورد (مدين)' : 'صافي الحساب'}
            </span>
            <span className="font-mono font-black text-sm sm:text-lg text-rose-700 dark:text-rose-300 block break-words" dir="ltr">
              {formatCurrency(Math.abs(netBal))}
            </span>
          </div>

          <div className="min-w-0 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">اليوميات المحفوظة</span>
            <span className="font-mono font-black text-sm sm:text-lg text-slate-900 dark:text-white block">
              {(supplier.dailyClosings || []).length} يومية مغلقة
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

        <ActiveDaysFilterBar
          availableDayKeys={availableDayKeys}
          selectedDayKey={selectedDayKey}
          onSelectDay={setSelectedDayKey}
          accent="blue"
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
              لا توجد يوميات مفتوحة أو مغلقة في هذا التاريخ للمورد &quot;{supplier.name}&quot;.
            </p>
            {!activeDailyShift && canPurchasesAndSuppliers && (
              <button
                type="button"
                onClick={() => startSupplierDailyShift?.(supplier.id)}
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
                kind="supplier"
                onRenameShift={canPurchasesAndSuppliers ? handleRenameShift : undefined}
                onCloseOpenShift={sc.isOpen && canPurchasesAndSuppliers ? handleToggleShift : undefined}
                onReopenShift={!sc.isOpen && canReopenAndMoveShifts ? handleReopenShift : undefined}
                onMoveShift={!sc.isOpen && canReopenAndMoveShifts ? (card) => setMoveShiftTarget(card) : undefined}
                onSendWhatsApp={handleSendShiftWhatsApp}
                onCopyWhatsApp={handleCopyShiftWhatsApp}
                onDeleteShift={canDelete ? handleDeleteShift : undefined}
                onDeleteItem={canDelete ? handleDeleteOperation : undefined}
              />
            ))}
          </div>
        )}
      </div>

      {/* Unshifted Operations on Selected Day */}
      {unshiftedItems.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
          <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800">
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
                  <th className="py-2 px-3 whitespace-nowrap">المستفيد / الرقم</th>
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
                    <td className="py-2 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                      {formatDateArabic(it.date)} • {it.time}
                    </td>
                    <td className="py-2 px-3 font-bold">
                      {it.kind === 'transfer'
                        ? 'تحويل'
                        : it.kind === 'purchase'
                        ? 'فاتورة مشتريات'
                        : it.kind === 'collection'
                        ? 'تحصيل من المورد'
                        : `سداد (${getPaymentMethodLabel(it.paymentMethod || 'cash')})`}
                    </td>
                    <td className="py-2 px-3">
                      <span className="font-bold text-slate-800 dark:text-slate-200">{it.recipientName}</span>
                      {it.recipientPhone && (
                        <span className="block text-[10px] font-mono text-slate-400" dir="ltr">
                          {formatPhone(it.recipientPhone)}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono font-black text-blue-600 dark:text-blue-400" dir="ltr">
                      {formatCurrency(it.amount)}
                    </td>
                    <td className="py-2 px-3 text-slate-500 max-w-xs break-words">{it.notes || '—'}</td>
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
      <MoveShiftDateModal
        isOpen={Boolean(moveShiftTarget)}
        onClose={() => setMoveShiftTarget(null)}
        kind="supplier"
        shiftTitle={moveShiftTarget?.title || 'اليومية'}
        entityName={supplier?.name || ''}
        currentBusinessDate={moveShiftTarget?.businessDate || ''}
        currentBusinessDateLabel={moveShiftTarget?.businessDateLabel || ''}
        detailsText={
          moveShiftTarget
            ? `توريدات/تحويلات هذه اليومية: ${formatCurrency(moveShiftTarget.operationsAmount || 0)} (${moveShiftTarget.operationsCount || 0} عملية) | المدفوعات: ${formatCurrency(moveShiftTarget.paymentsAmount || 0)}`
            : ''
        }
        onConfirm={(targetDateKey) => {
          if (!moveShiftTarget || !supplier) return false;
          const moved = moveSupplierClosedDailyShift?.(
            supplier.id,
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
