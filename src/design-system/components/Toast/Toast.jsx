import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, AlertCircle, Info, Bell, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { announceForScreenReader } from '../../utils/topLayer';

const TOAST_ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  danger: AlertCircle,
  warning: AlertTriangle,
  info: Info,
  neutral: Bell,
  brand: Bell,
};

const TOAST_STYLES = {
  soft: {
    success: 'bg-success-50/95 dark:bg-success-950/90 text-success-900 dark:text-success-100 border-success-300 dark:border-success-800',
    error: 'bg-danger-50/95 dark:bg-danger-950/90 text-danger-900 dark:text-danger-100 border-danger-300 dark:border-danger-800',
    danger: 'bg-danger-50/95 dark:bg-danger-950/90 text-danger-900 dark:text-danger-100 border-danger-300 dark:border-danger-800',
    warning: 'bg-warning-50/95 dark:bg-warning-950/90 text-warning-900 dark:text-warning-100 border-warning-300 dark:border-warning-800',
    info: 'bg-info-50/95 dark:bg-info-950/90 text-info-900 dark:text-info-100 border-info-300 dark:border-info-800',
    neutral: 'bg-white/95 dark:bg-neutral-900/95 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-700',
    brand: 'bg-brand-50/95 dark:bg-brand-950/90 text-brand-900 dark:text-brand-100 border-brand-300 dark:border-brand-800',
  },
  solid: {
    success: 'bg-success-600 text-white border-success-500',
    error: 'bg-danger-600 text-white border-danger-500',
    danger: 'bg-danger-600 text-white border-danger-500',
    warning: 'bg-warning-500 text-white border-warning-400',
    info: 'bg-info-600 text-white border-info-500',
    neutral: 'bg-neutral-900 text-white border-neutral-700',
    brand: 'bg-brand-600 text-white border-brand-500',
  },
  outline: {
    success: 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 border-r-4 border-r-success-600',
    error: 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 border-r-4 border-r-danger-600',
    danger: 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 border-r-4 border-r-danger-600',
    warning: 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 border-r-4 border-r-warning-500',
    info: 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 border-r-4 border-r-info-600',
    neutral: 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 border-r-4 border-r-neutral-500',
    brand: 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border-neutral-200 dark:border-neutral-800 border-r-4 border-r-brand-600',
  },
};

const ICON_COLORS = {
  success: 'text-success-600 dark:text-success-400',
  error: 'text-danger-600 dark:text-danger-400',
  danger: 'text-danger-600 dark:text-danger-400',
  warning: 'text-warning-600 dark:text-warning-400',
  info: 'text-info-600 dark:text-info-400',
  neutral: 'text-neutral-600 dark:text-neutral-400',
  brand: 'text-brand-600 dark:text-brand-400',
};

const TOAST_POSITIONS = {
  'bottom-left': 'top-auto bottom-20 sm:bottom-6 left-4 sm:left-6 right-4 sm:right-auto items-start',
  'bottom-right': 'top-auto bottom-20 sm:bottom-6 right-4 sm:right-6 left-4 sm:left-auto items-end',
  'bottom-center': 'top-auto bottom-20 sm:bottom-6 inset-x-4 mx-auto items-center',
  'top-left': 'bottom-auto top-4 left-4 right-4 sm:right-auto items-start',
  'top-right': 'bottom-auto top-4 right-4 left-4 sm:left-auto items-end',
  'top-center': 'bottom-auto top-4 inset-x-4 mx-auto items-center',
};

/**
 * Presentational Toast item with pause-on-hover/focus auto-dismiss, icon, optional title,
 * optional action button, and accessible close control.
 */
export function ToastItem({
  id,
  message,
  title,
  variant = 'info',
  appearance = 'soft', // 'soft' | 'solid' | 'outline'
  duration = 0, // 0 = persistent unless auto-dismiss requested
  dismissible = true,
  action = null, // { label, onClick }
  onDismiss,
  className = '',
}) {
  const Icon = TOAST_ICONS[variant] || Info;
  const isSolid = appearance === 'solid';
  const [isPaused, setIsPaused] = useState(false);

  // Auto-dismiss timer paused cleanly while hovering or focused inside the toast
  useEffect(() => {
    if (!duration || duration <= 0 || isPaused || !onDismiss) return;
    const timer = setTimeout(() => {
      onDismiss(id);
    }, duration);
    return () => clearTimeout(timer);
  }, [duration, isPaused, onDismiss, id]);

  return (
    <div
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsPaused(false);
        }
      }}
      className={cn(
        'ds-toast pointer-events-auto w-full max-w-md flex items-start gap-3 px-4 py-3.5 rounded-2xl border shadow-2xl backdrop-blur-md text-sm animate-toast transition-all',
        TOAST_STYLES[appearance]?.[variant] || TOAST_STYLES.soft.info,
        className
      )}
    >
      <Icon
        className={cn('w-5 h-5 shrink-0 mt-0.5', isSolid ? 'text-white' : ICON_COLORS[variant] || ICON_COLORS.info)}
        aria-hidden="true"
      />

      <div className="flex-1 min-w-0">
        {title && <p className="font-black text-xs sm:text-sm mb-0.5">{title}</p>}
        <p className="font-semibold leading-snug break-words">{message}</p>
        {action && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => {
                action.onClick?.();
                onDismiss?.(id);
              }}
              className={cn(
                'text-xs font-black underline underline-offset-4 cursor-pointer',
                isSolid ? 'text-white hover:text-white/85' : 'text-current hover:opacity-80'
              )}
            >
              {action.label}
            </button>
          </div>
        )}
      </div>

      {dismissible && onDismiss && (
        <button
          type="button"
          onClick={() => onDismiss(id)}
          aria-label="إغلاق الإشعار"
          className={cn(
            'p-1 rounded-lg shrink-0 transition-colors cursor-pointer',
            isSolid
              ? 'text-white/80 hover:text-white hover:bg-white/15'
              : 'text-current/60 hover:text-current hover:bg-black/5 dark:hover:bg-white/10'
          )}
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * Accessible stackable Toast container placed in a single consistent landmark region.
 */
export function ToastContainer({
  toasts = [],
  position = 'bottom-left',
  appearance = 'soft',
  onDismiss,
  className = '',
}) {
  const prevIdsRef = useRef(new Set());
  const containerRef = useRef(null);

  // Promote toast container into browser Top Layer above any active native <dialog showModal()>
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !toasts || toasts.length === 0) return;
    if (typeof el.showPopover !== 'function') return;
    try {
      if (el.matches(':popover-open')) {
        el.hidePopover();
      }
      el.showPopover();
    } catch {
      // Fallback safely to fixed z-[9999] on unsupported browsers
    }
  }, [toasts]);

  // Announce newly added toast text to assistive tech without announcing action button labels verbatim
  useEffect(() => {
    const prevIds = prevIdsRef.current;
    for (const t of toasts) {
      if (!prevIds.has(t.id)) {
        const textOnly = t.title ? `${t.title}: ${t.message}` : t.message;
        const suffix = t.action ? ' — توجد إجراءات متاحة' : '';
        const priority = t.variant === 'error' || t.variant === 'danger' ? 'assertive' : 'polite';
        announceForScreenReader(`${textOnly}${suffix}`, priority);
      }
    }
    prevIdsRef.current = new Set(toasts.map(t => t.id));
  }, [toasts]);

  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      ref={containerRef}
      popover="manual"
      role="region"
      aria-label="الإشعارات"
      className={cn(
        'ds-toast-region fixed z-[9999] m-0 border-0 p-0 bg-transparent overflow-visible flex flex-col gap-2.5 max-w-md pointer-events-none',
        TOAST_POSITIONS[position] || TOAST_POSITIONS['bottom-left'],
        className
      )}
    >
      {toasts.map((t) => (
        <ToastItem
          key={t.id}
          id={t.id}
          title={t.title}
          message={t.message}
          variant={t.variant || t.type || 'info'}
          appearance={t.appearance || appearance}
          duration={t.duration ?? 0}
          dismissible={t.dismissible !== false}
          action={t.action}
          onDismiss={onDismiss}
        />
      ))}
    </div>
  );
}

const ToastContext = createContext(null);

/**
 * Optional standalone ToastProvider + useToast() hook for multi-toast stacking anywhere in the app.
 */
export function ToastProvider({ children, position = 'bottom-left', appearance = 'soft', maxToasts = 4 }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const show = useCallback(
    ({ message, title, variant = 'info', duration = 4500, action = null, appearance: itemAppearance }) => {
      const id = `ds-toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts(prev => [...prev.slice(-(maxToasts - 1)), { id, message, title, variant, duration, action, appearance: itemAppearance }]);
      return id;
    },
    [maxToasts]
  );

  const clear = useCallback(() => setToasts([]), []);

  return (
    <ToastContext.Provider value={{ toasts, show, dismiss, clear }}>
      {children}
      <ToastContainer toasts={toasts} position={position} appearance={appearance} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useDesignToast() {
  return useContext(ToastContext);
}

export default ToastItem;