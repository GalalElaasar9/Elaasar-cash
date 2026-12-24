import React, { useState, useEffect, useRef } from 'react';
import { useDialogPresence } from '../design-system';
import { formatCurrency } from '../utils/formatters';
import NumericInput from './NumericInput';
import { ArrowLeftRight, X, AlertTriangle, CheckCircle2, Coins } from 'lucide-react';

/**
 * Modal for converting Fawry Master main balance (`balance`) into Card & Air balance (`cardAirBalance`)
 * on the same Fawry Master line without changing total liquidity.
 */
export default function FawryCardAirTransferModal({
  account = null,
  onClose,
  onConfirm
}) {
  const dialogRef = useRef(null);
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');

  const isOpen = Boolean(account && account.provider === 'fawry' && account.numberType === 'master');

  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: () => onClose?.()
  });

  useEffect(() => {
    if (isOpen) {
      setAmount('');
      setNotes('');
    }
  }, [isOpen, account?.id]);

  if (!shouldRender || !account) return null;

  const mainBal = Math.max(0, Number(account.balance) || 0);
  const cardAirBal = Math.max(0, Number(account.cardAirBalance) || 0);
  const numAmount = Number(amount) || 0;
  const isOver = numAmount > mainBal;
  const isValid = numAmount > 0 && !isOver;
  const nextMain = Math.max(0, Number((mainBal - numAmount).toFixed(2)));
  const nextCardAir = Number((cardAirBal + numAmount).toFixed(2));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isValid) return;
    const ok = onConfirm?.(account.id, numAmount, notes);
    if (ok !== false) {
      onClose?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && onClose?.()}
      aria-labelledby="fawry-card-air-transfer-title"
      className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-5 bg-gradient-to-r from-blue-600 to-blue-700 text-white flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-2xl bg-white/15 shrink-0">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 id="fawry-card-air-transfer-title" className="text-base sm:text-lg font-black truncate">
              تحويل من الأساسي إلى رصيد كارت وهوا
            </h2>
            <p className="text-xs text-blue-100 truncate">
              {account.label?.trim() || account.phoneNumber} • فوري (ماستر)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onClose?.()}
          className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        {/* Live Before/After Preview Cards */}
        <div className="grid grid-cols-2 gap-3">
          <div className={`p-3 rounded-2xl border ${
            isOver
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800'
              : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50'
          }`}>
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Coins className="w-3.5 h-3.5 text-emerald-600" />
              <span>الرصيد الأساسي</span>
            </span>
            <span className="text-sm sm:text-base font-black font-mono text-emerald-700 dark:text-emerald-300 block mt-1" dir="ltr">
              {formatCurrency(mainBal)}
            </span>
            {numAmount > 0 && (
              <span className={`text-[11px] font-mono font-bold block mt-0.5 ${isOver ? 'text-rose-600' : 'text-slate-500'}`} dir="ltr">
                بعد: {formatCurrency(nextMain)}
              </span>
            )}
          </div>

          <div className="p-3 rounded-2xl border bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/50">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
              <Coins className="w-3.5 h-3.5 text-blue-600" />
              <span>رصيد كارت وهوا</span>
            </span>
            <span className="text-sm sm:text-base font-black font-mono text-blue-700 dark:text-blue-300 block mt-1" dir="ltr">
              {formatCurrency(cardAirBal)}
            </span>
            {numAmount > 0 && !isOver && (
              <span className="text-[11px] font-mono font-bold text-blue-600 dark:text-blue-400 block mt-0.5" dir="ltr">
                بعد: {formatCurrency(nextCardAir)}
              </span>
            )}
          </div>
        </div>

        {/* Amount Input */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            المبلغ المطلوب تحويله (ج.م) <span className="text-rose-500 font-black">*</span>
          </label>
          <div className="relative">
            <NumericInput
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="مثال: 1000"
              className={`w-full pl-12 pr-3.5 py-2.5 text-base font-black bg-slate-50 dark:bg-slate-800 border rounded-xl focus:outline-none focus:ring-2 ${
                isOver
                  ? 'border-rose-500 text-rose-600 focus:ring-rose-500/40'
                  : 'border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white focus:ring-blue-500/40'
              }`}
              required
            />
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
              ج.م
            </span>
          </div>

          {mainBal > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              <button
                type="button"
                onClick={() => setAmount(String(mainBal))}
                className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
              >
                كامل الأساسي ({formatCurrency(mainBal)})
              </button>
              {[500, 1000, 2000, 5000].filter((v) => v <= mainBal).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {formatCurrency(preset)}
                </button>
              ))}
            </div>
          )}

          {isOver && (
            <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>المبلغ أكبر من الرصيد الأساسي المتاح ({formatCurrency(mainBal)})</span>
            </p>
          )}
        </div>

        {/* Optional Notes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات (اختياري)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مثال: تحويل رصيد كروت وهوا لخط الماستر..."
            className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onClose?.()}
            className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={!isValid}
            className={`px-5 py-2.5 rounded-xl font-black text-xs flex items-center gap-1.5 transition-all ${
              isValid
                ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-600/25'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>تأكيد التحويل لكارت وهوا</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
