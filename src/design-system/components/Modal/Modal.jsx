import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import {
  supportsDialogClosedBy,
  isPointerOutsideRect,
  closeTopLayer,
} from '../../utils/topLayer';

const MODAL_SIZES = {
  xs: 'max-w-xs',
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
  full: 'max-w-5xl',
};

const MODAL_VARIANTS = {
  default: 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800',
  brand: 'bg-white dark:bg-neutral-900 border border-brand-200 dark:border-brand-900/60',
  danger: 'bg-white dark:bg-neutral-900 border border-danger-200 dark:border-danger-900/60',
  warning: 'bg-white dark:bg-neutral-900 border border-warning-200 dark:border-warning-900/60',
  success: 'bg-white dark:bg-neutral-900 border border-success-200 dark:border-success-900/60',
  info: 'bg-white dark:bg-neutral-900 border border-info-200 dark:border-info-900/60',
  glass: 'bg-white/90 dark:bg-neutral-900/90 backdrop-blur-xl border border-white/50 dark:border-neutral-700/60',
};

const HEADER_VARIANTS = {
  default: 'bg-neutral-50/90 dark:bg-neutral-800/60 text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800',
  brand: 'bg-gradient-to-l from-brand-600 to-brand-700 text-white',
  danger: 'bg-gradient-to-l from-danger-600 to-danger-700 text-white',
  warning: 'bg-gradient-to-l from-warning-500 to-warning-600 text-white',
  success: 'bg-gradient-to-l from-success-600 to-success-700 text-white',
  info: 'bg-gradient-to-l from-info-600 to-info-700 text-white',
  glass: 'bg-transparent text-neutral-900 dark:text-white border-b border-neutral-200/70 dark:border-neutral-800/70',
};

/**
 * Reusable Popup Modal built on native <dialog> opened via showModal().
 * Provides browser-native top-layer, inert page, Esc handling, focus restoration,
 * `closedby` light-dismiss, and a bounding-box pointerdown/pointerup fallback.
 */
export function Modal({
  open = false,
  onClose,
  variant = 'default',
  size = 'md',
  title,
  subtitle,
  icon = null,
  dismissOnBackdrop = true,
  preventClose = false,
  confirmDialog = false,
  ariaLabel,
  children,
  className = '',
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);
  const cancelCloseRef = useRef(null);

  // Sync React `open` state with native dialog.showModal() / smooth top-layer close
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (cancelCloseRef.current) {
        cancelCloseRef.current();
        cancelCloseRef.current = null;
      }
      dialog.removeAttribute('data-closing');
      if (!dialog.open) {
        dialog.showModal();
      }
      return undefined;
    }

    if (dialog.open) {
      cancelCloseRef.current = closeTopLayer(dialog, {
        onFinish: () => {
          cancelCloseRef.current = null;
        },
      });
    }

    return () => {
      if (cancelCloseRef.current) {
        cancelCloseRef.current();
        cancelCloseRef.current = null;
      }
    };
  }, [open]);

  // Sync native `cancel` (Esc key / requestClose) and `close` events
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e) => {
      if (preventClose) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      onClose?.();
    };

    const handleClose = () => {
      dialog.returnValue = '';
      if (open) onClose?.();
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleClose);
    };
  }, [open, onClose, preventClose]);

  // Pointerdown + Pointerup fallback for browsers without native `closedBy`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open || !dismissOnBackdrop || preventClose || supportsDialogClosedBy()) return;

    const onPointerDown = (e) => {
      pressedOutsideRef.current = isPointerOutsideRect(e, dialog);
    };
    const onPointerUp = (e) => {
      if (pressedOutsideRef.current && isPointerOutsideRect(e, dialog)) {
        onClose?.();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [open, dismissOnBackdrop, preventClose, onClose]);

  const closedByValue = preventClose ? 'none' : dismissOnBackdrop ? 'any' : 'closerequest';

  return (
    <dialog
      ref={dialogRef}
      closedby={closedByValue}
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? ariaLabel || 'نافذة منبثقة' : undefined}
      className={cn(
        'ds-dialog fixed inset-0 m-auto w-[calc(100%-2rem)] max-h-[90dvh] p-0 rounded-3xl shadow-2xl overflow-hidden open:flex flex-col text-neutral-900 dark:text-neutral-100',
        confirmDialog && 'confirm-dialog',
        MODAL_SIZES[size] || MODAL_SIZES.md,
        MODAL_VARIANTS[variant] || MODAL_VARIANTS.default,
        className
      )}
    >
      {title && (
        <ModalHeader
          id={titleId}
          title={title}
          subtitle={subtitle}
          icon={icon}
          variant={variant}
          onClose={!preventClose ? onClose : undefined}
        />
      )}
      {children}
    </dialog>
  );
}

export function ModalHeader({
  id,
  title,
  subtitle,
  icon = null,
  variant = 'default',
  onClose,
  className = '',
}) {
  const isColoredHeader = ['brand', 'danger', 'warning', 'success', 'info'].includes(variant);
  return (
    <div
      className={cn(
        'px-5 py-4 flex items-center justify-between gap-3 shrink-0',
        HEADER_VARIANTS[variant] || HEADER_VARIANTS.default,
        className
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <div
            className={cn(
              'p-2 rounded-xl shrink-0',
              isColoredHeader ? 'bg-white/15 text-white' : 'bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400'
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h1 id={id} className="text-base sm:text-lg font-black truncate">
            {title}
          </h1>
          {subtitle && (
            <p className={cn('text-xs mt-0.5 truncate', isColoredHeader ? 'text-white/85' : 'text-neutral-500 dark:text-neutral-400')}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق النافذة"
          className={cn(
            'p-2 rounded-xl transition-colors shrink-0 cursor-pointer',
            isColoredHeader
              ? 'text-white/85 hover:text-white hover:bg-white/15'
              : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-neutral-700/70'
          )}
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function ModalBody({ children, className = '' }) {
  return (
    <div className={cn('p-5 overflow-y-auto overscroll-contain flex-1 space-y-4', className)}>
      {children}
    </div>
  );
}

export function ModalFooter({ children, className = '' }) {
  return (
    <div
      className={cn(
        'px-5 py-3.5 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-800/40 flex items-center justify-end gap-2.5 shrink-0',
        className
      )}
    >
      {children}
    </div>
  );
}

export default Modal;
