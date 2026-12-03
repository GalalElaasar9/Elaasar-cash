import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import {
  supportsDialogClosedBy,
  isPointerOutsideRect,
  closeTopLayer,
} from '../../utils/topLayer';

const SHEET_SIDE_WIDTHS = {
  sm: 'w-full sm:max-w-sm',
  md: 'w-full sm:max-w-md',
  lg: 'w-full sm:max-w-lg',
  xl: 'w-full sm:max-w-2xl',
  full: 'w-full',
};

const SHEET_VARIANTS = {
  default: 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800',
  elevated: 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 shadow-2xl',
  subtle: 'bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800',
  brand: 'bg-white dark:bg-neutral-900 border-brand-200 dark:border-brand-900/60',
  glass: 'bg-white/92 dark:bg-neutral-900/92 backdrop-blur-xl border-white/50 dark:border-neutral-700/60',
};

/**
 * Reusable Drawer / Side / Bottom Sheet built on native <dialog> showModal().
 * Supports `side`: 'right' | 'left' | 'bottom' | 'top' | 'responsive'
 * (`responsive` acts as a Right Sheet on mobile/tablet and centered Modal on desktop).
 */
export function Sheet({
  open = false,
  onClose,
  side = 'right', // 'right' | 'left' | 'bottom' | 'top' | 'responsive'
  size = 'md', // 'sm' | 'md' | 'lg' | 'xl' | 'full'
  variant = 'default',
  title,
  subtitle,
  icon = null,
  dismissOnBackdrop = true,
  preventClose = false,
  ariaLabel,
  children,
  className = '',
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const pressedOutsideRef = useRef(false);
  const cancelCloseRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (cancelCloseRef.current) {
        cancelCloseRef.current();
        cancelCloseRef.current = null;
      }
      dialog.removeAttribute('data-closing');
      if (!dialog.open) dialog.showModal();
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

  const isHorizontal = side === 'right' || side === 'left';
  const isVertical = side === 'bottom' || side === 'top';
  const isResponsive = side === 'responsive';

  return (
    <dialog
      ref={dialogRef}
      data-side={isResponsive ? undefined : side}
      closedby={preventClose ? 'none' : dismissOnBackdrop ? 'any' : 'closerequest'}
      aria-labelledby={title ? titleId : undefined}
      aria-label={!title ? ariaLabel || 'لوحة جانبية' : undefined}
      className={cn(
        !isResponsive && 'ds-sheet',
        'p-0 border shadow-2xl overflow-hidden open:flex flex-col text-neutral-900 dark:text-neutral-100',
        isHorizontal && (SHEET_SIDE_WIDTHS[size] || SHEET_SIDE_WIDTHS.md),
        isVertical && 'w-full max-w-3xl',
        isResponsive && (SHEET_SIDE_WIDTHS[size] || SHEET_SIDE_WIDTHS.lg),
        SHEET_VARIANTS[variant] || SHEET_VARIANTS.default,
        className
      )}
    >
      {title && (
        <SheetHeader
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

export function SheetHeader({
  id,
  title,
  subtitle,
  icon = null,
  variant = 'default',
  onClose,
  className = '',
}) {
  const isBrand = variant === 'brand';
  return (
    <div
      className={cn(
        'px-5 py-4 flex items-center justify-between gap-3 shrink-0',
        isBrand
          ? 'bg-gradient-to-l from-brand-600 to-brand-700 text-white'
          : 'border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/90 dark:bg-neutral-800/60',
        className
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        {icon && (
          <div
            className={cn(
              'p-2 rounded-xl shrink-0',
              isBrand ? 'bg-white/15 text-white' : 'bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400'
            )}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h1 id={id} className="text-base font-black truncate">
            {title}
          </h1>
          {subtitle && (
            <p className={cn('text-xs mt-0.5 truncate', isBrand ? 'text-white/85' : 'text-neutral-500 dark:text-neutral-400')}>
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق اللوحة"
          className={cn(
            'p-2 rounded-xl transition-colors shrink-0 cursor-pointer',
            isBrand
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

export function SheetBody({ children, className = '' }) {
  return (
    <div className={cn('p-5 flex-1 overflow-y-auto overscroll-contain space-y-4', className)}>
      {children}
    </div>
  );
}

export function SheetFooter({ children, className = '' }) {
  return (
    <div
      className={cn(
        'px-5 py-3.5 mt-auto border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-neutral-800/50 flex items-center justify-end gap-2.5 shrink-0',
        className
      )}
    >
      {children}
    </div>
  );
}

export default Sheet;
