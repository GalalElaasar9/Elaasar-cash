import React, { useState, useMemo } from 'react';
import { Search, Users, X, Phone } from 'lucide-react';
import { formatPhone, cleanEgyptianPhone, convertArabicDigits, normalizeClientTier } from '../utils/formatters';

/**
 * Searchable registered-client selector supporting VIP (كبار العملاء) and Regular (العملاء العاديين) tiers.
 */
export default function SearchableClientSelect({
  clients = [],
  selectedClientId = '',
  onSelectClient,
  placeholder = 'ابحث باسم العميل أو رقم محفظته...',
  accentColor = 'emerald', // 'emerald' | 'blue'
  allowClear = true,
  clearLabel = '-- اختر عميلاً من دليل العملاء --'
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [tierFilter, setTierFilter] = useState('all'); // 'all' | 'vip' | 'regular'

  const vipClientsCount = useMemo(
    () => clients.filter((c) => normalizeClientTier(c.clientTier) === 'vip').length,
    [clients]
  );
  const regularClientsCount = useMemo(
    () => clients.filter((c) => normalizeClientTier(c.clientTier) === 'regular').length,
    [clients]
  );

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const normQ = convertArabicDigits(q);
    const digitQ = normQ.replace(/\D/g, '');
    const cleanQ = cleanEgyptianPhone(normQ);

    return clients.filter((c) => {
      if (tierFilter !== 'all' && normalizeClientTier(c.clientTier) !== tierFilter) return false;
      if (!q) return true;
      if ((c.name || '').toLowerCase().includes(q)) return true;
      if ((c.phone || '').includes(normQ)) return true;
      if (digitQ && (c.phone || '').replace(/\D/g, '').includes(digitQ)) return true;
      if (cleanQ && cleanEgyptianPhone(c.phone || '').includes(cleanQ)) return true;
      return (c.wallets || []).some(
        (w) =>
          (w.label || '').toLowerCase().includes(q) ||
          (w.phoneNumber || '').includes(normQ) ||
          (digitQ && (w.phoneNumber || '').replace(/\D/g, '').includes(digitQ)) ||
          (cleanQ && cleanEgyptianPhone(w.phoneNumber || '').includes(cleanQ))
      );
    });
  }, [clients, tierFilter, searchTerm]);

  const vipFilteredClients = useMemo(
    () => filteredClients.filter((c) => normalizeClientTier(c.clientTier) === 'vip'),
    [filteredClients]
  );
  const regularFilteredClients = useMemo(
    () => filteredClients.filter((c) => normalizeClientTier(c.clientTier) === 'regular'),
    [filteredClients]
  );

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const primaryPhone = selectedClient?.wallets?.[0]?.phoneNumber || selectedClient?.phone || '';
  const selectedType = selectedClient?.clientType || 'عادي';
  const selectedIsRegular = selectedClient ? normalizeClientTier(selectedClient.clientTier) === 'regular' : false;

  const borderActive =
    accentColor === 'blue'
      ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/50 text-blue-900 dark:text-blue-100'
      : 'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-100';

  const badgeCls =
    selectedType === 'دائن'
      ? 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
      : selectedType === 'مدين'
      ? 'bg-amber-100 dark:bg-amber-900/70 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800'
      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700';

  if (clients.length === 0) {
    return (
      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800">
        لا يوجد عملاء مسجلون حالياً في دليل العملاء — أضف عميلاً أولاً من تبويب «دليل العملاء».
      </p>
    );
  }

  const renderClientOption = (c) => {
    const cPhone = c.wallets?.[0]?.phoneNumber || c.phone || '';
    const cType = c.clientType || 'عادي';
    const cTierLabel = normalizeClientTier(c.clientTier) === 'regular' ? 'عميل عادي' : 'كبار عملاء';
    const phonePart = cPhone ? ` (${formatPhone(cPhone)})` : '';
    const walletsCount = Array.isArray(c.wallets) ? c.wallets.length : 0;
    const walletTag = walletsCount > 1 ? ` • ${walletsCount} خطوط` : '';
    return (
      <option key={c.id} value={c.id}>
        {c.name}{phonePart} — [{cTierLabel} • {cType}]{walletTag}
      </option>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { id: 'all', label: `الكل (${clients.length})` },
          { id: 'vip', label: `كبار العملاء (${vipClientsCount})` },
          { id: 'regular', label: `العملاء العاديين (${regularClientsCount})` }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTierFilter(tab.id)}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition-colors ${
              tierFilter === tab.id
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && filteredClients.length > 0) {
              e.preventDefault();
              onSelectClient?.(filteredClients[0].id);
            }
          }}
          placeholder={placeholder}
          className="w-full pr-8 pl-8 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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

      {selectedClient && (
        <div className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-between gap-2 ${borderActive}`}>
          <div className="flex items-center gap-1.5 min-w-0">
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">العميل المختار: {selectedClient.name}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-black ${
                selectedIsRegular
                  ? 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-200 border-blue-200 dark:border-blue-800'
                  : 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-200 border-amber-200 dark:border-amber-800'
              }`}
            >
              {selectedIsRegular ? 'عميل عادي' : 'كبار عملاء'}
            </span>
            <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-black ${badgeCls}`}>
              {selectedType}
            </span>
            {primaryPhone && (
              <span className="text-[10px] font-mono opacity-80 flex items-center gap-0.5" dir="ltr">
                <Phone className="w-2.5 h-2.5" />
                {formatPhone(primaryPhone)}
              </span>
            )}
          </div>
        </div>
      )}

      <select
        value={selectedClientId}
        onChange={(e) => onSelectClient?.(e.target.value)}
        className="w-full px-3 py-2 text-xs sm:text-sm font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
      >
        {allowClear && <option value="">{clearLabel}</option>}
        {filteredClients.length === 0 ? (
          <option value="" disabled>
            لا توجد نتائج مطابقة
          </option>
        ) : tierFilter === 'all' ? (
          <>
            {vipFilteredClients.length > 0 && (
              <optgroup label={`كبار العملاء (${vipFilteredClients.length})`}>
                {vipFilteredClients.map(renderClientOption)}
              </optgroup>
            )}
            {regularFilteredClients.length > 0 && (
              <optgroup label={`العملاء العاديين (${regularFilteredClients.length})`}>
                {regularFilteredClients.map(renderClientOption)}
              </optgroup>
            )}
          </>
        ) : (
          filteredClients.map(renderClientOption)
        )}
      </select>
    </div>
  );
}
