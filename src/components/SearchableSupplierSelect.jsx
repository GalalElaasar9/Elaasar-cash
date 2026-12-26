import React, { useState, useMemo } from 'react';
import { Search, Truck, Check, X, Phone } from 'lucide-react';
import { formatPhone, cleanEgyptianPhone, convertArabicDigits, formatCommissionBadgeText, resolveEntityCommissionPreset } from '../utils/formatters';

/**
 * Searchable supplier selector showing supplier phone and saved default commission rate.
 */
export default function SearchableSupplierSelect({
  suppliers = [],
  selectedSupplierId = '',
  onSelectSupplier,
  placeholder = 'ابحث باسم المورد أو رقم هاتفه...',
  accentColor = 'blue', // 'blue' | 'emerald'
  allowClear = false,
  clearLabel = '-- كتابة اسم مورد / موزع آخر يدوياً --'
}) {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredSuppliers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return suppliers;
    const normQ = convertArabicDigits(q);
    const digitQ = normQ.replace(/\D/g, '');
    const cleanQ = cleanEgyptianPhone(normQ);
    return suppliers.filter(s =>
      (s.name || '').toLowerCase().includes(q) ||
      (s.phone || '').includes(normQ) ||
      (s.whatsappPhone || '').includes(normQ) ||
      (digitQ && (s.phone || '').replace(/\D/g, '').includes(digitQ)) ||
      (digitQ && (s.whatsappPhone || '').replace(/\D/g, '').includes(digitQ)) ||
      (cleanQ && cleanEgyptianPhone(s.phone || '').includes(cleanQ)) ||
      (cleanQ && cleanEgyptianPhone(s.whatsappPhone || '').includes(cleanQ))
    );
  }, [suppliers, searchTerm]);

  const selectedSupplier = useMemo(
    () => suppliers.find(s => s.id === selectedSupplierId) || null,
    [suppliers, selectedSupplierId]
  );

  const selectedPreset = resolveEntityCommissionPreset(selectedSupplier);
  const selectedBadge = formatCommissionBadgeText(selectedPreset.mode, selectedPreset.factor);

  const borderActive =
    accentColor === 'emerald'
      ? 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100'
      : 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100';

  const badgeCls =
    accentColor === 'emerald'
      ? 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
      : 'bg-blue-100 dark:bg-blue-900/70 text-blue-700 dark:text-blue-200 border-blue-200 dark:border-blue-800';

  if (suppliers.length === 0) {
    return (
      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800">
        لا يوجد موردون مسجلون حالياً — أضف مورداً أولاً من تبويب «حسابات الموردين».
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {/* Search Box */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && filteredSuppliers.length > 0) {
              e.preventDefault();
              onSelectSupplier?.(filteredSuppliers[0].id);
            }
          }}
          placeholder={`${placeholder} (${suppliers.length})`}
          className="w-full pr-8 pl-8 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
        />
        {searchTerm && (
          <button
            type="button"
            onClick={() => setSearchTerm('')}
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute left-2 top-1/2 -translate-y-1/2"
            title="مسح البحث"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Currently Selected Summary Bar */}
      {selectedSupplier && (
        <div className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-between gap-2 ${borderActive}`}>
          <div className="flex items-center gap-1.5 min-w-0">
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">المورد المختار: {selectedSupplier.name}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {selectedBadge && (
              <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono border shrink-0 ${badgeCls}`} dir="ltr">
                {selectedBadge}
              </span>
            )}
            {allowClear && (
              <button
                type="button"
                onClick={() => onSelectSupplier?.('')}
                className="p-0.5 rounded-md hover:bg-white/60 dark:hover:bg-slate-800 text-slate-500 hover:text-rose-600 transition-colors"
                title="إلغاء اختيار المورد المسجل"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Searchable Supplier List */}
      <div className="max-h-48 overflow-y-auto space-y-1 p-1 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700">
        {allowClear && (
          <button
            type="button"
            onClick={() => onSelectSupplier?.('')}
            className={`w-full px-2.5 py-1.5 rounded-lg text-right flex items-center justify-between gap-2 text-xs transition-all border ${
              !selectedSupplierId
                ? borderActive
                : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                !selectedSupplierId ? 'bg-blue-600 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-transparent'
              }`}>
                <Check className="w-3 h-3" />
              </span>
              <span className="font-bold truncate">{clearLabel}</span>
            </div>
          </button>
        )}
        {filteredSuppliers.length === 0 ? (
          <div className="py-3 text-center text-[11px] text-slate-400 font-bold">
            لا يوجد مورد مطابق لـ «{searchTerm}»
          </div>
        ) : (
          filteredSuppliers.map((sup) => {
            const isSelected = sup.id === selectedSupplierId;
            const preset = resolveEntityCommissionPreset(sup);
            const rateBadge = formatCommissionBadgeText(preset.mode, preset.factor);
            return (
              <button
                key={sup.id}
                type="button"
                onClick={() => onSelectSupplier?.(sup.id)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-right flex items-center justify-between gap-2 text-xs transition-all border ${
                  isSelected
                    ? borderActive
                    : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 ${
                    isSelected ? 'bg-blue-600 text-white' : 'bg-slate-200/80 dark:bg-slate-700 text-transparent'
                  }`}>
                    <Check className="w-3 h-3" />
                  </span>
                  <span className="font-black truncate">{sup.name}</span>
                  {sup.phone && (
                    <span className="text-[10px] font-mono text-slate-400 inline-flex items-center gap-0.5 shrink-0" dir="ltr">
                      <Phone className="w-2.5 h-2.5" />
                      {formatPhone(sup.phone)}
                    </span>
                  )}
                </div>

                {rateBadge && (
                  <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black font-mono border shrink-0 ${badgeCls}`} dir="ltr">
                    {rateBadge}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
