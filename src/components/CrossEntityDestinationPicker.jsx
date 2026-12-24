import React, { useState, useMemo } from 'react';
import { formatCurrency } from '../utils/formatters';
import { Store, Users, Building2, Search } from 'lucide-react';

/**
 * Shared destination selector (Shop | Client | Supplier) used in both Client and Supplier
 * settlement modals so either party can settle through the shop or directly with another client/supplier.
 */
export default function CrossEntityDestinationPicker({
  destination = 'shop',
  onChangeDestination,
  title = 'جهة التسديد',
  shopLabel = 'تسديد للمحل',
  clientLabel = 'تسديد لعميل آخر',
  supplierLabel = 'تسديد لمورد',
  clients = [],
  suppliers = [],
  excludeClientId = null,
  excludeSupplierId = null,
  selectedClientId = '',
  onSelectClientId,
  selectedSupplierId = '',
  onSelectSupplierId,
  effectiveAmount = 0,
  clientBannerText = 'الفلوس مش هتدخل الخزينة: العميل المسدد له هيبقى مدين بالمبلغ للمحل.',
  supplierBannerText = 'الفلوس مش هتدخل الخزينة: سيتم تسديد المبلغ لحساب المورد المختار تلقائياً.',
  clientPreviewPrefix = 'سيصبح العميل مديناً بمبلغ',
  supplierPreviewPrefix = 'سيتم تسديد للمورد مبلغ',
}) {
  const [searchQuery, setSearchQuery] = useState('');

  const handleSelectDest = (nextDest) => {
    setSearchQuery('');
    onChangeDestination(nextDest);
  };

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (clients || [])
      .filter((c) => c && c.id !== excludeClientId)
      .filter((c) => {
        if (!q) return true;
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.wallets || []).some(
            (w) =>
              (w.phoneNumber || '').includes(q) ||
              (w.label || '').toLowerCase().includes(q)
          )
        );
      });
  }, [clients, excludeClientId, searchQuery]);

  const filteredSuppliers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (suppliers || [])
      .filter((s) => s && s.id !== excludeSupplierId)
      .filter((s) => {
        if (!q) return true;
        return (
          (s.name || '').toLowerCase().includes(q) ||
          (s.phone || '').includes(q) ||
          (s.whatsappPhone || '').includes(q)
        );
      });
  }, [suppliers, excludeSupplierId, searchQuery]);

  const selectedClient = destination === 'client'
    ? (clients || []).find((c) => c.id === selectedClientId) || null
    : null;
  const selectedSupplier = destination === 'supplier'
    ? (suppliers || []).find((s) => s.id === selectedSupplierId) || null
    : null;

  return (
    <div className="space-y-2.5">
      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
        {title}
      </label>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => handleSelectDest('shop')}
          className={`p-2.5 rounded-xl text-[11px] sm:text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
            destination === 'shop'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <Store className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-full">{shopLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectDest('client')}
          className={`p-2.5 rounded-xl text-[11px] sm:text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
            destination === 'client'
              ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-full">{clientLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectDest('supplier')}
          className={`p-2.5 rounded-xl text-[11px] sm:text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
            destination === 'supplier'
              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
          }`}
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span className="truncate max-w-full">{supplierLabel}</span>
        </button>
      </div>

      {destination === 'client' && (
        <div className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 space-y-2">
          <p className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
            {clientBannerText}
          </p>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم العميل أو رقم المحفظة..."
              className="w-full pl-3 pr-9 py-2 text-xs bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <select
            value={selectedClientId}
            onChange={(e) => onSelectClientId(e.target.value)}
            className="w-full px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="">-- اختر العميل المسدد له --</option>
            {filteredClients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.clientType ? `(${c.clientType})` : ''}
              </option>
            ))}
          </select>
          {selectedClient && (
            <div className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
              {clientPreviewPrefix} ({selectedClient.name}): {formatCurrency(effectiveAmount || 0)}
            </div>
          )}
        </div>
      )}

      {destination === 'supplier' && (
        <div className="p-3 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 space-y-2">
          <p className="text-[11px] font-bold text-blue-900 dark:text-blue-200">
            {supplierBannerText}
          </p>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم المورد أو رقم الهاتف..."
              className="w-full pl-3 pr-9 py-2 text-xs bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl text-slate-900 dark:text-white focus:outline-none"
            />
          </div>
          <select
            value={selectedSupplierId}
            onChange={(e) => onSelectSupplierId(e.target.value)}
            className="w-full px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="">-- اختر المورد المسدد له --</option>
            {filteredSuppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}{s.phone ? ` (${s.phone})` : ''}
              </option>
            ))}
          </select>
          {selectedSupplier && (
            <div className="text-[11px] font-bold text-blue-800 dark:text-blue-200">
              {supplierPreviewPrefix} ({selectedSupplier.name}): {formatCurrency(effectiveAmount || 0)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
