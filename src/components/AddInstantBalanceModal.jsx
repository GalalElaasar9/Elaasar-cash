import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import {
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianNetworkName
} from '../utils/formatters';
import {
  INSTANT_PROVIDER_ORDER,
  INSTANT_PROVIDERS,
  getInstantProviderTypes,
  getInstantTypeLabel,
  getDefaultInstantType,
  isValidInstantType
} from '../utils/instantBalance';
import { X, Zap, AlertCircle, CheckCircle2, Smartphone } from 'lucide-react';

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
  const isEdit = activeModal === 'editInstantBalance';
  const editingAccount = modalData?.account;

  const [provider, setProvider] = useState(modalData?.provider || 'fawry');
  const [numberType, setNumberType] = useState(getDefaultInstantType(modalData?.provider || 'fawry'));
  const [phoneNumber, setPhoneNumber] = useState('');
  const [label, setLabel] = useState('');
  const [balance, setBalance] = useState('0');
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
        setNotes('');
      }
    }
  }, [isOpen, isEdit, editingAccount, modalData]);

  const types = getInstantProviderTypes(provider);
  const clean = cleanEgyptianPhone(phoneNumber);
  const carrier = getEgyptianNetworkName(phoneNumber);
  const phoneError = phoneNumber.length >= 3 ? getEgyptianPhoneError(phoneNumber) : null;
  const isPhoneValid = isValidEgyptianPhone(phoneNumber);

  const duplicateAccount = isPhoneValid
    ? instantBalanceAccounts.find((acc) => {
        if (isEdit && editingAccount && acc.id === editingAccount.id) return false;
        return acc.provider === provider && cleanEgyptianPhone(acc.phoneNumber) === clean;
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

    if (!INSTANT_PROVIDERS[provider]) {
      showToast('يرجى اختيار الخدمة: فوري أو مصاري أو أوباي', 'error');
      return;
    }
    if (!isValidInstantType(provider, numberType)) {
      showToast('نوع الرقم غير متاح لهذه الخدمة', 'error');
      return;
    }
    if (!isValidEgyptianPhone(clean)) {
      showToast(getEgyptianPhoneError(clean) || 'يجب أن يبدأ الرقم بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً', 'error');
      return;
    }
    if (duplicateAccount) {
      showToast(`هذا الرقم مسجل بالفعل على ${INSTANT_PROVIDERS[provider].label}`, 'error');
      return;
    }

    const payload = {
      provider,
      numberType,
      phoneNumber: clean,
      label: label.trim(),
      notes: notes.trim(),
      balance: Math.max(0, Number(balance) || 0)
    };

    if (isEdit && editingAccount) {
      updateInstantBalanceAccount(editingAccount.id, payload);
      handleClose();
      return;
    }

    const added = addInstantBalanceAccount({
      ...payload,
      initialBalance: payload.balance
    });
    if (added) handleClose();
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
      <div className="p-5 bg-gradient-to-r from-emerald-700 via-blue-700 to-emerald-800 text-white flex items-center justify-between">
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
              رقم الخدمة (11 رقم مصري) *
            </label>
            {carrier ? (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50">
                {carrier.name}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 font-mono">010 / 011 / 012 / 015</span>
            )}
          </div>
          <div className="relative">
            <Smartphone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="tel"
              required
              autoFocus
              maxLength={11}
              placeholder="010XXXXXXXX"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(cleanEgyptianPhone(e.target.value))}
              dir="ltr"
              className={`w-full pl-3.5 pr-10 py-2.5 text-base font-bold font-mono bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-white ${
                isPhoneValid
                  ? 'border-emerald-500 focus:ring-2 focus:ring-emerald-500/40'
                  : phoneError
                  ? 'border-rose-400 focus:ring-2 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-emerald-500/40'
              }`}
            />
          </div>
          {phoneError && (
            <p className="text-[11px] text-rose-500 font-bold mt-1 flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{phoneError}</span>
            </p>
          )}
          {isPhoneValid && !duplicateAccount && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>رقم صحيح وجاهز للتسجيل</span>
            </p>
          )}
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

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            الرصيد الحالي (ج.م)
          </label>
          <input
            type="number"
            min="0"
            step="any"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            className="w-full px-3.5 py-2 text-base font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-emerald-700 dark:text-emerald-300"
          />
          <p className="text-[11px] text-slate-400 mt-1">
            يظهر ضمن تابة المخزون وإجمالي السيولة في رأس المال.
          </p>
        </div>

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
