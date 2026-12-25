import { formatCurrency, getLocalDateString, getTodayString, getSupplierTransferShopProfit } from './formatters.js';
import { storage } from './storage.js';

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
 * Computes a normalized live shift summary object from persisted `{ items, config, shiftSession }`.
 */
export function computeActiveInboundShiftFromSession(sessionState) {
  const shift = sessionState?.shiftSession;
  if (!shift?.isActive) return null;
  const items = Array.isArray(sessionState.items) ? sessionState.items : [];
  const cfg = sessionState.config || {};
  const total = items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
  const rate = Number(cfg.commissionRate) || 0;
  let commVal = 0;
  if (cfg.commissionType === 'percentage') commVal = (total * rate) / 100;
  else if (cfg.commissionType === 'perThousand') commVal = (total / 1000) * rate;
  else commVal = rate;

  const afterComm = cfg.commissionMode === 'add' ? total + commVal : total - commVal;
  return {
    ...shift,
    items,
    commissionRate: rate,
    commissionType: cfg.commissionType || 'percentage',
    commissionMode: cfg.commissionMode || 'deduct',
    amountAfterCommission: afterComm,
    targetAmount: cfg.targetAmount || 0,
    difference: cfg.targetAmount ? cfg.targetAmount - afterComm : 0,
    itemsCount: items.length,
    totalAmount: total,
    commissionValue: commVal,
    businessDate: shift.businessDate || getLocalDateString(shift.startedAt || new Date())
  };
}

/**
 * Reads closed archive shifts and any live active shift from user-scoped storage.
 */
export function getInboundShiftsSnapshot() {
  if (typeof localStorage === 'undefined') {
    return { closedShifts: [], activeShift: null };
  }
  const closedShifts = storage.getInboundArchive();
  const activeShift = computeActiveInboundShiftFromSession(storage.getInboundSession());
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

  // Realized profit or loss from selling/transferring shop cash liquidity AND unregistered-client recharge spreads
  const liquidityRows = [
    ...(dayTransactions || [])
      .filter(t => t.saleProfit !== undefined && t.saleProfit !== null)
      .map(t => {
        const profit = Number(t.saleProfit) || 0;
        const revenue = Number(t.saleAmount ?? t.amount) || 0;
        const cost = Number(t.costBasis) || 0;
        const isInstapayRow = t.paymentMethod === 'instapay' || Boolean(t.instapayAccountId);
        const isInstantRow = Boolean(t.instantBalanceAccountId);
        const instantLabel = t.instantProviderLabel || 'فوري/أوباي/مصاري';
        return {
          id: `prof-liq-${t.id}`,
          sourceType: 'cash_liquidity',
          sourceLabel: isInstapayRow
            ? (profit < 0 ? 'خسارة بيع رصيد إنستاباي' : 'ربح بيع رصيد إنستاباي')
            : isInstantRow
            ? (profit < 0 ? `خسارة بيع رصيد ${instantLabel}` : `ربح بيع رصيد ${instantLabel}`)
            : (profit < 0 ? 'خسارة بيع رصيد كاش' : 'ربح بيع رصيد كاش'),
          date: t.date,
          title: isInstapayRow
            ? `بيع رصيد إنستاباي ${formatCurrency(t.amount)} (${t.instapayAccountName || t.walletLabel || 'إنستاباي'})${t.recipientPhone ? ` → ${t.recipientPhone}` : ''}`
            : isInstantRow
            ? `بيع رصيد ${instantLabel} ${formatCurrency(t.amount)} (${t.walletLabel || t.walletPhone || instantLabel})${t.recipientPhone ? ` → ${t.recipientPhone}` : ''}`
            : `بيع رصيد ${formatCurrency(t.amount)} (${t.walletLabel || 'خط المحل'})${t.recipientPhone ? ` → ${t.recipientPhone}` : ''}`,
          party: t.recipientClientName || t.customerName || t.instapayAccountName || t.walletLabel || 'عميل',
          revenue,
          cost,
          profit,
          hasCostData: true,
          raw: t
        };
      }),
    ...(dayPurchases || [])
      .filter(p => p.type === 'instapay_liquidity' && (Number(p.purchasedCashAmount) || 0) > 0)
      .map(p => {
        const revenue = Number(p.purchasedCashAmount) || 0;
        const cost = Number(((Number(p.totalAmount) || 0) + (Number(p.instapayFeeAmount) || 0)).toFixed(2));
        const profit = Number((revenue - cost).toFixed(2));
        return {
          id: `prof-instabuy-${p.id}`,
          sourceType: 'cash_liquidity',
          sourceLabel: profit < 0 ? 'خسارة شراء رصيد إنستاباي' : 'ربح شراء رصيد إنستاباي',
          date: p.date || p.createdAt || selectedDate,
          title: `شراء رصيد إنستاباي ${formatCurrency(revenue)} (${p.targetInstapayAccountName || 'إنستاباي'}) بتكلفة ${formatCurrency(cost)}`,
          party: p.supplierName || p.clientName || p.targetInstapayAccountName || 'موزع إنستاباي',
          revenue,
          cost,
          profit,
          hasCostData: true,
          raw: p
        };
      })
      .filter(r => Math.abs(r.profit) >= 0.01),
    ...(dayTransactions || [])
      .filter(t =>
        (t.saleProfit === undefined || t.saleProfit === null) &&
        t.rechargeSource === 'unregistered_client' &&
        t.unregisteredPayoutAmount !== undefined &&
        t.unregisteredPayoutAmount !== null
      )
      .map(t => {
        const revenue = Number(t.amount) || 0;
        const cost = Number(((Number(t.unregisteredPayoutAmount) || 0) + (Number(t.unregisteredInstapayFeeAmount) || 0)).toFixed(2));
        const profit = Number((revenue - cost).toFixed(2));
        return {
          id: `prof-unreg-${t.id}`,
          sourceType: 'unregistered_spread',
          sourceLabel: profit < 0 ? 'خسارة شحن من غير مسجل' : 'ربح شحن من عميل غير مسجل',
          date: t.date,
          title: `شحن من غير مسجل${t.unregisteredPhone ? ` (${t.unregisteredPhone})` : ''} ← ${t.customerName || t.walletLabel || 'عميل'}`,
          party: t.customerName || t.walletLabel || 'عميل',
          revenue,
          cost,
          profit,
          hasCostData: true,
          raw: t
        };
      })
      .filter(r => Math.abs(r.profit) >= 0.01)
  ];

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
  period = 'today', // 'today' | 'week' | 'month' | 'all' | 'range'
  targetDate = getTodayString(),
  cutoffDate = ''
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
    if (period === 'range' && cutoffDate) return dk >= cutoffDate && dk <= refDate;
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

/**
 * Consolidates individual `product_sale` profit rows that belong to the same sales invoice
 * (`raw.salesInvoiceId`) into one per-invoice row while keeping all itemized details for modal inspection.
 */
export function groupInvoiceProfitItems(profitItems = [], salesInvoices = []) {
  const invoicesById = new Map((salesInvoices || []).filter(Boolean).map((inv) => [inv.id, inv]));
  const invoiceGroups = new Map();
  const result = [];

  for (const item of profitItems || []) {
    const invId = item?.sourceType === 'product_sale' ? item?.raw?.salesInvoiceId : null;
    if (!invId) {
      result.push(item);
      continue;
    }

    let group = invoiceGroups.get(invId);
    if (!group) {
      const matchedInv = invoicesById.get(invId) || null;
      group = {
        id: `prof-invoice-${invId}`,
        sourceType: 'product_sale',
        sourceLabel: 'فاتورة مبيعات',
        isInvoiceGroup: true,
        salesInvoiceId: invId,
        salesInvoice: matchedInv,
        date: matchedInv?.date || item.date,
        party: matchedInv?.customerName || item.party || 'عميل نقدي',
        title: '',
        revenue: 0,
        cost: 0,
        profit: 0,
        hasCostData: true,
        hasPartialMissingCost: false,
        groupedItems: []
      };
      invoiceGroups.set(invId, group);
      result.push(group);
    }

    group.groupedItems.push(item);
    group.revenue = Number((group.revenue + (Number(item.revenue) || 0)).toFixed(2));
    group.cost = Number((group.cost + (Number(item.cost) || 0)).toFixed(2));
    group.profit = Number((group.profit + (Number(item.profit) || 0)).toFixed(2));
    if (!item.hasCostData) {
      group.hasCostData = false;
      group.hasPartialMissingCost = true;
    }
  }

  for (const group of invoiceGroups.values()) {
    const inv = group.salesInvoice;
    const invNumber = inv?.invoiceNumber || group.groupedItems[0]?.raw?.salesInvoiceNumber || '';
    const invTitle = inv?.invoiceName ? `${inv.invoiceName} (${invNumber})` : invNumber || 'فاتورة';
    const count = group.groupedItems.length;
    const previewNames = group.groupedItems
      .slice(0, 2)
      .map((it) => it.raw?.productName || it.title)
      .filter(Boolean)
      .join('، ');
    const moreText = count > 2 ? ` +${count - 2} أخرى` : '';
    group.title = `${invTitle} — ${count} ${count === 1 ? 'صنف' : count === 2 ? 'صنفان' : count <= 10 ? 'أصناف' : 'صنف'}${previewNames ? `: ${previewNames}${moreText}` : ''}`;

    if (!group.salesInvoice) {
      group.salesInvoice = {
        id: group.salesInvoiceId,
        invoiceNumber: invNumber || '—',
        customerName: group.party,
        date: group.date,
        subtotal: group.revenue,
        discount: 0,
        netTotal: group.revenue,
        paidAmount: group.revenue,
        remainingAmount: 0,
        totalCost: group.cost,
        totalProfit: group.profit,
        items: group.groupedItems.map((it) => ({
          productName: it.raw?.productName || it.title,
          variantColor: it.raw?.variantColor || '',
          quantity: Number(it.raw?.quantity) || 1,
          unitPrice:
            (Number(it.raw?.quantity) || 1) > 0
              ? Number(((Number(it.revenue) || 0) / (Number(it.raw?.quantity) || 1)).toFixed(2))
              : Number(it.revenue) || 0,
          lineTotal: Number(it.revenue) || 0,
          costPrice: Number(it.raw?.costPrice) || 0,
          profit: Number(it.profit) || 0
        }))
      };
    }
  }

  return result;
}
