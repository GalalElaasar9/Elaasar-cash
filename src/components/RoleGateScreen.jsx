import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useCash } from '../context/CashContext';
import ElaasarLogo from './ElaasarLogo';
import {
  ShieldCheck,
  Users,
  KeyRound,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  AlertTriangle,
  LogOut,
  Sun,
  Moon,
  UserCheck,
  Sparkles,
  CheckCircle2
} from 'lucide-react';

export default function RoleGateScreen() {
  const { currentUser, logout } = useAuth();
  const {
    securityConfig,
    completeRoleGateLogin,
    theme,
    toggleTheme
  } = useCash();

  const cashiers = securityConfig?.cashiers || [];
  const hasOwnerPin = Boolean(securityConfig?.ownerPinHash);
  const hasAnyEmployeePin = cashiers.some((c) => Boolean(c.pinHash));

  const [role, setRole] = useState('owner'); // 'owner' | 'employee'
  const [selectedCashierId, setSelectedCashierId] = useState(() =>
    hasAnyEmployeePin ? 'auto' : (cashiers[0]?.id || '')
  );
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');

  const pinInputRef = useRef(null);

  useEffect(() => {
    setSelectedCashierId((prev) => {
      if (hasAnyEmployeePin && (prev === 'auto' || cashiers.some((c) => c.id === prev))) {
        return prev;
      }
      if (!hasAnyEmployeePin) {
        return cashiers[0]?.id || '';
      }
      return 'auto';
    });
  }, [hasAnyEmployeePin, cashiers.length]);

  useEffect(() => {
    setPin('');
    setConfirmPin('');
    setError('');
    setTimeout(() => pinInputRef.current?.focus(), 60);
  }, [role, selectedCashierId]);

  const selectedCashierObj = selectedCashierId === 'auto'
    ? null
    : cashiers.find((c) => c.id === selectedCashierId) || cashiers[0] || null;

  const employeeNeedsPin = role === 'employee' && (
    selectedCashierId === 'auto' ? hasAnyEmployeePin : Boolean(selectedCashierObj?.pinHash)
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    const res = completeRoleGateLogin({
      role,
      pin,
      confirmPin,
      cashierId: selectedCashierId
    });

    if (!res?.ok) {
      setError(res?.error || 'تعذر التحقق من الرمز السري');
      setPin('');
      pinInputRef.current?.focus();
    }
  };

  const handleSkipInitialSetup = () => {
    setError('');
    const res = completeRoleGateLogin({
      role: 'owner',
      allowSkipInitialOwnerSetup: true
    });
    if (!res?.ok) {
      setError(res?.error || 'تعذر المتابعة');
    }
  };

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-rose-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6 relative overflow-hidden"
    >
      {/* Top Bar */}
      <div className="w-full max-w-2xl mx-auto flex items-center justify-between gap-3 z-10">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 shadow-2xs min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate" dir="ltr">
            {currentUser?.email || currentUser?.displayName || 'حساب المتجر'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
          >
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => logout()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold transition-colors"
            title="تسجيل الخروج وتغيير الإيميل"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </div>

      {/* Center Verification Card */}
      <div className="w-full max-w-lg mx-auto my-6 z-10">
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="p-5 sm:p-6 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white text-center space-y-2">
            <div className="flex justify-center">
              <ElaasarLogo size="sm" showSubtitle={false} />
            </div>
            <h1 className="text-lg sm:text-xl font-black">
              تأكيد هوية المستخدم
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed max-w-sm mx-auto">
              هل أنت <strong className="text-white">المدير</strong> صاحب الإيميل أم <strong className="text-amber-300">موظف</strong> في المحل؟ اختر صفتك وأدخل رمز الـ PIN للمتابعة.
            </p>
          </div>

          <div className="p-5 sm:p-6 space-y-5">
            {/* Role Selector Cards */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole('owner')}
                className={`p-3.5 rounded-2xl border-2 text-right transition-all flex flex-col gap-1.5 ${
                  role === 'owner'
                    ? 'bg-red-50/70 dark:bg-red-950/30 border-red-600 shadow-md shadow-red-600/10'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className={`p-2 rounded-xl ${
                    role === 'owner'
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}>
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  {role === 'owner' && (
                    <CheckCircle2 className="w-4 h-4 text-red-600" />
                  )}
                </div>
                <span className="text-sm font-black text-slate-900 dark:text-white">
                  أنا المدير
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  صلاحيات كاملة + الأرباح والإعدادات
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRole('employee')}
                className={`p-3.5 rounded-2xl border-2 text-right transition-all flex flex-col gap-1.5 ${
                  role === 'employee'
                    ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-500 shadow-md shadow-amber-500/10'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className={`p-2 rounded-xl ${
                    role === 'employee'
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}>
                    <Users className="w-5 h-5" />
                  </div>
                  {role === 'employee' && (
                    <CheckCircle2 className="w-4 h-4 text-amber-500" />
                  )}
                </div>
                <span className="text-sm font-black text-slate-900 dark:text-white">
                  أنا موظف
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  دخول برمز الموظف وصلاحيات العمل اليومي
                </span>
              </button>
            </div>

            {/* Owner Panel */}
            {role === 'owner' ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                {!hasOwnerPin && (
                  <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      هذه أول مرة لتأمين الحساب: قم بتعيين <strong>رمز PIN خاص بالمدير</strong> الآن حتى لا يتمكن أي موظف من الدخول بصفة المدير.
                    </span>
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-red-600" />
                    <span>
                      {hasOwnerPin
                        ? 'أدخل رمز الـ PIN الخاص بالمدير:'
                        : 'أنشئ رمز الـ PIN للمدير (4 إلى 8 أرقام):'}
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      ref={pinInputRef}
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

                {!hasOwnerPin && (
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                      تأكيد رمز المدير:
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
                      className="w-full h-12 px-4 text-center text-lg font-mono font-black tracking-[0.35em] bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/40"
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

                <button
                  type="submit"
                  className="btn-interactive w-full py-3 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white text-sm font-black shadow-lg shadow-red-600/25 flex items-center justify-center gap-2"
                >
                  <Unlock className="w-4 h-4" />
                  <span>{hasOwnerPin ? 'تأكيد رمز المدير والدخول' : 'حفظ الرمز والدخول كمدير'}</span>
                </button>

                {!hasOwnerPin && (
                  <button
                    type="button"
                    onClick={handleSkipInitialSetup}
                    className="w-full py-2 text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
                  >
                    تخطي الآن والدخول كمدير (يمكن تعيين الرمز لاحقاً)
                  </button>
                )}
              </form>
            ) : !hasOwnerPin ? (
              /* Employee tab when Manager hasn't set an Owner PIN yet */
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs sm:text-sm text-amber-900 dark:text-amber-200 space-y-2">
                  <div className="flex items-center gap-2 font-black">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>يلزم إعداد رمز المدير أولاً</span>
                  </div>
                  <p className="text-xs leading-relaxed opacity-90">
                    لحماية البيانات الحساسة، يجب أن يدخل المدير أولاً ويعيّن رمز الـ PIN الخاص بالمدير (وإضافة رموز الموظفين من صفحة التحكم والصلاحيات).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRole('owner')}
                  className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs sm:text-sm font-black"
                >
                  الانتقال لإعداد رمز المدير
                </button>
              </div>
            ) : cashiers.length === 0 ? (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-700 dark:text-slate-200 space-y-2">
                  <div className="flex items-center gap-2 font-black">
                    <Users className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>لا يوجد موظفون مضافون حالياً</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    يجب على المدير الدخول أولاً وإضافة الموظفين وتعيين رمز PIN لكل موظف من صفحة «التحكم والصلاحيات».
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRole('owner')}
                  className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs sm:text-sm font-black"
                >
                  الرجوع لدخول المدير
                </button>
              </div>
            ) : (
              /* Employee Panel (Supports individual PIN per employee + auto-detect by PIN) */
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-amber-600" />
                    <span>
                      {hasAnyEmployeePin ? 'اختر اسمك أو أدخل رمز PIN مباشرة:' : 'اختر اسم الموظف للدخول:'}
                    </span>
                  </label>

                  <div className="flex flex-wrap gap-1.5">
                    {hasAnyEmployeePin && (
                      <button
                        type="button"
                        onClick={() => setSelectedCashierId('auto')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1 ${
                          selectedCashierId === 'auto'
                            ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>تحديد تلقائي بالرمز</span>
                      </button>
                    )}

                    {cashiers.map((c) => {
                      const isActive = selectedCashierId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCashierId(c.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
                            isActive
                              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white shadow-xs'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-400'
                          }`}
                        >
                          <span>{c.name}</span>
                          {c.pinHash ? (
                            <Lock className={`w-3 h-3 ${isActive ? 'text-emerald-400 dark:text-emerald-600' : 'text-emerald-600'}`} />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {employeeNeedsPin ? (
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                      <span>
                        {selectedCashierObj
                          ? `أدخل رمز PIN الخاص بالموظف (${selectedCashierObj.name}):`
                          : 'أدخل رمز PIN الخاص بك (يُحدَّد اسمك تلقائياً):'}
                      </span>
                    </label>
                    <div className="relative">
                      <input
                        ref={pinInputRef}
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
                        className="w-full h-12 px-4 pl-10 text-center text-lg font-mono font-black tracking-[0.35em] bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/40"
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
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                    لم يقم المدير بتعيين رمز PIN للموظف <strong>{selectedCashierObj?.name}</strong> بعد — يمكن للمدير إضافة رمز خاص لكل موظف من صفحة «التحكم والصلاحيات».
                  </div>
                )}

                {error && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="btn-interactive w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-sm font-black shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {selectedCashierObj
                      ? `دخول بوضع الموظف (${selectedCashierObj.name})`
                      : 'تحقق من الرمز والدخول كموظف'}
                  </span>
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Footer note */}
      <p className="text-center text-[11px] text-slate-400 dark:text-slate-500 z-10">
        جميع العمليات يتم توثيقها باسم المستخدم الذي سجّل الدخول برمز الـ PIN
      </p>
    </div>
  );
}
