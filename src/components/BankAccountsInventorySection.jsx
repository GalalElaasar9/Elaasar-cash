import React, { useMemo, useState, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import { getPersistedNavValue, setPersistedNavValue } from '../utils/storage';
import { formatCurrency } from '../utils/formatters';
import {
  Building2,
  Plus,
  Search,
  X,
  Copy,
  Check,
  Edit2,
  Trash2,
  Coins,
  CreditCard,
  LayoutGrid,
  Table as TableIcon,
  ArrowRightLeft,
  Star
} from 'lucide-react';
import {
  buildQuickBalanceKey,
  readPinnedQuickBalanceKeys,
  togglePinnedQuickBalanceKey
} from '../utils/quickSellPrefs';

export default function BankAccountsInventorySection() {
  const {
    bankAccountsList = [],
    deleteBankAccount,
    setActiveModal,
    setModalData,
    showToast,
    askConfirm,
    hasPermission
  } = useCash();

  const canManageWallets = hasPermission ? hasPermission('allowManageWalletsAndTreasury') : true;
  const canDelete = hasPermission ? hasPermission('allowDelete') : true;

  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [pinnedQuickBalanceKeys, setPinnedQuickBalanceKeys] = useState(() => readPinnedQuickBalanceKeys());

  const handleToggleQuickBalance = (acc) => {
    const key = buildQuickBalanceKey('bank', acc.id, 'main');
    const { nextKeys, added } = togglePinnedQuickBalanceKey(key);
    setPinnedQuickBalanceKeys(nextKeys);
    showToast(
      added
        ? `تمت إضافة "${acc.accountName}" إلى السريع في الفاتورة`
        : `تمت إزالة "${acc.accountName}" من السريع في الفاتورة`
    );
  };
  const [viewMode, setViewMode] = useState(() =>
    getPersistedNavValue('elaasar_bank_accounts_view', 'cards', ['cards', 'table'])
  );

  useEffect(() => {
    setPersistedNavValue('elaasar_bank_accounts_view', viewMode);
  }, [viewMode]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return bankAccountsList;
    return bankAccountsList.filter((acc) =>
      (acc.accountName || '').toLowerCase().includes(q) ||
      (acc.bankName || '').toLowerCase().includes(q) ||
      (acc.accountNumber || '').toLowerCase().includes(q) ||
      (acc.notes || '').toLowerCase().includes(q)
    );
  }, [bankAccountsList, searchQuery]);

  const totalBalance = useMemo(
    () => bankAccountsList.reduce((sum, a) => sum + (Number(a.balance) || 0), 0),
    [bankAccountsList]
  );

  const handleCopyNumber = (acc) => {
    if (!acc.accountNumber) return;
    navigator.clipboard.writeText(acc.accountNumber);
    setCopiedId(acc.id);
    setTimeout(() => setCopiedId(null), 2000);
    showToast('تم نسخ رقم الحساب بنجاح');
  };

  const handleDeleteAccount = async (acc) => {
    const confirmed = await askConfirm({
      title: 'حذف الحساب البنكي',
      message: `هل أنت متأكد من حذف الحساب البنكي "${acc.accountName}"؟`,
      details: `سيتم حذف الحساب وخصم رصيده الحالي (${formatCurrency(acc.balance || 0)}) من إجمالي الحسابات البنكية في الخزينة.`,
      type: 'danger',
      confirmText: 'نعم، احذف الحساب',
      cancelText: 'إلغاء'
    });
    if (confirmed) deleteBankAccount(acc.id);
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-blue-600 to-blue-800 text-white font-bold flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
            <Building2 className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg md:text-xl font-black text-slate-900 dark:text-white leading-tight">
                الحسابات البنكية للمحل
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                {bankAccountsList.length} حسابات مسجلة
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              إدارة الحسابات البنكية والفيزا المرتبطة برصيد الحسابات البنكية في الخزينة ورأس المال
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          {canManageWallets && (
            <button
              type="button"
              onClick={() => {
                setModalData({ mode: 'transfer', channel: 'bankAccounts' });
                setActiveModal('adjustCapital');
              }}
              className="btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-3 sm:px-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs sm:text-sm font-bold shadow-xs transition-all whitespace-nowrap"
              title="تحويل أو تسوية رصيد في الخزينة"
            >
              <ArrowRightLeft className="w-4 h-4 shrink-0" />
              <span>تحويل / تسوية</span>
            </button>
          )}

          {canManageWallets && (
            <button
              type="button"
              onClick={() => {
                setModalData(null);
                setActiveModal('addBankAccount');
              }}
              className="btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-3 sm:px-4 rounded-xl bg-gradient-to-r from-blue-600 via-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white text-xs sm:text-sm font-black shadow-md shadow-blue-600/25 ring-1 ring-blue-500/30 transition-all whitespace-nowrap"
              title="إضافة حساب بنكي جديد"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>إضافة حساب بنكي</span>
            </button>
          )}
        </div>
      </div>

      {/* Top Analytics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-4">
        <div className="col-span-2 md:col-span-1 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
              إجمالي أرصدة الحسابات البنكية
            </span>
            <span className="text-xl sm:text-2xl font-black text-blue-700 dark:text-blue-400 font-mono">
              {formatCurrency(totalBalance)}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Coins className="w-5 h-5" />
          </div>
        </div>

        <div className="col-span-2 md:col-span-1 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
              عدد الحسابات البنكية
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white font-mono">
                {bankAccountsList.length}
              </span>
              {bankAccountsList.some((a) => a.isDefault) && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
                  يوجد حساب رئيسي
                </span>
              )}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
        </div>

        <div className="col-span-2 md:col-span-1 bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block mb-1">
              الحساب البنكي الافتراضي
            </span>
            <span className="text-sm sm:text-base font-black text-slate-800 dark:text-slate-200 truncate max-w-[180px] block">
              {bankAccountsList.find((a) => a.isDefault)?.accountName || bankAccountsList[0]?.accountName || 'لا يوجد'}
            </span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Building2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Search Bar & View Mode Toggle */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 border border-slate-200/90 dark:border-slate-800 shadow-sm flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            type="text"
            placeholder="🔍 ابحث باسم الحساب، البنك، رقم الحساب / IBAN..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-10 py-2.5 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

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

      {/* Accounts Display */}
      {filteredAccounts.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 border border-slate-200 dark:border-slate-800 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Building2 className="w-7 h-7" />
          </div>
          <h3 className="text-base font-black text-slate-800 dark:text-slate-200">
            {searchQuery ? 'لا توجد حسابات تطابق البحث' : 'لا توجد حسابات بنكية مسجلة'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {searchQuery
              ? 'جرب البحث بكلمة أخرى أو مسح نص البحث.'
              : 'أضف حساباتك البنكية مع الرصيد الافتتاحي لمتابعتها وربطها مباشرة بخزينة رأس المال.'}
          </p>
          {!searchQuery && canManageWallets && (
            <button
              type="button"
              onClick={() => {
                setModalData(null);
                setActiveModal('addBankAccount');
              }}
              className="btn-interactive inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold shadow-md shadow-blue-600/25"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة أول حساب بنكي</span>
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
                  <th className="py-3 px-4 whitespace-nowrap">الحساب</th>
                  <th className="py-3 px-4 whitespace-nowrap">البنك</th>
                  <th className="py-3 px-4 whitespace-nowrap">رقم الحساب / IBAN</th>
                  <th className="py-3 px-4 whitespace-nowrap">الرصيد الحالي</th>
                  <th className="py-3 px-4 whitespace-nowrap">ملاحظات</th>
                  <th className="py-3 px-4 whitespace-nowrap text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredAccounts.map((acc) => {
                  const isDefault = Boolean(acc.isDefault);
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-black text-slate-900 dark:text-white">{acc.accountName}</span>
                          {isDefault && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-600 text-white">افتراضي</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300 font-medium">{acc.bankName || 'بنك مصري'}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {acc.accountNumber ? (
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-200" dir="ltr">{acc.accountNumber}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyNumber(acc)}
                              className="p-1 text-slate-400 hover:text-blue-600"
                              title="نسخ رقم الحساب"
                            >
                              {copiedId === acc.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        ) : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono font-black text-blue-700 dark:text-blue-300">
                        {formatCurrency(acc.balance || 0)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 max-w-[180px] truncate">
                        {acc.notes || '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {(() => {
                            const isBalPinned = pinnedQuickBalanceKeys.includes(buildQuickBalanceKey('bank', acc.id, 'main'));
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
                            <button
                              type="button"
                              onClick={() => {
                                setModalData({ mode: 'transfer', channel: 'bankAccounts' });
                                setActiveModal('adjustCapital');
                              }}
                              className="btn-interactive px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>تحويل</span>
                            </button>
                          )}
                          {canManageWallets && (
                            <button
                              type="button"
                              onClick={() => {
                                setModalData({ account: acc });
                                setActiveModal('editBankAccount');
                              }}
                              className="btn-interactive p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                              title="تعديل بيانات الحساب"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAccount(acc)}
                              className="btn-interactive p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                              title="حذف الحساب"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAccounts.map((acc) => {
            const isDefault = Boolean(acc.isDefault);
            return (
              <div
                key={acc.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl border p-4 sm:p-5 shadow-sm space-y-4 hover:shadow-md transition-all relative ${
                  isDefault
                    ? 'border-blue-300 dark:border-blue-800/80 ring-2 ring-blue-500/20'
                    : 'border-slate-200/90 dark:border-slate-800'
                }`}
              >
                {/* Top Row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold shrink-0">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                        {acc.accountName}
                      </h4>
                      <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate block">
                        {acc.bankName || 'بنك مصري'}
                      </span>
                    </div>
                  </div>

                  {isDefault && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-gradient-to-r from-blue-600 to-blue-700 text-white shadow-xs shrink-0">
                      افتراضي
                    </span>
                  )}
                </div>

                {/* Balance Display */}
                <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/40 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    الرصيد الحالي:
                  </span>
                  <span className="text-base sm:text-lg font-black text-blue-700 dark:text-blue-300 font-mono">
                    {formatCurrency(acc.balance || 0)}
                  </span>
                </div>

                {/* Account Number / IBAN */}
                {acc.accountNumber && (
                  <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl border border-slate-200/70 dark:border-slate-700/60">
                    <div className="flex items-center gap-1.5 min-w-0 font-mono font-bold text-slate-800 dark:text-slate-200 text-left" dir="ltr">
                      <CreditCard className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{acc.accountNumber}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyNumber(acc)}
                      className="p-1 text-slate-400 hover:text-blue-600 transition-colors"
                      title="نسخ رقم الحساب"
                    >
                      {copiedId === acc.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}

                {/* Notes */}
                {acc.notes && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic line-clamp-2">
                    {acc.notes}
                  </p>
                )}

                {/* Actions Row */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {canManageWallets && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalData({ mode: 'transfer', channel: 'bankAccounts' });
                        setActiveModal('adjustCapital');
                      }}
                      className="btn-interactive flex-1 py-1.5 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-xs shadow-blue-600/20"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>تحويل / تسوية</span>
                    </button>
                  )}

                  {canManageWallets && (
                    <button
                      type="button"
                      onClick={() => handleToggleQuickBalance(acc)}
                      className={`btn-interactive p-2 rounded-xl border text-xs font-bold transition-colors ${
                        pinnedQuickBalanceKeys.includes(buildQuickBalanceKey('bank', acc.id, 'main'))
                          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-500 border-amber-300 dark:border-amber-800'
                          : 'bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 text-slate-400 hover:text-amber-500 border-slate-200 dark:border-slate-700'
                      }`}
                      title={pinnedQuickBalanceKeys.includes(buildQuickBalanceKey('bank', acc.id, 'main')) ? 'إزالة من السريع في الفاتورة' : 'إضافة للسريع في الفاتورة'}
                    >
                      <Star className={`w-3.5 h-3.5 ${pinnedQuickBalanceKeys.includes(buildQuickBalanceKey('bank', acc.id, 'main')) ? 'fill-current' : ''}`} />
                    </button>
                  )}

                  {canManageWallets && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalData({ account: acc });
                        setActiveModal('editBankAccount');
                      }}
                      className="btn-interactive p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-bold transition-colors"
                      title="تعديل بيانات الحساب"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAccount(acc)}
                      className="btn-interactive p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-bold transition-colors"
                      title="حذف الحساب"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
