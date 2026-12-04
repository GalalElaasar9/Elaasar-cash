import React from 'react';
import { EGYPTIAN_CARRIERS, getEgyptianCarrier } from '../utils/formatters';

const ACTIVE_PILL_STYLES = {
  rose: 'bg-rose-600 text-white border-rose-600 shadow-xs',
  emerald: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  orange: 'bg-orange-500 text-white border-orange-500 shadow-xs',
  purple: 'bg-purple-600 text-white border-purple-600 shadow-xs'
};

/**
 * Reusable Egyptian carrier picker: auto-suggests carrier from the number prefix
 * (010/011/012/015) while allowing manual override when a number is ported (e.g. 011 Vodafone).
 */
export default function CarrierSelector({ phoneNumber, value = '', onChange }) {
  const suggested = getEgyptianCarrier(phoneNumber);
  const effective = getEgyptianCarrier(phoneNumber, value);
  const activeId = effective?.id || '';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
          نوع الشبكة / المحفظة (مقترح تلقائياً ويمكن تغييره):
        </span>
        {effective?.isCustom && suggested && (
          <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
            محوّل عن {suggested.shortName}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {EGYPTIAN_CARRIERS.map((c) => {
          const isSelected = activeId === c.id;
          const isSuggested = suggested?.id === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onChange(c.id)}
              className={`px-2 py-1.5 rounded-xl text-[11px] font-black border transition-all flex items-center justify-center gap-1 ${
                isSelected
                  ? ACTIVE_PILL_STYLES[c.color] || 'bg-red-600 text-white border-red-600'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
              title={isSuggested ? `مقترح تلقائياً للبادئة ${c.code}` : `اختيار ${c.name}`}
            >
              <span>{c.shortName}</span>
              {isSuggested && !isSelected && (
                <span className="text-[9px] opacity-60 font-mono">({c.code})</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
