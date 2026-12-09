import React, { useState, useMemo } from 'react';
import { Popover } from '../design-system';
import { ChevronDown, Check, Search, Users, Truck } from 'lucide-react';

/**
 * Professional searchable, max-height bounded Popover switcher replacing native <select>
 * in ClientDetailsView and SupplierDetailsView.
 */
export default function EntitySwitcherPopover({
  items = [],
  selectedId = '',
  onSelect,
  kind = 'client', // 'client' | 'supplier'
  accent = 'indigo' // 'indigo' | 'blue'
}) {
  const [query, setQuery] = useState('');

  const safeItems = Array.isArray(items) ? items : [];
  const selectedItem = safeItems.find((it) => it?.id === selectedId) || safeItems[0] || null;

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return safeItems;
    return safeItems.filter((it) => (it?.name || '').toLowerCase().includes(q));
  }, [safeItems, query]);

  if (safeItems.length <= 1) return null;

  const isSupplier = kind === 'supplier';
  const activeItemClasses =
    accent === 'blue'
      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800 font-black'
      : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 font-black';
  const avatarGradient = isSupplier
    ? 'from-blue-600 to-indigo-600'
    : 'from-red-600 to-rose-600';

  return (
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
            setQuery('');
            triggerProps.onClick?.(e);
          }}
          className="btn-interactive w-full sm:w-auto sm:min-w-[190px] sm:max-w-[250px] inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white transition-colors"
          title={isSupplier ? 'التبديل السريع بين الموردين' : 'التبديل السريع بين العملاء'}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className={`w-6 h-6 rounded-lg bg-gradient-to-br ${avatarGradient} text-white text-[11px] font-black flex items-center justify-center shrink-0 shadow-2xs`}>
              {selectedItem?.name?.charAt(0) || (isSupplier ? 'م' : 'ع')}
            </span>
            <span className="truncate font-black">{selectedItem?.name || 'اختر'}</span>
            {selectedItem?.dailyShift?.isActive && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" title="يومية مفتوحة حالياً" />
            )}
          </span>
          <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      )}
    >
      {({ close }) => (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100 dark:border-slate-800 text-[11px] font-black text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              {isSupplier ? <Truck className="w-3.5 h-3.5 text-blue-500" /> : <Users className="w-3.5 h-3.5 text-indigo-500" />}
              <span>{isSupplier ? 'قائمة الموردين' : 'قائمة العملاء'}</span>
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {safeItems.length}
            </span>
          </div>

          {safeItems.length > 2 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isSupplier ? 'ابحث باسم المورد...' : 'ابحث باسم العميل...'}
                autoFocus
                className="w-full pr-8 pl-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          )}

          <div className="max-h-60 overflow-y-auto overscroll-contain space-y-1 pr-0.5">
            {filteredItems.length === 0 ? (
              <div className="py-4 text-center text-[11px] font-bold text-slate-400">
                لا توجد نتائج مطابقة
              </div>
            ) : (
              filteredItems.map((it) => {
                const isSelected = it.id === selectedItem?.id;
                const closingsCount = (it.dailyClosings || []).length;
                const isOpenShift = Boolean(it.dailyShift?.isActive);
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      onSelect?.(it.id);
                      close();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-right text-xs transition-colors ${
                      isSelected
                        ? activeItemClasses
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent font-bold'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0 ${
                          isSelected
                            ? `bg-gradient-to-br ${avatarGradient} text-white`
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {it.name?.charAt(0) || (isSupplier ? 'م' : 'ع')}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-black">{it.name}</div>
                        <div className="flex items-center gap-1.5 text-[10px] opacity-70 font-medium">
                          <span>{closingsCount} يومية</span>
                          {!isSupplier && Array.isArray(it.wallets) && (
                            <span>• {it.wallets.length} رقم</span>
                          )}
                          {isOpenShift && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 font-black">
                              • مفتوحة
                            </span>
                          )}
                        </div>
                      </div>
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
  );
}
