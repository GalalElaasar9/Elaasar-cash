import React, { useState, useMemo } from 'react';
import { Popover } from '../design-system';
import { formatBusinessDayArabic } from '../utils/formatters';
import { Calendar, ChevronDown, Check, Search } from 'lucide-react';

/**
 * Compact responsive bar for quick day selection in ClientDetailsView & SupplierDetailsView.
 * Renders up to `maxInlineChips` quick day pills inline and collapses overflow days
 * into a searchable scrollable Popover so dozens of historical days never break the layout.
 */
export default function ActiveDaysFilterBar({
  availableDayKeys = [],
  selectedDayKey = '',
  onSelectDay,
  accent = 'indigo', // 'indigo' | 'blue'
  maxInlineChips = 4
}) {
  const [daySearch, setDaySearch] = useState('');

  const safeDays = useMemo(
    () => Array.from(new Set((availableDayKeys || []).filter(Boolean))),
    [availableDayKeys]
  );

  const visibleChips = useMemo(() => {
    const base = safeDays.slice(0, maxInlineChips);
    if (selectedDayKey && selectedDayKey !== 'all' && safeDays.includes(selectedDayKey) && !base.includes(selectedDayKey)) {
      return [selectedDayKey, ...base.slice(0, Math.max(1, maxInlineChips - 1))];
    }
    return base;
  }, [safeDays, selectedDayKey, maxInlineChips]);

  const filteredPopoverDays = useMemo(() => {
    const q = daySearch.trim().toLowerCase();
    if (!q) return safeDays;
    return safeDays.filter((dk) => {
      const label = formatBusinessDayArabic(dk).toLowerCase();
      return dk.toLowerCase().includes(q) || label.includes(q);
    });
  }, [safeDays, daySearch]);

  if (safeDays.length === 0) return null;

  const hasOverflow = safeDays.length > maxInlineChips;
  const activeChipClasses =
    accent === 'blue'
      ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200 border border-blue-300 dark:border-blue-700 font-black'
      : 'bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 border border-indigo-300 dark:border-indigo-700 font-black';
  const hoverChipClasses =
    accent === 'blue'
      ? 'hover:border-blue-300 dark:hover:border-blue-700'
      : 'hover:border-indigo-300 dark:hover:border-indigo-700';

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <span className="text-[11px] font-bold text-slate-400 shrink-0 whitespace-nowrap inline-flex items-center gap-1">
          <span>أيام بها يوميات/عمليات</span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {safeDays.length}
          </span>
          <span>:</span>
        </span>

        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 py-0.5">
          {visibleChips.map((dk) => (
            <button
              key={dk}
              type="button"
              onClick={() => onSelectDay?.(dk)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap shrink-0 ${
                selectedDayKey === dk
                  ? activeChipClasses
                  : `bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 ${hoverChipClasses}`
              }`}
            >
              {formatBusinessDayArabic(dk)}
            </button>
          ))}
        </div>
      </div>

      {hasOverflow && (
        <Popover
          variant="menu"
          size="md"
          placement="bottom-end"
          className="p-2 w-72 max-w-[calc(100vw-2rem)]"
          trigger={({ triggerProps, isOpen }) => (
            <button
              type="button"
              {...triggerProps}
              onClick={(e) => {
                setDaySearch('');
                triggerProps.onClick?.(e);
              }}
              className="btn-interactive w-full sm:w-auto inline-flex items-center justify-between sm:justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-black bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shrink-0 whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span>كل الأيام ({safeDays.length})</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        >
          {({ close }) => (
            <div className="space-y-2">
              {safeDays.length > 2 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={daySearch}
                    onChange={(e) => setDaySearch(e.target.value)}
                    placeholder="ابحث بالتاريخ..."
                    className="w-full pr-8 pl-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              )}

              <div className="max-h-60 overflow-y-auto overscroll-contain space-y-0.5 pr-0.5">
                {filteredPopoverDays.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-slate-400 font-bold">
                    لا توجد أيام مطابقة للبحث
                  </div>
                ) : (
                  filteredPopoverDays.map((dk) => {
                    const isSelected = selectedDayKey === dk;
                    return (
                      <button
                        key={dk}
                        type="button"
                        onClick={() => {
                          onSelectDay?.(dk);
                          close();
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-right text-xs transition-colors ${
                          isSelected
                            ? activeChipClasses
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="block truncate">{formatBusinessDayArabic(dk)}</span>
                          <span className="block font-mono text-[10px] opacity-65" dir="ltr">
                            {dk}
                          </span>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}
