import { useState, useEffect } from 'react';

let deferredInstallPrompt = null;
let initialized = false;
const subscribers = new Set();

export function isStandaloneDisplayMode(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  try {
    if (typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
    if (win.navigator && win.navigator.standalone === true) {
      return true;
    }
  } catch {}
  return false;
}

export function detectMobileInstallPlatform(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return 'desktop';
  const ua = String(nav.userAgent || '').toLowerCase();
  const maxTouchPoints = Number(nav.maxTouchPoints || 0);
  if (/iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function getPwaInstallSnapshot() {
  return {
    canPromptInstall: Boolean(deferredInstallPrompt),
    isInstalled: isStandaloneDisplayMode(),
    platform: detectMobileInstallPlatform()
  };
}

function notifySubscribers() {
  const snapshot = getPwaInstallSnapshot();
  subscribers.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {}
  });
}

export function initPwaInstallCapture() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notifySubscribers();
  });

  try {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    if (mq?.addEventListener) {
      mq.addEventListener('change', notifySubscribers);
    }
  } catch {}
}

export function registerPwaServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  if (!import.meta.env.PROD) return;

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    try {
      if (window.sessionStorage?.getItem('elaasar_sw_reloaded') === '1') return;
      window.sessionStorage?.setItem('elaasar_sw_reloaded', '1');
    } catch {}
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        try {
          reg.update().catch(() => {});
        } catch {}
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {});
  });
}

export async function triggerNativePwaInstall() {
  if (!deferredInstallPrompt) {
    return { outcome: 'unavailable' };
  }
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  notifySubscribers();

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome !== 'accepted') {
      return { outcome: choice?.outcome || 'dismissed' };
    }
    return { outcome: 'accepted' };
  } catch {
    return { outcome: 'unavailable' };
  }
}

export function usePwaInstall() {
  const [state, setState] = useState(() => getPwaInstallSnapshot());

  useEffect(() => {
    initPwaInstallCapture();
    const handler = (next) => setState(next);
    subscribers.add(handler);
    setState(getPwaInstallSnapshot());
    return () => {
      subscribers.delete(handler);
    };
  }, []);

  return {
    ...state,
    triggerNativeInstall: triggerNativePwaInstall
  };
}
