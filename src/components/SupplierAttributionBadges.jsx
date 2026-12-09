import React from 'react';
import { Popover } from '../design-system';
import { formatCompactRerouteText } from '../utils/rechargeReroute';
import { Truck, ArrowLeftRight, ChevronDown } from 'lucide-react';

/**
 * Compact supplier & reroute attribution badges.
 * Displays at most one primary badge inline and collapses additional suppliers/reroutes
 * into a Top-Layer Popover so client cards and table rows never stack vertically.
 */
export default function SupplierAttributionBadges({
  supplierAttributions = [],
  rerouteAttributions = [],
  compact = false,
  className = ''
}) {
  const safeSuppliers = Array.isArray(supplierAttributions) ? supplierAttributions.filter(Boolean) : [];
  const safeReroutes = Array.isArray(rerouteAttributions) ? rerouteAttributions.filter(Boolean) : [];
  const totalCount = safeSuppliers.length + safeReroutes.length;

  if (totalCount === 0) return null;

  const primarySupplier = safeSuppliers[0] || null;
  const primaryReroute = !primarySupplier ? safeReroutes[0] : null;
  const extraCount = totalCount - 1;

  const allSummaryTitle = [
    ...safeSuppliers.map((sa) => `محوّل من ${sa.supplierName}`),
    ...safeReroutes.map((rr) => formatCompactRerouteText(rr))
  ].join(' • ');

  return (
    <div className={`inline-flex flex-wrap items-center gap-1 max-w-full ${className}`}>
      {primarySupplier && (
        <span
          className={`inline-flex items-center gap-1 ${
            compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[10px]'
          } rounded-md font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 max-w-[155px] sm:max-w-[180px]`}
          title={`محوّل من ${primarySupplier.supplierName}`}
        >
          <Truck className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0`} />
          <span className="truncate">محوّل من {primarySupplier.supplierName}</span>
        </span>
      )}

      {primaryReroute && (
        <span
          className={`inline-flex items-center gap-1 ${
            compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[10px]'
          } rounded-md font-black bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 max-w-[165px] sm:max-w-[190px]`}
          title={primaryReroute}
        >
          <ArrowLeftRight className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0`} />
          <span className="truncate">{formatCompactRerouteText(primaryReroute)}</span>
        </span>
      )}

      {extraCount > 0 && (
        <Popover
          variant="menu"
          size="md"
          placement="bottom-start"
          className="p-2 w-64 max-w-[calc(100vw-2rem)]"
          trigger={({ triggerProps, isOpen }) => (
            <button
              type="button"
              {...triggerProps}
              onClick={(e) => {
                e.stopPropagation();
                triggerProps.onClick?.(e);
              }}
              className="btn-interactive inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 whitespace-nowrap"
              title={allSummaryTitle}
            >
              <span>
                +{extraCount}{' '}
                {safeSuppliers.length > 1 && safeReroutes.length === 0
                  ? extraCount === 1
                    ? 'مورد آخر'
                    : 'موردين'
                  : 'آخرين'}
              </span>
              <ChevronDown className={`w-2.5 h-2.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        >
          {() => (
            <div className="space-y-1.5">
              <div className="text-[11px] font-black text-slate-600 dark:text-slate-300 px-1 pb-1 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span>مصادر التحويل والعمليات</span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {totalCount}
                </span>
              </div>
              <div className="max-h-52 overflow-y-auto space-y-1 pr-0.5">
                {safeSuppliers.map((sa, idx) => (
                  <div
                    key={`sup-pop-${idx}`}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-blue-50/70 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200/80 dark:border-blue-800/70"
                  >
                    <Truck className="w-3 h-3 shrink-0 text-blue-600 dark:text-blue-400" />
                    <span className="break-words">محوّل من {sa.supplierName}</span>
                  </div>
                ))}
                {safeReroutes.map((auditText, idx) => (
                  <div
                    key={`rr-pop-${idx}`}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border border-indigo-200/80 dark:border-indigo-800/70"
                    title={auditText}
                  >
                    <ArrowLeftRight className="w-3 h-3 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span className="break-words">{formatCompactRerouteText(auditText)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}
