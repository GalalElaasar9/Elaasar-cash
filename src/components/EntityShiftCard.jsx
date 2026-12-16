import React, { useState } from 'react';
import {
  formatCurrency,
  formatPhone,
  getPaymentMethodLabel
} from '../utils/formatters';
import { formatCompactRerouteText, formatRerouteNotesText } from '../utils/rechargeReroute';
import {
  Clock,
  Edit2,
  Check,
  X,
  MessageCircle,
  Copy,
  Square,
  ArrowDownToLine,
  ArrowLeftRight,
  Truck,
  Wallet,
  Send,
  ShoppingBag,
  ChevronDown,
  Smartphone,
  UserCheck,
  RotateCcw,
  Plus,
  Trash2
} from 'lucide-react';

/**
 * Shared shift card used inside both ClientDetailsView and SupplierDetailsView.
 * Supports inline shift title renaming, single-shift WhatsApp/Copy actions, close-shift action, reopen closed shift, and full operation rows.
 */
export default function EntityShiftCard({
  shiftCard,
  kind = 'client', // 'client' | 'supplier'
  onRenameShift,
  onCloseOpenShift,
  onReopenShift,
  onMoveShift,
  onQuickAddRecharge,
  onQuickAddPayment,
  onSendWhatsApp,
  onCopyWhatsApp,
  onDeleteShift,
  onDeleteItem
}) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(shiftCard.title || '');
  const [isExpanded, setIsExpanded] = useState(true);
  const [copied, setCopied] = useState(false);

  const handleSaveTitle = () => {
    const ok = onRenameShift?.(shiftCard, titleDraft);
    if (ok !== false) {
      setIsEditingTitle(false);
    }
  };

  const handleCopyClick = () => {
    onCopyWhatsApp?.(shiftCard);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={`rounded-2xl border overflow-hidden shadow-xs transition-all ${
        shiftCard.isOpen
          ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800/80'
          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
      }`}
    >
      {/* Shift Header */}
      <div className="p-3.5 sm:p-4 border-b border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            {isEditingTitle ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveTitle();
                    if (e.key === 'Escape') {
                      setTitleDraft(shiftCard.title || '');
                      setIsEditingTitle(false);
                    }
                  }}
                  autoFocus
                  placeholder="اسم اليومية..."
                  className="px-2.5 py-1 text-xs font-black rounded-lg bg-white dark:bg-slate-800 border border-blue-400 text-slate-900 dark:text-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSaveTitle}
                  className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  title="حفظ الاسم"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(shiftCard.title || '');
                    setIsEditingTitle(false);
                  }}
                  className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                  title="إلغاء"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <>
                <span
                  className={`px-2.5 py-1 rounded-xl text-xs font-black border ${
                    shiftCard.isOpen
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-800'
                  }`}
                >
                  {shiftCard.title}
                </span>
                {onRenameShift && (
                  <button
                    type="button"
                    onClick={() => {
                      setTitleDraft(shiftCard.title || '');
                      setIsEditingTitle(true);
                    }}
                    className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                    title="تعديل اسم اليومية"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                shiftCard.isOpen
                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {shiftCard.isOpen && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
              <span>{shiftCard.isOpen ? 'مفتوحة الآن' : 'يومية مغلقة'}</span>
            </span>

            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {shiftCard.businessDateLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            <span className="inline-flex items-center gap-1 font-mono">
              <Clock className="w-3 h-3 text-blue-500" />
              <span>
                {shiftCard.isOpen
                  ? `بدأت: ${shiftCard.startedAtTimeStr}`
                  : `من ${shiftCard.startedAtTimeStr} إلى ${shiftCard.endedAtTimeStr}`}
              </span>
            </span>
            {shiftCard.closedBy && (
              <span className="inline-flex items-center gap-1">
                <span>•</span>
                <UserCheck className="w-3 h-3 text-slate-400" />
                <span>بواسطة: {shiftCard.closedBy}</span>
              </span>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="w-full lg:w-auto flex flex-wrap items-center justify-stretch sm:justify-end gap-1.5 shrink-0">
          {shiftCard.isOpen && onQuickAddRecharge && (
            <button
              type="button"
              onClick={onQuickAddRecharge}
              className="btn-interactive inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
              title="إضافة شحن رصيد داخل هذه اليومية المفتوحة"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>شحن</span>
            </button>
          )}

          {shiftCard.isOpen && onQuickAddPayment && (
            <button
              type="button"
              onClick={onQuickAddPayment}
              className="btn-interactive inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
              title="تسجيل سداد داخل هذه اليومية المفتوحة"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>سداد</span>
            </button>
          )}

          {shiftCard.isOpen && onCloseOpenShift && (
            <button
              type="button"
              onClick={onCloseOpenShift}
              className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>تقفيل اليومية وحفظها</span>
            </button>
          )}

          {!shiftCard.isOpen && onReopenShift && (
            <button
              type="button"
              onClick={() => onReopenShift(shiftCard)}
              className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs font-black shadow-xs whitespace-nowrap"
              title="إعادة فتح هذه اليومية لإضافة عمليات جديدة إليها"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>فتح اليومية للإضافة</span>
            </button>
          )}

          {!shiftCard.isOpen && onMoveShift && (
            <button
              type="button"
              onClick={() => onMoveShift(shiftCard)}
              className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-700 text-xs font-black shadow-xs whitespace-nowrap"
              title="نقل هذه اليومية بكامل عملياتها إلى يوم آخر"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>نقل ليوم آخر</span>
            </button>
          )}

          {onSendWhatsApp && (
            <button
              type="button"
              onClick={() => onSendWhatsApp(shiftCard)}
              className="btn-interactive flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
              title={`إرسال تفاصيل ${shiftCard.title} عبر واتساب`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>إرسال واتساب</span>
            </button>
          )}

          {onCopyWhatsApp && (
            <button
              type="button"
              onClick={handleCopyClick}
              className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors"
              title="نسخ تفاصيل اليومية"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          )}

          {onDeleteShift && (
            <button
              type="button"
              onClick={() => onDeleteShift(shiftCard)}
              className="p-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 transition-colors"
              title="حذف اليومية وجميع مبالغها من الحسابات"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded(prev => !prev)}
            className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 transition-colors"
            title={isExpanded ? 'طي العمليات' : 'عرض العمليات'}
          >
            <ChevronDown className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Strip inside Shift */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-200/70 dark:border-slate-800 text-xs">
        {kind === 'client' ? (
          <>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">عدد الشحنات</span>
              <span className="font-mono font-black text-slate-900 dark:text-white">{shiftCard.rechargesCount} شحنة</span>
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">إجمالي الشحن</span>
              <span className="font-mono font-black text-blue-600 dark:text-blue-400" dir="ltr">
                {formatCurrency(shiftCard.rawRechargesAmount)}
              </span>
              {Math.abs(shiftCard.rawRechargesAmount - shiftCard.netRechargesAmount) > 0.01 && (
                <span className="block text-[9px] text-slate-400 font-bold" dir="ltr">
                  بعد العمولة: {formatCurrency(shiftCard.netRechargesAmount)}
                </span>
              )}
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">السداد في اليومية</span>
              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                {formatCurrency(shiftCard.paymentsAmount)}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">
                {shiftCard.isOpen ? 'صافي حركة اليومية' : 'الرصيد عند الغلق'}
              </span>
              <span className="font-mono font-black text-rose-600 dark:text-rose-400" dir="ltr">
                {shiftCard.isOpen
                  ? formatCurrency(Math.max(0, shiftCard.netRechargesAmount - shiftCard.paymentsAmount))
                  : shiftCard.closingCreditExcess > 0
                  ? `دائن +${formatCurrency(shiftCard.closingCreditExcess)}`
                  : shiftCard.closingRemainingDebt > 0
                  ? formatCurrency(shiftCard.closingRemainingDebt)
                  : 'خالص (0 ج.م)'}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">عدد التوريدات/التحويلات</span>
              <span className="font-mono font-black text-slate-900 dark:text-white">{shiftCard.operationsCount} عملية</span>
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">إجمالي التوريدات</span>
              <span className="font-mono font-black text-blue-600 dark:text-blue-400" dir="ltr">
                {formatCurrency(shiftCard.operationsAmount)}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">المدفوعات في اليومية</span>
              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                {formatCurrency(shiftCard.paymentsAmount)}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
              <span className="text-[10px] text-slate-400 block">
                {shiftCard.isOpen ? 'صافي اليومية' : 'الرصيد عند الغلق'}
              </span>
              <span className="font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                {shiftCard.isOpen
                  ? formatCurrency(shiftCard.operationsAmount - shiftCard.paymentsAmount)
                  : Number(shiftCard.closingNetBalance) > 0
                  ? `دائن ${formatCurrency(shiftCard.closingNetBalance)}`
                  : Number(shiftCard.closingNetBalance) < 0
                  ? `مدين ${formatCurrency(Math.abs(shiftCard.closingNetBalance))}`
                  : 'خالص (0 ج.م)'}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Itemized Operations List (Mobile Cards + Desktop Table) */}
      {isExpanded && (
        <div>
          {!shiftCard.items || shiftCard.items.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 font-bold">
              لا توجد عمليات مسجلة داخل هذه اليومية.
            </div>
          ) : (
            <>
              {/* Mobile Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                {shiftCard.items.map((item, idx) => (
                  <div key={item.id || idx} className="p-3 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        <span className="font-mono text-[10px] text-slate-400">#{idx + 1}</span>
                        {kind === 'client' ? (
                          item.kind === 'recharge' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              <ArrowDownToLine className="w-3 h-3" />
                              <span>شحن رصيد</span>
                            </span>
                          ) : item.kind === 'payout' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              <Wallet className="w-3 h-3" />
                              <span>صرف دائن</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <Wallet className="w-3 h-3" />
                              <span>سداد ({getPaymentMethodLabel(item.paymentMethod || 'cash')})</span>
                            </span>
                          )
                        ) : item.kind === 'transfer' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            <Send className="w-3 h-3 rotate-180" />
                            <span>تحويل</span>
                          </span>
                        ) : item.kind === 'purchase' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            <ShoppingBag className="w-3 h-3" />
                            <span>فاتورة مشتريات</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <Wallet className="w-3 h-3" />
                            <span>{item.kind === 'collection' ? 'تحصيل من المورد' : 'سداد للمورد'}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-left font-mono font-black" dir="ltr">
                          <span
                            className={
                              item.kind === 'payment' || item.kind === 'payout'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-blue-600 dark:text-blue-400'
                            }
                          >
                            {item.kind === 'payment' || item.kind === 'payout' ? '-' : '+'}
                            {formatCurrency(item.rawAmount ?? item.amount)}
                          </span>
                        </div>
                        {onDeleteItem && item.id && (
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item, shiftCard)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                            title="حذف العملية وعكس أثرها من اليومية والحسابات"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <div className="min-w-0">
                        {kind === 'client' ? (
                          item.phone ? (
                            <span className="font-mono font-bold inline-flex items-center gap-1" dir="ltr">
                              <Smartphone className="w-3 h-3 text-blue-500 shrink-0" />
                              <span>{formatPhone(item.phone)}</span>
                            </span>
                          ) : (
                            <span>{getPaymentMethodLabel(item.paymentMethod) || '—'}</span>
                          )
                        ) : (
                          <span className="font-bold">
                            {item.recipientName || '—'}
                            {item.recipientPhone ? ` • ${formatPhone(item.recipientPhone)}` : ''}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">{item.time || '—'}</span>
                    </div>

                    {(item.supplierName || item.rerouteNote) && (
                      <div className="flex flex-wrap items-center gap-1">
                        {item.supplierName && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                            <Truck className="w-2.5 h-2.5" />
                            <span>محوّل من {item.supplierName}</span>
                          </span>
                        )}
                        {item.rerouteNote && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                            <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                            <span>{formatCompactRerouteText(item.rerouteNote)}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {formatRerouteNotesText(item.notes, item.rerouteNote) && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                        {formatRerouteNotesText(item.notes, item.rerouteNote)}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Table (md+) */}
              <div className="hidden md:block overflow-auto max-h-[440px] w-full">
                <table className="w-full min-w-[680px] text-right border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 px-3 w-10 text-center whitespace-nowrap">#</th>
                  <th className="py-2 px-3 min-w-[90px] whitespace-nowrap">الوقت</th>
                  <th className="py-2 px-3 min-w-[140px] whitespace-nowrap">النوع / التفاصيل</th>
                  <th className="py-2 px-3 min-w-[130px] whitespace-nowrap">{kind === 'client' ? 'رقم الخط' : 'المستفيد / الرقم'}</th>
                  <th className="py-2 px-3 min-w-[110px] whitespace-nowrap">المبلغ</th>
                  <th className="py-2 px-3 min-w-[160px]">البيان / الملاحظات</th>
                  {onDeleteItem && (
                    <th className="py-2 px-3 w-12 text-center whitespace-nowrap">حذف</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shiftCard.items.map((item, idx) => (
                  <tr key={item.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {item.time || '—'}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {kind === 'client' ? (
                          item.kind === 'recharge' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              <ArrowDownToLine className="w-3 h-3" />
                              <span>شحن رصيد</span>
                            </span>
                          ) : item.kind === 'payout' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              <Wallet className="w-3 h-3" />
                              <span>صرف دائن</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <Wallet className="w-3 h-3" />
                              <span>سداد ({getPaymentMethodLabel(item.paymentMethod || 'cash')})</span>
                            </span>
                          )
                        ) : item.kind === 'transfer' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            <Send className="w-3 h-3 rotate-180" />
                            <span>تحويل</span>
                          </span>
                        ) : item.kind === 'purchase' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                            <ShoppingBag className="w-3 h-3" />
                            <span>فاتورة مشتريات</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            <Wallet className="w-3 h-3" />
                            <span>{item.kind === 'collection' ? 'تحصيل من المورد' : 'سداد للمورد'}</span>
                          </span>
                        )}

                        {item.supplierName && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                            <Truck className="w-2.5 h-2.5" />
                            <span>محوّل من {item.supplierName}</span>
                          </span>
                        )}

                        {item.rerouteNote && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                            <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                            <span title={item.rerouteNote}>{formatCompactRerouteText(item.rerouteNote)}</span>
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2 px-3">
                      {kind === 'client' ? (
                        item.phone ? (
                          <div className="font-mono font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1" dir="ltr">
                            <Smartphone className="w-3 h-3 text-blue-500 shrink-0" />
                            <span>{formatPhone(item.phone)}</span>
                          </div>
                        ) : (
                          <span className="text-slate-500">{getPaymentMethodLabel(item.paymentMethod) || '—'}</span>
                        )
                      ) : (
                        <div>
                          <div className="font-bold text-slate-800 dark:text-slate-200">{item.recipientName || '—'}</div>
                          {item.recipientPhone && (
                            <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                              {formatPhone(item.recipientPhone)}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-3 font-mono font-black" dir="ltr">
                      <span
                        className={
                          item.kind === 'payment' || item.kind === 'payout'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-blue-600 dark:text-blue-400'
                        }
                      >
                        {item.kind === 'payment' || item.kind === 'payout' ? '-' : '+'}
                        {formatCurrency(item.rawAmount ?? item.amount)}
                      </span>
                      {item.rawAmount > 0 && Math.abs((Number(item.rawAmount) || 0) - (Number(item.amount) || 0)) > 0.01 && (
                        <div className="text-[10px] font-bold text-slate-400">
                          صافي: {formatCurrency(item.amount)}
                        </div>
                      )}
                      {item.immediatePaid > 0 && (
                        <div className="text-[10px] font-bold text-emerald-600">
                          مدفوع فوراً: {formatCurrency(item.immediatePaid)}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-3 text-slate-500 dark:text-slate-400 max-w-xs break-words">
                      {formatRerouteNotesText(item.notes, item.rerouteNote) || '—'}
                    </td>
                    {onDeleteItem && (
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        {item.id ? (
                          <button
                            type="button"
                            onClick={() => onDeleteItem(item, shiftCard)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors inline-flex items-center justify-center"
                            title="حذف العملية وعكس أثرها من اليومية والحسابات"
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
            </>
          )}
        </div>
      )}
    </div>
  );
}
