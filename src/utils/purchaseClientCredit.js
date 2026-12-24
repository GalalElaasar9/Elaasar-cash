import {
  calculateClientCycleTotals,
  formatCurrency,
  formatTimeArabic,
  getLocalDateString
} from './formatters.js';

/**
 * Resolves a client's active accounting snapshot matching ClientDetailsView / ClientCard / ClientAccountsView.
 */
export function resolveClientLedgerSnapshot(client, transactions = []) {
  if (!client) {
    return {
      hasExcessCredit: false,
      hasExcessDebt: false,
      cutoff: 0,
      excessDebt: 0,
      excessCredit: 0,
      postRechargesAmt: 0,
      paidSum: 0,
      payoutSum: 0,
      netBalance: 0
    };
  }

  const walletIds = new Set((client.wallets || []).map(w => w.id));
  const clientType = client.clientType || 'عادي';
  const excessCredit = Number(client.excessCredit) || 0;
  const excessDebt = Number(client.excessDebt) || 0;
  const hasExcessCredit = clientType === 'دائن' && excessCredit > 0;
  const hasExcessDebt = !hasExcessCredit && clientType === 'مدين' && excessDebt > 0;

  const settledTs = client.settledAt ? new Date(client.settledAt).getTime() : 0;
  let cutoff = settledTs;
  if (hasExcessCredit && client.excessCreditDate) {
    cutoff = new Date(client.excessCreditDate).getTime();
  } else if (hasExcessDebt && client.excessDebtDate) {
    cutoff = new Date(client.excessDebtDate).getTime();
  }

  const lastPaymentIdx = (transactions || []).findIndex(
    t => (t.clientId === client.id || t.customerId === client.id) && t.type === 'client_payment'
  );

  const isTxActive = (t) => {
    if (!t || t.isSettled) return false;
    if (cutoff === 0) return true;
    if (new Date(t.date).getTime() > cutoff) return true;
    if (t.type === 'recharge' || t.type === 'limit_reset') {
      if (lastPaymentIdx !== -1 && transactions.indexOf(t) < lastPaymentIdx) return true;
      if (t.id && Number(String(t.id).replace('tx-rc-', '')) > cutoff) return true;
    }
    return false;
  };

  const commissionMode = client.commissionMode || 'deduct';
  const commissionPercent = client.commissionPercent !== undefined && client.commissionPercent !== null && client.commissionPercent !== ''
    ? client.commissionPercent
    : '0.995';

  const activeRecharges = (transactions || []).filter(
    t =>
      (walletIds.has(t.walletId) || (!t.isShopWallet && (t.customerId === client.id || t.clientId === client.id))) &&
      (t.type === 'recharge' || t.type === 'limit_reset') &&
      isTxActive(t)
  );
  const activePayments = (transactions || []).filter(
    t =>
      (t.clientId === client.id || t.customerId === client.id) &&
      t.type === 'client_payment' &&
      !t.isSettled &&
      (cutoff === 0 || new Date(t.date).getTime() > cutoff)
  );
  const assignedDebts = (transactions || [])
    .filter(
      t =>
        t.clientId === client.id &&
        t.type === 'assigned_debt' &&
        !t.isSettled &&
        (cutoff === 0 || new Date(t.date).getTime() > cutoff)
    )
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);

  const totals = calculateClientCycleTotals(activeRecharges, commissionMode, commissionPercent);
  const postRechargesAmt = activeRecharges.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const paidSum = activePayments.filter(t => !t.isCreditorPayout).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const payoutSum = activePayments.filter(t => t.isCreditorPayout).reduce((s, t) => s + (Number(t.amount) || 0), 0);

  let netBalance = 0;
  if (hasExcessDebt) {
    netBalance = excessDebt + postRechargesAmt - paidSum;
  } else if (hasExcessCredit) {
    netBalance = -(excessCredit - postRechargesAmt - payoutSum + paidSum);
  } else {
    netBalance = totals.finalAmount + assignedDebts - paidSum + payoutSum;
  }

  return {
    hasExcessCredit,
    hasExcessDebt,
    cutoff,
    excessDebt,
    excessCredit,
    postRechargesAmt,
    paidSum,
    payoutSum,
    netBalance
  };
}

/**
 * Builds the non-treasury `client_payment` credit transaction and client ledger patch
 * when buying Vodafone Cash or InstaPay balance from a registered directory client on credit/partial.
 */
export function buildRegisteredClientPurchaseCredit({
  client,
  transactions = [],
  purchaseId,
  invoiceNumber,
  kindLabel,
  creditAmount,
  dateIso,
  shiftMeta = null,
  notes = '',
  txId,
  transactionCode
}) {
  const amt = Number(creditAmount) || 0;
  if (!client || amt <= 0) {
    return { creditTx: null, clientPatch: null, previousClientLedgerState: null };
  }

  const snapshot = resolveClientLedgerSnapshot(client, transactions);
  const rawTs = dateIso ? new Date(dateIso).getTime() : Date.now();
  const safeTs = snapshot.cutoff > 0 && rawTs <= snapshot.cutoff ? snapshot.cutoff + 1000 : rawTs;
  const creditDateObj = new Date(safeTs);
  const creditDateIso = creditDateObj.toISOString();

  const creditTx = {
    id: txId,
    clientId: client.id,
    customerId: client.id,
    customerName: client.name,
    shiftId: shiftMeta?.shiftId || null,
    shiftBusinessDate: shiftMeta?.shiftBusinessDate || null,
    type: 'client_payment',
    isCreditorPayout: false,
    isSettled: false,
    amount: amt,
    rawAmount: amt,
    paymentMethod: 'liquidity_purchase_credit',
    paidChannel: null,
    fromLiquidityPurchaseId: purchaseId,
    isLiquiditySaleCredit: true,
    paymentSourceLabel: `شراء رصيد ${kindLabel} من العميل — فاتورة ${invoiceNumber}`,
    notes: (notes || '').trim() || `قيمة رصيد ${kindLabel} المشترى من العميل لصالح المحل (${formatCurrency(amt)}) — فاتورة ${invoiceNumber}`,
    date: creditDateIso,
    dateOnly: shiftMeta?.shiftBusinessDate || getLocalDateString(creditDateObj),
    time: formatTimeArabic(creditDateObj),
    transactionCode: transactionCode || `LCR-${Math.floor(100000 + Math.random() * 900000)}`
  };

  let clientPatch = null;
  let previousClientLedgerState = null;

  if (snapshot.hasExcessDebt) {
    const rawAfter = snapshot.netBalance - amt;
    if (rawAfter < -0.009) {
      previousClientLedgerState = {
        clientType: client.clientType || 'مدين',
        excessDebt: Number(client.excessDebt) || 0,
        excessDebtDate: client.excessDebtDate || null,
        excessCredit: Number(client.excessCredit) || 0,
        excessCreditDate: client.excessCreditDate || null,
        settledAt: client.settledAt || null
      };
      creditTx.isSettled = true;
      clientPatch = {
        clientType: 'دائن',
        excessCredit: Number(Math.abs(rawAfter).toFixed(2)),
        excessCreditDate: creditDateIso,
        settledAt: creditDateIso,
        excessDebt: 0,
        excessDebtDate: null
      };
    } else if (rawAfter <= 0.009 && client.clientType !== 'عادي') {
      clientPatch = { clientType: 'عادي' };
    }
  } else if (snapshot.hasExcessCredit) {
    if (client.clientType !== 'دائن') {
      clientPatch = { clientType: 'دائن' };
    }
  } else {
    const nextNet = snapshot.netBalance - amt;
    const nextType = nextNet > 0.009 ? 'مدين' : nextNet < -0.009 ? 'دائن' : 'عادي';
    if (nextType !== (client.clientType || 'عادي')) {
      clientPatch = { clientType: nextType };
    }
  }

  return { creditTx, clientPatch, previousClientLedgerState };
}

/**
 * Computes the client ledger patch needed when deleting a registered-client liquidity purchase.
 */
export function buildRegisteredClientDeletePatch({
  client,
  remainingTransactions = [],
  purchase
}) {
  if (!client) return null;
  if (purchase?.previousClientLedgerState) {
    return { ...purchase.previousClientLedgerState };
  }
  const snapshot = resolveClientLedgerSnapshot(client, remainingTransactions);
  const nextType = snapshot.netBalance > 0.009 ? 'مدين' : snapshot.netBalance < -0.009 ? 'دائن' : 'عادي';
  if (nextType !== (client.clientType || 'عادي')) {
    return { clientType: nextType };
  }
  return null;
}
