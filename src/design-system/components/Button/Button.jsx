import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

const BUTTON_VARIANTS = {
  primary:
    'bg-brand-600 hover:bg-brand-700 active:bg-brand-800 text-white border border-transparent shadow-sm shadow-brand-600/20 dark:bg-brand-600 dark:hover:bg-brand-500',
  secondary:
    'bg-neutral-100 hover:bg-neutral-200 text-neutral-900 border border-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-neutral-100 dark:border-neutral-700',
  outline:
    'bg-transparent hover:bg-neutral-100 text-neutral-800 border border-neutral-300 dark:text-neutral-200 dark:border-neutral-700 dark:hover:bg-neutral-800/80',
  ghost:
    'bg-transparent hover:bg-neutral-100 text-neutral-700 border border-transparent dark:text-neutral-300 dark:hover:bg-neutral-800',
  soft:
    'bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 dark:bg-brand-950/50 dark:hover:bg-brand-950/80 dark:text-brand-300 dark:border-brand-800/70',
  success:
    'bg-success-600 hover:bg-success-700 text-white border border-transparent shadow-sm shadow-success-600/25',
  warning:
    'bg-warning-500 hover:bg-warning-600 text-white border border-transparent shadow-sm shadow-warning-500/25',
  danger:
    'bg-danger-600 hover:bg-danger-700 text-white border border-transparent shadow-sm shadow-danger-600/25',
  info:
    'bg-info-600 hover:bg-info-700 text-white border border-transparent shadow-sm shadow-info-600/25',
  link:
    'bg-transparent hover:underline text-brand-600 dark:text-brand-400 border border-transparent px-1 shadow-none',
};

const BUTTON_SIZES = {
  xs: 'min-h-[30px] px-2.5 py-1 text-[11px] gap-1',
  sm: 'min-h-[36px] px-3 py-1.5 text-xs gap-1.5',
  md: 'min-h-[42px] px-4 py-2 text-xs sm:text-sm gap-2',
  lg: 'min-h-[48px] px-5 py-2.5 text-sm sm:text-base gap-2.5',
  icon: 'w-10 h-10 p-0 justify-center',
  'icon-sm': 'w-8 h-8 p-0 justify-center',
  'icon-lg': 'w-11 h-11 p-0 justify-center',
};

const BUTTON_ROUNDED = {
  sm: 'rounded-lg',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  full: 'rounded-full',
};

/**
 * Reusable Button with semantic variants, sizes, loading state, icons, and accessibility focus ring.
 */
export const Button = forwardRef(function Button(
  {
    children,
    variant = 'primary',
    size = 'md',
    rounded = 'md',
    type = 'button',
    loading = false,
    loadingText,
    disabled = false,
    fullWidth = false,
    interactive = true,
    startIcon = null,
    endIcon = null,
    className = '',
    ...rest
  },
  ref
) {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'ds-btn inline-flex items-center justify-center font-bold whitespace-nowrap select-none cursor-pointer transition-all',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:focus-visible:outline-brand-400',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
        interactive && !isDisabled && variant !== 'link' && 'btn-interactive',
        BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary,
        BUTTON_SIZES[size] || BUTTON_SIZES.md,
        BUTTON_ROUNDED[rounded] || BUTTON_ROUNDED.md,
        fullWidth && 'w-full',
        className
      )}
      {...rest}
    >
      {loading ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
          {loadingText ? <span>{loadingText}</span> : children}
        </>
      ) : (
        <>
          {startIcon && <span className="inline-flex shrink-0" aria-hidden="true">{startIcon}</span>}
          {children}
          {endIcon && <span className="inline-flex shrink-0" aria-hidden="true">{endIcon}</span>}
        </>
      )}
    </button>
  );
});

/**
 * Accessible icon-only button shortcut (requires aria-label or title).
 */
export const IconButton = forwardRef(function IconButton(
  { icon, size = 'icon', variant = 'ghost', rounded = 'md', label, title, className = '', ...rest },
  ref
) {
  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      rounded={rounded}
      aria-label={label || title}
      title={title || label}
      className={className}
      {...rest}
    >
      {icon}
    </Button>
  );
});

/**
 * Segmented / grouped buttons wrapper.
 */
export function ButtonGroup({ children, className = '', attached = false }) {
  return (
    <div
      role="group"
      className={cn(
        'inline-flex items-center',
        attached
          ? 'rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700 [&>.ds-btn]:rounded-none [&>.ds-btn]:border-0 [&>.ds-btn:not(:last-child)]:border-l [&>.ds-btn:not(:last-child)]:border-neutral-200 dark:[&>.ds-btn:not(:last-child)]:border-neutral-700'
          : 'gap-2 flex-wrap',
        className
      )}
    >
      {children}
    </div>
  );
}

export default Button;
