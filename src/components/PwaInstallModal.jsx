import React from 'react';
import { createPortal } from 'react-dom';
import { Smartphone, Download, Share, MoreVertical, PlusSquare, CheckCircle2, X } from 'lucide-react';
import { useOverlayPresence } from '../design-system';

export default function PwaInstallModal({
  isOpen,
  onClose,
  platform = 'android',
  canPromptInstall = false,
  onTriggerNativeInstall = null
}) {
  useOverlayPresence(isOpen);

  if (!isOpen) return null;

  const handleDirectInstall = async () => {
    const res = await onTriggerNativeInstall?.();
    if (res?.outcome === 'accepted') {
      onClose?.();
    }
  };

  return createPortal(
    <div
      dir="rtl"
      className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-slideUp">
        {/* Header */}
        <div className="bg-gradient-to-l from-red-600 to-rose-600 text-white p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 overflow-hidden">
              <img src="/icons/icon-192.png" alt="الأعصر كاش" className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black leading-tight">تنزيل الأعصر كاش كتطبيق</h3>
              <p className="text-[11px] text-rose-100 font-semibold mt-0.5">
                افتح المنظومة مباشرة من شاشة الهاتف بضغطة واحدة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 transition-colors shrink-0"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {canPromptInstall && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2.5">
              <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                متصفحك جاهز لتثبيت التطبيق مباشرة على الجهاز بدون متجر.
              </p>
              <button
                type="button"
                onClick={handleDirectInstall}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>تثبيت التطبيق الآن</span>
              </button>
            </div>
          )}

          {platform === 'ios' ? (
            <div className="space-y-2.5">
              <p className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-red-600" />
                <span>خطوات التثبيت على الآيفون / الآيباد (Safari):</span>
              </p>
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 font-semibold">
                <li className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">1</span>
                  <span className="flex-1 leading-relaxed">
                    تأكد من فتح الموقع داخل متصفح <strong>Safari</strong> ثم اضغط على زر <strong>المشاركة</strong> <Share className="w-3.5 h-3.5 inline mx-0.5 text-blue-600" /> بالأسفل.
                  </span>
                </li>
                <li className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">2</span>
                  <span className="flex-1 leading-relaxed">
                    مرّر للأسفل واختر <strong className="text-slate-900 dark:text-white">إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong> <PlusSquare className="w-3.5 h-3.5 inline mx-0.5 text-emerald-600" />.
                  </span>
                </li>
                <li className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">3</span>
                  <span className="flex-1 leading-relaxed">
                    اضغط <strong>إضافة (Add)</strong> وسيظهر تطبيق <strong>الأعصر كاش</strong> على شاشة هاتفك فوراً.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs font-black text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-red-600" />
                <span>خطوات التثبيت على أندرويد / الكمبيوتر (Chrome):</span>
              </p>
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 font-semibold">
                <li className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">1</span>
                  <span className="flex-1 leading-relaxed">
                    اضغط على قائمة المتصفح <MoreVertical className="w-3.5 h-3.5 inline mx-0.5 text-slate-700 dark:text-slate-200" /> (أعلى الشاشة في Google Chrome).
                  </span>
                </li>
                <li className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">2</span>
                  <span className="flex-1 leading-relaxed">
                    اختر <strong className="text-slate-900 dark:text-white">تثبيت التطبيق (Install App)</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">3</span>
                  <span className="flex-1 leading-relaxed">
                    اضغط <strong>تثبيت</strong> لتنزيل أيقونة <strong>الأعصر كاش</strong> وفتحه كتطبيق مستقل بكامل الشاشة.
                  </span>
                </li>
              </ol>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>يعمل بنفس حسابك السحابي ومزامنتك الفورية</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-black text-slate-700 dark:text-slate-200"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
