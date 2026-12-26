import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getPaginationItems } from '../utils/formatters';

/**
 * Compact shared pagination bar for Quick Sell & Quick Purchase tables.
 * Only renders when totalItems exceeds pageSize (default: 10).
 */
export default function QuickSectionPagination({
  totalItems = 0,
  pageSize = 10,
  currentPage = 1,
  onPageChange,
  accent = 'emerald'
}) {
  if (totalItems <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);
  const pageItems = getPaginationItems(safePage, totalPages);
  const activeCls =
    accent === 'red'
      ? 'bg-red-600 text-white border-red-600'
      : 'bg-emerald-600 text-white border-emerald-600';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
      <span className="font-bold text-slate-500 dark:text-slate-400">
        عرض <span className="font-mono font-black text-slate-800 dark:text-slate-200">{startIdx}–{endIdx}</span> من{' '}
        <span className="font-mono font-black text-slate-800 dark:text-slate-200">{totalItems}</span>
      </span>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          title="الصفحة السابقة"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>

        {pageItems.map((item) =>
          typeof item === 'number' ? (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              className={`min-w-[24px] h-6 px-1.5 rounded-lg font-mono font-black border transition-colors ${
                safePage === item
                  ? activeCls
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {item}
            </button>
          ) : (
            <span key={item} className="px-1 text-slate-400 font-bold">
              ...
            </span>
          )
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          title="الصفحة التالية"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
