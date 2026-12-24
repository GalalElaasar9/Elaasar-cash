import {
  formatCurrency,
  formatDateArabic,
  formatTimeArabic,
  formatPhoneLtr,
  formatBusinessDayArabic,
  getLocalDateString,
  cleanEgyptianPhone,
  matchesWalletSearch,
  getPaymentMethodLabel,
  getTxRawRechargeAmount,
  calculateClientCycleTotals
} from './formatters.js';

/**
 * Resolves the YYYY-MM-DD local business date for any transaction, transfer, payment, or purchase.
 */
export function resolveEntityRecordDayKey(rec) {
  if (!rec) return '';
  if (rec.shiftBusinessDate && /^\d{4}-\d{2}-\d{2}$/.test(String(rec.shiftBusinessDate))) {
    return String(rec.shiftBusinessDate);
  }
  if (rec.dateOnly && /^\d{4}-\d{2}-\d{2}$/.test(String(rec.dateOnly))) {
    return String(rec.dateOnly);
  }
  if (rec.businessDate && /^\d{4}-\d{2}-\d{2}$/.test(String(rec.businessDate))) {
    return String(rec.businessDate);
  }
  const rawDate = rec.date || rec.createdAt || rec.startedAt;
  return rawDate ? getLocalDateString(new Date(rawDate)) : '';
}

function doesTimestampFallInWindow(isoDate, startedAt, endedAt) {
  if (!isoDate || !startedAt) return false;
  const ts = new Date(isoDate).getTime();
  const sTs = new Date(startedAt).getTime();
  const eTs = endedAt ? new Date(endedAt).getTime() : Date.now();
  if (Number.isNaN(ts) || Number.isNaN(sTs)) return false;
  return ts >= sTs - 1000 && ts <= (Number.isNaN(eTs) ? Date.now() : eTs) + 1000;
}

/**
 * Matches all transactions belonging to a client (registered wallets or direct customerId/clientId).
 */
export function getAllClientTransactions(client, transactions = []) {
  if (!client) return [];
  const walletIds = new Set((client.wallets || []).map(w => w.id).filter(Boolean));
  const walletPhones = new Set((client.wallets || []).map(w => w.phoneNumber).filter(Boolean));
  return (transactions || []).filter(t => {
    if (!t) return false;
    if (t.isShopWallet) return false;
    if (t.walletId && walletIds.has(t.walletId)) return true;
    if (t.customerId === client.id || t.clientId === client.id) return true;
    if (!t.customerId && !t.clientId && t.walletPhone && walletPhones.has(t.walletPhone)) return true;
    return false;
  });
}

/**
 * Computes normalized client operations & totals for a specific shift (by shiftId, with snapshot fallback).
 */
export function getClientShiftOperations({
  client,
  transactions = [],
  closing = null,
  activeShift = null,
  commissionMode = 'deduct',
  commissionPercent = '0.995'
}) {
  const shiftObj = closing || activeShift;
  const shiftId = shiftObj?.shiftId || null;
  const dayKey = shiftObj?.businessDate || '';
  const startedAt = shiftObj?.startedAt || null;
  const endedAt = closing?.endedAt || activeShift?.reopenedFromEndedAt || null;

  const clientTxs = getAllClientTransactions(client, transactions);
  const walletById = new Map((client?.wallets || []).map(w => [w.id, w]));

  // Build claimed shiftIds from closings so un-tagged legacy operations aren't duplicated across same-day shifts
  const matchedLiveTxs = clientTxs.filter(t => {
    if (shiftId && t.shiftId) {
      return t.shiftId === shiftId;
    }
    if (shiftId && !t.shiftId) {
      if (t.walletId) {
        const linkedWallet = walletById.get(t.walletId);
        if (linkedWallet?.shiftId && linkedWallet.shiftId !== shiftId) {
          return false;
        }
      }
      if (startedAt) {
        return doesTimestampFallInWindow(t.date, startedAt, endedAt);
      }
      return false;
    }
    return dayKey ? resolveEntityRecordDayKey(t) === dayKey : false;
  });

  // Sort chronologically (oldest first)
  const orderedLive = [...matchedLiveTxs].sort(
    (a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime()
  );

  // Fallback to immutable snapshot if live transactions were later purged/cleared
  const snapshotItems = Array.isArray(closing?.operationsSnapshot) ? closing.operationsSnapshot : [];
  const items = orderedLive.length > 0
    ? orderedLive.map(t => {
        const isRecharge = t.type === 'recharge' || t.type === 'limit_reset';
        const isAssignedDebt = t.type === 'assigned_debt';
        const isPayout = t.type === 'client_payment' && Boolean(t.isCreditorPayout);
        const rawAmt = isRecharge ? getTxRawRechargeAmount(t) : (Number(t.amount) || 0);
        const netAmt = Number(t.amount) || 0;
        return {
          id: t.id,
          kind: isRecharge ? 'recharge' : isAssignedDebt ? 'assigned_debt' : isPayout ? 'payout' : 'payment',
          walletId: t.walletId || '',
          phone: t.walletPhone || '',
          label: t.walletLabel || '',
          rawAmount: rawAmt,
          amount: netAmt,
          paymentMethod: t.paymentMethod || '',
          supplierName: t.supplierName || '',
          rerouteNote: t.rerouteNote || '',
          date: t.date,
          time: t.time || formatTimeArabic(t.date),
          notes: t.notes || '',
          rawTx: t
        };
      })
    : snapshotItems;

  const recharges = items.filter(i => i.kind === 'recharge');
  const payments = items.filter(i => i.kind === 'payment' || i.kind === 'payout');

  const rawRechargesAmount =
    orderedLive.length > 0 || recharges.length > 0
      ? recharges.reduce((s, r) => s + (Number(r.rawAmount ?? r.amount) || 0), 0)
      : (closing?.dayRawRechargesAmount != null
          ? Number(closing.dayRawRechargesAmount) || 0
          : (closing?.dayRechargesAmount != null ? Number(closing.dayRechargesAmount) || 0 : 0));

  const liveRechargeTxs = orderedLive.filter(t => t.type === 'recharge' || t.type === 'limit_reset');
  const shiftCycleTotals =
    orderedLive.length > 0
      ? calculateClientCycleTotals(
          liveRechargeTxs,
          closing?.commissionMode || commissionMode,
          closing?.commissionPercent || commissionPercent,
          { clientWallets: client?.wallets }
        )
      : null;

  const netRechargesAmount =
    shiftCycleTotals
      ? shiftCycleTotals.finalAmount
      : (closing?.dayRechargesAmount != null
          ? Number(closing.dayRechargesAmount) || 0
          : recharges.reduce((s, r) => s + (Number(r.amount) || 0), 0));

  const effectiveMode = shiftCycleTotals
    ? shiftCycleTotals.effectiveMode
    : netRechargesAmount > rawRechargesAmount
    ? 'add'
    : netRechargesAmount < rawRechargesAmount
    ? 'deduct'
    : (closing?.commissionMode || commissionMode || 'none');

  const paymentsAmount =
    orderedLive.length > 0 || payments.length > 0
      ? payments.reduce(
          (s, p) => s + (p.kind === 'payout' ? -(Number(p.amount) || 0) : (Number(p.amount) || 0)),
          0
        )
      : (closing?.dayPaymentsAmount != null ? Number(closing.dayPaymentsAmount) || 0 : 0);

  const shiftWallets = resolveClientShiftWallets({
    client,
    items,
    shiftId,
    startedAt,
    endedAt
  });

  return {
    items,
    recharges,
    payments,
    shiftWallets,
    rechargesCount: recharges.length || Number(closing?.dayRechargesCount) || 0,
    rawRechargesAmount: Number(rawRechargesAmount.toFixed(2)),
    netRechargesAmount: Number(netRechargesAmount.toFixed(2)),
    paymentsAmount: Number(paymentsAmount.toFixed(2)),
    effectiveMode
  };
}

/**
 * Resolves all client wallets/numbers belonging to a specific daily shift:
 * - Any wallet matched by an operation in `items`
 * - Any wallet explicitly tagged with `w.shiftId === shiftId`
 * - Any untagged wallet (`!w.shiftId`) created inside `[startedAt, endedAt]`
 */
export function resolveClientShiftWallets({
  client = null,
  wallets = null,
  items = [],
  shiftId = null,
  startedAt = null,
  endedAt = null
} = {}) {
  const safeWallets = Array.isArray(wallets) ? wallets : (client?.wallets || []);
  if (safeWallets.length === 0) return [];

  const matchedIds = new Set();
  const matchedPhones = new Set();
  const phonesMatchedById = new Set();
  for (const item of items || []) {
    const wid = item?.walletId || item?.rawTx?.walletId;
    const rawPhone = item?.phone || item?.rawTx?.walletPhone || '';
    const cleaned = rawPhone ? cleanEgyptianPhone(rawPhone) : '';
    if (wid) {
      matchedIds.add(wid);
      if (cleaned) phonesMatchedById.add(cleaned);
    }
    if (cleaned) matchedPhones.add(cleaned);
  }

  return safeWallets.filter(w => {
    if (!w) return false;
    // Strict boundary: a wallet explicitly registered under another shift NEVER leaks into this shift
    if (shiftId && w.shiftId && w.shiftId !== shiftId) return false;
    // Direct wallet-level match: either explicitly operated on in this shift or registered inside this shift
    if (matchedIds.has(w.id)) return true;
    if (shiftId && w.shiftId === shiftId) return true;
    if (!w.shiftId && startedAt && w.createdAt && doesTimestampFallInWindow(w.createdAt, startedAt, endedAt)) {
      return true;
    }
    const cleanedWalletPhone = w.phoneNumber ? cleanEgyptianPhone(w.phoneNumber) : '';
    if (!cleanedWalletPhone || !matchedPhones.has(cleanedWalletPhone)) return false;
    if (phonesMatchedById.has(cleanedWalletPhone)) return false;
    return true;
  });
}

/**
 * Computes normalized supplier operations & totals for a specific shift (by shiftId, with snapshot fallback).
 */
export function getSupplierShiftOperations({
  supplierAccount = null,
  supplier = null,
  purchases = [],
  closing = null,
  activeShift = null
}) {
  const shiftObj = closing || activeShift;
  const shiftId = shiftObj?.shiftId || null;
  const dayKey = shiftObj?.businessDate || '';
  const startedAt = shiftObj?.startedAt || null;
  const endedAt = closing?.endedAt || null;

  const supObj = supplierAccount?.supplier || supplier || {};
  const allOps = supplierAccount?.operations || (supObj.transfers || []).map(tr => ({
    ...tr,
    kind: 'transfer',
    amount: Number(tr.amount) || 0,
    immediatePaid: tr.paymentStatus === 'paid' ? (Number(tr.paidAmount) || Number(tr.amount) || 0) : 0
  }));
  const allPays = supplierAccount?.payments || supObj.payments || [];
  const allPurchases = (purchases || []).filter(
    p => p && (p.supplierId === supObj.id || (p.supplierName || '').trim().toLowerCase() === (supObj.name || '').trim().toLowerCase())
  );

  const matchFn = (rec) => {
    if (!rec) return false;
    if (shiftId && rec.shiftId) {
      return rec.shiftId === shiftId;
    }
    if (shiftId && !rec.shiftId && startedAt) {
      return doesTimestampFallInWindow(rec.date || rec.createdAt, startedAt, endedAt);
    }
    return dayKey ? resolveEntityRecordDayKey(rec) === dayKey : false;
  };

  const matchedOps = allOps.filter(matchFn);
  const matchedPays = allPays.filter(matchFn);
  const matchedPurchases = allPurchases.filter(matchFn);

  const liveItems = [
    ...matchedOps.map(op => ({
      id: op.id,
      purchaseId: op.purchaseId || null,
      kind: op.kind === 'purchase_invoice' ? 'purchase' : 'transfer',
      recipientName: op.recipientName || op.clientName || (op.kind === 'purchase_invoice' ? 'فاتورة مشتريات' : 'تحويل'),
      recipientPhone: op.recipientPhone || '',
      amount: Number(op.amount) || 0,
      rawAmount: Number(op.rawAmount ?? op.amount) || 0,
      immediatePaid: Number(op.immediatePaid) || 0,
      paymentStatus: op.paymentStatus || 'deferred',
      paymentMethod: op.supplierPayMethod || op.paymentMethod || '',
      code: op.transactionCode || op.invoiceNumber || '',
      date: op.date || op.createdAt,
      time: op.time || formatTimeArabic(op.date || op.createdAt),
      notes: op.notes || ''
    })),
    ...matchedPays.map(p => ({
      id: p.id,
      kind: p.isDebtorCollection ? 'collection' : 'payment',
      recipientName: p.isDebtorCollection ? 'تحصيل من المورد' : 'سداد للمورد',
      recipientPhone: '',
      amount: Number(p.amount) || 0,
      rawAmount: Number(p.amount) || 0,
      immediatePaid: 0,
      paymentMethod: p.paymentMethod || p.method || 'cash',
      code: '',
      date: p.date || p.createdAt,
      time: p.time || formatTimeArabic(p.date || p.createdAt),
      notes: p.notes || ''
    }))
  ];

  // Add standalone purchases not already represented as purchase_invoice in supplierAccount.operations
  const opPurchaseIds = new Set(matchedOps.map(o => o.purchaseId || o.id).filter(Boolean));
  for (const pur of matchedPurchases) {
    if (opPurchaseIds.has(pur.id)) continue;
    liveItems.push({
      id: pur.id,
      kind: 'purchase',
      recipientName: `فاتورة مشتريات ${pur.invoiceNumber || ''}`.trim(),
      recipientPhone: '',
      amount: Number(pur.totalAmount) || 0,
      rawAmount: Number(pur.totalAmount) || 0,
      immediatePaid: Number(pur.paidAmount) || 0,
      paymentMethod: pur.paymentMethod || '',
      code: pur.invoiceNumber || '',
      date: pur.date || pur.createdAt,
      time: pur.time || formatTimeArabic(pur.date || pur.createdAt),
      notes: pur.notes || ''
    });
  }

  liveItems.sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());

  const snapshotItems = Array.isArray(closing?.operationsSnapshot) ? closing.operationsSnapshot : [];
  const items = liveItems.length > 0 ? liveItems : snapshotItems;

  const transfersAndInvoices = items.filter(i => i.kind === 'transfer' || i.kind === 'purchase');
  const paymentsList = items.filter(i => i.kind === 'payment' || i.kind === 'collection');

  const operationsCount = transfersAndInvoices.length || Number(closing?.dayOperationsCount) || 0;
  const operationsAmount = transfersAndInvoices.reduce((s, o) => s + (Number(o.amount) || 0), 0);
  const paymentsAmount =
    transfersAndInvoices.reduce((s, o) => s + (Number(o.immediatePaid) || 0), 0) +
    paymentsList.reduce((s, p) => s + (p.kind === 'collection' ? -(Number(p.amount) || 0) : (Number(p.amount) || 0)), 0);

  return {
    items,
    transfersCount: transfersAndInvoices.length,
    paymentsCount: paymentsList.length,
    operationsCount,
    operationsAmount: Number(operationsAmount.toFixed(2)),
    paymentsAmount: Number(paymentsAmount.toFixed(2))
  };
}

/**
 * Returns chronological list of shift cards for an entity (client or supplier) on `dayKey` (or all days if `dayKey === 'all'`),
 * numbered properly (`يومية 1`, `يومية 2`, ...) when multiple shifts exist on the same business day.
 */
export function buildEntityDayShiftsAndUnshifted({
  entity,
  supplierAccount = null,
  transactions = [],
  purchases = [],
  dayKey = 'all',
  kind = 'client',
  commissionMode = 'deduct',
  commissionPercent = '0.995'
}) {
  if (!entity) {
    return { shiftCards: [], unshiftedItems: [], availableDayKeys: [] };
  }

  const closings = Array.isArray(entity.dailyClosings) ? entity.dailyClosings : [];
  const activeShift = entity.dailyShift?.isActive ? entity.dailyShift : null;

  // Group closings by businessDate chronologically (oldest first) so sequence 1, 2, 3 is deterministic
  const byDayClosings = new Map();
  const sortedClosings = [...closings].sort(
    (a, b) => new Date(a.endedAt || a.startedAt || 0).getTime() - new Date(b.endedAt || b.startedAt || 0).getTime()
  );
  for (const c of sortedClosings) {
    const dk = c.businessDate || resolveEntityRecordDayKey(c);
    if (!byDayClosings.has(dk)) byDayClosings.set(dk, []);
    byDayClosings.get(dk).push(c);
  }

  const normalizedClosings = [];
  for (const [dk, list] of byDayClosings.entries()) {
    list.forEach((c, idx) => {
      const seq = c.sequenceNumber || (idx + 1);
      const displayTitle = (c.title || '').trim() || `يومية ${seq}`;
      normalizedClosings.push({ ...c, businessDate: dk, sequenceNumber: seq, title: displayTitle });
    });
  }

  const filteredClosings = normalizedClosings
    .filter(c => dayKey === 'all' || c.businessDate === dayKey)
    .sort((a, b) => new Date(a.endedAt || a.startedAt || 0).getTime() - new Date(b.endedAt || b.startedAt || 0).getTime());

  const claimedOpIds = new Set();
  const shiftCards = filteredClosings.map(c => {
    const opsData =
      kind === 'client'
        ? getClientShiftOperations({
            client: entity,
            transactions,
            closing: c,
            commissionMode,
            commissionPercent
          })
        : getSupplierShiftOperations({
            supplierAccount,
            supplier: entity,
            purchases,
            closing: c
          });

    opsData.items.forEach(item => {
      if (item?.id) claimedOpIds.add(item.id);
    });

    return {
      id: c.id,
      shiftId: c.shiftId,
      isOpen: false,
      title: c.title,
      sequenceNumber: c.sequenceNumber,
      businessDate: c.businessDate,
      businessDateLabel: c.businessDateLabel || formatBusinessDayArabic(c.businessDate),
      startedAt: c.startedAt,
      startedAtTimeStr: c.startedAtTimeStr || formatTimeArabic(c.startedAt),
      endedAt: c.endedAt,
      endedAtTimeStr: c.endedAtTimeStr || formatTimeArabic(c.endedAt),
      closedBy: c.closedBy || '',
      closingRemainingDebt: c.closingRemainingDebt,
      closingCreditExcess: c.closingCreditExcess,
      closingNetBalance: c.closingNetBalance,
      closingRemainingCreditor: c.closingRemainingCreditor,
      closingDebtorBalance: c.closingDebtorBalance,
      ...opsData
    };
  });

  // Include active open shift if it belongs to selected dayKey (or 'all')
  if (activeShift && (dayKey === 'all' || activeShift.businessDate === dayKey)) {
    const sameDayClosedCount = (byDayClosings.get(activeShift.businessDate) || []).length;
    const nextSeq = sameDayClosedCount + 1;
    const openTitle = (activeShift.title || '').trim() || `يومية ${nextSeq}`;
    const openOps =
      kind === 'client'
        ? getClientShiftOperations({
            client: entity,
            transactions,
            activeShift,
            commissionMode,
            commissionPercent
          })
        : getSupplierShiftOperations({
            supplierAccount,
            supplier: entity,
            purchases,
            activeShift
          });
    openOps.items.forEach(item => {
      if (item?.id) claimedOpIds.add(item.id);
    });

    shiftCards.push({
      id: activeShift.shiftId || 'open-shift',
      shiftId: activeShift.shiftId,
      isOpen: true,
      title: openTitle,
      sequenceNumber: nextSeq,
      businessDate: activeShift.businessDate,
      businessDateLabel: activeShift.businessDateLabel || formatBusinessDayArabic(activeShift.businessDate),
      startedAt: activeShift.startedAt,
      startedAtTimeStr: activeShift.startedAtTimeStr || formatTimeArabic(activeShift.startedAt),
      endedAt: null,
      endedAtTimeStr: 'مفتوحة الآن',
      closedBy: '',
      ...openOps
    });
  }

  // Collect all day keys with activity + any unshifted items for `dayKey`
  const dayKeysSet = new Set();
  normalizedClosings.forEach(c => {
    if (c.businessDate) dayKeysSet.add(c.businessDate);
  });
  if (activeShift?.businessDate) dayKeysSet.add(activeShift.businessDate);

  let unshiftedItems = [];
  if (kind === 'client') {
    const allClientTxs = getAllClientTransactions(entity, transactions);
    allClientTxs.forEach(t => {
      const dk = resolveEntityRecordDayKey(t);
      if (dk) dayKeysSet.add(dk);
    });

    unshiftedItems = allClientTxs
      .filter(t => {
        if (claimedOpIds.has(t.id)) return false;
        if (dayKey !== 'all' && resolveEntityRecordDayKey(t) !== dayKey) return false;
        return true;
      })
      .sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime())
      .map(t => {
        const isRecharge = t.type === 'recharge' || t.type === 'limit_reset';
        const isAssignedDebt = t.type === 'assigned_debt';
        const isPayout = t.type === 'client_payment' && Boolean(t.isCreditorPayout);
        return {
          id: t.id,
          kind: isRecharge ? 'recharge' : isAssignedDebt ? 'assigned_debt' : isPayout ? 'payout' : 'payment',
          phone: t.walletPhone || '',
          label: t.walletLabel || '',
          rawAmount: isRecharge ? getTxRawRechargeAmount(t) : (Number(t.amount) || 0),
          amount: Number(t.amount) || 0,
          paymentMethod: t.paymentMethod || '',
          supplierName: t.supplierName || '',
          rerouteNote: t.rerouteNote || '',
          date: t.date,
          time: t.time || formatTimeArabic(t.date),
          notes: t.notes || '',
          rawTx: t
        };
      });
  } else {
    const allOps = supplierAccount?.operations || entity.transfers || [];
    const allPays = supplierAccount?.payments || entity.payments || [];
    const allPurchases = (purchases || []).filter(
      p => p && (p.supplierId === entity.id || (p.supplierName || '').trim().toLowerCase() === (entity.name || '').trim().toLowerCase())
    );
    allOps.forEach(o => { const dk = resolveEntityRecordDayKey(o); if (dk) dayKeysSet.add(dk); });
    allPays.forEach(p => { const dk = resolveEntityRecordDayKey(p); if (dk) dayKeysSet.add(dk); });
    allPurchases.forEach(p => { const dk = resolveEntityRecordDayKey(p); if (dk) dayKeysSet.add(dk); });

    const combined = [];
    const opPurIds = new Set();
    for (const op of allOps) {
      if (op.purchaseId) opPurIds.add(op.purchaseId);
      if (claimedOpIds.has(op.id)) continue;
      if (dayKey !== 'all' && resolveEntityRecordDayKey(op) !== dayKey) continue;
      combined.push({
        id: op.id,
        purchaseId: op.purchaseId || null,
        kind: op.kind === 'purchase_invoice' ? 'purchase' : 'transfer',
        recipientName: op.recipientName || op.clientName || (op.kind === 'purchase_invoice' ? 'فاتورة مشتريات' : 'تحويل'),
        recipientPhone: op.recipientPhone || '',
        amount: Number(op.amount) || 0,
        rawAmount: Number(op.rawAmount ?? op.amount) || 0,
        immediatePaid: Number(op.immediatePaid) || 0,
        paymentMethod: op.supplierPayMethod || op.paymentMethod || '',
        code: op.transactionCode || op.invoiceNumber || '',
        date: op.date || op.createdAt,
        time: op.time || formatTimeArabic(op.date || op.createdAt),
        notes: op.notes || ''
      });
    }
    for (const p of allPays) {
      if (claimedOpIds.has(p.id)) continue;
      if (dayKey !== 'all' && resolveEntityRecordDayKey(p) !== dayKey) continue;
      combined.push({
        id: p.id,
        kind: p.isDebtorCollection ? 'collection' : 'payment',
        recipientName: p.isDebtorCollection ? 'تحصيل من المورد' : 'سداد للمورد',
        recipientPhone: '',
        amount: Number(p.amount) || 0,
        rawAmount: Number(p.amount) || 0,
        immediatePaid: 0,
        paymentMethod: p.paymentMethod || p.method || 'cash',
        code: '',
        date: p.date || p.createdAt,
        time: p.time || formatTimeArabic(p.date || p.createdAt),
        notes: p.notes || ''
      });
    }
    for (const pur of allPurchases) {
      if (opPurIds.has(pur.id) || claimedOpIds.has(pur.id)) continue;
      if (dayKey !== 'all' && resolveEntityRecordDayKey(pur) !== dayKey) continue;
      combined.push({
        id: pur.id,
        kind: 'purchase',
        recipientName: `فاتورة مشتريات ${pur.invoiceNumber || ''}`.trim(),
        recipientPhone: '',
        amount: Number(pur.totalAmount) || 0,
        rawAmount: Number(pur.totalAmount) || 0,
        immediatePaid: Number(pur.paidAmount) || 0,
        paymentMethod: pur.paymentMethod || '',
        code: pur.invoiceNumber || '',
        date: pur.date || pur.createdAt,
        time: pur.time || formatTimeArabic(pur.date || pur.createdAt),
        notes: pur.notes || ''
      });
    }
    combined.sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());
    unshiftedItems = combined;
  }

  const availableDayKeys = Array.from(dayKeysSet).sort((a, b) => b.localeCompare(a));

  return { shiftCards, unshiftedItems, availableDayKeys };
}

function normalizeWhatsAppPhoneGroupKey(phone) {
  if (!phone) return '';
  const cleaned = cleanEgyptianPhone(phone);
  if (cleaned) return cleaned;
  return String(phone).replace(/\s+/g, '').trim();
}

/**
 * Merges repeated recharge operations targeting the same wallet/phone inside a single client shift,
 * strictly preserving the EXACT display order of `shiftWallets` (رقم 1, رقم 2, ...), including 0 EGP
 * numbers in their exact position, and keeping non-recharge items (payments/payouts) after them.
 */
function aggregateClientShiftItemsForWhatsApp(items = [], shiftWallets = [], options = {}) {
  const { excludeUnmatched = false } = options;
  const nonRechargeItems = [];
  const rechargeByWalletId = new Map();
  const unattachedByPhone = new Map();
  const looseRecharges = [];

  const shiftWalletIdSet = new Set((shiftWallets || []).map(w => w?.id).filter(Boolean));
  const shiftPhoneSet = new Set((shiftWallets || []).map(w => normalizeWhatsAppPhoneGroupKey(w?.phoneNumber)).filter(Boolean));

  for (const item of items) {
    if (!item) continue;
    if (item.kind !== 'recharge') {
      nonRechargeItems.push(item);
      continue;
    }
    const wid = item.walletId || item.rawTx?.walletId || '';
    const phoneKey = normalizeWhatsAppPhoneGroupKey(item.phone || item.rawTx?.walletPhone);
    const rawVal = Number(item.rawAmount ?? item.amount) || 0;
    const netVal = Number(item.amount) || 0;

    if (wid && shiftWalletIdSet.has(wid)) {
      const prev = rechargeByWalletId.get(wid);
      if (prev) {
        prev.rawAmount = Number((prev.rawAmount + rawVal).toFixed(2));
        prev.amount = Number((prev.amount + netVal).toFixed(2));
        prev.mergedCount += 1;
      } else {
        rechargeByWalletId.set(wid, {
          ...item,
          walletId: wid,
          rawAmount: Number(rawVal.toFixed(2)),
          amount: Number(netVal.toFixed(2)),
          mergedCount: 1
        });
      }
      continue;
    }

    if (!wid && phoneKey && shiftPhoneSet.has(phoneKey)) {
      const prev = unattachedByPhone.get(phoneKey);
      if (prev) {
        prev.rawAmount = Number((prev.rawAmount + rawVal).toFixed(2));
        prev.amount = Number((prev.amount + netVal).toFixed(2));
        prev.mergedCount += 1;
      } else {
        unattachedByPhone.set(phoneKey, {
          ...item,
          rawAmount: Number(rawVal.toFixed(2)),
          amount: Number(netVal.toFixed(2)),
          mergedCount: 1
        });
      }
      continue;
    }

    // Either no shiftWallets provided (unshifted/legacy), or item does not match any shift wallet
    looseRecharges.push(item);
  }

  const orderedRechargeLines = [];

  if (Array.isArray(shiftWallets) && shiftWallets.length > 0) {
    const claimedPhones = new Set();
    const seenWalletKeys = new Set();

    for (const w of shiftWallets) {
      if (!w || !w.phoneNumber) continue;
      const wPhoneKey = normalizeWhatsAppPhoneGroupKey(w.phoneNumber);
      const dedupeKey = w.id || wPhoneKey;
      if (dedupeKey && seenWalletKeys.has(dedupeKey)) continue;
      if (dedupeKey) seenWalletKeys.add(dedupeKey);

      const matchedById = w.id ? rechargeByWalletId.get(w.id) : null;
      const matchedUnattached = !claimedPhones.has(wPhoneKey) ? unattachedByPhone.get(wPhoneKey) : null;
      if (matchedUnattached && wPhoneKey) claimedPhones.add(wPhoneKey);

      if (matchedById || matchedUnattached) {
        const rawSum = Number((((matchedById?.rawAmount) || 0) + ((matchedUnattached?.rawAmount) || 0)).toFixed(2));
        const netSum = Number((((matchedById?.amount) || 0) + ((matchedUnattached?.amount) || 0)).toFixed(2));
        const baseItem = matchedById || matchedUnattached;
        orderedRechargeLines.push({
          ...baseItem,
          walletId: w.id || baseItem.walletId || '',
          phone: w.phoneNumber,
          label: w.label || baseItem.label || '',
          rawAmount: rawSum,
          amount: netSum,
          mergedCount: (matchedById?.mergedCount || 0) + (matchedUnattached?.mergedCount || 0)
        });
      } else {
        orderedRechargeLines.push({
          id: `zero-wallet-${w.id || wPhoneKey || orderedRechargeLines.length}`,
          kind: 'recharge',
          walletId: w.id || '',
          phone: w.phoneNumber,
          label: w.label || '',
          rawAmount: 0,
          amount: 0,
          mergedCount: 0,
          isZeroPlaceholder: true
        });
      }
    }

    if (!excludeUnmatched && looseRecharges.length > 0) {
      const looseMap = new Map();
      for (const item of looseRecharges) {
        const key = normalizeWhatsAppPhoneGroupKey(item.phone);
        const rawVal = Number(item.rawAmount ?? item.amount) || 0;
        const netVal = Number(item.amount) || 0;
        if (key && looseMap.has(key)) {
          const prev = looseMap.get(key);
          prev.rawAmount = Number((prev.rawAmount + rawVal).toFixed(2));
          prev.amount = Number((prev.amount + netVal).toFixed(2));
          prev.mergedCount += 1;
        } else {
          const entry = {
            ...item,
            rawAmount: Number(rawVal.toFixed(2)),
            amount: Number(netVal.toFixed(2)),
            mergedCount: 1
          };
          if (key) looseMap.set(key, entry);
          orderedRechargeLines.push(entry);
        }
      }
    }
  } else if (!excludeUnmatched) {
    const looseMap = new Map();
    for (const item of looseRecharges) {
      const key = normalizeWhatsAppPhoneGroupKey(item.phone);
      const rawVal = Number(item.rawAmount ?? item.amount) || 0;
      const netVal = Number(item.amount) || 0;
      if (key && looseMap.has(key)) {
        const prev = looseMap.get(key);
        prev.rawAmount = Number((prev.rawAmount + rawVal).toFixed(2));
        prev.amount = Number((prev.amount + netVal).toFixed(2));
        prev.mergedCount += 1;
      } else {
        const entry = {
          ...item,
          rawAmount: Number(rawVal.toFixed(2)),
          amount: Number(netVal.toFixed(2)),
          mergedCount: 1
        };
        if (key) looseMap.set(key, entry);
        orderedRechargeLines.push(entry);
      }
    }
  }

  return [...orderedRechargeLines, ...nonRechargeItems];
}

/**
 * Audits a client shift before generating/copying a WhatsApp invoice:
 * verifies every recharge number actually exists in the shift's wallets (`shiftWallets`),
 * checks the arithmetic total, and returns a clean `verifiedShiftCard` excluding any foreign items.
 */
export function auditClientShiftWhatsApp({ shiftCard, clientWallets = null } = {}) {
  if (!shiftCard) {
    return {
      isValid: true,
      extraneousItems: [],
      extraneousPhones: [],
      hasTotalMismatch: false,
      expectedRawTotal: 0,
      verifiedRawTotal: 0,
      verifiedShiftCard: null
    };
  }

  const allowedWallets = Array.isArray(shiftCard.shiftWallets)
    ? shiftCard.shiftWallets
    : Array.isArray(clientWallets)
    ? clientWallets
    : [];
  const allowedWalletIds = new Set(allowedWallets.map(w => w?.id).filter(Boolean));
  const allowedPhones = new Set(
    allowedWallets.map(w => normalizeWhatsAppPhoneGroupKey(w?.phoneNumber)).filter(Boolean)
  );

  const verifiedItems = [];
  const extraneousItems = [];
  const extraneousPhoneSet = new Set();

  let verifiedRawSum = 0;
  let verifiedNetSum = 0;
  let verifiedRechargesCount = 0;

  for (const item of shiftCard.items || []) {
    if (!item) continue;
    if (item.kind !== 'recharge') {
      verifiedItems.push(item);
      continue;
    }

    const wid = item.walletId || item.rawTx?.walletId || '';
    const phoneKey = normalizeWhatsAppPhoneGroupKey(item.phone || item.walletPhone || item.rawTx?.walletPhone);
    const belongsToShiftWallet = wid
      ? allowedWalletIds.has(wid)
      : Boolean(phoneKey && allowedPhones.has(phoneKey));

    if (belongsToShiftWallet) {
      verifiedItems.push(item);
      verifiedRawSum += Number(item.rawAmount ?? item.amount) || 0;
      verifiedNetSum += Number(item.amount) || 0;
      verifiedRechargesCount += 1;
    } else {
      extraneousItems.push(item);
      const displayPhone = item.phone || item.walletPhone || item.rawTx?.walletPhone || 'رقم غير محدد';
      extraneousPhoneSet.add(displayPhone);
    }
  }

  const expectedRawTotal = Number((Number(shiftCard.rawRechargesAmount) || 0).toFixed(2));
  const verifiedRawTotal = Number(verifiedRawSum.toFixed(2));
  const verifiedNetTotal = Number(verifiedNetSum.toFixed(2));
  const hasTotalMismatch =
    (verifiedRechargesCount > 0 || extraneousItems.length > 0) &&
    Math.abs(expectedRawTotal - verifiedRawTotal) > 0.01;

  const isValid = extraneousItems.length === 0 && !hasTotalMismatch;

  const resolvedVerifiedNet = isValid
    ? Number((Number(shiftCard.netRechargesAmount) || 0).toFixed(2))
    : expectedRawTotal > 0 && Number(shiftCard.netRechargesAmount) > 0
    ? Number(((verifiedRawTotal * Number(shiftCard.netRechargesAmount)) / expectedRawTotal).toFixed(2))
    : (verifiedRechargesCount > 0 && verifiedNetTotal === 0 ? verifiedRawTotal : verifiedNetTotal);

  const verifiedShiftCard = {
    ...shiftCard,
    items: verifiedItems,
    recharges: verifiedItems.filter(i => i.kind === 'recharge'),
    rechargesCount: verifiedRechargesCount,
    rawRechargesAmount: verifiedRawTotal,
    netRechargesAmount: resolvedVerifiedNet,
    shiftWallets: allowedWallets
  };

  return {
    isValid,
    extraneousItems,
    extraneousPhones: Array.from(extraneousPhoneSet),
    hasTotalMismatch,
    expectedRawTotal,
    verifiedRawTotal,
    verifiedShiftCard
  };
}

export function auditClientFullDayWhatsApp({ shiftCards = [], clientWallets = null } = {}) {
  const issues = [];
  const verifiedShiftCards = [];

  for (const sc of shiftCards || []) {
    const res = auditClientShiftWhatsApp({ shiftCard: sc, clientWallets });
    verifiedShiftCards.push(res.verifiedShiftCard || sc);
    if (!res.isValid) {
      issues.push({
        shiftTitle: sc.title || 'يومية',
        extraneousPhones: res.extraneousPhones,
        expectedRawTotal: res.expectedRawTotal,
        verifiedRawTotal: res.verifiedRawTotal
      });
    }
  }

  return {
    isValid: issues.length === 0,
    issues,
    verifiedShiftCards
  };
}

/**
 * Merges repeated transfer operations targeting the same recipient phone number inside a supplier shift,
 * preserving chronological first-appearance order.
 */
function aggregateSupplierShiftItemsForWhatsApp(items = []) {
  const result = [];
  const transferByPhone = new Map();

  for (const item of items) {
    if (!item) continue;
    if (item.kind === 'transfer') {
      const key = normalizeWhatsAppPhoneGroupKey(item.recipientPhone);
      const amtVal = Number(item.amount) || 0;
      const immVal = Number(item.immediatePaid) || 0;
      if (key && transferByPhone.has(key)) {
        const existing = transferByPhone.get(key);
        existing.amount = Number((existing.amount + amtVal).toFixed(2));
        existing.immediatePaid = Number((existing.immediatePaid + immVal).toFixed(2));
        existing.mergedCount += 1;
      } else {
        const entry = {
          ...item,
          amount: Number(amtVal.toFixed(2)),
          immediatePaid: Number(immVal.toFixed(2)),
          mergedCount: 1
        };
        if (key) transferByPhone.set(key, entry);
        result.push(entry);
      }
      continue;
    }
    result.push(item);
  }

  return result;
}

function formatClientOperationLine(item, idx) {
  if (item.kind === 'recharge') {
    const phoneTxt = item.phone ? formatPhoneLtr(item.phone) : 'خط العميل';
    const raw = Number(item.rawAmount ?? item.amount) || 0;
    const net = Number(item.amount) || 0;
    const netNote = Math.abs(raw - net) > 0.01 ? ` [صافي: ${formatCurrency(net)}]` : '';
    return `${idx + 1}. شحن ${phoneTxt}: ${formatCurrency(raw)}${netNote}`;
  }
  if (item.kind === 'payout') {
    return `${idx + 1}. صرف مستحقات (${getPaymentMethodLabel(item.paymentMethod || 'cash')}): ${formatCurrency(item.amount)}`;
  }
  if (item.kind === 'assigned_debt') {
    return `${idx + 1}. دين محوّل: ${formatCurrency(item.amount)}`;
  }
  return `${idx + 1}. سداد (${getPaymentMethodLabel(item.paymentMethod || 'cash')}): ${formatCurrency(item.amount)}`;
}

function formatSupplierOperationLine(item, idx) {
  if (item.kind === 'payment') {
    return `${idx + 1}. سداد للمورد (${getPaymentMethodLabel(item.paymentMethod || 'cash')}): ${formatCurrency(item.amount)}`;
  }
  if (item.kind === 'collection') {
    return `${idx + 1}. تحصيل من المورد (${getPaymentMethodLabel(item.paymentMethod || 'cash')}): ${formatCurrency(item.amount)}`;
  }
  if (item.kind === 'purchase') {
    return `${idx + 1}. ${item.recipientName}: ${formatCurrency(item.amount)}`;
  }
  const phoneTxt = item.recipientPhone ? ` (${formatPhoneLtr(item.recipientPhone)})` : '';
  const immTxt = item.immediatePaid > 0 ? ` [مدفوع فوراً: ${formatCurrency(item.immediatePaid)}]` : '';
  return `${idx + 1}. تحويل إلى ${item.recipientName}${phoneTxt}: ${formatCurrency(item.amount)}${immTxt}`;
}

/**
 * Generates an itemized WhatsApp report for ONE specific client shift (closed or open).
 */
export function buildClientSingleShiftWhatsApp({
  clientName = '',
  shiftCard,
  clientWallets = null,
  currentRemainingDebt = 0,
  currentCreditExcess = 0
} = {}) {
  if (!shiftCard) return '';
  const aggregatedItems = aggregateClientShiftItemsForWhatsApp(
    shiftCard.items || [],
    shiftCard.shiftWallets ?? clientWallets ?? []
  );
  const opLines = aggregatedItems.map(formatClientOperationLine);

  const rawAmt = Number((Number(shiftCard.rawRechargesAmount) || 0).toFixed(2));
  const netAmt = Number((Number(shiftCard.netRechargesAmount) || 0).toFixed(2));
  const paidAmt = Number((Number(shiftCard.paymentsAmount) || 0).toFixed(2));
  const shiftNetRemaining = Number((netAmt - paidAmt).toFixed(2));
  const hasCommissionDiff = Math.abs(rawAmt - netAmt) > 0.01;
  const countLabel = `${shiftCard.rechargesCount || 0} عملية`;

  const totalSummaryLines = [
    hasCommissionDiff
      ? `إجمالي مبلغ اليومية بالكامل (قبل العمولة — ${countLabel}): ${formatCurrency(rawAmt)}`
      : `إجمالي مبلغ اليومية بالكامل (${countLabel}): ${formatCurrency(rawAmt)}`,
    ...(hasCommissionDiff ? [`المطلوب لليومية (بعد العمولة): ${formatCurrency(netAmt)}`] : []),
    `إجمالي السداد في اليومية: ${formatCurrency(paidAmt)}`
  ];

  const shiftBalanceLine =
    shiftNetRemaining > 0.009
      ? `صافي المتبقي في اليومية: ${formatCurrency(shiftNetRemaining)}`
      : shiftNetRemaining < -0.009
      ? `فائض السداد في اليومية: ${formatCurrency(Math.abs(shiftNetRemaining))}`
      : netAmt > 0 || paidAmt > 0
      ? 'حالة اليومية: خالصة (0 ج.م)'
      : '';

  const overallRemainingNum = Number(currentRemainingDebt) || 0;
  const overallCreditNum = Number(currentCreditExcess) || 0;
  const endStatusLine = !shiftCard.isOpen && shiftCard.closingRemainingDebt != null
    ? (shiftCard.closingRemainingDebt > 0
        ? `المتبقي عند التقفيل: ${formatCurrency(shiftCard.closingRemainingDebt)}`
        : shiftCard.closingCreditExcess > 0
        ? `رصيد دائن للعميل عند التقفيل: ${formatCurrency(shiftCard.closingCreditExcess)}`
        : 'الحساب عند التقفيل: خالص (0 ج.م)')
    : (overallRemainingNum > 0
        ? `إجمالي المتبقي المطلوب على الحساب: ${formatCurrency(overallRemainingNum)}`
        : overallCreditNum > 0
        ? `رصيد دائن لحضرتكم: ${formatCurrency(overallCreditNum)}`
        : 'الحساب الإجمالي خالص تماماً (0 ج.م)');

  const showBothBalances =
    shiftBalanceLine &&
    (shiftCard.isOpen
      ? overallRemainingNum <= 0 || Math.abs(shiftNetRemaining - overallRemainingNum) > 0.01
      : shiftCard.closingRemainingDebt == null || Math.abs(shiftNetRemaining - (Number(shiftCard.closingRemainingDebt) || 0)) > 0.01);

  return [
    'السلام عليكم ورحمة الله وبركاته،',
    `تفاصيل ${shiftCard.title} — محلات الأعصر`,
    `العميل: ${clientName}`,
    `التاريخ: ${shiftCard.businessDateLabel}${shiftCard.isOpen ? ' (مفتوحة)' : ''}`,
    '-----------------------------',
    ...(opLines.length > 0 ? opLines : ['لا توجد عمليات مسجلة في هذه اليومية.']),
    '-----------------------------',
    ...totalSummaryLines,
    ...(showBothBalances ? [shiftBalanceLine] : []),
    endStatusLine,
    '-----------------------------',
    'شاكرين لحضرتكم، نسعد دائماً بخدمتكم.'
  ].join('\n');
}

/**
 * Generates a full-day WhatsApp statement for a client including ALL shifts on that day (1, 2, ...).
 */
export function buildClientFullDayWhatsApp({
  clientName = '',
  dayKey = '',
  dayLabel = '',
  shiftCards = [],
  unshiftedItems = [],
  currentRemainingDebt = 0,
  currentCreditExcess = 0
} = {}) {
  const dateTitle = dayLabel || (dayKey && dayKey !== 'all' ? formatBusinessDayArabic(dayKey) : formatDateArabic(new Date()));
  const sections = [];

  for (const sc of shiftCards) {
    const aggregated = aggregateClientShiftItemsForWhatsApp(sc.items || [], sc.shiftWallets || []);
    const rawAmt = Number((Number(sc.rawRechargesAmount) || 0).toFixed(2));
    const netAmt = Number((Number(sc.netRechargesAmount) || 0).toFixed(2));
    const hasDiff = Math.abs(rawAmt - netAmt) > 0.01;
    const lines = [
      `📌 *${sc.title}*${sc.isOpen ? ' (مفتوحة)' : ''}`,
      ...aggregated.map((item, idx) => `  ${formatClientOperationLine(item, idx)}`),
      hasDiff
        ? `  ← إجمالي مبلغ اليومية بالكامل: ${formatCurrency(rawAmt)} (المطلوب: ${formatCurrency(netAmt)}) | السداد: ${formatCurrency(sc.paymentsAmount)}`
        : `  ← إجمالي مبلغ اليومية بالكامل: ${formatCurrency(rawAmt)} | السداد: ${formatCurrency(sc.paymentsAmount)}`
    ];
    if (!sc.isOpen && sc.closingRemainingDebt != null) {
      lines.push(`  ← رصيد نهاية ${sc.title}: ${sc.closingRemainingDebt > 0 ? formatCurrency(sc.closingRemainingDebt) : 'خالص (0 ج.م)'}`);
    }
    sections.push(lines.join('\n'));
  }

  if (unshiftedItems.length > 0) {
    const aggregatedUnshifted = aggregateClientShiftItemsForWhatsApp(unshiftedItems);
    sections.push(
      [
        '📌 *عمليات أخرى في نفس اليوم*',
        ...aggregatedUnshifted.map((it, idx) => `  ${formatClientOperationLine(it, idx)}`)
      ].join('\n')
    );
  }

  const allRechargesCount =
    shiftCards.reduce((s, sc) => s + (Number(sc.rechargesCount) || (sc.recharges || []).length || 0), 0) +
    unshiftedItems.filter(i => i.kind === 'recharge').length;
  const allPayments = [
    ...shiftCards.flatMap(s => s.payments || []),
    ...unshiftedItems.filter(i => i.kind === 'payment' || i.kind === 'payout')
  ];
  const totalDayRaw = Number((
    shiftCards.reduce((s, sc) => s + (Number(sc.rawRechargesAmount) || 0), 0) +
    unshiftedItems.filter(i => i.kind === 'recharge').reduce((s, r) => s + (Number(r.rawAmount ?? r.amount) || 0), 0)
  ).toFixed(2));
  const totalDayNet = Number((
    shiftCards.reduce((s, sc) => s + (Number(sc.netRechargesAmount) || 0), 0) +
    unshiftedItems.filter(i => i.kind === 'recharge').reduce((s, r) => s + (Number(r.amount) || 0), 0)
  ).toFixed(2));
  const totalDayPaid = Number((
    shiftCards.reduce((s, sc) => s + (Number(sc.paymentsAmount) || 0), 0) +
    unshiftedItems
      .filter(i => i.kind === 'payment' || i.kind === 'payout')
      .reduce((s, p) => s + (p.kind === 'payout' ? -(Number(p.amount) || 0) : (Number(p.amount) || 0)), 0)
  ).toFixed(2));
  const fallbackPaid = allPayments.reduce((s, p) => s + (p.kind === 'payout' ? -(Number(p.amount) || 0) : (Number(p.amount) || 0)), 0);
  const resolvedDayPaid = totalDayPaid !== 0 ? totalDayPaid : fallbackPaid;
  const hasDayDiff = Math.abs(totalDayRaw - totalDayNet) > 0.01;

  const currentStatus = currentRemainingDebt > 0.009
    ? `إجمالي المتبقي المطلوب الآن: ${formatCurrency(currentRemainingDebt)}`
    : currentCreditExcess > 0.009
    ? `الرصيد الدائن لحضرتكم الآن: ${formatCurrency(currentCreditExcess)}`
    : 'الحساب الإجمالي خالص تماماً (0 ج.م)';

  return [
    'السلام عليكم ورحمة الله وبركاته،',
    `تقرير يوم كامل (${dateTitle}) — محلات الأعصر`,
    `العميل: ${clientName} | عدد اليوميات: ${shiftCards.length}`,
    '=============================',
    ...(sections.length > 0 ? [sections.join('\n\n')] : ['لا توجد عمليات مسجلة في هذا اليوم.']),
    '=============================',
    hasDayDiff
      ? `إجمالي مبالغ اليوم بالكامل (${allRechargesCount} عملية): ${formatCurrency(totalDayRaw)} (المطلوب بعد العمولة: ${formatCurrency(totalDayNet)})`
      : `إجمالي مبالغ اليوم بالكامل (${allRechargesCount} عملية): ${formatCurrency(totalDayRaw)}`,
    `إجمالي سداد اليوم: ${formatCurrency(resolvedDayPaid)}`,
    currentStatus,
    '-----------------------------',
    'شاكرين لحضرتكم، نسعد دائماً بخدمتكم.'
  ].join('\n');
}

/**
 * Generates an itemized WhatsApp report for ONE specific supplier shift (closed or open).
 */
export function buildSupplierSingleShiftWhatsApp({
  supplierName = '',
  shiftCard,
  netBalance = 0
} = {}) {
  if (!shiftCard) return '';
  const aggregatedItems = aggregateSupplierShiftItemsForWhatsApp(shiftCard.items || []);
  const opLines = aggregatedItems.map(formatSupplierOperationLine);

  const endNet = !shiftCard.isOpen && shiftCard.closingNetBalance != null
    ? Number(shiftCard.closingNetBalance) || 0
    : Number(netBalance) || 0;
  const endLine = endNet > 0.009
    ? `المتبقي لحضرتكم (دائن): ${formatCurrency(endNet)}`
    : endNet < -0.009
    ? `المتبقي لصالح المحل (مدين): ${formatCurrency(Math.abs(endNet))}`
    : 'الحساب خالص (0 ج.م)';

  return [
    'السلام عليكم ورحمة الله وبركاته،',
    `تفاصيل ${shiftCard.title} للمورد — محلات الأعصر`,
    `المورد: ${supplierName}`,
    `التاريخ: ${shiftCard.businessDateLabel}${shiftCard.isOpen ? ' (مفتوحة)' : ''}`,
    '-----------------------------',
    ...(opLines.length > 0 ? opLines : ['لا توجد عمليات مسجلة في هذه اليومية.']),
    '-----------------------------',
    `إجمالي مبلغ اليومية بالكامل (${shiftCard.operationsCount} عملية): ${formatCurrency(shiftCard.operationsAmount)}`,
    `إجمالي المدفوعات في اليومية: ${formatCurrency(shiftCard.paymentsAmount)}`,
    endLine,
    '-----------------------------',
    'شاكرين لحضرتكم، نسعد بالتعاون الدائم معكم.'
  ].join('\n');
}

/**
 * Generates a full-day WhatsApp statement for a supplier including ALL shifts on that day.
 */
export function buildSupplierFullDayWhatsApp({
  supplierName = '',
  dayKey = '',
  dayLabel = '',
  shiftCards = [],
  unshiftedItems = [],
  netBalance = 0
} = {}) {
  const dateTitle = dayLabel || (dayKey && dayKey !== 'all' ? formatBusinessDayArabic(dayKey) : formatDateArabic(new Date()));
  const sections = [];

  for (const sc of shiftCards) {
    const aggregated = aggregateSupplierShiftItemsForWhatsApp(sc.items || []);
    const lines = [
      `📌 *${sc.title}*${sc.isOpen ? ' (مفتوحة)' : ''}`,
      ...aggregated.map((item, idx) => `  ${formatSupplierOperationLine(item, idx)}`),
      `  ← إجمالي مبلغ اليومية بالكامل: ${formatCurrency(sc.operationsAmount)} (${sc.operationsCount} عملية) | السداد: ${formatCurrency(sc.paymentsAmount)}`
    ];
    if (!sc.isOpen && sc.closingNetBalance != null) {
      const nb = Number(sc.closingNetBalance) || 0;
      lines.push(
        `  ← صافي نهاية ${sc.title}: ${
          nb > 0 ? `دائن ${formatCurrency(nb)}` : nb < 0 ? `مدين ${formatCurrency(Math.abs(nb))}` : 'خالص (0 ج.م)'
        }`
      );
    }
    sections.push(lines.join('\n'));
  }

  if (unshiftedItems.length > 0) {
    const aggregatedUnshifted = aggregateSupplierShiftItemsForWhatsApp(unshiftedItems);
    sections.push(
      [
        '📌 *عمليات أخرى في نفس اليوم*',
        ...aggregatedUnshifted.map((it, idx) => `  ${formatSupplierOperationLine(it, idx)}`)
      ].join('\n')
    );
  }

  const totalOpsAmt =
    shiftCards.reduce((s, sc) => s + (Number(sc.operationsAmount) || 0), 0) +
    unshiftedItems.filter(i => i.kind === 'transfer' || i.kind === 'purchase').reduce((s, o) => s + (Number(o.amount) || 0), 0);
  const totalPayAmt =
    shiftCards.reduce((s, sc) => s + (Number(sc.paymentsAmount) || 0), 0) +
    unshiftedItems
      .filter(i => i.kind === 'payment' || i.kind === 'collection')
      .reduce((s, p) => s + (p.kind === 'collection' ? -(Number(p.amount) || 0) : (Number(p.amount) || 0)), 0) +
    unshiftedItems
      .filter(i => i.kind === 'transfer' || i.kind === 'purchase')
      .reduce((s, o) => s + (Number(o.immediatePaid) || 0), 0);

  const curStatus = netBalance > 0.009
    ? `إجمالي المتبقي لحضرتكم الآن (دائن): ${formatCurrency(netBalance)}`
    : netBalance < -0.009
    ? `إجمالي المستحق لصالح المحل الآن (مدين): ${formatCurrency(Math.abs(netBalance))}`
    : 'الحساب الإجمالي خالص تماماً (0 ج.م)';

  return [
    'السلام عليكم ورحمة الله وبركاته،',
    `تقرير يوم كامل للمورد (${dateTitle}) — محلات الأعصر`,
    `المورد: ${supplierName} | عدد اليوميات: ${shiftCards.length}`,
    '=============================',
    ...(sections.length > 0 ? [sections.join('\n\n')] : ['لا توجد عمليات مسجلة في هذا اليوم.']),
    '=============================',
    `إجمالي مبالغ اليوم بالكامل: ${formatCurrency(totalOpsAmt)}`,
    `إجمالي مدفوعات اليوم: ${formatCurrency(totalPayAmt)}`,
    curStatus,
    '-----------------------------',
    'شاكرين لحضرتكم، نسعد بالتعاون الدائم معكم.'
  ].join('\n');
}

function getShiftOptionDateKey(opt) {
  if (opt?.businessDate && /^\d{4}-\d{2}-\d{2}$/.test(String(opt.businessDate))) {
    return String(opt.businessDate);
  }
  const raw = opt?.isOpen
    ? (opt?.shift?.startedAt || '')
    : (opt?.closing?.endedAt || opt?.closing?.startedAt || '');
  return raw ? getLocalDateString(new Date(raw)) : '0000-00-00';
}

function getShiftOptionTimestamp(opt) {
  const raw = opt?.isOpen
    ? (opt?.shift?.startedAt || 0)
    : (opt?.closing?.endedAt || opt?.closing?.startedAt || 0);
  const ts = new Date(raw).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

/**
 * Builds the dropdown options list of all open and closed daily shifts for a client
 * ordered strictly from newest to oldest by business date (and timestamp within the same day).
 */
export function buildClientShiftFilterOptions(client) {
  if (!client) return [];
  const options = [];
  const activeShift = client?.dailyShift?.isActive ? client.dailyShift : null;
  if (activeShift) {
    const datePart = activeShift.businessDateLabel || formatBusinessDayArabic(activeShift.businessDate);
    const timePart = activeShift.startedAtTimeStr ? ` (${activeShift.startedAtTimeStr})` : '';
    options.push({
      value: activeShift.shiftId || '__open__',
      shiftId: activeShift.shiftId || null,
      isOpen: true,
      title: activeShift.title || 'يومية مفتوحة',
      businessDate: activeShift.businessDate || '',
      label: `🟢 ${activeShift.title || 'يومية مفتوحة'} — ${datePart}${timePart} (مفتوحة الآن)`,
      shift: activeShift,
      closing: null
    });
  }

  const closings = Array.isArray(client?.dailyClosings) ? client.dailyClosings : [];
  for (const c of closings) {
    if (!c) continue;
    const val = c.id || c.shiftId;
    if (!val) continue;
    const datePart = c.businessDateLabel || formatBusinessDayArabic(c.businessDate);
    const startStr = c.startedAtTimeStr || formatTimeArabic(c.startedAt);
    const endStr = c.endedAtTimeStr || formatTimeArabic(c.endedAt);
    const timeRangeStr = startStr && endStr ? ` (${startStr} ← ${endStr})` : '';
    options.push({
      value: val,
      shiftId: c.shiftId || null,
      isOpen: false,
      title: c.title || `يومية ${c.sequenceNumber || 1}`,
      businessDate: c.businessDate || '',
      label: `${c.title || `يومية ${c.sequenceNumber || 1}`} — ${datePart}${timeRangeStr}`,
      shift: null,
      closing: c
    });
  }

  options.sort((a, b) => {
    const dateA = getShiftOptionDateKey(a);
    const dateB = getShiftOptionDateKey(b);
    if (dateA !== dateB) return dateB.localeCompare(dateA);
    if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
    const tsDiff = getShiftOptionTimestamp(b) - getShiftOptionTimestamp(a);
    if (tsDiff !== 0) return tsDiff;
    return (Number(b.closing?.sequenceNumber) || 0) - (Number(a.closing?.sequenceNumber) || 0);
  });

  return options;
}

/**
 * Filters a client's wallets list to only the numbers/wallets that had operations
 * during the selected open or closed daily shift.
 */
export function filterClientWalletsByShift({
  client,
  wallets = [],
  transactions = [],
  shiftFilterValue = 'all'
}) {
  const safeWallets = Array.isArray(wallets) ? wallets : (client?.wallets || []);
  if (!shiftFilterValue || shiftFilterValue === 'all') {
    return { wallets: safeWallets, selectedOption: null, shiftOps: null };
  }

  const options = buildClientShiftFilterOptions(client);
  const selectedOption =
    options.find(o => o.value === shiftFilterValue || (o.shiftId && o.shiftId === shiftFilterValue)) || null;
  if (!selectedOption) {
    return { wallets: safeWallets, selectedOption: null, shiftOps: null };
  }

  const shiftOps = getClientShiftOperations({
    client,
    transactions,
    activeShift: selectedOption.isOpen ? selectedOption.shift : null,
    closing: !selectedOption.isOpen ? selectedOption.closing : null,
    commissionMode: client?.commissionMode || 'deduct',
    commissionPercent: client?.commissionPercent || '0.995'
  });

  const selectedShiftId = selectedOption.isOpen
    ? (selectedOption.shift?.shiftId || null)
    : (selectedOption.closing?.shiftId || null);
  const selectedStartedAt = selectedOption.isOpen
    ? (selectedOption.shift?.startedAt || null)
    : (selectedOption.closing?.startedAt || null);
  const selectedEndedAt = !selectedOption.isOpen
    ? (selectedOption.closing?.endedAt || null)
    : null;

  const filteredWallets = resolveClientShiftWallets({
    client,
    wallets: safeWallets,
    items: shiftOps.items || [],
    shiftId: selectedShiftId,
    startedAt: selectedStartedAt,
    endedAt: selectedEndedAt
  });

  return { wallets: filteredWallets, selectedOption, shiftOps };
}

/**
 * Resolves which wallet(s) on a client match a search query and which daily shift(s) they belong to,
 * so the UI can surface the searched number even when another shift is currently selected,
 * auto-select its shift when unambiguous, and clearly label each matched number's shift.
 */
export function resolveClientSearchWalletsAndShifts({
  client,
  wallets = [],
  transactions = [],
  query = '',
  shiftOptions = null
}) {
  const empty = {
    hasWalletMatches: false,
    matchedWallets: [],
    shiftByWalletId: {},
    matchedShiftOptions: [],
    autoShiftValue: null
  };
  if (!client || !query || !String(query).trim()) return empty;

  const safeWallets = Array.isArray(wallets) ? wallets : (client.wallets || []);
  const matchedWallets = safeWallets.filter(w => matchesWalletSearch(w, query));
  if (matchedWallets.length === 0) return empty;

  const options = Array.isArray(shiftOptions) ? shiftOptions : buildClientShiftFilterOptions(client);
  const optWalletIdSets = new Map();

  for (const opt of options) {
    const shiftOps = getClientShiftOperations({
      client,
      transactions,
      activeShift: opt.isOpen ? opt.shift : null,
      closing: !opt.isOpen ? opt.closing : null,
      commissionMode: client?.commissionMode || 'deduct',
      commissionPercent: client?.commissionPercent || '0.995'
    });
    const shiftWallets = resolveClientShiftWallets({
      client,
      wallets: matchedWallets,
      items: shiftOps.items || [],
      shiftId: opt.isOpen ? (opt.shift?.shiftId || null) : (opt.closing?.shiftId || null),
      startedAt: opt.isOpen ? (opt.shift?.startedAt || null) : (opt.closing?.startedAt || null),
      endedAt: !opt.isOpen ? (opt.closing?.endedAt || null) : null
    });
    optWalletIdSets.set(opt.value, new Set(shiftWallets.map(w => w.id)));
  }

  const shiftByWalletId = {};
  const distinctShiftMap = new Map();

  for (const w of matchedWallets) {
    const walletShifts = options.filter(opt => optWalletIdSets.get(opt.value)?.has(w.id));
    shiftByWalletId[w.id] = walletShifts;
    for (const sOpt of walletShifts) {
      if (!distinctShiftMap.has(sOpt.value)) {
        distinctShiftMap.set(sOpt.value, sOpt);
      }
    }
  }

  const matchedShiftOptions = options.filter(opt => distinctShiftMap.has(opt.value));
  const autoShiftValue = matchedShiftOptions.length === 1 ? matchedShiftOptions[0].value : 'all';

  return {
    hasWalletMatches: true,
    matchedWallets,
    shiftByWalletId,
    matchedShiftOptions,
    autoShiftValue
  };
}

/**
 * Resolves the 4-column financial stat strip numbers for ClientCard:
 * when a specific shift is selected, returns totals scoped to that shift;
 * otherwise preserves the client's overall active cycle / period summary.
 */
export function resolveClientStatStripSummary({
  selectedShiftOption = null,
  selectedShiftOps = null,
  hasExcessDebt = false,
  clientExcessDebt = 0,
  baseAmount = 0,
  finalAmount = 0,
  paidAmount = 0,
  remainingDebt = 0,
  creditExcess = 0,
  isSettled = false,
  effectiveClientType = 'عادي',
  effectiveMode = 'none'
} = {}) {
  if (selectedShiftOption && selectedShiftOps) {
    const shiftBase = Number((Number(selectedShiftOps.rawRechargesAmount) || 0).toFixed(2));
    const shiftRequired = Number((Number(selectedShiftOps.netRechargesAmount) || 0).toFixed(2));
    const shiftPaid = Number((Number(selectedShiftOps.paymentsAmount) || 0).toFixed(2));
    const shiftNet = Number((shiftRequired - shiftPaid).toFixed(2));
    const shiftRemaining = shiftNet > 0 ? shiftNet : 0;
    const shiftCredit = shiftNet < 0 ? Math.abs(shiftNet) : 0;
    const shiftSettled = shiftNet === 0;
    const shiftMode =
      selectedShiftOps.effectiveMode ||
      (shiftRequired > shiftBase ? 'add' : shiftRequired < shiftBase ? 'deduct' : 'none');

    return {
      isShiftScoped: true,
      useExcessDebtLabels: false,
      baseAmount: shiftBase,
      requiredAmount: shiftRequired,
      paidAmount: shiftPaid,
      remainingAmount: shiftRemaining,
      creditExcess: shiftCredit,
      isSettled: shiftSettled,
      effectiveMode: shiftMode
    };
  }

  const effectiveBaseForExcess = Math.max(Number(clientExcessDebt) || 0, Number(finalAmount) || 0);
  const normalizedRequired =
    effectiveClientType === 'دائن' || creditExcess > 0
      ? 0
      : hasExcessDebt
      ? effectiveBaseForExcess
      : Number(finalAmount) || 0;
  const normalizedPaid = hasExcessDebt
    ? Number(paidAmount) || Math.max(0, Number((effectiveBaseForExcess - (Number(remainingDebt) || 0)).toFixed(2)))
    : Number(paidAmount) || 0;

  return {
    isShiftScoped: false,
    useExcessDebtLabels: Boolean(hasExcessDebt),
    baseAmount: hasExcessDebt ? effectiveBaseForExcess : Number(baseAmount) || 0,
    requiredAmount: normalizedRequired,
    paidAmount: normalizedPaid,
    remainingAmount: Number(remainingDebt) || 0,
    creditExcess: Number(creditExcess) || 0,
    isSettled: Boolean(isSettled || (hasExcessDebt && Number(remainingDebt) === 0 && Number(creditExcess) === 0)),
    effectiveMode
  };
}

function parseDayKeyParts(dayKey) {
  if (!dayKey || typeof dayKey !== 'string') return null;
  const clean = dayKey.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(year, month - 1, day, 12, 0, 0, 0);
  if (
    Number.isNaN(probe.getTime()) ||
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day, key: clean };
}

function computeCalendarDayOffset(baseDayKey, isoVal) {
  const baseParts = parseDayKeyParts(baseDayKey);
  if (!baseParts || !isoVal) return 0;
  const orig = new Date(isoVal);
  if (Number.isNaN(orig.getTime())) return 0;
  const baseMid = new Date(baseParts.year, baseParts.month - 1, baseParts.day, 12, 0, 0, 0);
  const origMid = new Date(orig.getFullYear(), orig.getMonth(), orig.getDate(), 12, 0, 0, 0);
  const diffDays = Math.round((origMid.getTime() - baseMid.getTime()) / (1000 * 60 * 60 * 24));
  return Number.isFinite(diffDays) ? Math.max(0, Math.min(diffDays, 3)) : 0;
}

/**
 * Rebases an ISO timestamp onto `targetDateKey` while preserving its original local clock time
 * (and optional calendar `dayOffset`, e.g. +1 when a shift ended past midnight).
 */
export function rebaseIsoTimestampToDayKey(isoVal, targetDateKey, { dayOffset = 0, defaultHour = 12 } = {}) {
  const parts = parseDayKeyParts(targetDateKey);
  if (!parts) return isoVal;
  let hours = defaultHour;
  let minutes = 0;
  let seconds = 0;
  let ms = 0;
  if (isoVal) {
    const orig = new Date(isoVal);
    if (!Number.isNaN(orig.getTime())) {
      hours = orig.getHours();
      minutes = orig.getMinutes();
      seconds = orig.getSeconds();
      ms = orig.getMilliseconds();
    }
  }
  const rebased = new Date(
    parts.year,
    parts.month - 1,
    parts.day + (Number(dayOffset) || 0),
    hours,
    minutes,
    seconds,
    ms
  );
  return Number.isNaN(rebased.getTime()) ? isoVal : rebased.toISOString();
}

function matchesClosedShiftRecord(rec, { closingShiftId = null, oldStartedAt = null, oldEndedAt = null, oldBusinessDate = '' }) {
  if (!rec) return false;
  if (rec.shiftId) {
    return Boolean(closingShiftId && rec.shiftId === closingShiftId);
  }
  const recDate = rec.date || rec.createdAt || rec.startedAt;
  if (closingShiftId && oldStartedAt) {
    return doesTimestampFallInWindow(recDate, oldStartedAt, oldEndedAt);
  }
  if (oldStartedAt && oldEndedAt) {
    return doesTimestampFallInWindow(recDate, oldStartedAt, oldEndedAt);
  }
  return Boolean(oldBusinessDate && resolveEntityRecordDayKey(rec) === oldBusinessDate);
}

/**
 * Rebases a closed client or supplier daily closing entry onto `targetDateKey`,
 * re-numbering default titles (`يومية N`) cleanly if needed while keeping custom titles intact.
 */
export function rebaseClosedShiftEntry(closing, entityId, idPrefix, existingClosings = [], targetDateKey) {
  const parts = parseDayKeyParts(targetDateKey);
  if (!closing || !parts) return null;

  const oldBusinessDate = (closing.businessDate || resolveEntityRecordDayKey(closing) || '').slice(0, 10);
  const targetKey = parts.key;
  const stableShiftId = closing.shiftId || `${idPrefix}-${entityId}-${targetKey}-${Date.now()}`;

  const otherTargetDayClosings = (existingClosings || []).filter(
    c =>
      c &&
      c.id !== closing.id &&
      (!closing.shiftId || c.shiftId !== closing.shiftId) &&
      (c.businessDate || resolveEntityRecordDayKey(c) || '').slice(0, 10) === targetKey
  );
  const maxTargetSeq = otherTargetDayClosings.reduce((mx, c) => Math.max(mx, Number(c.sequenceNumber) || 0), 0);
  const nextSeq = Math.max(otherTargetDayClosings.length, maxTargetSeq) + 1;

  const trimmedTitle = String(closing.title || '').trim();
  const isDefaultAutoTitle = !trimmedTitle || /^يومية\s+\d+$/.test(trimmedTitle);
  const nextTitle = isDefaultAutoTitle ? `يومية ${nextSeq}` : trimmedTitle;

  const newStartedAt = rebaseIsoTimestampToDayKey(closing.startedAt, targetKey, { defaultHour: 9 });
  const endOffset = computeCalendarDayOffset(oldBusinessDate, closing.endedAt);
  const newEndedAt = rebaseIsoTimestampToDayKey(closing.endedAt, targetKey, { dayOffset: endOffset, defaultHour: 23 });
  const newEndedClockDate = newEndedAt ? getLocalDateString(new Date(newEndedAt)) : targetKey;

  const nextSnapshot = Array.isArray(closing.operationsSnapshot)
    ? closing.operationsSnapshot.map(item => ({
        ...item,
        shiftId: stableShiftId,
        shiftBusinessDate: targetKey,
        dateOnly: targetKey,
        date: rebaseIsoTimestampToDayKey(item?.date, targetKey)
      }))
    : closing.operationsSnapshot;

  return {
    ...closing,
    shiftId: stableShiftId,
    sequenceNumber: nextSeq,
    title: nextTitle,
    businessDate: targetKey,
    businessDateLabel: formatBusinessDayArabic(targetKey),
    startedAt: newStartedAt,
    endedAt: newEndedAt,
    endedClockDate: newEndedClockDate,
    isPastMidnightEnd: newEndedClockDate !== targetKey,
    operationsSnapshot: nextSnapshot,
    movedFromDate: closing.movedFromDate || oldBusinessDate,
    movedAt: new Date().toISOString()
  };
}

/**
 * Purely moves a closed client daily shift and ALL of its details (closing snapshot,
 * live transactions, shift-registered wallets, and matching archive rows) to `targetDateKey`.
 */
export function applyMoveClientClosedShift({
  client,
  transactions = [],
  clientArchives = [],
  closingId,
  targetDateKey
}) {
  if (!client) return { ok: false, error: 'لم يتم العثور على العميل' };
  const parts = parseDayKeyParts(targetDateKey);
  if (!parts) return { ok: false, error: 'يرجى اختيار تاريخ صحيح (YYYY-MM-DD)' };

  const closings = Array.isArray(client.dailyClosings) ? client.dailyClosings : [];
  const targetClosing = closings.find(c => c && (c.id === closingId || c.shiftId === closingId));
  if (!targetClosing) return { ok: false, error: 'لم يتم العثور على اليومية المطلوب نقلها' };

  const oldBusinessDate = (targetClosing.businessDate || resolveEntityRecordDayKey(targetClosing) || '').slice(0, 10);
  if (oldBusinessDate === parts.key) {
    return { ok: false, error: 'اليومية مسجلة بالفعل في هذا التاريخ' };
  }

  const movedClosing = rebaseClosedShiftEntry(targetClosing, client.id, 'cshift', closings, parts.key);
  const stableShiftId = movedClosing.shiftId;
  const oldShiftId = targetClosing.shiftId || null;
  const oldStartedAt = targetClosing.startedAt || null;
  const oldEndedAt = targetClosing.endedAt || null;

  const clientTxIds = new Set(getAllClientTransactions(client, transactions).map(t => t.id));
  const movedTxIds = new Set();
  const movedTransactions = [];
  const updatedTransactionsList = (transactions || []).map(t => {
    if (!t || !clientTxIds.has(t.id)) return t;
    const isMatch = matchesClosedShiftRecord(t, {
      closingShiftId: oldShiftId,
      oldStartedAt,
      oldEndedAt,
      oldBusinessDate
    });
    if (!isMatch) return t;
    const preservedTime = t.time || (t.date ? formatTimeArabic(t.date) : '');
    const rebasedDate = rebaseIsoTimestampToDayKey(t.date, parts.key);
    const updatedTx = {
      ...t,
      shiftId: stableShiftId,
      shiftBusinessDate: parts.key,
      dateOnly: parts.key,
      date: rebasedDate,
      ...(preservedTime ? { time: preservedTime } : {})
    };
    movedTxIds.add(updatedTx.id);
    movedTransactions.push(updatedTx);
    return updatedTx;
  });

  let movedWalletsCount = 0;
  const updatedWallets = (client.wallets || []).map(w => {
    if (!w) return w;
    const isWalletMatch = w.shiftId
      ? Boolean(oldShiftId && w.shiftId === oldShiftId)
      : Boolean(oldStartedAt && w.createdAt && doesTimestampFallInWindow(w.createdAt, oldStartedAt, oldEndedAt));
    if (!isWalletMatch) return w;
    movedWalletsCount += 1;
    return {
      ...w,
      shiftId: stableShiftId,
      shiftBusinessDate: parts.key,
      ...(w.createdAt ? { createdAt: rebaseIsoTimestampToDayKey(w.createdAt, parts.key) } : {})
    };
  });

  const updatedClosings = closings.map(c =>
    c && (c.id === targetClosing.id || (oldShiftId && c.shiftId === oldShiftId)) ? movedClosing : c
  );

  const updatedClient = {
    ...client,
    wallets: updatedWallets,
    dailyClosings: updatedClosings
  };

  const updatedArchives = (clientArchives || []).map(a => {
    if (!a || !movedTxIds.has(a.transactionId)) return a;
    return {
      ...a,
      dateOnly: parts.key,
      ...(a.date ? { date: rebaseIsoTimestampToDayKey(a.date, parts.key) } : {})
    };
  });

  return {
    ok: true,
    error: null,
    movedClosing,
    updatedClient,
    updatedTransactionsList,
    movedTransactions,
    updatedArchives,
    movedTransactionsCount: movedTransactions.length,
    movedWalletsCount
  };
}

/**
 * Purely moves a closed supplier daily shift and ALL of its details (closing snapshot,
 * transfers, payments, and matching supplier purchase invoices) to `targetDateKey`.
 */
export function applyMoveSupplierClosedShift({
  supplier,
  purchases = [],
  closingId,
  targetDateKey
}) {
  if (!supplier) return { ok: false, error: 'لم يتم العثور على المورد' };
  const parts = parseDayKeyParts(targetDateKey);
  if (!parts) return { ok: false, error: 'يرجى اختيار تاريخ صحيح (YYYY-MM-DD)' };

  const closings = Array.isArray(supplier.dailyClosings) ? supplier.dailyClosings : [];
  const targetClosing = closings.find(c => c && (c.id === closingId || c.shiftId === closingId));
  if (!targetClosing) return { ok: false, error: 'لم يتم العثور على اليومية المطلوب نقلها' };

  const oldBusinessDate = (targetClosing.businessDate || resolveEntityRecordDayKey(targetClosing) || '').slice(0, 10);
  if (oldBusinessDate === parts.key) {
    return { ok: false, error: 'اليومية مسجلة بالفعل في هذا التاريخ' };
  }

  const movedClosing = rebaseClosedShiftEntry(targetClosing, supplier.id, 'sshift', closings, parts.key);
  const stableShiftId = movedClosing.shiftId;
  const oldShiftId = targetClosing.shiftId || null;
  const oldStartedAt = targetClosing.startedAt || null;
  const oldEndedAt = targetClosing.endedAt || null;

  const matchCtx = { closingShiftId: oldShiftId, oldStartedAt, oldEndedAt, oldBusinessDate };
  const linkedPurchaseIds = new Set();
  let movedOperationsCount = 0;

  const updatedTransfers = (supplier.transfers || []).map(tr => {
    if (!matchesClosedShiftRecord(tr, matchCtx)) return tr;
    movedOperationsCount += 1;
    if (tr.purchaseId) linkedPurchaseIds.add(tr.purchaseId);
    const rawDate = tr.date || tr.createdAt;
    const preservedTime = tr.time || (rawDate ? formatTimeArabic(rawDate) : '');
    const rebasedDate = rebaseIsoTimestampToDayKey(rawDate, parts.key);
    return {
      ...tr,
      shiftId: stableShiftId,
      shiftBusinessDate: parts.key,
      dateOnly: parts.key,
      date: rebasedDate,
      ...(tr.createdAt ? { createdAt: rebaseIsoTimestampToDayKey(tr.createdAt, parts.key) } : {}),
      ...(preservedTime ? { time: preservedTime } : {})
    };
  });

  const updatedPayments = (supplier.payments || []).map(pm => {
    if (!matchesClosedShiftRecord(pm, matchCtx)) return pm;
    movedOperationsCount += 1;
    const rawDate = pm.date || pm.createdAt;
    const preservedTime = pm.time || (rawDate ? formatTimeArabic(rawDate) : '');
    const rebasedDate = rebaseIsoTimestampToDayKey(rawDate, parts.key);
    return {
      ...pm,
      shiftId: stableShiftId,
      shiftBusinessDate: parts.key,
      dateOnly: parts.key,
      date: rebasedDate,
      ...(pm.createdAt ? { createdAt: rebaseIsoTimestampToDayKey(pm.createdAt, parts.key) } : {}),
      ...(preservedTime ? { time: preservedTime } : {})
    };
  });

  const supNameClean = (supplier.name || '').trim().toLowerCase();
  const updatedPurchasesList = (purchases || []).map(p => {
    if (!p) return p;
    const belongsToSupplier =
      p.supplierId === supplier.id ||
      (supNameClean && (p.supplierName || '').trim().toLowerCase() === supNameClean);
    if (!belongsToSupplier) return p;

    const isMatch = linkedPurchaseIds.has(p.id) || matchesClosedShiftRecord(p, matchCtx);
    if (!isMatch) return p;
    if (!linkedPurchaseIds.has(p.id)) movedOperationsCount += 1;

    const rawDate = p.date || p.createdAt;
    const rebasedDate = rebaseIsoTimestampToDayKey(rawDate, parts.key);
    return {
      ...p,
      shiftId: stableShiftId,
      shiftBusinessDate: parts.key,
      dateOnly: parts.key,
      date: rebasedDate,
      ...(p.createdAt ? { createdAt: rebaseIsoTimestampToDayKey(p.createdAt, parts.key) } : {}),
      ...(Array.isArray(p.payments)
        ? {
            payments: p.payments.map(pp => {
              if (!matchesClosedShiftRecord(pp, matchCtx)) return pp;
              return {
                ...pp,
                shiftId: stableShiftId,
                shiftBusinessDate: parts.key,
                dateOnly: parts.key,
                date: rebaseIsoTimestampToDayKey(pp.date || pp.createdAt, parts.key)
              };
            })
          }
        : {})
    };
  });

  const updatedClosings = closings.map(c =>
    c && (c.id === targetClosing.id || (oldShiftId && c.shiftId === oldShiftId)) ? movedClosing : c
  );

  const updatedSupplier = {
    ...supplier,
    transfers: updatedTransfers,
    payments: updatedPayments,
    dailyClosings: updatedClosings
  };

  return {
    ok: true,
    error: null,
    movedClosing,
    updatedSupplier,
    updatedPurchasesList,
    movedOperationsCount
  };
}

/**
 * Purely moves a closed Inbound Calculator archive shift and all its items to `targetDateKey`.
 */
export function rebaseInboundArchiveShift(archiveEntry, targetDateKey) {
  if (!archiveEntry) return { ok: false, error: 'لم يتم العثور على يومية الوارد' };
  const parts = parseDayKeyParts(targetDateKey);
  if (!parts) return { ok: false, error: 'يرجى اختيار تاريخ صحيح (YYYY-MM-DD)' };

  const targetKey = parts.key;
  const oldBusinessDate = (archiveEntry.businessDate || '').slice(0, 10) ||
    (archiveEntry.closedAt || archiveEntry.endedAt || archiveEntry.startedAt
      ? getLocalDateString(new Date(archiveEntry.closedAt || archiveEntry.endedAt || archiveEntry.startedAt))
      : '');
  if (oldBusinessDate === targetKey) {
    return { ok: false, error: 'يومية الوارد مسجلة بالفعل في هذا التاريخ' };
  }

  const newStartedAt = rebaseIsoTimestampToDayKey(archiveEntry.startedAt, targetKey, { defaultHour: 9 });
  const endOffset = computeCalendarDayOffset(oldBusinessDate, archiveEntry.endedAt || archiveEntry.closedAt);
  const newEndedAt = rebaseIsoTimestampToDayKey(archiveEntry.endedAt || archiveEntry.closedAt, targetKey, {
    dayOffset: endOffset,
    defaultHour: 23
  });
  const newClosedAt = rebaseIsoTimestampToDayKey(archiveEntry.closedAt || archiveEntry.endedAt, targetKey, {
    dayOffset: endOffset,
    defaultHour: 23
  });
  const newEndedClockDate = newEndedAt ? getLocalDateString(new Date(newEndedAt)) : targetKey;

  const updatedItems = Array.isArray(archiveEntry.items)
    ? archiveEntry.items.map(it => ({
        ...it,
        date: rebaseIsoTimestampToDayKey(it?.date, targetKey),
        ...(it?.dateOnly ? { dateOnly: targetKey } : {})
      }))
    : [];

  return {
    ok: true,
    error: null,
    updatedArchiveEntry: {
      ...archiveEntry,
      businessDate: targetKey,
      businessDateLabel: formatBusinessDayArabic(targetKey),
      startedAt: newStartedAt,
      endedAt: newEndedAt,
      closedAt: newClosedAt,
      endedClockDate: newEndedClockDate,
      isPastMidnightEnd: newEndedClockDate !== targetKey,
      items: updatedItems,
      movedFromDate: archiveEntry.movedFromDate || oldBusinessDate,
      movedAt: new Date().toISOString()
    }
  };
}

/**
 * Ensures pinned clients stay at the top of the client list while preserving relative order
 * within both the pinned group and the unpinned group.
 */
export function normalizePinnedClientsOrder(clients = []) {
  if (!Array.isArray(clients) || clients.length === 0) return Array.isArray(clients) ? clients : [];
  const pinned = [];
  const unpinned = [];
  for (const client of clients) {
    if (!client) continue;
    if (client.isPinned) {
      pinned.push(client);
    } else {
      unpinned.push(client);
    }
  }
  return [...pinned, ...unpinned];
}

/**
 * Toggles pin state on a client:
 * - Pinning puts the client at index 0 (very top of the list).
 * - Unpinning clears `isPinned`/`pinnedAt` and places the client immediately below remaining pinned clients.
 */
export function toggleClientPinInList(clients = [], clientId, now = new Date()) {
  if (!Array.isArray(clients) || !clientId) {
    return { updatedClients: clients || [], toggledClient: null, isPinned: false };
  }
  const normalized = normalizePinnedClientsOrder(clients);
  const target = normalized.find(c => c.id === clientId);
  if (!target) {
    return { updatedClients: normalized, toggledClient: null, isPinned: false };
  }

  const nextPinned = !Boolean(target.isPinned);
  const updatedTarget = {
    ...target,
    isPinned: nextPinned,
    pinnedAt: nextPinned ? new Date(now).toISOString() : null
  };

  const remaining = normalized.filter(c => c.id !== clientId);
  if (nextPinned) {
    const pinnedOthers = remaining.filter(c => Boolean(c.isPinned));
    const unpinnedOthers = remaining.filter(c => !c.isPinned);
    const updatedClients = [updatedTarget, ...pinnedOthers, ...unpinnedOthers];
    return { updatedClients, toggledClient: updatedTarget, isPinned: true };
  }

  const pinnedRemaining = remaining.filter(c => Boolean(c.isPinned));
  const unpinnedRemaining = remaining.filter(c => !c.isPinned);
  const updatedClients = [...pinnedRemaining, updatedTarget, ...unpinnedRemaining];
  return { updatedClients, toggledClient: updatedTarget, isPinned: false };
}

/**
 * Moves a client one step `'up'` or `'down'` within their pin group (pinned clients move among pinned,
 * unpinned clients move among unpinned so pinned clients always stay at the top).
 * Respects `visibleClientIds` when a search filter is active so visible neighbors swap intuitively.
 */
export function moveClientOrderInList(clients = [], clientId, direction = 'up', visibleClientIds = null) {
  if (!Array.isArray(clients) || clients.length < 2 || !clientId) {
    return Array.isArray(clients) ? clients : [];
  }
  const ordered = normalizePinnedClientsOrder(clients);
  const targetIdx = ordered.findIndex(c => c.id === clientId);
  if (targetIdx === -1) return ordered;
  const target = ordered[targetIdx];

  const activeSequence =
    Array.isArray(visibleClientIds) && visibleClientIds.length > 0
      ? visibleClientIds
      : ordered.map(c => c.id);

  const visibleIdx = activeSequence.indexOf(clientId);
  if (visibleIdx === -1) return ordered;

  const neighborIdxInVisible = direction === 'up' ? visibleIdx - 1 : visibleIdx + 1;
  if (neighborIdxInVisible < 0 || neighborIdxInVisible >= activeSequence.length) {
    return ordered;
  }

  const neighborId = activeSequence[neighborIdxInVisible];
  const swapIdx = ordered.findIndex(c => c.id === neighborId);
  if (swapIdx === -1) return ordered;

  // Keep pinned clients anchored above unpinned clients
  if (Boolean(ordered[swapIdx].isPinned) !== Boolean(target.isPinned)) {
    return ordered;
  }

  const copy = [...ordered];
  [copy[targetIdx], copy[swapIdx]] = [copy[swapIdx], copy[targetIdx]];
  return copy;
}

/**
 * Strips heavy `rawTx` and redundant empty fields from shift closing operation snapshots
 * so individual client/supplier records stay safely below Firestore's 1 MB document ceiling.
 */
export function compactShiftOpsSnapshot(items = []) {
  if (!Array.isArray(items) || items.length === 0) return [];
  return items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const { rawTx, ...rest } = item;
    const out = {};
    for (const [k, v] of Object.entries(rest)) {
      if (v === undefined || v === null || v === '') continue;
      if (k === 'notes' && typeof v === 'string' && v.length > 160) {
        out[k] = `${v.slice(0, 157)}...`;
      } else {
        out[k] = v;
      }
    }
    return out;
  });
}

/**
 * Keeps newest closings with their compacted `operationsSnapshot` intact while dropping
 * `operationsSnapshot` from oldest historical closings only if cumulative size exceeds `maxBytes`.
 * Financial summary totals (`dayRechargesCount`, `dayRechargesAmount`, etc.) are always preserved.
 */
export function boundEntityClosingsSize(closings = [], maxBytes = 350 * 1024) {
  if (!Array.isArray(closings) || closings.length === 0) return [];
  const cap = Math.max(4096, Number(maxBytes) || 350 * 1024);
  const result = [];
  let runningBytes = 2;

  for (const closing of closings) {
    if (!closing || typeof closing !== 'object') continue;
    let serialized = '';
    try {
      serialized = JSON.stringify(closing);
    } catch {
      serialized = '';
    }
    const itemBytes = serialized.length + 2;

    if (runningBytes + itemBytes <= cap || !Array.isArray(closing.operationsSnapshot)) {
      result.push(closing);
      runningBytes += itemBytes;
    } else {
      const { operationsSnapshot, ...summaryOnly } = closing;
      result.push(summaryOnly);
      try {
        runningBytes += JSON.stringify(summaryOnly).length + 2;
      } catch {}
    }
  }
  return result;
}

function buildIdleDailyShiftFromClosings(remainingClosings) {
  const closings = Array.isArray(remainingClosings) ? remainingClosings.filter(Boolean) : [];
  if (closings.length === 0) return null;
  const latest = closings[0];
  return {
    isActive: false,
    businessDate: latest.businessDate || latest.endedClockDate || '',
    businessDateLabel: latest.businessDateLabel || '',
    lastClosedDate: latest.businessDate || '',
    lastClosedDateLabel: latest.businessDateLabel || '',
    lastEndedAt: latest.endedAt || latest.closedAt || null
  };
}

function doesRecordMatchDeletedShift(rec, { deletedShiftId = null, startedAt = null, endedAt = null }) {
  if (!rec) return false;
  if (deletedShiftId && rec.shiftId) {
    return rec.shiftId === deletedShiftId;
  }
  if (deletedShiftId && !rec.shiftId && startedAt) {
    return doesTimestampFallInWindow(rec.date || rec.createdAt || rec.startedAt, startedAt, endedAt);
  }
  return false;
}

/**
 * Deletes a client's open or closed daily shift and resolves every financial transaction belonging
 * to that shift (`deletedTransactions`) so all amounts can be reversed from accounts and removed.
 * Client phonebook wallets belonging to that shift have their `shiftId` cleared.
 */
export function applyDeleteClientDailyShift({
  client,
  transactions = [],
  targetId = null,
  isOpen = false
}) {
  if (!client) return { ok: false, error: 'لم يتم العثور على العميل' };

  const closings = Array.isArray(client.dailyClosings) ? client.dailyClosings.filter(Boolean) : [];
  const openShift = client.dailyShift?.isActive ? client.dailyShift : null;
  const deletingOpen = Boolean(
    isOpen || (openShift && (!targetId || openShift.shiftId === targetId))
  );

  let deletedMeta = null;
  let deletedShiftId = null;
  let shiftStartedAt = null;
  let shiftEndedAt = null;
  let remainingClosings = closings;
  let nextDailyShift = client.dailyShift || null;

  if (deletingOpen) {
    if (!openShift) {
      return { ok: false, error: 'لا توجد يومية مفتوحة حالياً لهذا العميل' };
    }
    deletedShiftId = openShift.shiftId || targetId || null;
    shiftStartedAt = openShift.startedAt || null;
    shiftEndedAt = null;
    deletedMeta = {
      id: deletedShiftId,
      shiftId: deletedShiftId,
      title: openShift.title || 'يومية مفتوحة',
      businessDate: openShift.businessDate || '',
      businessDateLabel: openShift.businessDateLabel || openShift.businessDate || '',
      isOpen: true
    };
    nextDailyShift = buildIdleDailyShiftFromClosings(remainingClosings);
  } else {
    const targetClosing = closings.find(
      c => c.id === targetId || (c.shiftId && c.shiftId === targetId)
    );
    if (!targetClosing) {
      return { ok: false, error: 'لم يتم العثور على اليومية المطلوب حذفها' };
    }
    deletedShiftId = targetClosing.shiftId || null;
    shiftStartedAt = targetClosing.startedAt || null;
    shiftEndedAt = targetClosing.endedAt || null;
    deletedMeta = {
      id: targetClosing.id,
      shiftId: deletedShiftId,
      title: targetClosing.title || 'يومية مقفولة',
      businessDate: targetClosing.businessDate || '',
      businessDateLabel: targetClosing.businessDateLabel || targetClosing.businessDate || '',
      isOpen: false
    };
    remainingClosings = closings.filter(
      c => c.id !== targetClosing.id && (!deletedShiftId || c.shiftId !== deletedShiftId)
    );
    if (!openShift) {
      nextDailyShift = buildIdleDailyShiftFromClosings(remainingClosings);
    }
  }

  const clientTxs = getAllClientTransactions(client, transactions);
  const deletedTransactions = clientTxs.filter(t =>
    doesRecordMatchDeletedShift(t, { deletedShiftId, startedAt: shiftStartedAt, endedAt: shiftEndedAt })
  );

  let unlinkedWalletsCount = 0;
  const updatedWallets = (client.wallets || []).map(w => {
    if (!w || !deletedShiftId || w.shiftId !== deletedShiftId) return w;
    unlinkedWalletsCount += 1;
    return {
      ...w,
      shiftId: null,
      shiftBusinessDate: null
    };
  });

  const updatedClient = {
    ...client,
    dailyShift: nextDailyShift,
    dailyClosings: remainingClosings,
    wallets: updatedWallets
  };

  return {
    ok: true,
    error: null,
    deletedMeta,
    deletedShiftId,
    updatedClient,
    deletedTransactions,
    deletedTransactionsCount: deletedTransactions.length,
    unlinkedWalletsCount
  };
}

/**
 * Deletes a supplier's open or closed daily shift and resolves all transfers, payments, and
 * linked purchases belonging to that shift so every monetary effect can be reversed and removed.
 */
export function applyDeleteSupplierDailyShift({
  supplier,
  purchases = [],
  targetId = null,
  isOpen = false
}) {
  if (!supplier) return { ok: false, error: 'لم يتم العثور على المورد' };

  const closings = Array.isArray(supplier.dailyClosings) ? supplier.dailyClosings.filter(Boolean) : [];
  const openShift = supplier.dailyShift?.isActive ? supplier.dailyShift : null;
  const deletingOpen = Boolean(
    isOpen || (openShift && (!targetId || openShift.shiftId === targetId))
  );

  let deletedMeta = null;
  let deletedShiftId = null;
  let shiftStartedAt = null;
  let shiftEndedAt = null;
  let remainingClosings = closings;
  let nextDailyShift = supplier.dailyShift || null;

  if (deletingOpen) {
    if (!openShift) {
      return { ok: false, error: 'لا توجد يومية مفتوحة حالياً لهذا المورد' };
    }
    deletedShiftId = openShift.shiftId || targetId || null;
    shiftStartedAt = openShift.startedAt || null;
    shiftEndedAt = null;
    deletedMeta = {
      id: deletedShiftId,
      shiftId: deletedShiftId,
      title: openShift.title || 'يومية مفتوحة',
      businessDate: openShift.businessDate || '',
      businessDateLabel: openShift.businessDateLabel || openShift.businessDate || '',
      isOpen: true
    };
    nextDailyShift = buildIdleDailyShiftFromClosings(remainingClosings);
  } else {
    const targetClosing = closings.find(
      c => c.id === targetId || (c.shiftId && c.shiftId === targetId)
    );
    if (!targetClosing) {
      return { ok: false, error: 'لم يتم العثور على يومية المورد المطلوب حذفها' };
    }
    deletedShiftId = targetClosing.shiftId || null;
    shiftStartedAt = targetClosing.startedAt || null;
    shiftEndedAt = targetClosing.endedAt || null;
    deletedMeta = {
      id: targetClosing.id,
      shiftId: deletedShiftId,
      title: targetClosing.title || 'يومية مقفولة',
      businessDate: targetClosing.businessDate || '',
      businessDateLabel: targetClosing.businessDateLabel || targetClosing.businessDate || '',
      isOpen: false
    };
    remainingClosings = closings.filter(
      c => c.id !== targetClosing.id && (!deletedShiftId || c.shiftId !== deletedShiftId)
    );
    if (!openShift) {
      nextDailyShift = buildIdleDailyShiftFromClosings(remainingClosings);
    }
  }

  const matchCtx = { deletedShiftId, startedAt: shiftStartedAt, endedAt: shiftEndedAt };
  const deletedTransfers = [];
  const remainingTransfers = [];
  const linkedPurchaseIds = new Set();
  for (const tr of supplier.transfers || []) {
    if (!tr) continue;
    if (doesRecordMatchDeletedShift(tr, matchCtx)) {
      deletedTransfers.push(tr);
      if (tr.purchaseId) linkedPurchaseIds.add(tr.purchaseId);
    } else {
      remainingTransfers.push(tr);
    }
  }

  const deletedPayments = [];
  const remainingPayments = [];
  for (const pm of supplier.payments || []) {
    if (!pm) continue;
    if (doesRecordMatchDeletedShift(pm, matchCtx)) {
      deletedPayments.push(pm);
    } else {
      remainingPayments.push(pm);
    }
  }

  const supNameClean = (supplier.name || '').trim().toLowerCase();
  const deletedPurchases = [];
  const updatedPurchasesList = [];
  const removedPurchasePayments = [];

  for (const p of purchases || []) {
    if (!p) continue;
    const belongsToSupplier =
      p.supplierId === supplier.id ||
      (supNameClean && (p.supplierName || '').trim().toLowerCase() === supNameClean);
    if (!belongsToSupplier) continue;

    if (linkedPurchaseIds.has(p.id) || doesRecordMatchDeletedShift(p, matchCtx)) {
      deletedPurchases.push(p);
      continue;
    }

    if (Array.isArray(p.payments) && p.payments.length > 0) {
      const keptPays = [];
      let removedPaidSum = 0;
      let hadRemoved = false;
      for (const pp of p.payments) {
        if (pp && doesRecordMatchDeletedShift(pp, matchCtx)) {
          hadRemoved = true;
          removedPurchasePayments.push(pp);
          removedPaidSum += Number(pp.amount) || 0;
        } else {
          keptPays.push(pp);
        }
      }
      if (hadRemoved) {
        const nextPaid = Math.max(0, Number(((Number(p.paidAmount) || 0) - removedPaidSum).toFixed(2)));
        const nextRemaining = Math.max(0, Number(((Number(p.totalAmount) || 0) - nextPaid).toFixed(2)));
        const nextStatus = nextRemaining <= 0 ? 'paid' : nextPaid > 0 ? 'partial' : 'credit';
        updatedPurchasesList.push({
          ...p,
          paidAmount: nextPaid,
          remainingAmount: nextRemaining,
          paymentStatus: nextStatus,
          payments: keptPays
        });
      }
    }
  }

  const updatedSupplier = {
    ...supplier,
    dailyShift: nextDailyShift,
    dailyClosings: remainingClosings,
    transfers: remainingTransfers,
    payments: remainingPayments
  };

  return {
    ok: true,
    error: null,
    deletedMeta,
    deletedShiftId,
    updatedSupplier,
    deletedTransfers,
    deletedPayments,
    deletedPurchases,
    updatedPurchasesList,
    removedPurchasePayments,
    deletedTransfersCount: deletedTransfers.length,
    deletedPaymentsCount: deletedPayments.length,
    deletedPurchasesCount: deletedPurchases.length
  };
}

/**
 * Recalculates any closed client daily shifts (`dailyClosings`) affected when one or more
 * operations (`deletedOps`) are deleted from `transactions`, updating snapshots, operation counts,
 * raw/net totals, payment totals, and `closingRemainingDebt` / `closingCreditExcess` atomically.
 */
export function applyRemoveOperationFromClientClosings({
  client,
  deletedOps = [],
  transactionsBefore = [],
  commissionMode = 'deduct',
  commissionPercent = '0.995'
}) {
  const closings = Array.isArray(client?.dailyClosings) ? client.dailyClosings : [];
  if (!client || closings.length === 0 || !Array.isArray(deletedOps) || deletedOps.length === 0) {
    return closings;
  }

  const removedIds = new Set(deletedOps.map(op => op?.id).filter(Boolean));
  if (removedIds.size === 0) return closings;

  const txsBefore = Array.isArray(transactionsBefore) ? transactionsBefore : [];
  const txsAfter = txsBefore.filter(t => t && !removedIds.has(t.id));

  return closings.map((c) => {
    if (!c) return c;
    const cMode = c.commissionMode || commissionMode;
    const cPct = c.commissionPercent || commissionPercent;

    const beforeOps = getClientShiftOperations({
      client,
      transactions: txsBefore,
      closing: c,
      commissionMode: cMode,
      commissionPercent: cPct
    });

    const snapBefore = Array.isArray(c.operationsSnapshot) ? c.operationsSnapshot : [];
    const matchedInItems = beforeOps.items.some(it => it && removedIds.has(it.id));
    const matchedInSnap = snapBefore.some(it => it && removedIds.has(it.id));
    if (!matchedInItems && !matchedInSnap) {
      return c;
    }

    const nextSnapshot = snapBefore.filter(it => it && !removedIds.has(it.id));
    const cleanClosingForEval = {
      ...c,
      dayRechargesCount: 0,
      dayRawRechargesAmount: null,
      dayRechargesAmount: null,
      dayPaymentsAmount: null,
      operationsSnapshot: nextSnapshot
    };

    const afterOps = getClientShiftOperations({
      client,
      transactions: txsAfter,
      closing: cleanClosingForEval,
      commissionMode: cMode,
      commissionPercent: cPct
    });

    const removedAssignedDebt = beforeOps.items
      .filter(it => it && it.kind === 'assigned_debt' && removedIds.has(it.id))
      .reduce((s, it) => s + (Number(it.amount) || 0), 0);

    const deltaRechargesNet = (Number(beforeOps.netRechargesAmount) || 0) - (Number(afterOps.netRechargesAmount) || 0);
    const deltaPaymentsNet = (Number(beforeOps.paymentsAmount) || 0) - (Number(afterOps.paymentsAmount) || 0);
    const prevNet = (Number(c.closingCreditExcess) || 0) > 0
      ? -(Number(c.closingCreditExcess) || 0)
      : (Number(c.closingRemainingDebt) || 0);
    const nextNet = Number((prevNet - deltaRechargesNet - removedAssignedDebt + deltaPaymentsNet).toFixed(2));

    return {
      ...c,
      dayRechargesCount: afterOps.rechargesCount,
      dayRawRechargesAmount: afterOps.rawRechargesAmount,
      dayRechargesAmount: afterOps.netRechargesAmount,
      dayPaymentsAmount: afterOps.paymentsAmount,
      closingRemainingDebt: nextNet > 0.009 ? nextNet : 0,
      closingCreditExcess: nextNet < -0.009 ? Number(Math.abs(nextNet).toFixed(2)) : 0,
      operationsSnapshot: compactShiftOpsSnapshot(nextSnapshot)
    };
  });
}

/**
 * Recalculates any closed client daily shifts (`dailyClosings`) affected when an existing
 * recharge transaction (`originalTx` -> `updatedTx`) is rerouted, updating `operationsSnapshot`
 * (including walletId/phone/source/amount) and closed-shift totals atomically.
 */
export function applyRerouteToClientClosings({
  client,
  originalTx,
  updatedTx,
  transactionsBefore = [],
  transactionsAfter = null,
  commissionMode = 'deduct',
  commissionPercent = '0.995'
}) {
  const closings = Array.isArray(client?.dailyClosings) ? client.dailyClosings : [];
  if (!client || closings.length === 0 || !originalTx || !updatedTx) {
    return closings;
  }

  const txsBefore = Array.isArray(transactionsBefore) ? transactionsBefore : [];
  const txsAfter = Array.isArray(transactionsAfter)
    ? transactionsAfter
    : txsBefore.map(t => (t && t.id === originalTx.id ? updatedTx : t));

  const nextRawAmt =
    updatedTx.rawAmount != null && Number(updatedTx.rawAmount) > 0
      ? Number(updatedTx.rawAmount)
      : Number(updatedTx.amount) || 0;
  const nextNetAmt = Number(updatedTx.amount) || 0;

  return closings.map((c) => {
    if (!c) return c;
    const cMode = c.commissionMode || commissionMode;
    const cPct = c.commissionPercent || commissionPercent;

    const beforeOps = getClientShiftOperations({
      client,
      transactions: txsBefore,
      closing: c,
      commissionMode: cMode,
      commissionPercent: cPct
    });

    const snapBefore = Array.isArray(c.operationsSnapshot) ? c.operationsSnapshot : [];
    const matchedInItems = beforeOps.items.some(it => it && it.id === originalTx.id);
    const matchedInSnap = snapBefore.some(it => it && it.id === originalTx.id);
    const matchedByShiftId = Boolean(originalTx.shiftId && c.shiftId && originalTx.shiftId === c.shiftId);
    if (!matchedInItems && !matchedInSnap && !matchedByShiftId) {
      return c;
    }

    const nextSnapshot = snapBefore.map((it) => {
      if (!it || it.id !== originalTx.id) return it;
      return {
        ...it,
        walletId: updatedTx.walletId ?? it.walletId ?? '',
        phone: updatedTx.walletPhone ?? it.phone ?? '',
        label: updatedTx.walletLabel ?? it.label ?? '',
        rawAmount: nextRawAmt,
        amount: nextNetAmt,
        supplierName: updatedTx.supplierName || '',
        rerouteNote: updatedTx.rerouteNote || '',
        notes: updatedTx.notes || it.notes || ''
      };
    });

    const cleanClosingForEval = {
      ...c,
      dayRechargesCount: 0,
      dayRawRechargesAmount: null,
      dayRechargesAmount: null,
      dayPaymentsAmount: null,
      operationsSnapshot: nextSnapshot
    };

    const afterOps = getClientShiftOperations({
      client,
      transactions: txsAfter,
      closing: cleanClosingForEval,
      commissionMode: cMode,
      commissionPercent: cPct
    });

    const deltaRechargesNet = (Number(afterOps.netRechargesAmount) || 0) - (Number(beforeOps.netRechargesAmount) || 0);
    const prevNet = (Number(c.closingCreditExcess) || 0) > 0
      ? -(Number(c.closingCreditExcess) || 0)
      : (Number(c.closingRemainingDebt) || 0);
    const nextNet = Number((prevNet + deltaRechargesNet).toFixed(2));

    return {
      ...c,
      dayRechargesCount: afterOps.rechargesCount,
      dayRawRechargesAmount: afterOps.rawRechargesAmount,
      dayRechargesAmount: afterOps.netRechargesAmount,
      dayPaymentsAmount: afterOps.paymentsAmount,
      closingRemainingDebt: nextNet > 0.009 ? nextNet : 0,
      closingCreditExcess: nextNet < -0.009 ? Number(Math.abs(nextNet).toFixed(2)) : 0,
      operationsSnapshot: compactShiftOpsSnapshot(nextSnapshot)
    };
  });
}

/**
 * Recalculates any closed supplier daily shifts (`dailyClosings`) affected when an operation
 * (transfer, payment/collection, or purchase invoice) is deleted from a supplier.
 */
export function applyRemoveOperationFromSupplierClosings({
  supplier,
  deletedIds = [],
  purchasesBefore = [],
  purchasesAfter = null
}) {
  const closings = Array.isArray(supplier?.dailyClosings) ? supplier.dailyClosings : [];
  if (!supplier || closings.length === 0 || !Array.isArray(deletedIds) || deletedIds.length === 0) {
    return closings;
  }

  const removedIdSet = new Set(deletedIds.filter(Boolean));
  if (removedIdSet.size === 0) return closings;

  const afterPurchases = Array.isArray(purchasesAfter) ? purchasesAfter : purchasesBefore;
  const supplierAfter = {
    ...supplier,
    transfers: (supplier.transfers || []).filter(t => t && !removedIdSet.has(t.id)),
    payments: (supplier.payments || []).filter(p => p && !removedIdSet.has(p.id))
  };

  return closings.map((c) => {
    if (!c) return c;
    const beforeOps = getSupplierShiftOperations({
      supplier,
      purchases: purchasesBefore,
      closing: c
    });
    const snapBefore = Array.isArray(c.operationsSnapshot) ? c.operationsSnapshot : [];
    const matchedInItems = beforeOps.items.some(it => it && removedIdSet.has(it.id));
    const matchedInSnap = snapBefore.some(it => it && removedIdSet.has(it.id));
    if (!matchedInItems && !matchedInSnap) {
      return c;
    }

    const nextSnapshot = snapBefore.filter(it => it && !removedIdSet.has(it.id));
    const cleanClosingForEval = {
      ...c,
      dayOperationsCount: 0,
      dayOperationsAmount: null,
      dayPaymentsAmount: null,
      operationsSnapshot: nextSnapshot
    };
    const afterOps = getSupplierShiftOperations({
      supplier: supplierAfter,
      purchases: afterPurchases,
      closing: cleanClosingForEval
    });

    const deltaOps = (Number(beforeOps.operationsAmount) || 0) - (Number(afterOps.operationsAmount) || 0);
    const deltaPays = (Number(beforeOps.paymentsAmount) || 0) - (Number(afterOps.paymentsAmount) || 0);
    const prevNet = Number(c.closingNetBalance) || 0;
    const nextNet = Number((prevNet - deltaOps + deltaPays).toFixed(2));

    return {
      ...c,
      dayOperationsCount: afterOps.operationsCount,
      dayOperationsAmount: afterOps.operationsAmount,
      dayPaymentsAmount: afterOps.paymentsAmount,
      closingNetBalance: nextNet,
      closingRemainingCreditor: nextNet > 0.009 ? nextNet : 0,
      closingDebtorBalance: nextNet < -0.009 ? Number(Math.abs(nextNet).toFixed(2)) : 0,
      operationsSnapshot: compactShiftOpsSnapshot(nextSnapshot)
    };
  });
}
