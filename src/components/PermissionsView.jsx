import React, { useState } from 'react';
import { useCash } from '../context/CashContext';
import {
  TAB_PERMISSION_DEFINITIONS,
  DATA_VISIBILITY_DEFINITIONS,
  ACTION_PERMISSION_DEFINITIONS,
  PERMISSION_PRESETS,
  hashPin,
  verifyPinHash,
  validateEmployeePin
} from '../utils/securityPermissions';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  Unlock,
  KeyRound,
  Eye,
  EyeOff,
  Users,
  UserPlus,
  Trash2,
  Clock,
  CheckCircle2,
  SlidersHorizontal,
  LayoutGrid,
  AlertTriangle
} from 'lucide-react';

function ToggleSwitch({ checked, onChange, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
        disabled ? 'opacity-50 cursor-not-allowed' : ''
      } ${checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'}`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
          checked ? '-translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export default function PermissionsView() {
  const {
    securityConfig,
    isCashierMode,
    updateSecurityConfig,
    lockToCashierMode,
    openPinUnlockModal,
    showToast
  } = useCash();

  const [selectedCashierId, setSelectedCashierId] = useState(
    securityConfig?.cashiers?.[0]?.id || ''
  );

  // Owner PIN Form state
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [confirmPinInput, setConfirmPinInput] = useState('');
  const [showPins, setShowPins] = useState(false);

  // Add Cashier Form state
  const [newCashierName, setNewCashierName] = useState('');
  const [newCashierPin, setNewCashierPin] = useState('');
  const [editingPinCashierId, setEditingPinCashierId] = useState(null);
  const [editingCashierPinVal, setEditingCashierPinVal] = useState('');

  if (isCashierMode) {
    return (
      <section className="max-w-lg mx-auto my-8 bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 border border-slate-200 dark:border-slate-800 shadow-sm text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center border border-rose-200 dark:border-rose-900">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-black text-slate-900 dark:text-white">
          صفحة التحكم والصلاحيات مقفولة للمدير فقط
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          أدخل الرمز السري للمدير (PIN) لفتح التحكم في صلاحيات الموظفين والأرقام الحساسة.
        </p>
        <button
          type="button"
          onClick={() => openPinUnlockModal('أدخل الرمز السري للمدير لفتح صفحة الصلاحيات')}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 text-white text-xs sm:text-sm font-black shadow-md"
        >
          <Unlock className="w-4 h-4" />
          <span>فتح وضع المدير (PIN)</span>
        </button>
      </section>
    );
  }

  const hasOwnerPin = Boolean(securityConfig?.ownerPinHash);
  const cashiers = securityConfig?.cashiers || [];
  const cashierTabs = securityConfig?.cashierTabs || {};
  const cashierRules = securityConfig?.cashierRules || {};

  const allowedTabsCount = TAB_PERMISSION_DEFINITIONS.filter((t) => cashierTabs[t.id]).length;

  const handleToggleTab = (tabId, nextVal) => {
    updateSecurityConfig((prev) => ({
      ...prev,
      cashierTabs: {
        ...prev.cashierTabs,
        [tabId]: nextVal
      }
    }));
  };

  const handleToggleRule = (ruleId, nextVal) => {
    updateSecurityConfig((prev) => ({
      ...prev,
      cashierRules: {
        ...prev.cashierRules,
        [ruleId]: nextVal
      }
    }));
  };

  const handleApplyPreset = (presetKey) => {
    const preset = PERMISSION_PRESETS[presetKey];
    if (!preset) return;
    updateSecurityConfig((prev) => ({
      ...prev,
      cashierTabs: { ...preset.tabs },
      cashierRules: { ...preset.rules }
    }));
    showToast(`تم تطبيق وضع "${preset.label}" بنجاح`, 'success');
  };

  const handleSavePin = (e) => {
    e.preventDefault();
    if (hasOwnerPin && !verifyPinHash(currentPinInput.trim(), securityConfig.ownerPinHash)) {
      showToast('الرمز السري الحالي غير صحيح', 'error');
      return;
    }
    const cleanNew = newPinInput.trim();
    if (cleanNew.length < 4) {
      showToast('يجب أن يتكون الرمز السري من 4 أرقام على الأقل', 'error');
      return;
    }
    if (cleanNew !== confirmPinInput.trim()) {
      showToast('الرمز الجديد وتأكيده غير متطابقين', 'error');
      return;
    }
    const newHash = hashPin(cleanNew);
    const conflictEmp = (cashiers || []).find((c) => c.pinHash && c.pinHash === newHash);
    if (conflictEmp) {
      showToast(`هذا الرمز مستخدم للموظف "${conflictEmp.name}"، اختر رمزاً مختلفاً للمدير`, 'error');
      return;
    }
    updateSecurityConfig((prev) => ({
      ...prev,
      ownerPinHash: newHash
    }));
    setCurrentPinInput('');
    setNewPinInput('');
    setConfirmPinInput('');
    showToast('تم حفظ رمز أمان المدير (PIN) بنجاح', 'success');
  };

  const handleAddCashier = (e) => {
    e.preventDefault();
    const clean = newCashierName.trim();
    if (!clean) {
      showToast('يرجى إدخال اسم الموظف', 'error');
      return;
    }
    if (cashiers.some((c) => c.name.trim() === clean)) {
      showToast('يوجد موظف مسجل بنفس الاسم بالفعل', 'error');
      return;
    }
    let pinHash = '';
    const cleanPin = newCashierPin.trim();
    if (cleanPin) {
      const check = validateEmployeePin(cleanPin, cashiers, securityConfig?.ownerPinHash);
      if (!check.ok) {
        showToast(check.error, 'error');
        return;
      }
      pinHash = check.pinHash;
    }
    const newEntry = {
      id: `cashier-${Date.now()}`,
      name: clean,
      pinHash
    };
    updateSecurityConfig((prev) => ({
      ...prev,
      cashiers: [...(prev.cashiers || []), newEntry]
    }));
    setSelectedCashierId(newEntry.id);
    setNewCashierName('');
    setNewCashierPin('');
    showToast(
      pinHash
        ? `تمت إضافة الموظف "${clean}" وتفعيل رمز PIN الخاص به بنجاح`
        : `تمت إضافة الموظف "${clean}" بنجاح`,
      'success'
    );
  };

  const handleSaveEmployeePin = (cashierId) => {
    const target = cashiers.find((c) => c.id === cashierId);
    if (!target) return;
    const check = validateEmployeePin(
      editingCashierPinVal,
      cashiers,
      securityConfig?.ownerPinHash,
      cashierId
    );
    if (!check.ok) {
      showToast(check.error, 'error');
      return;
    }
    updateSecurityConfig((prev) => ({
      ...prev,
      cashiers: (prev.cashiers || []).map((c) =>
        c.id === cashierId ? { ...c, pinHash: check.pinHash } : c
      )
    }));
    setEditingPinCashierId(null);
    setEditingCashierPinVal('');
    showToast(`تم حفظ رمز PIN للموظف "${target.name}" بنجاح`, 'success');
  };

  const handleClearEmployeePin = (cashierId) => {
    const target = cashiers.find((c) => c.id === cashierId);
    if (!target) return;
    updateSecurityConfig((prev) => ({
      ...prev,
      cashiers: (prev.cashiers || []).map((c) =>
        c.id === cashierId ? { ...c, pinHash: '' } : c
      )
    }));
    setEditingPinCashierId(null);
    setEditingCashierPinVal('');
    showToast(`تمت إزالة رمز PIN عن "${target.name}"`, 'info');
  };

  const handleDeleteCashier = (cashierId) => {
    updateSecurityConfig((prev) => ({
      ...prev,
      cashiers: (prev.cashiers || []).filter((c) => c.id !== cashierId)
    }));
    if (selectedCashierId === cashierId) {
      const remaining = cashiers.filter((c) => c.id !== cashierId);
      setSelectedCashierId(remaining[0]?.id || '');
    }
    showToast('تم حذف الموظف بنجاح', 'info');
  };

  const handleActivateCashierMode = () => {
    const chosen = cashiers.find((c) => c.id === selectedCashierId) || cashiers[0] || null;
    if (!chosen) {
      showToast('يرجى إضافة موظف واحد على الأقل أولاً من قائمة الموظفين', 'warning');
      return;
    }
    lockToCashierMode(chosen);
  };

  const operationalRules = ACTION_PERMISSION_DEFINITIONS.filter((r) => r.group === 'operational');
  const sensitiveRules = ACTION_PERMISSION_DEFINITIONS.filter((r) => r.group === 'sensitive');

  return (
    <section className="space-y-5 sm:space-y-6 animate-view-fade">
      {/* Top Hero Header & Quick Lock */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 dark:from-red-600 dark:to-rose-700 text-white flex items-center justify-center shrink-0 shadow-sm">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-xl font-black text-slate-900 dark:text-white">
                  التحكم والصلاحيات (وضع الموظف وأمان المدير)
                </h2>
                <span className="text-[11px] font-black px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  وضع المدير مفعّل 🔓
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                حدّد بدقة الصفحات والأرقام والإجراءات المسموحة للموظف، وأغلق الخيارات الحساسة برمز سري خاص بك.
              </p>
            </div>
          </div>

          {/* Lock to Employee Shift CTA */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            {cashiers.length > 0 && (
              <select
                value={selectedCashierId}
                onChange={(e) => setSelectedCashierId(e.target.value)}
                className="px-3 py-2.5 text-xs sm:text-sm font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-red-500/30"
                title="اختر الموظف المستلم للعمل"
              >
                {cashiers.map((c) => (
                  <option key={c.id} value={c.id}>
                    الموظف: {c.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleActivateCashierMode}
              className="btn-interactive flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white text-xs sm:text-sm font-black shadow-md shadow-red-600/25"
            >
              <Lock className="w-4 h-4" />
              <span>تفعيل وضع الموظف الآن</span>
            </button>
          </div>
        </div>

        {/* Summary Status Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">الصفحات المتاحة للموظف</span>
            <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white mt-0.5 block">
              {allowedTabsCount} من {TAB_PERMISSION_DEFINITIONS.length} صفحة
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">الأرباح وأسعار التكلفة</span>
            <span className={`text-sm sm:text-base font-black mt-0.5 block ${
              !cashierRules.viewProfits && !cashierRules.viewCostPrices ? 'text-emerald-600' : 'text-amber-600'
            }`}>
              {!cashierRules.viewProfits && !cashierRules.viewCostPrices ? 'مخفية تماماً 🔒' : 'مفتوحة جزئياً'}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">الحذف والتعديل والمسار</span>
            <span className={`text-sm sm:text-base font-black mt-0.5 block ${
              !cashierRules.allowDelete && !cashierRules.allowEdit && !cashierRules.allowRerouteRecharge && !cashierRules.allowReopenAndMoveShifts ? 'text-emerald-600' : 'text-rose-600'
            }`}>
              {!cashierRules.allowDelete && !cashierRules.allowEdit && !cashierRules.allowRerouteRecharge && !cashierRules.allowReopenAndMoveShifts ? 'مقفول 🔒' : 'مفتوح جزئياً'}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">حالة رمز الأمان (PIN)</span>
            <span className={`text-sm sm:text-base font-black mt-0.5 block ${hasOwnerPin ? 'text-emerald-600' : 'text-amber-600'}`}>
              {hasOwnerPin ? 'مؤمّن ومُفعل ✅' : 'لم يُعيّن بعد ⚠️'}
            </span>
          </div>
        </div>
      </div>

      {/* Quick Presets */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-red-600" />
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            قوالب جاهزة لضبط الصلاحيات بضغطة واحدة
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {Object.values(PERMISSION_PRESETS).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset.id)}
              className="text-right p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 hover:border-red-400 dark:hover:border-red-500 hover:bg-red-50/40 dark:hover:bg-red-950/20 transition-all space-y-1"
            >
              <div className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center justify-between gap-2">
                <span>{preset.label}</span>
                <CheckCircle2 className="w-4 h-4 text-red-600 shrink-0" />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {preset.description}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* PIN + Auto-lock + Cashiers Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Owner PIN & Auto Lock */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {hasOwnerPin ? 'تغيير الرمز السري للمدير (PIN)' : 'تعيين الرمز السري للمدير (PIN)'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  يُطلب عند الخروج من وضع الموظف (يُحفظ مشفراً)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPins((v) => !v)}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={showPins ? 'إخفاء الأرقام' : 'إظهار الأرقام'}
            >
              {showPins ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <form onSubmit={handleSavePin} className="space-y-3">
            {hasOwnerPin && (
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  الرمز السري الحالي:
                </label>
                <input
                  type={showPins ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={8}
                  value={currentPinInput}
                  onChange={(e) => setCurrentPinInput(e.target.value.replace(/\s/g, ''))}
                  placeholder="••••"
                  dir="ltr"
                  className="w-full h-10 px-3 text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  required
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  الرمز الجديد (4-8 أرقام):
                </label>
                <input
                  type={showPins ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={8}
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value.replace(/\s/g, ''))}
                  placeholder="••••"
                  dir="ltr"
                  className="w-full h-10 px-3 text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  تأكيد الرمز الجديد:
                </label>
                <input
                  type={showPins ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={8}
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value.replace(/\s/g, ''))}
                  placeholder="••••"
                  dir="ltr"
                  className="w-full h-10 px-3 text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs font-black transition-colors"
            >
              {hasOwnerPin ? 'تحديث رمز المدير' : 'حفظ رمز المدير الآن'}
            </button>
          </form>

          {/* Auto-lock Timer */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <div className="min-w-0">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">
                  القفل التلقائي لوضع الموظف عند الخمول
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                  يحوّل الجهاز تلقائياً لوضع الموظف لو تركته مفتوحاً
                </span>
              </div>
            </div>
            <select
              value={securityConfig?.autoLockMinutes || 0}
              onChange={(e) =>
                updateSecurityConfig((prev) => ({
                  ...prev,
                  autoLockMinutes: Number(e.target.value) || 0
                }))
              }
              className="px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white shrink-0"
            >
              <option value={0}>معطّل (يدوي)</option>
              <option value={5}>بعد 5 دقائق</option>
              <option value={10}>بعد 10 دقائق</option>
              <option value={15}>بعد 15 دقيقة</option>
              <option value={30}>بعد 30 دقيقة</option>
            </select>
          </div>
        </div>

        {/* Cashiers List (Shift Accountability) */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                الموظفين ورموز الدخول (PIN لكل موظف)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                أضف موظفيك وحدد رمز PIN خاص بكل موظف للدخول عند فتح الحساب وتوثيق عملياته باسمه
              </p>
            </div>
          </div>

          <form onSubmit={handleAddCashier} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              value={newCashierName}
              onChange={(e) => setNewCashierName(e.target.value)}
              placeholder="اسم الموظف (مثلاً: أحمد)"
              className="sm:col-span-5 h-10 px-3 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
            <input
              type={showPins ? 'text' : 'password'}
              inputMode="numeric"
              maxLength={8}
              value={newCashierPin}
              onChange={(e) => setNewCashierPin(e.target.value.replace(/\s/g, ''))}
              placeholder="رمز PIN (4-8 أرقام)"
              dir="ltr"
              className="sm:col-span-4 h-10 px-3 text-center text-xs sm:text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="sm:col-span-3 h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>إضافة</span>
            </button>
          </form>

          <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
            {cashiers.length === 0 ? (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1">
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  لا يوجد موظفون مسجلون حالياً
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  أضف أسماء الموظفين ورموز الـ PIN الخاصة بهم أعلاه ليتمكن كل موظف من الدخول بحسابه المقيّد.
                </p>
              </div>
            ) : (
              cashiers.map((c) => {
              const isEditingThis = editingPinCashierId === c.id;
              return (
                <div
                  key={c.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-black text-xs flex items-center justify-center shrink-0">
                        {c.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 truncate block">
                          {c.name}
                        </span>
                        <span className={`text-[10px] font-bold ${
                          c.pinHash ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                        }`}>
                          {c.pinHash ? 'مؤمّن بـ PIN خاص 🔒' : 'بدون رمز PIN ⚠️'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (isEditingThis) {
                            setEditingPinCashierId(null);
                            setEditingCashierPinVal('');
                          } else {
                            setEditingPinCashierId(c.id);
                            setEditingCashierPinVal('');
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-blue-700 dark:text-blue-300 hover:border-blue-400 transition-colors flex items-center gap-1"
                        title="تعيين أو تغيير رمز PIN لهذا الموظف"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>{c.pinHash ? 'تغيير PIN' : 'تعيين PIN'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => lockToCashierMode(c)}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-red-400 hover:text-red-600 transition-colors"
                        title="تفعيل وضع الموظف بهذا الاسم"
                      >
                        دخول بهذا الموظف 🔒
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCashier(c.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        title="حذف الموظف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditingThis && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                      <input
                        type={showPins ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={8}
                        value={editingCashierPinVal}
                        onChange={(e) => setEditingCashierPinVal(e.target.value.replace(/\s/g, ''))}
                        placeholder="أدخل PIN جديد (4-8 أرقام)"
                        dir="ltr"
                        className="flex-1 min-w-[140px] h-9 px-3 text-center text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveEmployeePin(c.id)}
                        className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black"
                      >
                        حفظ الرمز
                      </button>
                      {c.pinHash && (
                        <button
                          type="button"
                          onClick={() => handleClearEmployeePin(c.id)}
                          className="h-9 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 text-[11px] font-bold"
                        >
                          إزالة الرمز
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPinCashierId(null);
                          setEditingCashierPinVal('');
                        }}
                        className="h-9 px-2.5 rounded-lg text-slate-500 text-[11px] font-bold hover:bg-slate-200/60 dark:hover:bg-slate-700"
                      >
                        إلغاء
                      </button>
                    </div>
                  )}
                </div>
              );
            }))}
          </div>
        </div>
      </div>

      {/* Section 1: Tab / Page Visibility */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <LayoutGrid className="w-4 h-4 text-emerald-600" />
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              1. الصفحات المسموح للموظف برؤيتها وفتحها
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              أي صفحة تغلقها هنا ستختفي من القائمة ولن يستطيع الموظف فتحها حتى بالرابط المباشر
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {TAB_PERMISSION_DEFINITIONS.map((tab) => {
            const enabled = Boolean(cashierTabs[tab.id]);
            return (
              <div
                key={tab.id}
                className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                  enabled
                    ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-900/50'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                      {tab.label}
                    </span>
                    {tab.sensitive && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                        حساسة
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {tab.description}
                  </p>
                </div>
                <ToggleSwitch
                  checked={enabled}
                  onChange={(val) => handleToggleTab(tab.id, val)}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Sensitive Data Visibility */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-amber-600" />
          <div>
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              2. إظهار أو إخفاء الأرقام والسجلات الحساسة
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              يخفي الأرباح، أسعار التكلفة والجملة، إجماليات رأس المال، وتصفح التواريخ السابقة داخل الصفحات المسموحة
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {DATA_VISIBILITY_DEFINITIONS.map((rule) => {
            const enabled = Boolean(cashierRules[rule.id]);
            return (
              <div
                key={rule.id}
                className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                  enabled
                    ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50'
                    : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-700/60'
                }`}
              >
                <div className="min-w-0">
                  <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white block">
                    {rule.label}
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {rule.description}
                  </p>
                </div>
                <ToggleSwitch
                  checked={enabled}
                  onChange={(val) => handleToggleRule(rule.id, val)}
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 3: Action Permissions (Operational + Sensitive) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Operational Actions */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-slate-800 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              3أ. العمليات اليومية المسموحة للموظف
            </h3>
          </div>
          <div className="space-y-2.5">
            {operationalRules.map((rule) => {
              const enabled = Boolean(cashierRules[rule.id]);
              return (
                <div
                  key={rule.id}
                  className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white block">
                      {rule.label}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      {rule.description}
                    </span>
                  </div>
                  <ToggleSwitch
                    checked={enabled}
                    onChange={(val) => handleToggleRule(rule.id, val)}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Sensitive / Admin Actions */}
        <div className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 border border-rose-200/80 dark:border-rose-900/40 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              3ب. الإجراءات الحساسة والإدارية (مقفولة افتراضياً)
            </h3>
          </div>
          <div className="space-y-2.5">
            {sensitiveRules.map((rule) => {
              const enabled = Boolean(cashierRules[rule.id]);
              return (
                <div
                  key={rule.id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                    enabled
                      ? 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-300 dark:border-rose-800'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        {rule.label}
                      </span>
                      {enabled && (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      {rule.description}
                    </span>
                  </div>
                  <ToggleSwitch
                    checked={enabled}
                    onChange={(val) => handleToggleRule(rule.id, val)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
