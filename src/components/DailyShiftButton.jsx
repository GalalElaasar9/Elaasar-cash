import React from 'react';
import { Play, Square } from 'lucide-react';
import { getTodayString } from '../utils/formatters';

/**
 * Compact green daily shift Start/Close button shared across client & supplier headers.
 */
export default function DailyShiftButton({ entity, labelPrefix = 'يومية', onToggle }) {
  const activeShift = entity?.dailyShift?.isActive ? entity.dailyShift : null;
  const isPastMidnight = Boolean(
    activeShift?.businessDate && activeShift.businessDate !== getTodayString()
  );

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.(entity, activeShift);
      }}
      className={`btn-interactive inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black transition-colors shrink-0 ${
        activeShift
          ? isPastMidnight
            ? 'bg-emerald-700 hover:bg-emerald-800 text-white ring-1 ring-amber-400'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
      }`}
      title={
        activeShift
          ? `${labelPrefix} مفتوحة منذ (${activeShift.businessDateLabel} - ${activeShift.startedAtTimeStr}) — اضغط لتقفيل اليومية`
          : `بدء ${labelPrefix} جديدة (كل العمليات القادمة تُحسب في يوم البدء حتى تقفلها)`
      }
    >
      {activeShift ? (
        <>
          <Square className="w-2.5 h-2.5 fill-current shrink-0" />
          <span>تقفيل اليوم</span>
        </>
      ) : (
        <>
          <Play className="w-2.5 h-2.5 fill-current shrink-0" />
          <span>بدء يوم</span>
        </>
      )}
    </button>
  );
}
