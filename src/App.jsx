import React, { useState, useMemo, useRef, useLayoutEffect, useEffect, Suspense, lazy } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CashProvider, useCash } from './context/CashContext';
import { getPersistedNavValue, setPersistedNavValue } from './utils/storage';
import Sidebar from './components/Sidebar';
import LoginScreen from './components/LoginScreen';
import StatCards from './components/StatCards';
import ClientCard from './components/ClientCard';
import OwnerPinModal from './components/OwnerPinModal';
import RoleGateScreen from './components/RoleGateScreen';
import Toast from './components/Toast';
import { getFirstAllowedTab, shouldRequireRoleGate } from './utils/securityPermissions';
import { matchesClientSearch, normalizeClientTier } from './utils/formatters';
import { normalizePinnedClientsOrder } from './utils/entityDetails';

const DailyLogView = lazy(() => import('./components/DailyLogView'));
const LimitMatrixView = lazy(() => import('./components/LimitMatrixView'));
const InboundCalculatorView = lazy(() => import('./components/InboundCalculatorView'));
const InventoryView = lazy(() => import('./components/InventoryView'));
const SalesView = lazy(() => import('./components/SalesView'));
const ReportsView = lazy(() => import('./components/ReportsView'));
const TrashView = lazy(() => import('./components/TrashView'));
const ClientAccountsView = lazy(() => import('./components/ClientAccountsView'));
const PurchasesView = lazy(() => import('./components/PurchasesView'));
const CapitalView = lazy(() => import('./components/CapitalView'));
const SuppliersView = lazy(() => import('./components/SuppliersView'));
const SupplierAccountsView = lazy(() => import('./components/SupplierAccountsView'));
const ClientDetailsView = lazy(() => import('./components/ClientDetailsView'));
const SupplierDetailsView = lazy(() => import('./components/SupplierDetailsView'));
const PermissionsView = lazy(() => import('./components/PermissionsView'));

// Modals
import NewTransferModal from './components/NewTransferModal';
import AddClientModal from './components/AddClientModal';
import AddWalletModal from './components/AddWalletModal';
import EditLimitModal from './components/EditLimitModal';
import ReceiptModal from './components/ReceiptModal';
import BackupModal from './components/BackupModal';
import ConfirmModal from './components/ConfirmModal';
import AddProductModal from './components/AddProductModal';
import SellProductModal from './components/SellProductModal';
import RestockModal from './components/RestockModal';
import ProductDetailsModal from './components/ProductDetailsModal';
import CloudSyncModal from './components/CloudSyncModal';
import RechargeWalletModal from './components/RechargeWalletModal';
import RerouteRechargeModal from './components/RerouteRechargeModal';
import ClientPaymentModal from './components/ClientPaymentModal';
import AddPurchaseModal from './components/AddPurchaseModal';
import SupplierPaymentModal from './components/SupplierPaymentModal';
import PurchaseDetailsModal from './components/PurchaseDetailsModal';
import AdjustCapitalModal from './components/AdjustCapitalModal';
import AddInstapayAccountModal from './components/AddInstapayAccountModal';
import AddBankAccountModal from './components/AddBankAccountModal';
import AddInstantBalanceModal from './components/AddInstantBalanceModal';
import DailyAuditModal from './components/DailyAuditModal';
import DailyAuditDetailsModal from './components/DailyAuditDetailsModal';
import RecordOpeningCapitalModal from './components/RecordOpeningCapitalModal';

import { UserPlus, Send, Search, Users, AlertCircle, Sparkles, LayoutGrid, Table, FileSpreadsheet, X } from 'lucide-react';

const VALID_TABS = ['clients', 'clientDetails', 'accounts', 'suppliers', 'supplierDetails', 'supplierAccounts', 'daily', 'inventory', 'sales', 'purchases', 'capital', 'matrix', 'inbound', 'reports', 'trash', 'permissions'];

function MainApp() {
  const [activeTab, setActiveTabState] = useState(() => {
    try {
      const hashTab = window.location.hash.replace(/^#/, '');
      if (VALID_TABS.includes(hashTab)) return hashTab;
    } catch {
      // ignore hash access error
    }
    return getPersistedNavValue('elaasar_active_tab', 'sales', VALID_TABS);
  });

  const setActiveTab = React.useCallback((tabId) => {
    const next = VALID_TABS.includes(tabId) ? tabId : 'sales';
    setActiveTabState(next);
    setPersistedNavValue('elaasar_active_tab', next);
    try {
      if (window.location.hash !== `#${next}`) {
        window.location.hash = next;
      }
    } catch {
      // ignore hash update error
    }
  }, []);

  React.useEffect(() => {
    try {
      setPersistedNavValue('elaasar_active_tab', activeTab);
      if (window.location.hash !== `#${activeTab}`) {
        window.history.replaceState(null, '', `#${activeTab}`);
      }
    } catch {
      // ignore
    }

    const handleHashChange = () => {
      try {
        const hashTab = window.location.hash.replace(/^#/, '');
        if (VALID_TABS.includes(hashTab)) {
          setActiveTabState(hashTab);
          setPersistedNavValue('elaasar_active_tab', hashTab);
        }
      } catch {
        // ignore
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [activeTab]);

  // Prevent underlying page scrolling when any popup, dialog, or sheet is open
  // without mutating html/body overflow (avoids scrollbar layout shift & scroll jumps).
  React.useEffect(() => {
    let touchStartY = 0;
    let touchStartX = 0;

    const getTopOverlay = () => {
      const confirmDlg = document.querySelector('dialog[open].confirm-dialog');
      if (confirmDlg) return confirmDlg;
      const openDialogs = document.querySelectorAll('dialog[open]');
      if (openDialogs.length > 0) return openDialogs[openDialogs.length - 1];
      const customOverlays = document.querySelectorAll('[data-modal-overlay="true"]');
      if (customOverlays.length > 0) return customOverlays[customOverlays.length - 1];
      return null;
    };

    const canTargetConsumeScroll = (target, overlay, deltaY, deltaX) => {
      let node = target instanceof Element ? target : target?.parentElement;
      const isHorizontalIntent = Math.abs(deltaX) > Math.abs(deltaY);

      while (node && node !== document.body && node !== document.documentElement) {
        if (!overlay.contains(node)) break;

        if (node.tagName === 'SELECT') return true;

        const style = window.getComputedStyle(node);
        if (isHorizontalIntent) {
          if (
            (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
            node.scrollWidth > node.clientWidth + 1
          ) {
            return true;
          }
        } else {
          if (
            (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
            node.scrollHeight > node.clientHeight + 1
          ) {
            if (deltaY < 0 && node.scrollTop > 0) return true;
            if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
            if (deltaY === 0) return true;
          }
        }

        if (node === overlay) break;
        node = node.parentElement;
      }
      return false;
    };

    const handleWheel = (e) => {
      if (e.ctrlKey) return; // Allow browser pinch-zoom
      const overlay = getTopOverlay();
      if (!overlay) return;
      if (!canTargetConsumeScroll(e.target, overlay, e.deltaY, e.deltaX)) {
        if (e.cancelable) e.preventDefault();
      }
    };

    const handleTouchStart = (e) => {
      if (e.touches && e.touches.length === 1) {
        touchStartY = e.touches[0].clientY;
        touchStartX = e.touches[0].clientX;
      }
    };

    const handleTouchMove = (e) => {
      const overlay = getTopOverlay();
      if (!overlay) return;
      if (!e.touches || e.touches.length !== 1) return;
      const deltaY = touchStartY - e.touches[0].clientY;
      const deltaX = touchStartX - e.touches[0].clientX;
      if (!canTargetConsumeScroll(e.target, overlay, deltaY, deltaX)) {
        if (e.cancelable) e.preventDefault();
      }
    };

    document.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    document.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false, capture: true });

    return () => {
      document.removeEventListener('wheel', handleWheel, { capture: true });
      document.removeEventListener('touchstart', handleTouchStart, { capture: true });
      document.removeEventListener('touchmove', handleTouchMove, { capture: true });
    };
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('elaasar_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('elaasar_sidebar_collapsed', String(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const {
    clients,
    setActiveModal,
    setModalData,
    toggleClientPin,
    moveClientOrder,
    isCashierMode,
    isRoleVerified,
    cloudHydrated,
    pendingSyncCount,
    syncError,
    retrySyncNow,
    securityConfig,
    hasTabAccess,
    hasPermission
  } = useCash();
  const { currentUser, loading: authLoading, syncStatus } = useAuth();

  // Redirect automatically away from any restricted tab when in Cashier Mode (prevents URL hash bypass)
  React.useEffect(() => {
    if (!hasTabAccess(activeTab)) {
      const fallback = getFirstAllowedTab(isCashierMode, securityConfig);
      if (fallback && fallback !== activeTab) {
        setActiveTab(fallback);
      }
    }
  }, [activeTab, isCashierMode, securityConfig, hasTabAccess, setActiveTab]);

  // Global display mode for client wallets/numbers: 'grid' | 'table'
  const [globalWalletsView, setGlobalWalletsView] = useState(() => {
    try {
      return localStorage.getItem('elaasar_client_wallets_view_mode') || 'grid';
    } catch {
      return 'grid';
    }
  });

  const [detailClientId, setDetailClientId] = useState(() => {
    try {
      return localStorage.getItem('elaasar_detail_client_id') || '';
    } catch {
      return '';
    }
  });

  // Lightweight check comparing device clock vs HTTP Date header (warns if device date is off by >6 hours)
  const [clockSkewInfo, setClockSkewInfo] = useState(null);
  const [dismissedClockSkew, setDismissedClockSkew] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    let active = true;
    const checkClockSkew = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        const res = await fetch('/manifest.webmanifest', { method: 'HEAD', cache: 'no-store' });
        const headerDate = res?.headers?.get?.('date');
        if (!headerDate || !active) return;
        const serverMs = new Date(headerDate).getTime();
        const localMs = Date.now();
        if (!Number.isFinite(serverMs) || Math.abs(serverMs - localMs) <= 6 * 3600 * 1000) {
          if (active) setClockSkewInfo(null);
          return;
        }
        const fmt = (ms) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        }).format(new Date(ms));
        if (active) {
          setClockSkewInfo({
            deviceLabel: fmt(localMs),
            serverLabel: fmt(serverMs)
          });
        }
      } catch {
        // Ignore offline/network check errors cleanly
      }
    };
    checkClockSkew();
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkClockSkew();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const [detailSupplierId, setDetailSupplierId] = useState(() => {
    try {
      return localStorage.getItem('elaasar_detail_supplier_id') || '';
    } catch {
      return '';
    }
  });

  const handleOpenClientDetails = (clientId) => {
    if (!clientId) return;
    setDetailClientId(clientId);
    try {
      localStorage.setItem('elaasar_detail_client_id', clientId);
    } catch {}
    setActiveTab('clientDetails');
  };

  const handleOpenSupplierDetails = (supplierId) => {
    if (!supplierId) return;
    setDetailSupplierId(supplierId);
    try {
      localStorage.setItem('elaasar_detail_supplier_id', supplierId);
    } catch {}
    setActiveTab('supplierDetails');
  };

  React.useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'elaasar_client_wallets_view_mode' && e.newValue) {
        setGlobalWalletsView(e.newValue);
      }
    };
    const handleCustomChange = (e) => {
      if (e.detail?.mode) {
        setGlobalWalletsView(e.detail.mode);
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('elaasar_wallets_view_mode_change', handleCustomChange);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('elaasar_wallets_view_mode_change', handleCustomChange);
    };
  }, []);

  const handleToggleGlobalWalletsView = (mode) => {
    setGlobalWalletsView(mode);
    try {
      localStorage.setItem('elaasar_client_wallets_view_mode', mode);
      window.dispatchEvent(new CustomEvent('elaasar_wallets_view_mode_change', { detail: { mode } }));
    } catch (e) {
      console.error(e);
    }
  };

  // Keep pinned clients first while preserving manual order, then filter by tier and search query
  const [clientTierFilter, setClientTierFilter] = useState('all'); // 'all' | 'vip' | 'regular'
  const orderedClients = useMemo(() => normalizePinnedClientsOrder(clients), [clients]);
  const vipClientsCount = useMemo(
    () => orderedClients.filter(c => normalizeClientTier(c.clientTier) === 'vip').length,
    [orderedClients]
  );
  const regularClientsCount = useMemo(
    () => orderedClients.filter(c => normalizeClientTier(c.clientTier) === 'regular').length,
    [orderedClients]
  );
  const filteredClients = useMemo(
    () =>
      orderedClients.filter(c => {
        if (clientTierFilter !== 'all' && normalizeClientTier(c.clientTier) !== clientTierFilter) {
          return false;
        }
        return matchesClientSearch(c, searchQuery);
      }),
    [orderedClients, clientTierFilter, searchQuery]
  );
  const visibleClientIds = useMemo(() => filteredClients.map(c => c.id), [filteredClients]);
  const visibleClientOrderKey = visibleClientIds.join('|');
  const clientCardRefs = useRef(new Map());
  const pendingFlipRef = useRef(null);
  const flipCleanupTimersRef = useRef([]);

  const triggerClientReorderWithTransition = (movedId, actionFn) => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    if (!prefersReducedMotion) {
      const prevTops = new Map();
      clientCardRefs.current.forEach((node, id) => {
        if (node) {
          prevTops.set(id, node.getBoundingClientRect().top);
        }
      });
      pendingFlipRef.current = { movedId, prevTops };
    } else {
      pendingFlipRef.current = null;
    }

    actionFn?.();
  };

  useLayoutEffect(() => {
    const pending = pendingFlipRef.current;
    if (!pending) return;
    pendingFlipRef.current = null;

    flipCleanupTimersRef.current.forEach((t) => clearTimeout(t));
    flipCleanupTimersRef.current = [];

    const animatedNodes = [];
    let movedNode = null;
    let movedFinalRect = null;

    clientCardRefs.current.forEach((node, id) => {
      if (!node) return;
      const oldTop = pending.prevTops.get(id);
      if (oldTop === undefined) return;
      const newRect = node.getBoundingClientRect();
      const deltaY = oldTop - newRect.top;

      if (id === pending.movedId) {
        movedNode = node;
        movedFinalRect = newRect;
      }

      if (Math.abs(deltaY) < 1) {
        node.style.transition = '';
        node.style.transform = '';
        node.style.willChange = '';
        node.style.position = '';
        node.style.zIndex = '';
        return;
      }

      node.style.transition = 'none';
      node.style.transform = `translate3d(0, ${deltaY}px, 0)`;
      node.style.willChange = 'transform';
      node.style.position = 'relative';
      node.style.zIndex = id === pending.movedId ? '20' : '1';
      animatedNodes.push(node);
    });

    if (animatedNodes.length === 0) return;

    // Force single layout flush so inverted starting transform commits before transition plays
    void document.body.offsetHeight;

    animatedNodes.forEach((node) => {
      const cleanup = () => {
        node.style.transition = '';
        node.style.transform = '';
        node.style.willChange = '';
        node.style.position = '';
        node.style.zIndex = '';
      };

      const onEnd = (e) => {
        if (e.target !== node || e.propertyName !== 'transform') return;
        node.removeEventListener('transitionend', onEnd);
        cleanup();
      };

      node.addEventListener('transitionend', onEnd);
      const fallbackTimer = setTimeout(() => {
        node.removeEventListener('transitionend', onEnd);
        cleanup();
      }, 380);
      flipCleanupTimersRef.current.push(fallbackTimer);

      node.style.transition = 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)';
      node.style.transform = 'translate3d(0, 0, 0)';
    });

    if (
      movedNode &&
      movedFinalRect &&
      typeof window !== 'undefined' &&
      (movedFinalRect.top < 16 || movedFinalRect.bottom > window.innerHeight - 16)
    ) {
      const scrollTimer = setTimeout(() => {
        movedNode.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 330);
      flipCleanupTimersRef.current.push(scrollTimer);
    }
  }, [visibleClientOrderKey]);

  useEffect(() => {
    return () => {
      flipCleanupTimersRef.current.forEach((t) => clearTimeout(t));
    };
  }, []);

  // Mandatory Google Auth Gate: lock application until signed in with Google
  if (authLoading || !currentUser) {
    return (
      <>
        <LoginScreen />
        <Toast />
      </>
    );
  }

  // Wait for per-user cloud security settings hydration before deciding role gate status
  if (!cloudHydrated) {
    return (
      <div dir="rtl" className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3 text-slate-700 dark:text-slate-200 p-6">
        <div className="w-10 h-10 rounded-full border-4 border-red-200 border-t-red-600 animate-spin" />
        <p className="text-xs sm:text-sm font-black">جاري تحميل الحساب وإعدادات الأمان...</p>
      </div>
    );
  }

  // Post-login Role Verification Gate: shown ONLY when Manager has configured an Owner PIN
  if (shouldRequireRoleGate({ securityConfig, isRoleVerified })) {
    return (
      <>
        <RoleGateScreen />
        <Toast />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300 relative selection:bg-red-500 selection:text-white flex flex-col lg:flex-row">
      
      {/* Subtle top ambient glow */}
      <div className="fixed top-0 inset-x-0 h-96 bg-gradient-to-b from-red-500/5 via-transparent to-transparent pointer-events-none dark:from-red-600/10" />

      {/* Modern Sidebar (Desktop Fixed Sidebar + Mobile Responsive Header & Drawer) */}
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
      />

      {/* Main Content Area - Shifted in Desktop RTL for Sidebar */}
      <div className={`flex-1 min-w-0 overflow-x-clip transition-all duration-300 ${
        isSidebarCollapsed ? 'lg:mr-20' : 'lg:mr-60 xl:mr-64'
      } flex flex-col min-h-screen`}>

        {/* Main Content Container - Wide Table Comfort on Accounts & POS Tabs with Mobile Bottom Bar Clearance */}
        <main className={`flex-1 w-full ${
          activeTab === 'sales' || activeTab === 'purchases' || activeTab === 'accounts' || activeTab === 'supplierAccounts' || activeTab === 'clientDetails' || activeTab === 'supplierDetails'
            ? 'max-w-[1860px]'
            : 'max-w-[1550px]'
        } mx-auto px-3 sm:px-5 lg:px-6 ${
          activeTab === 'sales' || activeTab === 'purchases'
            ? 'pt-16 lg:pt-4 pb-24 sm:pb-28 lg:pb-4'
            : 'pt-16 lg:pt-6 pb-24 sm:pb-28 lg:pb-12'
        } relative`}>
          {clockSkewInfo && !dismissedClockSkew && (
            <div className="mb-3 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3 text-xs font-bold shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  تنبيه: تاريخ هذا الجهاز ({clockSkewInfo.deviceLabel}) يختلف عن التاريخ الفعلي ({clockSkewInfo.serverLabel}) — يُرجى ضبط تاريخ الجهاز حتى تُسجَّل العمليات باليوم الصحيح.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDismissedClockSkew(true)}
                className="p-1 rounded-lg hover:bg-amber-200/60 dark:hover:bg-amber-900/50 shrink-0"
                title="إخفاء التنبيه"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

        {currentUser && (syncError || (syncStatus === 'offline' && pendingSyncCount > 0)) && (
          <div
            role="alert"
            className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 shadow-xs"
          >
            <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm font-bold">
              <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                تنبيه مهم: تعذر رفع {pendingSyncCount > 0 ? `${pendingSyncCount} تعديلات` : 'بعض التعديلات'} للسحابة حتى الآن{syncError ? ` (${syncError})` : ''} — بياناتك محفوظة مؤقتاً على هذا الجهاز، يُرجى عدم إغلاق المتصفح قبل تمام الحفظ.
              </span>
            </div>
            <button
              type="button"
              onClick={retrySyncNow}
              className="self-end sm:self-auto shrink-0 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition-colors"
            >
              إعادة المحاولة الآن
            </button>
          </div>
        )}
        
        {/* KPI Stat Cards (Only on clients, daily, matrix tabs) */}
        {activeTab !== 'sales' && activeTab !== 'inventory' && activeTab !== 'inbound' && activeTab !== 'trash' && activeTab !== 'accounts' && activeTab !== 'suppliers' && activeTab !== 'supplierAccounts' && activeTab !== 'purchases' && activeTab !== 'capital' && activeTab !== 'permissions' && activeTab !== 'clientDetails' && activeTab !== 'supplierDetails' && (
          <StatCards onSelectDailyTab={() => hasTabAccess('daily') && setActiveTab('daily')} />
        )}

        {/* Tab 1: Clients & Wallets */}
        {activeTab === 'clients' && (
          <section className="space-y-4 sm:space-y-6 animate-view-fade">
            
            {/* Action Bar */}
            <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-3.5 sm:gap-4 bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm">
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border border-red-100 dark:border-red-900/40 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                    دليل العملاء ومحافظ فودافون كاش
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    إدارة المحافظ، تعيين الليميت الشهري (200,000 ج.م تلقائياً)، وحد التحويل اليومي 60,000 ج.م مع إمكانية شحن الرصيد
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full 2xl:w-auto shrink-0">
                <div className="col-span-2 flex items-center gap-2 sm:contents">
                  {/* View Mode Toggle Pill (Grid vs Table) */}
                  <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl sm:rounded-full border border-slate-200/90 dark:border-slate-700 shadow-2xs shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleGlobalWalletsView('grid')}
                      className={`p-2 rounded-lg sm:rounded-full transition-all ${
                        globalWalletsView === 'grid'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                      }`}
                      title="طريقة عرض أرقام العملاء: كروت (شبكة)"
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleGlobalWalletsView('table')}
                      className={`p-2 rounded-lg sm:rounded-full transition-all ${
                        globalWalletsView === 'table'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                      }`}
                      title="طريقة عرض أرقام العملاء: جدول تفصيلي"
                    >
                      <Table className="w-4 h-4" />
                    </button>
                  </div>

                  {hasTabAccess('accounts') && (
                    <button
                      onClick={() => setActiveTab('accounts')}
                      className="btn-interactive flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white text-xs sm:text-sm font-black shadow-md shadow-emerald-600/20 ring-1 ring-emerald-500/30 transition-all whitespace-nowrap"
                      title="فتح دفتر حسابات العملاء الدائن والمدين والآجل"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-100 shrink-0" />
                      <span>حسابات العملاء (دائن / مدين)</span>
                    </button>
                  )}
                </div>

                {hasPermission('allowAddClient') && (
                  <button
                    onClick={() => {
                      setModalData?.(clientTierFilter === 'regular' ? { defaultTier: 'regular' } : null);
                      setActiveModal('addClient');
                    }}
                    className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-red-600 dark:hover:bg-red-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-all whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>إضافة عميل جديد</span>
                  </button>
                )}

                {hasPermission('allowNewTransfer') && (
                  <button
                    onClick={() => setActiveModal('transfer')}
                    className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-700 hover:to-rose-700 text-white text-xs sm:text-sm font-bold shadow-md shadow-red-600/25 ring-1 ring-red-500/30 whitespace-nowrap"
                  >
                    <Send className="w-4 h-4 rotate-180 shrink-0" />
                    <span>تحويل سريع</span>
                  </button>
                )}
              </div>
            </div>

            {/* Client Search Bar (by Name or Phone/Wallet Number) */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 bg-white dark:bg-slate-900 px-3.5 py-2.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن عميل بالاسم أو رقم الموبايل / المحفظة..."
                  className="w-full pr-9 pl-9 py-2 text-xs sm:text-sm font-bold bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-red-500/30"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute left-2 top-1/2 -translate-y-1/2"
                    title="مسح البحث"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 text-[11px] font-bold text-slate-500 dark:text-slate-400 px-1">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {[
                    { id: 'all', label: 'الكل', count: clients.length },
                    { id: 'vip', label: 'كبار عملاء', count: vipClientsCount },
                    { id: 'regular', label: 'عملاء عاديين', count: regularClientsCount }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setClientTierFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all flex items-center gap-1 ${
                        clientTierFilter === tab.id
                          ? 'bg-red-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span className="font-mono opacity-80">({tab.count})</span>
                    </button>
                  ))}
                </div>
                <span>
                  {searchQuery.trim()
                    ? `نتائج البحث: ${filteredClients.length} من ${clients.length}`
                    : `المعروض: ${filteredClients.length}`}
                </span>
              </div>
            </div>

            {/* Clients List */}
            {filteredClients.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 sm:p-12 text-center border border-slate-200/90 dark:border-slate-800 shadow-sm">
                <AlertCircle className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-slate-700 dark:text-slate-300 mb-1">
                  {searchQuery ? 'لا توجد نتائج بحث مطابقة' : 'لا يوجد عملاء مسجلين حالياً'}
                </h3>
                <p className="text-xs text-slate-400 mb-4 max-w-sm mx-auto">
                  {searchQuery 
                    ? `لم يتم العثور على عملاء أو أرقام تطابق "${searchQuery}". جرب البحث برقم آخر.`
                    : 'ابدأ الآن بإضافة أول عميل مع أرقام محافظ فودافون كاش والليميت الخاص به.'}
                </p>
                {hasPermission('allowAddClient') && (
                  <button
                    onClick={() => {
                      setModalData?.(clientTierFilter === 'regular' ? { defaultTier: 'regular' } : null);
                      setActiveModal('addClient');
                    }}
                    className="btn-interactive inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-md"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>إضافة عميل جديد</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {(clientTierFilter === 'all'
                  ? [
                      {
                        id: 'vip',
                        title: 'كبار العملاء',
                        badgeCls: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60',
                        list: filteredClients.filter((c) => normalizeClientTier(c.clientTier) === 'vip'),
                        showHeader: true
                      },
                      {
                        id: 'regular',
                        title: 'العملاء العاديين',
                        badgeCls: 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60',
                        list: filteredClients.filter((c) => normalizeClientTier(c.clientTier) === 'regular'),
                        showHeader: true
                      }
                    ].filter((grp) => grp.list.length > 0)
                  : [
                      {
                        id: clientTierFilter,
                        title: '',
                        badgeCls: '',
                        list: filteredClients,
                        showHeader: false
                      }
                    ]
                ).map((grp) => {
                  const grpIds = grp.list.map((c) => c.id);
                  return (
                    <div key={grp.id} className="space-y-3 sm:space-y-4">
                      {grp.showHeader && (
                        <div className="flex items-center justify-between gap-2 px-1">
                          <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-xl border text-xs font-black ${grp.badgeCls}`}>
                            <span>{grp.title}</span>
                            <span className="font-mono">({grp.list.length})</span>
                          </span>
                        </div>
                      )}
                      <div className="space-y-4 sm:space-y-5">
                        {grp.list.map((client, idx) => {
                          const prevClient = grp.list[idx - 1];
                          const nextClient = grp.list[idx + 1];
                          const canMoveUp = Boolean(prevClient && Boolean(prevClient.isPinned) === Boolean(client.isPinned));
                          const canMoveDown = Boolean(nextClient && Boolean(nextClient.isPinned) === Boolean(client.isPinned));
                          const pinBoundaryBlockedUp = Boolean(prevClient && prevClient.isPinned && !client.isPinned);
                          const pinBoundaryBlockedDown = Boolean(nextClient && !nextClient.isPinned && client.isPinned);

                          return (
                            <div
                              key={client.id}
                              ref={(el) => {
                                if (el) {
                                  clientCardRefs.current.set(client.id, el);
                                } else {
                                  clientCardRefs.current.delete(client.id);
                                }
                              }}
                            >
                              <ClientCard
                                client={client}
                                searchQuery={searchQuery}
                                onOpenDetails={handleOpenClientDetails}
                                canMoveUp={canMoveUp}
                                canMoveDown={canMoveDown}
                                pinBoundaryBlockedUp={pinBoundaryBlockedUp}
                                pinBoundaryBlockedDown={pinBoundaryBlockedDown}
                                onTogglePin={() => triggerClientReorderWithTransition(client.id, () => toggleClientPin(client.id))}
                                onMoveUp={() => triggerClientReorderWithTransition(client.id, () => moveClientOrder(client.id, 'up', grpIds))}
                                onMoveDown={() => triggerClientReorderWithTransition(client.id, () => moveClientOrder(client.id, 'down', grpIds))}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

          </section>
        )}

        {/* Dedicated Page: Client Details & Daily Shifts (تفاصيل العميل) */}
        <Suspense
          fallback={
            <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 shadow-sm text-xs font-bold text-slate-500">
              جاري تحميل الشاشة...
            </div>
          }
        >
        {activeTab === 'clientDetails' && (
          <ClientDetailsView
            clientId={detailClientId}
            onSelectClient={(cid) => handleOpenClientDetails(cid)}
            onBack={() => setActiveTab('clients')}
          />
        )}

        {/* Tab 2: Client Accounts & Receivables (حسابات العملاء والآجل) */}
        {activeTab === 'accounts' && (
          <div className="animate-view-fade">
            <ClientAccountsView
              onNavigateToClients={() => setActiveTab('clients')}
              onOpenClientDetails={handleOpenClientDetails}
            />
          </div>
        )}

        {/* Tab: Suppliers Directory (دليل الموردين وشحن العملاء باسم المورد) */}
        {activeTab === 'suppliers' && (
          <div className="animate-view-fade">
            <SuppliersView
              onNavigateToAccounts={() => setActiveTab('supplierAccounts')}
              onOpenSupplierDetails={handleOpenSupplierDetails}
            />
          </div>
        )}

        {/* Dedicated Page: Supplier Details & Daily Shifts (تفاصيل المورد) */}
        {activeTab === 'supplierDetails' && (
          <SupplierDetailsView
            supplierId={detailSupplierId}
            onSelectSupplier={(sid) => handleOpenSupplierDetails(sid)}
            onBack={() => setActiveTab('suppliers')}
          />
        )}

        {/* Tab: Supplier Accounts (حسابات الموردين: دائن / مدين / عادي / أرشيف) */}
        {activeTab === 'supplierAccounts' && (
          <div className="animate-view-fade">
            <SupplierAccountsView
              onNavigateToSuppliers={() => setActiveTab('suppliers')}
              onOpenSupplierDetails={handleOpenSupplierDetails}
            />
          </div>
        )}

        {/* Tab 3: Daily Log (سجل اليوم بكل تفاصيله) */}
        {activeTab === 'daily' && (
          <div className="animate-view-fade">
            <DailyLogView onNavigateToInbound={() => setActiveTab('inbound')} />
          </div>
        )}

        {/* Tab 3: Mobile Shop Inventory & Stock (مخزون الهواتف والإكسسوارات) */}
        {activeTab === 'inventory' && (
          <div className="animate-view-fade">
            <InventoryView />
          </div>
        )}

        {/* Tab: Shop-to-Client Sales Invoices (فواتير البيع للعملاء) */}
        {activeTab === 'sales' && (
          <div className="animate-view-fade">
            <SalesView />
          </div>
        )}

        {/* Tab: Purchases & Expenses Management (سجل المشتريات والمصروفات والتوريدات) */}
        {activeTab === 'purchases' && (
          <div className="animate-view-fade">
            <PurchasesView onNavigateToSuppliers={() => setActiveTab('suppliers')} />
          </div>
        )}

        {/* Tab: Capital & Treasury Management (رأس المال والسيولة والخزينة) */}
        {activeTab === 'capital' && (
          <div className="animate-view-fade">
            <CapitalView onNavigateToTab={setActiveTab} />
          </div>
        )}

        {/* Tab 4: Wallets Limit Monitor (مراقبة الليميت) */}
        {activeTab === 'matrix' && (
          <div className="animate-view-fade">
            <LimitMatrixView />
          </div>
        )}

        {/* Tab 5: Inbound & Commission Ledger (الوارد والعمولة - له) */}
        {activeTab === 'inbound' && (
          <div className="animate-view-fade">
            <InboundCalculatorView />
          </div>
        )}

        {/* Tab 6: Overall Reports & Analytics (الإحصائيات والتقارير) */}
        {activeTab === 'reports' && (
          <div className="animate-view-fade">
            <ReportsView />
          </div>
        )}

        {/* Tab 7: Trash & Recycle Bin (سلة المحذوفات واسترجاع البيانات) */}
        {activeTab === 'trash' && hasTabAccess('trash') && (
          <div className="animate-view-fade">
            <TrashView />
          </div>
        )}

        {/* Tab 8: Manager Security & Permissions Control (التحكم والصلاحيات) */}
        {activeTab === 'permissions' && (
          <div className="animate-view-fade">
            <PermissionsView />
          </div>
        )}
        </Suspense>

      </main>
      </div>

      {/* All Dialogs & Modals */}
      <NewTransferModal />
      <AddClientModal />
      <AddWalletModal />
      <EditLimitModal />
      <ReceiptModal />
      <BackupModal />
      <ConfirmModal />
      <AddProductModal />
      <SellProductModal />
      <RestockModal />
      <ProductDetailsModal />
      <CloudSyncModal />
      <RechargeWalletModal />
      <RerouteRechargeModal />
      <ClientPaymentModal />
      <AddPurchaseModal />
      <SupplierPaymentModal />
      <PurchaseDetailsModal />
      <AdjustCapitalModal />
      <AddInstapayAccountModal />
      <AddBankAccountModal />
      <AddInstantBalanceModal />
      <DailyAuditModal />
      <DailyAuditDetailsModal />
      <RecordOpeningCapitalModal />
      <OwnerPinModal />

      {/* Toast Notification */}
      <Toast />

    </div>
  );
}

function ScopedCashProvider({ children }) {
  const { currentUser } = useAuth();
  return (
    <CashProvider key={currentUser?.uid || 'guest'}>
      {children}
    </CashProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ScopedCashProvider>
        <MainApp />
      </ScopedCashProvider>
    </AuthProvider>
  );
}