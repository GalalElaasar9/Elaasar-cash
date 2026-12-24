import {
  calculateClientCycleTotals,
  formatCurrency,
  formatTimeArabic,
  getLocalDateString
} from './formatters.js';

function readOptionalLocalClientMeta(clientId, key) {
  if (!clientId || typeof localStorage === 'undefined') return undefined;
  try {
    const val = localStorage.getItem(`elaasar_client_${key}_${clientId}`);
    return val !== null && val !== '' ? val : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolves a client's active accounting snapshot matching ClientDetailsView / ClientCard / ClientAccountsView.
 */
export function resolveClientLedgerSnapshot(client, transactions = [], options = {}) {
  const defaultClientType = options?.defaultClientType || 'عادي';
  const useLocalFallback = Boolean(options?.useLocalFallback);
  const usePayoutFallback = Boolean(options?.usePayoutFallback);

  if (!client) {
    return {
      clientType: defaultClientType,
      effectiveClientType: 'عادي',
      settledAt: null,
      settledTimestamp: 0,
      hasExcessCredit: false,
      hasExcessDebt: false,
      cutoff: 0,
      effectiveCutoff: 0,
      excessDebt: 0,
      excessDebtDate: null,
      excessCredit: 0,
      excessCreditDate: null,
      commissionMode: 'deduct',
      commissionPercent: '0.995',
      activeRecharges: [],
      activePayments: [],
      activeAssignedDebts: [],
      totals: { baseAmount: 0, finalAmount: 0, commissionAmount: 0, effectiveMode: 'deduct', hasOnlyPreset: false, hasAnyPreset: false, presetTx: [] },
      postRechargesAmt: 0,
      assignedDebtsSum: 0,
      paidSum: 0,
      payoutSum: 0,
      paidNet: 0,
      netBalance: 0,
      remainingDebt: 0,
      creditAmount: 0,
      isSettled: true,
      isTxInActiveCycle: () => false
    };
  }

  const walletIds = new Set((client.wallets || []).map(w => w.id));

  let clientType = client.clientType;
  if (!clientType && useLocalFallback) {
    clientType = readOptionalLocalClientMeta(client.id, 'type');
  }
  clientType = clientType || defaultClientType;

  let settledAt = client.settledAt;
  if (!settledAt && useLocalFallback) {
    settledAt = readOptionalLocalClientMeta(client.id, 'settled_at') || null;
  }
  const settledTimestamp = settledAt ? (new Date(settledAt).getTime() || 0) : 0;

  let rawExcessDebt = client.excessDebt;
  let excessDebtDate = client.excessDebtDate || null;
  if ((rawExcessDebt === undefined || rawExcessDebt === null) && useLocalFallback) {
    const saved = readOptionalLocalClientMeta(client.id, 'excess_debt');
    if (saved !== undefined) {
      rawExcessDebt = Number(saved);
      excessDebtDate = readOptionalLocalClientMeta(client.id, 'excess_debt_date') || excessDebtDate;
    }
  }

  if (usePayoutFallback && (rawExcessDebt === undefined || rawExcessDebt === null) && clientType === 'مدين') {
    const recentPayout = (transactions || [])
      .filter(t =>
        (t.clientId === client.id || t.customerId === client.id) &&
        t.type === 'client_payment' &&
        t.isCreditorPayout &&
        !t.isSettled &&
        (settledTimestamp === 0 || new Date(t.date).getTime() > settledTimestamp)
      )
      .sort((a, b) => new Date(b.date) - new Date(a.date))[0];
    if (recentPayout) {
      if (recentPayout.excessDebt) {
        rawExcessDebt = Number(recentPayout.excessDebt);
        excessDebtDate = recentPayout.date;
      } else if (recentPayout.creditBefore) {
        const pAmt = Number(recentPayout.amount) || 0;
        const cBefore = Number(recentPayout.creditBefore) || 0;
        if (pAmt > cBefore) {
          rawExcessDebt = pAmt - cBefore;
          excessDebtDate = recentPayout.date;
        }
      }
    }
  }

  let rawExcessCredit = client.excessCredit;
  let excessCreditDate = client.excessCreditDate || null;
  if ((rawExcessCredit === undefined || rawExcessCredit === null) && useLocalFallback) {
    const saved = readOptionalLocalClientMeta(client.id, 'excess_credit');
    if (saved !== undefined) {
      rawExcessCredit = Number(saved);
      excessCreditDate = readOptionalLocalClientMeta(client.id, 'excess_credit_date') || excessCreditDate;
    }
  }

  const excessCredit = Number(rawExcessCredit) || 0;
  const excessDebt = Number(rawExcessDebt) || 0;

  let hasExcessCredit = false;
  if (clientType === 'دائن' && excessCredit > 0) {
    if (excessCreditDate) {
      const cDate = new Date(excessCreditDate).getTime() || 0;
      const postRechargesSum = (transactions || []).filter(t =>
        (walletIds.has(t.walletId) || (!t.isShopWallet && (t.customerId === client.id || t.clientId === client.id))) &&
        (t.type === 'recharge' || t.type === 'limit_reset') &&
        !t.isSettled &&
        new Date(t.date).getTime() > cDate
      ).reduce((s, t) => s + (Number(t.amount) || 0), 0);

      const postPayoutsSum = (transactions || []).filter(t =>
        (t.clientId === client.id || t.customerId === client.id) &&
        t.type === 'client_payment' &&
        t.isCreditorPayout &&
        !t.isSettled &&
        new Date(t.date).getTime() > cDate
      ).reduce((s, t) => s + (Number(t.amount) || 0), 0);

      const postPaymentsSum = (transactions || []).filter(t =>
        (t.clientId === client.id || t.customerId === client.id) &&
        t.type === 'client_payment' &&
        !t.isCreditorPayout &&
        !t.isSettled &&
        new Date(t.date).getTime() > cDate
      ).reduce((s, t) => s + (Number(t.amount) || 0), 0);

      if (excessCredit - postPayoutsSum - postRechargesSum + postPaymentsSum > 0.009) {
        hasExcessCredit = true;
      }
    } else {
      hasExcessCredit = true;
    }
  }

  const hasExcessDebt = !hasExcessCredit && clientType === 'مدين' && excessDebt > 0;

  let cutoff = settledTimestamp;
  if (hasExcessCredit && excessCreditDate) {
    cutoff = Math.max(cutoff, new Date(excessCreditDate).getTime() || 0);
  } else if (hasExcessDebt && excessDebtDate) {
    cutoff = Math.max(cutoff, new Date(excessDebtDate).getTime() || 0);
  }

  const lastPaymentIdx = (transactions || []).findIndex(
    t => (t.clientId === client.id || t.customerId === client.id) && t.type === 'client_payment'
  );

  const isTxActive = (t) => {
    if (!t || t.isSettled) return false;
    if (cutoff === 0) return true;
    const tTime = new Date(t.date).getTime();
    if (tTime > cutoff) return true;
    if (t.type === 'recharge' || t.type === 'limit_reset') {
      const rcMatch = typeof t.id === 'string' ? t.id.match(/^tx-rc-(\d+)/) : null;
      if (rcMatch && Number(rcMatch[1]) > cutoff) return true;
      if (
        tTime >= cutoff &&
        lastPaymentIdx !== -1 &&
        transactions.indexOf(t) < lastPaymentIdx
      ) {
        return true;
      }
    }
    return false;
  };

  let commissionMode = client.commissionMode;
  if (!commissionMode && useLocalFallback) {
    commissionMode = readOptionalLocalClientMeta(client.id, 'commission_mode');
  }
  commissionMode = commissionMode || 'deduct';

  let commissionPercent = client.commissionPercent;
  if ((commissionPercent === undefined || commissionPercent === null || commissionPercent === '') && useLocalFallback) {
    commissionPercent = readOptionalLocalClientMeta(client.id, 'commission');
  }
  if (commissionPercent === undefined || commissionPercent === null || commissionPercent === '') {
    commissionPercent = '0.995';
  }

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
  const activeAssignedDebts = (transactions || []).filter(
    t =>
      (t.clientId === client.id || t.customerId === client.id) &&
      t.type === 'assigned_debt' &&
      !t.isSettled &&
      (cutoff === 0 || new Date(t.date).getTime() > cutoff)
  );
  const assignedDebtsSum = activeAssignedDebts.reduce((s, t) => s + (Number(t.amount) || 0), 0);

  const totals = calculateClientCycleTotals(activeRecharges, commissionMode, commissionPercent);
  const postRechargesAmt = activeRecharges.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const paidSum = activePayments.filter(t => !t.isCreditorPayout).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const payoutSum = activePayments.filter(t => t.isCreditorPayout).reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const paidNet = paidSum - payoutSum;

  let netBalance = 0;
  let remainingDebt = 0;
  let creditAmount = 0;
  let isSettled = false;
  let effectiveClientType = clientType;

  if (hasExcessDebt) {
    netBalance = Number((excessDebt + postRechargesAmt - paidNet).toFixed(2));
    if (netBalance > 0.009) {
      remainingDebt = netBalance;
      creditAmount = 0;
      isSettled = false;
      effectiveClientType = 'مدين';
    } else if (netBalance < -0.009) {
      remainingDebt = 0;
      creditAmount = Math.abs(netBalance);
      isSettled = false;
      effectiveClientType = 'دائن';
    } else {
      remainingDebt = 0;
      creditAmount = 0;
      isSettled = true;
      effectiveClientType = 'عادي';
    }
  } else if (hasExcessCredit) {
    const activeCredit = Number((excessCredit - postRechargesAmt - payoutSum + paidSum).toFixed(2));
    netBalance = -activeCredit;
    if (activeCredit > 0.009) {
      creditAmount = activeCredit;
      remainingDebt = 0;
      isSettled = false;
      effectiveClientType = 'دائن';
    } else if (activeCredit < -0.009) {
      creditAmount = 0;
      remainingDebt = Math.abs(activeCredit);
      isSettled = false;
      effectiveClientType = 'مدين';
    } else {
      creditAmount = 0;
      remainingDebt = 0;
      isSettled = true;
      effectiveClientType = 'عادي';
    }
  } else {
    netBalance = Number((totals.finalAmount + assignedDebtsSum - paidNet).toFixed(2));
    remainingDebt = netBalance > 0.009 ? netBalance : 0;
    creditAmount = netBalance < -0.009 ? Math.abs(netBalance) : 0;
    isSettled = Math.abs(netBalance) <= 0.009 && (clientType === 'عادي' || totals.finalAmount > 0 || assignedDebtsSum > 0 || paidNet !== 0);
    effectiveClientType = creditAmount > 0 ? 'دائن' : (remainingDebt > 0 ? 'مدين' : 'عادي');
  }

  return {
    clientType,
    effectiveClientType,
    settledAt,
    settledTimestamp,
    hasExcessCredit,
    hasExcessDebt,
    cutoff,
    effectiveCutoff: cutoff,
    excessDebt,
    excessDebtDate,
    excessCredit,
    excessCreditDate,
    commissionMode,
    commissionPercent,
    activeRecharges,
    activePayments,
    activeAssignedDebts,
    totals,
    postRechargesAmt,
    assignedDebtsSum,
    paidSum,
    payoutSum,
    paidNet,
    netBalance,
    remainingDebt,
    creditAmount,
    isSettled,
    isTxInActiveCycle: isTxActive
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
