import React, { forwardRef, useId, useState } from 'react';
import { AlertCircle, CheckCircle2, AlertTriangle, ChevronDown, Eye, EyeOff, X } from 'lucide-react';
import { cn } from '../../utils/cn';

const INPUT_VARIANTS = {
  default:
    'bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus-within:border-brand-600 dark:focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-600/15',
  filled:
    'bg-neutral-100 dark:bg-neutral-800/80 border border-transparent text-neutral-900 dark:text-neutral-100 focus-within:bg-white dark:focus-within:bg-neutral-900 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/15',
  outline:
    'bg-transparent border border-neutral-300 dark:border-neutral-600 text-neutral-900 dark:text-neutral-100 focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-600/15',
  ghost:
    'bg-transparent border border-transparent hover:bg-neutral-100/70 dark:hover:bg-neutral-800/60 text-neutral-900 dark:text-neutral-100 focus-within:bg-white dark:focus-within:bg-neutral-900 focus-within:border-neutral-300 dark:focus-within:border-neutral-700',
  flushed:
    'bg-transparent border-0 border-b-2 border-neutral-300 dark:border-neutral-700 rounded-none px-0 text-neutral-900 dark:text-neutral-100 focus-within:border-brand-600',
};

const STATE_CLASSES = {
  default: '',
  error:
    'border-danger-500 dark:border-danger-500 focus-within:border-danger-600 focus-within:ring-2 focus-within:ring-danger-500/20',
  success:
    'border-success-500 dark:border-success-500 focus-within:border-success-600 focus-within:ring-2 focus-within:ring-success-500/20',
  warning:
    'border-warning-500 dark:border-warning-500 focus-within:border-warning-600 focus-within:ring-2 focus-within:ring-warning-500/20',
};

const INPUT_SIZES = {
  sm: 'min-h-[36px] text-xs px-2.5 gap-1.5',
  md: 'min-h-[44px] text-xs sm:text-sm px-3.5 gap-2',
  lg: 'min-h-[50px] text-sm sm:text-base px-4 gap-2.5',
};

/**
 * Accessible form field wrapper pairing label, control, hint, and validation feedback.
 * Uses iconography alongside color so validation states never rely on color alone.
 */
export function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  successMessage,
  warningMessage,
  className = '',
  children,
}) {
  const generatedId = useId();
  const fieldId = id || `ds-field-${generatedId}`;
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const feedbackId = error || successMessage || warningMessage ? `${fieldId}-feedback` : undefined;
  const describedBy = [hintId, feedbackId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label
          htmlFor={fieldId}
          className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center gap-1 select-none"
        >
          <span>{label}</span>
          {required && (
            <span className="text-danger-600 dark:text-danger-400" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      {typeof children === 'function' ? children({ fieldId, describedBy, hasError: Boolean(error) }) : children}

      {hint && !error && (
        <p id={hintId} className="text-[11px] text-neutral-500 dark:text-neutral-400">
          {hint}
        </p>
      )}

      {error && (
        <p
          id={feedbackId}
          role="alert"
          className="text-[11px] font-bold text-danger-600 dark:text-danger-400 flex items-center gap-1"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}

      {!error && warningMessage && (
        <p
          id={feedbackId}
          className="text-[11px] font-bold text-warning-700 dark:text-warning-400 flex items-center gap-1"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{warningMessage}</span>
        </p>
      )}

      {!error && !warningMessage && successMessage && (
        <p
          id={feedbackId}
          className="text-[11px] font-bold text-success-700 dark:text-success-400 flex items-center gap-1"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{successMessage}</span>
        </p>
      )}
    </div>
  );
}

/**
 * Reusable Input with multiple variants, sizes, prefix/suffix, icons, clear button, and password reveal toggle.
 */
export const Input = forwardRef(function Input(
  {
    id,
    label,
    hint,
    error,
    successMessage,
    warningMessage,
    variant = 'default',
    size = 'md',
    state,
    type = 'text',
    required = false,
    disabled = false,
    clearable = false,
    onClear,
    value,
    startIcon = null,
    endIcon = null,
    prefix = null,
    suffix = null,
    tabularNums = false,
    wrapperClassName = '',
    className = '',
    ...rest
  },
  ref
) {
  const autoId = useId();
  const inputId = id || `ds-input-${autoId}`;
  const [showPassword, setShowPassword] = useState(false);

  const resolvedState = state || (error ? 'error' : warningMessage ? 'warning' : successMessage ? 'success' : 'default');
  const isPassword = type === 'password';
  const effectiveType = isPassword && showPassword ? 'text' : type;
  const hasValue = value !== undefined && value !== null && String(value).length > 0;

  return (
    <FormField
      id={inputId}
      label={label}
      required={required}
      hint={hint}
      error={error}
      successMessage={successMessage}
      warningMessage={warningMessage}
      className={wrapperClassName}
    >
      {({ describedBy, hasError }) => (
        <div
          className={cn(
            'ds-input-wrap flex items-center rounded-xl transition-all',
            INPUT_VARIANTS[variant] || INPUT_VARIANTS.default,
            INPUT_SIZES[size] || INPUT_SIZES.md,
            STATE_CLASSES[resolvedState],
            disabled && 'opacity-60 cursor-not-allowed bg-neutral-100 dark:bg-neutral-800/50'
          )}
        >
          {startIcon && (
            <span className="text-neutral-400 dark:text-neutral-500 inline-flex shrink-0" aria-hidden="true">
              {startIcon}
            </span>
          )}
          {prefix && (
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 shrink-0 select-none">
              {prefix}
            </span>
          )}

          <input
            ref={ref}
            id={inputId}
            type={effectiveType}
            required={required}
            disabled={disabled}
            value={value}
            aria-invalid={hasError || undefined}
            aria-describedby={describedBy}
            className={cn(
              'w-full min-w-0 bg-transparent border-0 p-0 focus:outline-none focus:ring-0',
              'placeholder:text-neutral-400 dark:placeholder:text-neutral-500',
              tabularNums && 'font-mono font-bold',
              className
            )}
            {...rest}
          />

          {clearable && hasValue && !disabled && (
            <button
              type="button"
              onClick={onClear}
              aria-label="مسح النص"
              className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-200/60 dark:hover:bg-neutral-700/60 shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {isPassword && (
            <button
              type="button"
              onClick={() => setShowPassword(s => !s)}
              aria-pressed={showPassword}
              aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 shrink-0"
            >
              {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
            </button>
          )}

          {suffix && (
            <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 shrink-0 select-none">
              {suffix}
            </span>
          )}
          {endIcon && (
            <span className="text-neutral-400 dark:text-neutral-500 inline-flex shrink-0" aria-hidden="true">
              {endIcon}
            </span>
          )}
        </div>
      )}
    </FormField>
  );
});

/**
 * Reusable Select dropdown with consistent design system variants & RTL chevron icon.
 */
export const Select = forwardRef(function Select(
  {
    id,
    label,
    hint,
    error,
    successMessage,
    warningMessage,
    variant = 'default',
    size = 'md',
    state,
    required = false,
    disabled = false,
    startIcon = null,
    children,
    wrapperClassName = '',
    className = '',
    ...rest
  },
  ref
) {
  const autoId = useId();
  const selectId = id || `ds-select-${autoId}`;
  const resolvedState = state || (error ? 'error' : warningMessage ? 'warning' : successMessage ? 'success' : 'default');

  return (
    <FormField
      id={selectId}
      label={label}
      required={required}
      hint={hint}
      error={error}
      successMessage={successMessage}
      warningMessage={warningMessage}
      className={wrapperClassName}
    >
      {({ describedBy, hasError }) => (
        <div
          className={cn(
            'ds-input-wrap relative flex items-center rounded-xl transition-all',
            INPUT_VARIANTS[variant] || INPUT_VARIANTS.default,
            INPUT_SIZES[size] || INPUT_SIZES.md,
            STATE_CLASSES[resolvedState],
            disabled && 'opacity-60 cursor-not-allowed bg-neutral-100 dark:bg-neutral-800/50'
          )}
        >
          {startIcon && (
            <span className="text-neutral-400 dark:text-neutral-500 inline-flex shrink-0" aria-hidden="true">
              {startIcon}
            </span>
          )}
          <select
            ref={ref}
            id={selectId}
            required={required}
            disabled={disabled}
            aria-invalid={hasError || undefined}
            aria-describedby={describedBy}
            className={cn(
              'w-full min-w-0 appearance-none bg-transparent border-0 p-0 pl-6 focus:outline-none focus:ring-0 font-semibold cursor-pointer',
              className
            )}
            {...rest}
          >
            {children}
          </select>
          <ChevronDown
            className="w-4 h-4 text-neutral-400 pointer-events-none absolute left-3 shrink-0"
            aria-hidden="true"
          />
        </div>
      )}
    </FormField>
  );
});

/**
 * Reusable Textarea with consistent variants, sizes, label, and error state.
 */
export const Textarea = forwardRef(function Textarea(
  {
    id,
    label,
    hint,
    error,
    successMessage,
    warningMessage,
    variant = 'default',
    state,
    required = false,
    disabled = false,
    rows = 3,
    wrapperClassName = '',
    className = '',
    ...rest
  },
  ref
) {
  const autoId = useId();
  const areaId = id || `ds-textarea-${autoId}`;
  const resolvedState = state || (error ? 'error' : warningMessage ? 'warning' : successMessage ? 'success' : 'default');

  return (
    <FormField
      id={areaId}
      label={label}
      required={required}
      hint={hint}
      error={error}
      successMessage={successMessage}
      warningMessage={warningMessage}
      className={wrapperClassName}
    >
      {({ describedBy, hasError }) => (
        <div
          className={cn(
            'ds-input-wrap rounded-xl p-3 transition-all',
            INPUT_VARIANTS[variant] || INPUT_VARIANTS.default,
            STATE_CLASSES[resolvedState],
            disabled && 'opacity-60 cursor-not-allowed bg-neutral-100 dark:bg-neutral-800/50'
          )}
        >
          <textarea
            ref={ref}
            id={areaId}
            rows={rows}
            required={required}
            disabled={disabled}
            aria-invalid={hasError || undefined}
            aria-describedby={describedBy}
            className={cn(
              'w-full bg-transparent border-0 p-0 text-xs sm:text-sm resize-y focus:outline-none focus:ring-0',
              'placeholder:text-neutral-400 dark:placeholder:text-neutral-500',
              className
            )}
            {...rest}
          />
        </div>
      )}
    </FormField>
  );
});

export default Input;
