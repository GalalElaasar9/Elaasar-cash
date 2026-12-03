import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { 
  cleanEgyptianPhone, 
  isValidEgyptianPhone, 
  getEgyptianPhoneError, 
  getEgyptianCarrier 
} from '../utils/formatters';
import { Smartphone, X, CheckCircle2, AlertCircle } from 'lucide-react';

export default function AddWalletModal() {
  const { activeModal, setActiveModal, modalData, clients = [], shopWallets = [], addWallet, addShopWallet, showToast } = useCash();
  const dialogRef = useRef(null);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [label, setLabel] = useState('');
  const [totalLimit, setTotalLimit] = useState(200000);
  const [initialBalance, setInitialBalance] = useState('0');

  const isShopWallet = modalData?.isShopWallet;
  const handleClose = () => {
    setActiveModal(null);
  };

  const isOpen = activeModal === 'addWallet';
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
  });

  useEffect(() => {
    if (isOpen) {
      setPhoneNumber('');
      setLabel(isShopWallet ? 'خط مبيعات المحل' : '');
      setTotalLimit(200000);
      setInitialBalance('0');
    }
  }, [isOpen, isShopWallet]);

  const clean = cleanEgyptianPhone(phoneNumber);
  const carrier = getEgyptianCarrier(phoneNumber);
  const phoneError = phoneNumber.length >= 3 ? getEgyptianPhoneError(phoneNumber) : null;
  const isPhoneValid = isValidEgyptianPhone(phoneNumber);

  // Live duplicate detection (same client / other client / shop wallet)
  const currentClient = !isShopWallet && modalData?.clientId
    ? clients.find(c => c.id === modalData.clientId)
    : null;
  const isDuplicateSameClient = Boolean(
    isPhoneValid &&
    currentClient?.wallets?.some(w => cleanEgyptianPhone(w.phoneNumber) === clean)
  );
  const duplicateOtherClient = isPhoneValid && !isDuplicateSameClient
    ? clients.find(c => c.id !== modalData?.clientId && (c.wallets || []).some(w => cleanEgyptianPhone(w.phoneNumber) === clean))
    : null;
  const duplicateShopWallet = isPhoneValid && isShopWallet
    ? shopWallets.find(w => cleanEgyptianPhone(w.phoneNumber) === clean)
    : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isValidEgyptianPhone(clean)) {
      showToast(getEgyptianPhoneError(clean) || 'يجب أن يبدأ الرقم بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً', 'error');
      return;
    }

    if (isShopWallet) {
      if (duplicateShopWallet) {
        showToast(`⚠️ تنبيه: رقم خط المحل (${clean}) مكرر ومسجل بالفعل!`, 'error');
        return;
      }
      addShopWallet({
        phoneNumber: clean,
        label: label || 'خط المحل',
        totalLimit: Number(totalLimit) || 200000,
        initialBalance: Math.max(0, Number(initialBalance) || 0)
      });
      handleClose();
      return;
    }

    if (!modalData?.clientId) return;

    if (isDuplicateSameClient) {
      showToast(`⚠️ تنبيه: الرقم (${clean}) مكرر ومسجل بالفعل لنفس العميل "${currentClient?.name}"!`, 'error');
      return;
    }
    if (duplicateOtherClient) {
      showToast(`⚠️ تنبيه: الرقم (${clean}) مكرر ومسجل بالفعل للعميل "${duplicateOtherClient.name}"!`, 'error');
      return;
    }

    const added = addWallet(modalData.clientId, {
      phoneNumber: clean,
      label: label || 'محفظة جديدة',
      totalLimit: Number(totalLimit) || 200000
    });

    if (added) {
      handleClose();
    }
  };

  if (!shouldRender) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="add-wallet-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-red-600/20 text-red-500">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 id="add-wallet-title" className="text-base font-bold">
              {isShopWallet ? 'إضافة خط جديد للمحل (فودافون كاش)' : 'إضافة رقم محفظة جديد'}
            </h2>
            <p className="text-xs text-slate-400">
              {isShopWallet ? 'أرقام وخطوط المحل الشخصية' : `للعميل: ${modalData?.clientName}`}
            </p>
          </div>
        </div>

        <button
          onClick={handleClose}
          type="button"
          className="p-1 text-slate-400 hover:text-white rounded-lg"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              رقم المحفظة (رقم مصري 11 رقم) *
            </label>
            {carrier ? (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50">
                {carrier.name} ({carrier.code})
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 font-mono">
                010 / 011 / 012 / 015
              </span>
            )}
          </div>
          <div>
            <input
              type="tel"
              required
              autoFocus
              maxLength={11}
              placeholder="010XXXXXXXX"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(cleanEgyptianPhone(e.target.value))}
              className={`w-full px-3.5 py-2.5 text-base font-bold font-mono bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-white transition-colors ${
                isPhoneValid
                  ? 'border-emerald-500 focus:ring-2 focus:ring-emerald-500/40'
                  : phoneError
                  ? 'border-rose-400 focus:ring-2 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-red-500/40'
              }`}
              dir="ltr"
            />
          </div>
          {phoneError && (
            <p className="text-[11px] text-rose-500 font-bold mt-1 flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{phoneError}</span>
            </p>
          )}
          {isPhoneValid && !isDuplicateSameClient && !duplicateOtherClient && !duplicateShopWallet && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>رقم مصري صحيح ({carrier?.name})</span>
            </p>
          )}
          {(isDuplicateSameClient || duplicateOtherClient || duplicateShopWallet) && (
            <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-black flex items-start gap-2 animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>
                {isDuplicateSameClient
                  ? `⚠️ تنبيه: هذا الرقم (${clean}) مكرر ومسجل بالفعل لنفس العميل (${currentClient?.name})!`
                  : duplicateShopWallet
                  ? `⚠️ تنبيه: هذا الرقم (${clean}) مكرر ومسجل بالفعل ضمن خطوط المحل!`
                  : `⚠️ تنبيه: هذا الرقم (${clean}) مكرر ومسجل بالفعل للعميل "${duplicateOtherClient?.name}"!`}
              </span>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            تسمية أو وصف المحفظة
          </label>
          <input
            type="text"
            placeholder="مثال: محفظة الفرع الجديد، خط المبيعات..."
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            الليميت المحدد للرقم (ج.م) *
          </label>
          <input
            type="number"
            min="1"
            step="any"
            required
            value={totalLimit}
            onChange={(e) => setTotalLimit(e.target.value)}
            className="w-full px-3.5 py-2 text-base font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          <p className="text-[11px] text-slate-400 mt-1">
            {isShopWallet
              ? 'الليميت مجرد حد أقصى للتحويلات (60,000 ج.م يومياً / 200,000 ج.م شهرياً) وليس رصيداً فعلياً.'
              : 'الليميت القياسي الافتراضي هو 200,000 ج.م شهرياً مع إمكانية تحويل حتى 60,000 ج.م يومياً.'}
          </p>
        </div>

        {isShopWallet && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              رصيد السيولة الافتتاحي بالخط (ج.م)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={initialBalance}
              onChange={(e) => setInitialBalance(e.target.value)}
              placeholder="0"
              className="w-full px-3.5 py-2 text-base font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-rose-600 dark:text-rose-400"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              يُضاف تلقائياً إلى إجمالي فودافون كاش في خزينة رأس المال.
            </p>
            {(Number(initialBalance) || 0) > (Number(totalLimit) || 200000) && (
              <div className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[11px] font-bold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  ⚠️ تنبيه: السيولة المدخلة ({Number(initialBalance).toLocaleString('en-US')} ج.م) أكبر من الحد الشهري للخط ({(Number(totalLimit) || 200000).toLocaleString('en-US')} ج.م). سيتم قبول المبلغ وإضافة الخط مع التنبيه.
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-xs font-bold text-slate-500"
          >
            إلغاء
          </button>
          <button
            type="submit"
            className="btn-interactive px-5 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-md"
          >
            إضافة الرقم
          </button>
        </div>
      </form>
    </dialog>
  );
}
