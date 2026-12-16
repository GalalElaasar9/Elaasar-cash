import { useEffect, useRef, useState } from 'react';

/**
 * Modern top-layer helper utilities (Modal light-dismiss fallback, Popover & Anchor detection,
 * and cross-browser discrete open/close transitions per modern-web-guidance).
 */

/**
 * Checks whether native <dialog closedby="..."> is supported in the current browser.
 */
export function supportsDialogClosedBy() {
  if (typeof window === 'undefined' || typeof HTMLDialogElement === 'undefined') return false;
  return 'closedBy' in HTMLDialogElement.prototype;
}

/**
 * Checks whether native Popover API is supported.
 */
export function supportsNativePopover() {
  if (typeof window === 'undefined' || typeof HTMLElement === 'undefined') return false;
  return Object.hasOwn(HTMLElement.prototype, 'popover');
}

/**
 * Checks whether native CSS Anchor Positioning (`position-area`) is supported.
 */
export function supportsAnchorPositioning() {
  if (typeof window === 'undefined' || !window.CSS?.supports) return false;
  return window.CSS.supports('position-area: block-end') && window.CSS.supports('anchor-name: --a');
}

/**
 * Geometry-based outside-click check for <dialog> fallback when `closedBy` is unsupported.
 * Requires both pointerdown and pointerup outside the dialog bounding box so text selection
 * dragging onto the backdrop doesn't accidentally close the dialog.
 */
export function isPointerOutsideRect(event, element) {
  if (!element) return false;
  const r = element.getBoundingClientRect();
  return (
    event.clientX < r.left ||
    event.clientX > r.right ||
    event.clientY < r.top ||
    event.clientY > r.bottom
  );
}

/**
 * Computes anchored coordinates for browsers that lack CSS Anchor Positioning (`position-area`).
 */
export function computeFallbackPopoverCoords(triggerEl, popoverEl, placement = 'bottom-start', gap = 6) {
  if (!triggerEl || typeof window === 'undefined') return { top: 0, left: 0 };
  const t = triggerEl.getBoundingClientRect();
  const pW = popoverEl?.offsetWidth || 220;
  const pH = popoverEl?.offsetHeight || 160;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isRtl = getComputedStyle(document.documentElement).direction === 'rtl';

  const preferTop = placement.startsWith('top');
  let top = preferTop ? t.top - pH - gap : t.bottom + gap;

  if (!preferTop && top + pH > vh - 8 && t.top - pH - gap >= 8) {
    top = t.top - pH - gap;
  } else if (preferTop && top < 8 && t.bottom + pH + gap <= vh - 8) {
    top = t.bottom + gap;
  }

  let left;
  if (placement.endsWith('-start')) {
    left = isRtl ? t.right - pW : t.left;
  } else if (placement.endsWith('-end')) {
    left = isRtl ? t.left : t.right - pW;
  } else {
    left = t.left + (t.width - pW) / 2;
  }

  left = Math.max(8, Math.min(left, vw - pW - 8));
  top = Math.max(8, Math.min(top, vh - pH - 8));

  return { top, left };
}

/**
 * Screen-reader announcement via native ariaNotify when available,
 * with a pre-mounted aria-live region fallback.
 */
export function announceForScreenReader(message, priority = 'polite') {
  if (typeof document === 'undefined' || !message) return;
  if (typeof document.ariaNotify === 'function') {
    try {
      document.ariaNotify(message, { priority: priority === 'assertive' ? 'high' : 'normal' });
      return;
    } catch {
      // fall back to live region
    }
  }
  const regionId = priority === 'assertive' ? 'ds-live-assertive' : 'ds-live-polite';
  let region = document.getElementById(regionId);
  if (!region) {
    region = document.createElement('div');
    region.id = regionId;
    region.className = 'ds-sr-only';
    region.setAttribute('aria-live', priority);
    region.setAttribute('aria-atomic', 'true');
    document.body.appendChild(region);
  }
  region.textContent = '';
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}

let cachedCanTransitionDisplay = null;

/**
 * Detects whether CSS `transition-behavior: allow-discrete` on `display` works at runtime.
 */
export function canTransitionDisplay() {
  if (cachedCanTransitionDisplay !== null) return cachedCanTransitionDisplay;
  if (typeof document === 'undefined' || !CSS.supports('transition-behavior', 'allow-discrete')) {
    cachedCanTransitionDisplay = false;
    return false;
  }
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;display:none;transition:display 1ms allow-discrete;pointer-events:none;';
  document.body.appendChild(el);
  void el.offsetWidth;
  el.style.display = 'block';
  const result = getComputedStyle(el).transitionBehavior === 'allow-discrete';
  el.remove();
  cachedCanTransitionDisplay = result;
  return result;
}

/**
 * Detects full top-layer CSS exit transition support (overlay + allow-discrete).
 */
export function supportsTopLayerExit() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.CSS?.supports?.('overlay', 'auto')) &&
    canTransitionDisplay()
  );
}

/**
 * Closes a `<dialog>` (or `[popover]`) with an exit transition.
 * Adds `[data-closing]` while still in the top layer so both Chromium and Firefox/Safari
 * smoothly animate opacity/transform & ::backdrop out before `dialog.close()` / unmount.
 * Returns a cancel callback in case the dialog is re-opened mid-exit.
 */
export function closeTopLayer(el, { onFinish, fallbackMs = 260 } = {}) {
  let cancelled = false;
  let timerId = null;

  const finish = () => {
    if (cancelled) return;
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (el) {
      el.removeAttribute('data-closing');
      if (typeof el.close === 'function' && el.open) {
        el.close();
      } else if (typeof el.hidePopover === 'function' && el.matches?.(':popover-open')) {
        el.hidePopover();
      }
    }
    onFinish?.();
  };

  if (!el) {
    finish();
    return () => {
      cancelled = true;
    };
  }

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (reducedMotion || typeof el.getAnimations !== 'function') {
    finish();
    return () => {
      cancelled = true;
    };
  }

  const isDialogOpen = typeof el.open === 'boolean' ? el.open : false;
  const isPopoverOpen =
    typeof el.hidePopover === 'function' && el.matches?.(':popover-open');

  if (isDialogOpen || isPopoverOpen) {
    el.setAttribute('data-closing', '');
  }

  // Wait one frame so newly triggered CSS transitions appear in getAnimations()
  const rafId = requestAnimationFrame(() => {
    if (cancelled) return;
    const animations = el.getAnimations({ subtree: true });
    if (!animations.length && !isDialogOpen && !isPopoverOpen) {
      finish();
      return;
    }

    timerId = setTimeout(finish, fallbackMs);

    if (animations.length > 0) {
      Promise.allSettled(animations.map((a) => a.finished)).then(() => {
        if (!cancelled) finish();
      });
    }
  });

  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    el?.removeAttribute('data-closing');
  };
}

/**
 * Manages `<dialog>` presence (`shouldRender`) and synchronized top-layer open/close transitions.
 * Keeps conditionally rendered modals mounted while closing so exit animations always play,
 * and ensures native `showModal()` triggers `@starting-style` entry transitions reliably.
 */
export function useDialogPresence(isOpen, dialogRef, { onExited, onRequestClose, durationMs = 260 } = {}) {
  const [shouldRender, setShouldRender] = useState(Boolean(isOpen));
  const cancelCloseRef = useRef(null);
  const onExitedRef = useRef(onExited);
  const onRequestCloseRef = useRef(onRequestClose);
  const isOpenRef = useRef(Boolean(isOpen));

  isOpenRef.current = Boolean(isOpen);
  onExitedRef.current = onExited;
  onRequestCloseRef.current = onRequestClose;

  if (isOpen && !shouldRender) {
    setShouldRender(true);
  }

  useEffect(() => {
    const dialog = dialogRef?.current;

    if (isOpen) {
      if (cancelCloseRef.current) {
        cancelCloseRef.current();
        cancelCloseRef.current = null;
      }
      if (dialog) {
        dialog.removeAttribute('data-closing');
        if (!dialog.open && typeof dialog.showModal === 'function') {
          dialog.showModal();
        }
      }
      return undefined;
    }

    if (!shouldRender) return undefined;

    // Immediately drop focus inside a closing dialog so a stray Enter key cannot re-submit
    if (
      typeof document !== 'undefined' &&
      dialog &&
      document.activeElement instanceof HTMLElement &&
      dialog.contains(document.activeElement)
    ) {
      document.activeElement.blur();
    }

    if (!dialog) {
      setShouldRender(false);
      onExitedRef.current?.();
      return undefined;
    }

    cancelCloseRef.current = closeTopLayer(dialog, {
      fallbackMs: durationMs,
      onFinish: () => {
        cancelCloseRef.current = null;
        setShouldRender(false);
        onExitedRef.current?.();
      },
    });

    return () => {
      if (cancelCloseRef.current) {
        cancelCloseRef.current();
        cancelCloseRef.current = null;
      }
    };
  }, [isOpen, shouldRender, dialogRef, durationMs]);

  useEffect(() => {
    const dialog = dialogRef?.current;
    if (!dialog || !shouldRender) return undefined;

    const handleCancel = (e) => {
      if (onRequestCloseRef.current) {
        e.preventDefault();
        onRequestCloseRef.current();
      }
    };

    // Guard against Enter key-repeat or stray Enter/submit events while the dialog is closing
    const handleKeyDownCapture = (e) => {
      if (e.key !== 'Enter') return;
      if (!isOpenRef.current || dialog.hasAttribute('data-closing') || e.repeat) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleSubmitCapture = (e) => {
      if (!isOpenRef.current || dialog.hasAttribute('data-closing')) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (
        typeof document !== 'undefined' &&
        document.activeElement instanceof HTMLElement &&
        dialog.contains(document.activeElement)
      ) {
        document.activeElement.blur();
      }
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('keydown', handleKeyDownCapture, true);
    dialog.addEventListener('submit', handleSubmitCapture, true);
    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('keydown', handleKeyDownCapture, true);
      dialog.removeEventListener('submit', handleSubmitCapture, true);
    };
  }, [dialogRef, shouldRender]);

  return shouldRender;
}

/**
 * Manages mount/exit animation state for custom overlay drawers/modals (`data-modal-overlay="true"`).
 */
export function useOverlayPresence(isOpen, { onExited, durationMs = 240 } = {}) {
  const [shouldRender, setShouldRender] = useState(Boolean(isOpen));
  const [isClosing, setIsClosing] = useState(false);
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;

  if (isOpen && (!shouldRender || isClosing)) {
    setShouldRender(true);
    setIsClosing(false);
  }

  useEffect(() => {
    if (isOpen || !shouldRender) return undefined;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setIsClosing(false);
      setShouldRender(false);
      onExitedRef.current?.();
      return undefined;
    }

    setIsClosing(true);
    const timer = setTimeout(() => {
      setIsClosing(false);
      setShouldRender(false);
      onExitedRef.current?.();
    }, durationMs);

    return () => clearTimeout(timer);
  }, [isOpen, shouldRender, durationMs]);

  return { shouldRender, isClosing };
}
