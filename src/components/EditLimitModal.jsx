import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { 
  cleanEgyptianPhone, 
  isValidEgyptianPhone, 
  getEgyptianPhoneError, 
  getEgyptianCarrier,
  CLIENT_WALLET_TYPES,
  normalizeClientWalletType,
  getClientWalletTypeMeta,
  hasWalletLimit,
  cleanClientWalletNumber,
  isValidClientWalletNumber,
  getClientWalletNumberError,
  calculateWalletStats,
  formatCurrency,
  getShopWalletCostRate,
  findShopDuplicateWallet,
  findClientSameShiftDuplicateWallet
} from '../utils/formatters';
import CarrierSelector from './CarrierSelector';
import NumericInput from './NumericInput';
import { Edit2, X, RefreshCw, CheckCircle2, AlertCircle, Coins } from 'lucide-react';

export default function EditLimitModal() {
  const { activeModal, setActiveModal, modalData, setModalData, clients = [], shopWallets = [], transactions = [], updateWallet, updateShopWallet, showToast } = useCash();
  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);

  const [walletType, setWalletType] = useState('vodafone_cash');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [customCarrier, setCustomCarrier] = useState('');
  const [label, setLabel] = useState('');
  const [totalLimit, setTotalLimit] = useState(200000);
  const [balance, setBalance] = useState('0');

  const isShopWallet = modalData?.isShopWallet || modalData?.wallet?.isShopWallet || modalData?.clientId === 'shop';
  const activeWalletType = isShopWallet ? 'vodafone_cash' : walletType;
  const typeMeta = getClientWalletTypeMeta(activeWalletType);
  const requiresEgyptianPhone = typeMeta.requiresEgyptianPhone;
  const isNameAccount = !isShopWallet && typeMeta.isNameAccount;
  const walletUsesLimit = isShopWallet || hasWalletLimit(activeWalletType);

  const handleClose = () => {
    setActiveModal(null);
  };

  const isOpen = activeModal === 'editLimit' && Boolean(modalData?.wallet);
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
  });

  useEffect(() => {
    if (isOpen) {
      submitLockRef.current = false;
      setWalletType(normalizeClientWalletType(modalData.wallet.walletType));
      setPhoneNumber(modalData.wallet.phoneNumber || '');
      setCustomCarrier(modalData.wallet.carrier || '');
      setLabel(modalData.wallet.label || '');
      setTotalLimit(modalData.wallet.totalLimit || 200000);
      setBalance(String(modalData.wallet.balance !== undefined ? modalData.wallet.balance : 0));
    }
  }, [isOpen, modalData]);

  const handleWalletTypeChange = (nextType) => {
    setWalletType(nextType);
    setPhoneNumber((prev) => cleanClientWalletNumber(prev, nextType));
    if (nextType !== 'vodafone_cash') {
      setCustomCarrier('');
    }
  };

  const clean = cleanClientWalletNumber(phoneNumber, activeWalletType, { trim: true });
  const carrier = activeWalletType === 'vodafone_cash' ? getEgyptianCarrier(phoneNumber, customCarrier) : null;
  const phoneError = requiresEgyptianPhone && phoneNumber.length >= 3
    ? getClientWalletNumberError(phoneNumber, activeWalletType)
    : null;
  const isPhoneValid = isValidClientWalletNumber(phoneNumber, activeWalletType);

  const currentClient = !isShopWallet && modalData?.clientId
    ? clients.find(c => c.id === modalData.clientId)
    : null;
  const isDuplicateSameClient = Boolean(
    !isShopWallet &&
    isPhoneValid &&
    findClientSameShiftDuplicateWallet(currentClient, clean, modalData?.wallet?.id, new Date(), activeWalletType)
  );
  const duplicateShopWallet = isPhoneValid && isShopWallet
    ? findShopDuplicateWallet(shopWallets, clean, modalData?.wallet?.id)
    : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
      if (!modalData?.wallet?.id) return;

      if (!isValidClientWalletNumber(clean, activeWalletType)) {
        showToast(
          getClientWalletNumberError(clean, activeWalletType) ||
            'يجب أن يبدأ الرقم بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً',
          'error'
        );
        return;
      }

      if (isShopWallet) {
        if (duplicateShopWallet) {
          showToast(`⚠️ تنبيه: هذا الرقم (${clean}) مسجل بالفعل في خط المحل "${duplicateShopWallet.label}"!`, 'error');
          return;
        }
        const ok = updateShopWallet(modalData.wallet.id, {
          phoneNumber: clean,
          carrier: carrier?.id || '',
          label,
          totalLimit: Number(totalLimit) || 200000
        });
        if (ok !== false) {
          didComplete = true;
          handleClose();
        }
        return;
      }

      if (!modalData?.clientId) return;

      if (isDuplicateSameClient) {
        showToast(`⚠️ تنبيه: الرقم (${clean}) مكرر ومسجل بالفعل لنفس العميل "${currentClient?.name}" في نفس اليومية!`, 'error');
        return;
      }

      const ok = updateWallet(modalData.clientId, modalData.wallet.id, {
        phoneNumber: clean,
        walletType: activeWalletType,
        carrier: activeWalletType === 'vodafone_cash' ? (carrier?.id || '') : activeWalletType,
        label,
        totalLimit: walletUsesLimit ? (Number(totalLimit) || 200000) : 0
      });

      if (ok !== false) {
        didComplete = true;
        handleClose();
      }
    } finally {
      if (!didComplete) submitLockRef.current = false;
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
              {isShopWallet
                ? 'تعديل بيانات خط المحل والليميت'
                : walletUsesLimit
                ? 'تعديل بيانات المحفظة والليميت'
                : `تعديل بيانات حساب ${typeMeta.name}`}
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
        {!isShopWallet && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              نوع المحفظة / الخدمة *
            </label>
            <select
              value={walletType}
              onChange={(e) => handleWalletTypeChange(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/40"
            >
              {CLIENT_WALLET_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {requiresEgyptianPhone
                ? (activeWalletType === 'instapay' ? 'رقم إنستاباي (رقم مصري 11 رقم) *' : 'رقم المحفظة (رقم مصري 11 رقم) *')
                : isNameAccount
                ? `اسم ${typeMeta.name} *`
                : `رقم ${typeMeta.name} *`}
            </label>
            {requiresEgyptianPhone && (
              carrier ? (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50">
                  {carrier.name} ({carrier.code})
                </span>
              ) : (
                <span className="text-[10px] text-slate-400 font-mono">
                  010 / 011 / 012 / 015
                </span>
              )
            )}
          </div>
          <div>
            <input
              type={requiresEgyptianPhone ? 'tel' : 'text'}
              required
              maxLength={requiresEgyptianPhone ? 11 : undefined}
              placeholder={
                requiresEgyptianPhone
                  ? '010XXXXXXXX'
                  : isNameAccount
                  ? `ادخل اسم حساب ${typeMeta.name}`
                  : `ادخل رقم ${typeMeta.name}`
              }
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(cleanClientWalletNumber(e.target.value, activeWalletType))}
              className={`w-full px-3.5 py-2.5 text-base font-bold ${isNameAccount ? '' : 'font-mono'} bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-white transition-colors ${
                isPhoneValid
                  ? 'border-emerald-500 focus:ring-2 focus:ring-emerald-500/40'
                  : phoneError
                  ? 'border-rose-400 focus:ring-2 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-red-500/40'
              }`}
              dir={isNameAccount ? 'rtl' : 'ltr'}
            />
          </div>
          {phoneError && (
            <p className="text-[11px] text-rose-500 font-bold mt-1 flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{phoneError}</span>
            </p>
          )}
          {isPhoneValid && !isDuplicateSameClient && !duplicateShopWallet && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {requiresEgyptianPhone
                  ? `رقم مصري صحيح (${activeWalletType === 'instapay' ? 'إنستاباي' : (carrier?.name || '')})`
                  : isNameAccount
                  ? `اسم ${typeMeta.name} صالح للحفظ`
                  : `رقم ${typeMeta.name} صالح للحفظ`}
              </span>
            </p>
          )}
          {(isDuplicateSameClient || duplicateShopWallet) && (
            <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-black flex items-start gap-2 animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>
                {isDuplicateSameClient
                  ? `⚠️ تنبيه: ${isNameAccount ? 'هذا الاسم' : 'هذا الرقم'} (${clean}) مكرر ومسجل بالفعل لنفس العميل في نفس اليومية!`
                  : `⚠️ تنبيه: هذا الرقم (${clean}) مسجل بالفعل في خط المحل "${duplicateShopWallet?.label}"!`}
              </span>
            </div>
          )}
        </div>

        {(isShopWallet || activeWalletType === 'vodafone_cash') && (
          <CarrierSelector
            phoneNumber={phoneNumber}
            value={customCarrier}
            onChange={setCustomCarrier}
          />
        )}

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            {isNameAccount ? 'وصف / ملاحظة إضافية (اختياري)' : 'تسمية المحفظة'}
          </label>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        {walletUsesLimit && (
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
            <NumericInput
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
        )}

        {isShopWallet && (() => {
          const numBal = Math.max(0, Number(modalData?.wallet?.balance) || 0);
          const costInfo = getShopWalletCostRate(modalData?.wallet);
          return (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                    رصيد السيولة الحالي بالخط:
                  </span>
                  <span className="text-base font-black text-rose-600 dark:text-rose-400 font-mono">
                    {formatCurrency(numBal)}
                  </span>
                </div>
                {costInfo.hasCostBasis && (
                  <div className="text-left">
                    <span className="text-[10px] font-bold text-slate-400 block">متوسط تكلفة الشراء:</span>
                    <span className="px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-mono text-xs font-black" dir="ltr">
                      ×{Number(costInfo.costRate.toFixed(4))}
                    </span>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                لإضافة سيولة جديدة وتحديد نسبة خصم/تكلفة الشراء وحساب الربح عند البيع، استخدم فاتورة الشراء:
              </p>
              <button
                type="button"
                onClick={() => {
                  setModalData({ type: 'cash_liquidity', targetWalletId: modalData.wallet.id });
                  setActiveModal('addCashLiquidity');
                }}
                className="btn-interactive w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black shadow-xs"
              >
                <Coins className="w-4 h-4 shrink-0" />
                <span>شراء وتغذية رصيد من المشتريات</span>
              </button>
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
