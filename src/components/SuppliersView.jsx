import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useCash } from '../context/CashContext';
import { useDialogPresence, useOverlayPresence, Popover } from '../design-system';
import NumericInput from './NumericInput';
import {
  formatCurrency,
  formatNumber,
  formatPhone,
  formatPhoneLtr,
  formatTimeArabic,
  formatDateArabic,
  getTodayString,
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  buildWhatsAppUrl,
  getPaymentMethodLabel,
  calculateWalletStats,
  calculateMultiplierCommission,
  toggleCommissionFactor,
  resolveEntityCommissionPreset,
  formatCommissionBadgeText,
  matchesClientSearch,
  filterClientWalletsForQuery,
  getPaginationItems
} from '../utils/formatters';
import {
  Truck,
  UserPlus,
  Send,
  Search,
  MessageCircle,
  Copy,
  Check,
  Archive,
  Trash2,
  Edit2,
  Phone,
  Smartphone,
  Plus,
  X,
  CheckCircle2,
  Clock,
  CreditCard,
  Hash,
  FileText,
  FileSpreadsheet,
  Users,
  Calendar,
  AlertCircle,
  Banknote,
  ArrowUpDown,
  DollarSign,
  Landmark,
  Wallet,
  Minus,
  History,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Table as TableIcon,
  Eye
} from 'lucide-react';
import InstantMasterPicker, { isInstantMethodKey, getMasterAccountsForProvider } from './InstantMasterPicker';
import { ClientCommissionControl, SupplierClientCommissionPanel, useClientCommission } from './CommissionControl';
import SearchableSupplierSelect from './SearchableSupplierSelect';
import CrossEntityDestinationPicker from './CrossEntityDestinationPicker';
import DailyShiftButton from './DailyShiftButton';
import {
  computeSupplierAccounts,
  buildSupplierWhatsAppStatement,
  buildSupplierDailyShiftCloseSummary
} from '../utils/supplierAccounting';

export default function SuppliersView({ embedded = false, onNavigateToAccounts, onOpenSupplierDetails = null }) {
  const {
    suppliers = [],
    purchases = [],
    clients = [],
    treasury = {},
    transactions = [],
    shopWallets = [],
    instapayAccounts = [],
    instantBalanceAccounts = [],
    addSupplier,
    updateSupplier,
    deleteSupplier,
    addSupplierTransfer,
    deleteSupplierTransfer,
    recordExistingSupplierTransferOnClient,
    addSupplierPayment,
    deleteSupplierPayment,
    startSupplierDailyShift,
    closeSupplierDailyShift,
    showToast,
    askConfirm,
    hasPermission
  } = useCash();

  const canPurchasesAndSuppliers = hasPermission ? hasPermission('allowPurchasesAndSuppliers') : true;

  const [activeSubTab, setActiveSubTab] = useState('suppliers'); // 'suppliers' | 'archive'
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('elaasar_suppliers_view_mode') || 'cards';
    } catch {
      return 'cards';
    }
  });
  const handleToggleViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('elaasar_suppliers_view_mode', mode);
    } catch {
      // ignore storage errors
    }
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [suppliersPage, setSuppliersPage] = useState(1);
  const [archiveSupplierFilter, setArchiveSupplierFilter] = useState('all');
  const [archiveSearchQuery, setArchiveSearchQuery] = useState('');
  const [archivePage, setArchivePage] = useState(1);
  const [copiedSupplierId, setCopiedSupplierId] = useState(null);

  // Add / Edit Supplier Modal
  const [showSupplierModal, setShowSupplierModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supWhatsapp, setSupWhatsapp] = useState('');
  const [supNotes, setSupNotes] = useState('');
  const supDefaultCommission = useClientCommission('none', '0.995');
  const supplierDialogRef = useRef(null);
  const supplierSubmitLockRef = useRef(false);

  // Charge Client as Supplier Modal
  const [showChargeModal, setShowChargeModal] = useState(false);
  const [chargeSupplierId, setChargeSupplierId] = useState('');
  const [chargeRecipientMode, setChargeRecipientMode] = useState('client'); // 'client' | 'manual'
  const [chargeClientId, setChargeClientId] = useState('');
  const [chargeWalletId, setChargeWalletId] = useState('');
  const [chargeClientSearch, setChargeClientSearch] = useState('');
  const [chargeManualName, setChargeManualName] = useState('');
  const [chargeManualPhone, setChargeManualPhone] = useState('');
  const [chargeAmount, setChargeAmount] = useState('');
  const [chargeCode, setChargeCode] = useState('');
  const [chargePaymentStatus, setChargePaymentStatus] = useState('deferred'); // 'deferred' | 'paid'
  const [alsoRecordOnClient, setAlsoRecordOnClient] = useState(true);
  const [clientPaymentType, setClientPaymentType] = useState('deferred'); // 'immediate' | 'deferred'
  const [clientImmediateMethod, setClientImmediateMethod] = useState('cash');
  const [clientShopWalletId, setClientShopWalletId] = useState('');
  const [clientInstapayAccountId, setClientInstapayAccountId] = useState('');
  const [clientInstantAccountId, setClientInstantAccountId] = useState('');
  const [chargeNotes, setChargeNotes] = useState('');
  const [createClientIfMissing, setCreateClientIfMissing] = useState(true);
  const chargeSupplierCommission = useClientCommission('none', '0.995');
  const chargeClientCommission = useClientCommission('none', '0.995');
  // Immediate supplier payment details when chargePaymentStatus === 'paid'
  const [supplierPayAmount, setSupplierPayAmount] = useState('');
  const [supplierPayMethod, setSupplierPayMethod] = useState('cash');
  const [supplierPayWalletId, setSupplierPayWalletId] = useState('');
  const [supplierPayInstapayAccountId, setSupplierPayInstapayAccountId] = useState('');
  const [supplierPayInstantAccountId, setSupplierPayInstantAccountId] = useState('');
  const [supplierPayCommissionMode, setSupplierPayCommissionMode] = useState('none'); // 'none'|'add'|'deduct'
  const [supplierPayCommissionFactor, setSupplierPayCommissionFactor] = useState('0.995');
  const chargeDialogRef = useRef(null);
  const chargeSubmitLockRef = useRef(false);

  // Pay Supplier Modal
  const [showPayModal, setShowPayModal] = useState(false);
  const [paySupplier, setPaySupplier] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('cash');
  const [payNotes, setPayNotes] = useState('');
  const [payWalletId, setPayWalletId] = useState('');
  const [payInstapayId, setPayInstapayId] = useState('');
  const [paySelectedInstantAccountId, setPaySelectedInstantAccountId] = useState('');
  const [payDestination, setPayDestination] = useState('shop'); // 'shop' | 'client' | 'supplier'
  const [payToClientId, setPayToClientId] = useState('');
  const [payToSupplierId, setPayToSupplierId] = useState('');
  const payCommission = useClientCommission('none', '0.995');
  const payDialogRef = useRef(null);
  const paySubmitLockRef = useRef(false);

  // Per-Supplier Archive Sheet / Modal
  const [archiveModalSupplierId, setArchiveModalSupplierId] = useState(null);
  const [archiveModalTab, setArchiveModalTab] = useState('all'); // 'all' | 'transfers' | 'payments'
  const [archiveSortOrder, setArchiveSortOrder] = useState('desc');

  // Manage <dialog> elements cleanly with open/close transitions
  const shouldRenderSupplierModal = useDialogPresence(showSupplierModal, supplierDialogRef, {
    onRequestClose: () => setShowSupplierModal(false),
  });
  const shouldRenderChargeModal = useDialogPresence(showChargeModal, chargeDialogRef, {
    onRequestClose: () => setShowChargeModal(false),
  });
  const shouldRenderPayModal = useDialogPresence(
    showPayModal && Boolean(paySupplier),
    payDialogRef,
    { onRequestClose: () => setShowPayModal(false) }
  );

  // Enrich suppliers with financial stats using shared supplierAccounting helper
  const suppliersWithStats = useMemo(() => {
    const accounts = computeSupplierAccounts({ suppliers, purchases });
    const byId = new Map(accounts.filter(a => !a.isInvoiceOnly).map(a => [a.supplier.id, a]));
    return (suppliers || []).map(sup => {
      const acc = byId.get(sup.id);
      const transfers = sup.transfers || [];
      return {
        ...sup,
        transfers,
        payments: sup.payments || [],
        operations: acc ? acc.operations : [],
        currentDayKey: acc ? acc.currentDayKey : getTodayString(),
        transfersCount: acc ? acc.allOperationsCount : transfers.length,
        totalTransferred: acc ? acc.allOwed : 0,
        totalPaid: acc ? acc.allPaid : 0,
        netBalance: acc ? acc.netBalance : 0,
        remainingCreditor: acc ? acc.remainingCreditor : 0,
        debtorBalance: acc ? acc.debtorBalance : 0,
        allOwed: acc ? acc.allOwed : 0,
        allPaid: acc ? acc.allPaid : 0,
        latestTransfer: transfers[0] || null
      };
    });
  }, [suppliers, purchases]);

  // Overall KPIs
  const summaryStats = useMemo(() => {
    return suppliersWithStats.reduce(
      (acc, s) => {
        acc.suppliersCount += 1;
        acc.totalTransfersCount += s.transfersCount;
        acc.totalTransferred += s.totalTransferred;
        acc.totalPaid += s.totalPaid;
        acc.netBalance += s.netBalance;
        return acc;
      },
      { suppliersCount: 0, totalTransfersCount: 0, totalTransferred: 0, totalPaid: 0, netBalance: 0 }
    );
  }, [suppliersWithStats]);

  const filteredSuppliers = useMemo(() => {
    if (!searchQuery.trim()) return suppliersWithStats;
    const q = searchQuery.trim().toLowerCase();
    return suppliersWithStats.filter(
      s =>
        s.name?.toLowerCase().includes(q) ||
        s.phone?.includes(q) ||
        s.whatsappPhone?.includes(q) ||
        s.notes?.toLowerCase().includes(q)
    );
  }, [suppliersWithStats, searchQuery]);

  // Unified archive of ALL completed supplier transfers
  const allSupplierTransfers = useMemo(() => {
    const list = [];
    for (const sup of suppliersWithStats) {
      if (archiveSupplierFilter !== 'all' && sup.id !== archiveSupplierFilter) continue;
      for (const tr of sup.transfers) {
        list.push({
          ...tr,
          supplierName: sup.name,
          supplierPhone: sup.whatsappPhone || sup.phone
        });
      }
    }
    list.sort((a, b) => new Date(b.date || b.createdAt).getTime() - new Date(a.date || a.createdAt).getTime());
    if (!archiveSearchQuery.trim()) return list;
    const q = archiveSearchQuery.trim().toLowerCase();
    return list.filter(
      item =>
        item.supplierName?.toLowerCase().includes(q) ||
        item.recipientName?.toLowerCase().includes(q) ||
        item.recipientPhone?.includes(q) ||
        item.transactionCode?.toLowerCase().includes(q) ||
        item.notes?.toLowerCase().includes(q)
    );
  }, [suppliersWithStats, archiveSupplierFilter, archiveSearchQuery]);

  const SUPPLIERS_PER_PAGE = 6;
  const ARCHIVE_ITEMS_PER_PAGE = 10;

  useEffect(() => {
    setSuppliersPage(1);
  }, [searchQuery]);

  useEffect(() => {
    setArchivePage(1);
  }, [archiveSupplierFilter, archiveSearchQuery]);

  const totalSuppliersPages = Math.max(1, Math.ceil(filteredSuppliers.length / SUPPLIERS_PER_PAGE));
  const safeSuppliersPage = Math.min(Math.max(1, suppliersPage), totalSuppliersPages);
  const paginatedSuppliers = useMemo(() => {
    const start = (safeSuppliersPage - 1) * SUPPLIERS_PER_PAGE;
    return filteredSuppliers.slice(start, start + SUPPLIERS_PER_PAGE);
  }, [filteredSuppliers, safeSuppliersPage]);

  const totalArchivePages = Math.max(1, Math.ceil(allSupplierTransfers.length / ARCHIVE_ITEMS_PER_PAGE));
  const safeArchivePage = Math.min(Math.max(1, archivePage), totalArchivePages);
  const paginatedArchiveTransfers = useMemo(() => {
    const start = (safeArchivePage - 1) * ARCHIVE_ITEMS_PER_PAGE;
    return allSupplierTransfers.slice(start, start + ARCHIVE_ITEMS_PER_PAGE);
  }, [allSupplierTransfers, safeArchivePage]);

  const renderPaginationBar = (currentPage, totalPages, totalItems, perPage, onPageChange, unitLabel = 'مورد') => {
    if (totalItems <= perPage && totalPages <= 1) return null;
    const startItem = totalItems === 0 ? 0 : (currentPage - 1) * perPage + 1;
    const endItem = Math.min(currentPage * perPage, totalItems);
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-3 sm:px-4 border border-slate-200/90 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <div className="text-xs font-bold text-slate-500 dark:text-slate-400 text-center sm:text-right">
          <span>عرض من </span>
          <strong className="text-slate-900 dark:text-white font-mono">{startItem}</strong>
          <span> إلى </span>
          <strong className="text-slate-900 dark:text-white font-mono">{endItem}</strong>
          <span> من إجمالي </span>
          <strong className="text-blue-600 dark:text-blue-400 font-mono">{totalItems}</strong>
          <span> {unitLabel}</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            className="btn-interactive flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-xs"
            title="الصفحة السابقة"
          >
            <ChevronRight className="w-3.5 h-3.5" />
            <span>السابق</span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-1">
            {getPaginationItems(currentPage, totalPages, 8).map((item) => {
              if (typeof item === 'string') {
                return (
                  <span key={item} className="px-1 text-xs font-black text-slate-400 select-none">
                    ...
                  </span>
                );
              }
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => onPageChange(item)}
                  className={`min-w-[30px] h-8 px-2 text-xs font-mono font-black rounded-xl border transition-all ${
                    currentPage === item
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            className="btn-interactive flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-xl border transition-all disabled:opacity-40 disabled:cursor-not-allowed bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-xs"
            title="الصفحة التالية"
          >
            <span>التالي</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  // Active supplier for archive modal (preserved during exit animation)
  const { shouldRender: shouldRenderArchiveModal, isClosing: closingArchiveModal } = useOverlayPresence(
    Boolean(archiveModalSupplierId)
  );
  const lastArchiveSupplierRef = useRef(null);
  const currentArchiveSupplier = useMemo(() => {
    if (!archiveModalSupplierId) return null;
    return suppliersWithStats.find(s => s.id === archiveModalSupplierId) || null;
  }, [suppliersWithStats, archiveModalSupplierId]);
  if (currentArchiveSupplier) {
    lastArchiveSupplierRef.current = currentArchiveSupplier;
  }
  const activeArchiveSupplier = currentArchiveSupplier || (shouldRenderArchiveModal ? lastArchiveSupplierRef.current : null);

  const activeArchiveTimeline = useMemo(() => {
    if (!activeArchiveSupplier) return [];
    const items = [];
    if (archiveModalTab !== 'payments') {
      (activeArchiveSupplier.transfers || []).forEach(tr => {
        items.push({ kind: 'transfer', ...tr });
      });
    }
    if (archiveModalTab !== 'transfers') {
      (activeArchiveSupplier.payments || []).forEach(pm => {
        items.push({ kind: 'payment', ...pm });
      });
    }
    items.sort((a, b) => {
      const tA = new Date(a.date || a.createdAt || 0).getTime();
      const tB = new Date(b.date || b.createdAt || 0).getTime();
      return archiveSortOrder === 'asc' ? tA - tB : tB - tA;
    });
    return items;
  }, [activeArchiveSupplier, archiveModalTab, archiveSortOrder]);

  const handleToggleSupplierDailyShift = async (sup, activeShift) => {
    if (!sup?.id) return;
    if (!activeShift) {
      startSupplierDailyShift?.(sup.id);
      return;
    }
    const closePayload = buildSupplierDailyShiftCloseSummary(sup);
    if (!closePayload) return;
    const confirmed = await askConfirm({
      title: 'تقفيل يومية المورد',
      message: closePayload.confirmMessage,
      confirmText: 'تأكيد تقفيل اليوم',
      cancelText: 'إلغاء',
      type: 'info'
    });
    if (confirmed) {
      closeSupplierDailyShift?.(sup.id, closePayload.summary);
    }
  };

  // WhatsApp Statement Text Builder
  const generateSupplierWhatsAppText = (sup) => buildSupplierWhatsAppStatement(sup, sup?.currentDayKey);

  const handleOpenWhatsApp = (sup) => {
    const targetPhone = sup.whatsappPhone || sup.phone;
    if (!targetPhone) {
      showToast(`لا يوجد رقم واتساب أو هاتف مسجل للمورد "${sup.name}"`, 'warning');
      return;
    }
    const text = generateSupplierWhatsAppText(sup);
    const url = buildWhatsAppUrl(targetPhone, text);
    window.open(url, '_blank');
    showToast(`جاري فتح محادثة واتساب للمورد "${sup.name}"`);
  };

  const handleCopyStatement = (sup) => {
    const text = generateSupplierWhatsAppText(sup);
    navigator.clipboard.writeText(text);
    setCopiedSupplierId(sup.id);
    showToast(`تم نسخ كشف حساب المورد "${sup.name}"`);
    setTimeout(() => setCopiedSupplierId(null), 2500);
  };

  // Open Add / Edit Supplier Modal
  const openAddSupplierModal = () => {
    supplierSubmitLockRef.current = false;
    setEditingSupplier(null);
    setSupName('');
    setSupPhone('');
    setSupWhatsapp('');
    setSupNotes('');
    supDefaultCommission.reset('none', '0.995');
    setShowSupplierModal(true);
  };

  const openEditSupplierModal = (sup) => {
    supplierSubmitLockRef.current = false;
    setEditingSupplier(sup);
    setSupName(sup.name || '');
    setSupPhone(sup.phone || '');
    setSupWhatsapp(sup.whatsappPhone || '');
    setSupNotes(sup.notes || '');
    const preset = resolveEntityCommissionPreset(sup);
    supDefaultCommission.reset(preset.mode, preset.factor);
    setShowSupplierModal(true);
  };

  const handleSaveSupplier = (e) => {
    e.preventDefault();
    if (!showSupplierModal || supplierSubmitLockRef.current) return;
    supplierSubmitLockRef.current = true;
    let didComplete = false;
    try {
      if (!supName.trim()) {
        showToast('يرجى إدخال اسم المورد', 'error');
        return;
      }
      const cleanP = supPhone.trim() ? cleanEgyptianPhone(supPhone) : '';
      if (cleanP && !isValidEgyptianPhone(cleanP)) {
        showToast(getEgyptianPhoneError(cleanP) || 'رقم الهاتف غير صحيح', 'error');
        return;
      }
      const cleanW = supWhatsapp.trim() ? cleanEgyptianPhone(supWhatsapp) : '';
      if (cleanW && !isValidEgyptianPhone(cleanW)) {
        showToast(getEgyptianPhoneError(cleanW) || 'رقم الواتساب غير صحيح', 'error');
        return;
      }

      const commissionFields = {
        defaultCommissionMode: supDefaultCommission.mode,
        defaultCommissionFactor: supDefaultCommission.mode === 'none'
          ? '1'
          : String(supDefaultCommission.factor || '0.995')
      };

      if (editingSupplier) {
        updateSupplier(editingSupplier.id, {
          name: supName.trim(),
          phone: cleanP,
          whatsappPhone: cleanW || cleanP,
          notes: supNotes.trim(),
          ...commissionFields
        });
      } else {
        addSupplier({
          name: supName.trim(),
          phone: cleanP,
          whatsappPhone: cleanW || cleanP,
          notes: supNotes.trim(),
          ...commissionFields
        });
      }
      didComplete = true;
      setShowSupplierModal(false);
    } finally {
      if (!didComplete) supplierSubmitLockRef.current = false;
    }
  };

  const applyChargeSupplier = (supplierId) => {
    setChargeSupplierId(supplierId);
    const sup = suppliers.find(s => s.id === supplierId);
    const preset = resolveEntityCommissionPreset(sup);
    chargeSupplierCommission.reset(preset.mode, preset.factor);
  };

  const applyChargeClientPreset = (clientObj) => {
    const cPreset = resolveEntityCommissionPreset(clientObj);
    chargeClientCommission.reset(cPreset.mode, cPreset.factor);
  };

  // Open Charge Client Modal
  const openChargeModal = (supplier = null) => {
    chargeSubmitLockRef.current = false;
    if (suppliers.length === 0) {
      showToast('يرجى إضافة مورد أولاً لتسجيل عمليات الشحن باسمه', 'warning');
      openAddSupplierModal();
      return;
    }
    const initialSupplier = supplier || suppliers[0] || null;
    const firstClient = clients[0] || null;
    setChargeRecipientMode(firstClient ? 'client' : 'manual');
    setChargeClientId(firstClient?.id || '');
    setChargeWalletId(firstClient?.wallets?.[0]?.id || '');
    setChargeClientSearch('');
    setChargeManualName('');
    setChargeManualPhone('');
    setChargeAmount('');
    setChargeCode(`SUP-${Math.floor(100000 + Math.random() * 900000)}`);
    setChargePaymentStatus('deferred');
    setAlsoRecordOnClient(true);
    setClientPaymentType('deferred');
    setClientImmediateMethod('cash');
    setClientShopWalletId(shopWallets?.[0]?.id || '');
    setClientInstapayAccountId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
    setClientInstantAccountId('');
    setChargeNotes('');
    setCreateClientIfMissing(true);
    applyChargeSupplier(initialSupplier?.id || '');
    applyChargeClientPreset(firstClient);
    setSupplierPayAmount('');
    setSupplierPayMethod('cash');
    setSupplierPayWalletId(shopWallets?.[0]?.id || '');
    setSupplierPayInstapayAccountId(instapayAccounts?.find(a => a.isDefault)?.id || instapayAccounts?.[0]?.id || '');
    setSupplierPayInstantAccountId('');
    setSupplierPayCommissionMode('none');
    setSupplierPayCommissionFactor('0.995');
    setShowChargeModal(true);
  };

  const filteredChargeClients = useMemo(
    () => clients.filter(c => matchesClientSearch(c, chargeClientSearch)),
    [clients, chargeClientSearch]
  );

  const selectedChargeClient = useMemo(
    () =>
      filteredChargeClients.find(c => c.id === chargeClientId) ||
      filteredChargeClients[0] ||
      clients.find(c => c.id === chargeClientId) ||
      null,
    [filteredChargeClients, clients, chargeClientId]
  );

  // Keep selected client & wallet in sync when search narrows options
  useEffect(() => {
    if (chargeRecipientMode !== 'client') return;
    if (filteredChargeClients.length === 0) return;
    const exists = filteredChargeClients.some(c => c.id === chargeClientId);
    if (!exists) {
      const nextClient = filteredChargeClients[0];
      setChargeClientId(nextClient.id);
      setChargeWalletId(nextClient.wallets?.[0]?.id || '');
    }
  }, [chargeRecipientMode, filteredChargeClients, chargeClientId]);

  const manualMatchedClient = useMemo(() => {
    if (chargeRecipientMode !== 'manual') return null;
    const clean = cleanEgyptianPhone(chargeManualPhone);
    if (clean && clean.length >= 11) {
      for (const c of clients) {
        const w = (c.wallets || []).find(wl => cleanEgyptianPhone(wl.phoneNumber) === clean);
        if (w) return { client: c, wallet: w };
        if (cleanEgyptianPhone(c.whatsappPhone || '') === clean) {
          return { client: c, wallet: c.wallets?.[0] || null };
        }
      }
    }
    const cleanName = chargeManualName.trim();
    if (cleanName) {
      const nameMatches = clients.filter(c => (c.name || '').trim() === cleanName);
      if (nameMatches.length === 1) {
        const matched = nameMatches[0];
        return { client: matched, wallet: matched.wallets?.[0] || null };
      }
    }
    return null;
  }, [chargeRecipientMode, chargeManualPhone, chargeManualName, clients]);

  const filteredChargeWallets = useMemo(
    () => filterClientWalletsForQuery(selectedChargeClient, selectedChargeClient?.wallets, chargeClientSearch),
    [selectedChargeClient, chargeClientSearch]
  );

  useEffect(() => {
    if (chargeRecipientMode !== 'client' || filteredChargeWallets.length === 0) return;
    if (!filteredChargeWallets.some(w => w.id === chargeWalletId)) {
      setChargeWalletId(filteredChargeWallets[0].id);
    }
  }, [chargeRecipientMode, filteredChargeWallets, chargeWalletId]);

  const selectedChargeWallet = useMemo(
    () => filteredChargeWallets.find(w => w.id === chargeWalletId) || filteredChargeWallets[0] || null,
    [filteredChargeWallets, chargeWalletId]
  );

  const handleSelectChargeClient = (cid) => {
    setChargeClientId(cid);
    const c = clients.find(cl => cl.id === cid);
    setChargeWalletId(c?.wallets?.[0]?.id || '');
    applyChargeClientPreset(c);
  };

  useEffect(() => {
    if (showChargeModal && chargeRecipientMode === 'manual' && manualMatchedClient?.client) {
      applyChargeClientPreset(manualMatchedClient.client);
    }
  }, [showChargeModal, chargeRecipientMode, manualMatchedClient?.client?.id]);

  const handleSubmitCharge = (e) => {
    e.preventDefault();
    if (!showChargeModal || chargeSubmitLockRef.current) return;
    chargeSubmitLockRef.current = true;
    let didComplete = false;
    try {
      const numAmt = Number(chargeAmount) || 0;
    if (!chargeSupplierId) {
      showToast('يرجى اختيار المورد', 'error');
      return;
    }
    if (numAmt <= 0) {
      showToast('يرجى إدخال مبلغ شحن صحيح أكبر من 0', 'error');
      return;
    }

    let recipientName = chargeManualName.trim();
    let recipientPhone = cleanEgyptianPhone(chargeManualPhone);
    let clientId = null;
    let walletId = null;

    if (chargeRecipientMode === 'client') {
      if (!selectedChargeClient) {
        showToast('يرجى اختيار العميل المستلم', 'error');
        return;
      }
      clientId = selectedChargeClient.id;
      recipientName = selectedChargeClient.name;
      walletId = selectedChargeWallet?.id || null;
      recipientPhone = selectedChargeWallet?.phoneNumber || selectedChargeClient.whatsappPhone || '';
    } else {
      if (!recipientName && !manualMatchedClient) {
        showToast('يرجى كتابة اسم العميل المستلم', 'error');
        return;
      }
      if (chargeManualPhone.trim() && !isValidEgyptianPhone(recipientPhone)) {
        showToast(getEgyptianPhoneError(recipientPhone) || 'رقم الهاتف غير صحيح', 'error');
        return;
      }
      if (manualMatchedClient) {
        clientId = manualMatchedClient.client.id;
        walletId = manualMatchedClient.wallet?.id || null;
        if (!recipientName) recipientName = manualMatchedClient.client.name;
      }
    }

    // For any registered shop client (selected or matched by phone/name) or newly saved client, record on client account
    const willRecordClient =
      (chargeRecipientMode === 'client' && Boolean(clientId)) ||
      (chargeRecipientMode === 'manual' && (Boolean(manualMatchedClient) || createClientIfMissing));

    const willRecordImmediateClient = willRecordClient && clientPaymentType === 'immediate';
    if (willRecordImmediateClient && isInstantMethodKey(clientImmediateMethod)) {
      if (!clientInstantAccountId) {
        showToast('يرجى اختيار الرقم الماستر للتحصيل الفوري من العميل', 'error');
        return;
      }
    }

    // Calculate dual supplier & client commissions (for shop profit margin)
    const {
      finalAmount: effectiveChargeAmt,
      commissionAmount: chargeCommAmt,
      effectiveMode: effectiveChargeMode
    } = calculateMultiplierCommission(numAmt, chargeSupplierCommission.mode, chargeSupplierCommission.factor);

    const {
      finalAmount: effectiveClientAmt,
      commissionAmount: clientChargeCommAmt,
      effectiveMode: effectiveClientChargeMode
    } = calculateMultiplierCommission(numAmt, chargeClientCommission.mode, chargeClientCommission.factor);

    // Calculate immediate supplier payment details if paymentStatus === 'paid'
    let supplierPayPayload = {};
    if (chargePaymentStatus === 'paid') {
      const rawSupPay = supplierPayAmount !== '' ? (Number(supplierPayAmount) || 0) : effectiveChargeAmt;
      if (rawSupPay <= 0) {
        showToast('يرجى إدخال مبلغ التحويل للمورد أكبر من 0', 'error');
        return;
      }
      if (supplierPayMethod === 'vodafone_cash' && shopWallets.length > 0 && !supplierPayWalletId) {
        showToast('يرجى اختيار خط فودافون كاش المحوّل منه للمورد', 'error');
        return;
      }
      if (supplierPayMethod === 'instapay' && instapayAccounts.length > 0 && !supplierPayInstapayAccountId) {
        showToast('يرجى اختيار حساب إنستاباي المحوّل منه للمورد', 'error');
        return;
      }
      if (isInstantMethodKey(supplierPayMethod) && !supplierPayInstantAccountId) {
        showToast('يرجى اختيار الرقم الماستر للتحويل للمورد', 'error');
        return;
      }

      const supPayCalc = calculateMultiplierCommission(
        rawSupPay,
        supplierPayCommissionMode,
        supplierPayCommissionFactor
      );

      supplierPayPayload = {
        supplierPaidAmount: supPayCalc.finalAmount,
        supplierPayRawAmount: rawSupPay,
        supplierPayMethod,
        supplierPayWalletId: supplierPayMethod === 'vodafone_cash' ? supplierPayWalletId : null,
        supplierPayInstapayAccountId: supplierPayMethod === 'instapay' ? supplierPayInstapayAccountId : null,
        supplierPayInstantBalanceAccountId: isInstantMethodKey(supplierPayMethod) ? supplierPayInstantAccountId : null,
        supplierPayCommissionMode: supPayCalc.effectiveMode,
        supplierPayCommissionAmt: supPayCalc.commissionAmount,
      };
    }

    const created = addSupplierTransfer(chargeSupplierId, {
      amount: effectiveChargeAmt,
      rawAmount: numAmt,
      clientRechargeAmount: effectiveClientAmt,
      hasPresetClientCommission: true,
      clientCommissionMode: effectiveClientChargeMode,
      clientCommissionFactor: chargeClientCommission.factor,
      clientCommissionAmt: clientChargeCommAmt,
      commissionMode: effectiveChargeMode,
      commissionAmt: chargeCommAmt,
      clientId,
      clientName: recipientName,
      walletId,
      recipientName,
      recipientPhone,
      transactionCode: chargeCode,
      paymentStatus: chargePaymentStatus,
      alsoRecordOnClient: willRecordClient,
      createClientIfMissing: chargeRecipientMode === 'manual' && !manualMatchedClient && createClientIfMissing,
      clientPaymentType,
      clientImmediateMethod,
      clientShopWalletId: clientImmediateMethod === 'vodafone_cash' ? clientShopWalletId : null,
      clientInstapayAccountId: clientImmediateMethod === 'instapay' ? clientInstapayAccountId : null,
      clientInstantBalanceAccountId: isInstantMethodKey(clientImmediateMethod) ? clientInstantAccountId : null,
      notes: chargeNotes.trim(),
      ...supplierPayPayload
    });

    if (created) {
      didComplete = true;
      setShowChargeModal(false);
    }
    } finally {
      if (!didComplete) chargeSubmitLockRef.current = false;
    }
  };

  // Open Pay Supplier Modal
  const openPaySupplierModal = (sup) => {
    paySubmitLockRef.current = false;
    setPaySupplier(sup);
    setPayAmount(sup.netBalance !== 0 ? String(Math.abs(sup.netBalance)) : '');
    setPayMethod('cash');
    setPayNotes('');
    setPayWalletId(shopWallets[0]?.id || '');
    setPayInstapayId(instapayAccounts[0]?.id || '');
    setPaySelectedInstantAccountId('');
    setPayDestination('shop');
    setPayToClientId('');
    setPayToSupplierId('');
    payCommission.reset('none', '0.995');
    setShowPayModal(true);
  };

  const handleSubmitPaySupplier = (e) => {
    e.preventDefault();
    if (!showPayModal || !paySupplier || paySubmitLockRef.current) return;
    paySubmitLockRef.current = true;
    let didComplete = false;
    try {
      const amt = Number(payAmount) || 0;
      if (amt <= 0) {
        showToast('يرجى إدخال مبلغ سداد صحيح أكبر من 0', 'error');
        return;
      }
      const isCrossEntity = payDestination !== 'shop';
      const isPayToClient = payDestination === 'client';
      const isPayToOtherSupplier = payDestination === 'supplier';
      if (isPayToClient && !payToClientId) {
        showToast('يرجى اختيار العميل المسدد له', 'error');
        return;
      }
      if (isPayToOtherSupplier && !payToSupplierId) {
        showToast('يرجى اختيار المورد المسدد له', 'error');
        return;
      }
      const isInstant = isInstantMethodKey(payMethod);
      if (!isCrossEntity && payMethod === 'vodafone_cash' && shopWallets.length > 0 && !payWalletId) {
        showToast('يرجى اختيار خط فودافون كاش لإتمام العملية', 'error');
        return;
      }
      if (!isCrossEntity && payMethod === 'instapay' && instapayAccounts.length > 0 && !payInstapayId) {
        showToast('يرجى اختيار حساب إنستاباي لإتمام العملية', 'error');
        return;
      }
      if (!isCrossEntity && isInstant && getMasterAccountsForProvider(instantBalanceAccounts, payMethod).length > 0 && !paySelectedInstantAccountId) {
        showToast('يرجى اختيار حساب ماستر لإتمام السداد', 'error');
        return;
      }
      // Commission calc (vodafone_cash only — unified multiplier control)
      const payCommCalc = payMethod === 'vodafone_cash'
        ? calculateMultiplierCommission(amt, payCommission.mode, payCommission.factor)
        : { finalAmount: amt, commissionAmount: 0, effectiveMode: 'none' };
      const effectiveAmt = payMethod === 'vodafone_cash' && payCommission.mode !== 'none'
        ? payCommCalc.finalAmount
        : amt;
      const isDebtorCollection = (paySupplier.netBalance || 0) < 0;
      const created = addSupplierPayment(paySupplier.id, {
        amount: effectiveAmt,
        rawAmount: amt,
        paymentMethod: payMethod,
        shopWalletId: !isCrossEntity && payMethod === 'vodafone_cash' ? payWalletId : null,
        instapayAccountId: !isCrossEntity && payMethod === 'instapay' ? payInstapayId : null,
        instantBalanceAccountId: !isCrossEntity && isInstant ? paySelectedInstantAccountId : null,
        commissionMode: payMethod === 'vodafone_cash' ? payCommCalc.effectiveMode : 'none',
        commissionAmt: payMethod === 'vodafone_cash' && payCommission.mode !== 'none' ? payCommCalc.commissionAmount : 0,
        isDebtorCollection,
        payToClientId: isPayToClient ? payToClientId : null,
        payToSupplierId: isPayToOtherSupplier ? payToSupplierId : null,
        notes: payNotes.trim()
      });
      if (created) {
        didComplete = true;
        setShowPayModal(false);
      }
    } finally {
      if (!didComplete) paySubmitLockRef.current = false;
    }
  };

  const handleDeleteSupplierClick = async (sup) => {
    const ok = await askConfirm({
      title: 'حذف المورد',
      message: `هل أنت متأكد من حذف المورد "${sup.name}"؟`,
      details: `سيتم حذف بيانات المورد وأرشيف تحويلاته (${sup.transfersCount} عملية).`,
      type: 'danger',
      confirmText: 'حذف نهائي'
    });
    if (ok) {
      deleteSupplier(sup.id);
      if (archiveModalSupplierId === sup.id) setArchiveModalSupplierId(null);
    }
  };

  return (
    <section className="space-y-6 animate-view-fade">
      {/* Header Banner */}
      {!embedded ? (
        <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="p-2.5 sm:p-3 rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-md shadow-blue-600/25 shrink-0">
              <Truck className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-tight">
                دليل الموردين
              </h2>
              <p className="text-[11px] sm:text-sm text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                إدارة الموردين، تنفيذ عمليات شحن للعملاء باسم المورد (تُقيد تلقائياً في دليل العملاء وحساباتهم)، وأرشيف العمليات
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full xl:w-auto shrink-0">
            {onNavigateToAccounts && (
              <button
                type="button"
                onClick={onNavigateToAccounts}
                className="btn-interactive col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white text-xs sm:text-sm font-black shadow-md shadow-emerald-600/20 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span>حسابات الموردين</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => openChargeModal()}
              className="btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white text-xs sm:text-sm font-black shadow-md shadow-blue-600/25 whitespace-nowrap"
            >
              <Send className="w-4 h-4 rotate-180 shrink-0" />
              <span>شحن عميل باسم مورد</span>
            </button>

            <button
              type="button"
              onClick={openAddSupplierModal}
              className="btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs sm:text-sm font-black shadow-sm whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>إضافة مورد جديد</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900 p-3.5 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
              إدارة الموردين وعمليات التحويل ({suppliers.length})
            </span>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => openChargeModal()}
              className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5 rotate-180 shrink-0" />
              <span>شحن عميل باسم مورد</span>
            </button>
            <button
              type="button"
              onClick={openAddSupplierModal}
              className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>إضافة مورد جديد</span>
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 block">عدد الموردين المسجلين</span>
          <span className="text-lg sm:text-2xl font-black font-mono text-slate-900 dark:text-white mt-1 block">
            {summaryStats.suppliersCount}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 block">عمليات الشحن المتممة</span>
          <span className="text-lg sm:text-2xl font-black font-mono text-blue-600 dark:text-blue-400 mt-1 block">
            {summaryStats.totalTransfersCount}
          </span>
          <span className="text-[10px] sm:text-[11px] font-bold text-slate-400 mt-0.5 block truncate">
            إجمالي: <strong className="font-mono text-slate-700 dark:text-slate-200">{formatCurrency(summaryStats.totalTransferred)}</strong>
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 block">إجمالي المسدد للموردين</span>
          <span className="text-base sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400 mt-1 block truncate" dir="ltr">
            {formatCurrency(summaryStats.totalPaid)}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 block">صافي الرصيد المتبقي</span>
          <span className={`text-base sm:text-2xl font-black font-mono mt-1 block truncate ${
            summaryStats.netBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
          }`} dir="ltr">
            {formatCurrency(summaryStats.netBalance)}
          </span>
        </div>
      </div>

      {/* Sub-Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800">
        <div className="grid grid-cols-2 sm:inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 gap-1 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setActiveSubTab('suppliers')}
            className={`px-2.5 sm:px-4 py-2 rounded-lg text-[11px] sm:text-sm font-black flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
              activeSubTab === 'suppliers'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Truck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>قائمة الموردين ({suppliersWithStats.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('archive')}
            className={`px-2.5 sm:px-4 py-2 rounded-lg text-[11px] sm:text-sm font-black flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
              activeSubTab === 'archive'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Archive className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>أرشيف الشحن ({summaryStats.totalTransfersCount})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end min-w-0">
          {activeSubTab === 'suppliers' && (
            <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0 gap-0.5">
              <button
                type="button"
                onClick={() => handleToggleViewMode('cards')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
                title="عرض الموردين: كروت"
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">كروت</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
                title="عرض الموردين: جدول تفصيلي"
              >
                <TableIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">جدول</span>
              </button>
            </div>
          )}

          <div className="relative flex-1 sm:w-64 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={activeSubTab === 'suppliers' ? searchQuery : archiveSearchQuery}
              onChange={(e) =>
                activeSubTab === 'suppliers'
                  ? setSearchQuery(e.target.value)
                  : setArchiveSearchQuery(e.target.value)
              }
              placeholder={
                activeSubTab === 'suppliers'
                  ? 'بحث باسم المورد أو رقم الهاتف...'
                  : 'بحث في الأرشيف بالعميل، المورد، الكود...'
              }
              className="w-full pr-9 pl-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </div>
      </div>

      {/* TAB 1: Suppliers List */}
      {activeSubTab === 'suppliers' && (() => {
        const renderLatestOpsPopover = (sup) => {
          const opsCount = (sup.transfers || []).length;
          if (opsCount === 0) {
            return (
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-slate-400 text-[11px] font-bold">
                <History className="w-3.5 h-3.5" />
                <span>لا توجد عمليات</span>
              </span>
            );
          }

          return (
            <Popover
              variant="card"
              size="lg"
              placement="bottom-start"
              trigger={({ triggerProps }) => (
                <button
                  type="button"
                  {...triggerProps}
                  className="btn-interactive inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-black"
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>آخر العمليات ({Math.min(5, opsCount)})</span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            >
              {({ close }) => (
                <div className="space-y-3" dir="rtl">
                  <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <History className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="text-xs font-black text-slate-900 dark:text-white truncate">
                        آخر عمليات: {sup.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 shrink-0">
                      {opsCount} عملية
                    </span>
                  </div>

                  <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                    {(sup.transfers || []).slice(0, 5).map((tr) => (
                      <div
                        key={tr.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-black text-slate-900 dark:text-white truncate">
                            {tr.recipientName || tr.clientName || 'عملية شحن'}
                          </div>
                          <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            {tr.recipientPhone && (
                              <span className="font-mono" dir="ltr">{formatPhone(tr.recipientPhone)}</span>
                            )}
                            <span>•</span>
                            <span>{formatTimeArabic(tr.date || tr.createdAt)}</span>
                          </div>
                        </div>
                        <div className="text-left shrink-0">
                          <span className="font-mono font-black text-blue-700 dark:text-blue-300 block" dir="ltr">
                            {formatCurrency(tr.amount)}
                          </span>
                          <span className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-black ${
                            tr.paymentStatus === 'paid'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : tr.paymentStatus === 'partial'
                              ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}>
                            {tr.paymentStatus === 'paid' ? 'مسدد' : tr.paymentStatus === 'partial' ? 'جزئي' : 'آجل'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      close();
                      setArchiveModalSupplierId(sup.id);
                      setArchiveModalTab('all');
                    }}
                    className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white text-xs font-black flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>عرض الأرشيف الكامل للمورد</span>
                  </button>
                </div>
              )}
            </Popover>
          );
        };

        const renderSupplierCard = (sup) => (
          <div
            key={sup.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm hover:shadow-md transition-all p-4 sm:p-5 flex flex-col justify-between gap-4"
          >
            {/* Top Info */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-600 text-white font-black text-lg flex items-center justify-center shrink-0 shadow-sm">
                  {sup.name?.charAt(0) || 'م'}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenSupplierDetails?.(sup.id)}
                      className="text-base font-black text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 truncate text-right transition-colors"
                      title="عرض صفحة تفاصيل المورد واليوميات"
                    >
                      {sup.name}
                    </button>
                    {canPurchasesAndSuppliers && (
                      <DailyShiftButton
                        entity={sup}
                        labelPrefix="يومية المورد"
                        onToggle={handleToggleSupplierDailyShift}
                      />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {sup.phone && (
                      <span className="inline-flex items-center gap-1 font-mono font-bold" dir="ltr">
                        <Phone className="w-3 h-3 text-blue-500" />
                        {formatPhone(sup.phone)}
                      </span>
                    )}
                    {sup.whatsappPhone && sup.whatsappPhone !== sup.phone && (
                      <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
                        <MessageCircle className="w-3 h-3" />
                        {formatPhone(sup.whatsappPhone)}
                      </span>
                    )}
                    {(() => {
                      const rateText = formatCommissionBadgeText(sup.defaultCommissionMode, sup.defaultCommissionFactor);
                      return rateText ? (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-black font-mono bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800" dir="ltr">
                          {rateText}
                        </span>
                      ) : null;
                    })()}
                  </div>
                  {sup.notes && (
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">{sup.notes}</p>
                  )}
                </div>
              </div>

              {/* Quick Edit / Delete */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEditSupplierModal(sup)}
                  className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                  title="تعديل بيانات المورد"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSupplierClick(sup)}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                  title="حذف المورد"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Supplier Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-400 block">إجمالي الشحنات ({sup.transfersCount})</span>
                <span className="text-xs sm:text-sm font-black font-mono text-blue-600 dark:text-blue-400" dir="ltr">
                  {formatCurrency(sup.totalTransferred)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                <span className="text-[10px] font-bold text-slate-400 block">المسدد للمورد</span>
                <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">
                  {formatCurrency(sup.totalPaid)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 flex sm:block items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-slate-400 block">
                  {sup.netBalance < 0 ? 'مدين (مستحق لنا)' : sup.netBalance > 0 ? 'دائن (للمورد)' : 'الحساب خالص'}
                </span>
                <span className={`text-xs sm:text-sm font-black font-mono ${
                  sup.netBalance < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : sup.netBalance > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-blue-600 dark:text-blue-400'
                }`} dir="ltr">
                  {formatCurrency(Math.abs(sup.netBalance))}
                </span>
              </div>
            </div>

            {/* Latest Operations Popover Trigger Row */}
            <div className="flex items-center justify-between gap-2">
              {renderLatestOpsPopover(sup)}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="grid grid-cols-2 sm:contents gap-2">
                <button
                  type="button"
                  onClick={() => openChargeModal(sup)}
                  className="btn-interactive sm:flex-1 sm:min-w-[110px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5 rotate-180 shrink-0" />
                  <span>شحن لعميل</span>
                </button>

                <button
                  type="button"
                  onClick={() => openPaySupplierModal(sup)}
                  className={`btn-interactive flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-black whitespace-nowrap ${
                    sup.netBalance < 0
                      ? 'bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span>{sup.netBalance < 0 ? 'تحصيل' : 'سداد'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 sm:contents">
                <button
                  type="button"
                  onClick={() => {
                    setArchiveModalSupplierId(sup.id);
                    setArchiveModalTab('all');
                  }}
                  className="btn-interactive flex-1 sm:flex-initial flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-black whitespace-nowrap"
                  title="أرشيف عمليات التحويل المتممة للمورد"
                >
                  <Archive className="w-3.5 h-3.5 shrink-0" />
                  <span>الأرشيف</span>
                </button>

                {/* WhatsApp Statement Button */}
                {onOpenSupplierDetails && (
                  <button
                    type="button"
                    onClick={() => onOpenSupplierDetails(sup.id)}
                    className="btn-interactive p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 transition-colors shrink-0"
                    title={`صفحة تفاصيل المورد واليوميات (${sup.name})`}
                  >
                    <FileText className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleOpenWhatsApp(sup)}
                  className="btn-interactive p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-colors shrink-0"
                  title={`فتح شات واتساب وإرسال كشف حساب المورد (${sup.name})`}
                >
                  <MessageCircle className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyStatement(sup)}
                  className="btn-interactive p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors shrink-0"
                  title="نسخ كشف الحساب"
                >
                  {copiedSupplierId === sup.id ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        );

        return filteredSuppliers.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 p-12 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
              <Truck className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {searchQuery ? 'لا توجد نتائج مطابقة للبحث' : 'لم تتم إضافة أي موردين بعد'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                أضف مورداً جديداً لتتمكن من تنفيذ عمليات شحن للعملاء باسمه، متابعة أرشيفه، وإرسال كشف حسابه عبر واتساب.
              </p>
            </div>
            {!searchQuery && (
              <button
                type="button"
                onClick={openAddSupplierModal}
                className="btn-interactive inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-black shadow-md"
              >
                <UserPlus className="w-4 h-4" />
                <span>إضافة أول مورد الآن</span>
              </button>
            )}
          </div>
        ) : viewMode === 'cards' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {paginatedSuppliers.map(renderSupplierCard)}
            </div>
            {renderPaginationBar(safeSuppliersPage, totalSuppliersPages, filteredSuppliers.length, SUPPLIERS_PER_PAGE, setSuppliersPage, 'مورد')}
          </div>
        ) : (
          /* Detailed Table View (All Screen Sizes with Smooth Horizontal Scroll) */
          <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
            <div className="md:hidden px-3.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200/70 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between">
              <span>جدول الموردين ({filteredSuppliers.length})</span>
              <span>اسحب أفقياً لعرض باقي الأعمدة ↔</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-right border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-xs font-black border-b border-slate-200 dark:border-slate-800">
                      <th className="py-4 px-4 w-12 text-center">#</th>
                      <th className="py-4 px-4 min-w-[190px]">المورد والهاتف</th>
                      <th className="py-4 px-4 text-center min-w-[90px]">العمليات</th>
                      <th className="py-4 px-4 text-blue-700 dark:text-blue-300 min-w-[140px]">إجمالي التوريد/الشحن</th>
                      <th className="py-4 px-4 text-emerald-700 dark:text-emerald-300 min-w-[130px]">المسدد للمورد</th>
                      <th className="py-4 px-4 min-w-[160px]">الحالة وصافي الرصيد</th>
                      <th className="py-4 px-4 min-w-[155px]">آخر العمليات</th>
                      <th className="py-4 px-4 text-center min-w-[230px]">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedSuppliers.map((sup, idx) => (
                      <tr key={sup.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-4 px-4 text-center font-mono text-xs text-slate-400">{(safeSuppliersPage - 1) * SUPPLIERS_PER_PAGE + idx + 1}</td>
                        <td className="py-4 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                              {sup.name?.charAt(0) || 'م'}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onOpenSupplierDetails?.(sup.id)}
                                  className="font-black text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 text-sm truncate text-right transition-colors"
                                  title="عرض صفحة تفاصيل المورد واليوميات"
                                >
                                  {sup.name}
                                </button>
                                {canPurchasesAndSuppliers && (
                                  <DailyShiftButton
                                    entity={sup}
                                    labelPrefix="يومية المورد"
                                    onToggle={handleToggleSupplierDailyShift}
                                  />
                                )}
                              </div>
                              {(sup.phone || sup.whatsappPhone) && (
                                <span className="text-[11px] font-mono text-slate-400 block" dir="ltr">
                                  {formatPhone(sup.phone || sup.whatsappPhone)}
                                </span>
                              )}
                              {(() => {
                                const rateText = formatCommissionBadgeText(sup.defaultCommissionMode, sup.defaultCommissionFactor);
                                return rateText ? (
                                  <span className="inline-flex items-center mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-black font-mono bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800" dir="ltr">
                                    {rateText}
                                  </span>
                                ) : null;
                              })()}
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-4 text-center font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                          {sup.transfersCount} عملية
                        </td>
                        <td className="py-4 px-4 font-mono text-base font-black text-blue-700 dark:text-blue-300" dir="ltr">
                          {formatCurrency(sup.totalTransferred)}
                        </td>
                        <td className="py-4 px-4 font-mono text-base font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                          {formatCurrency(sup.totalPaid)}
                        </td>
                        <td className="py-4 px-4">
                          {sup.netBalance < 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-mono text-xs font-black" dir="ltr">
                              مدين ({formatCurrency(Math.abs(sup.netBalance))})
                            </span>
                          ) : sup.netBalance > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-mono text-xs font-black" dir="ltr">
                              دائن ({formatCurrency(sup.netBalance)})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 text-xs font-black">
                              خالص (0 ج.م)
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          {renderLatestOpsPopover(sup)}
                        </td>
                        <td className="py-4 px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openChargeModal(sup)}
                              className="btn-interactive px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black flex items-center gap-1"
                              title="شحن لعميل باسم المورد"
                            >
                              <Send className="w-3.5 h-3.5 rotate-180" />
                              <span>شحن</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openPaySupplierModal(sup)}
                              className={`btn-interactive px-2.5 py-1.5 rounded-xl text-white text-xs font-black ${
                                sup.netBalance < 0
                                  ? 'bg-rose-600 hover:bg-rose-700'
                                  : 'bg-emerald-600 hover:bg-emerald-700'
                              }`}
                              title={sup.netBalance < 0 ? 'تحصيل من المورد' : 'سداد للمورد'}
                            >
                              {sup.netBalance < 0 ? 'تحصيل' : 'سداد'}
                            </button>
                            {onOpenSupplierDetails && (
                              <button
                                type="button"
                                onClick={() => onOpenSupplierDetails(sup.id)}
                                className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                                title="تفاصيل المورد واليوميات"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setArchiveModalSupplierId(sup.id);
                                setArchiveModalTab('all');
                              }}
                              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300"
                              title="الأرشيف"
                            >
                              <Archive className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenWhatsApp(sup)}
                              className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                              title="واتساب"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditSupplierModal(sup)}
                              className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              title="تعديل"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSupplierClick(sup)}
                              className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
          </div>
          {renderPaginationBar(safeSuppliersPage, totalSuppliersPages, filteredSuppliers.length, SUPPLIERS_PER_PAGE, setSuppliersPage, 'مورد')}
          </div>
        );
      })()}

      {/* TAB 2: Unified Archive of Supplier Transfers */}
      {activeSubTab === 'archive' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Archive className="w-4 h-4 text-blue-600" />
              <span>سجل وأرشيف عمليات الشحن المتممة باسم الموردين</span>
            </h3>

            <select
              value={archiveSupplierFilter}
              onChange={(e) => setArchiveSupplierFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white"
            >
              <option value="all">جميع الموردين ({suppliersWithStats.length})</option>
              {suppliersWithStats.map(s => (
                <option key={s.id} value={s.id}>{s.name} ({s.transfersCount})</option>
              ))}
            </select>
          </div>

          {allSupplierTransfers.length === 0 ? (
            <div className="p-10 text-center text-xs sm:text-sm text-slate-400">
              لا توجد عمليات تحويل مسجلة في الأرشيف حتى الآن.
            </div>
          ) : (
            <div>
              {/* Mobile Unified Archive Cards (< md) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedArchiveTransfers.map((tr) => (
                  <div key={tr.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-black text-sm text-slate-900 dark:text-white truncate">
                            {tr.recipientName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                            من {tr.supplierName}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                          {tr.recipientPhone && (
                            <span className="font-mono" dir="ltr">{formatPhone(tr.recipientPhone)}</span>
                          )}
                          <span>•</span>
                          <span>{tr.dateOnly} • {tr.time}</span>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <span className="font-mono font-black text-sm text-slate-900 dark:text-white block" dir="ltr">
                          {formatCurrency(tr.amount)}
                        </span>
                        <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-black ${
                          tr.paymentStatus === 'paid'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        }`}>
                          {tr.paymentStatus === 'paid' ? 'مدفوع للمورد' : 'آجل للمورد'}
                        </span>
                      </div>
                    </div>

                    {tr.clientAmount != null && Math.abs(tr.clientAmount - tr.amount) >= 0.01 && (
                      <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-1.5 rounded-xl">
                        للعميل: {formatCurrency(tr.clientAmount)} (ربح {tr.shopProfit >= 0 ? `+${formatCurrency(tr.shopProfit)}` : formatCurrency(tr.shopProfit)})
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-0.5">
                      <span className="font-mono truncate">{tr.transactionCode}</span>
                      <button
                        type="button"
                        onClick={() => deleteSupplierTransfer(tr.supplierId, tr.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف السجل"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Archive Table (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 font-bold border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">المورد</th>
                      <th className="py-3 px-4">العميل المستلم</th>
                      <th className="py-3 px-4">رقم المحفظة</th>
                      <th className="py-3 px-4">المبلغ</th>
                      <th className="py-3 px-4">الحالة للمورد</th>
                      <th className="py-3 px-4">الكود والوقت</th>
                      <th className="py-3 px-4">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedArchiveTransfers.map((tr) => (
                      <tr key={tr.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3 px-4 font-black text-blue-600 dark:text-blue-400">{tr.supplierName}</td>
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>{tr.recipientName}</span>
                            {tr.supplierName && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                محوّل من {tr.supplierName}
                              </span>
                            )}
                          </div>
                          {tr.notes && <span className="block text-[10px] text-slate-400 font-normal">{tr.notes}</span>}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                          {tr.recipientPhone ? formatPhone(tr.recipientPhone) : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono font-black text-slate-900 dark:text-white">
                          <div>{formatCurrency(tr.amount)}</div>
                          {tr.clientAmount != null && Math.abs(tr.clientAmount - tr.amount) >= 0.01 && (
                            <span className="block text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              للعميل: {formatCurrency(tr.clientAmount)} (ربح {tr.shopProfit >= 0 ? `+${formatCurrency(tr.shopProfit)}` : formatCurrency(tr.shopProfit)})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            tr.paymentStatus === 'paid'
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                          }`}>
                            {tr.paymentStatus === 'paid' ? 'مدفوع للمورد' : 'آجل للمورد'}
                          </span>
                          {tr.paymentStatus === 'paid' && tr.supplierPayMethod && (
                            <span className="block text-[10px] text-slate-500 mt-0.5 font-bold">
                              {getPaymentMethodLabel(tr.supplierPayMethod)}
                              {tr.supplierPaidAmount != null && Math.abs(tr.supplierPaidAmount - tr.amount) >= 0.01
                                ? ` (${formatCurrency(tr.supplierPaidAmount)})`
                                : ''}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          <span className="font-mono font-bold block">{tr.transactionCode}</span>
                          <span className="text-[10px]">{tr.dateOnly} • {tr.time}</span>
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => deleteSupplierTransfer(tr.supplierId, tr.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="حذف السجل"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {allSupplierTransfers.length > ARCHIVE_ITEMS_PER_PAGE && (
                <div className="p-3 border-t border-slate-200 dark:border-slate-800">
                  {renderPaginationBar(safeArchivePage, totalArchivePages, allSupplierTransfers.length, ARCHIVE_ITEMS_PER_PAGE, setArchivePage, 'عملية')}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: Add / Edit Supplier (Dialog: popup on laptop, sheet on mobile) */}
      {shouldRenderSupplierModal && (
        <dialog
          ref={supplierDialogRef}
          onClick={(e) => e.target === supplierDialogRef.current && setShowSupplierModal(false)}
          className="fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto z-50 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
        >
          <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-500/20 text-blue-400">
                <Truck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black">
                  {editingSupplier ? 'تعديل بيانات المورد' : 'إضافة مورد جديد'}
                </h3>
                <p className="text-[11px] text-slate-400">يستخدم لإدارة عمليات الشحن وكشوف الحساب عبر واتساب</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSupplierModal(false)}
              className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSaveSupplier} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                اسم المورد / الشركة *
              </label>
              <input
                type="text"
                required
                autoFocus
                placeholder="مثال: شركة النور لتوزيع الرصيد"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                رقم الهاتف / المحفظة
              </label>
              <input
                type="tel"
                maxLength={11}
                dir="ltr"
                placeholder="010XXXXXXXX"
                value={supPhone}
                onChange={(e) => setSupPhone(cleanEgyptianPhone(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>رقم الواتساب لكشف الحساب (اختياري)</span>
              </label>
              <input
                type="tel"
                maxLength={11}
                dir="ltr"
                placeholder="لو ترك فارغاً يعتمد رقم الهاتف أعلاه"
                value={supWhatsapp}
                onChange={(e) => setSupWhatsapp(cleanEgyptianPhone(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                ملاحظات (اختياري)
              </label>
              <input
                type="text"
                placeholder="مثال: مورد جملة، اتفاق عمولة خاصة..."
                value={supNotes}
                onChange={(e) => setSupNotes(e.target.value)}
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <ClientCommissionControl
              compact={false}
              allowNone
              title="نسبة تعامل المورد الافتراضية (اختياري):"
              commission={supDefaultCommission}
              summaryLabel="للمورد"
            />

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowSupplierModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-500"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="btn-interactive px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-black shadow-md"
              >
                {editingSupplier ? 'حفظ التعديلات' : 'إضافة المورد'}
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* MODAL 2: Charge Client in Supplier's Name */}
      {shouldRenderChargeModal && (
        <dialog
          ref={chargeDialogRef}
          onClick={(e) => e.target === chargeDialogRef.current && setShowChargeModal(false)}
          className="fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto z-50 w-full sm:max-w-xl bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
        >
          <div className="p-5 bg-gradient-to-r from-blue-600 to-blue-700 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-white/15">
                <Send className="w-5 h-5 rotate-180" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black">شحن رصيد لعميل باسم المورد</h3>
                <p className="text-[11px] text-blue-100">تسجيل تحويل متمم من المورد مباشرة لعميل وتوثيقه في الأرشيف</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowChargeModal(false)}
              className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmitCharge} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
            {/* Select Supplier (Searchable) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                المورد المنفذ للشحن *
              </label>
              <SearchableSupplierSelect
                suppliers={suppliers}
                selectedSupplierId={chargeSupplierId}
                onSelectSupplier={applyChargeSupplier}
              />
            </div>

            {/* Recipient Mode */}
            <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800 dark:text-slate-200">العميل المستلم للشحن:</span>
                <div className="inline-flex bg-white dark:bg-slate-900 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setChargeRecipientMode('client')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all ${
                      chargeRecipientMode === 'client' ? 'bg-blue-600 text-white' : 'text-slate-500'
                    }`}
                  >
                    عميل مسجل ({clients.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setChargeRecipientMode('manual')}
                    className={`px-3 py-1 rounded-lg text-[11px] font-black transition-all ${
                      chargeRecipientMode === 'manual' ? 'bg-blue-600 text-white' : 'text-slate-500'
                    }`}
                  >
                    إدخال يدوي
                  </button>
                </div>
              </div>

              {chargeRecipientMode === 'client' ? (
                clients.length === 0 ? (
                  <p className="text-xs text-amber-600 font-bold">لا يوجد عملاء مسجلين بعد، استخدم الإدخال اليدوي.</p>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      placeholder="ابحث باسم العميل أو رقم محفظته..."
                      value={chargeClientSearch}
                      onChange={(e) => setChargeClientSearch(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={chargeClientId}
                        onChange={(e) => handleSelectChargeClient(e.target.value)}
                        className="px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                      >
                        {filteredChargeClients.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>

                      <select
                        value={chargeWalletId}
                        onChange={(e) => setChargeWalletId(e.target.value)}
                        className="px-3 py-2 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                      >
                        {filteredChargeWallets.length === 0 ? (
                          <option value="">بدون محفظة مسجلة</option>
                        ) : (
                          filteredChargeWallets.map(w => (
                            <option key={w.id} value={w.id}>{w.phoneNumber} ({w.label})</option>
                          ))
                        )}
                      </select>
                    </div>

                    {selectedChargeClient && (
                      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700 space-y-2">
                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                          <span className="text-[11px] font-black text-blue-800 dark:text-blue-200">
                            ✓ يُقيد تلقائياً في حساب العميل ({selectedChargeClient.name}) لصاحب المحل مع توضيح أن التحويل من المورد
                          </span>
                        </div>

                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setClientPaymentType('immediate')}
                              className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-black ${
                                clientPaymentType === 'immediate'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              العميل يسد في وقتها (فوري)
                            </button>
                            <button
                              type="button"
                              onClick={() => setClientPaymentType('deferred')}
                              className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-black ${
                                clientPaymentType === 'deferred'
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              آجل على العميل (مدين)
                            </button>
                          </div>

                          {clientPaymentType === 'immediate' && (
                              <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/50 space-y-2">
                                <span className="block text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                                  وسيلة تحصيل المبلغ من العميل:
                                </span>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                                  {[
                                    { key: 'cash', label: 'كاش الدرج' },
                                    { key: 'vodafone_cash', label: 'فودافون كاش' },
                                    { key: 'instapay', label: 'إنستاباي' },
                                    { key: 'bank', label: 'تحويل بنكي' }
                                  ].map(({ key, label }) => (
                                    <button
                                      key={key}
                                      type="button"
                                      onClick={() => setClientImmediateMethod(key)}
                                      className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold transition-all ${
                                        clientImmediateMethod === key
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>

                                <InstantMasterPicker
                                  paymentMethod={clientImmediateMethod}
                                  onSelectMethod={(key, defaultId) => {
                                    setClientImmediateMethod(key);
                                    if (defaultId) setClientInstantAccountId(defaultId);
                                  }}
                                  selectedAccountId={clientInstantAccountId}
                                  onSelectAccountId={setClientInstantAccountId}
                                  accounts={instantBalanceAccounts}
                                />

                                {clientImmediateMethod === 'vodafone_cash' && shopWallets.length > 0 && (
                                  <select
                                    value={clientShopWalletId}
                                    onChange={(e) => setClientShopWalletId(e.target.value)}
                                    className="w-full px-2.5 py-1.5 text-[11px] font-bold bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-lg"
                                  >
                                    {shopWallets.map(w => (
                                      <option key={w.id} value={w.id}>
                                        {w.label} ({w.phoneNumber})
                                      </option>
                                    ))}
                                  </select>
                                )}

                                {clientImmediateMethod === 'instapay' && instapayAccounts.length > 0 && (
                                  <select
                                    value={clientInstapayAccountId}
                                    onChange={(e) => setClientInstapayAccountId(e.target.value)}
                                    className="w-full px-2.5 py-1.5 text-[11px] font-bold bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-lg"
                                  >
                                    {instapayAccounts.map(a => (
                                      <option key={a.id} value={a.id}>
                                        {a.accountName} ({a.ipaAddress || a.phoneNumber || 'IPA'})
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            )}
                          </div>
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required={!manualMatchedClient}
                      placeholder="اسم العميل المستلم *"
                      value={chargeManualName}
                      onChange={(e) => setChargeManualName(e.target.value)}
                      className="px-3 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                    />
                    <input
                      type="tel"
                      maxLength={11}
                      dir="ltr"
                      placeholder="رقم المحفظة 010XXXXXXXX"
                      value={chargeManualPhone}
                      onChange={(e) => setChargeManualPhone(cleanEgyptianPhone(e.target.value))}
                      className="px-3 py-2 text-xs font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                    />
                  </div>
                  {manualMatchedClient ? (
                    <div className="p-2.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                      <span className="text-xs font-bold text-blue-900 dark:text-blue-200">
                        ✓ مسجّل للعميل ({manualMatchedClient.client.name}) — سيُقيّد تلقائياً كـ ({clientPaymentType === 'deferred' ? 'مدين لصاحب المحل' : 'سداد فوري'})
                      </span>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={createClientIfMissing}
                          onChange={(e) => setCreateClientIfMissing(e.target.checked)}
                          className="w-4 h-4 rounded accent-blue-600"
                        />
                        <span>إضافة هذا العميل تلقائياً في دليل العملاء وتسجيله كمدين للمحل</span>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Amount & Code */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  مبلغ الشحن (ج.م) *
                </label>
                <NumericInput
                  required
                  placeholder="مثال: 5000"
                  value={chargeAmount}
                  onChange={(e) => setChargeAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base font-black font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  كود العملية / المرجع
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={chargeCode}
                  onChange={(e) => setChargeCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {/* Dual Supplier & Client Ratios Section */}
            <SupplierClientCommissionPanel
              baseAmount={Number(chargeAmount) || 0}
              supplierCommission={chargeSupplierCommission}
              clientCommission={chargeClientCommission}
            />

            {/* Supplier Payment Status */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                حالة الحساب مع المورد
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setChargePaymentStatus('deferred')}
                  className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 ${
                    chargePaymentStatus === 'deferred'
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>آجل للمورد (مستحق علينا)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChargePaymentStatus('paid');
                    if (supplierPayAmount === '' && Number(chargeAmount) > 0) {
                      const eff = calculateMultiplierCommission(
                        Number(chargeAmount) || 0,
                        chargeSupplierCommission.mode,
                        chargeSupplierCommission.factor
                      ).finalAmount;
                      setSupplierPayAmount(String(eff));
                    }
                  }}
                  className={`py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 ${
                    chargePaymentStatus === 'paid'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>مدفوع للمورد في وقته</span>
                </button>
              </div>

              {chargePaymentStatus === 'paid' && (() => {
                const effChargeAmt = calculateMultiplierCommission(
                  Number(chargeAmount) || 0,
                  chargeSupplierCommission.mode,
                  chargeSupplierCommission.factor
                ).finalAmount;
                const rawSupPay = supplierPayAmount !== '' ? (Number(supplierPayAmount) || 0) : effChargeAmt;
                const supPayFinal = calculateMultiplierCommission(
                  rawSupPay,
                  supplierPayCommissionMode,
                  supplierPayCommissionFactor
                ).finalAmount;
                const selectedSupWallet = supplierPayMethod === 'vodafone_cash'
                  ? shopWallets.find(w => w.id === supplierPayWalletId)
                  : null;
                const supWalletStats = selectedSupWallet
                  ? calculateWalletStats({ ...selectedSupWallet, isShopWallet: true }, transactions)
                  : null;
                const supProviderLabel = supplierPayMethod === 'fawry'
                  ? 'فوري'
                  : supplierPayMethod === 'obay'
                  ? 'أوباي'
                  : supplierPayMethod === 'masary'
                  ? 'مصاري'
                  : '';

                return (
                  <div className="p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 space-y-3 animate-fadeIn">
                    {/* 1. Custom Amount Transferred to Supplier */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                          المبلغ المحوّل للمورد (ج.م)
                        </label>
                        {effChargeAmt > 0 && (
                          <button
                            type="button"
                            onClick={() => setSupplierPayAmount(String(effChargeAmt))}
                            className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 hover:underline"
                          >
                            نفس مبلغ الشحن ({formatCurrency(effChargeAmt)})
                          </button>
                        )}
                      </div>
                      <NumericInput
                        value={supplierPayAmount}
                        onChange={(e) => setSupplierPayAmount(e.target.value)}
                        placeholder={effChargeAmt > 0 ? `افتراضي: ${effChargeAmt}` : 'أدخل المبلغ المحوّل للمورد...'}
                        className="w-full px-3 py-2 text-sm font-black font-mono bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-xl text-slate-900 dark:text-white"
                      />
                    </div>

                    {/* 2. Optional Commission on Supplier Transfer */}
                    <ClientCommissionControl
                      compact={false}
                      allowNone
                      baseAmount={rawSupPay}
                      mode={supplierPayCommissionMode}
                      factor={supplierPayCommissionFactor}
                      onSelectMode={(nextMode) => {
                        setSupplierPayCommissionMode(nextMode);
                        if (nextMode !== 'none') {
                          setSupplierPayCommissionFactor(prev => toggleCommissionFactor(prev, nextMode));
                        }
                      }}
                      onChangeFactor={(val) => {
                        setSupplierPayCommissionFactor(val);
                        const n = Number(val);
                        if (!val || isNaN(n) || n <= 0 || n === 1) {
                          setSupplierPayCommissionMode('none');
                        } else if (n >= 0.5) {
                          setSupplierPayCommissionMode(n < 1 ? 'deduct' : 'add');
                        } else if (supplierPayCommissionMode === 'none') {
                          setSupplierPayCommissionMode('deduct');
                        }
                      }}
                      summaryLabel="المخصوم للمورد"
                    />

                    {/* 3. All 7 Payment Methods */}
                    <div className="space-y-2">
                      <span className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        اختر طريقة الدفع للمورد (7 وسائل):
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {[
                          {
                            key: 'cash',
                            label: 'كاش الدرج',
                            bal: treasury?.drawerCash || 0,
                            activeCls: 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          },
                          {
                            key: 'vodafone_cash',
                            label: 'فودافون كاش',
                            bal: treasury?.vodafoneCash || 0,
                            activeCls: 'bg-rose-600 text-white border-rose-600 shadow-xs'
                          },
                          {
                            key: 'instapay',
                            label: 'إنستاباي',
                            bal: treasury?.instapay || 0,
                            activeCls: 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          },
                          {
                            key: 'bank',
                            label: 'تحويل بنكي',
                            bal: treasury?.bankAccounts || 0,
                            activeCls: 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          }
                        ].map(({ key, label, bal, activeCls }) => {
                          const isAct = supplierPayMethod === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setSupplierPayMethod(key)}
                              className={`p-2 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-0.5 ${
                                isAct
                                  ? activeCls
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              <span className="text-[11px] font-bold">{label}</span>
                              <span className={`text-[10px] font-mono font-bold ${isAct ? 'text-white/90' : 'text-slate-400'}`}>
                                {formatCurrency(bal)}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <InstantMasterPicker
                        paymentMethod={supplierPayMethod}
                        onSelectMethod={(key, defaultId) => {
                          setSupplierPayMethod(key);
                          if (defaultId) setSupplierPayInstantAccountId(defaultId);
                        }}
                        selectedAccountId={supplierPayInstantAccountId}
                        onSelectAccountId={setSupplierPayInstantAccountId}
                        accounts={instantBalanceAccounts}
                        selectLabel={`رقم ${supProviderLabel} الماستر المحوّل منه:`}
                      />
                    </div>

                    {/* 4A. Shop Vodafone Cash Line Selector */}
                    {supplierPayMethod === 'vodafone_cash' && (
                      <div className="p-2.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 space-y-1.5">
                        <label className="block text-[11px] font-bold text-rose-900 dark:text-rose-200">
                          اختر خط فودافون كاش المحوّل منه ({shopWallets.length} خط):
                        </label>
                        {shopWallets.length === 0 ? (
                          <p className="text-[11px] font-bold text-rose-600">لا توجد خطوط محل مضافة بعد.</p>
                        ) : (
                          <>
                            <select
                              value={supplierPayWalletId}
                              onChange={(e) => setSupplierPayWalletId(e.target.value)}
                              className="w-full px-2.5 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-xl text-slate-900 dark:text-white"
                            >
                              {shopWallets.map(w => {
                                const wStats = calculateWalletStats({ ...w, isShopWallet: true }, transactions);
                                return (
                                  <option key={w.id} value={w.id}>
                                    {w.label} ({formatPhoneLtr(w.phoneNumber)}) — رصيد: {formatCurrency(w.balance || 0)} | متاح اليوم: {formatCurrency(wStats.remainingDailyTransfer)}
                                  </option>
                                );
                              })}
                            </select>
                            {selectedSupWallet && supPayFinal > (Number(selectedSupWallet.balance) || 0) && (
                              <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                                رصيد الخط ({formatCurrency(selectedSupWallet.balance || 0)}) أقل من المبلغ المطلوب ({formatCurrency(supPayFinal)}).
                              </p>
                            )}
                            {supWalletStats && supPayFinal > supWalletStats.remainingDailyTransfer && (
                              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                                تنبيه: المبلغ يتجاوز الحد اليومي المتاح للخط ({formatCurrency(supWalletStats.remainingDailyTransfer)}).
                              </p>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {/* 4B. InstaPay Account Selector */}
                    {supplierPayMethod === 'instapay' && (
                      <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 space-y-1.5">
                        <label className="block text-[11px] font-bold text-blue-900 dark:text-blue-200">
                          اختر حساب إنستاباي المحوّل منه ({instapayAccounts.length} حساب):
                        </label>
                        {instapayAccounts.length === 0 ? (
                          <p className="text-[11px] font-bold text-amber-700">سيتم الخصم من إجمالي إنستاباي ({formatCurrency(treasury?.instapay || 0)}).</p>
                        ) : (
                          <select
                            value={supplierPayInstapayAccountId}
                            onChange={(e) => setSupplierPayInstapayAccountId(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs font-bold bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl text-slate-900 dark:text-white"
                          >
                            {instapayAccounts.map(a => (
                              <option key={a.id} value={a.id}>
                                {a.accountName} ({a.handle || a.ipaAddress || a.phoneNumber || 'IPA'}) — رصيد: {formatCurrency(a.balance || 0)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                ملاحظات (اختياري)
              </label>
              <input
                type="text"
                placeholder="مثال: تحويل فوري للعميل..."
                value={chargeNotes}
                onChange={(e) => setChargeNotes(e.target.value)}
                className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowChargeModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-500"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="btn-interactive px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-black shadow-md"
              >
                تأكيد الشحن والأرشفة
              </button>
            </div>
          </form>
        </dialog>
      )}

      {/* MODAL 3: Record Payment to Supplier */}
      {shouldRenderPayModal && paySupplier && (() => {
        const payAmt = Number(payAmount) || 0;
        const isInstant = isInstantMethodKey(payMethod);
        const payCommCalc = payMethod === 'vodafone_cash'
          ? calculateMultiplierCommission(payAmt, payCommission.mode, payCommission.factor)
          : { finalAmount: payAmt, commissionAmount: 0, effectiveMode: 'none' };
        const effectiveAmt = payMethod === 'vodafone_cash' && payCommission.mode !== 'none'
          ? payCommCalc.finalAmount
          : payAmt;
        const isCrossEntity = payDestination !== 'shop';
        const isPayToClient = payDestination === 'client';
        const isPayToOtherSupplier = payDestination === 'supplier';
        const isMissingInstant = !isCrossEntity && isInstant && getMasterAccountsForProvider(instantBalanceAccounts, payMethod).length > 0 && !paySelectedInstantAccountId;
        const isMissingCrossTarget =
          (isPayToClient && !payToClientId) ||
          (isPayToOtherSupplier && !payToSupplierId);
        const isDisabled = payAmt <= 0 || isMissingInstant || isMissingCrossTarget;
        return (
          <dialog
            ref={payDialogRef}
            onClick={(e) => e.target === payDialogRef.current && setShowPayModal(false)}
            className="fixed inset-x-0 bottom-0 sm:inset-0 sm:m-auto z-50 w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-0 border border-slate-200 dark:border-slate-800 shadow-2xl backdrop:bg-slate-950/60 overflow-hidden"
          >
            <div className="flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className={`p-5 bg-gradient-to-r text-white flex items-center justify-between shrink-0 ${
                (paySupplier.netBalance || 0) < 0
                  ? 'from-emerald-600 to-emerald-700'
                  : (paySupplier.netBalance || 0) > 0
                  ? 'from-rose-600 to-rose-700'
                  : 'from-blue-600 to-blue-700'
              }`}>
                <div>
                  <h3 className="text-base font-black">
                    {(paySupplier.netBalance || 0) < 0
                      ? `تحصيل رصيد من المورد: ${paySupplier.name}`
                      : `تسجيل سداد للمورد: ${paySupplier.name}`}
                  </h3>
                  <p className={`text-xs mt-0.5 ${
                    (paySupplier.netBalance || 0) < 0 ? 'text-emerald-100' : (paySupplier.netBalance || 0) > 0 ? 'text-rose-100' : 'text-blue-100'
                  }`}>
                    {(paySupplier.netBalance || 0) < 0 ? 'المستحق لنا عند المورد: ' : 'المستحق للمورد حالياً: '}
                    <strong className="font-mono">{formatCurrency(Math.abs(paySupplier.netBalance || 0))}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPayModal(false)}
                  className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Form */}
              <form onSubmit={handleSubmitPaySupplier} className="p-5 space-y-4 overflow-y-auto">
                {/* Amount */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                      {(paySupplier.netBalance || 0) < 0 ? 'المبلغ المحصّل (ج.م) *' : 'المبلغ المسدد (ج.م) *'}
                    </label>
                    {paySupplier.netBalance !== 0 && (
                      <button type="button" onClick={() => setPayAmount(String(Math.abs(paySupplier.netBalance)))}
                        className={`text-[11px] font-black hover:underline ${
                          (paySupplier.netBalance || 0) < 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                        {(paySupplier.netBalance || 0) < 0 ? 'تحصيل كامل' : 'سداد كامل'} ({formatCurrency(Math.abs(paySupplier.netBalance))})
                      </button>
                    )}
                  </div>
                  <NumericInput
                    required autoFocus
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-lg font-black font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>

                {/* Destination Picker (Shop | Client | Other Supplier) */}
                <CrossEntityDestinationPicker
                  destination={payDestination}
                  onChangeDestination={(next) => {
                    setPayDestination(next);
                    if (next === 'shop') {
                      setPayToClientId('');
                      setPayToSupplierId('');
                    }
                  }}
                  title="جهة السداد / التحصيل"
                  shopLabel={(paySupplier.netBalance || 0) < 0 ? 'تحصيل للمحل' : 'سداد من المحل'}
                  clientLabel="المورد يسد لعميل"
                  supplierLabel="المورد يسد لمورد آخر"
                  clients={clients}
                  suppliers={suppliers}
                  excludeSupplierId={paySupplier?.id}
                  selectedClientId={payToClientId}
                  onSelectClientId={setPayToClientId}
                  selectedSupplierId={payToSupplierId}
                  onSelectSupplierId={setPayToSupplierId}
                  effectiveAmount={effectiveAmt}
                  clientBannerText="الفلوس مش هتدخل الخزينة: يُسجَّل للمورد أنه سدّ لعميل، ويصبح العميل مديناً بالمبلغ للمحل."
                  supplierBannerText="الفلوس مش هتدخل الخزينة: يُسجَّل تسديد من هذا المورد إلى المورد المختار تلقائياً."
                />

                {/* Payment Method Grid */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">طريقة السداد</label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      {
                        key: 'cash',
                        label: 'نقدي (كاش)',
                        Icon: Banknote,
                        activeClass: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-black ring-2 ring-emerald-500/20',
                      },
                      {
                        key: 'vodafone_cash',
                        label: 'فودافون كاش',
                        Icon: Smartphone,
                        activeClass: 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-black ring-2 ring-rose-500/20',
                      },
                      {
                        key: 'instapay',
                        label: 'إنستاباي',
                        Icon: CreditCard,
                        activeClass: 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black ring-2 ring-blue-500/20',
                      },
                      {
                        key: 'bank',
                        label: 'تحويل بنكي',
                        Icon: CreditCard,
                        activeClass: 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-black ring-2 ring-blue-500/20',
                      },
                    ].map(({ key, label, Icon, activeClass }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPayMethod(key)}
                        className={`p-2.5 rounded-xl border text-center transition-all ${
                          payMethod === key
                            ? activeClass
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-4 h-4 mx-auto mb-1" />
                        <span className="text-xs block font-bold">{label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Instant Balance Picker */}
                  <div className="mt-2 space-y-2.5">
                    <InstantMasterPicker
                      paymentMethod={payMethod}
                      onSelectMethod={(key, defaultId) => {
                        setPayMethod(key);
                        if (defaultId) setPaySelectedInstantAccountId(defaultId);
                      }}
                      selectedAccountId={paySelectedInstantAccountId}
                      onSelectAccountId={setPaySelectedInstantAccountId}
                      accounts={instantBalanceAccounts}
                      showMasterSelect={!isCrossEntity}
                      showBalances={!isCrossEntity}
                    />

                    {!isCrossEntity && payMethod === 'vodafone_cash' && shopWallets.length > 0 && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          اختر خط فودافون كاش المحل:
                        </label>
                        <select
                          value={payWalletId}
                          onChange={(e) => setPayWalletId(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        >
                          {shopWallets.map(w => (
                            <option key={w.id} value={w.id}>
                              {w.label || w.phoneNumber} — الرصيد: {formatCurrency(w.balance)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {!isCrossEntity && payMethod === 'instapay' && instapayAccounts.length > 0 && (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          اختر حساب إنستاباي:
                        </label>
                        <select
                          value={payInstapayId}
                          onChange={(e) => setPayInstapayId(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                        >
                          {instapayAccounts.map(acc => (
                            <option key={acc.id} value={acc.id}>
                              {acc.accountName} — الرصيد: {formatCurrency(acc.balance)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </div>

                {/* Commission (vodafone_cash only — unified multiplier style) */}
                {payMethod === 'vodafone_cash' && (
                  <ClientCommissionControl
                    compact={false}
                    allowNone
                    baseAmount={payAmt}
                    commission={payCommission}
                    summaryLabel="المسدد"
                  />
                )}

                {/* Notes */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">ملاحظات (اختياري)</label>
                  <input type="text" placeholder="مثال: تسوية حساب اليوم..."
                    value={payNotes} onChange={(e) => setPayNotes(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <button type="button" onClick={() => setShowPayModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-500">
                    إلغاء
                  </button>
                  <button type="submit" disabled={isDisabled}
                    className={`btn-interactive px-6 py-2.5 rounded-xl text-white text-xs sm:text-sm font-black shadow-md ${
                      isDisabled
                        ? 'bg-slate-400 opacity-50 cursor-not-allowed shadow-none'
                        : (paySupplier.netBalance || 0) < 0
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : (paySupplier.netBalance || 0) > 0
                        ? 'bg-rose-600 hover:bg-rose-700'
                        : 'bg-blue-600 hover:bg-blue-700'
                    }`}>
                    {isPayToClient
                      ? 'تأكيد التسديد للعميل'
                      : isPayToOtherSupplier
                      ? 'تأكيد التسديد للمورد الآخر'
                      : (paySupplier.netBalance || 0) < 0
                      ? 'تأكيد التحصيل'
                      : 'تأكيد السداد'}
                  </button>
                </div>
              </form>
            </div>
          </dialog>
        );
      })()}

      {/* MODAL 4: Per-Supplier Completed Transfers Archive & WhatsApp Statement (Always Right Sheet) */}
      {shouldRenderArchiveModal && activeArchiveSupplier && createPortal(
        <div
          data-modal-overlay="true"
          dir="rtl"
          className="fixed inset-0 z-[9999] overflow-hidden"
        >
          <div
            className={`fixed inset-0 bg-slate-950/65 backdrop-blur-xs transition-opacity ${
              closingArchiveModal ? 'animate-right-sheet-backdrop-out' : 'animate-right-sheet-backdrop'
            }`}
            onClick={() => setArchiveModalSupplierId(null)}
          />
          <div className={`fixed top-0 bottom-0 right-0 left-auto z-10 h-full max-h-dvh w-full max-w-full sm:max-w-3xl lg:max-w-5xl bg-white dark:bg-slate-900 rounded-none sm:rounded-l-3xl border-l border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col ${
            closingArchiveModal ? 'animate-right-sheet-out' : 'animate-right-sheet'
          }`}>
            {/* Modal Header */}
            <div className="p-5 bg-gradient-to-r from-blue-600 to-blue-700 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-black flex items-center gap-2">
                  <Archive className="w-5 h-5" />
                  <span>أرشيف عمليات المورد: {activeArchiveSupplier.name}</span>
                </h3>
                <p className="text-xs text-blue-100 mt-0.5">
                  سجل كامل بالعمليات المتممة والمدفوعات • {activeArchiveSupplier.transfersCount} عملية شحن
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArchiveModalSupplierId(null)}
                className="p-1.5 text-white/80 hover:text-white rounded-xl hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 p-3.5 sm:p-4 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] font-bold text-slate-400 block">إجمالي الشحنات</span>
                <span className="text-xs sm:text-sm font-black font-mono text-blue-600 dark:text-blue-400" dir="ltr">
                  {formatCurrency(activeArchiveSupplier.totalTransferred)}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <span className="text-[10px] font-bold text-slate-400 block">إجمالي المسدد</span>
                <span className="text-xs sm:text-sm font-black font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">
                  {formatCurrency(activeArchiveSupplier.totalPaid)}
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex sm:block items-center justify-between">
                <span className="text-[10px] font-bold text-slate-400 block">
                  {activeArchiveSupplier.netBalance < 0 ? 'مدين (لنا)' : activeArchiveSupplier.netBalance > 0 ? 'دائن (للمورد)' : 'الحساب خالص'}
                </span>
                <span className={`text-xs sm:text-sm font-black font-mono ${
                  activeArchiveSupplier.netBalance < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : activeArchiveSupplier.netBalance > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-blue-600 dark:text-blue-400'
                }`} dir="ltr">
                  {formatCurrency(Math.abs(activeArchiveSupplier.netBalance))}
                </span>
              </div>
            </div>

            {/* Filter & Sort Controls */}
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-0.5 rounded-xl">
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'transfers', label: `الشحنات (${activeArchiveSupplier.transfersCount})` },
                  { id: 'payments', label: `المدفوعات (${activeArchiveSupplier.payments.length})` }
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setArchiveModalTab(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                      archiveModalTab === t.id
                        ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setArchiveSortOrder(o => (o === 'asc' ? 'desc' : 'asc'))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{archiveSortOrder === 'desc' ? 'الأحدث أولاً' : 'الأقدم للأحدث'}</span>
              </button>
            </div>

            {/* Timeline List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {activeArchiveTimeline.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  لا توجد عمليات مسجلة لهذا المورد في هذا القسم.
                </div>
              ) : (
                activeArchiveTimeline.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                          item.kind === 'transfer'
                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                            : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        }`}>
                          {item.kind === 'transfer' ? 'شحن عميل' : 'دفعة سداد'}
                        </span>
                        <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          {item.kind === 'transfer' ? item.recipientName : 'سداد للمورد'}
                        </span>
                        {item.kind === 'payment' && item.paymentMethod && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                            {getPaymentMethodLabel(item.paymentMethod)}
                            {item.instantBalanceAccountLabel ? ` (${item.instantBalanceAccountLabel})` : ''}
                          </span>
                        )}
                        {item.recipientPhone && (
                          <span className="text-xs font-mono text-slate-500" dir="ltr">
                            {formatPhone(item.recipientPhone)}
                          </span>
                        )}
                        {item.transactionCode && (
                          <span className="text-[10px] font-mono text-slate-400">#{item.transactionCode}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <span>{item.dateOnly} • {item.time}</span>
                        {item.notes && <span>• {item.notes}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`text-sm sm:text-base font-black font-mono ${
                        item.kind === 'transfer' ? 'text-blue-600 dark:text-blue-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {item.kind === 'transfer' ? '+' : '-'}{formatCurrency(item.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          item.kind === 'transfer'
                            ? deleteSupplierTransfer(activeArchiveSupplier.id, item.id)
                            : deleteSupplierPayment(activeArchiveSupplier.id, item.id)
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Actions with WhatsApp Button */}
            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenWhatsApp(activeArchiveSupplier)}
                  className="btn-interactive flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>إرسال كشف الحساب عبر واتساب مباشرة</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyStatement(activeArchiveSupplier)}
                  className="btn-interactive flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                >
                  {copiedSupplierId === activeArchiveSupplier.id ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                  <span>نسخ الكشف</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setArchiveModalSupplierId(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
