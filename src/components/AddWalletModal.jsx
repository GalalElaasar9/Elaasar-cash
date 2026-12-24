import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { 
  cleanEgyptianPhone, 
  isValidEgyptianPhone, 
  getEgyptianPhoneError, 
  getEgyptianCarrier,
  CLIENT_WALLET_TYPES,
  getClientWalletTypeMeta,
  hasWalletLimit,
  cleanClientWalletNumber,
  isValidClientWalletNumber,
  getClientWalletNumberError,
  findShopDuplicateWallet,
  findClientSameShiftDuplicateWallet
} from '../utils/formatters';
import CarrierSelector from './CarrierSelector';
import NumericInput from './NumericInput';
import { Smartphone, X, CheckCircle2, AlertCircle } from 'lucide-react';

export default function AddWalletModal() {
  const { activeModal, setActiveModal, modalData, clients = [], shopWallets = [], addWallet, addShopWallet, showToast } = useCash();
  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);

  const [walletType, setWalletType] = useState('vodafone_cash');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [customCarrier, setCustomCarrier] = useState('');
  const [label, setLabel] = useState('');
  const [totalLimit, setTotalLimit] = useState(200000);
  const [initialBalance, setInitialBalance] = useState('0');

  const isShopWallet = modalData?.isShopWallet;
  const activeWalletType = isShopWallet ? 'vodafone_cash' : walletType;
  const typeMeta = getClientWalletTypeMeta(activeWalletType);
  const requiresEgyptianPhone = typeMeta.requiresEgyptianPhone;
  const isNameAccount = !isShopWallet && typeMeta.isNameAccount;
  const walletUsesLimit = isShopWallet || hasWalletLimit(activeWalletType);

  const handleClose = () => {
    setActiveModal(null);
  };

  const isOpen = activeModal === 'addWallet';
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
  });

  useEffect(() => {
    if (isOpen) {
      submitLockRef.current = false;
      setWalletType('vodafone_cash');
      setPhoneNumber('');
      setCustomCarrier('');
      setLabel(isShopWallet ? 'خط مبيعات المحل' : '');
      setTotalLimit(200000);
      setInitialBalance('0');
    }
  }, [isOpen, isShopWallet]);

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

  // Live duplicate detection:
  // - Shop wallets: strictly unique across all shop wallets
  // - Client wallets: allowed to repeat across DIFFERENT daily shifts, blocked only inside the SAME shift
  const currentClient = !isShopWallet && modalData?.clientId
    ? clients.find(c => c.id === modalData.clientId)
    : null;
  const isDuplicateSameClient = Boolean(
    !isShopWallet &&
    isPhoneValid &&
    findClientSameShiftDuplicateWallet(currentClient, clean, null, new Date(), activeWalletType)
  );
  const duplicateShopWallet = isPhoneValid && isShopWallet
    ? findShopDuplicateWallet(shopWallets, clean)
    : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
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
          showToast(`⚠️ تنبيه: رقم خط المحل (${clean}) مكرر ومسجل بالفعل!`, 'error');
          return;
        }
        addShopWallet({
          phoneNumber: clean,
          carrier: carrier?.id || '',
          label: label || 'خط المحل',
          totalLimit: Number(totalLimit) || 200000,
          initialBalance: 0
        });
        didComplete = true;
        handleClose();
        return;
      }

      if (!modalData?.clientId) return;

      if (isDuplicateSameClient) {
        showToast(`⚠️ تنبيه: الرقم (${clean}) مكرر ومسجل بالفعل لنفس العميل "${currentClient?.name}" في نفس اليومية الحالية!`, 'error');
        return;
      }

      const added = addWallet(modalData.clientId, {
        phoneNumber: clean,
        walletType: activeWalletType,
        carrier: activeWalletType === 'vodafone_cash' ? (carrier?.id || '') : activeWalletType,
        label: label || (activeWalletType === 'vodafone_cash' ? 'محفظة جديدة' : typeMeta.name),
        totalLimit: walletUsesLimit ? (Number(totalLimit) || 200000) : 0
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
              {isShopWallet ? 'إضافة خط جديد للمحل (فودافون كاش)' : (isNameAccount ? `إضافة حساب ${typeMeta.name}` : 'إضافة رقم محفظة جديد')}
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
              autoFocus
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
                  ? `اسم ${typeMeta.name} جاهز للحفظ`
                  : `رقم ${typeMeta.name} جاهز للحفظ`}
              </span>
            </p>
          )}
          {(isDuplicateSameClient || duplicateShopWallet) && (
            <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-black flex items-start gap-2 animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>
                {isDuplicateSameClient
                  ? `⚠️ تنبيه: ${isNameAccount ? 'هذا الاسم' : 'هذا الرقم'} (${clean}) مكرر ومسجل بالفعل لنفس العميل (${currentClient?.name}) في نفس اليومية!`
                  : `⚠️ تنبيه: هذا الرقم (${clean}) مكرر ومسجل بالفعل ضمن خطوط المحل!`}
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
            {isNameAccount ? 'وصف / ملاحظة إضافية (اختياري)' : 'تسمية أو وصف المحفظة'}
          </label>
          <input
            type="text"
            placeholder={isNameAccount ? 'مثال: الفرع الرئيسي...' : 'مثال: محفظة الفرع الجديد، خط المبيعات...'}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
          />
        </div>

        {walletUsesLimit && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              الليميت المحدد للرقم (ج.م) *
            </label>
            <NumericInput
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
        )}

        {isShopWallet && (
          <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200 space-y-1">
            <span className="font-black block">تغذية رصيد السيولة من المشتريات:</span>
            <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
              يبدأ الخط برصيد 0 ج.م، ويتم شحن وإضافة السيولة عبر فاتورة <strong>«شراء رصيد كاش»</strong> في المشتريات لتحديد سعر التكلفة ونسبة الخصم وحساب الربح الفعلي عند البيع.
            </p>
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
            {isNameAccount ? 'إضافة الحساب' : 'إضافة الرقم'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
