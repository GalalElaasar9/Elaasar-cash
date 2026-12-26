import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useCash } from '../context/CashContext';
import { Popover, PopoverItem, PopoverSeparator } from '../design-system';
import {
  formatCurrency,
  formatNumber,
  formatPhone,
  formatTimeArabic,
  formatDateArabic,
  getEgyptianCarrier,
  resolveWalletCarrier,
  calculateWalletStats,
  getTodayString,
  getCurrentMonthKey,
  buildWhatsAppUrl,
  getPaymentMethodLabel,
  calculateMultiplierCommission,
  calculateClientCycleTotals,
  extractSupplierAttribution,
  isInstapayFundedRecord,
  getClientSupplierSummary,
  buildClientWhatsAppStatement,
  resolveArchiveRechargeAmounts,
  getTxRawRechargeAmount,
  matchesClientSearch,
  filterClientWalletsForQuery,
  normalizeClientTier,
  resolveClientWalletRechargeNavigation,
  getPaginationItems
} from '../utils/formatters';
import {
  resolveClientLedgerSnapshot,
  summarizeClientDebtSources,
  compareArchiveRecordsChronologically,
  findDuplicateClientPaymentTxIds,
  getArchiveRecordTimestamp,
  resolveArchiveRecordDisplayDate
} from '../utils/purchaseClientCredit';
import { getRerouteAuditText, formatCompactRerouteText, formatRerouteNotesText } from '../utils/rechargeReroute';
import ClientCommissionControl from './CommissionControl';
import SupplierAttributionBadges from './SupplierAttributionBadges';
import ClientWalletsCompactList from './ClientWalletsCompactList';
import ShiftOperationDateModal from './ShiftOperationDateModal';
import {
  Users,
  Search,
  Calculator,
  Percent,
  Download,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  ArrowDownToLine,
  Phone,
  Smartphone,
  Eye,
  Copy,
  Check,
  Calendar,
  X,
  Share2,
  TrendingUp,
  TrendingDown,
  AlertCircle,
  Wallet,
  Clock,
  Sparkles,
  Trash2,
  CheckCircle2,
  ArrowLeft,
  ArrowUpDown,
  Archive,
  History,
  Receipt,
  MessageCircle,
  Truck,
  Edit2,
  ArrowLeftRight,
  FileText,
  MoreVertical
} from 'lucide-react';

function ClientDebtBreakdownChip({
  debtBreakdown,
  paidAmount = 0,
  remainingDebt = 0,
  clientName = ''
}) {
  const [itemSearch, setItemSearch] = useState('');
  const invoiceRefs = useMemo(
    () => (Array.isArray(debtBreakdown?.invoiceRefs) ? debtBreakdown.invoiceRefs : []),
    [debtBreakdown?.invoiceRefs]
  );
  const otherRefs = useMemo(
    () => (Array.isArray(debtBreakdown?.otherRefs) ? debtBreakdown.otherRefs : []),
    [debtBreakdown?.otherRefs]
  );

  const q = itemSearch.trim().toLowerCase();
  const filteredInvoices = useMemo(() => {
    if (!q) return invoiceRefs;
    return invoiceRefs.filter(
      (r) =>
        (r.number || '').toLowerCase().includes(q) ||
        String(r.amount || '').includes(q)
    );
  }, [invoiceRefs, q]);

  const filteredOthers = useMemo(() => {
    if (!q) return otherRefs;
    return otherRefs.filter(
      (r) =>
        (r.label || '').toLowerCase().includes(q) ||
        String(r.amount || '').includes(q)
    );
  }, [otherRefs, q]);

  if (
    !debtBreakdown ||
    (!debtBreakdown.hasInvoices && !debtBreakdown.hasOtherDebt && !debtBreakdown.hasCarriedDebt)
  ) {
    return null;
  }

  const tags = [
    debtBreakdown.hasRecharges ? 'رصيد' : null,
    debtBreakdown.hasInvoices
      ? debtBreakdown.invoicesCount > 1
        ? `${debtBreakdown.invoicesCount} فواتير`
        : 'فاتورة'
      : null,
    debtBreakdown.hasOtherDebt
      ? debtBreakdown.otherCount > 1
        ? `${debtBreakdown.otherCount} محوّل`
        : 'محوّل'
      : null,
    debtBreakdown.hasCarriedDebt ? 'سابق' : null
  ].filter(Boolean);

  const compactTitle =
    tags.length === 1 && debtBreakdown.hasInvoices
      ? `تفاصيل الفواتير (${debtBreakdown.invoicesCount || 1})`
      : `تفصيل: ${tags.join(' • ')}`;

  const showSearchInput = invoiceRefs.length + otherRefs.length > 4;

  return (
    <Popover
      variant="menu"
      size="md"
      placement="bottom-start"
      className="p-3 w-80 max-w-[calc(100vw-2rem)] max-h-[min(75vh,26rem)] flex flex-col overflow-hidden"
      trigger={({ triggerProps, isOpen }) => (
        <button
          type="button"
          {...triggerProps}
          onClick={(e) => {
            e.stopPropagation();
            setItemSearch('');
            triggerProps.onClick?.(e);
          }}
          className={`btn-interactive inline-flex items-center gap-1.5 max-w-[210px] px-2 py-0.5 rounded-lg border text-[10px] font-black transition-colors whitespace-nowrap ${
            debtBreakdown.hasInvoices
              ? 'bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800'
              : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
          }`}
          title="اضغط لعرض تفصيل كامل لمصادر المديونية والسداد"
        >
          <Receipt className="w-3 h-3 shrink-0" />
          <span className="truncate">{compactTitle}</span>
          <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>
      )}
    >
      {() => (
        <div className="flex flex-col min-h-0 max-h-full space-y-2.5" dir="rtl" onClick={(e) => e.stopPropagation()}>
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs font-black shrink-0">
            <span className="truncate text-slate-800 dark:text-slate-100">
              تفصيل حساب {clientName || 'العميل'}
            </span>
            <span className="font-mono text-rose-700 dark:text-rose-300 whitespace-nowrap shrink-0" dir="ltr">
              {formatCurrency(remainingDebt)}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2 pr-0.5">
            <div className="space-y-1.5 text-[11px] font-bold">
            {debtBreakdown.hasRecharges && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800/60 text-blue-800 dark:text-blue-200">
                <span>أرصدة وشحنات</span>
                <span className="font-mono font-black whitespace-nowrap" dir="ltr">
                  {formatCurrency(debtBreakdown.rechargeDebt)}
                </span>
              </div>
            )}

            {debtBreakdown.hasInvoices && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/60 text-amber-800 dark:text-amber-200">
                <span>فواتير البيع ({debtBreakdown.invoicesCount || 1})</span>
                <span className="font-mono font-black whitespace-nowrap" dir="ltr">
                  {formatCurrency(debtBreakdown.invoicesDebt)}
                </span>
              </div>
            )}

            {debtBreakdown.hasOtherDebt && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                <span>ديون محوّلة ({debtBreakdown.otherCount || 1})</span>
                <span className="font-mono font-black whitespace-nowrap" dir="ltr">
                  {formatCurrency(debtBreakdown.otherDebt)}
                </span>
              </div>
            )}

            {debtBreakdown.hasCarriedDebt && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                <span>متبقي سابق</span>
                <span className="font-mono font-black whitespace-nowrap" dir="ltr">
                  {formatCurrency(debtBreakdown.carriedDebt)}
                </span>
              </div>
            )}

            {paidAmount > 0 && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300">
                <span>تم سداده (-)</span>
                <span className="font-mono font-black whitespace-nowrap" dir="ltr">
                  -{formatCurrency(paidAmount)}
                </span>
              </div>
            )}
          </div>

          {showSearchInput && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="ابحث برقم الفاتورة أو المصدر..."
                autoFocus
                className="w-full pr-8 pl-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
          )}

          {(filteredInvoices.length > 0 || filteredOthers.length > 0) && (
            <div className="max-h-48 overflow-y-auto overscroll-contain space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800 pr-0.5">
              {filteredInvoices.map((inv, idx) => (
                <div
                  key={inv.id || `inv-${idx}`}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/80 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-black text-slate-900 dark:text-white block truncate text-[11px]">
                      {inv.number || `فاتورة #${idx + 1}`}
                    </span>
                    {inv.date && (
                      <span className="text-[10px] font-bold text-slate-400 block">
                        {formatDateArabic(inv.date)}
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-black text-amber-700 dark:text-amber-300 shrink-0 whitespace-nowrap text-[11px]" dir="ltr">
                    {formatCurrency(inv.amount)}
                  </span>
                </div>
              ))}
              {filteredOthers.map((oth, idx) => (
                <div
                  key={oth.id || `oth-${idx}`}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/80 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-800 dark:text-slate-100 block truncate text-[11px]">
                      {oth.label}
                    </span>
                    {oth.date && (
                      <span className="text-[10px] font-bold text-slate-400 block">
                        {formatDateArabic(oth.date)}
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-black text-slate-700 dark:text-slate-200 shrink-0 whitespace-nowrap text-[11px]" dir="ltr">
                    {formatCurrency(oth.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      )}
    </Popover>
  );
}

export default function ClientAccountsView({ onNavigateToClients, onOpenClientDetails = null }) {
  const {
    clients,
    transactions,
    salesInvoices = [],
    updateClient,
    deleteTransaction,
    setActiveModal,
    setModalData,
    showToast,
    askConfirm,
    clientArchives,
    dismissedArchiveIds,
    deleteClientArchive,
    clearClientArchive,
    archiveClientCycle,
    shiftClientOperationDates,
    suppliers = [],
    treasury = {},
    instapayAccounts = [],
    instantBalanceAccounts = [],
    promptCancelClientRecharge,
    recordExistingSupplierTransferOnClient,
    hasPermission,
    isOwnerMode
  } = useCash();

  const canDelete = hasPermission ? hasPermission('allowDelete') : true;
  const canEdit = hasPermission ? hasPermission('allowEdit') : true;

  // Selected time range for activity display: 'all' (default: shows all open balances from yesterday & today) | 'month' | 'today'
  const [timeRange, setTimeRange] = useState('all');
  // Selected account type tab: 'مدين' (default) | 'دائن' | 'عادي' | 'أرشيف'
  const [accountTypeTab, setAccountTypeTab] = useState('مدين');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterActiveOnly, setFilterActiveOnly] = useState(false);
  const [selectedClientForStatement, setSelectedClientForStatement] = useState(null);
  const [statementModalTab, setStatementModalTab] = useState('steps'); // 'steps' (خطوات متسلسلة) | 'recharges' (شحنات) | 'payments' (مدفوعات)
  const [statementModalPage, setStatementModalPage] = useState(1);
  const [copiedClientId, setCopiedClientId] = useState(null);
  const [archiveSearchQuery, setArchiveSearchQuery] = useState('');
  const [archiveFilterType, setArchiveFilterType] = useState('all');
  const [selectedArchiveClient, setSelectedArchiveClient] = useState(null);
  const [archiveModalTab, setArchiveModalTab] = useState('steps'); // 'steps' | 'recharges' | 'payments'
  const [archivePage, setArchivePage] = useState(1);
  const [accountsPage, setAccountsPage] = useState(1);
  const [archiveDetailPage, setArchiveDetailPage] = useState(1);
  // Sort order inside client archive modal: 'desc' = الأحدث للأقدم (default), 'asc' = من الأقدم للأحدث
  const [archiveDetailSortOrder, setArchiveDetailSortOrder] = useState('desc');
  const [closingStatementSheet, setClosingStatementSheet] = useState(false);
  const [closingArchiveSheet, setClosingArchiveSheet] = useState(false);
  const [selectedArchiveRecordKeys, setSelectedArchiveRecordKeys] = useState([]);
  const [dateShiftModalState, setDateShiftModalState] = useState(null); // { records, clientName }
  const ITEMS_PER_PAGE = 10;

  const handleCloseStatementSheet = () => {
    if (closingStatementSheet) return;
    setClosingStatementSheet(true);
    setTimeout(() => {
      setSelectedClientForStatement(null);
      setClosingStatementSheet(false);
    }, 230);
  };

  const handleCloseArchiveSheet = () => {
    if (closingArchiveSheet) return;
    setClosingArchiveSheet(true);
    setTimeout(() => {
      setSelectedArchiveClient(null);
      setClosingArchiveSheet(false);
    }, 230);
  };

  // Reset pagination when search / filter changes
  useEffect(() => {
    setArchivePage(1);
  }, [archiveSearchQuery, archiveFilterType]);

  useEffect(() => {
    setAccountsPage(1);
  }, [searchQuery, filterActiveOnly, accountTypeTab]);

  useEffect(() => {
    setArchiveDetailPage(1);
    setSelectedArchiveRecordKeys([]);
  }, [selectedArchiveClient]);

  // Auto-switch accountTypeTab when a client's status changes from payment modal
  useEffect(() => {
    const handleClientTypeChanged = (e) => {
      if (e.detail?.resultingType) {
        setAccountTypeTab(e.detail.resultingType);
      }
    };
    window.addEventListener('elaasar_client_type_changed', handleClientTypeChanged);
    return () => window.removeEventListener('elaasar_client_type_changed', handleClientTypeChanged);
  }, []);

  const todayKey = getTodayString();
  const currentMonthKey = getCurrentMonthKey();

  // Compute live accounting metrics for every client
  const clientAccountsData = useMemo(() => {
    return clients.map(client => {
      const wallets = client.wallets || [];
      const walletIds = new Set(wallets.map(w => w.id));

      // 1. Classification, Cutoff Tracking & Unified Active Ledger Snapshot
      const ledger = resolveClientLedgerSnapshot(client, transactions, {
        defaultClientType: 'مدين',
        useLocalFallback: true
      });
      const clientType = ledger.clientType;
      const settledAt = ledger.settledAt;
      const settledTimestamp = ledger.settledTimestamp;
      const clientExcessDebt = ledger.excessDebt;
      const clientExcessDate = ledger.excessDebtDate;
      const clientExcessCredit = ledger.excessCredit;
      const clientExcessCreditDate = ledger.excessCreditDate;
      const hasExcessCredit = ledger.hasExcessCredit;
      const hasExcessDebt = ledger.hasExcessDebt;
      const effectiveCutoff = ledger.effectiveCutoff;
      const isTxInActiveCycle = ledger.isTxInActiveCycle;

      // 2. Wallets breakdown (only active recharges in current cycle after effectiveCutoff)
      const walletsBreakdown = wallets.map(wallet => {
        const walletRechargeTx = transactions.filter(t => 
          t.walletId === wallet.id && 
          (t.type === 'recharge' || t.type === 'limit_reset') &&
          isTxInActiveCycle(t)
        );

        const walletTodayRecharge = walletRechargeTx
          .filter(t => (t.dateOnly || t.date || '').startsWith(todayKey))
          .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

        const walletMonthRecharge = walletRechargeTx
          .filter(t => (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey)
          .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

        const walletAllRecharge = walletRechargeTx
          .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

        const walletTodayNet = walletRechargeTx
          .filter(t => (t.dateOnly || t.date || '').startsWith(todayKey))
          .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

        const walletMonthNet = walletRechargeTx
          .filter(t => (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey)
          .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

        const walletAllNet = walletRechargeTx
          .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

        const walletActiveAmount = timeRange === 'today'
          ? walletTodayRecharge
          : timeRange === 'month'
          ? walletMonthRecharge
          : walletAllRecharge;

        const walletActiveNetAmount = timeRange === 'today'
          ? walletTodayNet
          : timeRange === 'month'
          ? walletMonthNet
          : walletAllNet;

        const carrier = resolveWalletCarrier(wallet);
        const walletSupplierNames = Array.from(
          new Set(
            walletRechargeTx
              .map(t => extractSupplierAttribution(t)?.supplierName)
              .filter(Boolean)
          )
        );

        return {
          id: wallet.id,
          phoneNumber: wallet.phoneNumber,
          label: wallet.label,
          carrier,
          todayRecharges: walletTodayRecharge,
          monthRecharges: walletMonthRecharge,
          allRecharges: walletAllRecharge,
          amount: walletActiveAmount,
          netAmount: walletActiveNetAmount,
          supplierNames: walletSupplierNames
        };
      });

      // 3. Client-level sums (include any direct-client recharges recorded for this client)
      const directClientRecharges = transactions.filter(t =>
        !walletIds.has(t.walletId) &&
        !t.isShopWallet &&
        (t.customerId === client.id || t.clientId === client.id) &&
        (t.type === 'recharge' || t.type === 'limit_reset') &&
        isTxInActiveCycle(t)
      );
      const directTodayRecharges = directClientRecharges
        .filter(t => (t.dateOnly || t.date || '').startsWith(todayKey))
        .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);
      const directMonthRecharges = directClientRecharges
        .filter(t => (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey)
        .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);
      const directAllRecharges = directClientRecharges
        .reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

      const clientTodayRecharges = walletsBreakdown.reduce((sum, w) => sum + w.todayRecharges, 0) + directTodayRecharges;
      const clientMonthRecharges = walletsBreakdown.reduce((sum, w) => sum + w.monthRecharges, 0) + directMonthRecharges;
      const clientAllRecharges = walletsBreakdown.reduce((sum, w) => sum + w.allRecharges, 0) + directAllRecharges;

      const baseAmount = timeRange === 'today'
        ? clientTodayRecharges
        : timeRange === 'month'
        ? clientMonthRecharges
        : clientAllRecharges;

      // 4. Commission settings
      const commissionMode = ledger.commissionMode;
      const commissionPercent = ledger.commissionPercent;

      // Active ALL unsettled cycle transactions (ignores timeRange so previous days' unpaid debt NEVER disappears at midnight!)
      const clientAllActiveRechargesTx = ledger.activeRecharges;

      // Active transactions list for statement & active period
      const clientTxList = clientAllActiveRechargesTx.filter(t => {
        if (timeRange === 'today') {
          return (t.dateOnly || t.date || '').startsWith(todayKey);
        }
        if (timeRange === 'month') {
          return (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey;
        }
        return true;
      });

      const periodCycleTotals = calculateClientCycleTotals(clientTxList, commissionMode, commissionPercent, {
        clientWallets: wallets
      });
      const overallCycleTotals = ledger.totals;

      const effectivePeriodBase = periodCycleTotals.baseAmount;
      const finalAmount = periodCycleTotals.finalAmount;
      const commissionAmount = periodCycleTotals.commissionAmount;
      const effectiveMode = periodCycleTotals.effectiveMode;
      const hasOnlyPresetCommission = overallCycleTotals.hasOnlyPreset;
      const presetCommissionTx = overallCycleTotals.presetTx;

      // 5. Active Client Payments (only payments occurring after effectiveCutoff and not already settled immediately)
      const clientPayments = ledger.activePayments;

      const calcPaymentNet = (t) => t.isCreditorPayout ? -Number(t.amount) : Number(t.amount);

      const clientTodayPayments = clientPayments
        .filter(t => (t.dateOnly || t.date || '').startsWith(todayKey))
        .reduce((sum, t) => sum + calcPaymentNet(t), 0);

      const clientMonthPayments = clientPayments
        .filter(t => (t.dateOnly || t.date || '').slice(0, 7) === currentMonthKey)
        .reduce((sum, t) => sum + calcPaymentNet(t), 0);

      const clientAllPayments = ledger.paidNet;

      const paidAmount = timeRange === 'today'
        ? clientTodayPayments
        : timeRange === 'month'
        ? clientMonthPayments
        : clientAllPayments;

      const { supplierAttributions, unlinkedSupplierTransfers } = getClientSupplierSummary({
        client,
        transactions,
        suppliers,
        isTxInActiveCycle,
        settledTimestamp,
        dismissedArchiveIds
      });

      const rerouteAttributions = Array.from(
        new Set(
          clientAllActiveRechargesTx
            .map(t =>
              getRerouteAuditText(t, {
                treasuryHistory: treasury?.history,
                clientName: client.name
              })
            )
            .filter(Boolean)
        )
      );

      const overallFinalAmount = overallCycleTotals.finalAmount;
      const overallAllRawBase = overallCycleTotals.baseAmount;
      const overallPostRecharges = ledger.postRechargesAmt;
      const assignedDebtsSum = ledger.assignedDebtsSum;
      const debtBreakdown = summarizeClientDebtSources(ledger, salesInvoices, client.id);

      // 6. Balance & Status Resolution (ALWAYS computed on full cumulative active cycle, NOT truncated to today!)
      const remainingDebt = ledger.remainingDebt;
      const creditAmount = ledger.creditAmount;
      const isSettled = ledger.isSettled;
      const effectiveClientType = ledger.effectiveClientType;
      let activeFinalAmount = finalAmount;
      let isExcessDebtOnly = false;
      let effectiveBaseAmount = effectivePeriodBase;
      let effectiveCommissionAmount = commissionAmount;
      let effectiveFactorStr = commissionPercent;
      let effectiveModeResult = effectiveMode;
      let effectivePaidAmount = paidAmount;

      if (hasExcessDebt) {
        const initialDebt = Number((clientExcessDebt + overallPostRecharges + assignedDebtsSum).toFixed(2));
        activeFinalAmount = effectiveClientType === 'دائن' ? 0 : initialDebt;
        isExcessDebtOnly = true;
        effectiveBaseAmount = initialDebt;
        effectiveCommissionAmount = 0;
        effectiveFactorStr = '1';
        effectiveModeResult = 'none';
        effectivePaidAmount = ledger.paidNet;
      } else if (hasExcessCredit) {
        if (effectiveClientType === 'دائن') {
          activeFinalAmount = 0; // العميل الدائن لا يُطلب منه دين
          effectiveBaseAmount = 0;
        } else if (effectiveClientType === 'عادي') {
          activeFinalAmount = clientExcessCredit;
          effectiveBaseAmount = clientExcessCredit;
        } else {
          activeFinalAmount = remainingDebt;
          effectiveBaseAmount = remainingDebt;
        }
        effectiveCommissionAmount = 0;
        effectiveFactorStr = '1';
        effectiveModeResult = 'none';
        effectivePaidAmount = ledger.payoutSum;
      } else if (clientType === 'عادي') {
        if (clientAllRecharges === 0 && assignedDebtsSum === 0 && clientAllPayments === 0) {
          activeFinalAmount = 0;
        } else {
          const totalReq = Number((overallFinalAmount + assignedDebtsSum).toFixed(2));
          activeFinalAmount = timeRange === 'all' ? totalReq : (finalAmount > 0 ? finalAmount : totalReq);
          if (timeRange !== 'all' && baseAmount === 0 && (clientAllRecharges > 0 || assignedDebtsSum > 0)) {
            effectiveBaseAmount = overallAllRawBase + assignedDebtsSum;
            effectivePaidAmount = clientAllPayments;
            effectiveCommissionAmount = overallCycleTotals.commissionAmount;
          }
        }
      } else {
        // Standard مدين — debt from yesterday/earlier carries forward until actually paid!
        const totalReq = Number((overallFinalAmount + assignedDebtsSum).toFixed(2));
        activeFinalAmount = timeRange === 'all' ? totalReq : (finalAmount > 0 ? finalAmount : totalReq);
        if (timeRange !== 'all' && baseAmount === 0 && (clientAllRecharges > 0 || assignedDebtsSum > 0)) {
          effectiveBaseAmount = overallAllRawBase + assignedDebtsSum;
          effectivePaidAmount = clientAllPayments;
          effectiveCommissionAmount = overallCycleTotals.commissionAmount;
        }
      }

      return {
        client,
        clientType,
        effectiveClientType,
        settledAt,
        wallets: walletsBreakdown,
        todayRecharges: clientTodayRecharges,
        monthRecharges: clientMonthRecharges,
        allRecharges: overallAllRawBase,
        baseAmount: effectiveBaseAmount,
        commissionMode: effectiveModeResult,
        effectiveMode: effectiveModeResult,
        commissionPercent: effectiveFactorStr,
        commissionAmount: effectiveCommissionAmount,
        hasOnlyPresetCommission,
        presetCommissionTx,
        finalAmount: activeFinalAmount,
        grossRequired: activeFinalAmount,
        paidAmount: effectivePaidAmount,
        allPaidAmount: clientAllPayments,
        netBalance: isExcessDebtOnly ? remainingDebt : (finalAmount - paidAmount),
        remainingDebt,
        creditAmount,
        isSettled,
        isExcessDebtOnly,
        hasExcessDebt,
        hasExcessCredit,
        excessDebt: clientExcessDebt,
        excessCredit: clientExcessCredit,
        debtBreakdown,
        payments: clientPayments,
        allRechargesTx: clientAllActiveRechargesTx,
        excessDebtDate: clientExcessDate,
        currentDayKey: client?.dailyShift?.isActive ? client.dailyShift.businessDate : todayKey,
        transactionsCount: clientTxList.length,
        transactions: clientTxList,
        supplierAttributions,
        rerouteAttributions,
        unlinkedSupplierTransfers
      };
    });
  }, [clients, transactions, salesInvoices, suppliers, treasury?.history, dismissedArchiveIds, timeRange, todayKey, currentMonthKey]);

  // Pre-filtered client groups for counts and live stats
  const debtorClients = useMemo(() => {
    return clientAccountsData.filter(i => (i.effectiveClientType || i.clientType || 'مدين') === 'مدين');
  }, [clientAccountsData]);

  const creditorClients = useMemo(() => {
    return clientAccountsData.filter(i => (i.effectiveClientType || i.clientType) === 'دائن');
  }, [clientAccountsData]);

  const normalClients = useMemo(() => {
    return clientAccountsData.filter(i => (i.effectiveClientType || i.clientType) === 'عادي');
  }, [clientAccountsData]);

  const debtorTotalFinal = useMemo(() => {
    return debtorClients.reduce((sum, i) => sum + (i.remainingDebt || i.finalAmount), 0);
  }, [debtorClients]);

  const creditorTotalFinal = useMemo(() => {
    return creditorClients.reduce((sum, i) => sum + (i.creditAmount > 0 ? i.creditAmount : i.finalAmount), 0);
  }, [creditorClients]);

  // Filter clients based on accountTypeTab ('مدين' | 'دائن' | 'عادي'), search query & active debt filter
  const filteredAccounts = useMemo(() => {
    return clientAccountsData.filter(item => {
      // 1. Account type tab: 'مدين' or 'دائن' or 'عادي'
      if ((item.effectiveClientType || item.clientType) !== accountTypeTab) {
        return false;
      }

      // 2. Filter active only (> 0) - only applies when viewing debt or credit
      if (filterActiveOnly) {
        if (accountTypeTab === 'مدين' && item.remainingDebt <= 0) return false;
        if (accountTypeTab === 'دائن' && item.creditAmount <= 0) return false;
      }

      // 3. Search query (name, notes, WhatsApp, or any wallet number/label)
      return matchesClientSearch(item.client, searchQuery) ||
        item.wallets.some(w => w.phoneNumber?.includes(searchQuery.trim()) || w.label?.toLowerCase().includes(searchQuery.trim().toLowerCase()));
    });
  }, [clientAccountsData, accountTypeTab, searchQuery, filterActiveOnly]);

  // Global Totals across filtered clients
  const summaryTotals = useMemo(() => {
    return filteredAccounts.reduce(
      (acc, item) => {
        acc.totalBase += item.baseAmount;
        acc.totalCommission += (item.effectiveMode || item.commissionMode) === 'add' ? item.commissionAmount : -item.commissionAmount;
        acc.totalFinal += item.finalAmount;
        acc.totalPaid += item.paidAmount;
        acc.totalRemaining += item.remainingDebt;
        acc.totalCredit += item.creditAmount;
        if (item.baseAmount > 0 || item.paidAmount > 0) acc.activeClientsCount += 1;
        acc.totalWalletsCount += item.wallets.length;
        return acc;
      },
      {
        totalBase: 0,
        totalCommission: 0,
        totalFinal: 0,
        totalPaid: 0,
        totalRemaining: 0,
        totalCredit: 0,
        activeClientsCount: 0,
        totalWalletsCount: 0
      }
    );
  }, [filteredAccounts]);

  // Unified Archives: Combines explicit archive records + any client recharges / payments from transactions
  const allUnifiedArchives = useMemo(() => {
    const txById = new Map((transactions || []).map(t => [t.id, t]));
    const list = [...(clientArchives || [])]
      .filter(a =>
        !dismissedArchiveIds?.has(a.id) &&
        !dismissedArchiveIds?.has(a.transactionId)
      )
      .map(a => {
        const linkedTx = a.transactionId ? txById.get(a.transactionId) : null;
        const isRec = a.operationCategory === 'recharge' || a.cycleType?.includes('شحن');
        if (!isRec) {
          const resolvedCycleType =
            linkedTx?.payToClientId && !a.cycleType?.includes('عميل آخر')
              ? `سداد لعميل آخر (${linkedTx.payToClientName || ''})`
              : linkedTx?.payToSupplierId && !a.cycleType?.includes('المورد')
              ? `سداد للمورد (${linkedTx.payToSupplierName || ''})`
              : a.cycleType;
          return {
            ...a,
            cycleType: resolvedCycleType,
            paymentMethod: a.paymentMethod || linkedTx?.paymentMethod || 'cash'
          };
        }
        const resolvedAudit = getRerouteAuditText(a, {
          linkedTx,
          treasuryHistory: treasury?.history,
          clientName: a.clientName
        });
        const { rawRechargeAmt } = resolveArchiveRechargeAmounts(a, txById);
        return {
          ...a,
          ...(rawRechargeAmt > 0 ? { rawRechargeAmount: rawRechargeAmt } : {}),
          ...(resolvedAudit && !a.rerouteNote ? { rerouteNote: resolvedAudit } : {})
        };
      });
    const archivedTxIds = new Set(list.map(a => a.transactionId || a.id).filter(Boolean));

    // Signatures of already-archived operations to catch past/legacy records without transactionId
    // Must be strictly matched by clientId + dateOnly + timeKey + category (recharge vs payment) + amount
    // to never accidentally drop legitimate multiple recharges or confuse recharge with payment!
    const existingSignatures = new Set();
    for (const a of list) {
      if (a.clientId && a.dateOnly) {
        const amt = Number(a.amountPaid) || Number(a.rechargeAmount) || 0;
        const timeKey = (a.time || '').trim();
        const cat = a.operationCategory || (a.cycleType?.includes('شحن') ? 'recharge' : 'payment');
        if (timeKey) {
          existingSignatures.add(`${a.clientId}_${a.dateOnly}_${timeKey}_${cat}_${amt}`);
        }
      }
    }

    const clientMap = new Map((clients || []).map(c => [c.id, c]));
    const walletToClientMap = new Map();
    (clients || []).forEach(c => {
      (c.wallets || []).forEach(w => {
        walletToClientMap.set(w.id, { client: c, wallet: w });
      });
    });

    for (const t of (transactions || [])) {
      if (dismissedArchiveIds?.has(t.id) || dismissedArchiveIds?.has(`tx_${t.id}`)) continue;
      if (archivedTxIds.has(t.id)) continue;
      const mapping = walletToClientMap.get(t.walletId);
      const client = clientMap.get(t.customerId || t.clientId) || mapping?.client;
      if (!client) continue;

      let clearedAt = Number(client.archiveClearedAt) || 0;
      if (!clearedAt) {
        try {
          clearedAt = Number(localStorage.getItem(`elaasar_client_archive_cleared_${client.id}`)) || 0;
        } catch {}
      }
      if (clearedAt && new Date(t.date).getTime() <= clearedAt) continue;

      const numAmt = Number(t.amount) || 0;
      const tTimeKey = formatTimeArabic(t.time || t.date);
      const tCat = (t.type === 'recharge' || t.type === 'limit_reset') ? 'recharge' : 'payment';

      // Check if this legacy transaction is already archived by precise signature
      if (existingSignatures.has(`${client.id}_${t.dateOnly}_${tTimeKey}_${tCat}_${numAmt}`)) {
        continue;
      }

      const wallet = mapping?.wallet;

      if (t.type === 'recharge' || t.type === 'limit_reset') {
        list.push({
          id: t.id,
          transactionId: t.id,
          clientId: client.id,
          clientName: client.name,
          cycleType: t.supplierName ? `شحن وتحويل من المورد (${t.supplierName})` : 'شحن رصيد للخط',
          operationCategory: 'recharge',
          rechargeAmount: numAmt,
          rawRechargeAmount: t.rawAmount != null && Number(t.rawAmount) > 0 ? Number(t.rawAmount) : numAmt,
          amountPaid: 0,
          debtBefore: 0,
          excessAmount: 0,
          finalBalance: numAmt,
          resultingType: 'مدين',
          paymentMethod: 'recharge',
          supplierId: t.supplierId || null,
          supplierName: t.supplierName || null,
          rechargeSource: t.rechargeSource || null,
          sourceChannel: t.sourceChannel || null,
          isInstapayFunded: isInstapayFundedRecord(t),
          reroutedFromLabel: t.reroutedFromLabel || null,
          reroutedToLabel: t.reroutedToLabel || null,
          rerouteNote: t.rerouteNote || null,
          walletPhone: t.walletPhone || wallet?.phoneNumber || '',
          walletLabel: t.walletLabel || wallet?.label || '',
          notes: t.notes || (t.walletPhone ? `شحن رصيد لرقم ${formatPhone(t.walletPhone)}` : 'شحن رصيد للخط'),
          date: t.date,
          dateOnly: t.dateOnly,
          time: tTimeKey
        });
      } else if (t.type === 'assigned_debt') {
        const isInvoiceDebt =
          Boolean(t.salesInvoiceId || t.salesInvoiceNumber) ||
          t.assignedFromClientName === 'المحل (فاتورة مبيعات)' ||
          /فاتورة/.test(String(t.notes || ''));
        list.push({
          id: t.id,
          transactionId: t.id,
          clientId: client.id,
          clientName: client.name,
          cycleType: isInvoiceDebt
            ? `فاتورة مبيعات${t.salesInvoiceNumber ? ` (${t.salesInvoiceNumber})` : ' (آجل)'}`
            : t.assignedFromSupplierName
            ? `دين محوّل من المورد (${t.assignedFromSupplierName})`
            : `دين محوّل من (${t.assignedFromClientName || 'عميل آخر'})`,
          operationCategory: isInvoiceDebt ? 'product_sale' : 'assigned_debt',
          rechargeAmount: 0,
          amountPaid: 0,
          debtBefore: 0,
          excessAmount: numAmt,
          finalBalance: numAmt,
          resultingType: 'مدين',
          paymentMethod: t.paymentMethod || 'other_client',
          walletPhone: '',
          walletLabel: '',
          notes: t.notes || `دين محوّل من سداد العميل (${t.assignedFromClientName || 'عميل'})`,
          date: t.date,
          dateOnly: t.dateOnly,
          time: tTimeKey
        });
      } else if (t.type === 'client_payment') {
        list.push({
          id: t.id,
          transactionId: t.id,
          clientId: client.id,
          clientName: client.name,
          cycleType: t.payToClientId
            ? `سداد لعميل آخر (${t.payToClientName || ''})`
            : t.payToSupplierId
            ? `سداد للمورد (${t.payToSupplierName || ''})`
            : (t.isCreditorPayout ? 'صرف مستحقات دائن' : 'سداد دفعة من الحساب'),
          operationCategory: t.isCreditorPayout ? 'payout' : 'payment',
          rechargeAmount: 0,
          amountPaid: numAmt,
          debtBefore: 0,
          excessAmount: 0,
          finalBalance: 0,
          resultingType: t.isCreditorPayout ? 'عادي' : 'مدين',
          paymentMethod: t.paymentMethod || 'cash',
          walletPhone: t.walletPhone || '',
          walletLabel: t.walletLabel || '',
          notes: t.notes || (t.isCreditorPayout ? 'صرف مستحقات للعميل الدائن' : 'سداد دفعة من الحساب'),
          date: t.date,
          dateOnly: t.dateOnly,
          time: tTimeKey
        });
      }
    }

    // Final deduplication pass to ensure NO duplicate entries exist, without dropping legitimate identical-amount operations
    const seen = new Set();
    const uniqueList = [];
    for (const item of list) {
      const key = item.transactionId || item.id;
      if (key && !seen.has(key)) {
        seen.add(key);
        uniqueList.push(item);
      } else if (!key) {
        uniqueList.push(item);
      }
    }

    return uniqueList;
  }, [clientArchives, transactions, clients, dismissedArchiveIds]);

  // Filtered Archive records
  const filteredArchives = useMemo(() => {
    return allUnifiedArchives.filter(item => {
      // Filter by type: 'all' | 'recharge' | 'debt' | 'credit'
      if (archiveFilterType !== 'all') {
        const isRecharge = item.operationCategory === 'recharge' || item.cycleType?.includes('شحن');
        const isDebtPayment = item.cycleType?.includes('مديونية') || item.cycleType?.includes('سداد');
        const isCreditPayout = item.cycleType?.includes('دائن') || item.cycleType?.includes('مستحق') || item.operationCategory === 'payout';

        if (archiveFilterType === 'recharge' && !isRecharge) return false;
        if (archiveFilterType === 'debt' && !isDebtPayment) return false;
        if (archiveFilterType === 'credit' && !isCreditPayout) return false;
      }
      // Search
      if (!archiveSearchQuery.trim()) return true;
      const q = archiveSearchQuery.toLowerCase().trim();
      return (
        item.clientName?.toLowerCase().includes(q) ||
        item.notes?.toLowerCase().includes(q) ||
        item.cycleType?.toLowerCase().includes(q) ||
        (item.walletPhone && item.walletPhone.includes(q)) ||
        (item.paymentMethod && item.paymentMethod.toLowerCase().includes(q))
      );
    });
  }, [allUnifiedArchives, archiveFilterType, archiveSearchQuery]);

  const archiveSummary = useMemo(() => {
    return allUnifiedArchives.reduce(
      (acc, a) => {
        const isRecharge = a.operationCategory === 'recharge' || a.cycleType?.includes('شحن');
        if (isRecharge) {
          acc.totalRecharge += (Number(a.rechargeAmount) || Number(a.amountPaid) || 0);
          acc.rechargeCount += 1;
        } else {
          acc.totalPaid += (Number(a.amountPaid) || 0);
          acc.paymentCount += 1;
        }
        acc.totalExcess += (Number(a.excessAmount) || 0);
        if (a.resultingType === 'عادي') acc.settledCount += 1;
        return acc;
      },
      { totalRecharge: 0, totalPaid: 0, totalExcess: 0, settledCount: 0, rechargeCount: 0, paymentCount: 0 }
    );
  }, [allUnifiedArchives]);

  // Group filtered archives by Client (لا تكرار لاسم العميل في الجدول الرئيسي)
  const groupedArchives = useMemo(() => {
    const map = new Map();

    for (const arch of filteredArchives) {
      const key = arch.clientId || arch.clientName;
      if (!map.has(key)) {
        map.set(key, {
          clientId: arch.clientId,
          clientName: arch.clientName,
          records: [],
          totalRecharged: 0,
          totalRawRecharged: 0,
          totalPaid: 0,
          totalExcess: 0,
          latestDate: arch.date,
          latestRecord: arch
        });
      }
      const group = map.get(key);
      group.records.push(arch);

      const isRecharge = arch.operationCategory === 'recharge' || arch.cycleType?.includes('شحن');
      if (isRecharge) {
        const { rawRechargeAmt, netRechargeAmt } = resolveArchiveRechargeAmounts(arch);
        group.totalRecharged += netRechargeAmt;
        group.totalRawRecharged += rawRechargeAmt;
      } else {
        group.totalPaid += (Number(arch.amountPaid) || 0);
      }
      group.totalExcess += (Number(arch.excessAmount) || 0);
    }

    // For each client group:
    // 1. Sort records chronologically (oldest to newest) using item.date first
    // 2. Compute stepNumber (1, 2, 3...) and cumulative running balance after each operation
    for (const group of map.values()) {
      group.records.sort(compareArchiveRecordsChronologically);

      let running = 0;
      group.records = group.records.map((rec, idx) => {
        const isRecharge = rec.operationCategory === 'recharge' || rec.cycleType?.includes('شحن');
        const isPayout = rec.operationCategory === 'payout' || rec.cycleType?.includes('صرف مستحقات');
        const isZeroSettlement = rec.resultingType === 'عادي' || rec.cycleType?.includes('تصفير') || rec.cycleType?.includes('كامل المديونية');
        const rechargeAmt = Number(rec.rechargeAmount) || (isRecharge ? (Number(rec.amountPaid) || Number(rec.amount) || 0) : 0);
        const paidAmt = !isRecharge ? (Number(rec.amountPaid) || Number(rec.amount) || 0) : 0;

        const balanceBefore = running;
        if (isRecharge) {
          // Recharges always add to debt liability
          running += rechargeAmt;
        } else if (isPayout) {
          // Creditor payout: credit is negative running balance, payout brings it towards 0
          running += paidAmt;
        } else {
          // Debtor payment: reduces debt
          running -= paidAmt;
        }

        if (isZeroSettlement) {
          // Explicit zeroing out of debt/credit
          running = 0;
        } else if (rec.excessAmount > 0 && rec.resultingType === 'دائن') {
          // Overpayment resulting in creditor surplus
          running = -Number(rec.excessAmount);
        } else if (!isRecharge && rec.finalBalance !== undefined && rec.finalBalance !== null && !isNaN(Number(rec.finalBalance))) {
          // Enforce payment snapshot if finalBalance is provided on a payment record
          if (rec.resultingType === 'مدين') {
            running = Number(rec.finalBalance);
          } else if (rec.resultingType === 'دائن') {
            running = -Number(rec.finalBalance);
          }
        }

        return {
          ...rec,
          stepNumber: idx + 1,
          balanceBefore,
          balanceAfter: running
        };
      });

      // The latest record is the last step chronologically
      if (group.records.length > 0) {
        group.latestRecord = group.records[group.records.length - 1];
        group.latestDate = resolveArchiveRecordDisplayDate(group.latestRecord);
      }

      group.rerouteAttributions = Array.from(
        new Set(
          group.records
            .map(r =>
              getRerouteAuditText(r, {
                treasuryHistory: treasury?.history,
                clientName: group.clientName
              })
            )
            .filter(Boolean)
        )
      );
    }

    // Sort client groups by latest operation timestamp descending
    return Array.from(map.values()).sort(
      (a, b) => getArchiveRecordTimestamp(b.latestRecord) - getArchiveRecordTimestamp(a.latestRecord)
    );
  }, [filteredArchives, treasury?.history]);

  const livePaymentTxMap = useMemo(() => {
    const m = new Map();
    for (const t of (transactions || [])) {
      if (t && t.id && (t.type === 'client_payment' || t.type === 'assigned_debt')) {
        m.set(t.id, t);
      }
    }
    return m;
  }, [transactions]);

  const duplicatePaymentTxIdSet = useMemo(
    () => findDuplicateClientPaymentTxIds(transactions),
    [transactions]
  );

  // Keep selected archive group in sync if an entry gets deleted
  const activeSelectedArchiveGroup = useMemo(() => {
    if (!selectedArchiveClient) return null;
    const key = selectedArchiveClient.clientId || selectedArchiveClient.clientName;
    return groupedArchives.find(g => (g.clientId || g.clientName) === key) || null;
  }, [selectedArchiveClient, groupedArchives]);

  // Archive Pagination
  const totalArchivePages = Math.ceil(groupedArchives.length / ITEMS_PER_PAGE) || 1;
  const safeArchivePage = Math.min(Math.max(1, archivePage), totalArchivePages);
  const paginatedGroupedArchives = useMemo(() => {
    const start = (safeArchivePage - 1) * ITEMS_PER_PAGE;
    return groupedArchives.slice(start, start + ITEMS_PER_PAGE);
  }, [groupedArchives, safeArchivePage]);

  // Live Accounts Pagination
  const totalAccountsPages = Math.ceil(filteredAccounts.length / ITEMS_PER_PAGE) || 1;
  const safeAccountsPage = Math.min(Math.max(1, accountsPage), totalAccountsPages);
  const paginatedAccounts = useMemo(() => {
    const start = (safeAccountsPage - 1) * ITEMS_PER_PAGE;
    return filteredAccounts.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredAccounts, safeAccountsPage]);

  // Detail Modal Lists & Pagination for Archive Client
  const archiveGroupRecharges = useMemo(() => {
    if (!activeSelectedArchiveGroup) return [];
    return (activeSelectedArchiveGroup.records || []).filter(
      r => r.operationCategory === 'recharge' || r.cycleType?.includes('شحن')
    );
  }, [activeSelectedArchiveGroup]);

  const archiveGroupPayments = useMemo(() => {
    if (!activeSelectedArchiveGroup) return [];
    return (activeSelectedArchiveGroup.records || []).filter(
      r => r.operationCategory !== 'recharge' && !r.cycleType?.includes('شحن')
    );
  }, [activeSelectedArchiveGroup]);

  const activeArchiveModalList = useMemo(() => {
    if (!activeSelectedArchiveGroup) return [];
    const baseList =
      archiveModalTab === 'recharges'
        ? archiveGroupRecharges
        : archiveModalTab === 'payments'
        ? archiveGroupPayments
        : (activeSelectedArchiveGroup.records || []);
    if (archiveDetailSortOrder === 'desc') {
      return [...baseList].sort((a, b) => (b.stepNumber || 0) - (a.stepNumber || 0));
    }
    return [...baseList].sort((a, b) => (a.stepNumber || 0) - (b.stepNumber || 0));
  }, [activeSelectedArchiveGroup, archiveModalTab, archiveGroupRecharges, archiveGroupPayments, archiveDetailSortOrder]);

  const totalArchiveModalPages = Math.ceil(activeArchiveModalList.length / ITEMS_PER_PAGE) || 1;
  const safeArchiveModalPage = Math.min(Math.max(1, archiveDetailPage), totalArchiveModalPages);
  const paginatedArchiveModalList = useMemo(() => {
    const start = (safeArchiveModalPage - 1) * ITEMS_PER_PAGE;
    return activeArchiveModalList.slice(start, start + ITEMS_PER_PAGE);
  }, [activeArchiveModalList, safeArchiveModalPage]);

  // Comprehensive statement data for selectedClientForStatement:
  // Combines ALL recharges, ALL payments, and chronological steps so NO movements are omitted!
  const statementClientData = useMemo(() => {
    if (!selectedClientForStatement) return null;
    const client = selectedClientForStatement.client;
    if (!client) return null;
    const cId = client.id;
    const walletIds = new Set((client.wallets || []).map(w => w.id));

    // 1. All Recharges
    const recharges = [];
    const seenRechargeKeys = new Set();

    for (const t of (transactions || [])) {
      const isClientWallet = walletIds.has(t.walletId);
      const isClientDirect = (t.customerId === cId || t.clientId === cId);
      if ((isClientWallet || isClientDirect) && (t.type === 'recharge' || t.type === 'limit_reset')) {
        const amt = Number(t.amount) || 0;
        const rawAmt = getTxRawRechargeAmount(t);
        const key = t.id || `${t.dateOnly}_${t.walletPhone}_${amt}`;
        if (!seenRechargeKeys.has(key)) {
          seenRechargeKeys.add(key);
          recharges.push({
            id: t.id,
            transactionId: t.id,
            amount: amt,
            rawAmount: rawAmt,
            walletPhone: t.walletPhone || '',
            walletLabel: t.walletLabel || '',
            notes: t.notes || (t.walletPhone ? `شحن رصيد لرقم ${formatPhone(t.walletPhone)}` : 'شحن رصيد للخط'),
            date: t.date,
            dateOnly: t.dateOnly,
            time: formatTimeArabic(t.time || t.date),
            isSettled: Boolean(t.isSettled)
          });
        }
      }
    }

    for (const a of (clientArchives || [])) {
      if (a.clientId === cId && (a.operationCategory === 'recharge' || a.cycleType?.includes('شحن'))) {
        const { rawRechargeAmt, netRechargeAmt } = resolveArchiveRechargeAmounts(a);
        const key = a.transactionId || a.id || `${a.dateOnly}_${a.walletPhone}_${netRechargeAmt}`;
        if (!seenRechargeKeys.has(key)) {
          seenRechargeKeys.add(key);
          recharges.push({
            id: a.id,
            transactionId: a.transactionId || a.id,
            amount: netRechargeAmt,
            rawAmount: rawRechargeAmt,
            walletPhone: a.walletPhone || '',
            walletLabel: a.walletLabel || '',
            notes: a.notes || 'شحن رصيد للخط',
            date: a.date,
            dateOnly: a.dateOnly,
            time: a.time || formatTimeArabic(a.date),
            isSettled: true
          });
        }
      }
    }

    recharges.sort((a, b) => getArchiveRecordTimestamp(b) - getArchiveRecordTimestamp(a));

    // 2. All Payments
    const payments = [];
    const seenPaymentKeys = new Set();

    for (const t of (transactions || [])) {
      if ((t.customerId === cId || t.clientId === cId) && t.type === 'client_payment') {
        const amt = Number(t.amount) || 0;
        const key = t.id || `${t.dateOnly}_${t.time}_${amt}`;
        if (!seenPaymentKeys.has(key)) {
          seenPaymentKeys.add(key);
          payments.push({
            id: t.id,
            transactionId: t.id,
            amount: amt,
            paymentMethod: t.paymentMethod || 'cash',
            isCreditorPayout: Boolean(t.isCreditorPayout),
            notes: t.notes || (t.isCreditorPayout ? 'صرف مستحقات للعميل الدائن' : 'سداد دفعة من الحساب'),
            date: t.date,
            dateOnly: t.dateOnly,
            time: formatTimeArabic(t.time || t.date)
          });
        }
      }
    }

    for (const a of (clientArchives || [])) {
      const isPaymentArch = a.operationCategory === 'payment' || a.operationCategory === 'payout' || a.cycleType?.includes('سداد') || a.cycleType?.includes('صرف');
      if (a.clientId === cId && isPaymentArch) {
        const amt = Number(a.amountPaid) || 0;
        const key = a.transactionId || a.id || `${a.dateOnly}_${a.time}_${amt}`;
        if (!seenPaymentKeys.has(key)) {
          seenPaymentKeys.add(key);
          payments.push({
            id: a.id,
            transactionId: a.transactionId || a.id,
            amount: amt,
            paymentMethod: a.paymentMethod || 'cash',
            isCreditorPayout: a.operationCategory === 'payout' || a.cycleType?.includes('دائن') || a.cycleType?.includes('صرف'),
            notes: a.notes || a.cycleType || 'سداد دفعة من الحساب',
            date: a.date,
            dateOnly: a.dateOnly,
            time: a.time || formatTimeArabic(a.date)
          });
        }
      }
    }

    payments.sort((a, b) => getArchiveRecordTimestamp(b) - getArchiveRecordTimestamp(a));

    // 3. Steps from groupedArchives sorted newest-first while preserving stepNumber & running balances
    const group = groupedArchives.find(g => (g.clientId || g.clientName) === (cId || client.name));
    const chronologicalSteps = [...(group?.records || [])].sort(
      (a, b) => (b.stepNumber || 0) - (a.stepNumber || 0)
    );

    const totalRechargesAmount = recharges.reduce((sum, r) => sum + (Number(r.rawAmount) || r.amount), 0);
    const totalNetRechargesAmount = recharges.reduce((sum, r) => sum + r.amount, 0);
    const totalPaymentsAmount = payments.reduce((sum, p) => sum + p.amount, 0);

    return {
      recharges,
      payments,
      chronologicalSteps,
      totalRechargesAmount,
      totalNetRechargesAmount,
      totalPaymentsAmount
    };
  }, [selectedClientForStatement, transactions, clientArchives, groupedArchives]);

  // Selected Client for Statement Modal Pagination & Active Tab List
  const activeStatementList = useMemo(() => {
    if (!statementClientData) return [];
    if (statementModalTab === 'recharges') return statementClientData.recharges || [];
    if (statementModalTab === 'payments') return statementClientData.payments || [];
    return statementClientData.chronologicalSteps || [];
  }, [statementClientData, statementModalTab]);

  const totalStatementModalPages = Math.ceil(activeStatementList.length / ITEMS_PER_PAGE) || 1;
  const safeStatementModalPage = Math.min(Math.max(1, statementModalPage), totalStatementModalPages);
  const paginatedStatementList = useMemo(() => {
    const start = (safeStatementModalPage - 1) * ITEMS_PER_PAGE;
    return activeStatementList.slice(start, start + ITEMS_PER_PAGE);
  }, [activeStatementList, safeStatementModalPage]);

  // Quick action: Open payment modal for a client (سداد لمدين أو صرف مستحقات لدائن)
  const handleOpenPayment = (item) => {
    const isCreditor = (item.effectiveClientType || item.clientType) === 'دائن';
    const activeCredit = item.creditAmount > 0 ? item.creditAmount : (isCreditor ? item.finalAmount : 0);
    const activeDebt = item.remainingDebt > 0 ? item.remainingDebt : item.finalAmount;

    setModalData({
      client: item.client,
      currentDebt: isCreditor ? activeCredit : activeDebt,
      creditAmount: activeCredit,
      currentPaid: item.paidAmount,
      clientType: isCreditor ? 'دائن' : 'مدين',
      isCreditor: isCreditor
    });
    setActiveModal('clientPayment');
  };

  // Reusable Pagination Renderer (حد أقصى 10 صفوف لكل صفحة)
  const renderPagination = (currentPage, totalPages, totalItems, onPageChange, label = 'سجل') => {
    if (totalItems <= ITEMS_PER_PAGE && totalPages <= 1) return null;

    const startItem = totalItems === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1;
    const endItem = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);

    return (
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-1 font-bold">
          <span>عرض</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">{startItem} - {endItem}</span>
          <span>من إجمالي</span>
          <span className="font-mono text-slate-800 dark:text-slate-200">{totalItems}</span>
          <span>{label}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-750 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="الصفحة السابقة"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {getPaginationItems(currentPage, totalPages, 8).map((item) =>
            typeof item === 'string' ? (
              <span key={item} className="px-1 text-slate-400 select-none">
                ...
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={`min-w-[28px] h-7 px-2 rounded-lg font-mono font-bold transition-colors ${
                  currentPage === item
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'border border-slate-200 dark:border-slate-750 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-750'
                }`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-750 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="الصفحة التالية"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  // Delete payment with confirmation
  const handleDeletePayment = async (tx) => {
    const confirmed = await askConfirm({
      title: 'إلغاء وحذف حركة السداد',
      message: `هل أنت متأكد من إلغاء وحذف حركة السداد بقيمة ${formatCurrency(tx.amount)}؟`,
      details: 'سيتم حذف حركة السداد وعكس أثرها من الخزينة/الأرصدة وحساب العميل وسجل الأرشيف بالكامل.',
      type: 'warning',
      confirmText: 'نعم، إلغاء السداد وعكس الأثر',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      deleteTransaction(tx.id);
    }
  };

  // Delete all archive entries for a client group
  const handleDeleteGroupArchives = async (group) => {
    const confirmed = await askConfirm({
      title: 'حذف أرشيف العميل بالكامل',
      message: `هل أنت متأكد من حذف كافة سجلات الأرشيف (${group.records.length} عملية) للعميل "${group.clientName}"؟`,
      details: 'سيتم مسح سجلات الأرشيف فقط نهائياً، مع الحفاظ التام على المبيعات وحركات شحن الخط دون أي تغيير.',
      type: 'warning',
      confirmText: 'نعم، احذف كافة السجلات',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      // مسح سجلات الأرشيف فقط دون حذف حركات الشحن الأصلية من على الخطوط أو المساس بالمبيعات
      clearClientArchive(group.clientId, group.clientName, group.records);
      if (selectedArchiveClient && (selectedArchiveClient.clientId || selectedArchiveClient.clientName) === (group.clientId || group.clientName)) {
        setSelectedArchiveClient(null);
      }
    }
  };

  // Delete archive entry with confirmation
  const handleDeleteArchive = async (arch) => {
    const isRecharge = arch.operationCategory === 'recharge' || arch.cycleType?.includes('شحن');
    const confirmed = await askConfirm({
      title: isRecharge ? 'حذف حركة الشحن من الأرشيف' : 'حذف سجل الأرشيف',
      message: `هل أنت متأكد من رغبتك في حذف سجل ${isRecharge ? 'شحن رصيد' : 'تسوية'} العميل "${arch.clientName}" من الأرشيف؟`,
      details: 'سيتم مسح هذا السجل من الأرشيف فقط، ولن تتأثر المبيعات ولا العمليات المسجلة على الخط نهائياً.',
      type: 'warning',
      confirmText: 'نعم، احذف من الأرشيف',
      cancelText: 'إلغاء'
    });
    if (confirmed) {
      // مسح سجل الأرشيف فقط دون حذف حركة الشحن من على المحفظة أو المبيعات
      deleteClientArchive(arch.id, arch.transactionId);
    }
  };

  // Quick action: Change Commission Mode & smart toggle factor (0.995 <-> 1.005)
  const handleToggleCommissionMode = (client, currentMode, currentPercent) => {
    const nextMode = currentMode === 'add' ? 'deduct' : 'add';
    const currentNum = Number(currentPercent);
    let nextPercent = currentPercent;

    if (!isNaN(currentNum) && currentNum > 0) {
      if (nextMode === 'add' && currentNum < 1 && currentNum > 0.8) {
        const diff = 1 - currentNum;
        nextPercent = (1 + diff).toFixed(4).replace(/\.?0+$/, '');
      } else if (nextMode === 'deduct' && currentNum > 1 && currentNum < 1.2) {
        const diff = currentNum - 1;
        nextPercent = (1 - diff).toFixed(4).replace(/\.?0+$/, '');
      }
    }

    updateClient(client.id, { commissionMode: nextMode, commissionPercent: nextPercent });
    showToast(`تم تغيير طريقة العمولة للعميل (${client.name}) إلى ${nextMode === 'add' ? 'إضافة (+)' : 'خصم (-)'}`);
  };

  // Quick action: Change Commission Multiplier Factor
  const handleChangeCommissionPercent = (client, newPercent) => {
    updateClient(client.id, { commissionPercent: newPercent });
  };

  // Quick action: Switch Client Type between 'عادي' and 'مدين' (دائن لا يتم يدوياً بل تلقائياً عند السداد بأكثر من المستحق)
  const handleSetClientType = (client, type) => {
    if (type === 'دائن') return; // لا يمكن تحويل العميل لدائن يدوياً
    
    const account = clientAccountsData.find(a => a.client.id === client.id);
    const currentEffective = account?.effectiveClientType || client.clientType || 'مدين';
    if (type === currentEffective) return;

    if (type === 'عادي' && account && (account.remainingDebt > 0 || account.hasExcessDebt || currentEffective === 'مدين')) {
      showToast(
        account.remainingDebt > 0
          ? `لا يمكن التحويل لحساب عادي لوجود مديونية مستحقة غير مسددة (${formatCurrency(account.remainingDebt)})`
          : 'العميل مدين — يجب سداد كامل حسابه من زر السداد ليتحول تلقائياً إلى عادي',
        'warning'
      );
      return;
    }

    if (type === 'مدين' && (!account || (account.remainingDebt <= 0 && account.finalAmount <= 0))) {
      showToast('العميل حسابه خالص (0 ج.م) - لا يمكن تحويله إلى مدين إلا إذا كان عليه فلوس أو تم شحن رصيد له', 'warning');
      return;
    }

    const nowISO = new Date().toISOString();
    updateClient(client.id, {
      clientType: type,
      settledAt: type === 'عادي' ? nowISO : client.settledAt,
      excessDebt: 0,
      excessDebtDate: null,
      excessCredit: 0,
      excessCreditDate: null
    });

    if (type === 'عادي' && account && (account.paidAmount > 0 || account.finalAmount > 0)) {
      archiveClientCycle({
        clientId: client.id,
        clientName: client.name,
        cycleType: 'تسوية يدوية وتصفير الحساب',
        debtBefore: account.remainingDebt || account.finalAmount || 0,
        amountPaid: account.paidAmount || 0,
        excessAmount: 0,
        finalBalance: 0,
        resultingType: 'عادي',
        notes: `تم تأكيد تصفير الحساب يدوياً وتحويل العميل إلى حساب عادي خالص (0 ج.م)`,
        date: new Date()
      });
    }

    const label = type === 'عادي' ? 'الحسابات العادية الخالصة' : 'كشف المدينين';
    showToast(`تم نقل العميل (${client.name}) إلى ${label}`);
  };

  const handleSetClientTier = (client, nextTier) => {
    if (!canEdit || !client) return;
    const current = normalizeClientTier(client.clientTier);
    const normalized = normalizeClientTier(nextTier);
    if (current === normalized) return;
    updateClient(client.id, { clientTier: normalized }, { silentToast: true });
    showToast(
      normalized === 'regular'
        ? `تم تحويل (${client.name}) إلى عملاء عاديين`
        : `تم تحويل (${client.name}) إلى كبار عملاء`
    );
  };

  // Quick action: Open dedicated recharge/transfer modal for a client wallet/account
  const handleQuickRecharge = (client, wallet) => {
    const nav = resolveClientWalletRechargeNavigation(wallet, client, {
      instapayAccounts,
      instantBalanceAccounts
    });
    setModalData(nav.modalData);
    setActiveModal(nav.modalName);
  };

  // Helper: Generate WhatsApp Statement text (shared multi-day itemized builder)
  const generateWhatsAppStatementText = (item) => {
    return buildClientWhatsAppStatement({
      clientName: item.client.name,
      walletsCount: item.wallets.filter(w => w.amount > 0).length || item.wallets.length,
      timeRange,
      baseAmount: item.baseAmount,
      commissionPercent: item.commissionPercent,
      commissionAmount: item.commissionAmount,
      effectiveMode: item.effectiveMode || item.commissionMode,
      hasExcessDebt: item.hasExcessDebt,
      finalAmount: item.finalAmount,
      paidAmount: item.paidAmount,
      remainingDebt: item.remainingDebt,
      creditExcess: item.creditAmount,
      isSettled: item.isSettled,
      recharges: item.allRechargesTx || item.transactions || [],
      payments: item.payments || [],
      excessDebt: item.hasExcessDebt ? item.excessDebt : 0,
      excessDebtDate: item.excessDebtDate,
      currentDayKey: item.currentDayKey || todayKey,
      clientWallets: item.client?.wallets || []
    });
  };

  // Direct action: Open WhatsApp Chat directly with pre-filled statement
  const handleOpenWhatsAppChat = (item) => {
    const targetPhone = item.client?.whatsappPhone || item.wallets?.find(w => w.phoneNumber)?.phoneNumber || item.client?.wallets?.[0]?.phoneNumber;
    if (!targetPhone) {
      showToast(`لا يوجد رقم واتساب أو رقم محفظة مسجل لحساب ${item.client.name}`, 'warning');
      return;
    }
    const text = generateWhatsAppStatementText(item);
    const url = buildWhatsAppUrl(targetPhone, text);
    window.open(url, '_blank');
    showToast(`جاري فتح محادثة واتساب للعميل "${item.client.name}"`);
  };

  // Quick action: Copy WhatsApp Statement message
  const handleCopyWhatsAppMessage = (item) => {
    const text = generateWhatsAppStatementText(item);
    navigator.clipboard.writeText(text);
    setCopiedClientId(item.client.id);
    showToast(`تم نسخ رسالة المطالبة لحساب ${item.client.name}`);
    setTimeout(() => setCopiedClientId(null), 2500);
  };

  // Export full table to CSV / Excel
  const handleExportCSV = () => {
    if (filteredAccounts.length === 0) {
      showToast('لا توجد بيانات لتصديرها', 'info');
      return;
    }

    const periodLabel = timeRange === 'today' ? 'شحن اليوم' : timeRange === 'month' ? 'شحن هذا الشهر' : 'الإجمالي العام';
    const headers = [
      'م',
      'اسم العميل',
      'عدد الخطوط',
      'أرقام الهواتف',
      'إجمالي الشحن (قبل العمولة)',
      'نوع الحساب والعمولة',
      'معامل الضرب',
      'فرق العمولة',
      'المبلغ الأساسي (قبل السداد)',
      'المسدد',
      'المتبقي المطلوب (بعد السداد)'
    ];

    const rows = filteredAccounts.map((item, idx) => {
      const isAdd = (item.effectiveMode || item.commissionMode) === 'add';
      return [
        idx + 1,
        `"${item.client.name.replace(/"/g, '""')}"`,
        item.wallets.length,
        `"${item.wallets.map(w => w.phoneNumber).join(' - ')}"`,
        item.baseAmount,
        item.hasExcessDebt ? 'صافي نقدي (بدون عمولة)' : (isAdd ? 'إضافة (+)' : 'خصم (-)'),
        item.commissionPercent,
        item.hasExcessDebt ? 0 : (isAdd ? item.commissionAmount : -item.commissionAmount),
        item.finalAmount,
        item.paidAmount,
        item.remainingDebt
      ];
    });

    rows.push([]);
    rows.push([`كشف حسابات العملاء والآجل - فترة: ${periodLabel}`, '', '', '', '', '', '', '', '', '', '']);
    rows.push(['الإجمالي العام', '', '', '', summaryTotals.totalBase, '', '', summaryTotals.totalCommission, summaryTotals.totalFinal, summaryTotals.totalPaid, summaryTotals.totalRemaining]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `كشف-حسابات-العملاء-${todayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير كشف حسابات العملاء إلى ملف إكسل بنجاح');
  };

  return (
    <div className="space-y-6">
      
      {/* 1. Header & Quick Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3.5 sm:gap-4">
        
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 to-emerald-700 text-white font-bold flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
            <FileSpreadsheet className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-xl font-black text-slate-900 dark:text-white leading-tight">
              حسابات العملاء والآجل
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              رصد رصيد الشحن الآجل لكل عميل، حساب العمولات (خصم أو إضافة)، وتحديث لحظي مباشر مع أي حركة
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
          {onNavigateToClients && (
            <button
              onClick={onNavigateToClients}
              className="btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 shadow-xs transition-all whitespace-nowrap"
              title="العودة لشاشة دليل العملاء"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>العودة لدليل العملاء</span>
            </button>
          )}

          <button
            onClick={handleExportCSV}
            className={`btn-interactive flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 text-[11px] sm:text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 shadow-xs whitespace-nowrap ${
              onNavigateToClients ? '' : 'col-span-2 sm:col-span-1'
            }`}
            title="تصدير كشف حسابات العملاء إلى إكسل"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>تصدير إكسل</span>
          </button>

        </div>

      </div>

      {/* 2. KPI Summary Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        {accountTypeTab === 'أرشيف' ? (
          <>
            {/* Archive Card 1: Total Recharged in Archives */}
            <div className="card-hover text-white p-3.5 sm:p-5 rounded-2xl shadow-lg relative overflow-hidden transition-all bg-gradient-to-br from-blue-600 via-blue-600 to-blue-800 shadow-blue-600/20 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                <span className="text-[11px] sm:text-xs font-bold tracking-wide text-white/90 flex items-center gap-1">
                  <ArrowDownToLine className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>مبالغ الشحن المؤرشفة</span>
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 text-[10px] font-bold rounded-full bg-white/20 text-white font-mono">
                  {archiveSummary.rechargeCount} شحنة
                </span>
              </div>
              <div className="text-base sm:text-2xl xl:text-3xl font-black tracking-tight font-mono truncate" dir="ltr">
                {formatCurrency(archiveSummary.totalRecharge)}
              </div>
              <span className="text-[10px] sm:text-[11px] text-white/80 mt-1.5 sm:mt-2 block leading-snug">
                إجمالي مبالغ الشحن المدخلة لكافة خطوط العملاء
              </span>
            </div>

            {/* Archive Card 2: Total Paid in Archives */}
            <div className="card-hover text-white p-3.5 sm:p-5 rounded-2xl shadow-lg relative overflow-hidden transition-all bg-gradient-to-br from-emerald-600 via-emerald-600 to-emerald-800 shadow-emerald-600/20 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                <span className="text-[11px] sm:text-xs font-bold tracking-wide text-white/90 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>المبالغ المسددة</span>
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 text-[10px] font-bold rounded-full bg-white/20 text-white font-mono">
                  {archiveSummary.paymentCount} سداد
                </span>
              </div>
              <div className="text-base sm:text-2xl xl:text-3xl font-black tracking-tight font-mono truncate" dir="ltr">
                {formatCurrency(archiveSummary.totalPaid)}
              </div>
              <span className="text-[10px] sm:text-[11px] text-white/80 mt-1.5 sm:mt-2 block leading-snug">
                إجمالي المبالغ المسددة والمصروفة من حسابات العملاء
              </span>
            </div>

            {/* Archive Card 3: Total Excess */}
            <div className="card-hover bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                <span className="text-[11px] sm:text-xs font-black tracking-wide text-blue-700 dark:text-blue-300">
                  مبالغ الفائض المسجلة
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 text-[10px] font-bold rounded-full bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200">
                  فروق الزيادة
                </span>
              </div>
              <div className="text-base sm:text-2xl xl:text-3xl font-black text-slate-900 dark:text-white tracking-tight font-mono truncate" dir="ltr">
                {formatCurrency(archiveSummary.totalExcess)}
              </div>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 sm:mt-2 block leading-snug">
                مبالغ الزيادة عند التسوية
              </span>
            </div>

            {/* Archive Card 4: Total Operations Count */}
            <div className="card-hover bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between space-y-1.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <History className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <span>عمليات الأرشيف</span>
                </span>
                <span className="text-[10px] text-slate-400 hidden sm:inline">شحن وسداد</span>
              </div>
              <div className="text-base sm:text-2xl xl:text-3xl font-black font-mono tracking-tight text-blue-600 dark:text-blue-400">
                {allUnifiedArchives.length} عملية
              </div>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 block leading-snug">
                الشحن وسداد المديونيات والمستحقات
              </span>
            </div>
          </>
        ) : (
          <>
            {/* Card 1: Total Receivables (المبلغ الآجل بعد العمولة) */}
            <div className={`card-hover text-white p-3.5 sm:p-5 rounded-2xl shadow-lg relative overflow-hidden transition-all flex flex-col justify-between ${
              accountTypeTab === 'مدين'
                ? 'bg-gradient-to-br from-rose-600 to-rose-700 shadow-rose-600/20'
                : accountTypeTab === 'دائن'
                ? 'bg-gradient-to-br from-emerald-600 to-emerald-700 shadow-emerald-600/20'
                : 'bg-gradient-to-br from-blue-600 to-blue-700 shadow-blue-600/20'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                <span className="text-[11px] sm:text-xs font-bold tracking-wide text-white/90 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  <span>
                    {accountTypeTab === 'مدين'
                      ? 'إجمالي المدينين'
                      : accountTypeTab === 'دائن'
                      ? 'إجمالي الدائنين'
                      : 'الحسابات العادية'}
                  </span>
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 text-[10px] font-bold rounded-full bg-white/20 text-white">
                  {accountTypeTab === 'مدين' ? 'تحصيل' : accountTypeTab === 'دائن' ? 'لهم رصيد' : 'مسددة'}
                </span>
              </div>
              <div className="text-base sm:text-2xl xl:text-3xl font-black tracking-tight font-mono truncate" dir="ltr">
                {formatCurrency(summaryTotals.totalFinal)}
              </div>
              <span className="text-[10px] sm:text-[11px] text-white/80 mt-1.5 sm:mt-2 block leading-snug">
                {accountTypeTab === 'مدين'
                  ? 'صافي المبالغ الآجلة المطلوبة من العملاء'
                  : accountTypeTab === 'دائن'
                  ? 'صافي الأرصدة الدائنة المستحقة للعملاء'
                  : 'عملاء حساباتهم مسددة وخالصة'}
              </span>
            </div>

            {/* Card 2: Total Recharges (إجمالي الشحن قبل العمولة) */}
            <div className="card-hover bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                <span className="text-[11px] sm:text-xs font-black tracking-wide text-blue-700 dark:text-blue-300">
                  الشحن (قبل العمولة)
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 text-[10px] font-bold rounded-full bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 hidden sm:inline">
                  المبالغ المدخلة
                </span>
              </div>
              <div className="text-base sm:text-2xl xl:text-3xl font-black text-slate-900 dark:text-white tracking-tight font-mono truncate" dir="ltr">
                {formatCurrency(summaryTotals.totalBase)}
              </div>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 sm:mt-2 block leading-snug">
                المبالغ المشحونة لأرقام العملاء
              </span>
            </div>

            {/* Card 3: Net Commission Difference */}
            <div className="card-hover bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between space-y-1">
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>صافي فرق العمولات</span>
                </span>
                <span className="text-[10px] text-slate-400 hidden sm:inline">إضافة / خصم</span>
              </div>
              <div className={`text-base sm:text-2xl xl:text-3xl font-black font-mono tracking-tight truncate ${
                summaryTotals.totalCommission >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`} dir="ltr">
                {summaryTotals.totalCommission >= 0 ? '+' : ''}{formatCurrency(summaryTotals.totalCommission)}
              </div>
              <span className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 block pt-0.5 leading-snug">
                العمولات المضافة أو المخصومة
              </span>
            </div>

            {/* Card 4: Clients & Lines Overview */}
            <div className="card-hover bg-white dark:bg-slate-900 p-3.5 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <span>إحصائيات العملاء</span>
                </span>
                <span className="text-[10px] text-slate-400 hidden sm:inline">النشاط</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                <span className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300">
                  {accountTypeTab === 'مدين' ? 'نشط آجل:' : 'نشط دائن:'}
                </span>
                <strong className={`font-mono text-sm sm:text-base font-black ${
                  accountTypeTab === 'مدين' ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                }`}>
                  {summaryTotals.activeClientsCount} / {accountTypeTab === 'مدين' ? debtorClients.length : creditorClients.length}
                </strong>
              </div>

              <div className="flex items-center justify-between pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] sm:text-xs">
                <span className="text-slate-500">الخطوط:</span>
                <span className="font-bold text-slate-700 dark:text-slate-300 font-mono">
                  {summaryTotals.totalWalletsCount} رقم
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 3. Toolbar: Shown only in live account tabs */}
      {accountTypeTab !== 'أرشيف' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          
          {/* Time Period Tabs */}
          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] sm:text-xs font-bold shrink-0 w-full sm:w-auto">
            <button
              onClick={() => setTimeRange('today')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                timeRange === 'today'
                  ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs font-black'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              شحن اليوم
            </button>

            <button
              onClick={() => setTimeRange('month')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                timeRange === 'month'
                  ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs font-black'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              شحن هذا الشهر
            </button>

            <button
              onClick={() => setTimeRange('all')}
              className={`px-2 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                timeRange === 'all'
                  ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs font-black'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              الإجمالي (الكل)
            </button>
          </div>

          {/* Search & Active-Only Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 flex-1 lg:max-w-md">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="بحث باسم العميل أو رقم الهاتف..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-3 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Toggle: Only Debt > 0 */}
            <button
              onClick={() => setFilterActiveOnly(!filterActiveOnly)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors shrink-0 ${
                filterActiveOnly
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              <span>عليهم آجل فقط (&gt; 0)</span>
            </button>
          </div>

        </div>
      )}

      {/* 4 Tabs above the table: مدين / دائن / عادي / أرشيف حسابات العملاء */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2 p-1.5 bg-slate-200/80 dark:bg-slate-800/90 rounded-2xl w-full sm:w-fit border border-slate-300/70 dark:border-slate-700 shadow-xs">
          {/* Tab 1: مدين */}
          <button
            type="button"
            onClick={() => setAccountTypeTab('مدين')}
            className={`btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all ${
              accountTypeTab === 'مدين'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>حسابات المدينين (مدين)</span>
            <span className={`px-2 py-0.5 text-[11px] sm:text-xs rounded-full font-mono font-bold ${
              accountTypeTab === 'مدين'
                ? 'bg-white/20 text-white'
                : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
            }`}>
              {debtorClients.length}
            </span>
          </button>

          {/* Tab 2: دائن */}
          <button
            type="button"
            onClick={() => setAccountTypeTab('دائن')}
            className={`btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all ${
              accountTypeTab === 'دائن'
                ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>حسابات الدائنين (دائن)</span>
            <span className={`px-2 py-0.5 text-[11px] sm:text-xs rounded-full font-mono font-bold ${
              accountTypeTab === 'دائن'
                ? 'bg-white/20 text-white'
                : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
            }`}>
              {creditorClients.length}
            </span>
          </button>

          {/* Tab 3: عادي */}
          <button
            type="button"
            onClick={() => setAccountTypeTab('عادي')}
            className={`btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all ${
              accountTypeTab === 'عادي'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>حسابات عادية (خالص)</span>
            <span className={`px-2 py-0.5 text-[11px] sm:text-xs rounded-full font-mono font-bold ${
              accountTypeTab === 'عادي'
                ? 'bg-white/20 text-white'
                : 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
            }`}>
              {normalClients.length}
            </span>
          </button>

          {/* Tab 4: أرشيف حسابات العملاء */}
          <button
            type="button"
            onClick={() => setAccountTypeTab('أرشيف')}
            className={`btn-interactive flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all ${
              accountTypeTab === 'أرشيف'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Archive className="w-4 h-4 shrink-0" />
            <span>أرشيف حسابات العملاء</span>
            <span className={`px-2 py-0.5 text-[11px] sm:text-xs rounded-full font-mono font-bold ${
              accountTypeTab === 'أرشيف'
                ? 'bg-white/20 text-white'
                : 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
            }`}>
              {allUnifiedArchives?.length || 0}
            </span>
          </button>
        </div>
      </div>

      {/* 5. Main Content: Either the Archive Section OR Live Accounts Table */}
      {accountTypeTab === 'أرشيف' ? (
        /* ======================================================== */
        /* أرشيف حسابات العملاء والتسويات المنتهية                     */
        /* ======================================================== */
        <div className="space-y-4">
          
          {/* Archive Filter & Search Toolbar */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] sm:text-xs font-bold shrink-0">
              <button
                type="button"
                onClick={() => setArchiveFilterType('all')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                  archiveFilterType === 'all'
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-xs font-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                الكل ({allUnifiedArchives.length})
              </button>

              <button
                type="button"
                onClick={() => setArchiveFilterType('recharge')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                  archiveFilterType === 'recharge'
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-xs font-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                شحن الخطوط ({allUnifiedArchives.filter(a => a.operationCategory === 'recharge' || a.cycleType?.includes('شحن')).length})
              </button>

              <button
                type="button"
                onClick={() => setArchiveFilterType('debt')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                  archiveFilterType === 'debt'
                    ? 'bg-white dark:bg-slate-700 text-rose-700 dark:text-rose-300 shadow-xs font-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                سداد مديونيات ({allUnifiedArchives.filter(a => a.cycleType?.includes('مديونية') || a.cycleType?.includes('سداد')).length})
              </button>

              <button
                type="button"
                onClick={() => setArchiveFilterType('credit')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg transition-all text-center ${
                  archiveFilterType === 'credit'
                    ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs font-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                صرف دائنين ({allUnifiedArchives.filter(a => a.cycleType?.includes('دائن') || a.cycleType?.includes('مستحق')).length})
              </button>
            </div>

            <div className="relative flex-1 lg:max-w-sm">
              <Search className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="بحث في الأرشيف باسم العميل، الملاحظات..."
                value={archiveSearchQuery}
                onChange={(e) => setArchiveSearchQuery(e.target.value)}
                className="w-full pl-3 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {archiveSearchQuery && (
                <button
                  onClick={() => setArchiveSearchQuery('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

          </div>

          {/* Archive Records Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
            
            <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Archive className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">
                  سجل أرشيف حسابات وعمليات العملاء (شحن وسداد)
                </h3>
                <span className="px-2.5 py-0.5 text-xs font-bold rounded-full bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300">
                  {filteredArchives.length} عملية مؤرشفة
                </span>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 hidden sm:block">
                يوثق الأرشيف كل حركة شحن رصيد للخطوط أو سداد للمبالغ بدقة
              </div>
            </div>

            {groupedArchives.length === 0 ? (
              <div className="py-16 text-center px-4">
                <Archive className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
                <h4 className="text-base font-bold text-slate-700 dark:text-slate-300 mb-1">
                  لا توجد سجلات في الأرشيف حالياً
                </h4>
                <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                  يتم حفظ وتوثيق أي حركة شحن رصيد أو سداد مديونية أو صرف مستحقات هنا تلقائياً لجميع العملاء.
                </p>
              </div>
            ) : (
              <div>
                {/* Mobile Archive Cards (< md) */}
                <div className="md:hidden">
                  {paginatedGroupedArchives.map((group, index) => {
                    const latest = group.latestRecord;
                    const isNormal = latest.resultingType === 'عادي';
                    const isCreditor = latest.resultingType === 'دائن';

                    return (
                      <div
                        key={group.clientId || group.clientName || index}
                        onClick={() => setSelectedArchiveClient(group)}
                        className="p-4 space-y-2.5 cursor-pointer hover:bg-blue-50/40 dark:hover:bg-blue-950/15 transition-colors border-b-[3px] last:border-b-0 border-b-blue-400/80 dark:border-b-blue-700/75"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-black text-sm text-slate-900 dark:text-white truncate">
                              {group.clientName}
                            </div>
                            <div className="text-[11px] text-slate-400 font-bold mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>{group.records.length} {group.records.length === 1 ? 'عملية' : 'عمليات'}</span>
                              <span>•</span>
                              <span>{formatDateArabic(group.latestDate)}</span>
                            </div>
                            {group.rerouteAttributions?.length > 0 && (
                              <SupplierAttributionBadges
                                compact
                                className="mt-1"
                                rerouteAttributions={group.rerouteAttributions}
                              />
                            )}
                          </div>
                          {isNormal ? (
                            <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 shrink-0">
                              خالص (0 ج.م)
                            </span>
                          ) : isCreditor ? (
                            <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-mono shrink-0" dir="ltr">
                              دائن ({formatCurrency(latest.finalBalance)})
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-mono shrink-0" dir="ltr">
                              مدين ({formatCurrency(latest.finalBalance)})
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                          <div>
                            <span className="text-[10px] text-slate-400 block">الشحن</span>
                            <span className="font-mono font-black text-blue-600 dark:text-blue-400" dir="ltr">
                              {(group.totalRawRecharged || group.totalRecharged) > 0
                                ? `+${formatCurrency(group.totalRawRecharged || group.totalRecharged)}`
                                : '-'}
                            </span>
                            {group.totalRawRecharged > 0 && Math.abs(group.totalRawRecharged - group.totalRecharged) > 0.009 && (
                              <span className="block text-[9px] text-slate-400 font-bold" dir="ltr">
                                بعد العمولة: {formatCurrency(group.totalRecharged)}
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block">المسدد</span>
                            <span className="font-mono font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                              {group.totalPaid > 0 ? formatCurrency(group.totalPaid) : '-'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block">الفائض</span>
                            <span className="font-mono font-black text-amber-600 dark:text-amber-400" dir="ltr">
                              {group.totalExcess > 0 ? `+${formatCurrency(group.totalExcess)}` : '-'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setSelectedArchiveClient(group)}
                            className="btn-interactive flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>عرض السجل</span>
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDeleteGroupArchives(group)}
                              className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-700 transition-colors"
                              title="حذف كافة سجلات هذا العميل"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Archive Table (md+) */}
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-xs font-black border-b border-slate-200 dark:border-slate-800">
                      <th className="py-3 px-2.5 w-10 text-center">#</th>
                      <th className="py-3 px-3 min-w-[165px]">اسم العميل</th>
                      <th className="py-3 px-2.5 text-center whitespace-nowrap">العمليات</th>
                      <th className="py-3 px-3 min-w-[135px]">آخر عملية</th>
                      <th className="py-3 px-3 min-w-[140px]">نوع آخر عملية</th>
                      <th className="py-3 px-3 whitespace-nowrap text-blue-700 dark:text-blue-300">إجمالي الشحن</th>
                      <th className="py-3 px-3 whitespace-nowrap text-emerald-700 dark:text-emerald-300">إجمالي المسدد</th>
                      <th className="py-3 px-2.5 whitespace-nowrap">الفائض</th>
                      <th className="py-3 px-3 whitespace-nowrap text-slate-900 dark:text-white">الحالة الحالية</th>
                      <th className="py-3 px-3 whitespace-nowrap text-center">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedGroupedArchives.map((group, index) => {
                      const latest = group.latestRecord;
                      const isNormal = latest.resultingType === 'عادي';
                      const isCreditor = latest.resultingType === 'دائن';
                      const isDebtor = latest.resultingType === 'مدين';
                      const rowNum = (safeArchivePage - 1) * ITEMS_PER_PAGE + index + 1;

                      return (
                        <tr
                          key={group.clientId || group.clientName || index}
                          onClick={() => setSelectedArchiveClient(group)}
                          className="hover:bg-blue-50/50 dark:hover:bg-blue-950/20 transition-colors cursor-pointer group"
                        >
                          <td className="py-3 px-2.5 text-center font-mono text-xs text-slate-400">
                            {rowNum}
                          </td>

                          {/* Client Name */}
                          <td className="py-3 px-3 max-w-[230px]">
                            <span className="font-black text-slate-900 dark:text-white text-sm group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors block truncate">
                              {group.clientName}
                            </span>
                            {group.rerouteAttributions?.length > 0 && (
                              <SupplierAttributionBadges
                                compact
                                className="mt-1"
                                rerouteAttributions={group.rerouteAttributions}
                              />
                            )}
                          </td>

                          {/* Operations Count */}
                          <td className="py-3 px-2.5 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-mono">
                              <History className="w-3 h-3 shrink-0" />
                              <span>{group.records.length}</span>
                            </span>
                          </td>

                          {/* Latest Date and Time */}
                          <td className="py-3 px-3 text-xs whitespace-nowrap">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {formatDateArabic(group.latestDate)}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-blue-500" />
                              <span>{formatTimeArabic(latest.time || group.latestDate)}</span>
                            </div>
                          </td>

                          {/* Latest Operation Type Badge */}
                          <td className="py-3 px-3">
                            <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-bold border max-w-[180px] ${
                              latest.operationCategory === 'recharge' || latest.cycleType.includes('شحن')
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-300 dark:border-blue-800'
                                : latest.cycleType.includes('فائض')
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                                : latest.cycleType.includes('صرف مستحقات')
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                            }`}>
                              {latest.operationCategory === 'recharge' || latest.cycleType.includes('شحن') ? (
                                <ArrowDownToLine className="w-3 h-3 shrink-0" />
                              ) : (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              )}
                              <span className="truncate">{latest.cycleType}</span>
                            </span>
                          </td>

                          {/* Total Recharged */}
                          <td className="py-3 px-3 font-mono text-xs sm:text-sm font-black text-blue-600 dark:text-blue-400 whitespace-nowrap" dir="ltr">
                            {(group.totalRawRecharged || group.totalRecharged) > 0 ? (
                              <div>
                                <div>+{formatCurrency(group.totalRawRecharged || group.totalRecharged)}</div>
                                {group.totalRawRecharged > 0 && Math.abs(group.totalRawRecharged - group.totalRecharged) > 0.009 && (
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-0.5">
                                    بعد العمولة: {formatCurrency(group.totalRecharged)}
                                  </div>
                                )}
                              </div>
                            ) : '-'}
                          </td>

                          {/* Total Paid */}
                          <td className="py-3 px-3 font-mono text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 whitespace-nowrap" dir="ltr">
                            {group.totalPaid > 0 ? formatCurrency(group.totalPaid) : '-'}
                          </td>

                          {/* Total Excess Amount */}
                          <td className="py-3 px-2.5 font-mono text-xs font-bold whitespace-nowrap" dir="ltr">
                            {group.totalExcess > 0 ? (
                              <span className="text-amber-600 dark:text-amber-400 font-black">
                                +{formatCurrency(group.totalExcess)}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>

                          {/* Result Balance & Status */}
                          <td className="py-3 px-3 whitespace-nowrap">
                            {isNormal ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                <Check className="w-3 h-3" />
                                <span>خالص (0 ج.م)</span>
                              </span>
                            ) : isCreditor ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800 font-mono" dir="ltr">
                                دائن ({formatCurrency(latest.finalBalance)})
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 font-mono" dir="ltr">
                                مدين ({formatCurrency(latest.finalBalance)})
                              </span>
                            )}
                          </td>

                          {/* Actions: View Details / Delete Group */}
                          <td className="py-3 px-3 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedArchiveClient(group)}
                                className="btn-interactive flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors"
                                title="عرض كشف العمليات والتسويات لهذا العميل"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>عرض</span>
                              </button>

                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGroupArchives(group)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                  title="حذف كافة سجلات هذا العميل من الأرشيف"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>

                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>

                {/* Pagination for Grouped Archives (بحد أقصى 10 صفوف لكل صفحة) */}
                {renderPagination(safeArchivePage, totalArchivePages, groupedArchives.length, setArchivePage, 'عميل بالأرشيف')}
              </div>
            )}

          </div>

        </div>
      ) : (
        /* ======================================================== */
        /* جدول كشف الحسابات المباشر (مدين / دائن / عادي)           */
        /* ======================================================== */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base">
              {accountTypeTab === 'مدين' ? 'جدول المبالغ الآجلة على العملاء (المدينين)' : accountTypeTab === 'دائن' ? 'جدول الأرصدة المستحقة للعملاء (الدائنين)' : 'جدول العملاء العاديين (الحسابات الخالصة)'}
            </h3>
            <span className={`px-2.5 py-0.5 text-xs font-bold rounded-full ${
              accountTypeTab === 'مدين'
                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                : accountTypeTab === 'دائن'
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
            }`}>
              {filteredAccounts.length} عميل
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className={`w-2 h-2 rounded-full animate-pulse ${accountTypeTab === 'مدين' ? 'bg-rose-500' : 'bg-emerald-500'}`}></span>
            <span>تحديث فوري ومباشر مع أي حركة رصيد أو تصنيف</span>
          </div>
        </div>

        {filteredAccounts.length === 0 ? (
          <div className="py-16 text-center px-4">
            <Users className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600 mb-3" />
            <h4 className="text-base font-bold text-slate-700 dark:text-slate-300 mb-1">
              لا توجد حسابات مطابقة للبحث أو الفلتر
            </h4>
            <p className="text-xs sm:text-sm text-slate-400 max-w-sm mx-auto">
              تأكد من كتابة الاسم بشكل صحيح أو قم بإلغاء فلتر "عليهم آجل فقط".
            </p>
          </div>
        ) : (
          <div>
            {/* Mobile & Tablet Accounts Cards (< xl) */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-0 md:gap-4 md:p-4">
              {paginatedAccounts.map((item) => {
                const { client, wallets, baseAmount, commissionMode, commissionPercent } = item;
                const effectiveType = item.effectiveClientType || item.clientType;

                return (
                  <div
                    key={client.id}
                    className={`p-4 space-y-3 border-b-[3px] last:border-b-0 md:rounded-2xl md:border md:border-slate-200/90 dark:md:border-slate-800 md:border-b-[3px] md:bg-white dark:md:bg-slate-900 md:shadow-xs ${
                      accountTypeTab === 'مدين'
                        ? 'border-b-rose-400/85 dark:border-b-rose-600/75'
                        : accountTypeTab === 'دائن'
                        ? 'border-b-emerald-400/85 dark:border-b-emerald-600/75'
                        : 'border-b-blue-400/85 dark:border-b-blue-600/75'
                    }`}
                  >
                    {/* Header: Client Identity & Net Balance */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className={`w-10 h-10 rounded-xl text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs ${
                          item.clientType === 'مدين'
                            ? 'bg-gradient-to-tr from-slate-900 to-rose-900'
                            : 'bg-gradient-to-tr from-slate-900 to-emerald-900'
                        }`}>
                          {client.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-black text-slate-900 dark:text-white text-sm truncate">
                              {client.name}
                            </span>

                            {effectiveType === 'دائن' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-600 text-white">
                                دائن
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-0.5 bg-slate-200/90 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-bold">
                                <button
                                  type="button"
                                  disabled={item.remainingDebt > 0 || item.hasExcessDebt || effectiveType === 'مدين'}
                                  onClick={() => handleSetClientType(client, 'عادي')}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                    effectiveType === 'عادي'
                                      ? 'bg-blue-600 text-white'
                                      : (item.remainingDebt > 0 || item.hasExcessDebt || effectiveType === 'مدين')
                                      ? 'text-slate-400 opacity-40'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  عادي
                                </button>
                                <button
                                  type="button"
                                  disabled={effectiveType === 'مدين' || item.remainingDebt <= 0}
                                  onClick={() => handleSetClientType(client, 'مدين')}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                    effectiveType === 'مدين'
                                      ? 'bg-rose-600 text-white'
                                      : item.remainingDebt <= 0
                                      ? 'text-slate-400 opacity-40'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  مدين
                                </button>
                              </div>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400 block mt-0.5">
                            {wallets.length} {wallets.length === 1 ? 'رقم مسجل' : 'أرقام مسجلة'}
                            {canEdit && (() => {
                              const isReg = normalizeClientTier(client.clientTier) === 'regular';
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleSetClientTier(client, isReg ? 'vip' : 'regular')}
                                  className={`mr-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black border transition-colors ${
                                    isReg
                                      ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800'
                                      : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                  }`}
                                  title={isReg ? 'اضغط للتحويل إلى كبار عملاء' : 'اضغط للتحويل إلى عميل عادي'}
                                >
                                  {isReg ? 'عميل عادي ⇄' : 'كبار عملاء ⇄'}
                                </button>
                              );
                            })()}
                          </span>
                          {(item.supplierAttributions?.length > 0 || item.rerouteAttributions?.length > 0) && (
                            <SupplierAttributionBadges
                              compact
                              className="mt-1"
                              supplierAttributions={item.supplierAttributions}
                              rerouteAttributions={item.rerouteAttributions}
                            />
                          )}
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        {accountTypeTab === 'مدين' ? (
                          item.isSettled ? (
                            <span className="text-xs font-black text-emerald-600">خالص (0 ج.م)</span>
                          ) : (
                            <>
                              <span className="font-mono text-base font-black text-rose-700 dark:text-rose-300 block" dir="ltr">
                                {formatCurrency(item.remainingDebt)}
                              </span>
                              <span className="text-[10px] text-slate-400 block">المتبقي</span>
                            </>
                          )
                        ) : (accountTypeTab === 'عادي' || item.isSettled) ? (
                          <span className="text-xs font-black text-blue-600">خالص (0 ج.م)</span>
                        ) : (
                          <>
                            <span className="font-mono text-base font-black text-emerald-700 dark:text-emerald-300 block" dir="ltr">
                              {formatCurrency(item.creditAmount > 0 ? item.creditAmount : item.finalAmount)}
                            </span>
                            <span className="text-[10px] text-emerald-600 block">له رصيد</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Wallets Chips (collapses >3 wallets into searchable Popover) */}
                    {(() => {
                      const displayedWallets = filterClientWalletsForQuery(client, wallets, searchQuery);
                      return displayedWallets.length > 0 ? (
                        <ClientWalletsCompactList
                          client={client}
                          wallets={displayedWallets}
                          onQuickRecharge={handleQuickRecharge}
                          maxInline={3}
                        />
                      ) : null;
                    })()}

                    {/* Financial Strip */}
                    <div className="grid grid-cols-3 gap-1.5 text-xs bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl">
                      <div>
                        <span className="text-[10px] text-slate-400 block">قبل العمولة</span>
                        <span className="font-mono font-black text-blue-700 dark:text-blue-300" dir="ltr">
                          {item.isSettled || accountTypeTab === 'عادي' || effectiveType === 'عادي'
                            ? '0 ج.م'
                            : formatCurrency(
                                item.hasExcessDebt
                                  ? item.excessDebt
                                  : baseAmount > 0
                                  ? baseAmount
                                  : (item.debtBreakdown?.invoicesDebt || 0) + (item.debtBreakdown?.otherDebt || 0)
                              )}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">قبل السداد</span>
                        <span className="font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                          {item.isSettled || accountTypeTab === 'عادي' || effectiveType === 'عادي'
                            ? '0 ج.م'
                            : formatCurrency(item.finalAmount)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">المسدد</span>
                        <span className="font-mono font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                          {formatCurrency(item.paidAmount)}
                        </span>
                      </div>
                    </div>

                    {accountTypeTab === 'مدين' && !item.isSettled && (item.debtBreakdown?.hasInvoices || item.debtBreakdown?.hasOtherDebt || item.debtBreakdown?.hasCarriedDebt) && (
                      <div className="flex items-center">
                        <ClientDebtBreakdownChip
                          debtBreakdown={item.debtBreakdown}
                          paidAmount={item.paidAmount}
                          remainingDebt={item.remainingDebt}
                          clientName={client.name}
                        />
                      </div>
                    )}

                    {/* Commission Control if active */}
                    {!(accountTypeTab === 'عادي' || effectiveType === 'عادي' || item.isSettled || (baseAmount === 0 && item.remainingDebt <= 0 && item.creditAmount <= 0) || item.hasExcessDebt || item.hasOnlyPresetCommission) && (
                      <div className="flex">
                        <ClientCommissionControl
                          compact
                          baseAmount={baseAmount}
                          mode={item.effectiveMode || commissionMode}
                          factor={commissionPercent}
                          onToggleMode={() => handleToggleCommissionMode(client, item.effectiveMode || commissionMode, commissionPercent)}
                          onChangeFactor={(val) => handleChangeCommissionPercent(client, val)}
                        />
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleOpenPayment(item)}
                        className="btn-interactive flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span>سداد</span>
                      </button>
                      <button
                        onClick={() => setSelectedClientForStatement(item)}
                        className="btn-interactive px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>كشف</span>
                      </button>
                      {onOpenClientDetails && (
                        <button
                          type="button"
                          onClick={() => onOpenClientDetails(client.id)}
                          className="btn-interactive p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                          title="صفحة تفاصيل العميل واليوميات"
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            setModalData({ client });
                            setActiveModal('editClient');
                          }}
                          className="btn-interactive p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400"
                          title="تعديل بيانات العميل"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => handleOpenWhatsAppChat(item)}
                        className="btn-interactive p-2 rounded-xl bg-emerald-600 text-white"
                        title="واتساب"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleCopyWhatsAppMessage(item)}
                        className="btn-interactive p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400"
                        title="نسخ"
                      >
                        {copiedClientId === client.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Mobile Totals Summary Bar */}
              <div className="p-3.5 bg-slate-100/90 dark:bg-slate-800/90 flex items-center justify-between gap-2 text-xs font-black">
                <span className="text-slate-700 dark:text-slate-200">
                  الإجمالي ({filteredAccounts.length} عميل)
                </span>
                <span className={`font-mono text-sm ${
                  accountTypeTab === 'مدين'
                    ? 'text-rose-700 dark:text-rose-300'
                    : accountTypeTab === 'دائن'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-blue-700 dark:text-blue-300'
                }`} dir="ltr">
                  {accountTypeTab === 'مدين'
                    ? formatCurrency(summaryTotals.totalRemaining)
                    : accountTypeTab === 'دائن'
                    ? formatCurrency(summaryTotals.totalCredit)
                    : '0 ج.م'}
                </span>
              </div>
            </div>

            {/* Desktop Wide Table (xl+) */}
            <div className="hidden xl:block overflow-x-auto">
            <table className="w-full text-right border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100/90 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 text-xs font-black border-b border-slate-200 dark:border-slate-800">
                  <th className="py-3.5 px-3 w-11 text-center">#</th>
                  <th className="py-3.5 px-3 min-w-[175px]">اسم العميل</th>
                  <th className="py-3.5 px-3 min-w-[265px]">أرقام وخطوط العميل</th>
                  <th className="py-3.5 px-3 min-w-[125px] text-blue-700 dark:text-blue-300">
                    المبلغ قبل العمولة
                  </th>
                  <th className="py-3.5 px-3 min-w-[180px]">ضبط العمولة (% / خصم / إضافة)</th>
                  <th className="py-3.5 px-3 min-w-[140px] text-slate-900 dark:text-white bg-slate-200/60 dark:bg-slate-800/60 font-black">
                    المبلغ الأساسي (قبل السداد)
                  </th>
                  <th className={`py-3.5 px-3 min-w-[160px] ${
                    accountTypeTab === 'مدين'
                      ? 'text-rose-700 dark:text-rose-300 bg-rose-50/50 dark:bg-rose-950/20'
                      : accountTypeTab === 'دائن'
                      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'text-blue-700 dark:text-blue-300 bg-blue-50/50 dark:bg-blue-950/20'
                  }`}>
                    {accountTypeTab === 'مدين' 
                      ? 'المتبقي المطلوب (بعد السداد)' 
                      : accountTypeTab === 'دائن' 
                      ? 'الرصيد الدائن المتبقي (بعد الصرف)' 
                      : 'حالة الحساب والرصيد'}
                  </th>
                  <th className="py-3.5 px-3 w-20 text-center">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedAccounts.map((item, index) => {
                  const { client, wallets, baseAmount, commissionMode, commissionPercent, commissionAmount, finalAmount } = item;
                  const rowNum = (safeAccountsPage - 1) * ITEMS_PER_PAGE + index + 1;

                  return (
                    <tr
                      key={client.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors group"
                    >
                      {/* Row index */}
                      <td className="py-4 px-5 text-center font-mono text-xs sm:text-sm text-slate-400">
                        {rowNum}
                      </td>

                      {/* Client Identity */}
                      <td className="py-4 px-5">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl text-white font-bold text-sm flex items-center justify-center shrink-0 shadow-xs ${
                            item.clientType === 'مدين'
                              ? 'bg-gradient-to-tr from-slate-900 to-rose-900'
                              : 'bg-gradient-to-tr from-slate-900 to-emerald-900'
                          }`}>
                            {client.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-black text-slate-900 dark:text-white text-sm sm:text-base leading-tight">
                                {client.name}
                              </span>

                              {/* 2 Buttons to change classification: عادي / مدين، أو شارة دائن إذا كان دائناً */}
                              {(item.effectiveClientType || item.clientType) === 'دائن' ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-600 text-white shadow-2xs flex items-center gap-1" title="عميل دائن: له رصيد مستحق ناتج عن سداد مبلغ أكبر من الدين المستحق">
                                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                                  <span>دائن (له رصيد)</span>
                                </span>
                              ) : (
                                <div className="flex items-center gap-0.5 bg-slate-200/90 dark:bg-slate-800 p-0.5 rounded-lg text-[10px] font-bold">
                                  <button
                                    type="button"
                                    disabled={item.remainingDebt > 0 || item.hasExcessDebt || (item.effectiveClientType || item.clientType) === 'مدين'}
                                    onClick={() => handleSetClientType(client, 'عادي')}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-black transition-all ${
                                      (item.effectiveClientType || item.clientType) === 'عادي'
                                        ? 'bg-blue-600 text-white shadow-2xs cursor-default'
                                        : (item.remainingDebt > 0 || item.hasExcessDebt || (item.effectiveClientType || item.clientType) === 'مدين')
                                        ? 'text-slate-400 dark:text-slate-600 opacity-40 cursor-not-allowed'
                                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                                    }`}
                                    title={
                                      (item.remainingDebt > 0 || item.hasExcessDebt || (item.effectiveClientType || item.clientType) === 'مدين')
                                        ? 'مقفل: يتحول العميل إلى عادي تلقائياً بمجرد سداد كامل المديونية'
                                        : 'تحديد كـ عادي (حساب خالص)'
                                    }
                                  >
                                    عادي
                                  </button>
                                  <button
                                    type="button"
                                    disabled={(item.effectiveClientType || item.clientType) === 'مدين' || item.remainingDebt <= 0}
                                    onClick={() => handleSetClientType(client, 'مدين')}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-black transition-all ${
                                      (item.effectiveClientType || item.clientType) === 'مدين'
                                        ? 'bg-rose-600 text-white shadow-2xs cursor-default'
                                        : item.remainingDebt <= 0
                                        ? 'text-slate-400 dark:text-slate-600 opacity-40 cursor-not-allowed'
                                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                                    }`}
                                    title={
                                      item.remainingDebt <= 0
                                        ? 'العميل حسابه خالص (0 ج.م) - لا يمكن تحويله إلى مدين إلا إذا كان عليه فلوس أو تم شحن رصيد له'
                                        : 'تحديد كـ مدين'
                                    }
                                  >
                                    مدين
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>{wallets.length} {wallets.length === 1 ? 'رقم مسجل' : 'أرقام مسجلة'}</span>
                              {canEdit && (() => {
                                const isReg = normalizeClientTier(client.clientTier) === 'regular';
                                return (
                                  <button
                                    type="button"
                                    onClick={() => handleSetClientTier(client, isReg ? 'vip' : 'regular')}
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black border transition-colors ${
                                      isReg
                                        ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800 hover:bg-red-100'
                                        : 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 hover:bg-blue-100'
                                    }`}
                                    title={isReg ? 'اضغط للتحويل إلى كبار عملاء' : 'اضغط للتحويل إلى عميل عادي'}
                                  >
                                    {isReg ? 'عميل عادي ⇄' : 'كبار عملاء ⇄'}
                                  </button>
                                );
                              })()}
                            </div>

                            {(item.supplierAttributions?.length > 0 || item.rerouteAttributions?.length > 0) && (
                              <SupplierAttributionBadges
                                compact
                                className="mt-1"
                                supplierAttributions={item.supplierAttributions}
                                rerouteAttributions={item.rerouteAttributions}
                              />
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Client Wallets & Breakdown (collapses >3 wallets into searchable Popover) */}
                      <td className="py-4 px-4 align-top">
                        <ClientWalletsCompactList
                          client={client}
                          wallets={filterClientWalletsForQuery(client, wallets, searchQuery)}
                          onQuickRecharge={handleQuickRecharge}
                          maxInline={3}
                        />
                      </td>

                      {/* Amount before commission (المبلغ قبل العمولة) */}
                      <td className="py-4 px-5 align-top">
                        <div className="font-mono text-base sm:text-[17px] font-black text-blue-700 dark:text-blue-300 whitespace-nowrap" dir="ltr">
                          {item.isSettled || accountTypeTab === 'عادي' || (item.effectiveClientType || item.clientType) === 'عادي' || (baseAmount === 0 && item.remainingDebt <= 0 && item.creditAmount <= 0)
                            ? '0 ج.م'
                            : formatCurrency(
                                item.hasExcessDebt
                                  ? item.excessDebt
                                  : baseAmount > 0
                                  ? baseAmount
                                  : (item.debtBreakdown?.invoicesDebt || 0) + (item.debtBreakdown?.otherDebt || 0)
                              )}
                        </div>
                        {accountTypeTab === 'مدين' && !item.isSettled && (item.debtBreakdown?.hasInvoices || item.debtBreakdown?.hasOtherDebt) && (
                          <span className="block text-[10px] font-black text-slate-500 dark:text-slate-400 mt-0.5 max-w-[165px] leading-snug">
                            {baseAmount > 0 && item.debtBreakdown?.hasInvoices
                              ? `أصل الشحن (${item.debtBreakdown.invoicesCount} فاتورة منفصلة)`
                              : item.debtBreakdown?.hasInvoices
                              ? `فواتير بيع (${item.debtBreakdown.invoicesCount})`
                              : 'دين محوّل'}
                          </span>
                        )}
                      </td>

                      {/* Commission Settings (معامل ونوع العمولة) */}
                      <td className="py-4 px-5">
                        {accountTypeTab === 'عادي' || (item.effectiveClientType || item.clientType) === 'عادي' || item.isSettled || (baseAmount === 0 && item.remainingDebt <= 0 && item.creditAmount <= 0) || (item.finalAmount === 0 && item.remainingDebt <= 0) ? (
                          <div className="flex items-center gap-1.5 text-slate-400 dark:text-slate-500 text-xs font-bold">
                            <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-200/60 dark:border-slate-700">
                              -
                            </span>
                            <span className="text-[11px] text-slate-400">لا تنطبق (خالص)</span>
                          </div>
                        ) : baseAmount === 0 && (item.debtBreakdown?.hasInvoices || item.debtBreakdown?.hasOtherDebt) ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-xl text-[11px] font-black bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                            {item.debtBreakdown?.hasInvoices ? 'فواتير (بدون عمولة)' : 'دين محوّل (بدون عمولة)'}
                          </span>
                        ) : item.hasExcessDebt ? (
                          <div className="flex items-center gap-1.5">
                            <span className="px-2.5 py-1 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 shadow-2xs">
                              صافي نقدي (بدون عمولة أو خصم)
                            </span>
                          </div>
                        ) : item.hasOnlyPresetCommission ? (
                          (() => {
                            const uniquePresetMap = new Map();
                            (item.presetCommissionTx || []).forEach(ptx => {
                              const mode = ptx.clientCommissionMode || 'none';
                              const factor = ptx.clientCommissionFactor || '1';
                              const amt = Number(ptx.clientCommissionAmt) || Math.abs((Number(ptx.rawAmount) || 0) - (Number(ptx.amount) || 0));
                              const key = mode === 'none' ? 'none' : `${mode}_${factor}`;
                              const prev = uniquePresetMap.get(key) || { mode, factor, amt: 0 };
                              prev.amt += amt;
                              uniquePresetMap.set(key, prev);
                            });
                            return (
                              <div className="flex flex-wrap items-center gap-1">
                                {Array.from(uniquePresetMap.values()).map((entry, pIdx) => (
                                  <span
                                    key={pIdx}
                                    className={`px-2 py-1 rounded-xl text-[11px] font-black border ${
                                      entry.mode === 'add'
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                        : entry.mode === 'deduct'
                                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {entry.mode === 'none'
                                      ? 'بدون عمولة'
                                      : `× ${entry.factor} (${entry.mode === 'add' ? '+' : '-'}${formatCurrency(entry.amt)})`}
                                  </span>
                                ))}
                              </div>
                            );
                          })()
                        ) : (
                          <ClientCommissionControl
                            compact
                            baseAmount={baseAmount}
                            mode={item.effectiveMode || commissionMode}
                            factor={commissionPercent}
                            onToggleMode={() => handleToggleCommissionMode(client, item.effectiveMode || commissionMode, commissionPercent)}
                            onChangeFactor={(val) => handleChangeCommissionPercent(client, val)}
                          />
                        )}
                      </td>

                      {/* NEW COLUMN: المبلغ الأساسي (قبل السداد) */}
                      <td className="py-4 px-5 align-top bg-slate-50/70 dark:bg-slate-800/40 font-mono">
                        <div className="text-base sm:text-[17px] font-black text-slate-900 dark:text-white whitespace-nowrap" dir="ltr">
                          {item.isSettled || accountTypeTab === 'عادي' || (item.effectiveClientType || item.clientType) === 'عادي' || (baseAmount === 0 && item.remainingDebt <= 0 && item.creditAmount <= 0)
                            ? '0 ج.م'
                            : formatCurrency(item.finalAmount)}
                        </div>
                        {accountTypeTab === 'مدين' && !item.isSettled && (item.debtBreakdown?.hasInvoices || item.debtBreakdown?.hasOtherDebt || item.debtBreakdown?.hasCarriedDebt) ? (
                          <span
                            title={[
                              item.debtBreakdown.hasRecharges ? `رصيد ${formatCurrency(item.debtBreakdown.rechargeDebt)}` : null,
                              item.debtBreakdown.hasInvoices ? `فواتير ${formatCurrency(item.debtBreakdown.invoicesDebt)}` : null,
                              item.debtBreakdown.hasCarriedDebt ? `سابق ${formatCurrency(item.debtBreakdown.carriedDebt)}` : null,
                              item.debtBreakdown.hasOtherDebt ? `محوّل ${formatCurrency(item.debtBreakdown.otherDebt)}` : null
                            ].filter(Boolean).join(' + ')}
                            className="block font-sans text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-0.5 max-w-[180px] truncate"
                          >
                            {[
                              item.debtBreakdown.hasRecharges ? 'رصيد' : null,
                              item.debtBreakdown.hasInvoices ? `فواتير (${item.debtBreakdown.invoicesCount || 1})` : null,
                              item.debtBreakdown.hasCarriedDebt ? 'سابق' : null,
                              item.debtBreakdown.hasOtherDebt ? 'محوّل' : null
                            ].filter(Boolean).join(' + ')}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block mt-0.5">
                            {item.isSettled || accountTypeTab === 'عادي' || (item.effectiveClientType || item.clientType) === 'عادي'
                              ? 'حساب خالص (0 ج.م)'
                              : item.hasExcessDebt 
                              ? 'المبلغ الزائد من المحل' 
                              : accountTypeTab === 'مدين' 
                              ? 'المستحق بعد العمولة' 
                              : 'الرصيد الدائن المستحق'}
                          </span>
                        )}
                      </td>

                      {/* Amount after payment & Net balance (المتبقي المطلوب بعد السداد) */}
                      <td className={`py-4 px-5 align-top ${
                        accountTypeTab === 'مدين' ? 'bg-rose-50/40 dark:bg-rose-950/20' : 'bg-emerald-50/40 dark:bg-emerald-950/20'
                      }`}>
                        {accountTypeTab === 'مدين' ? (
                          item.isSettled ? (
                            <div>
                              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-black text-sm whitespace-nowrap">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                <span>خالص بالكامل (0 ج.م)</span>
                              </div>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">
                                المطلوب: {formatCurrency(item.finalAmount)} • تم سداد: {formatCurrency(item.paidAmount)}
                              </span>
                            </div>
                          ) : (
                            <div className="space-y-1 max-w-[215px]">
                              <div className="font-mono text-lg font-black text-rose-700 dark:text-rose-300 whitespace-nowrap" dir="ltr">
                                {formatCurrency(item.remainingDebt)}
                              </div>
                              {(item.debtBreakdown?.hasInvoices || item.debtBreakdown?.hasOtherDebt || item.debtBreakdown?.hasCarriedDebt) && (
                                <ClientDebtBreakdownChip
                                  debtBreakdown={item.debtBreakdown}
                                  paidAmount={item.paidAmount}
                                  remainingDebt={item.remainingDebt}
                                  clientName={client.name}
                                />
                              )}
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold block whitespace-nowrap">
                                {item.paidAmount > 0 ? `تم سداد: ${formatCurrency(item.paidAmount)}` : 'مطلوب سداده بالكامل'}
                              </span>
                            </div>
                          )
                        ) : (accountTypeTab === 'عادي' || item.isSettled) ? (
                          <div>
                            <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-black text-sm">
                              <CheckCircle2 className="w-4 h-4 text-blue-600" />
                              <span>خالص بالكامل (0 ج.م)</span>
                            </div>
                            <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5">
                              لا توجد مديونيات أو مستحقات نشطة
                            </span>
                          </div>
                        ) : (
                          /* Creditor Tab (دائن) */
                          <div>
                            <div className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                              {formatCurrency(item.creditAmount > 0 ? item.creditAmount : item.finalAmount)}
                            </div>
                            <span className="text-[10px] text-emerald-800 dark:text-emerald-300 font-bold block mt-0.5">
                              {item.creditAmount > 0
                                ? `له رصيد دائن (مسدد بزيادة +${formatCurrency(item.creditAmount)})`
                                : 'رصيد دائن مستحق للعميل'}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-3 text-center">
                        <div className="flex items-center justify-center">
                          <Popover
                            variant="menu"
                            size="sm"
                            placement="bottom-end"
                            closeOnContentClick
                            className="p-1.5 w-52 max-w-[calc(100vw-2rem)]"
                            trigger={({ triggerProps, isOpen }) => (
                              <button
                                type="button"
                                {...triggerProps}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  triggerProps.onClick?.(e);
                                }}
                                title="إجراءات العميل"
                                aria-label={`إجراءات ${client.name}`}
                                className={`btn-interactive p-2 rounded-xl border transition-colors ${
                                  isOpen
                                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            )}
                          >
                            {({ close }) => (
                              <div className="space-y-0.5" dir="rtl" onClick={(e) => e.stopPropagation()}>
                                <PopoverItem
                                  tone="success"
                                  icon={<Wallet className="w-4 h-4" />}
                                  onClick={() => {
                                    close();
                                    handleOpenPayment(item);
                                  }}
                                >
                                  تسجيل سداد
                                </PopoverItem>
                                <PopoverItem
                                  icon={<Eye className="w-4 h-4" />}
                                  onClick={() => {
                                    close();
                                    setSelectedClientForStatement(item);
                                  }}
                                >
                                  عرض كشف الحساب
                                </PopoverItem>
                                {onOpenClientDetails && (
                                  <PopoverItem
                                    icon={<FileText className="w-4 h-4" />}
                                    onClick={() => {
                                      close();
                                      onOpenClientDetails(client.id);
                                    }}
                                  >
                                    تفاصيل العميل واليوميات
                                  </PopoverItem>
                                )}
                                {canEdit && (
                                  <PopoverItem
                                    icon={<Edit2 className="w-4 h-4" />}
                                    onClick={() => {
                                      close();
                                      setModalData({ client });
                                      setActiveModal('editClient');
                                    }}
                                  >
                                    تعديل بيانات العميل
                                  </PopoverItem>
                                )}
                                <PopoverSeparator />
                                <PopoverItem
                                  tone="success"
                                  icon={<MessageCircle className="w-4 h-4" />}
                                  onClick={() => {
                                    close();
                                    handleOpenWhatsAppChat(item);
                                  }}
                                >
                                  إرسال عبر واتساب
                                </PopoverItem>
                                <PopoverItem
                                  icon={copiedClientId === client.id ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                                  onClick={() => {
                                    close();
                                    handleCopyWhatsAppMessage(item);
                                  }}
                                >
                                  {copiedClientId === client.id ? 'تم النسخ' : 'نسخ ملخص الحساب'}
                                </PopoverItem>
                              </div>
                            )}
                          </Popover>
                        </div>
                      </td>

                    </tr>
                  );
                })}
              </tbody>

              {/* Exact Styled Footer Summary */}
              <tfoot>
                <tr className="bg-slate-100/90 dark:bg-slate-800/90 border-t-2 border-slate-300 dark:border-slate-700 font-black">
                  <td className="py-4 px-5 text-center text-xs">∑</td>
                  <td className="py-4 px-5 text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    الإجمالي العام ({filteredAccounts.length} عميل)
                  </td>
                  <td className="py-4 px-5 text-xs sm:text-sm text-slate-500">
                    {summaryTotals.totalWalletsCount} خط مسجل
                  </td>
                  <td className="py-4 px-5 font-mono text-lg text-blue-700 dark:text-blue-300" dir="ltr">
                    {formatCurrency(summaryTotals.totalBase)}
                  </td>
                  <td className="py-4 px-5 font-mono text-sm text-slate-700 dark:text-slate-300" dir="ltr">
                    {summaryTotals.totalCommission >= 0 ? '+' : ''}{formatCurrency(summaryTotals.totalCommission)}
                  </td>
                  <td className="py-4 px-5 font-mono text-lg text-slate-900 dark:text-white bg-slate-200/50 dark:bg-slate-800/70" dir="ltr">
                    {formatCurrency(summaryTotals.totalFinal)}
                  </td>
                  <td className={`py-4 px-5 font-mono text-xl ${
                    accountTypeTab === 'مدين'
                      ? 'text-rose-700 dark:text-rose-300 bg-rose-100/50 dark:bg-rose-900/30'
                      : accountTypeTab === 'دائن'
                      ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-100/50 dark:bg-emerald-900/30'
                      : 'text-blue-700 dark:text-blue-300 bg-blue-100/50 dark:bg-blue-900/30'
                  }`} dir="ltr">
                    {accountTypeTab === 'مدين'
                      ? formatCurrency(summaryTotals.totalRemaining)
                      : accountTypeTab === 'دائن'
                      ? formatCurrency(summaryTotals.totalCredit)
                      : '0 ج.م'}
                  </td>
                  <td className="py-4 px-5 text-center text-xs text-slate-400">-</td>
                </tr>
              </tfoot>
            </table>
            </div>

            {/* Live Accounts Pagination (بحد أقصى 10 صفوف لكل صفحة) */}
            {renderPagination(safeAccountsPage, totalAccountsPages, filteredAccounts.length, setAccountsPage, 'عميل')}
          </div>
        )}

      </div>
      )}

      {/* 5. Always Right Sheet Drawer starting flush at top-right: Detailed Account Statement for Single Client */}
      {selectedClientForStatement && typeof document !== 'undefined' && createPortal(
        <div data-modal-overlay="true" className="fixed inset-0 z-[9999] overflow-hidden" dir="rtl">
          {/* Backdrop Overlay */}
          <div 
            className={`fixed inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity ${
              closingStatementSheet ? 'animate-right-sheet-backdrop-out' : 'animate-right-sheet-backdrop'
            }`}
            onClick={handleCloseStatementSheet}
          />

          <div className={`fixed top-0 bottom-0 right-0 z-10 h-full max-h-dvh w-full max-w-full sm:max-w-2xl md:max-w-3xl lg:max-w-6xl xl:max-w-7xl bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden rounded-none sm:rounded-l-3xl ${
            closingStatementSheet ? 'animate-right-sheet-out' : 'animate-right-sheet'
          }`}>
              {/* Mobile Drag Handle Indicator */}
              <div className="sm:hidden w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto my-2 shrink-0" />
              
              {/* Header */}
              <div className="p-3.5 sm:p-5 border-b border-slate-200 dark:border-slate-800 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white dark:bg-slate-900">
                <div className="flex items-start sm:items-center justify-between gap-2.5 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center font-bold shadow-xs shrink-0">
                      <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <h3 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white truncate">
                          كشف حساب العميل: {selectedClientForStatement.client.name}
                        </h3>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                          selectedClientForStatement.creditAmount > 0
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                            : selectedClientForStatement.remainingDebt > 0
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                            : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                        }`}>
                          {selectedClientForStatement.creditAmount > 0
                            ? 'دائن'
                            : selectedClientForStatement.remainingDebt > 0
                            ? 'مدين'
                            : 'خالص'}
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        كشف حساب منظم: تسلسل العمليات زمنيًا، سجل الشحنات، وسجل السداد
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={handleCloseStatementSheet}
                    className="sm:hidden p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                    title="إغلاق اللوحة الجانبية"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {selectedClientForStatement.remainingDebt > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetClient = selectedClientForStatement;
                        handleCloseStatementSheet();
                        setTimeout(() => handleOpenPayment(targetClient), 240);
                      }}
                      className="btn-interactive flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs"
                      title="تسجيل سداد دفعة لهذا العميل"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>تسجيل سداد</span>
                    </button>
                  )}

                  <button
                    onClick={handleCloseStatementSheet}
                    className="hidden sm:inline-flex p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    title="إغلاق اللوحة الجانبية"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Sheet Body */}
              <div className="p-3.5 sm:p-6 space-y-4 flex-1 flex flex-col overflow-y-auto overflow-x-hidden min-h-0">
                {/* Financial Summary: 3 Clean KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
              {/* 1. Total Recharges & Invoices */}
              <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 block mb-0.5">إجمالي الشحنات والفواتير</span>
                  <strong className="font-mono text-lg font-black text-blue-700 dark:text-blue-300" dir="ltr">
                    +{formatCurrency(selectedClientForStatement.finalAmount || statementClientData?.totalRechargesAmount || selectedClientForStatement.baseAmount)}
                  </strong>
                  {selectedClientForStatement.debtBreakdown?.hasInvoices && (
                    <span className="block text-[10px] font-black text-amber-700 dark:text-amber-300 mt-0.5">
                      رصيد: {formatCurrency(selectedClientForStatement.debtBreakdown.rechargeDebt)} + فواتير: {formatCurrency(selectedClientForStatement.debtBreakdown.invoicesDebt)}
                    </span>
                  )}
                  {!selectedClientForStatement.debtBreakdown?.hasInvoices &&
                    statementClientData?.totalNetRechargesAmount > 0 &&
                    Math.abs((statementClientData.totalRechargesAmount || 0) - statementClientData.totalNetRechargesAmount) > 0.009 && (
                      <span className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                        بعد العمولة (المطلوب): {formatCurrency(statementClientData.totalNetRechargesAmount)}
                      </span>
                    )}
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200">
                  {statementClientData?.recharges?.length || 0} شحنة
                </span>
              </div>

              {/* 2. Total Payments */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block mb-0.5">إجمالي المسدد</span>
                  <strong className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                    -{formatCurrency(statementClientData?.totalPaymentsAmount || selectedClientForStatement.paidAmount)}
                  </strong>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
                  {statementClientData?.payments?.length || 0} سداد
                </span>
              </div>

              {/* 3. Final Running Balance */}
              <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                selectedClientForStatement.creditAmount > 0
                  ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                  : selectedClientForStatement.remainingDebt > 0
                  ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-200'
                  : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
              }`}>
                <div>
                  <span className="text-[11px] font-bold block mb-0.5">
                    {selectedClientForStatement.creditAmount > 0
                      ? 'رصيد دائن للعميل'
                      : selectedClientForStatement.remainingDebt > 0
                      ? 'الصافي المتبقي مطلوب'
                      : 'حالة الحساب'}
                  </span>
                  <strong className="font-mono text-lg font-black" dir="ltr">
                    {selectedClientForStatement.creditAmount > 0
                      ? `+${formatCurrency(selectedClientForStatement.creditAmount)}`
                      : selectedClientForStatement.remainingDebt > 0
                      ? formatCurrency(selectedClientForStatement.remainingDebt)
                      : 'خالص (0 ج.م)'}
                  </strong>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 shadow-2xs">
                  {selectedClientForStatement.creditAmount > 0 ? 'له رصيد' : selectedClientForStatement.remainingDebt > 0 ? 'مطلوب سداده' : 'مسدد بالكامل'}
                </span>
              </div>
            </div>

            {/* Sub-tab Navigation: 3 Distinct, Mutually-Exclusive Tabs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl text-xs font-bold shrink-0">
              <button
                type="button"
                onClick={() => {
                  setStatementModalTab('steps');
                  setStatementModalPage(1);
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  statementModalTab === 'steps'
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm border border-blue-200/80 dark:border-blue-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>تسلسل وترتيب العمليات (خطوة بخطوة)</span>
                <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                  {statementClientData?.chronologicalSteps?.length || 0}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatementModalTab('recharges');
                  setStatementModalPage(1);
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  statementModalTab === 'recharges'
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm border border-blue-200/80 dark:border-blue-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>شحنات الخطوط</span>
                <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                  {statementClientData?.recharges?.length || 0}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatementModalTab('payments');
                  setStatementModalPage(1);
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  statementModalTab === 'payments'
                    ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm border border-emerald-200/80 dark:border-emerald-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>سجل المدفوعات والسداد</span>
                <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                  {statementClientData?.payments?.length || 0}
                </span>
              </button>
            </div>

            {/* Modal Body: Active Tab Content ONLY (No Duplication!) */}
            <div className="overflow-auto flex-1 w-full min-w-0 min-h-[220px] border border-slate-200 dark:border-slate-800 rounded-2xl">
              
              {/* TAB 1: Sequential Steps Ledger (تسلسل وترتيب العمليات خطوة بخطوة) */}
              {statementModalTab === 'steps' && (
                <div>
                  {(!activeStatementList || activeStatementList.length === 0) ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      لا توجد خطوات مسجلة لهذا العميل حتى الآن.
                    </div>
                  ) : (
                    <table className="w-full text-right text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2.5 px-3 w-16 text-center">الخطوة</th>
                          <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                          <th className="py-2.5 px-3 min-w-[140px]">نوع العملية</th>
                          <th className="py-2.5 px-3 min-w-[120px] text-blue-700 dark:text-blue-300">المبلغ المشحون (+)</th>
                          <th className="py-2.5 px-3 min-w-[120px] text-emerald-700 dark:text-emerald-300">المبلغ المسدد (-)</th>
                          <th className="py-2.5 px-3 min-w-[160px] text-slate-900 dark:text-white bg-slate-200/50 dark:bg-slate-750 font-black">الرصيد بعد الحركة (المتبقي)</th>
                          <th className="py-2.5 px-3 min-w-[180px]">البيان / طريقة الدفع / الملاحظات</th>
                          <th className="py-2.5 px-3 w-14 text-center">إجراء</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedStatementList.map((step, idx) => {
                          const isRec = step.operationCategory === 'recharge' || step.cycleType?.includes('شحن');
                          const { rawRechargeAmt, netRechargeAmt, hasCommissionDiff } = resolveArchiveRechargeAmounts(step);
                          const paidAmt = !isRec ? (Number(step.amountPaid) || 0) : 0;
                          const isNormal = step.balanceAfter === 0;
                          const isDebtor = step.balanceAfter > 0;
                          const livePayTx = !isRec ? livePaymentTxMap.get(step.transactionId || step.id) : null;
                          const isDupPayment = Boolean(livePayTx && duplicatePaymentTxIdSet.has(livePayTx.id));

                          return (
                            <tr
                              key={step.id || idx}
                              className={`transition-colors ${
                                isDupPayment
                                  ? 'bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                                  : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center">
                                <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                  #{step.stepNumber || idx + 1}
                                </span>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(step.date)}</div>
                                <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-blue-500" />
                                  <span>{step.time || formatTimeArabic(step.date)}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-bold">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                                    isRec
                                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                      : step.cycleType?.includes('فائض')
                                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                  }`}>
                                    {isRec ? <ArrowDownToLine className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                                    <span>{step.cycleType || (isRec ? 'شحن رصيد للخط' : 'سداد دفعة من الحساب')}</span>
                                  </span>
                                  {isDupPayment && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                      <span>مكررة محتملة</span>
                                    </span>
                                  )}
                                  {(() => {
                                    const supAttr = extractSupplierAttribution(step);
                                    const rerouteAudit = getRerouteAuditText(step, {
                                      treasuryHistory: treasury?.history,
                                      clientName: selectedClientForStatement?.client?.name
                                    });
                                    return (
                                      <>
                                        {isInstapayFundedRecord(step) && (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                            <span>من إنستاباي</span>
                                          </span>
                                        )}
                                        {supAttr && (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                            <Truck className="w-2.5 h-2.5" />
                                            <span>محوّل من {supAttr.supplierName}</span>
                                          </span>
                                        )}
                                        {rerouteAudit && (
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                            <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                            <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                                          </span>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold">
                                {rawRechargeAmt > 0 ? (
                                  <div>
                                    <span className="text-blue-700 dark:text-blue-300 font-black text-xs sm:text-sm" dir="ltr">
                                      +{formatCurrency(rawRechargeAmt)}
                                    </span>
                                    {hasCommissionDiff && (
                                      <span className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5" dir="ltr">
                                        بعد العمولة: {formatCurrency(netRechargeAmt)}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-300 dark:text-slate-600">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold">
                                {paidAmt > 0 ? (
                                  <span className="text-emerald-700 dark:text-emerald-300 font-black text-xs sm:text-sm" dir="ltr">
                                    -{formatCurrency(paidAmt)}
                                  </span>
                                ) : (
                                  <span className="text-slate-300 dark:text-slate-600">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold bg-slate-50/50 dark:bg-slate-800/30">
                                {isNormal ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                    <Check className="w-3 h-3" />
                                    <span>خالص (0 ج.م)</span>
                                  </span>
                                ) : isDebtor ? (
                                  <div>
                                    <div className="font-mono text-xs sm:text-sm font-black text-rose-700 dark:text-rose-300" dir="ltr">
                                      {formatCurrency(step.balanceAfter)}
                                    </div>
                                    <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold block mt-0.5">
                                      متبقي مطلوب (مدين)
                                    </span>
                                  </div>
                                ) : (
                                  <div>
                                    <div className="font-mono text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                                      +{formatCurrency(Math.abs(step.balanceAfter))}
                                    </div>
                                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block mt-0.5">
                                      رصيد دائن للعميل
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 text-[11px] max-w-xs truncate" title={step.notes}>
                                {formatRerouteNotesText(step.notes) || (step.walletPhone ? `شحن لرقم ${formatPhone(step.walletPhone)}` : (step.paymentMethod ? `دفع: ${getPaymentMethodLabel(step.paymentMethod)}` : '-'))}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {isOwnerMode && canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => setDateShiftModalState({ records: [step], clientName: selectedClientForStatement?.client?.name || '' })}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                      title="تعديل تاريخ هذه العملية"
                                    >
                                      <Calendar className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDelete && livePayTx ? (
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePayment(livePayTx)}
                                      className={`p-1.5 rounded-lg transition-colors ${
                                        isDupPayment
                                          ? 'text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70'
                                          : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                      }`}
                                      title={isDupPayment ? 'إلغاء الدفعة المكررة وعكس أثرها' : 'إلغاء حركة السداد وعكس أثرها'}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  ) : (!isOwnerMode || !canEdit) ? (
                                    <span className="text-slate-300 dark:text-slate-700">-</span>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* TAB 2: Recharges Log ONLY */}
              {statementModalTab === 'recharges' && (
                <div>
                  {(!activeStatementList || activeStatementList.length === 0) ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      لا توجد عمليات شحن مسجلة لهذا العميل.
                    </div>
                  ) : (
                    <table className="w-full text-right text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">#</th>
                          <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                          <th className="py-2.5 px-3 min-w-[170px]">رقم الخط / المحفظة</th>
                          <th className="py-2.5 px-3 min-w-[130px] text-blue-700 dark:text-blue-300">مبلغ الشحن (+)</th>
                          <th className="py-2.5 px-3 min-w-[110px]">حالة الدورة</th>
                          <th className="py-2.5 px-3 min-w-[180px]">البيان / الملاحظات</th>
                          <th className="py-2.5 px-3 w-28 text-center">إجراء</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedStatementList.map((tx, idx) => {
                          const rowNum = (safeStatementModalPage - 1) * ITEMS_PER_PAGE + idx + 1;
                          return (
                            <tr key={tx.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="py-2.5 px-3 text-center font-mono text-slate-400">{rowNum}</td>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(tx.date)}</div>
                                <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-blue-500" />
                                  <span>{tx.time || formatTimeArabic(tx.date)}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-mono font-bold text-slate-900 dark:text-white flex items-center gap-1.5" dir="ltr">
                                  <Smartphone className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                  <span>{tx.walletPhone ? formatPhone(tx.walletPhone) : 'خط العميل'}</span>
                                </div>
                                {tx.walletLabel && (
                                  <span className="text-[10px] text-slate-400 block mt-0.5">{tx.walletLabel}</span>
                                )}
                                {(() => {
                                  const supAttr = extractSupplierAttribution(tx);
                                  const rerouteAudit = getRerouteAuditText(tx, {
                                    treasuryHistory: treasury?.history,
                                    clientName: selectedClientForStatement?.client?.name
                                  });
                                  return (
                                    <div className="flex flex-wrap items-center gap-1 mt-1">
                                      {isInstapayFundedRecord(tx) && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                          <span>من إنستاباي</span>
                                        </span>
                                      )}
                                      {supAttr && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                          <Truck className="w-2.5 h-2.5" />
                                          <span>محوّل من {supAttr.supplierName}</span>
                                        </span>
                                      )}
                                      {rerouteAudit && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                          <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                          <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-black text-blue-700 dark:text-blue-300 text-sm" dir="ltr">
                                <div>+{formatCurrency(Number(tx.rawAmount) || tx.amount)}</div>
                                {tx.rawAmount > 0 && Math.abs((Number(tx.rawAmount) || 0) - (Number(tx.amount) || 0)) > 0.009 && (
                                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                                    بعد العمولة: {formatCurrency(tx.amount)}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  tx.isSettled
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300'
                                }`}>
                                  {tx.isSettled ? 'تمت تسويته' : 'دورة نشطة'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 text-[11px] max-w-xs truncate" title={tx.notes}>
                                {formatRerouteNotesText(tx.notes) || 'شحن رصيد للخط'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                {(() => {
                                  const liveTx = transactions.find(t => t.id === tx.id && t.type === 'recharge' && !t.isShopWallet);
                                  if (!liveTx || (!canEdit && !canDelete)) return <span className="text-[10px] text-slate-300">—</span>;
                                  return (
                                    <div className="flex items-center justify-center gap-1">
                                      {isOwnerMode && canEdit && (
                                        <button
                                          type="button"
                                          onClick={() => setDateShiftModalState({ records: [liveTx || tx], clientName: selectedClientForStatement?.client?.name || '' })}
                                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                          title="تعديل تاريخ هذه العملية"
                                        >
                                          <Calendar className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {canEdit && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setModalData({ tx: liveTx });
                                            setActiveModal('rerouteRecharge');
                                          }}
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 transition-colors"
                                          title="تعديل مسار ومصدر الشحن"
                                        >
                                          <ArrowLeftRight className="w-3 h-3" />
                                          <span>تعديل المسار</span>
                                        </button>
                                      )}
                                      {canDelete && (
                                        <button
                                          type="button"
                                          onClick={() => promptCancelClientRecharge?.(liveTx)}
                                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 transition-colors"
                                          title="إلغاء العملية بالكامل واسترداد رصيدها"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                          <span>إلغاء العملية</span>
                                        </button>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* TAB 3: Payments Log ONLY */}
              {statementModalTab === 'payments' && (
                <div>
                  {(!activeStatementList || activeStatementList.length === 0) ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      لم يتم تسجيل أي مدفوعات نقدية لهذا العميل حتى الآن.
                    </div>
                  ) : (
                    <table className="w-full text-right text-xs border-collapse">
                      <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-700">
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">#</th>
                          <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                          <th className="py-2.5 px-3 min-w-[130px]">طريقة الدفع</th>
                          <th className="py-2.5 px-3 min-w-[130px] text-emerald-700 dark:text-emerald-300">المبلغ المسدد (-)</th>
                          <th className="py-2.5 px-3 min-w-[150px]">نوع السداد / البيان</th>
                          <th className="py-2.5 px-3 min-w-[180px]">الملاحظات</th>
                          <th className="py-2.5 px-3 w-12 text-center">حذف</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedStatementList.map((p, idx) => {
                          const rowNum = (safeStatementModalPage - 1) * ITEMS_PER_PAGE + idx + 1;
                          const livePayTx = livePaymentTxMap.get(p.transactionId || p.id) || null;
                          const isDupPayment = Boolean(livePayTx && duplicatePaymentTxIdSet.has(livePayTx.id));
                          return (
                            <tr
                              key={p.id || idx}
                              className={`transition-colors ${
                                isDupPayment
                                  ? 'bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                                  : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center font-mono text-slate-400">{rowNum}</td>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(p.date)}</div>
                                <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-emerald-500" />
                                  <span>{p.time || formatTimeArabic(p.date)}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-700 dark:text-slate-300">
                                {getPaymentMethodLabel(p.paymentMethod)}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-black text-emerald-700 dark:text-emerald-300 text-sm" dir="ltr">
                                -{formatCurrency(p.amount)}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                    p.isCreditorPayout
                                      ? 'bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 border-blue-200'
                                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  }`}>
                                    {p.isCreditorPayout ? 'صرف لمستحق دائن' : 'سداد دفعة من الحساب'}
                                  </span>
                                  {isDupPayment && (
                                    <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                      مكررة محتملة
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 text-[11px] max-w-xs truncate" title={p.notes}>
                                {p.notes || (p.isCreditorPayout ? 'صرف وسداد مستحقات للعميل الدائن' : 'سداد دفعة من الحساب')}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {isOwnerMode && canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => setDateShiftModalState({ records: [livePayTx || p], clientName: selectedClientForStatement?.client?.name || '' })}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                      title="تعديل تاريخ حركة السداد"
                                    >
                                      <Calendar className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePayment(livePayTx || { ...p, id: p.transactionId || p.id })}
                                      className={`p-1.5 rounded-lg transition-colors ${
                                        isDupPayment
                                          ? 'text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70'
                                          : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                      }`}
                                      title={isDupPayment ? 'إلغاء الدفعة المكررة وعكس أثرها من الحساب والخزينة' : 'إلغاء وحذف حركة السداد'}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

            </div>
            </div>

            {/* Pagination Controls inside Sheet */}
            <div className="shrink-0 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
              {renderPagination(
                safeStatementModalPage,
                totalStatementModalPages,
                activeStatementList.length,
                setStatementModalPage,
                statementModalTab === 'recharges' ? 'شحنة' : statementModalTab === 'payments' ? 'سداد' : 'خطوة'
              )}
            </div>

            {/* Fixed Sheet Footer */}
            <div className="p-3.5 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenWhatsAppChat(selectedClientForStatement)}
                  className="btn-interactive flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm"
                  title="فتح محادثة واتساب العميل وإرسال كشف الحساب مباشرة"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>إرسال المطالبة عبر واتساب مباشرة</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyWhatsAppMessage(selectedClientForStatement)}
                  className="btn-interactive flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold"
                  title="نسخ نص المطالبة"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ النص</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {selectedClientForStatement.remainingDebt > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetClient = selectedClientForStatement;
                      handleCloseStatementSheet();
                      setTimeout(() => handleOpenPayment(targetClient), 240);
                    }}
                    className="btn-interactive flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-sm"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>تسجيل سداد</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCloseStatementSheet}
                  className="btn-interactive px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors"
                >
                  إغلاق
                </button>
              </div>
            </div>

          </div>
        </div>,
      document.body
    )}

      {/* 6. Always Right Sheet Drawer starting flush at top-right: Detailed Archive Statement for a Client */}
      {activeSelectedArchiveGroup && typeof document !== 'undefined' && createPortal(
        <div data-modal-overlay="true" className="fixed inset-0 z-[9999] overflow-hidden" dir="rtl">
          {/* Backdrop Overlay */}
          <div 
            className={`fixed inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity ${
              closingArchiveSheet ? 'animate-right-sheet-backdrop-out' : 'animate-right-sheet-backdrop'
            }`}
            onClick={handleCloseArchiveSheet}
          />

          <div className={`fixed top-0 bottom-0 right-0 z-10 h-full max-h-dvh w-full max-w-full sm:max-w-2xl md:max-w-3xl lg:max-w-6xl xl:max-w-7xl bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden rounded-none sm:rounded-l-3xl ${
            closingArchiveSheet ? 'animate-right-sheet-out' : 'animate-right-sheet'
          }`}>
              {/* Mobile Drag Handle Indicator */}
              <div className="sm:hidden w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto my-2 shrink-0" />
              
              {/* Header */}
              <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 shrink-0 flex items-center justify-between bg-white dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center font-bold shadow-xs">
                    <Archive className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                        أرشيف وتسلسل عمليات: {activeSelectedArchiveGroup.clientName}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-mono">
                        {activeSelectedArchiveGroup.records.length} عملية مسجلة
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      خطوات الحساب مسجلة بالترتيب الزمني خطوة بخطوة بالوقت والتاريخ بالدقيقة
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {isOwnerMode && canEdit && selectedArchiveRecordKeys.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const keySet = new Set(selectedArchiveRecordKeys);
                          const chosen = (activeSelectedArchiveGroup.records || []).filter((r) => keySet.has(r.transactionId || r.id));
                          if (chosen.length > 0) {
                            setDateShiftModalState({ records: chosen, clientName: activeSelectedArchiveGroup.clientName });
                          }
                        }}
                        className="btn-interactive flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-xs"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>تعديل تاريخ المحدد ({selectedArchiveRecordKeys.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedArchiveRecordKeys([])}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-100"
                      >
                        إلغاء التحديد
                      </button>
                    </>
                  )}
                  {/* Sort Order Toggle Button: خطوات متسلسلة من الأقدم للأحدث أو الأحدث أولاً */}
                  <button
                    type="button"
                    onClick={() => setArchiveDetailSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                    className="btn-interactive flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-750 transition-colors shadow-2xs"
                    title="التبديل بين تسلسل الخطوات من البداية حتى الآن أو عرض الأحدث أولاً"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>
                      {archiveDetailSortOrder === 'asc' ? 'الترتيب: خطوات متسلسلة (الأقدم للأحدث)' : 'الترتيب: الأحدث أولاً'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCloseArchiveSheet}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    title="إغلاق اللوحة الجانبية"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Scrollable Sheet Body with Single Unified Vertical Scroll */}
              <div className="p-4 sm:p-5 space-y-3.5 flex-1 overflow-y-auto overflow-x-hidden min-h-0 overscroll-contain">
                {/* Stats Summary: 3 Clean KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
              <div className="p-3.5 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/60 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 block mb-0.5">إجمالي مبالغ الشحن</span>
                  <strong className="font-mono text-lg font-black text-blue-700 dark:text-blue-300" dir="ltr">
                    +{formatCurrency(activeSelectedArchiveGroup.totalRawRecharged || activeSelectedArchiveGroup.totalRecharged)}
                  </strong>
                  {activeSelectedArchiveGroup.totalRawRecharged > 0 &&
                    Math.abs(activeSelectedArchiveGroup.totalRawRecharged - activeSelectedArchiveGroup.totalRecharged) > 0.009 && (
                      <span className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                        بعد العمولة (المطلوب): {formatCurrency(activeSelectedArchiveGroup.totalRecharged)}
                      </span>
                    )}
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200">
                  {archiveGroupRecharges.length} شحنة
                </span>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 block mb-0.5">إجمالي المبالغ المسددة</span>
                  <strong className="font-mono text-lg font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                    -{formatCurrency(activeSelectedArchiveGroup.totalPaid)}
                  </strong>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
                  {archiveGroupPayments.length} سداد
                </span>
              </div>

              {(() => {
                const latest = activeSelectedArchiveGroup.latestRecord || {};
                const isNormal = latest.resultingType === 'عادي' || latest.balanceAfter === 0;
                const isCreditor = latest.balanceAfter < 0 || latest.resultingType === 'دائن';
                return (
                  <div className={`p-3.5 rounded-2xl border flex items-center justify-between ${
                    isCreditor
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                      : !isNormal
                      ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-300 text-rose-800 dark:text-rose-200'
                      : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 text-emerald-800 dark:text-emerald-200'
                  }`}>
                    <div>
                      <span className="text-[11px] font-bold block mb-0.5">
                        {isCreditor ? 'رصيد دائن للعميل' : !isNormal ? 'متبقي مطلوب (مدين)' : 'حالة الحساب بعد آخر حركة'}
                      </span>
                      <strong className="font-mono text-lg font-black" dir="ltr">
                        {isNormal ? 'خالص (0 ج.م)' : isCreditor ? `+${formatCurrency(Math.abs(latest.balanceAfter || 0))}` : formatCurrency(latest.balanceAfter || 0)}
                      </strong>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 shadow-2xs">
                      {isNormal ? 'مسدد بالكامل' : isCreditor ? 'له رصيد' : 'مطلوب سداده'}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Sub-tab Navigation: 3 Distinct Mutually-Exclusive Tabs */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl text-xs font-bold shrink-0 overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  setArchiveModalTab('steps');
                  setArchiveDetailPage(1);
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  archiveModalTab === 'steps'
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm border border-blue-200/80 dark:border-blue-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>تسلسل وترتيب العمليات (خطوة بخطوة)</span>
                <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                  {activeSelectedArchiveGroup.records.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setArchiveModalTab('recharges');
                  setArchiveDetailPage(1);
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  archiveModalTab === 'recharges'
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-sm border border-blue-200/80 dark:border-blue-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>شحنات الخطوط</span>
                <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                  {archiveGroupRecharges.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setArchiveModalTab('payments');
                  setArchiveDetailPage(1);
                }}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                  archiveModalTab === 'payments'
                    ? 'bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-sm border border-emerald-200/80 dark:border-emerald-800'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>سجل المدفوعات والسداد</span>
                <span className="font-mono text-[11px] px-1.5 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                  {archiveGroupPayments.length}
                </span>
              </button>
            </div>

            {/* Modal Body: Active Tab Content ONLY (Zero Duplication!) */}
            <div className="w-full min-w-0 overflow-x-auto overscroll-y-auto border border-slate-200 dark:border-slate-800 rounded-2xl">
              
              {/* TAB 1: Sequential Steps */}
              {archiveModalTab === 'steps' && (
                <table className="w-full text-right border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-750">
                    <tr>
                      {isOwnerMode && canEdit && (
                        <th className="py-2.5 px-2 w-10 text-center">
                          <input
                            type="checkbox"
                            aria-label="تحديد كل العمليات في الصفحة"
                            checked={
                              paginatedArchiveModalList.length > 0 &&
                              paginatedArchiveModalList.every((r) => selectedArchiveRecordKeys.includes(r.transactionId || r.id))
                            }
                            onChange={(e) => {
                              const pageKeys = paginatedArchiveModalList.map((r) => r.transactionId || r.id).filter(Boolean);
                              if (e.target.checked) {
                                setSelectedArchiveRecordKeys((prev) => Array.from(new Set([...prev, ...pageKeys])));
                              } else {
                                const pageSet = new Set(pageKeys);
                                setSelectedArchiveRecordKeys((prev) => prev.filter((k) => !pageSet.has(k)));
                              }
                            }}
                            className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                          />
                        </th>
                      )}
                      <th className="py-2.5 px-3 w-16 text-center">الخطوة</th>
                      <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                      <th className="py-2.5 px-3 min-w-[150px]">نوع العملية</th>
                      <th className="py-2.5 px-3 min-w-[160px]">البيان / الخط / طريقة الدفع</th>
                      <th className="py-2.5 px-3 min-w-[120px] text-blue-700 dark:text-blue-300">المبلغ المشحون (+)</th>
                      <th className="py-2.5 px-3 min-w-[130px] text-emerald-700 dark:text-emerald-300">المبلغ المسدد (-)</th>
                      <th className="py-2.5 px-3 min-w-[160px] text-slate-900 dark:text-white bg-slate-200/50 dark:bg-slate-750 font-black">الرصيد بعد الحركة (المتبقي)</th>
                      <th className="py-2.5 px-3 min-w-[90px]">الفائض</th>
                      <th className="py-2.5 px-3 min-w-[160px]">الملاحظات</th>
                      <th className="py-2.5 px-3 w-20 text-center">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {paginatedArchiveModalList.map((arch, idx) => {
                      const recKey = arch.transactionId || arch.id;
                      const isChecked = Boolean(recKey && selectedArchiveRecordKeys.includes(recKey));
                      const isRecharge = arch.operationCategory === 'recharge' || arch.cycleType?.includes('شحن');
                      const isPayout = arch.operationCategory === 'payout' || arch.cycleType?.includes('صرف مستحقات');
                      const { rawRechargeAmt, netRechargeAmt, hasCommissionDiff } = resolveArchiveRechargeAmounts(arch);
                      const paidAmt = !isRecharge ? (Number(arch.amountPaid) || Number(arch.amount) || 0) : 0;
                      const isNormal = arch.resultingType === 'عادي' || arch.balanceAfter === 0;
                      const isCreditor = arch.balanceAfter < 0;
                      const isDebtor = arch.balanceAfter > 0;
                      const livePayTx = !isRecharge ? livePaymentTxMap.get(arch.transactionId || arch.id) : null;
                      const isDupPayment = Boolean(livePayTx && duplicatePaymentTxIdSet.has(livePayTx.id));

                      return (
                        <tr
                          key={arch.id}
                          className={`transition-colors ${
                            isDupPayment
                              ? 'bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          {isOwnerMode && canEdit && (
                            <td className="py-2.5 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  if (!recKey) return;
                                  setSelectedArchiveRecordKeys((prev) =>
                                    e.target.checked
                                      ? Array.from(new Set([...prev, recKey]))
                                      : prev.filter((k) => k !== recKey)
                                  );
                                }}
                                className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
                              />
                            </td>
                          )}
                          <td className="py-2.5 px-3 text-center">
                            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              #{arch.stepNumber || (idx + 1)}
                            </span>
                          </td>

                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {formatDateArabic(arch.date)}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                              <Clock className="w-3 h-3 text-blue-500" />
                              <span>{formatTimeArabic(arch.time || arch.date)}</span>
                            </div>
                          </td>

                          <td className="py-2.5 px-3">
                            {isRecharge ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-800">
                                  <ArrowDownToLine className="w-3 h-3 shrink-0" />
                                  <span>{arch.cycleType || 'شحن رصيد للخط'}</span>
                                </span>
                                {(() => {
                                  const supAttr = extractSupplierAttribution(arch);
                                  const rerouteAudit = getRerouteAuditText(arch, {
                                    treasuryHistory: treasury?.history,
                                    clientName: arch.clientName || selectedArchiveClient?.clientName
                                  });
                                  return (
                                    <>
                                      {isInstapayFundedRecord(arch) && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                          <span>من إنستاباي</span>
                                        </span>
                                      )}
                                      {supAttr && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                          <Truck className="w-2.5 h-2.5" />
                                          <span>محوّل من {supAttr.supplierName}</span>
                                        </span>
                                      )}
                                      {rerouteAudit && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                          <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                          <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                                        </span>
                                      )}
                                    </>
                                  );
                                })()}
                              </div>
                            ) : arch.cycleType?.includes('فائض') ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>{arch.cycleType}</span>
                                </span>
                                {isDupPayment && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                    مكررة محتملة
                                  </span>
                                )}
                              </div>
                            ) : isPayout ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                  <TrendingDown className="w-3 h-3 shrink-0" />
                                  <span>صرف مستحقات دائن</span>
                                </span>
                                {isDupPayment && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                    مكررة محتملة
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>{arch.cycleType || 'سداد دفعة من الحساب'}</span>
                                </span>
                                {isDupPayment && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                    مكررة محتملة
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3">
                            {isRecharge ? (
                              <div>
                                <div className="font-mono font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1" dir="ltr">
                                  <Smartphone className="w-3 h-3 text-blue-500 shrink-0" />
                                  <span>{arch.walletPhone ? formatPhone(arch.walletPhone) : 'خط العميل'}</span>
                                </div>
                                {arch.walletLabel && (
                                  <span className="text-[10px] text-slate-400 block mt-0.5 truncate max-w-[140px]">
                                    {arch.walletLabel}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div>
                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                  {getPaymentMethodLabel(arch.paymentMethod)}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 font-mono font-bold">
                            {rawRechargeAmt > 0 ? (
                              <div>
                                <div className="font-black text-blue-700 dark:text-blue-300 text-xs sm:text-sm" dir="ltr">
                                  +{formatCurrency(rawRechargeAmt)}
                                </div>
                                {hasCommissionDiff && (
                                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5" dir="ltr">
                                    بعد العمولة: {formatCurrency(netRechargeAmt)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 font-normal">-</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 font-mono font-bold">
                            {paidAmt > 0 ? (
                              <div className="font-black text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm" dir="ltr">
                                -{formatCurrency(paidAmt)}
                              </div>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 font-normal">-</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 font-mono font-bold bg-slate-50/50 dark:bg-slate-800/30">
                            {isNormal ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800">
                                <Check className="w-3 h-3" />
                                <span>خالص (0 ج.م)</span>
                              </span>
                            ) : isDebtor ? (
                              <div>
                                <div className="font-mono text-xs sm:text-sm font-black text-rose-700 dark:text-rose-300" dir="ltr">
                                  {formatCurrency(arch.balanceAfter)}
                                </div>
                                <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold block mt-0.5">
                                  متبقي مطلوب (مدين)
                                </span>
                              </div>
                            ) : (
                              <div>
                                <div className="font-mono text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-300" dir="ltr">
                                  +{formatCurrency(Math.abs(arch.balanceAfter))}
                                </div>
                                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block mt-0.5">
                                  رصيد دائن للعميل
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">
                            {arch.excessAmount > 0 ? (
                              <span className="text-blue-600 dark:text-blue-400 font-black">
                                +{formatCurrency(arch.excessAmount)}
                              </span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600 font-normal">-</span>
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 max-w-xs truncate" title={arch.notes}>
                            {formatRerouteNotesText(arch.notes) || (isRecharge ? 'شحن رصيد للخط' : 'تسوية وتصفير دورة الحساب')}
                          </td>

                          <td className="py-2.5 px-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              {isOwnerMode && canEdit && (
                                <button
                                  type="button"
                                  onClick={() => setDateShiftModalState({ records: [arch], clientName: activeSelectedArchiveGroup.clientName })}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                  title="تعديل تاريخ هذه العملية"
                                >
                                  <Calendar className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => (livePayTx ? handleDeletePayment(livePayTx) : handleDeleteArchive(arch))}
                                  className={`p-1.5 rounded-lg transition-colors ${
                                    isDupPayment
                                      ? 'text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70'
                                      : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                  }`}
                                  title={livePayTx ? 'إلغاء حركة السداد وعكس أثرها من الأرصدة والأرشيف' : 'حذف هذه العملية من الأرشيف'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {/* TAB 2: Recharges ONLY */}
              {archiveModalTab === 'recharges' && (
                <div>
                  {archiveGroupRecharges.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      لا توجد عمليات شحن مسجلة لهذا العميل في الأرشيف.
                    </div>
                  ) : (
                    <table className="w-full text-right border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-750">
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">#</th>
                          <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                          <th className="py-2.5 px-3 min-w-[170px]">رقم الخط / المحفظة</th>
                          <th className="py-2.5 px-3 min-w-[130px] text-blue-700 dark:text-blue-300">مبلغ الشحن (+)</th>
                          <th className="py-2.5 px-3 min-w-[180px]">البيان / الملاحظات</th>
                          <th className="py-2.5 px-3 w-12 text-center">حذف</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedArchiveModalList.map((rec, idx) => {
                          const rowNum = (safeArchiveModalPage - 1) * ITEMS_PER_PAGE + idx + 1;
                          const { rawRechargeAmt, netRechargeAmt, hasCommissionDiff } = resolveArchiveRechargeAmounts(rec);
                          return (
                            <tr key={rec.id || idx} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                              <td className="py-2.5 px-3 text-center font-mono text-slate-400">{rowNum}</td>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(rec.date)}</div>
                                <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-blue-500" />
                                  <span>{formatTimeArabic(rec.time || rec.date)}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-mono font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1" dir="ltr">
                                  <Smartphone className="w-3 h-3 text-blue-500 shrink-0" />
                                  <span>{rec.walletPhone ? formatPhone(rec.walletPhone) : 'خط العميل'}</span>
                                </div>
                                {rec.walletLabel && (
                                  <span className="text-[10px] text-slate-400 block mt-0.5">{rec.walletLabel}</span>
                                )}
                                {(() => {
                                  const supAttr = extractSupplierAttribution(rec);
                                  const rerouteAudit = getRerouteAuditText(rec, {
                                    treasuryHistory: treasury?.history,
                                    clientName: rec.clientName || selectedArchiveClient?.clientName
                                  });
                                  return (
                                    <div className="flex flex-wrap items-center gap-1 mt-1">
                                      {isInstapayFundedRecord(rec) && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                          <span>من إنستاباي</span>
                                        </span>
                                      )}
                                      {supAttr && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                          <Truck className="w-2.5 h-2.5" />
                                          <span>محوّل من {supAttr.supplierName}</span>
                                        </span>
                                      )}
                                      {rerouteAudit && (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-black">
                                          <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                                          <span title={rerouteAudit}>{formatCompactRerouteText(rerouteAudit)}</span>
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-black text-blue-700 dark:text-blue-300 text-sm" dir="ltr">
                                <div>+{formatCurrency(rawRechargeAmt)}</div>
                                {hasCommissionDiff && (
                                  <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-0.5">
                                    بعد العمولة: {formatCurrency(netRechargeAmt)}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 text-[11px] max-w-xs truncate" title={rec.notes}>
                                {formatRerouteNotesText(rec.notes) || 'شحن رصيد للخط'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {isOwnerMode && canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => setDateShiftModalState({ records: [rec], clientName: activeSelectedArchiveGroup.clientName })}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                      title="تعديل تاريخ هذه العملية"
                                    >
                                      <Calendar className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteArchive(rec)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                      title="حذف حركة الشحن"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {/* TAB 3: Payments ONLY */}
              {archiveModalTab === 'payments' && (
                <div>
                  {archiveGroupPayments.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      لا توجد عمليات سداد مسجلة لهذا العميل في الأرشيف.
                    </div>
                  ) : (
                    <table className="w-full text-right border-collapse text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-b border-slate-200 dark:border-slate-750">
                        <tr>
                          <th className="py-2.5 px-3 w-12 text-center">#</th>
                          <th className="py-2.5 px-3 min-w-[130px]">التاريخ والوقت</th>
                          <th className="py-2.5 px-3 min-w-[130px]">طريقة الدفع</th>
                          <th className="py-2.5 px-3 min-w-[130px] text-emerald-700 dark:text-emerald-300">المبلغ المسدد (-)</th>
                          <th className="py-2.5 px-3 min-w-[150px]">نوع السداد / البيان</th>
                          <th className="py-2.5 px-3 min-w-[100px]">الفائض</th>
                          <th className="py-2.5 px-3 min-w-[180px]">الملاحظات</th>
                          <th className="py-2.5 px-3 w-12 text-center">حذف</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paginatedArchiveModalList.map((p, idx) => {
                          const rowNum = (safeArchiveModalPage - 1) * ITEMS_PER_PAGE + idx + 1;
                          const amt = Number(p.amountPaid) || Number(p.amount) || 0;
                          const livePayTx = livePaymentTxMap.get(p.transactionId || p.id) || null;
                          const isDupPayment = Boolean(livePayTx && duplicatePaymentTxIdSet.has(livePayTx.id));
                          return (
                            <tr
                              key={p.id || idx}
                              className={`transition-colors ${
                                isDupPayment
                                  ? 'bg-amber-50/70 dark:bg-amber-950/20 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                                  : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                              }`}
                            >
                              <td className="py-2.5 px-3 text-center font-mono text-slate-400">{rowNum}</td>
                              <td className="py-2.5 px-3">
                                <div className="font-bold text-slate-900 dark:text-white">{formatDateArabic(p.date)}</div>
                                <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-emerald-500" />
                                  <span>{formatTimeArabic(p.time || p.date)}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-bold text-slate-700 dark:text-slate-300">
                                {getPaymentMethodLabel(p.paymentMethod)}
                              </td>
                              <td className="py-2.5 px-3 font-mono font-black text-emerald-700 dark:text-emerald-300 text-sm" dir="ltr">
                                -{formatCurrency(amt)}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                                    p.operationCategory === 'payout' || p.cycleType?.includes('صرف')
                                      ? 'bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 border-blue-200'
                                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  }`}>
                                    {p.cycleType || 'سداد دفعة من الحساب'}
                                  </span>
                                  {isDupPayment && (
                                    <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
                                      مكررة محتملة
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold" dir="ltr">
                                {p.excessAmount > 0 ? (
                                  <span className="text-blue-600 dark:text-blue-400 font-black">+{formatCurrency(p.excessAmount)}</span>
                                ) : (
                                  <span className="text-slate-300 dark:text-slate-600">-</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 text-[11px] max-w-xs truncate" title={p.notes}>
                                {p.notes || 'سداد دفعة من الحساب'}
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {isOwnerMode && canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => setDateShiftModalState({ records: [p], clientName: activeSelectedArchiveGroup.clientName })}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                                      title="تعديل تاريخ حركة السداد"
                                    >
                                      <Calendar className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {canDelete && (
                                    <button
                                      type="button"
                                      onClick={() => (livePayTx ? handleDeletePayment(livePayTx) : handleDeleteArchive(p))}
                                      className={`p-1.5 rounded-lg transition-colors ${
                                        isDupPayment
                                          ? 'text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70'
                                          : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                      }`}
                                      title={livePayTx ? 'إلغاء حركة السداد وعكس أثرها من الأرصدة والأرشيف' : 'حذف حركة السداد من الأرشيف'}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

            </div>
            </div>

            {/* Pagination inside Archive Sheet if > 10 records */}
            <div className="shrink-0 pt-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
              {renderPagination(
                safeArchiveModalPage,
                totalArchiveModalPages,
                activeArchiveModalList.length,
                setArchiveDetailPage,
                archiveModalTab === 'recharges' ? 'شحنة' : archiveModalTab === 'payments' ? 'سداد' : 'خطوة'
              )}
            </div>

            {/* Fixed Sheet Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 backdrop-blur-md flex items-center justify-end shrink-0">
              <button
                type="button"
                onClick={handleCloseArchiveSheet}
                className="btn-interactive px-6 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors"
              >
                إغلاق
              </button>
            </div>

          </div>
        </div>,
      document.body
    )}

    <ShiftOperationDateModal
      isOpen={Boolean(dateShiftModalState?.records?.length)}
      onClose={() => setDateShiftModalState(null)}
      records={dateShiftModalState?.records || []}
      clientName={dateShiftModalState?.clientName || ''}
      onConfirm={(recs, nextDay) => {
        const count = shiftClientOperationDates?.(recs, nextDay);
        if (count > 0) {
          setSelectedArchiveRecordKeys([]);
        }
      }}
    />

    </div>
  );
}
