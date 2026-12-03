import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { Lock, Unlock, ShieldCheck, KeyRound, X, Eye, EyeOff, AlertTriangle, UserCheck } from 'lucide-react';

export default function OwnerPinModal() {
  const {
    pinModalState,
    setPinModalState,
    securityConfig,
    unlockOwnerMode,
    setupOwnerPinAndLock
  } = useCash();

  const dialogRef = useRef(null);
  const inputRef = useRef(null);

  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [selectedCashierId, setSelectedCashierId] = useState(
    securityConfig?.cashiers?.[0]?.id || 'cashier-default'
  );

  const isOpen = Boolean(pinModalState?.isOpen);
  const isSetupMode = pinModalState?.mode === 'setup_and_lock';

  const handleClose = () => {
    setPin('');
    setConfirmPin('');
    setError('');
    setShowPin(false);
    setPinModalState((prev) => ({ ...prev, isOpen: false }));
  };

  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose
  });

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setConfirmPin('');
      setError('');
      setShowPin(false);
      setSelectedCashierId(
        pinModalState?.pendingCashier?.id || securityConfig?.cashiers?.[0]?.id || 'cashier-default'
      );
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen, pinModalState?.mode]);

  if (!shouldRender) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (isSetupMode) {
      if (pin.trim().length < 4) {
        setError('يجب أن يتكون الرمز السري للمدير من 4 أرقام على الأقل');
        return;
      }
      if (pin.trim() !== confirmPin.trim()) {
        setError('الرمز السري وتأكيده غير متطابقين');
        return;
      }
      const chosen = (securityConfig?.cashiers || []).find((c) => c.id === selectedCashierId)
        || pinModalState?.pendingCashier
        || securityConfig?.cashiers?.[0];
      const res = setupOwnerPinAndLock(pin, chosen);
      if (!res?.ok) {
        setError(res?.error || 'حدث خطأ أثناء حفظ الرمز');
      }
      return;
    }

    const res = unlockOwnerMode(pin);
    if (!res?.ok) {
      setError(res?.error || 'الرمز السري غير صحيح');
      setPin('');
      inputRef.current?.focus();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="owner-pin-title"
      className="fixed inset-0 m-auto z-50 w-[94vw] max-w-md bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/70 overflow-hidden text-slate-900 dark:text-white"
    >
      <div className={`p-5 text-white flex items-center justify-between ${
        isSetupMode
          ? 'bg-gradient-to-r from-amber-600 to-orange-600'
          : 'bg-gradient-to-r from-slate-900 to-slate-800'
      }`}>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-white/15 border border-white/20">
            {isSetupMode ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
          </div>
          <div>
            <h2 id="owner-pin-title" className="text-sm sm:text-base font-black">
              {isSetupMode ? 'تعيين رمز أمان المدير (PIN)' : 'فتح وضع المدير (الصلاحيات الكاملة)'}
            </h2>
            <p className="text-[11px] text-white/80 mt-0.5">
              {isSetupMode
                ? 'مطلوب لتأمين الرجوع من وضع الكاشير وحماية الأرقام الحساسة'
                : 'أدخل الرمز السري للمدير لإلغاء قيود الكاشير'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="p-1.5 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        {pinModalState?.reason && (
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{pinModalState.reason}</span>
          </div>
        )}

        {isSetupMode && (securityConfig?.cashiers?.length || 0) > 1 && (
          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-amber-600" />
              <span>اسم الكاشير المستلم للشفت:</span>
            </label>
            <select
              value={selectedCashierId}
              onChange={(e) => setSelectedCashierId(e.target.value)}
              className="w-full px-3 py-2.5 text-xs sm:text-sm font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
            >
              {(securityConfig.cashiers || []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-red-600" />
            <span>{isSetupMode ? 'أدخل رمز المدير الجديد (4 إلى 8 أرقام):' : 'أدخل الرمز السري للمدير:'}</span>
          </label>
          <div className="relative">
            <input
              ref={inputRef}
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={8}
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\s/g, ''));
                if (error) setError('');
              }}
              placeholder="••••"
              dir="ltr"
              className="w-full h-12 px-4 pl-10 text-center text-lg font-mono font-black tracking-[0.35em] bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/40"
              required
            />
            <button
              type="button"
              onClick={() => setShowPin((v) => !v)}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              tabIndex={-1}
            >
              {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {isSetupMode && (
          <div>
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
              تأكيد الرمز السري:
            </label>
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={8}
              value={confirmPin}
              onChange={(e) => {
                setConfirmPin(e.target.value.replace(/\s/g, ''));
                if (error) setError('');
              }}
              placeholder="••••"
              dir="ltr"
              className="w-full h-12 px-4 text-center text-lg font-mono font-black tracking-[0.35em] bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              required
            />
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            إلغاء
          </button>
          <button
            type="submit"
            className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white shadow-md transition-all flex items-center gap-2 ${
              isSetupMode
                ? 'bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700'
                : 'bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700'
            }`}
          >
            {isSetupMode ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            <span>{isSetupMode ? 'حفظ الرمز وتفعيل وضع الكاشير' : 'فتح وضع المدير'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
