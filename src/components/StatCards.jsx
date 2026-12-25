import React, { useState } from 'react';
import { useCash } from '../context/CashContext';
import { formatCurrency, formatNumber } from '../utils/formatters';
import {
  ShieldCheck,
  TrendingUp,
  Activity,
  Users,
  ArrowUpRight
} from 'lucide-react';

export default function StatCards({ onSelectDailyTab }) {
  const {
    globalRemainingLimit,
    globalTotalLimit,
    todayTotalAmount,
    todayTransactions,
    totalClientsCount,
    totalWalletsCount
  } = useCash();

  const [openCardKeys, setOpenCardKeys] = useState([]);

  const toggleCard = (key) => {
    setOpenCardKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const totalUsedPercent = globalTotalLimit > 0 && Number.isFinite(globalRemainingLimit)
    ? Math.min(100, Math.max(0, Math.round(((globalTotalLimit - globalRemainingLimit) / globalTotalLimit) * 100)))
    : 0;
  const availPercent = 100 - totalUsedPercent;

  const iconButtons = [
    {
      key: 'limit',
      title: 'إجمالي الليميت المتبقي',
      Icon: ShieldCheck,
      activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
      idleCls: 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 border-slate-200 dark:border-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
    },
    {
      key: 'today_amount',
      title: 'تحويلات اليوم',
      Icon: TrendingUp,
      activeCls: 'bg-rose-600 text-white border-rose-600 shadow-xs',
      idleCls: 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 border-slate-200 dark:border-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40'
    },
    {
      key: 'today_count',
      title: 'عدد تحويلات اليوم',
      Icon: Activity,
      activeCls: 'bg-blue-600 text-white border-blue-600 shadow-xs',
      idleCls: 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 border-slate-200 dark:border-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40'
    },
    {
      key: 'clients',
      title: 'دليل العملاء والخطوط',
      Icon: Users,
      activeCls: 'bg-amber-600 text-white border-amber-600 shadow-xs',
      idleCls: 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 border-slate-200 dark:border-slate-800 hover:bg-amber-50 dark:hover:bg-amber-950/40'
    }
  ];

  return (
    <div className="mb-3 space-y-2.5 animate-view-fade">
      {/* Compact Icon Bar */}
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {iconButtons.map(({ key, title, Icon, activeCls, idleCls }) => {
          const isOpen = openCardKeys.includes(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleCard(key)}
              title={title}
              aria-label={title}
              aria-pressed={isOpen}
              className={`p-2 rounded-xl border transition-all ${isOpen ? activeCls : idleCls}`}
            >
              <Icon className="w-4 h-4" />
            </button>
          );
        })}
      </div>

      {/* Expanded Stat Cards (shown only for clicked icons) */}
      {openCardKeys.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
          {openCardKeys.includes('limit') && (
            <div className="card-hover relative overflow-hidden bg-white dark:bg-slate-900/90 p-3 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 leading-snug">
                    إجمالي الليميت المتبقي
                  </span>
                  <div className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/40 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                </div>
                <div className="text-sm sm:text-lg font-black text-slate-900 dark:text-white tracking-tight font-mono tabular-nums leading-tight break-words" dir="ltr">
                  {formatCurrency(globalRemainingLimit)}
                </div>
              </div>
              <div>
                <div className="mt-2 flex flex-wrap items-center justify-between text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 gap-x-2">
                  <span>من: {formatCurrency(globalTotalLimit)}</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {availPercent}% متاح
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden p-0.5">
                  <div
                    className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${availPercent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {openCardKeys.includes('today_amount') && (
            <div
              onClick={onSelectDailyTab}
              className="card-hover cursor-pointer relative overflow-hidden bg-white dark:bg-slate-900/90 p-3 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm group flex flex-col justify-between min-w-0"
            >
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1 leading-snug">
                    <span>تحويلات اليوم</span>
                    <ArrowUpRight className="w-3 h-3 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity hidden sm:inline shrink-0" />
                  </span>
                  <div className="p-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-900/40 shrink-0">
                    <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                </div>
                <div className="text-sm sm:text-lg font-black text-rose-600 dark:text-rose-400 tracking-tight font-mono tabular-nums leading-tight break-words" dir="ltr">
                  {formatCurrency(todayTotalAmount)}
                </div>
              </div>
              <div>
                <div className="mt-2 flex flex-wrap items-center justify-between text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 gap-x-2">
                  <span>مخصومة من المحافظ</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400 shrink-0">
                    المبيعات ←
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden p-0.5">
                  <div className="bg-rose-500 h-full rounded-full w-full" />
                </div>
              </div>
            </div>
          )}

          {openCardKeys.includes('today_count') && (
            <div
              onClick={onSelectDailyTab}
              className="card-hover cursor-pointer relative overflow-hidden bg-white dark:bg-slate-900/90 p-3 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm group flex flex-col justify-between min-w-0"
            >
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 leading-snug">
                    عدد تحويلات اليوم
                  </span>
                  <div className="p-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900/40 shrink-0">
                    <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                </div>
                <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  {formatNumber(todayTransactions.length)}{' '}
                  <span className="text-[11px] sm:text-sm font-semibold text-slate-400">تحويلة</span>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 gap-x-2 pt-1">
                <span>المتوسط:</span>
                <span className="font-bold text-blue-600 dark:text-blue-400 font-mono shrink-0" dir="ltr">
                  {todayTransactions.length > 0
                    ? formatCurrency(Math.round(todayTotalAmount / todayTransactions.length))
                    : '0 ج.م'}
                </span>
              </div>
            </div>
          )}

          {openCardKeys.includes('clients') && (
            <div className="card-hover relative overflow-hidden bg-white dark:bg-slate-900/90 p-3 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col justify-between min-w-0">
              <div>
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 leading-snug">
                    دليل العملاء والخطوط
                  </span>
                  <div className="p-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900/40 shrink-0">
                    <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </div>
                </div>
                <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                  {formatNumber(totalClientsCount)}{' '}
                  <span className="text-[11px] sm:text-sm font-semibold text-slate-400">عميل</span>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 gap-x-2 pt-1">
                <span>المحافظ:</span>
                <span className="font-black text-amber-600 dark:text-amber-400 shrink-0">
                  {totalWalletsCount} رقم
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
