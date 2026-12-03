import React from 'react';
import { formatCurrency, calculateMultiplierCommission } from '../utils/formatters';

/**
 * Unified Client-style Multiplier Commission Control (إضافة + / خصم - / × 0.995).
 * Used consistently in ClientCard, ClientAccountsView, and SuppliersView (شحن باسم المورد).
 */
export function ClientCommissionControl({
  baseAmount = 0,
  mode = 'deduct', // 'none' | 'add' | 'deduct'
  factor = '0.995',
  onToggleMode,
  onSelectMode,
  onChangeFactor,
  allowNone = false,
  compact = true,
  summaryLabel = 'المسجّل',
  className = '',
}) {
  const { finalAmount, commissionAmount, effectiveMode } = calculateMultiplierCommission(
    baseAmount,
    mode,
    factor
  );

  const activeMode = mode === 'none' ? 'none' : effectiveMode;
  const isAdd = activeMode === 'add';
  const isDeduct = activeMode === 'deduct';

  return (
    <div className={`space-y-2 ${className}`}>
      <div
        className={`flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs ${
          compact ? 'px-2.5 py-1.5 inline-flex' : 'p-2.5 justify-between'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">العمولة:</span>

          {allowNone ? (
            <div className="inline-flex items-center bg-slate-200/70 dark:bg-slate-900 p-0.5 rounded-lg gap-0.5">
              <button
                type="button"
                onClick={() => onSelectMode?.('none')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all whitespace-nowrap ${
                  activeMode === 'none'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                بدون
              </button>
              <button
                type="button"
                onClick={() => onSelectMode?.('add')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all whitespace-nowrap ${
                  isAdd
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-emerald-600'
                }`}
              >
                إضافة +
              </button>
              <button
                type="button"
                onClick={() => onSelectMode?.('deduct')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all whitespace-nowrap ${
                  isDeduct
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-rose-600'
                }`}
              >
                خصم -
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onToggleMode}
              className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all whitespace-nowrap ${
                isAdd ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'
              }`}
              title="اضغط للتبديل بين إضافة أو خصم العمولة"
            >
              {isAdd ? 'إضافة +' : 'خصم -'}
            </button>
          )}

          <div
            className={`flex items-center gap-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-0.5 ${
              activeMode === 'none' ? 'opacity-60' : ''
            }`}
          >
            <span className="text-[11px] font-bold text-slate-400 select-none">×</span>
            <input
              type="number"
              step="any"
              value={factor}
              onChange={(e) => onChangeFactor(e.target.value)}
              placeholder={isAdd ? '1.005' : '0.995'}
              title="معامل الحساب (مثال: 0.995 أو 1.005)"
              className="w-16 text-xs font-black font-mono text-center bg-transparent border-none p-0 text-slate-900 dark:text-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
            />
          </div>
        </div>

        {activeMode !== 'none' && commissionAmount > 0 && (
          <span
            className={`text-[11px] font-black font-mono whitespace-nowrap ${
              isAdd ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
            dir="ltr"
          >
            ({isAdd ? '+' : '-'}{formatCurrency(commissionAmount)})
          </span>
        )}
      </div>

      {!compact && activeMode !== 'none' && Number(baseAmount) > 0 && (
        <div
          className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${
            isAdd
              ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span>
            {formatCurrency(Number(baseAmount))} {isAdd ? '+' : '−'} {formatCurrency(commissionAmount)}
          </span>
          <span className="font-black font-mono">
            = {formatCurrency(finalAmount)} {summaryLabel}
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Shared Fixed-Amount / Percentage Commission Box (used in Supplier Payments & Cash Liquidity Purchases).
 */
export function FeeCommissionControl({
  label = 'عمولة (اختياري):',
  baseAmount = 0,
  mode = 'none', // 'none' | 'add' | 'deduct'
  onChangeMode,
  value = '',
  onChangeValue,
  type = 'amount', // 'amount' | 'percent'
  onChangeType,
  tone = 'rose', // 'rose' | 'amber'
  resultLabel = 'الصافي',
}) {
  const raw = Number(baseAmount) || 0;
  const commNum = Number(value) || 0;
  const commAmt = mode !== 'none' && commNum > 0
    ? (type === 'percent' ? (raw * commNum / 100) : commNum)
    : 0;
  const effective = mode === 'deduct' ? Math.max(0, raw - commAmt) : mode === 'add' ? raw + commAmt : raw;

  const isAmber = tone === 'amber';
  const boxCls = isAmber
    ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50'
    : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/50';
  const titleCls = isAmber ? 'text-amber-900 dark:text-amber-200' : 'text-rose-900 dark:text-rose-200';
  const activeBtnCls = isAmber ? 'bg-amber-500 text-white border-amber-500' : 'bg-rose-600 text-white border-rose-600';
  const inactiveBtnCls = isAmber
    ? 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
    : 'bg-white dark:bg-slate-900 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300';
  const inputBorderCls = isAmber ? 'border-amber-200 dark:border-amber-800' : 'border-rose-200 dark:border-rose-800';
  const summaryCls = isAmber
    ? 'bg-amber-100 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
    : 'bg-rose-100 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200';

  return (
    <div className={`p-3 rounded-xl border space-y-2 ${boxCls}`}>
      <label className={`block text-xs font-bold ${titleCls}`}>{label}</label>
      <div className="flex gap-1.5">
        {[
          { v: 'none', text: 'بدون' },
          { v: 'add', text: 'إضافة' },
          { v: 'deduct', text: 'خصم' },
        ].map((opt) => (
          <button
            key={opt.v}
            type="button"
            onClick={() => onChangeMode(opt.v)}
            className={`flex-1 py-1.5 rounded-lg text-[11px] font-black border transition-all ${
              mode === opt.v ? activeBtnCls : inactiveBtnCls
            }`}
          >
            {opt.text}
          </button>
        ))}
      </div>

      {mode !== 'none' && (
        <div className="flex gap-2 items-center">
          <input
            type="number"
            min="0"
            step="any"
            value={value}
            onChange={(e) => onChangeValue(e.target.value)}
            placeholder={type === 'percent' ? 'نسبة %' : 'مبلغ ج.م'}
            className={`flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border ${inputBorderCls} rounded-xl focus:outline-none font-bold`}
          />
          <div className="flex gap-1">
            {[
              { t: 'amount', l: 'ج.م' },
              { t: 'percent', l: '%' },
            ].map(({ t, l }) => (
              <button
                key={t}
                type="button"
                onClick={() => onChangeType(t)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border transition-all ${
                  type === t ? activeBtnCls : inactiveBtnCls
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode !== 'none' && raw > 0 && commNum > 0 && (
        <div className={`p-2 rounded-xl border text-[11px] font-bold flex items-center justify-between gap-2 ${summaryCls}`}>
          <span>
            {formatCurrency(raw)} {mode === 'deduct' ? '−' : '+'} {formatCurrency(commAmt)} عمولة
          </span>
          <span className="font-black">
            = {formatCurrency(effective)} {resultLabel}
          </span>
        </div>
      )}
    </div>
  );
}

export default ClientCommissionControl;
