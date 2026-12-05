import React, { useState, useRef } from 'react';
import { useCash } from '../context/CashContext';
import { useDialogPresence } from '../design-system';
import { Database, Download, Upload, RefreshCw, Trash2, X, ShieldAlert, Lock } from 'lucide-react';

export default function BackupModal() {
  const { 
    activeModal, 
    setActiveModal, 
    handleExport, 
    handleImport, 
    handleResetDemo, 
    handleClearAll,
    hasOwnerPin,
    verifyOwnerPin,
    showToast,
    showAlert 
  } = useCash();

  const dialogRef = useRef(null);
  const fileInputRef = useRef(null);
  const [pendingDangerAction, setPendingDangerAction] = useState(null); // null | 'reset_demo' | 'clear_all'
  const [confirmWord, setConfirmWord] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [dangerError, setDangerError] = useState('');

  const handleClose = () => {
    setPendingDangerAction(null);
    setConfirmWord('');
    setPinInput('');
    setDangerError('');
    setActiveModal(null);
  };

  const openDangerConfirm = (action) => {
    setPendingDangerAction(action);
    setConfirmWord('');
    setPinInput('');
    setDangerError('');
  };

  const handleConfirmDangerAction = (e) => {
    e.preventDefault();
    const expectedWord = pendingDangerAction === 'clear_all' ? 'مسح' : 'استعادة';
    if (confirmWord.trim() !== expectedWord) {
      setDangerError(`يرجى كتابة كلمة «${expectedWord}» للتأكيد`);
      return;
    }
    if (hasOwnerPin && !verifyOwnerPin(pinInput)) {
      setDangerError('الرمز السري للمدير (PIN) غير صحيح');
      return;
    }
    if (pendingDangerAction === 'clear_all') {
      handleClearAll();
      handleClose();
    } else if (pendingDangerAction === 'reset_demo') {
      handleResetDemo();
      handleClose();
    }
  };

  const shouldRender = useDialogPresence(activeModal === 'backup', dialogRef, {
    onRequestClose: handleClose,
  });

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result);
        const ok = handleImport(json);
        if (ok) handleClose();
      } catch (err) {
        showAlert({
          title: 'خطأ في استيراد الملف',
          message: 'تعذر قراءة ملف النسخة الاحتياطية. يرجى التأكد من اختيار ملف JSON صحيح تم تصديره من المنظومة.',
          type: 'danger'
        });
      }
    };
    reader.readAsText(file);
  };

  if (!shouldRender) return null;

  return (
    <dialog
      ref={dialogRef}
      onClick={(e) => e.target === dialogRef.current && handleClose()}
      aria-labelledby="backup-title"
      className="fixed inset-0 m-auto z-50 w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
    >
      <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-red-600/20 text-red-500">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 id="backup-title" className="text-base font-bold">
              إدارة البيانات والنسخ الاحتياطي
            </h2>
            <p className="text-xs text-slate-400">
              حفظ واسترجاع بيانات العملاء والمحافظ والتحويلات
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

      <div className="p-6 space-y-4">
        
        {/* Export Card */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              تصدير نسخة احتياطية
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              تنزيل ملف JSON يحتوي على كافة العملاء وأرقامهم وسجل التحويلات ومخزون الهواتف والإكسسوارات.
            </p>
          </div>
          <button
            onClick={handleExport}
            className="btn-interactive flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0 shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>تصدير</span>
          </button>
        </div>

        {/* Import Card */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              استيراد نسخة سابقة
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              رفع ملف JSON تم تصديره مسبقاً لاستعادة البيانات.
            </p>
          </div>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="btn-interactive flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>استيراد</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {/* Demo reset Card */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              استعادة البيانات التجريبية
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              إعادة تحميل بيانات واقعية تجريبية لمحافظ فودافون كاش.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openDangerConfirm('reset_demo')}
            className="btn-interactive flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 shadow-sm"
          >
            <RefreshCw className="w-4 h-4" />
            <span>استعادة</span>
          </button>
        </div>

        {/* Clear All Card */}
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-rose-800 dark:text-rose-300">
              مسح جميع البيانات
            </h4>
            <p className="text-xs text-rose-600 dark:text-rose-400">
              حذف كافة العملاء والمحافظ والتحويلات للبدء من الصفر.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openDangerConfirm('clear_all')}
            className="btn-interactive flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shrink-0 shadow-sm"
          >
            <Trash2 className="w-4 h-4" />
            <span>مسح الكل</span>
          </button>
        </div>

        {/* Guarded Confirmation Box (Requires keyword + Owner PIN if set) */}
        {pendingDangerAction && (
          <form
            onSubmit={handleConfirmDangerAction}
            className="p-4 rounded-2xl bg-rose-100/80 dark:bg-rose-950/70 border-2 border-rose-400 dark:border-rose-700 space-y-3 animate-fadeIn"
          >
            <div className="flex items-start gap-2 text-rose-800 dark:text-rose-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-black">
                  {pendingDangerAction === 'clear_all'
                    ? 'تأكيد مسح جميع البيانات نهائياً من الجهاز والسحابة'
                    : 'تأكيد استبدال البيانات الحالية بالبيانات التجريبية'}
                </p>
                <p className="text-[11px] opacity-90">
                  يُنصح بتصدير نسخة احتياطية JSON أولاً. للمتابعة اكتب{' '}
                  <strong className="font-black underline">
                    {pendingDangerAction === 'clear_all' ? 'مسح' : 'استعادة'}
                  </strong>
                  {hasOwnerPin ? ' ثم أدخل رمز أمان المدير (PIN).' : '.'}
                </p>
              </div>
            </div>

            <div className={`grid grid-cols-1 ${hasOwnerPin ? 'sm:grid-cols-2' : ''} gap-2`}>
              <input
                type="text"
                value={confirmWord}
                onChange={(e) => {
                  setConfirmWord(e.target.value);
                  setDangerError('');
                }}
                placeholder={`اكتب "${pendingDangerAction === 'clear_all' ? 'مسح' : 'استعادة'}" للتأكيد`}
                className="w-full px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 rounded-xl text-slate-900 dark:text-white focus:outline-none"
                autoFocus
              />
              {hasOwnerPin && (
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-rose-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    inputMode="numeric"
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      setDangerError('');
                    }}
                    placeholder="رمز PIN للمدير"
                    className="w-full pr-8 pl-3 py-2 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 rounded-xl text-slate-900 dark:text-white focus:outline-none"
                    dir="ltr"
                  />
                </div>
              )}
            </div>

            {dangerError && (
              <p className="text-[11px] font-black text-rose-700 dark:text-rose-300">{dangerError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  handleExport();
                  showToast('تم حفظ نسخة احتياطية قبل التعديل', 'info');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                <span>تصدير نسخة أولاً</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPendingDangerAction(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-sm"
                >
                  تأكيد التنفيذ
                </button>
              </div>
            </div>
          </form>
        )}

      </div>

      <div className="p-4 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex justify-end">
        <button
          type="button"
          onClick={handleClose}
          className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300"
        >
          إغلاق
        </button>
      </div>

    </dialog>
  );
}
