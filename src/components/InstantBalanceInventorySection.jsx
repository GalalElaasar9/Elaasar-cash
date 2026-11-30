import React, { useMemo, useState } from 'react';
import { useCash } from '../context/CashContext';
import { formatCurrency, formatPhone } from '../utils/formatters';
import {
  INSTANT_PROVIDER_ORDER,
  INSTANT_PROVIDERS,
  getInstantTypeLabel,
  getInstantProviderTypes,
  formatInstantAccountLabel
} from '../utils/instantBalance';
import {
  Zap,
  Plus,
  Search,
  X,
  Copy,
  Check,
  Edit2,
  Trash2,
  Coins,
  Smartphone,
  Layers
} from 'lucide-react';

export default function InstantBalanceInventorySection() {
  const {
    instantBalanceAccounts = [],
    deleteInstantBalanceAccount,
    setActiveModal,
    setModalData,
    showToast,
    askConfirm
  } = useCash();

  const [providerFilter, setProviderFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  const typeOptions = useMemo(() => {
    if (providerFilter === 'all') {
      return ['collector', 'master', 'retail_machine'];
    }
    return getInstantProviderTypes(providerFilter);
  }, [providerFilter]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return instantBalanceAccounts.filter((acc) => {
      if (providerFilter !== 'all' && acc.provider !== providerFilter) return false;
      if (typeFilter !== 'all' && acc.numberType !== typeFilter) return false;
      if (!q) return true;
      return (
        (acc.phoneNumber || '').includes(q) ||
        (acc.label || '').toLowerCase().includes(q) ||
        (acc.notes || '').toLowerCase().includes(q) ||
        getInstantTypeLabel(acc.numberType).includes(q) ||
        (INSTANT_PROVIDERS[acc.provider]?.label || '').includes(q)
      );
    });
  }, [instantBalanceAccounts, providerFilter, typeFilter, searchQuery]);

  const totalBalance = useMemo(
    () => instantBalanceAccounts.reduce((sum, a) => sum + (Number(a.balance) || 0), 0),
    [instantBalanceAccounts]
  );

  const providerTotals = useMemo(() => {
    const map = {};
    INSTANT_PROVIDER_ORDER.forEach((id) => {
      const list = instantBalanceAccounts.filter((a) => a.provider === id);
      map[id] = {
        count: list.length,
        balance: list.reduce((sum, a) => sum + (Number(a.balance) || 0), 0)
      };
    });
    return map;
  }, [instantBalanceAccounts]);

  const openAdd = (provider) => {
    setModalData(provider ? { provider } : null);
    setActiveModal('addInstantBalance');
  };

  const copyPhone = (acc) => {
    navigator.clipboard.writeText(acc.phoneNumber);
    setCopiedId(acc.id);
    setTimeout(() => setCopiedId(null), 2000);
    showToast('تم نسخ الرقم بنجاح');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-teal-600 via-cyan-600 to-emerald-700 text-white font-bold flex items-center justify-center shadow-md shadow-teal-500/20 shrink-0">
            <Zap className="w-5 h-5 sm:w-6 sm:h-6 text-amber-200" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg md:text-xl font-black text-slate-900 dark:text-white leading-tight">
                رصيد فوري ومصاري وأوباي
              </h2>
              <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-teal-100 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-900/50 shrink-0">
                {instantBalanceAccounts.length} أرقام مسجلة
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-normal">
              فوري: ماستر ومكنة تجزئة • مصاري: ماستر ومكنة تجزئة • أوباي: كورلكتور وماستر ومكنة تجزئة
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openAdd(providerFilter !== 'all' ? providerFilter : undefined)}
          className="btn-interactive flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white shadow-sm shadow-teal-600/25 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة رقم / رصيد</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-[11px] font-bold text-slate-400 block">إجمالي الرصيد</span>
          <span className="text-lg font-black text-teal-700 dark:text-teal-400 font-mono">
            {formatCurrency(totalBalance)}
          </span>
        </div>
        {INSTANT_PROVIDER_ORDER.map((id) => (
          <div key={id} className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <span className="text-[11px] font-bold text-slate-400 block">{INSTANT_PROVIDERS[id].label}</span>
            <span className="text-lg font-black text-slate-900 dark:text-white font-mono">
              {formatCurrency(providerTotals[id].balance)}
            </span>
            <span className="text-[11px] text-slate-400">{providerTotals[id].count} أرقام</span>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => {
              setProviderFilter('all');
              setTypeFilter('all');
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              providerFilter === 'all'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            الكل ({instantBalanceAccounts.length})
          </button>
          {INSTANT_PROVIDER_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setProviderFilter(id);
                setTypeFilter('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                providerFilter === id
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-700/60'
              }`}
            >
              {INSTANT_PROVIDERS[id].label} ({providerTotals[id].count})
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالرقم أو الاسم أو النوع..."
              className="w-full pl-3.5 pr-10 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/50"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                typeFilter === 'all'
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              كل الأنواع
            </button>
            {typeOptions.map((typeId) => (
              <button
                key={typeId}
                type="button"
                onClick={() => setTypeFilter(typeId)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  typeFilter === typeId
                    ? 'bg-cyan-600 text-white border-cyan-600'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {getInstantTypeLabel(typeId)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filteredAccounts.length === 0 ? (
        <div className="text-center py-12 px-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
          <Zap className="w-10 h-10 mx-auto text-slate-400 mb-2" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
            {instantBalanceAccounts.length === 0
              ? 'لا توجد أرقام رصيد فوري مسجلة بعد.'
              : 'لا توجد أرقام تطابق البحث أو الفلتر المحدد.'}
          </p>
          <button
            type="button"
            onClick={() => openAdd(providerFilter !== 'all' ? providerFilter : undefined)}
            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-teal-600 hover:bg-teal-700 text-white"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة أول رقم</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAccounts.map((acc) => (
            <div
              key={acc.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                    {acc.label?.trim() || formatInstantAccountLabel(acc)}
                  </h4>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
                      {INSTANT_PROVIDERS[acc.provider]?.label || acc.provider}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-cyan-100 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300">
                      {getInstantTypeLabel(acc.numberType)}
                    </span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 flex items-center justify-center shrink-0">
                  {acc.numberType === 'retail_machine' ? <Layers className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
                </div>
              </div>

              <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-700/60">
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200" dir="ltr">
                  {formatPhone(acc.phoneNumber) || acc.phoneNumber}
                </span>
                <button
                  type="button"
                  onClick={() => copyPhone(acc)}
                  className="p-1 text-slate-400 hover:text-teal-600"
                  title="نسخ الرقم"
                >
                  {copiedId === acc.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="p-3 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-100 dark:border-teal-900/40 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-teal-600" />
                  الرصيد المتاح
                </span>
                <span className="text-base font-black text-teal-700 dark:text-teal-300 font-mono">
                  {formatCurrency(acc.balance || 0)}
                </span>
              </div>

              {acc.notes && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic line-clamp-2">
                  {acc.notes}
                </p>
              )}

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {/* Recharge button — takes most space */}
                <button
                  type="button"
                  onClick={() => {
                    setModalData({ account: acc, defaultTab: 'recharge' });
                    setActiveModal('editInstantBalance');
                  }}
                  className="btn-interactive flex-1 py-1.5 px-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs flex items-center justify-center gap-1.5"
                  title="شحن رصيد لهذا الرقم"
                >
                  <span>شحن رصيد</span>
                </button>

                {/* Edit button — icon only, separate */}
                <button
                  type="button"
                  onClick={() => {
                    setModalData({ account: acc });
                    setActiveModal('editInstantBalance');
                  }}
                  className="btn-interactive p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                  title="تعديل بيانات الرقم"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>

                {/* Delete button */}
                <button
                  type="button"
                  onClick={async () => {
                    const confirmed = await askConfirm({
                      title: 'حذف رقم الرصيد الفوري',
                      message: `هل أنت متأكد من حذف رقم ${INSTANT_PROVIDERS[acc.provider]?.label || ''} (${acc.phoneNumber})؟`,
                      details: 'سيتم خصم رصيده من إجمالي السيولة إن وجد.',
                      type: 'danger',
                      confirmText: 'نعم، احذف الرقم',
                      cancelText: 'إلغاء'
                    });
                    if (confirmed) deleteInstantBalanceAccount(acc.id);
                  }}
                  className="btn-interactive p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400"
                  title="حذف الرقم"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
