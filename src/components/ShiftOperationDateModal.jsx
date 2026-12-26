import React, { useState, useEffect, useRef } from 'react';
import { Calendar, Clock, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useDialogPresence } from '../design-system';
import { formatDateArabic, formatTimeArabic, formatCurrency, getTodayString } from '../utils/formatters';
import { resolveArchiveRecordDisplayDate } from '../utils/purchaseClientCredit';

/**
 * Owner-only modal to shift/correct the date of one or more mistakenly dated operations
 * (e.g. entered while device clock was behind on Thursday) while preserving time-of-day & balances.
 */
export default function ShiftOperationDateModal({
  isOpen,
  onClose,
  records = [],
  clientName = '',
  onConfirm
}) {
  const dialogRef = useRef(null);
  const todayStr = getTodayString();
  const [targetDate, setTargetDate] = useState(todayStr);

  const shouldRender = useDialogPresence(Boolean(isOpen && records?.length > 0), dialogRef, {
    onRequestClose: onClose
  });

  useEffect(() => {
    if (isOpen) {
      setTargetDate(getTodayString());
    }
  }, [isOpen]);

  if (!shouldRender || !records || records.length === 0) return null;

  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate);
  const count = records.length;
  const firstRec = records[0];
  const firstDisplayDate = resolveArchiveRecordDisplayDate(firstRec);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isValidDate || !onConfirm) return;
    onConfirm(records, targetDate);
    onClose?.();
  };

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose?.();
      }}
      className="fixed inset-0 m-auto z-[70] w-[94vw] max-w-md bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-4 sm:p-5 bg-gradient-to-r from-blue-600 to-blue-700 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-black">تعديل تاريخ {count === 1 ? 'العملية' : `${count} عمليات`}</h3>
            {clientName && (
              <p className="text-[11px] text-blue-100 mt-0.5 truncate max-w-[230px]">{clientName}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 transition-colors"
          title="إغلاق"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 text-xs space-y-1.5">
          {count === 1 ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-bold">العملية:</span>
                <span className="font-black text-slate-900 dark:text-white truncate">
                  {firstRec.cycleType || firstRec.notes || 'عملية حساب'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-bold">المبلغ:</span>
                <span className="font-mono font-black text-blue-700 dark:text-blue-300" dir="ltr">
                  {formatCurrency(
                    Number(firstRec.rawRechargeAmount) ||
                    Number(firstRec.rechargeAmount) ||
                    Number(firstRec.amountPaid) ||
                    Number(firstRec.rawAmount) ||
                    Number(firstRec.amount) ||
                    0
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 font-bold">التاريخ المسجل حالياً:</span>
                <span className="font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <span>{formatDateArabic(firstDisplayDate)}</span>
                  <Clock className="w-3 h-3" />
                  <span className="font-mono">{formatTimeArabic(firstRec.time || firstDisplayDate)}</span>
                </span>
              </div>
            </>
          ) : (
            <div className="font-bold text-slate-800 dark:text-slate-200">
              سيتم نقل <span className="font-mono font-black text-blue-600 dark:text-blue-400">{count}</span> عمليات محددة إلى التاريخ الجديد مع الحفاظ على الساعة والدقيقة الأصلية لكل عملية.
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-black text-slate-700 dark:text-slate-200">
            التاريخ الصحيح الجديد
          </label>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="flex-1 px-3 py-2 text-xs sm:text-sm font-mono font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              required
            />
            <button
              type="button"
              onClick={() => setTargetDate(todayStr)}
              className={`px-3 py-2 rounded-xl text-xs font-black border transition-colors whitespace-nowrap ${
                targetDate === todayStr
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-200'
              }`}
            >
              اليوم ({formatDateArabic(todayStr)})
            </button>
          </div>
          {isValidDate && (
            <div className="text-[11px] font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5 pt-0.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>التاريخ بعد التعديل: {formatDateArabic(targetDate)}</span>
            </div>
          )}
        </div>

        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>لن تتأثر أي مبالغ أو أرصدة مالية؛ التعديل يغيّر التاريخ في السجل والأرشيف وسجلات الموردين المرتبطة فقط ثم يزامن السحابة.</span>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={!isValidDate}
            className="btn-interactive px-4 py-2 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-700 text-white shadow-sm disabled:opacity-50"
          >
            حفظ التاريخ الجديد
          </button>
        </div>
      </form>
    </dialog>
  );
}
