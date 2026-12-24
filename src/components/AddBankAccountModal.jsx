import React, { useState, useEffect, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { Building2, X, Lock, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../utils/formatters';
import NumericInput from './NumericInput';

const BANK_OPTIONS = [
  'البنك الأهلي المصري (NBE)',
  'بنك مصر (Banque Misr)',
  'البنك التجاري الدولي (CIB)',
  'بنك القاهرة (BDC)',
  'بنك الإسكندرية (AlexBank)',
  'بنك قطر الوطني (QNB)',
  'بنك فيصل الإسلامي المصري',
  'مصرف أبو ظبي الإسلامي (ADIB)',
  'البنك العربي الأفريقي الدولي (AAIB)',
  'بنك التعمير والإسكان (HDB)',
  'بنك saib',
  'البنك الأهلي الكويتي (ABK)',
  'بنك البركة مصر',
  'البريد المصري',
  'بنك آخر'
];

export default function AddBankAccountModal() {
  const {
    activeModal,
    setActiveModal,
    modalData,
    addBankAccount,
    updateBankAccount,
    showToast
  } = useCash();

  const dialogRef = useRef(null);
  const submitLockRef = useRef(false);
  const isEdit = activeModal === 'editBankAccount';
  const editingAccount = modalData?.account;

  const [accountName, setAccountName] = useState('');
  const [bankName, setBankName] = useState(BANK_OPTIONS[0]);
  const [customBankName, setCustomBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [initialBalance, setInitialBalance] = useState('0');
  const [isDefault, setIsDefault] = useState(false);
  const [notes, setNotes] = useState('');

  const isOpen = activeModal === 'addBankAccount' || activeModal === 'editBankAccount';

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
        setAccountName(editingAccount.accountName || '');
        if (BANK_OPTIONS.includes(editingAccount.bankName)) {
          setBankName(editingAccount.bankName);
          setCustomBankName('');
        } else {
          setBankName('بنك آخر');
          setCustomBankName(editingAccount.bankName || '');
        }
        setAccountNumber(editingAccount.accountNumber || '');
        setInitialBalance(String(editingAccount.balance || 0));
        setIsDefault(Boolean(editingAccount.isDefault));
        setNotes(editingAccount.notes || '');
      } else {
        setAccountName('');
        setBankName(BANK_OPTIONS[0]);
        setCustomBankName('');
        setAccountNumber('');
        setInitialBalance('0');
        setIsDefault(false);
        setNotes('');
      }
    }
  }, [isOpen, isEdit, editingAccount]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isOpen || submitLockRef.current) return;
    submitLockRef.current = true;
    let didComplete = false;
    try {
      const effectiveBank =
        bankName === 'بنك آخر' && customBankName.trim()
          ? customBankName.trim()
          : bankName === 'بنك آخر'
          ? ''
          : bankName;

      if (!effectiveBank) {
        showToast('يرجى كتابة اسم البنك', 'error');
        return;
      }

      const effectiveTitle = accountName.trim() || `حساب - ${effectiveBank}`;

      if (isEdit && editingAccount) {
        updateBankAccount(editingAccount.id, {
          accountName: effectiveTitle,
          bankName: effectiveBank,
          accountNumber: accountNumber.trim(),
          isDefault,
          notes: notes.trim()
        });
        didComplete = true;
        handleClose();
        return;
      }

      const res = addBankAccount({
        accountName: effectiveTitle,
        bankName: effectiveBank,
        accountNumber: accountNumber.trim(),
        initialBalance: Math.max(0, Number(initialBalance) || 0),
        isDefault,
        notes: notes.trim()
      });

      if (res) {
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
      aria-labelledby="add-bank-account-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      {/* Header */}
      <div className="p-5 bg-gradient-to-r from-blue-700 via-blue-700 to-blue-800 text-white flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-white/15 backdrop-blur-md">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h2 id="add-bank-account-title" className="text-base sm:text-lg font-black">
              {isEdit ? 'تعديل بيانات الحساب البنكي' : 'إضافة حساب بنكي جديد للمحل'}
            </h2>
            <p className="text-xs text-blue-100">
              ربط مباشر مع خزينة الحسابات البنكية في رأس المال
            </p>
          </div>
        </div>

        <button
          onClick={handleClose}
          type="button"
          className="p-1 text-white/80 hover:text-white rounded-xl hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Form Content */}
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
        {/* Account Title */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            اسم الحساب البنكي / التسمية <span className="text-rose-500 font-black">*</span>
          </label>
          <input
            type="text"
            required
            placeholder="مثال: حساب البنك الأهلي - الرئيسي"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>

        {/* Bank Selector */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            اسم البنك <span className="text-rose-500 font-black">*</span>
          </label>
          <select
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          >
            {BANK_OPTIONS.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>

          {bankName === 'بنك آخر' && (
            <input
              type="text"
              placeholder="اكتب اسم البنك يدوياً..."
              value={customBankName}
              onChange={(e) => setCustomBankName(e.target.value)}
              className="w-full mt-2 px-3.5 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              required
            />
          )}
        </div>

        {/* Account Number / IBAN (Optional) */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            رقم الحساب أو الـ IBAN أو رقم البطاقة (اختياري)
          </label>
          <input
            type="text"
            dir="ltr"
            placeholder="مثال: EG380002000156789... أو آخر 4 أرقام"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>

        {/* Initial / Locked Current Balance */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            {isEdit ? 'الرصيد الحالي للحساب (للعرض فقط)' : 'الرصيد الافتتاحي للحساب (ج.م)'}
          </label>
          {isEdit ? (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-xs font-bold">الرصيد محمي ضد التعديل</span>
              </div>
              <span className="text-sm sm:text-base font-black font-mono text-slate-900 dark:text-white">
                {formatCurrency(editingAccount?.balance || 0)}
              </span>
            </div>
          ) : (
            <div className="relative">
              <NumericInput
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                placeholder="0"
                className="w-full pl-12 pr-4 py-2.5 text-base font-black font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                ج.م
              </span>
            </div>
          )}
          <p className="text-[11px] text-slate-400 mt-1">
            {isEdit
              ? 'لا يمكن تعديل الرصيد بالزيادة أو النقصان من هنا — استخدم تسوية الخزينة في صفحة رأس المال عند الحاجة'
              : 'سيتم ضخ وإضافة هذا الرصيد تلقائياً إلى خزينة الحسابات البنكية في رأس المال'}
          </p>
        </div>

        {/* Set as Default */}
        <div className="p-3 bg-blue-50/70 dark:bg-blue-950/30 rounded-2xl border border-blue-200/80 dark:border-blue-900/40">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500/30 border-slate-300 dark:border-slate-600 accent-blue-600"
            />
            <div>
              <span className="text-xs font-black text-blue-950 dark:text-blue-200 block">
                تعيين كحساب بنكي افتراضي للمحل
              </span>
              <span className="text-[10px] text-blue-700/80 dark:text-blue-300/80 block">
                سيتم تمييزه كالحساب البنكي الرئيسي في قوائم رأس المال والحسابات
              </span>
            </div>
          </label>
        </div>

        {/* Notes */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
            ملاحظات أو بيان إضافي (اختياري)
          </label>
          <input
            type="text"
            placeholder="مثال: فرع الزقازيق، حساب جاري، مخصص للمشتريات..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3.5 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
        </div>

        {/* Footer Actions */}
        <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
          >
            إلغاء
          </button>

          <button
            type="submit"
            className="px-6 py-2.5 text-xs sm:text-sm font-black rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white shadow-md shadow-blue-600/25 transition-all flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isEdit ? 'حفظ التعديلات' : 'إضافة الحساب البنكي الآن'}</span>
          </button>
        </div>
      </form>
    </dialog>
  );
}
