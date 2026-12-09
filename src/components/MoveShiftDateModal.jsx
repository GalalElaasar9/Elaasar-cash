import React, { useState, useEffect, useRef } from 'react';
import { useDialogPresence } from '../design-system';
import { formatBusinessDayArabic, getLocalDateString, getTodayString } from '../utils/formatters';
import { CalendarDays, ArrowLeftRight, X, AlertCircle, Check } from 'lucide-react';

function shiftDayKeyBy(baseKey, deltaDays) {
  const clean = (baseKey || getTodayString()).slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return getTodayString();
  const dt = new Date(y, m - 1, d + deltaDays, 12, 0, 0, 0);
  return getLocalDateString(dt);
}

/**
 * Shared confirmation & date-picker modal for moving any closed daily shift
 * (client, supplier, or inbound archive) together with all of its operations to another day.
 */
export default function MoveShiftDateModal({
  isOpen,
  onClose,
  onConfirm,
  shiftTitle = 'اليومية',
  entityName = '',
  currentBusinessDate = '',
  currentBusinessDateLabel = '',
  detailsText = '',
  kind = 'client'
}) {
  const dialogRef = useRef(null);
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: onClose
  });

  const todayKey = getTodayString();
  const yesterdayKey = shiftDayKeyBy(todayKey, -1);
  const twoDaysAgoKey = shiftDayKeyBy(todayKey, -2);
  const cleanCurrentDate = (currentBusinessDate || '').slice(0, 10);

  const [targetDate, setTargetDate] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (cleanCurrentDate && cleanCurrentDate !== todayKey) {
      setTargetDate(todayKey);
    } else {
      setTargetDate(yesterdayKey);
    }
  }, [isOpen, cleanCurrentDate, todayKey, yesterdayKey]);

  if (!shouldRender) return null;

  const isSameDay = Boolean(targetDate && cleanCurrentDate && targetDate === cleanCurrentDate);
  const isValidTarget = Boolean(targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) && !isSameDay);
  const targetDateLabel = targetDate ? formatBusinessDayArabic(targetDate) : '';

  const scopeNotice =
    kind === 'client'
      ? 'سيتم نقل اليومية وجميع عمليات الشحن والسداد وأرقام الخطوط المضافة خلالها لتُحسب بالكامل في التاريخ الجديد مع الحفاظ على التوقيت والرصيد.'
      : kind === 'supplier'
      ? 'سيتم نقل اليومية وجميع التحويلات والمدفوعات وفواتير المشتريات التابعة لها لتُحسب بالكامل في التاريخ الجديد مع الحفاظ على التوقيت والرصيد.'
      : 'سيتم نقل يومية الوارد وجميع بنودها وتوقيتاتها لتُحسب بالكامل في التاريخ الجديد في الأرشيف وسجل اليوم وحسابات الأرباح.';

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isValidTarget) return;
    const res = onConfirm?.(targetDate);
    if (res !== false) {
      onClose?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose?.();
      }}
      aria-labelledby="move-shift-modal-title"
      className="confirm-dialog fixed inset-0 m-auto z-[70] w-[calc(100%-1.5rem)] sm:w-full max-w-lg max-h-[90vh] bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/65 overflow-hidden open:flex flex-col"
    >
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-800/50 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 id="move-shift-modal-title" className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              نقل {shiftTitle} إلى يوم آخر
            </h3>
            {entityName && (
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                {entityName}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
          aria-label="إغلاق"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
        {/* Current vs Target Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <span className="text-[10px] font-bold text-slate-400 block mb-0.5">التاريخ الحالي لليومية</span>
            <strong className="font-black text-slate-800 dark:text-slate-200 block">
              {currentBusinessDateLabel || formatBusinessDayArabic(cleanCurrentDate) || '—'}
            </strong>
            <span className="font-mono text-[10px] text-slate-400" dir="ltr">
              {cleanCurrentDate || '—'}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800">
            <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 block mb-0.5">التاريخ الجديد بعد النقل</span>
            <strong className="font-black text-indigo-900 dark:text-indigo-200 block">
              {targetDateLabel || 'اختر يوماً'}
            </strong>
            <span className="font-mono text-[10px] text-indigo-500 dark:text-indigo-300" dir="ltr">
              {targetDate || '—'}
            </span>
          </div>
        </div>

        {/* Quick Preset Chips + Date Picker */}
        <div className="space-y-2">
          <label className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <CalendarDays className="w-4 h-4 text-indigo-500" />
            <span>اختر اليوم الجديد</span>
          </label>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: 'اليوم', key: todayKey },
              { label: 'أمس', key: yesterdayKey },
              { label: 'قبل أمس', key: twoDaysAgoKey }
            ].map((preset) => {
              const disabled = preset.key === cleanCurrentDate;
              const selected = targetDate === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => setTargetDate(preset.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all ${
                    disabled
                      ? 'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700'
                      : selected
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            dir="ltr"
          />

          {isSameDay && (
            <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>اليومية مسجلة بالفعل في هذا التاريخ — اختر يوماً آخر.</span>
            </p>
          )}
        </div>

        {/* Details & Scope Notice */}
        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1 text-xs">
          {detailsText && (
            <p className="font-bold text-slate-700 dark:text-slate-200">{detailsText}</p>
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {scopeNotice}
          </p>
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-black transition-colors"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={!isValidTarget}
            className="btn-interactive inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-black shadow-sm"
          >
            <Check className="w-3.5 h-3.5" />
            <span>تأكيد نقل اليومية</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
