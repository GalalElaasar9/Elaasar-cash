/**
 * Modern top-layer helper utilities (Modal light-dismiss fallback, Popover & Anchor detection).
 * Follows progressive-enhancement fallbacks from modern-web-guidance.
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
