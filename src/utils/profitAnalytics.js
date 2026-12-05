import { formatCurrency, getLocalDateString, getTodayString, getSupplierTransferShopProfit } from './formatters.js';

const INBOUND_ARCHIVE_KEY = 'elaasar_cash_inbound_days_archive_v2';
const INBOUND_ITEMS_KEY = 'elaasar_cash_inbound_items_v2';
const INBOUND_CONFIG_KEY = 'elaasar_cash_inbound_config_v2';
const INBOUND_SHIFT_KEY = 'elaasar_cash_inbound_shift_session_v2';

/**
 * Resolves a record's YYYY-MM-DD key, prioritizing explicit `dateOnly` over `date` parsing
 * so backdated/midnight entries match identically across Daily Log and Profit Analytics.
 */
export function resolveRecordDateKey(dateOnly, dateVal) {
  if (dateOnly && typeof dateOnly === 'string') return dateOnly.slice(0, 10);
  if (dateVal) return getLocalDateString(dateVal);
  return '';
}

/**
 * Resolves an inbound shift's YYYY-MM-DD key using its locked `businessDate` first,
 * falling back to `closedAt` or `startedAt` only when `businessDate` is absent.
 */
export function resolveInboundShiftDateKey(shift) {
  if (!shift) return '';
  if (shift.businessDate && typeof shift.businessDate === 'string') {
    return shift.businessDate.slice(0, 10);
  }
  const fallback = shift.closedAt || shift.endedAt || shift.startedAt || '';
  return fallback ? getLocalDateString(fallback) : '';
}

/**
 * Reads closed archive shifts and any live active shift from localStorage (when in browser).
 */
export function getInboundShiftsSnapshot() {
  if (typeof localStorage === 'undefined') {
    return { closedShifts: [], activeShift: null };
  }
  let closedShifts = [];
  let activeShift = null;
  try {
    const archiveRaw = localStorage.getItem(INBOUND_ARCHIVE_KEY);
    if (archiveRaw) {
      const parsed = JSON.parse(archiveRaw);
      if (Array.isArray(parsed)) closedShifts = parsed.filter(Boolean);
    }

    const liveRaw = localStorage.getItem(INBOUND_SHIFT_KEY);
    if (liveRaw) {
      const shift = JSON.parse(liveRaw);
      if (shift?.isActive) {
        const itemsRaw = localStorage.getItem(INBOUND_ITEMS_KEY);
        const items = itemsRaw ? JSON.parse(itemsRaw) : [];
        const cfgRaw = localStorage.getItem(INBOUND_CONFIG_KEY);
        const cfg = cfgRaw ? JSON.parse(cfgRaw) : {};
        const total = Array.isArray(items)
          ? items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0)
          : 0;
        const rate = Number(cfg.commissionRate) || 0;
        let commVal = 0;
        if (cfg.commissionType === 'percentage') commVal = (total * rate) / 100;
        else if (cfg.commissionType === 'perThousand') commVal = (total / 1000) * rate;
        else commVal = rate;

        activeShift = {
          ...shift,
          itemsCount: Array.isArray(items) ? items.length : 0,
          totalAmount: total,
          commissionValue: commVal,
          businessDate: shift.businessDate || getLocalDateString(shift.startedAt || new Date())
        };
      }
    }
  } catch {
    // Ignore malformed inbound localStorage data
  }
  return { closedShifts, activeShift };
}

/**
 * Pure computation of profits across all 5 income streams
 * (product sales, transfer fees, inbound shift commissions, cash liquidity spread, supplier-client transfer spread)
 * minus general expenses.
 */
export function computeDailyProfitSummary({
  daySalesTxs = [],
  dayTransactions = [],
  dayPurchases = [],
  daySupplierTransfers = [],
  dayInboundShifts = [],
  activeInboundShift = null,
  inventory = [],
  selectedDate = '',
  validPurchaseIds = null
} = {}) {
  const productRows = (daySalesTxs || []).map(t => {
    const qty = Number(t.quantity) || 1;
    const revenue = Number(t.amount) || 0;
    const matchedProd = (inventory || []).find(p => p.id === t.productId);
    const unitCost = t.costPrice !== undefined ? (Number(t.costPrice) || 0) : (Number(matchedProd?.costPrice) || 0);
    const totalCost = unitCost * qty;
    const hasCostData = unitCost > 0 || t.profit !== undefined;
    const profit = t.profit !== undefined ? (Number(t.profit) || 0) : (unitCost > 0 ? revenue - totalCost : 0);

    return {
      id: `prof-sale-${t.id}`,
      sourceType: 'product_sale',
      sourceLabel: 'مبيعات منتجات',
      date: t.date,
      title: `${t.productName || 'منتج / جهاز'}${t.variantColor ? ` (${t.variantColor})` : ''} × ${qty}`,
      party: t.customerName || 'عميل نقدي',
      revenue,
      cost: totalCost,
      profit,
      hasCostData,
      raw: t
    };
  });

  const feeRows = (dayTransactions || [])
    .filter(t => (Number(t.fee) || 0) > 0 && (t.saleProfit === undefined || t.saleProfit === null))
    .map(t => ({
      id: `prof-fee-${t.id}`,
      sourceType: 'transfer_fee',
      sourceLabel: t.type === 'recharge' || t.type === 'limit_reset' ? 'عمولة شحن' : 'رسوم تحويل كاش',
      date: t.date,
      title: t.type === 'recharge' || t.type === 'limit_reset'
        ? `شحن محفظة (${t.walletPhone || t.walletLabel || ''}) بمبلغ ${formatCurrency(t.amount)}`
        : `تحويل ${formatCurrency(t.amount)} إلى ${t.recipientPhone || t.customerName || 'مستلم'}`,
      party: t.customerName || t.walletLabel || 'عميل',
      revenue: Number(t.amount) || 0,
      cost: 0,
      profit: Number(t.fee) || 0,
      hasCostData: true,
      raw: t
    }));

  // Realized profit or loss from selling/transferring shop cash liquidity at sale time
  const liquidityRows = (dayTransactions || [])
    .filter(t => t.saleProfit !== undefined && t.saleProfit !== null)
    .map(t => {
      const profit = Number(t.saleProfit) || 0;
      const revenue = Number(t.saleAmount ?? t.amount) || 0;
      const cost = Number(t.costBasis) || 0;
      return {
        id: `prof-liq-${t.id}`,
        sourceType: 'cash_liquidity',
        sourceLabel: profit < 0 ? 'خسارة بيع رصيد كاش' : 'ربح بيع رصيد كاش',
        date: t.date,
        title: `بيع رصيد ${formatCurrency(t.amount)} (${t.walletLabel || 'خط المحل'})${t.recipientPhone ? ` → ${t.recipientPhone}` : ''}`,
        party: t.recipientClientName || t.customerName || t.walletLabel || 'عميل',
        revenue,
        cost,
        profit,
        hasCostData: true,
        raw: t
      };
    });

  const combinedShifts = [
    ...(activeInboundShift ? [{ ...activeInboundShift, isLive: true }] : []),
    ...(dayInboundShifts || [])
  ];
  const inboundRows = combinedShifts
    .filter(s => (Number(s.commissionValue) || 0) !== 0)
    .map(s => ({
      id: `prof-inb-${s.id || 'live'}`,
      sourceType: 'inbound_commission',
      sourceLabel: s.isLive ? 'عمولة وارد (جارية)' : 'عمولة وارد (وردية مقفلة)',
      date: s.closedAt || s.endedAt || s.startedAt || s.businessDate || selectedDate,
      title: `وردية وارد (${s.itemsCount || s.items?.length || 0} بند) بإجمالي ${formatCurrency(s.totalAmount || 0)}`,
      party: s.businessDateLabel || selectedDate,
      revenue: Number(s.totalAmount) || 0,
      cost: 0,
      profit: Number(s.commissionValue) || 0,
      hasCostData: true,
      raw: s
    }));

  // Exclude purchase-linked mirror transfers (tr.purchaseId) when linked purchase exists so margins aren't counted twice
  const supplierTransferRows = (daySupplierTransfers || [])
    .filter(tr => tr && !(tr.purchaseId && (!validPurchaseIds || validPurchaseIds.has(tr.purchaseId))))
    .map(tr => {
      const profit = getSupplierTransferShopProfit(tr);
      const clientAmt = Number(tr.clientAmount ?? tr.rawAmount ?? tr.amount) || 0;
      const supAmt = Number(tr.amount) || 0;
      return {
        id: `prof-sup-${tr.id}`,
        sourceType: 'supplier_transfer',
        sourceLabel: 'ربح تحويل مورد',
        date: tr.date || tr.createdAt || selectedDate,
        title: `تحويل ${formatCurrency(tr.rawAmount ?? tr.amount)} للعميل (${tr.recipientName || tr.clientName || 'عميل'}) ← من ${tr.supplierName || 'مورد'}`,
        party: `${tr.recipientName || tr.clientName || 'عميل'} • ${tr.supplierName || 'مورد'}`,
        revenue: clientAmt,
        cost: supAmt,
        profit,
        hasCostData: true,
        raw: tr
      };
    })
    .filter(r => r.profit !== 0);

  const dayGeneralExpenses = (dayPurchases || []).filter(p => p.type === 'general_expense');
  const totalGeneralExpenses = dayGeneralExpenses.reduce((s, p) => s + (Number(p.totalAmount) || 0), 0);

  const totalSalesRevenue = productRows.reduce((s, r) => s + r.revenue, 0);
  const totalSalesCost = productRows.reduce((s, r) => s + r.cost, 0);
  const totalSalesProfit = productRows.reduce((s, r) => s + r.profit, 0);
  const totalTransfersFees = feeRows.reduce((s, r) => s + r.profit, 0);
  const totalInboundProfit = inboundRows.reduce((s, r) => s + r.profit, 0);
  const totalLiquidityMargin = liquidityRows.reduce((s, r) => s + r.profit, 0);
  const totalSupplierTransferProfit = supplierTransferRows.reduce((s, r) => s + r.profit, 0);

  const grossDailyProfit =
    totalSalesProfit +
    totalTransfersFees +
    totalInboundProfit +
    totalLiquidityMargin +
    totalSupplierTransferProfit;
  const netDailyProfit = grossDailyProfit - totalGeneralExpenses;

  const allProfitItems = [...productRows, ...feeRows, ...inboundRows, ...liquidityRows, ...supplierTransferRows]
    .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

  return {
    productRows,
    feeRows,
    inboundRows,
    liquidityRows,
    supplierTransferRows,
    dayGeneralExpenses,
    allProfitItems,
    totalSalesRevenue,
    totalSalesCost,
    totalSalesProfit,
    totalTransfersFees,
    totalInboundProfit,
    totalLiquidityMargin,
    totalSupplierTransferProfit,
    totalGeneralExpenses,
    grossDailyProfit,
    netDailyProfit
  };
}

/**
 * Unified period profit summary shared by PurchasesView ("تحليلات صافي الأرباح")
 * and DailyLogView ("دفتر اليومية الشامل") so identical periods produce identical results.
 */
export function computePeriodProfitSummary({
  transactions = [],
  purchases = [],
  suppliers = [],
  inventory = [],
  closedShifts = [],
  activeShift = null,
  period = 'today', // 'today' | 'week' | 'month' | 'all'
  targetDate = getTodayString()
} = {}) {
  const refDate = targetDate || getTodayString();
  const weekCutoffKey = (() => {
    const [y, m, d] = refDate.split('-').map(Number);
    if (!y || !m || !d) return refDate;
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - 6);
    return getLocalDateString(dt);
  })();

  const matchesPeriod = (dk) => {
    if (period === 'all') return true;
    if (!dk) return false;
    if (period === 'today') return dk === refDate;
    if (period === 'month') return dk.startsWith(refDate.slice(0, 7));
    if (period === 'week') return dk >= weekCutoffKey && dk <= refDate;
    return true;
  };

  const periodTxs = (transactions || []).filter(t => matchesPeriod(resolveRecordDateKey(t.dateOnly, t.date)));
  const periodSalesTxs = periodTxs.filter(t => t.type === 'product_sale');
  const periodPurchases = (purchases || []).filter(p => matchesPeriod(resolveRecordDateKey(p.dateOnly, p.date)));

  const validPurchaseIds = new Set((purchases || []).map(p => p.id));
  const periodSupplierTransfers = [];
  (suppliers || []).forEach(sup => {
    (sup.transfers || []).forEach(tr => {
      if (tr.purchaseId && validPurchaseIds.has(tr.purchaseId)) return;
      const dk = resolveRecordDateKey(tr.dateOnly, tr.date || tr.createdAt);
      if (matchesPeriod(dk)) {
        periodSupplierTransfers.push({
          ...tr,
          supplierId: tr.supplierId || sup.id,
          supplierName: tr.supplierName || sup.name
        });
      }
    });
  });

  const periodClosedShifts = (closedShifts || []).filter(s => matchesPeriod(resolveInboundShiftDateKey(s)));
  const periodActiveShift = activeShift && matchesPeriod(resolveInboundShiftDateKey(activeShift))
    ? activeShift
    : null;

  const summary = computeDailyProfitSummary({
    daySalesTxs: periodSalesTxs,
    dayTransactions: periodTxs,
    dayPurchases: periodPurchases,
    daySupplierTransfers: periodSupplierTransfers,
    dayInboundShifts: periodClosedShifts,
    activeInboundShift: periodActiveShift,
    inventory,
    selectedDate: refDate,
    validPurchaseIds
  });

  return {
    ...summary,
    periodPurchases
  };
}
