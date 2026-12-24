import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import {
  cleanInstantAccountNumber,
  formatCurrency
} from '../utils/formatters';
import {
  INSTANT_PROVIDER_ORDER,
  INSTANT_PROVIDERS,
  getInstantProviderTypes,
  getInstantTypeLabel,
  getDefaultInstantType,
  isValidInstantType
} from '../utils/instantBalance';
import { X, Zap, AlertCircle, Smartphone, Lock } from 'lucide-react';
import NumericInput from './NumericInput';

export default function AddInstantBalanceModal() {
  const {
    activeModal,
    setActiveModal,
    modalData,
    instantBalanceAccounts = [],
    addInstantBalanceAccount,
    updateInstantBalanceAccount,
    showToast
  } = useCash();

  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);
  const isEdit = activeModal === 'editInstantBalance';
  const editingAccount = modalData?.account;

  const [provider, setProvider] = useState(modalData?.provider || 'fawry');
  const [numberType, setNumberType] = useState(getDefaultInstantType(modalData?.provider || 'fawry'));
  const [phoneNumber, setPhoneNumber] = useState('');
  const [label, setLabel] = useState('');
  const [balance, setBalance] = useState('0');
  const [cardAirBalance, setCardAirBalance] = useState('0');
  const [notes, setNotes] = useState('');

  const isOpen = activeModal === 'addInstantBalance' || activeModal === 'editInstantBalance';

  const handleClose = () => {
    setActiveModal(null);
  };

  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
  });

  useEffect(() => {
    if (isOpen) {
      submitLockRef.current = false;
      if (isEdit && editingAccount) {
        const nextProvider = editingAccount.provider || 'fawry';
        setProvider(nextProvider);
        setNumberType(
          isValidInstantType(nextProvider, editingAccount.numberType)
            ? editingAccount.numberType
            : getDefaultInstantType(nextProvider)
        );
        setPhoneNumber(editingAccount.phoneNumber || '');
        setLabel(editingAccount.label || '');
        setBalance(String(editingAccount.balance ?? 0));
        setCardAirBalance(String(editingAccount.cardAirBalance ?? 0));
        setNotes(editingAccount.notes || '');
      } else {
        const nextProvider = modalData?.provider && INSTANT_PROVIDERS[modalData.provider]
          ? modalData.provider
          : 'fawry';
        setProvider(nextProvider);
        setNumberType(
          isValidInstantType(nextProvider, modalData?.numberType)
            ? modalData.numberType
            : getDefaultInstantType(nextProvider)
        );
        setPhoneNumber('');
        setLabel('');
        setBalance('0');
        setCardAirBalance('0');
        setNotes('');
      }
    }
  }, [isOpen, isEdit, editingAccount, modalData]);

  const types = getInstantProviderTypes(provider);
  const clean = cleanInstantAccountNumber(phoneNumber);

  const duplicateAccount = clean
    ? instantBalanceAccounts.find((acc) => {
        if (isEdit && editingAccount && acc.id === editingAccount.id) return false;
        return acc.provider === provider && cleanInstantAccountNumber(acc.phoneNumber) === clean;
      })
    : null;

  const handleProviderChange = (nextProvider) => {
    setProvider(nextProvider);
    if (!isValidInstantType(nextProvider, numberType)) {
      setNumberType(getDefaultInstantType(nextProvider));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
      if (!INSTANT_PROVIDERS[provider]) {
        showToast('يرجى اختيار الخدمة: فوري أو مصاري أو أوباي', 'error');
        return;
      }
      if (!isValidInstantType(provider, numberType)) {
        showToast('نوع الرقم غير متاح لهذه الخدمة', 'error');
        return;
      }
      if (!clean) {
        showToast('يرجى إدخال رقم الحساب أو المكنة', 'error');
        return;
      }
      if (duplicateAccount) {
        showToast(`هذا الرقم مسجل بالفعل على ${INSTANT_PROVIDERS[provider].label}`, 'error');
        return;
      }

      if (isEdit && editingAccount) {
        updateInstantBalanceAccount(editingAccount.id, {
          provider,
          numberType,
          phoneNumber: clean,
          label: label.trim(),
          notes: notes.trim()
        });
        didComplete = true;
        handleClose();
        return;
      }

      const payload = {
        provider,
        numberType,
        phoneNumber: clean,
        label: label.trim(),
        notes: notes.trim(),
        balance: Math.max(0, Number(balance) || 0),
        cardAirBalance: provider === 'fawry' ? Math.max(0, Number(cardAirBalance) || 0) : 0
      };

      const added = addInstantBalanceAccount({
        ...payload,
        initialBalance: payload.balance
      });
      if (added) {
        didComplete = true;
        handleClose();
      }
    } finally {
      if (!didComplete) submitLockRef.current = false;
    }
  };

  if (!shouldRender) return null;

  const providerMeta = INSTANT_PROVIDERS[provider];

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="add-instant-balance-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-5 bg-gradient-to-r from-emerald-600 to-emerald-700 text-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-white/15">
            <Zap className="w-5 h-5 text-amber-200" />
          </div>
          <div>
            <h2 id="add-instant-balance-title" className="text-base sm:text-lg font-black">
              {isEdit ? 'تعديل رقم رصيد فوري' : 'إضافة رقم رصيد فوري'}
            </h2>
            <p className="text-xs text-emerald-100">
              فوري • مصاري • أوباي — مع نوع الرقم والرصيد المتاح
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="p-1 text-white/80 hover:text-white rounded-xl hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            الخدمة *
          </label>
          <div className="grid grid-cols-3 gap-2">
            {INSTANT_PROVIDER_ORDER.map((id) => {
              const item = INSTANT_PROVIDERS[id];
              const selected = provider === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleProviderChange(id)}
                  className={`px-2 py-2.5 rounded-xl text-xs font-black border transition-all ${
                    selected
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            نوع الرقم — {providerMeta?.label} *
          </label>
          <div className={`grid gap-2 ${types.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {types.map((typeId) => {
              const selected = numberType === typeId;
              return (
                <button
                  key={typeId}
                  type="button"
                  onClick={() => setNumberType(typeId)}
                  className={`px-2 py-2.5 rounded-xl text-xs font-black border transition-all ${
                    selected
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {getInstantTypeLabel(typeId)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              رقم الحساب / المكنة / الخدمة *
            </label>
            <span className="text-[10px] text-slate-400">يقبل أي طول رقم أو كود</span>
          </div>
          <div className="relative">
            <Smartphone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="numeric"
              required
              autoFocus
              placeholder="مثال: 123456 أو 010XXXXXXXX"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(cleanInstantAccountNumber(e.target.value))}
              dir="ltr"
              className="w-full pl-3.5 pr-10 py-2.5 text-base font-bold font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
          {duplicateAccount && (
            <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-black flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                الرقم ({clean}) مسجل بالفعل على {INSTANT_PROVIDERS[provider].label} كـ {getInstantTypeLabel(duplicateAccount.numberType)}
              </span>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            اسم أو وصف الرقم
          </label>
          <input
            type="text"
            placeholder={`مثال: ${providerMeta?.label} ماستر الفرع، مكنة تجزئة المحطة...`}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        {isEdit ? (
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-900/40 space-y-2">
            {(editingAccount?.provider === 'fawry' || provider === 'fawry') ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div>
                      <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200 block">
                        الرصيد الأساسي الحالي
                      </span>
                      <span className="text-[10px] text-amber-700 dark:text-amber-400">
                        الرصيد محمي ضد التعديل
                      </span>
                    </div>
                  </div>
                  <span className="font-mono font-black text-sm text-amber-900 dark:text-amber-100">
                    {formatCurrency(editingAccount?.balance || 0)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 sm:border-r sm:border-amber-200/80 dark:sm:border-amber-800/50 sm:pr-2.5">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <span className="text-[11px] font-bold text-blue-900 dark:text-blue-200 block">
                        رصيد كارت وهوا الحالي
                      </span>
                      <span className="text-[10px] text-blue-700 dark:text-blue-400">
                        الرصيد محمي ضد التعديل
                      </span>
                    </div>
                  </div>
                  <span className="font-mono font-black text-sm text-blue-900 dark:text-blue-100">
                    {formatCurrency(editingAccount?.cardAirBalance || 0)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div>
                    <span className="text-xs font-bold text-amber-900 dark:text-amber-200 block">
                      الرصيد الحالي (محمي ضد التعديل)
                    </span>
                    <span className="text-[10px] text-amber-700 dark:text-amber-400">
                      لا يمكن تعديل الرصيد عند التعديل؛ استخدم سجل المشتريات للشحن
                    </span>
                  </div>
                </div>
                <span className="font-mono font-black text-sm text-amber-900 dark:text-amber-100">
                  {formatCurrency(editingAccount?.balance || 0)}
                </span>
              </div>
            )}
            <p className="text-[10px] text-amber-700 dark:text-amber-400 font-bold">
              لا يمكن تعديل الرصيد بالزيادة أو النقصان من التعديل؛ استخدم زر «شحن رصيد» أو سجل المشتريات.
            </p>
          </div>
        ) : provider === 'fawry' ? (
          <div className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  الرصيد الأساسي (ج.م)
                </label>
                <NumericInput
                  value={balance}
                  onChange={(e) => setBalance(e.target.value)}
                  className="w-full px-3.5 py-2 text-base font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-emerald-700 dark:text-emerald-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  رصيد كارت وهوا (ج.م)
                </label>
                <NumericInput
                  value={cardAirBalance}
                  onChange={(e) => setCardAirBalance(e.target.value)}
                  className="w-full px-3.5 py-2 text-base font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-blue-700 dark:text-blue-300"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-400">
              يظهر الرصيدان ضمن خط فوري وتُضاف قيمتهما الإجمالية إلى إجمالي السيولة في رأس المال.
            </p>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              الرصيد الحالي (ج.م)
            </label>
            <NumericInput
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              className="w-full px-3.5 py-2 text-base font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-emerald-700 dark:text-emerald-300"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              يظهر ضمن تابة المخزون وإجمالي السيولة في رأس المال.
            </p>
          </div>
        )}

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="اختياري..."
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={handleClose} className="px-4 py-2 text-xs font-bold text-slate-500">
            إلغاء
          </button>
          <button
            type="submit"
            className="btn-interactive px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md"
          >
            {isEdit ? 'حفظ التعديلات' : 'إضافة الرقم'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
