import React, { useEffect, useId, useRef, useState, useCallback } from 'react';
import { cn } from '../../utils/cn';
import {
  supportsNativePopover,
  supportsAnchorPositioning,
  computeFallbackPopoverCoords,
} from '../../utils/topLayer';

const POPOVER_VARIANTS = {
  default:
    'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-800 shadow-lg',
  card:
    'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 shadow-xl p-4',
  menu:
    'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-800 shadow-lg p-1.5 min-w-[190px]',
  tooltip:
    'bg-neutral-900 dark:bg-neutral-800 text-white border border-neutral-800 dark:border-neutral-700 shadow-md px-3 py-1.5 text-xs font-bold',
  accent:
    'bg-brand-50 dark:bg-brand-950/90 text-brand-900 dark:text-brand-100 border border-brand-200 dark:border-brand-800 shadow-lg p-3',
};

const POPOVER_SIZES = {
  auto: 'w-auto',
  sm: 'w-52 max-w-[92vw]',
  md: 'w-72 max-w-[92vw]',
  lg: 'w-96 max-w-[95vw]',
};

/**
 * Viewport-aware Popover built with the native Popover API + CSS Anchor Positioning
 * (`position-area` & `position-try-fallbacks`) and a JS coordinate fallback when Anchor Positioning is unsupported.
 */
export function Popover({
  trigger,
  children,
  variant = 'default',
  size = 'auto',
  placement = 'bottom-start', // 'bottom-start' | 'bottom-end' | 'bottom' | 'top-start' | 'top-end' | 'top'
  mode = 'auto', // 'auto' | 'manual'
  open: controlledOpen,
  onOpenChange,
  closeOnContentClick = false,
  className = '',
}) {
  const autoId = useId();
  const popoverId = `ds-popover-${autoId}`;
  const anchorName = `--ds-anchor-${autoId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const [internalOpen, setInternalOpen] = useState(false);
  const [fallbackCoords, setFallbackCoords] = useState(null);

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const setOpenState = useCallback(
    (next) => {
      if (!isControlled) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  const updateFallbackPosition = useCallback(() => {
    if (supportsAnchorPositioning()) {
      setFallbackCoords(null);
      return;
    }
    const coords = computeFallbackPopoverCoords(triggerRef.current, popoverRef.current, placement);
    setFallbackCoords(coords);
  }, [placement]);

  // Sync native popover toggle events & coordinate fallback
  useEffect(() => {
    const popEl = popoverRef.current;
    if (!popEl) return;

    const handleToggle = (e) => {
      const nextOpen = e.newState === 'open';
      setOpenState(nextOpen);
      if (nextOpen) {
        requestAnimationFrame(updateFallbackPosition);
      }
    };

    popEl.addEventListener('toggle', handleToggle);
    return () => popEl.removeEventListener('toggle', handleToggle);
  }, [setOpenState, updateFallbackPosition]);

  // Reposition on viewport resize/scroll while open when using coordinate fallback
  useEffect(() => {
    if (!isOpen || supportsAnchorPositioning()) return;
    updateFallbackPosition();
    window.addEventListener('resize', updateFallbackPosition);
    window.addEventListener('scroll', updateFallbackPosition, true);
    return () => {
      window.removeEventListener('resize', updateFallbackPosition);
      window.removeEventListener('scroll', updateFallbackPosition, true);
    };
  }, [isOpen, updateFallbackPosition]);

  // Controlled open/close sync for native popover API
  useEffect(() => {
    const popEl = popoverRef.current;
    if (!popEl || !isControlled) return;
    if (!supportsNativePopover()) return;

    const currentlyOpen = popEl.matches(':popover-open');
    if (controlledOpen && !currentlyOpen) {
      try {
        popEl.showPopover?.({ source: triggerRef.current || undefined });
      } catch {
        popEl.showPopover?.();
      }
    } else if (!controlledOpen && currentlyOpen) {
      popEl.hidePopover?.();
    }
  }, [controlledOpen, isControlled]);

  // Fallback light-dismiss & Escape for browsers without native Popover API
  useEffect(() => {
    if (supportsNativePopover() || !isOpen) return;
    const handlePointerDown = (e) => {
      if (
        mode === 'auto' &&
        !popoverRef.current?.contains(e.target) &&
        !triggerRef.current?.contains(e.target)
      ) {
        setOpenState(false);
      }
    };
    const handleKeyDown = (e) => {
      if (mode === 'auto' && e.key === 'Escape') {
        setOpenState(false);
        triggerRef.current?.focus?.();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, mode, setOpenState]);

  const handleManualFallbackToggle = () => {
    const popEl = popoverRef.current;
    if (supportsNativePopover() && popEl) {
      const openNow = popEl.matches(':popover-open');
      if (openNow) {
        popEl.hidePopover?.();
      } else {
        try {
          popEl.showPopover?.({ source: triggerRef.current || undefined });
        } catch {
          popEl.showPopover?.();
        }
      }
    } else {
      setOpenState(!isOpen);
    }
  };

  const closePopover = () => {
    const popEl = popoverRef.current;
    if (supportsNativePopover() && popEl?.matches?.(':popover-open')) {
      popEl.hidePopover?.();
    } else {
      setOpenState(false);
    }
  };

  const hasNative = supportsNativePopover();
  const hasAnchor = supportsAnchorPositioning();

  const renderTrigger = () => {
    if (typeof trigger === 'function') {
      return trigger({
        ref: triggerRef,
        isOpen,
        popoverTarget: popoverId,
        toggle: handleManualFallbackToggle,
        triggerProps: {
          ref: triggerRef,
          ...(hasNative && !isControlled ? { popovertarget: popoverId } : { onClick: handleManualFallbackToggle }),
          style: hasAnchor ? { anchorName } : undefined,
          'aria-expanded': isOpen,
          'aria-controls': popoverId,
        },
      });
    }

    if (React.isValidElement(trigger)) {
      return React.cloneElement(trigger, {
        ref: triggerRef,
        ...(hasNative && !isControlled
          ? { popovertarget: popoverId }
          : {
              onClick: (e) => {
                trigger.props?.onClick?.(e);
                handleManualFallbackToggle();
              },
            }),
        style: { ...(trigger.props?.style || {}), ...(hasAnchor ? { anchorName } : {}) },
        'aria-expanded': isOpen,
        'aria-controls': popoverId,
      });
    }

    return (
      <button
        ref={triggerRef}
        type="button"
        {...(hasNative && !isControlled ? { popovertarget: popoverId } : { onClick: handleManualFallbackToggle })}
        style={hasAnchor ? { anchorName } : undefined}
        aria-expanded={isOpen}
        aria-controls={popoverId}
        className="ds-btn inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
      >
        {trigger}
      </button>
    );
  };

  const fallbackStyle =
    !hasAnchor && fallbackCoords
      ? { position: 'fixed', top: `${fallbackCoords.top}px`, left: `${fallbackCoords.left}px`, margin: 0, inset: 'auto' }
      : hasAnchor
      ? { positionAnchor: anchorName }
      : undefined;

  return (
    <div className="relative inline-flex">
      {renderTrigger()}

      <div
        ref={popoverRef}
        id={popoverId}
        {...(hasNative ? { popover: mode } : {})}
        data-anchored={hasAnchor ? 'true' : 'false'}
        data-placement={placement}
        style={fallbackStyle}
        onClick={closeOnContentClick ? closePopover : undefined}
        className={cn(
          'ds-popover rounded-2xl text-right',
          !hasNative && (isOpen ? 'block fixed z-50 animate-popover' : 'hidden'),
          POPOVER_VARIANTS[variant] || POPOVER_VARIANTS.default,
          POPOVER_SIZES[size] || POPOVER_SIZES.auto,
          className
        )}
      >
        {typeof children === 'function' ? children({ close: closePopover, isOpen }) : children}
      </div>
    </div>
  );
}

/**
 * Interactive button item inside a button-group / menu Popover.
 */
export function PopoverItem({
  icon = null,
  children,
  tone = 'default', // 'default' | 'danger' | 'success' | 'brand'
  disabled = false,
  onClick,
  className = '',
  ...rest
}) {
  const toneCls =
    tone === 'danger'
      ? 'text-danger-600 dark:text-danger-400 hover:bg-danger-50 dark:hover:bg-danger-950/40'
      : tone === 'success'
      ? 'text-success-700 dark:text-success-400 hover:bg-success-50 dark:hover:bg-success-950/40'
      : tone === 'brand'
      ? 'text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40'
      : 'text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800';

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-right transition-colors cursor-pointer',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        toneCls,
        className
      )}
      {...rest}
    >
      {icon && <span className="shrink-0" aria-hidden="true">{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
    </button>
  );
}

export function PopoverSeparator({ className = '' }) {
  return <div className={cn('my-1 border-t border-neutral-200 dark:border-neutral-800', className)} />;
}

export function PopoverHeader({ children, className = '' }) {
  return (
    <div className={cn('px-3 py-2 border-b border-neutral-200 dark:border-neutral-800 text-xs font-black text-neutral-900 dark:text-white', className)}>
      {children}
    </div>
  );
}

export default Popover;
