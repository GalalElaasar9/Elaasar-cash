import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { 
  cleanEgyptianPhone, 
  isValidEgyptianPhone, 
  getEgyptianPhoneError, 
  getEgyptianCarrier,
  calculateWalletStats,
  formatCurrency
} from '../utils/formatters';
import { Edit2, X, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

export default function EditLimitModal() {
  const { activeModal, setActiveModal, modalData, clients = [], transactions = [], updateWallet, updateShopWallet, showToast } = useCash();
  const dialogRef = useRef(null);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [label, setLabel] = useState('');
  const [totalLimit, setTotalLimit] = useState(200000);
  const [balance, setBalance] = useState('0');

  const isShopWallet = modalData?.isShopWallet || modalData?.wallet?.isShopWallet || modalData?.clientId === 'shop';

  const handleClose = () => {
    setActiveModal(null);
  };

  const isOpen = activeModal === 'editLimit' && Boolean(modalData?.wallet);
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
  });

  useEffect(() => {
    if (isOpen) {
      setPhoneNumber(modalData.wallet.phoneNumber || '');
      setLabel(modalData.wallet.label || '');
      setTotalLimit(modalData.wallet.totalLimit || 200000);
      setBalance(String(modalData.wallet.balance !== undefined ? modalData.wallet.balance : 0));
    }
  }, [isOpen, modalData]);

  const clean = cleanEgyptianPhone(phoneNumber);
  const carrier = getEgyptianCarrier(phoneNumber);
  const phoneError = phoneNumber.length >= 3 ? getEgyptianPhoneError(phoneNumber) : null;
  const isPhoneValid = isValidEgyptianPhone(phoneNumber);

  const currentClient = !isShopWallet && modalData?.clientId
    ? clients.find(c => c.id === modalData.clientId)
    : null;
  const isDuplicateSameClient = Boolean(
    isPhoneValid &&
    currentClient?.wallets?.some(w => w.id !== modalData?.wallet?.id && cleanEgyptianPhone(w.phoneNumber) === clean)
  );
  const duplicateOtherClient = isPhoneValid && !isDuplicateSameClient && !isShopWallet
    ? clients.find(c => c.id !== modalData?.clientId && (c.wallets || []).some(w => cleanEgyptianPhone(w.phoneNumber) === clean))
    : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!modalData?.wallet?.id) return;

    if (!isValidEgyptianPhone(clean)) {
      showToast(getEgyptianPhoneError(clean) || 'يجب أن يبدأ الرقم بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً', 'error');
      return;
    }

    if (isShopWallet) {
      updateShopWallet(modalData.wallet.id, {
        phoneNumber: clean,
        label,
        totalLimit: Number(totalLimit) || 200000,
        balance: Math.max(0, Number(balance) || 0)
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

    const ok = updateWallet(modalData.clientId, modalData.wallet.id, {
      phoneNumber: clean,
      label,
      totalLimit: Number(totalLimit) || 200000
    });

    if (ok !== false) {
      handleClose();
    }
  };

  if (!shouldRender) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="edit-wallet-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-red-600/20 text-red-500">
            <Edit2 className="w-5 h-5" />
          </div>
          <div>
            <h2 id="edit-wallet-title" className="text-base font-bold">
              {isShopWallet ? 'تعديل بيانات خط المحل والليميت' : 'تعديل بيانات المحفظة والليميت'}
            </h2>
            <p className="text-xs text-slate-400">
              {isShopWallet ? 'أرقام وخطوط المحل الشخصية' : `العميل: ${modalData?.clientName}`}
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
              maxLength={11}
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
          {isPhoneValid && !isDuplicateSameClient && !duplicateOtherClient && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>رقم مصري صحيح ({carrier?.name})</span>
            </p>
          )}
          {(isDuplicateSameClient || duplicateOtherClient) && (
            <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-black flex items-start gap-2 animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>
                {isDuplicateSameClient
                  ? `⚠️ تنبيه: هذا الرقم (${clean}) مكرر ومسجل بالفعل لنفس العميل!`
                  : `⚠️ تنبيه: هذا الرقم (${clean}) مكرر ومسجل بالفعل للعميل "${duplicateOtherClient?.name}"!`}
              </span>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            تسمية المحفظة
          </label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              الليميت الإجمالي (الحد الأقصى للرصيد)
            </label>
            <button
              type="button"
              onClick={() => setTotalLimit(200000)}
              className="text-[11px] text-red-600 dark:text-red-400 font-bold hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>إعادة للـ 200,000 القياسي</span>
            </button>
          </div>
          <input
            type="number"
            min="1"
            step="any"
            required
            value={totalLimit}
            onChange={(e) => setTotalLimit(e.target.value)}
            className="w-full px-3.5 py-2 text-lg font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
          {isShopWallet && (
            <p className="text-[11px] text-slate-400 mt-1">
              الليميت مجرد حد عدّاد للسحب/التحويل (60 ألف يومي / 200 ألف شهري) وليس رصيداً فعلياً بالخط.
            </p>
          )}
        </div>

        {isShopWallet && (() => {
          const cap = Number(totalLimit) || 200000;
          const numBal = Math.max(0, Number(balance) || 0);
          const oldBal = Math.max(0, Number(modalData?.wallet?.balance) || 0);
          const diff = Math.max(0, numBal - oldBal);
          const wStats = modalData?.wallet ? calculateWalletStats({ ...modalData.wallet, totalLimit: cap, isShopWallet: true }, transactions) : null;
          const isOverCap = numBal > cap || (wStats && diff > 0 && diff > wStats.remainingIncomingLimit);
          return (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                رصيد السيولة الحالي بالخط (ج.م)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={balance}
                onChange={(e) => setBalance(e.target.value)}
                className="w-full px-3.5 py-2 text-lg font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-rose-600 dark:text-rose-400"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                أي تعديل هنا يُحدّث إجمالي فودافون كاش في رأس المال تلقائياً.
              </p>
              {isOverCap && (
                <div className="mt-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200 text-[11px] font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>
                    ⚠️ تنبيه: السيولة المدخلة تتجاوز حد الـ {formatCurrency(cap)} على الخط. سيتم قبول التعديل وحفظه مع التنبيه.
                  </span>
                </div>
              )}
            </div>
          );
        })()}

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
            حفظ التعديلات
          </button>
        </div>
      </form>
    </dialog>
  );
}
