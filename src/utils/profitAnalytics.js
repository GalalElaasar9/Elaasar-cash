import { formatCurrency, getSupplierTransferShopProfit } from './formatters.js';

/**
 * Pure computation of daily profits across all 5 income streams
 * (product sales, transfer fees, inbound shift commissions, cash liquidity spread, supplier-client transfer spread)
 * minus daily general expenses.
 */
export function computeDailyProfitSummary({
  daySalesTxs = [],
  dayTransactions = [],
  dayPurchases = [],
  daySupplierTransfers = [],
  dayInboundShifts = [],
  activeInboundShift = null,
  inventory = [],
  selectedDate = ''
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
    .filter(t => (Number(t.fee) || 0) > 0)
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
      date: s.closedAt || s.endedAt || s.startedAt || selectedDate,
      title: `وردية وارد (${s.itemsCount || s.items?.length || 0} بند) بإجمالي ${formatCurrency(s.totalAmount || 0)}`,
      party: s.businessDateLabel || selectedDate,
      revenue: Number(s.totalAmount) || 0,
      cost: 0,
      profit: Number(s.commissionValue) || 0,
      hasCostData: true,
      raw: s
    }));

  const liquidityRows = (dayPurchases || [])
    .filter(p => p.type === 'cash_liquidity' && (Number(p.purchasedCashAmount) || 0) > 0)
    .map(p => {
      const received = Number(p.purchasedCashAmount) || 0;
      const paidCost = Number(p.totalAmount) || 0;
      return {
        id: `prof-liq-${p.id}`,
        sourceType: 'cash_liquidity',
        sourceLabel: 'فارق شراء كاش',
        date: p.date,
        title: `شراء رصيد كاش ${formatCurrency(received)} (${p.invoiceNumber || ''})`,
        party: p.supplierName || 'موزع كاش',
        revenue: received,
        cost: paidCost,
        profit: received - paidCost,
        hasCostData: true,
        raw: p
      };
    })
    .filter(r => r.profit !== 0);

  const supplierTransferRows = (daySupplierTransfers || [])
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
