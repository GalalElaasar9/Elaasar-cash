import React, { useMemo, useState, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import { getPersistedNavValue, setPersistedNavValue } from '../utils/storage';
import { formatCurrency, formatPhone } from '../utils/formatters';
import {
  INSTANT_PROVIDER_ORDER,
  INSTANT_PROVIDERS,
  getInstantTypeLabel,
  getInstantProviderTypes,
  formatInstantAccountLabel,
  getInstantAccountTotalBalance
} from '../utils/instantBalance';
import FawryCardAirTransferModal from './FawryCardAirTransferModal';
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
  Layers,
  LayoutGrid,
  Table as TableIcon,
  ArrowLeftRight,
  Send,
  Star
} from 'lucide-react';
import {
  buildQuickBalanceKey,
  readPinnedQuickBalanceKeys,
  togglePinnedQuickBalanceKey
} from '../utils/quickSellPrefs';

export default function InstantBalanceInventorySection() {
  const {
    instantBalanceAccounts = [],
    deleteInstantBalanceAccount,
    transferFawryMainToCardAir,
    setActiveModal,
    setModalData,
    showToast,
    askConfirm,
    hasPermission
  } = useCash();

  const canManageWallets = hasPermission ? hasPermission('allowManageWalletsAndTreasury') : true;
  const canDelete = hasPermission ? hasPermission('allowDelete') : true;

  const [providerFilter, setProviderFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [transferTargetAccount, setTransferTargetAccount] = useState(null);
  const [pinnedQuickBalanceKeys, setPinnedQuickBalanceKeys] = useState(() => readPinnedQuickBalanceKeys());

  const handleToggleQuickBalance = (acc) => {
    const key = buildQuickBalanceKey('instant', acc.id, 'main');
    const { nextKeys, added } = togglePinnedQuickBalanceKey(key);
    setPinnedQuickBalanceKeys(nextKeys);
    const label = acc.label?.trim() || acc.phoneNumber;
    showToast(
      added
        ? `تمت إضافة "${label}" إلى السريع في الفاتورة`
        : `تمت إزالة "${label}" من السريع في الفاتورة`
    );
  };
  const [viewMode, setViewMode] = useState(() =>
    getPersistedNavValue('elaasar_instant_view', 'cards', ['cards', 'table'])
  );

  useEffect(() => {
    setPersistedNavValue('elaasar_instant_view', viewMode);
  }, [viewMode]);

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
    () => instantBalanceAccounts.reduce((sum, a) => sum + getInstantAccountTotalBalance(a), 0),
    [instantBalanceAccounts]
  );

  const providerTotals = useMemo(() => {
    const map = {};
    INSTANT_PROVIDER_ORDER.forEach((id) => {
      const list = instantBalanceAccounts.filter((a) => a.provider === id);
      map[id] = {
        count: list.length,
        balance: list.reduce((sum, a) => sum + getInstantAccountTotalBalance(a), 0)
      };
    });
    return map;
  }, [instantBalanceAccounts]);

  const openAdd = () => {
    const selectedType = typeFilter !== 'all' ? typeFilter : undefined;
    const selectedProvider =
      providerFilter !== 'all'
        ? providerFilter
        : selectedType === 'collector'
        ? 'obay'
        : undefined;
    setModalData(
      selectedProvider || selectedType
        ? {
            ...(selectedProvider ? { provider: selectedProvider } : {}),
            ...(selectedType ? { numberType: selectedType } : {})
          }
        : null
    );
    setActiveModal('addInstantBalance');
  };

  const copyPhone = (acc) => {
    navigator.clipboard.writeText(acc.phoneNumber);
    setCopiedId(acc.id);
    setTimeout(() => setCopiedId(null), 2000);
    showToast('تم نسخ الرقم بنجاح');
  };

  const handleDeleteAccount = async (acc) => {
    const confirmed = await askConfirm({
      title: 'حذف رقم الرصيد الفوري',
      message: `هل أنت متأكد من حذف رقم ${INSTANT_PROVIDERS[acc.provider]?.label || ''} (${acc.phoneNumber})؟`,
      details: 'سيتم خصم رصيده من إجمالي السيولة إن وجد.',
      type: 'danger',
      confirmText: 'نعم، احذف الرقم',
      cancelText: 'إلغاء'
    });
    if (confirmed) deleteInstantBalanceAccount(acc.id);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-emerald-600 text-white font-bold flex items-center justify-center shadow-md shadow-emerald-600/20 shrink-0">
            <Zap className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg md:text-xl font-black text-slate-900 dark:text-white leading-tight">
              رصيد فوري ومصاري وأوباي
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-normal">
              فوري ومصاري (ماستر وتجزئة) • أوباي (كوليكتور وماستر وتجزئة)
            </p>
          </div>
        </div>

        {canManageWallets && (
          <button
            type="button"
            onClick={openAdd}
            className="btn-interactive flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-600 hover:from-emerald-700 hover:to-emerald-700 text-white shadow-sm shadow-emerald-600/25 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة رقم / رصيد</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between sm:block">
          <span className="text-xs sm:text-[11px] font-bold text-slate-400 block">إجمالي الرصيد</span>
          <span className="text-base sm:text-lg font-black text-emerald-700 dark:text-emerald-400 font-mono">
            {formatCurrency(totalBalance)}
          </span>
        </div>
        {INSTANT_PROVIDER_ORDER.map((id) => (
          <div key={id} className="bg-white dark:bg-slate-900 p-3 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-between sm:block">
            <div>
              <span className="text-xs sm:text-[11px] font-bold text-slate-400 block">{INSTANT_PROVIDERS[id].label}</span>
              <span className="text-[11px] text-slate-400 sm:hidden">{providerTotals[id].count} أرقام</span>
            </div>
            <div className="text-left sm:text-right">
              <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white font-mono block">
                {formatCurrency(providerTotals[id].balance)}
              </span>
              <span className="hidden sm:inline text-[11px] text-slate-400">{providerTotals[id].count} أرقام</span>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] flex-nowrap">
          <button
            type="button"
            onClick={() => {
              setProviderFilter('all');
              setTypeFilter('all');
            }}
            className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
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
              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                providerFilter === id
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-700/60'
              }`}
            >
              {INSTANT_PROVIDERS[id].label} ({providerTotals[id].count})
            </button>
          ))}
        </div>

        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث بالرقم أو الاسم أو النوع..."
              className="w-full pl-3.5 pr-10 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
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

          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] flex-nowrap">
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold border whitespace-nowrap shrink-0 ${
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
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold border whitespace-nowrap shrink-0 ${
                    typeFilter === typeId
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {getInstantTypeLabel(typeId)}
                </button>
              ))}
            </div>

            {/* View Mode Toggle: Cards vs Table */}
            <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'cards'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
                title="عرض كروت"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-lg transition-all ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                }`}
                title="عرض جدول"
              >
                <TableIcon className="w-4 h-4" />
              </button>
            </div>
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
          {canManageWallets && (
            <button
              type="button"
              onClick={openAdd}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة أول رقم</span>
            </button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="md:hidden px-4 py-2 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 font-semibold">
            اسحب الجدول أفقياً لعرض كافة الأعمدة
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-right border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 text-[11px] font-black border-b border-slate-200 dark:border-slate-800">
                  <th className="py-3 px-4 whitespace-nowrap">الاسم / التعريف</th>
                  <th className="py-3 px-4 whitespace-nowrap">الشركة</th>
                  <th className="py-3 px-4 whitespace-nowrap">النوع</th>
                  <th className="py-3 px-4 whitespace-nowrap">الرقم</th>
                  <th className="py-3 px-4 whitespace-nowrap">الرصيد المتاح</th>
                  <th className="py-3 px-4 whitespace-nowrap text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAccounts.map((acc) => (
                  <tr key={acc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-black text-slate-900 dark:text-white">
                        {acc.label?.trim() || formatInstantAccountLabel(acc)}
                      </div>
                      {acc.notes && (
                        <div className="text-[11px] text-slate-400 truncate max-w-[180px]">{acc.notes}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {INSTANT_PROVIDERS[acc.provider]?.label || acc.provider}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                        {getInstantTypeLabel(acc.numberType)}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200" dir="ltr">
                          {formatPhone(acc.phoneNumber) || acc.phoneNumber}
                        </span>
                        <button type="button" onClick={() => copyPhone(acc)} className="p-1 text-slate-400 hover:text-emerald-600" title="نسخ الرقم">
                          {copiedId === acc.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono font-black text-emerald-700 dark:text-emerald-300">
                      {acc.provider === 'fawry' ? (
                        <div className="space-y-0.5 text-xs">
                          <div>أساسي: {formatCurrency(acc.balance || 0)}</div>
                          <div className="text-blue-700 dark:text-blue-300">كارت وهوا: {formatCurrency(acc.cardAirBalance || 0)}</div>
                        </div>
                      ) : (
                        formatCurrency(acc.balance || 0)
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        {(() => {
                          const isBalPinned = pinnedQuickBalanceKeys.includes(buildQuickBalanceKey('instant', acc.id, 'main'));
                          return (
                            <button
                              type="button"
                              onClick={() => handleToggleQuickBalance(acc)}
                              className={`btn-interactive p-1.5 rounded-xl border transition-colors ${
                                isBalPinned
                                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-500 border-amber-300 dark:border-amber-800'
                                  : 'bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 text-slate-400 hover:text-amber-500 border-slate-200 dark:border-slate-700'
                              }`}
                              title={isBalPinned ? 'إزالة من السريع في الفاتورة' : 'إضافة للسريع في الفاتورة'}
                            >
                              <Star className={`w-3.5 h-3.5 ${isBalPinned ? 'fill-current' : ''}`} />
                            </button>
                          );
                        })()}
                        {canManageWallets && (
                          <>
                            {acc.provider === 'fawry' && acc.numberType === 'master' && (
                              <button
                                type="button"
                                onClick={() => setTransferTargetAccount(acc)}
                                className="btn-interactive px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white dark:bg-blue-950/60 dark:hover:bg-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-black text-xs flex items-center gap-1 transition-colors"
                                title="تحويل رصيد من الأساسي إلى رصيد كارت وهوا (ماستر فقط)"
                              >
                                <ArrowLeftRight className="w-3 h-3" />
                                <span>كارت وهوا</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setModalData({
                                  channel: 'instant_balance',
                                  instantBalanceAccountId: acc.id,
                                  instantProvider: acc.provider
                                });
                                setActiveModal('transfer');
                              }}
                              className="btn-interactive px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1"
                              title="تحويل وخصم رصيد من هذا الخط"
                            >
                              <Send className="w-3 h-3 rotate-180" />
                              <span>تحويل منه</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setModalData({ account: acc });
                                setActiveModal('editInstantBalance');
                              }}
                              className="btn-interactive p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                              title="تعديل بيانات الرقم"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(acc)}
                            className="btn-interactive p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                            title="حذف الرقم"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                      {INSTANT_PROVIDERS[acc.provider]?.label || acc.provider}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                      {getInstantTypeLabel(acc.numberType)}
                    </span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0">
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
                  className="p-1 text-slate-400 hover:text-emerald-600"
                  title="نسخ الرقم"
                >
                  {copiedId === acc.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {acc.provider === 'fawry' ? (
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <Coins className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>الرصيد الأساسي</span>
                    </span>
                    <span className="text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-300 font-mono block mt-1">
                      {formatCurrency(acc.balance || 0)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <Coins className="w-3 h-3 text-blue-600 shrink-0" />
                      <span>رصيد كارت وهوا</span>
                    </span>
                    <span className="text-sm sm:text-base font-black text-blue-700 dark:text-blue-300 font-mono block mt-1">
                      {formatCurrency(acc.cardAirBalance || 0)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-emerald-600" />
                    الرصيد المتاح
                  </span>
                  <span className="text-base font-black text-emerald-700 dark:text-emerald-300 font-mono">
                    {formatCurrency(acc.balance || 0)}
                  </span>
                </div>
              )}

              {acc.notes && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 italic line-clamp-2">
                  {acc.notes}
                </p>
              )}

              {(canManageWallets || canDelete) && (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {canManageWallets && (
                    <>
                      {/* Primary transfer button */}
                      <button
                        type="button"
                        onClick={() => {
                          setModalData({
                            channel: 'instant_balance',
                            instantBalanceAccountId: acc.id,
                            instantProvider: acc.provider
                          });
                          setActiveModal('transfer');
                        }}
                        className="btn-interactive flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center justify-center gap-1.5"
                        title="تحويل وخصم رصيد من هذا الخط"
                      >
                        <Send className="w-3.5 h-3.5 rotate-180" />
                        <span>تحويل منه</span>
                      </button>

                      {acc.provider === 'fawry' && acc.numberType === 'master' && (
                        <button
                          type="button"
                          onClick={() => setTransferTargetAccount(acc)}
                          className="btn-interactive py-1.5 px-2.5 rounded-xl bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white dark:bg-blue-950/60 dark:hover:bg-blue-600 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-black text-xs flex items-center justify-center gap-1 transition-colors"
                          title="تحويل من الرصيد الأساسي إلى رصيد كارت وهوا (ماستر فقط)"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                          <span>كارت وهوا</span>
                        </button>
                      )}

                      {/* Quick-Sell Pin Toggle */}
                      {(() => {
                        const isBalPinned = pinnedQuickBalanceKeys.includes(buildQuickBalanceKey('instant', acc.id, 'main'));
                        return (
                          <button
                            type="button"
                            onClick={() => handleToggleQuickBalance(acc)}
                            className={`btn-interactive p-2 rounded-xl border transition-colors ${
                              isBalPinned
                                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-500 border-amber-300 dark:border-amber-800'
                                : 'bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 text-slate-400 hover:text-amber-500 border-slate-200 dark:border-slate-700'
                            }`}
                            title={isBalPinned ? 'إزالة من السريع في الفاتورة' : 'إضافة للسريع في الفاتورة'}
                          >
                            <Star className={`w-3.5 h-3.5 ${isBalPinned ? 'fill-current' : ''}`} />
                          </button>
                        );
                      })()}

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
                    </>
                  )}

                  {/* Delete button */}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAccount(acc)}
                      className="btn-interactive p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400"
                      title="حذف الرقم"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <FawryCardAirTransferModal
        account={transferTargetAccount}
        onClose={() => setTransferTargetAccount(null)}
        onConfirm={transferFawryMainToCardAir}
      />
    </div>
  );
}
