import React, { useState, useRef, useEffect } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { 
  cleanEgyptianPhone, 
  isValidEgyptianPhone, 
  getEgyptianPhoneError, 
  getEgyptianCarrier,
  EGYPTIAN_CARRIERS,
  CLIENT_WALLET_TYPES,
  normalizeClientWalletType,
  getClientWalletTypeMeta,
  normalizeClientTier,
  REGULAR_CLIENT_SERVICE_SLOTS,
  extractRegularClientSlotValues,
  buildRegularClientWallets,
  hasWalletLimit,
  cleanClientWalletNumber,
  isValidClientWalletNumber,
  getClientWalletNumberError,
  resolveEntityCommissionPreset,
  getTodayString,
  isWalletInSameClientShift
} from '../utils/formatters';
import { ClientCommissionControl, useClientCommission } from './CommissionControl';
import NumericInput from './NumericInput';
import { UserPlus, X, Plus, Trash2, Smartphone, CheckCircle2, AlertCircle, MessageCircle } from 'lucide-react';

export default function AddClientModal() {
  const { activeModal, setActiveModal, modalData, setModalData, addClient, updateClient, showToast, clients } = useCash();
  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);

  const isEdit = activeModal === 'editClient';
  const editingClient = isEdit ? modalData?.client : null;

  const [name, setName] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [clientType, setClientType] = useState('عادي');
  const [clientTier, setClientTier] = useState('vip');
  const defaultCommission = useClientCommission('none', '0.995');
  const [regularSlots, setRegularSlots] = useState(() => extractRegularClientSlotValues([]));
  const [wallets, setWallets] = useState([
    { phoneNumber: '', label: 'محفظة 1', totalLimit: 200000, carrier: '', walletType: 'vodafone_cash' }
  ]);

  const resetForm = (preferredTier = 'vip') => {
    setName('');
    setWhatsappPhone('');
    setNotes('');
    setClientType('عادي');
    setClientTier(normalizeClientTier(preferredTier));
    defaultCommission.reset('none', '0.995');
    setRegularSlots(extractRegularClientSlotValues([]));
    setWallets([{ phoneNumber: '', label: 'محفظة 1', totalLimit: 200000, carrier: '', walletType: 'vodafone_cash' }]);
  };

  const handleClose = () => {
    if (isEdit && setModalData) setModalData(null);
    setActiveModal(null);
  };

  const isOpen = (activeModal === 'addClient' || isEdit) && (!isEdit || Boolean(editingClient));
  const shouldRender = useDialogPresence(isOpen, dialogRef, {
    onRequestClose: handleClose,
    onExited: resetForm,
  });

  useEffect(() => {
    if (!isOpen) return;
    submitLockRef.current = false;
    if (isEdit && editingClient) {
      setName(editingClient.name || '');
      setWhatsappPhone(editingClient.whatsappPhone || '');
      setNotes(editingClient.notes || '');
      setClientType(editingClient.clientType || 'عادي');
      setClientTier(normalizeClientTier(editingClient.clientTier));
      setRegularSlots(extractRegularClientSlotValues(editingClient.wallets || []));
      const preset = resolveEntityCommissionPreset(editingClient);
      defaultCommission.reset(preset.mode, preset.factor);
      const existingWallets = (editingClient.wallets || []).map((w, idx) => ({
        id: w.id,
        createdAt: w.createdAt,
        shiftId: w.shiftId || null,
        shiftBusinessDate: w.shiftBusinessDate || '',
        phoneNumber: w.phoneNumber || '',
        label: w.label || `محفظة ${idx + 1}`,
        totalLimit: Number(w.totalLimit) || 200000,
        carrier: w.carrier || '',
        walletType: normalizeClientWalletType(w.walletType)
      }));
      setWallets(
        existingWallets.length > 0
          ? existingWallets
          : [{ phoneNumber: '', label: 'محفظة 1', totalLimit: 200000, carrier: '', walletType: 'vodafone_cash' }]
      );
    } else if (activeModal === 'addClient') {
      resetForm(modalData?.defaultTier || 'vip');
    }
  }, [isOpen, isEdit, editingClient?.id, modalData?.defaultTier]);

  const whatsappCarrier = getEgyptianCarrier(whatsappPhone);
  const whatsappPhoneError = whatsappPhone.length >= 3 ? getEgyptianPhoneError(whatsappPhone) : null;
  const isWhatsappValid = isValidEgyptianPhone(whatsappPhone);

  const handleAddWalletRow = () => {
    setWallets(prev => [
      ...prev,
      { phoneNumber: '', label: `محفظة ${prev.length + 1}`, totalLimit: 200000, carrier: '', walletType: 'vodafone_cash' }
    ]);
  };

  const handleRemoveWalletRow = (index) => {
    setWallets(prev => prev.filter((_, i) => i !== index));
  };

  const handleWalletChange = (index, field, value) => {
    setWallets(prev =>
      prev.map((w, i) => {
        if (i !== index) return w;
        if (field === 'walletType') {
          const nextType = normalizeClientWalletType(value);
          return {
            ...w,
            walletType: nextType,
            phoneNumber: cleanClientWalletNumber(w.phoneNumber, nextType),
            carrier: nextType === 'vodafone_cash' ? (w.carrier || '') : nextType
          };
        }
        if (field === 'phoneNumber') {
          return { ...w, phoneNumber: cleanClientWalletNumber(value, w.walletType || 'vodafone_cash') };
        }
        return { ...w, [field]: value };
      })
    );
  };

  const handleRegularSlotChange = (walletType, field, value) => {
    setRegularSlots((prev) => ({
      ...prev,
      [walletType]: {
        ...(prev[walletType] || {}),
        [field]: field === 'phoneNumber' ? cleanClientWalletNumber(value, walletType) : value
      }
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
      if (!name.trim()) return;

      // Validate WhatsApp number if entered
      const cleanWhatsapp = whatsappPhone.trim() ? cleanEgyptianPhone(whatsappPhone) : '';
      if (cleanWhatsapp && !isValidEgyptianPhone(cleanWhatsapp)) {
        showToast(
          getEgyptianPhoneError(cleanWhatsapp) || 'رقم الواتساب غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً',
          'error'
        );
        return;
      }

      const activeShiftObj = isEdit && editingClient?.dailyShift?.isActive ? editingClient.dailyShift : null;
      const todayStr = getTodayString();
      const nextTier = normalizeClientTier(clientTier);
      const nextCommMode = defaultCommission.mode;
      const nextCommPercent = nextCommMode === 'none' ? 1 : (Number(defaultCommission.factor) || 0.995);

      if (nextTier === 'regular') {
        // Validate only filled regular service slots (all 5 are optional)
        for (const def of REGULAR_CLIENT_SERVICE_SLOTS) {
          const entry = regularSlots[def.walletType] || {};
          const rawVal = entry.phoneNumber || '';
          const cleanVal = cleanClientWalletNumber(rawVal, def.walletType, { trim: true });
          if (cleanVal.length > 0 && !isValidClientWalletNumber(cleanVal, def.walletType)) {
            const typeMeta = getClientWalletTypeMeta(def.walletType);
            showToast(
              typeMeta.requiresEgyptianPhone
                ? `رقم ${def.label} (${rawVal}) غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً`
                : (getClientWalletNumberError(cleanVal, def.walletType) || `يرجى التأكد من ${def.label}`),
              'error'
            );
            return;
          }
        }

        const regularWallets = buildRegularClientWallets(regularSlots, {
          activeShiftObj,
          todayStr,
          nowStamp: Date.now()
        });

        if (isEdit && editingClient) {
          const regularIds = new Set(regularWallets.map((w) => w.id).filter(Boolean));
          const preservedExtraWallets = (editingClient.wallets || []).filter(
            (w) => w && w.id && !regularIds.has(w.id)
          );
          updateClient(editingClient.id, {
            name: name.trim(),
            notes: notes.trim(),
            whatsappPhone: cleanWhatsapp,
            clientTier: 'regular',
            commissionMode: nextCommMode,
            commissionPercent: nextCommPercent,
            wallets: [...regularWallets, ...preservedExtraWallets]
          });
          didComplete = true;
          handleClose();
        } else {
          const created = addClient({
            name,
            notes,
            clientType,
            clientTier: 'regular',
            whatsappPhone: cleanWhatsapp,
            wallets: regularWallets,
            commissionMode: nextCommMode,
            commissionPercent: nextCommPercent
          });
          if (created) {
            didComplete = true;
            handleClose();
          }
        }
        return;
      }

      // Filter out rows where phone is empty
      const filledWallets = wallets.filter(w => w.phoneNumber.trim().length > 0);

      // Validate each entered wallet using its chosen service type
      for (let i = 0; i < filledWallets.length; i++) {
        const resolvedType = normalizeClientWalletType(filledWallets[i].walletType);
        const typeMeta = getClientWalletTypeMeta(resolvedType);
        const clean = cleanClientWalletNumber(filledWallets[i].phoneNumber, resolvedType, { trim: true });
        if (!isValidClientWalletNumber(clean, resolvedType)) {
          showToast(
            typeMeta.requiresEgyptianPhone
              ? `رقم ${typeMeta.name} #${i + 1} (${filledWallets[i].phoneNumber}) غير صحيح! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015 ويتكون من 11 رقماً`
              : (getClientWalletNumberError(clean, resolvedType) || `يرجى إدخال رقم ${typeMeta.name} #${i + 1}`),
            'error'
          );
          return;
        }
        filledWallets[i].walletType = resolvedType;
        filledWallets[i].phoneNumber = clean;
        filledWallets[i].carrier = resolvedType === 'vodafone_cash'
          ? (filledWallets[i].carrier || getEgyptianCarrier(clean)?.id || '')
          : resolvedType;
      }

      // Check for duplicates within the SAME shift in the form (allow repeats across different shifts or clients)
      const resolvedRows = filledWallets.map((w) => {
        if (w.id) return w;
        return {
          ...w,
          shiftId: activeShiftObj?.shiftId || null,
          shiftBusinessDate: activeShiftObj?.businessDate || todayStr,
          createdAt: new Date().toISOString()
        };
      });

      for (let i = 0; i < resolvedRows.length; i++) {
        for (let j = i + 1; j < resolvedRows.length; j++) {
          if (
            resolvedRows[i].phoneNumber === resolvedRows[j].phoneNumber &&
            normalizeClientWalletType(resolvedRows[i].walletType) === normalizeClientWalletType(resolvedRows[j].walletType) &&
            isWalletInSameClientShift(resolvedRows[i], editingClient, resolvedRows[j])
          ) {
            showToast(`⚠️ لا يمكن تكرار الرقم (${resolvedRows[i].phoneNumber}) مرتين في نفس اليومية!`, 'error');
            return;
          }
        }
      }

      if (isEdit && editingClient) {
        const nowStamp = Date.now();
        const updatedWallets = resolvedRows.map((w, idx) => {
          const wt = normalizeClientWalletType(w.walletType);
          const wtMeta = getClientWalletTypeMeta(wt);
          const usesLimit = hasWalletLimit(wt);
          return {
            id: w.id || `wallet-${nowStamp}-${idx}`,
            phoneNumber: w.phoneNumber,
            walletType: wt,
            carrier: wt === 'vodafone_cash' ? (w.carrier || getEgyptianCarrier(w.phoneNumber)?.id || '') : wt,
            label: (w.label || (wt === 'vodafone_cash' ? `محفظة ${idx + 1}` : wtMeta.name)).trim(),
            totalLimit: usesLimit ? (Number(w.totalLimit) || 200000) : 0,
            shiftId: w.shiftId || null,
            shiftBusinessDate: w.shiftBusinessDate || todayStr,
            createdAt: w.createdAt || new Date().toISOString()
          };
        });

        updateClient(editingClient.id, {
          name: name.trim(),
          notes: notes.trim(),
          whatsappPhone: cleanWhatsapp,
          clientTier: 'vip',
          commissionMode: nextCommMode,
          commissionPercent: nextCommPercent,
          wallets: updatedWallets
        });
        didComplete = true;
        handleClose();
      } else {
        const created = addClient({
          name,
          notes,
          clientType,
          clientTier: 'vip',
          whatsappPhone: cleanWhatsapp,
          wallets: filledWallets,
          commissionMode: nextCommMode,
          commissionPercent: nextCommPercent
        });
        if (created) {
          didComplete = true;
          handleClose();
        }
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
      aria-labelledby="add-client-title"
      className="fixed inset-0 m-auto z-50 w-[95vw] sm:max-w-2xl lg:max-w-3xl bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-5 sm:p-6 bg-slate-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-white/10">
            <UserPlus className="w-5 h-5 text-red-500" />
          </div>
          <div>
            <h2 id="add-client-title" className="text-lg font-bold">
              {isEdit ? 'تعديل بيانات العميل' : 'إضافة عميل جديد'}
            </h2>
            <p className="text-xs text-slate-400">
              {isEdit ? 'تعديل الاسم والواتساب ونسبة العمولة وأرقام المحافظ والليميت' : 'يمكنك إضافة أكثر من رقم محمول وتعيين الليميت لكل رقم'}
            </p>
          </div>
        </div>

        <button
          onClick={handleClose}
          type="button"
          className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
        {/* Client Tier Selector: كبار عملاء vs عملاء عاديين */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            تصنيف العميل في الدليل
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setClientTier('vip')}
              className={`btn-interactive py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                clientTier === 'vip'
                  ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span>كبار عملاء</span>
            </button>
            <button
              type="button"
              onClick={() => setClientTier('regular')}
              className={`btn-interactive py-2.5 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                clientTier === 'regular'
                  ? 'bg-red-600 text-white border-red-600 shadow-sm'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span>عميل عادي</span>
            </button>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            اسم العميل / الشركة *
          </label>
          <input
            type="text"
            required
            autoFocus
            placeholder="مثال: الحاج محمود الأعصر"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
          />
        </div>

        {/* WhatsApp Phone */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>رقم الواتساب (للمطالبات والتقارير المباشرة)</span>
              <span className="text-[10px] text-slate-400 font-normal">(اختياري)</span>
            </label>
            {whatsappCarrier ? (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                {whatsappCarrier.name}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 font-mono" dir="ltr">010 / 011 / 012 / 015</span>
            )}
          </div>
          <div className="relative">
            <input
              type="tel"
              maxLength={11}
              placeholder="010XXXXXXXX (اختياري - لو ترك فارغاً يعتمد أول رقم محفظة)"
              value={whatsappPhone}
              onChange={(e) => setWhatsappPhone(cleanEgyptianPhone(e.target.value))}
              className={`w-full px-3.5 py-2.5 text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-colors ${
                isWhatsappValid
                  ? 'border-emerald-500 focus:ring-emerald-500/40 bg-emerald-50/10'
                  : whatsappPhoneError
                  ? 'border-rose-400 focus:ring-rose-500/40'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-500/40'
              }`}
              dir="ltr"
            />
          </div>
          {whatsappPhoneError && (
            <p className="text-[11px] text-rose-500 font-bold mt-1 flex items-center gap-1">
              <span>{whatsappPhoneError}</span>
            </p>
          )}
          {isWhatsappValid && (
            <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1 flex items-center gap-1">
              <span>✓ رقم واتساب مصري صحيح ({whatsappCarrier?.name})</span>
            </p>
          )}
          <p className="text-[11px] text-slate-400 mt-1">
            يُستخدم هذا الرقم لإرسال كشف الحساب والمطالبات المالية مباشرة إلى شات العميل على الواتساب بضغطة زر واحدة.
          </p>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات أو تفاصيل عن العميل
          </label>
          <input
            type="text"
            placeholder="مثال: تاجر أجهزة، مورد أغذية..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/50"
          />
        </div>

        {/* Client classification: عادي أو مدين (عند الإضافة فقط) */}
        {!isEdit && (
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              تصنيف نوع العميل الأولي
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setClientType('عادي')}
                className={`btn-interactive py-2.5 px-2 rounded-xl border text-xs font-black flex items-center justify-center gap-1 transition-all ${
                  clientType === 'عادي'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-750'
                }`}
              >
                <span>عادي (حساب خالص)</span>
              </button>
              <button
                type="button"
                onClick={() => setClientType('مدين')}
                className={`btn-interactive py-2.5 px-2 rounded-xl border text-xs font-black flex items-center justify-center gap-1 transition-all ${
                  clientType === 'مدين'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-750'
                }`}
              >
                <span>مدين (عليه آجل)</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              ملاحظة: يتحول العميل تلقائياً إلى «دائن» في حالة واحدة فقط: عندما يقوم بسداد مبلغ أكبر من الدين المستحق عليه.
            </p>
          </div>
        )}

        {/* Default Client Commission Ratio */}
        <ClientCommissionControl
          compact={false}
          allowNone
          title="نسبة العمولة الافتراضية للعميل (اختياري):"
          commission={defaultCommission}
          summaryLabel="على العميل"
        />

        {/* Wallets / Service Accounts */}
        {clientTier === 'regular' ? (
          <div className="pt-2 space-y-3">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-red-600" />
              <span>أرقام وحسابات العميل</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {REGULAR_CLIENT_SERVICE_SLOTS.map((slot) => {
                const entry = regularSlots[slot.walletType] || { phoneNumber: '', carrier: '' };
                const typeMeta = getClientWalletTypeMeta(slot.walletType);
                const requiresEgyptian = typeMeta.requiresEgyptianPhone;
                const isNameAcc = typeMeta.isNameAccount;
                const cleanVal = cleanClientWalletNumber(entry.phoneNumber || '', slot.walletType, { trim: true });
                const isValid = cleanVal.length > 0 && isValidClientWalletNumber(cleanVal, slot.walletType);
                const hasError = requiresEgyptian && cleanVal.length >= 3 && !isValid;
                const carrier = slot.walletType === 'vodafone_cash'
                  ? getEgyptianCarrier(entry.phoneNumber || '', entry.carrier)
                  : null;

                return (
                  <div
                    key={slot.walletType}
                    className={`p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/70 space-y-1.5 ${
                      slot.walletType === 'obay' ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                        {slot.label}
                      </span>
                      {slot.walletType === 'vodafone_cash' && (
                        <select
                          value={carrier?.id || ''}
                          onChange={(e) => handleRegularSlotChange(slot.walletType, 'carrier', e.target.value)}
                          className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 focus:outline-none focus:ring-1 focus:ring-red-400"
                        >
                          {!carrier && <option value="">الشبكة (تلقائي)</option>}
                          {EGYPTIAN_CARRIERS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <input
                      type={requiresEgyptian ? 'tel' : 'text'}
                      maxLength={requiresEgyptian ? 11 : undefined}
                      placeholder={slot.placeholder}
                      value={entry.phoneNumber || ''}
                      onChange={(e) => handleRegularSlotChange(slot.walletType, 'phoneNumber', e.target.value)}
                      className={`w-full px-3 py-2 text-xs font-bold ${isNameAcc ? '' : 'font-mono'} bg-white dark:bg-slate-900 border rounded-xl text-slate-900 dark:text-white transition-colors ${
                        isValid
                          ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                          : hasError
                          ? 'border-rose-400 ring-1 ring-rose-400/30'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                      dir={isNameAcc ? 'rtl' : 'ltr'}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
        <div className="pt-2">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-red-600" />
              <span>أرقام المحافظ الخاصة بالعميل والليميت</span>
            </label>
            <button
              type="button"
              onClick={handleAddWalletRow}
              className="text-xs font-bold text-red-600 dark:text-red-400 hover:underline flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة رقم إضافي</span>
            </button>
          </div>

          <div className="space-y-3">
            {wallets.map((wallet, idx) => {
              const rowWalletType = normalizeClientWalletType(wallet.walletType);
              const rowTypeMeta = getClientWalletTypeMeta(rowWalletType);
              const requiresEgyptian = rowTypeMeta.requiresEgyptianPhone;
              const rowIsName = rowTypeMeta.isNameAccount;
              const rowUsesLimit = rowTypeMeta.hasLimit;
              const cleanVal = cleanClientWalletNumber(wallet.phoneNumber, rowWalletType, { trim: true });
              const carrier = rowWalletType === 'vodafone_cash' ? getEgyptianCarrier(wallet.phoneNumber, wallet.carrier) : null;
              const isValid = isValidClientWalletNumber(wallet.phoneNumber, rowWalletType);
              const hasInput = wallet.phoneNumber.length > 0;
              const hasError = requiresEgyptian && hasInput && !isValid && wallet.phoneNumber.length >= 3;
              const activeShiftObj = isEdit && editingClient?.dailyShift?.isActive ? editingClient.dailyShift : null;
              const curRowRef = wallet.id
                ? wallet
                : {
                    ...wallet,
                    shiftId: activeShiftObj?.shiftId || null,
                    shiftBusinessDate: activeShiftObj?.businessDate || getTodayString(),
                    createdAt: new Date().toISOString()
                  };
              const isDupInForm = isValid && wallets.some((other, oIdx) => {
                if (oIdx === idx) return false;
                const otherType = normalizeClientWalletType(other.walletType);
                if (otherType !== rowWalletType) return false;
                if (cleanClientWalletNumber(other.phoneNumber, otherType, { trim: true }).toLowerCase() !== cleanVal.toLowerCase()) return false;
                const otherRef = other.id
                  ? other
                  : {
                      ...other,
                      shiftId: activeShiftObj?.shiftId || null,
                      shiftBusinessDate: activeShiftObj?.businessDate || getTodayString(),
                      createdAt: new Date().toISOString()
                    };
                return isWalletInSameClientShift(otherRef, editingClient, curRowRef);
              });

              return (
                <div
                  key={idx}
                  className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700/70 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold">{rowIsName ? `حساب #${idx + 1}` : `الرقم #${idx + 1}`}</span>
                      <select
                        value={rowWalletType}
                        onChange={(e) => handleWalletChange(idx, 'walletType', e.target.value)}
                        className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-red-400"
                        title="اختر نوع الخدمة / الحساب"
                      >
                        {CLIENT_WALLET_TYPES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      {rowWalletType === 'vodafone_cash' && (
                        <select
                          value={carrier?.id || ''}
                          onChange={(e) => handleWalletChange(idx, 'carrier', e.target.value)}
                          className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50 focus:outline-none focus:ring-1 focus:ring-red-400"
                          title="نوع الشبكة المقترح تلقائياً (يمكنك تغييره لو الرقم محوّل لشبكة أخرى)"
                        >
                          {!carrier && <option value="">الشبكة (تلقائي)</option>}
                          {EGYPTIAN_CARRIERS.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {wallets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveWalletRow(idx)}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-1">
                      <input
                        type={requiresEgyptian ? 'tel' : 'text'}
                        maxLength={requiresEgyptian ? 11 : undefined}
                        placeholder={
                          requiresEgyptian
                            ? '010XXXXXXXX'
                            : rowIsName
                            ? `اسم ${rowTypeMeta.name}`
                            : `رقم ${rowTypeMeta.name}`
                        }
                        value={wallet.phoneNumber}
                        onChange={(e) => handleWalletChange(idx, 'phoneNumber', e.target.value)}
                        className={`w-full px-2.5 py-1.5 text-xs font-bold ${rowIsName ? '' : 'font-mono'} bg-white dark:bg-slate-900 border rounded-lg text-slate-900 dark:text-white transition-colors ${
                          isValid
                            ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                            : hasError
                            ? 'border-rose-400 ring-1 ring-rose-400/30'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                        dir={rowIsName ? 'rtl' : 'ltr'}
                      />
                    </div>

                    <div className={rowUsesLimit ? 'sm:col-span-1' : 'sm:col-span-2'}>
                      <input
                        type="text"
                        placeholder={rowIsName ? 'وصف إضافي (اختياري)' : 'تسمية المحفظة (اختياري)'}
                        value={wallet.label}
                        onChange={(e) => handleWalletChange(idx, 'label', e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
                      />
                    </div>

                    {rowUsesLimit && (
                      <div className="sm:col-span-1">
                        <NumericInput
                          placeholder="الليميت (افتراضي 200000)"
                          value={wallet.totalLimit}
                          onChange={(e) => handleWalletChange(idx, 'totalLimit', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          title="الليميت الأقصى (افتراضي 200,000 ج.م)"
                        />
                      </div>
                    )}
                  </div>
                  {isDupInForm && (
                    <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-black flex items-center gap-1.5 animate-fadeIn">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600" />
                      <span>
                        {`⚠️ تنبيه: ${rowIsName ? 'الاسم' : 'الرقم'} (${cleanVal}) مكرر في صف آخر في نفس اليومية!`}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400 mt-2">
            * الليميت (60,000 ج.م يومياً / 200,000 ج.م شهرياً) ينطبق على أرقام فودافون كاش فقط.
          </p>
        </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-400"
          >
            إلغاء
          </button>
          <button
            type="submit"
            className="btn-interactive px-6 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-sm shadow-md"
          >
            {isEdit ? 'حفظ التعديلات' : 'حفظ العميل'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
