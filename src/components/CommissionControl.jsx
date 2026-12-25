import React, { useState } from 'react';
import { formatCurrency, calculateMultiplierCommission, toggleCommissionFactor } from '../utils/formatters';
import NumericInput from './NumericInput';

/**
 * Shared React hook for the unified multiplier Commission Control (بدون | إضافة + | خصم - | × 0.995).
 */
export function useClientCommission(
  defaultMode = 'none',
  defaultFactor = '0.995',
  { allowDeduct = true, allowAdd = true } = {}
) {
  const [mode, setMode] = useState(defaultMode);
  const [factor, setFactor] = useState(defaultFactor);

  const selectMode = (nextMode) => {
    if (!allowDeduct && nextMode === 'deduct') return;
    if (!allowAdd && nextMode === 'add') return;
    setMode(nextMode);
    if (nextMode !== 'none') {
      setFactor((prev) => toggleCommissionFactor(prev, nextMode));
    }
  };

  const changeFactor = (val) => {
    setFactor(val);
    if (val === '' || val === '0' || val === '0.' || val === '1' || val === '1.') {
      return;
    }
    const n = Number(val);
    if (isNaN(n) || n <= 0 || n === 1) {
      return;
    }
    if (n >= 0.5) {
      if (!allowDeduct && n < 1) {
        setMode('add');
      } else if (!allowAdd && n > 1) {
        setMode('deduct');
      } else {
        setMode(n < 1 ? 'deduct' : 'add');
      }
    } else if (mode === 'none') {
      setMode(allowDeduct ? 'deduct' : 'add');
    }
  };

  const reset = (nextMode = defaultMode, nextFactor = defaultFactor) => {
    setMode(nextMode);
    setFactor(nextFactor);
  };

  return { mode, setMode, factor, setFactor, selectMode, changeFactor, reset };
}

/**
 * Unified Client-style Multiplier Commission Control (بدون | إضافة + | خصم - / × 0.995).
 * Used consistently across Clients, Suppliers, and Purchases popups.
 */
export function ClientCommissionControl({
  baseAmount = 0,
  commission = null,
  mode = 'deduct', // 'none' | 'add' | 'deduct'
  factor = '0.995',
  onToggleMode,
  onSelectMode,
  onChangeFactor,
  allowNone = false,
  allowAdd = true,
  allowDeduct = true,
  compact = true,
  title = 'العمولة:',
  summaryLabel = 'المسجّل',
  className = '',
}) {
  const resolvedMode = commission ? commission.mode : mode;
  const resolvedFactor = commission ? commission.factor : factor;
  const handleSelectMode = commission ? commission.selectMode : onSelectMode;
  const handleChangeFactor = commission ? commission.changeFactor : onChangeFactor;

  const { finalAmount, commissionAmount, effectiveMode } = calculateMultiplierCommission(
    baseAmount,
    resolvedMode,
    resolvedFactor
  );

  const activeMode = resolvedMode === 'none' ? 'none' : effectiveMode;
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
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{title}</span>

          {allowNone ? (
            <div className="inline-flex items-center bg-slate-200/70 dark:bg-slate-900 p-0.5 rounded-lg gap-0.5">
              <button
                type="button"
                onClick={() => handleSelectMode?.('none')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all whitespace-nowrap ${
                  activeMode === 'none'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                بدون
              </button>
              {allowAdd && (
                <button
                  type="button"
                  onClick={() => handleSelectMode?.('add')}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all whitespace-nowrap ${
                    isAdd
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-emerald-600'
                  }`}
                >
                  إضافة +
                </button>
              )}
              {allowDeduct && (
                <button
                  type="button"
                  onClick={() => handleSelectMode?.('deduct')}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-black transition-all whitespace-nowrap ${
                    isDeduct
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-rose-600'
                  }`}
                >
                  خصم -
                </button>
              )}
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
            <NumericInput
              value={resolvedFactor}
              onFocus={(e) => e.target.select()}
              onChange={(e) => handleChangeFactor?.(e.target.value)}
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
          <NumericInput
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

/**
 * Computes configurable InstaPay transfer fee (default 5 per 1000 = 0.5%).
 */
export function calculateInstapayFee(amount, ratePerThousand = 5) {
  const base = Math.max(0, Number(amount) || 0);
  const parsed = Number(ratePerThousand);
  const rateNum = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  const feeAmount = Number(((base * rateNum) / 1000).toFixed(2));
  const totalWithFee = Number((base + feeAmount).toFixed(2));
  return { base, rateNum, feeAmount, totalWithFee };
}

/**
 * Shared InstaPay Per-1000 Fee Control (افتراضي 5 / 1000 وقابل للتعديل من صاحب المحل).
 */
export function InstapayFeeControl({
  amount = 0,
  ratePerThousand = '5',
  onChangeRate,
  label = 'رسوم تحويل إنستاباي (لكل 1000 ج.م):',
  className = '',
}) {
  const { base, rateNum, feeAmount, totalWithFee } = calculateInstapayFee(amount, ratePerThousand);

  return (
    <div
      className={`p-3 rounded-2xl bg-blue-50/75 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-900/50 space-y-2 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-black text-blue-900 dark:text-blue-200">
          {label}
        </label>
        <div className="flex items-center gap-1">
          {[0, 3, 5, 10].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onChangeRate?.(String(preset))}
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black font-mono border transition-all ${
                Number(ratePerThousand) === preset
                  ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                  : 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100/70'
              }`}
            >
              {preset === 0 ? 'بدون' : `${preset}/1000`}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <NumericInput
            value={ratePerThousand}
            onChange={(e) => onChangeRate?.(e.target.value)}
            placeholder="5"
            dir="ltr"
            className="w-full px-3 py-1.5 text-xs sm:text-sm font-black font-mono text-center bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl text-blue-900 dark:text-blue-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
            لكل 1000 ج.م
          </span>
        </div>

        <div className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-xs font-black font-mono text-blue-700 dark:text-blue-300 shrink-0" dir="ltr">
          +{formatCurrency(feeAmount)}
        </div>
      </div>

      {base > 0 && (
        <div className="px-3 py-2 rounded-xl bg-blue-100/80 dark:bg-blue-950/60 border border-blue-300/80 dark:border-blue-800 text-[11px] font-bold text-blue-900 dark:text-blue-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {formatCurrency(base)} + رسوم ({rateNum}/1000 = {formatCurrency(feeAmount)})
          </span>
          <span className="font-black font-mono">
            = {formatCurrency(totalWithFee)} إجمالي الخصم من إنستاباي
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Dual supplier & client commission selector for supplier-to-client transfers,
 * computing both sides' effective amounts and the shop owner's live net profit.
 */
export function SupplierClientCommissionPanel({
  baseAmount = 0,
  supplierCommission,
  clientCommission,
  supplierMode = 'none',
  supplierFactor = '0.995',
  onSelectSupplierMode,
  onChangeSupplierFactor,
  clientMode = 'none',
  clientFactor = '0.995',
  onSelectClientMode,
  onChangeClientFactor,
  sourceTitle = 'نسبة المورد:',
  sourceSummaryLabel = 'للمورد',
  sourceTotalLabel = 'المستحق للمورد',
  clientTitle = 'نسبة العميل:',
  clientSummaryLabel = 'على العميل',
  clientTotalLabel = 'المطلوب على العميل',
  className = '',
}) {
  const base = Number(baseAmount) || 0;
  const supMode = supplierCommission ? supplierCommission.mode : supplierMode;
  const supFactor = supplierCommission ? supplierCommission.factor : supplierFactor;
  const cliMode = clientCommission ? clientCommission.mode : clientMode;
  const cliFactor = clientCommission ? clientCommission.factor : clientFactor;

  const supCalc = calculateMultiplierCommission(base, supMode, supFactor);
  const cliCalc = calculateMultiplierCommission(base, cliMode, cliFactor);
  const shopProfit = Number((cliCalc.finalAmount - supCalc.finalAmount).toFixed(2));

  return (
    <div className={`p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2.5 ${className}`}>
      <ClientCommissionControl
        compact={false}
        allowNone
        title={sourceTitle}
        baseAmount={base}
        commission={supplierCommission}
        mode={supplierMode}
        factor={supplierFactor}
        onSelectMode={onSelectSupplierMode}
        onChangeFactor={onChangeSupplierFactor}
        summaryLabel={sourceSummaryLabel}
      />

      <ClientCommissionControl
        compact={false}
        allowNone
        title={clientTitle}
        baseAmount={base}
        commission={clientCommission}
        mode={clientMode}
        factor={clientFactor}
        onSelectMode={onSelectClientMode}
        onChangeFactor={onChangeClientFactor}
        summaryLabel={clientSummaryLabel}
      />

      {base > 0 && (
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
            <span className="block text-[10px] font-bold text-slate-500">{sourceTotalLabel}</span>
            <span className="font-mono text-xs font-black text-blue-700 dark:text-blue-300" dir="ltr">
              {formatCurrency(supCalc.finalAmount)}
            </span>
          </div>
          <div className="px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
            <span className="block text-[10px] font-bold text-slate-500">{clientTotalLabel}</span>
            <span className="font-mono text-xs font-black text-slate-900 dark:text-white" dir="ltr">
              {formatCurrency(cliCalc.finalAmount)}
            </span>
          </div>
          <div
            className={`px-2.5 py-2 rounded-xl border text-center ${
              shopProfit > 0
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
                : shopProfit < 0
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
            }`}
          >
            <span className="block text-[10px] font-bold text-slate-500">ربح المحل</span>
            <span
              className={`font-mono text-xs font-black ${
                shopProfit > 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : shopProfit < 0
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
              dir="ltr"
            >
              {shopProfit > 0 ? `+${formatCurrency(shopProfit)}` : formatCurrency(shopProfit)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default ClientCommissionControl;
