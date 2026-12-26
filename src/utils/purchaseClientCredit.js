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

  const totals = calculateClientCycleTotals(activeRecharges, commissionMode, commissionPercent, {
    clientWallets: client.wallets
  });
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
    netBalance = Number((excessDebt + postRechargesAmt + assignedDebtsSum - paidNet).toFixed(2));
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
    const activeCredit = Number((excessCredit - postRechargesAmt - assignedDebtsSum - payoutSum + paidSum).toFixed(2));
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

function isClosedCycleArchiveRecord(arch) {
  if (!arch) return false;
  if (arch.isClosedCycle === true) return true;
  if (arch.resultingType === 'عادي') return true;
  const ct = String(arch.cycleType || '');
  return (
    ct.includes('تصفير') ||
    ct.includes('كامل المديونية') ||
    ct.includes('تحويل لمدين') ||
    ct.includes('تحويل لدائن')
  );
}

/**
 * Heals stale client ledger flags and unsettled pre-settlement transactions using closed archive records
 * and double-deducted partial payment guards so a client with deferred recharges never falsely displays as settled or creditor.
 */
export function reconcileCorruptedClientCycles({
  clients = [],
  transactions = [],
  clientArchives = [],
  dismissedArchiveIds = null,
  useLocalFallback = false
} = {}) {
  const clientList = Array.isArray(clients) ? clients : [];
  const txList = Array.isArray(transactions) ? transactions : [];
  const archList = Array.isArray(clientArchives) ? clientArchives : [];
  const dismissed = dismissedArchiveIds instanceof Set ? dismissedArchiveIds : new Set();

  if (clientList.length === 0) {
    return { changed: false, clients: clientList, transactions: txList };
  }

  let txChanged = false;
  let clientChanged = false;
  const settledTxUpdates = new Map(); // txId -> settledCycleId
  const unsettledTxUpdates = new Set(); // txId -> restore erroneously settled partial payment
  const clientPatches = new Map(); // clientId -> patch object

  const mergeClientPatch = (clientId, patch) => {
    const prev = clientPatches.get(clientId) || {};
    clientPatches.set(clientId, { ...prev, ...patch });
  };

  for (const client of clientList) {
    if (!client?.id) continue;
    const localType = useLocalFallback && !client.clientType ? readOptionalLocalClientMeta(client.id, 'type') : undefined;
    const localSettledAt = useLocalFallback && !client.settledAt ? readOptionalLocalClientMeta(client.id, 'settled_at') : undefined;
    const localExDebt = useLocalFallback && (client.excessDebt === undefined || client.excessDebt === null)
      ? readOptionalLocalClientMeta(client.id, 'excess_debt')
      : undefined;
    const localExDebtDate = useLocalFallback && !client.excessDebtDate
      ? readOptionalLocalClientMeta(client.id, 'excess_debt_date')
      : undefined;
    const localExCredit = useLocalFallback && (client.excessCredit === undefined || client.excessCredit === null)
      ? readOptionalLocalClientMeta(client.id, 'excess_credit')
      : undefined;
    const localExCreditDate = useLocalFallback && !client.excessCreditDate
      ? readOptionalLocalClientMeta(client.id, 'excess_credit_date')
      : undefined;

    const hydratedClient = {
      ...client,
      ...(localType ? { clientType: localType } : {}),
      ...(localSettledAt ? { settledAt: localSettledAt } : {}),
      ...(localExDebt !== undefined ? { excessDebt: Number(localExDebt) || 0 } : {}),
      ...(localExDebtDate ? { excessDebtDate: localExDebtDate } : {}),
      ...(localExCredit !== undefined ? { excessCredit: Number(localExCredit) || 0 } : {}),
      ...(localExCreditDate ? { excessCreditDate: localExCreditDate } : {})
    };

    const walletIds = new Set((hydratedClient.wallets || []).map((w) => w.id));
    const belongsToClient = (t) =>
      Boolean(t) &&
      !t.isShopWallet &&
      (t.clientId === hydratedClient.id || t.customerId === hydratedClient.id || (t.walletId && walletIds.has(t.walletId)));

    const clientArch = archList
      .filter(
        (a) =>
          a &&
          (a.clientId === hydratedClient.id || a.clientName === hydratedClient.name) &&
          !dismissed.has(a.id) &&
          !(a.transactionId && dismissed.has(a.transactionId))
      )
      .sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());

    // 1. Enforce closed-cycle archive boundaries (marks pre-close unsettled txs as settled & clears stale excessDebt/excessCredit)
    const closedArches = clientArch.filter(isClosedCycleArchiveRecord);
    const latestClosedTs = closedArches.length > 0
      ? (new Date(closedArches[closedArches.length - 1].date || 0).getTime() || 0)
      : 0;
    if (closedArches.length > 0) {
      const latestClosed = closedArches[closedArches.length - 1];
      const closedTs = latestClosedTs;
      if (closedTs > 0) {
        for (const t of txList) {
          if (!t || t.isSettled || settledTxUpdates.has(t.id) || !belongsToClient(t)) continue;
          const tTs = new Date(t.date || 0).getTime();
          if (tTs > 0 && tTs <= closedTs) {
            settledTxUpdates.set(t.id, latestClosed.id || 'healed-closed-cycle');
          }
        }

        const curSettledTs = hydratedClient.settledAt ? new Date(hydratedClient.settledAt).getTime() : 0;
        if (!curSettledTs || curSettledTs < closedTs) {
          mergeClientPatch(hydratedClient.id, { settledAt: latestClosed.date });
        }

        if (latestClosed.resultingType === 'عادي') {
          const exDebtTs = hydratedClient.excessDebtDate ? new Date(hydratedClient.excessDebtDate).getTime() : 0;
          const hasPostClosedAssigned = txList.some(
            (t) =>
              t &&
              !t.isSettled &&
              !settledTxUpdates.has(t.id) &&
              belongsToClient(t) &&
              t.type === 'assigned_debt' &&
              new Date(t.date || 0).getTime() > closedTs
          );
          if ((Number(hydratedClient.excessDebt) || 0) > 0 && !hasPostClosedAssigned && (!exDebtTs || exDebtTs <= closedTs)) {
            mergeClientPatch(hydratedClient.id, { excessDebt: 0, excessDebtDate: null });
          }

          const exCreditTs = hydratedClient.excessCreditDate ? new Date(hydratedClient.excessCreditDate).getTime() : 0;
          if ((Number(hydratedClient.excessCredit) || 0) > 0 && (!exCreditTs || exCreditTs <= closedTs)) {
            mergeClientPatch(hydratedClient.id, { excessCredit: 0, excessCreditDate: null });
          }
        }
      }
    }

    // 2. Fix double-subtracted partial payments ONLY for genuine legacy excessDebt mutations
    //    (where client.excessDebt itself was already decremented to match a.finalBalance).
    const curPatch = clientPatches.get(hydratedClient.id) || {};
    const effectiveExcessDebt =
      curPatch.excessDebt !== undefined ? Number(curPatch.excessDebt) || 0 : Number(hydratedClient.excessDebt) || 0;
    const legacyDecrementedArchiveIds = new Set();
    if (effectiveExcessDebt > 0) {
      for (const a of clientArch) {
        if (
          !a.isClosedCycle &&
          a.resultingType === 'مدين' &&
          String(a.cycleType || '') === 'سداد دفعة من المبلغ الزائد' &&
          Number(a.debtBefore) > 0 &&
          Number(a.finalBalance) >= 0 &&
          Math.abs(effectiveExcessDebt - Number(a.finalBalance)) <= 0.05 &&
          Math.abs((effectiveExcessDebt + (Number(a.amountPaid) || 0)) - Number(a.debtBefore)) <= 0.05 &&
          a.transactionId
        ) {
          legacyDecrementedArchiveIds.add(a.id);
          const linkedTx = txList.find((t) => t && t.id === a.transactionId);
          if (linkedTx && !linkedTx.isSettled && !settledTxUpdates.has(linkedTx.id)) {
            settledTxUpdates.set(linkedTx.id, a.id || 'healed-partial-excess');
          }
        }
      }
    }

    // 3. Any creditor payout / credit-transition archive absorbs earlier non-payout client payments
    const creditOrPayoutArches = clientArch.filter(
      (a) =>
        a.resultingType === 'دائن' ||
        a.operationCategory === 'payout' ||
        String(a.cycleType || '').includes('صرف مستحقات')
    );
    const latestCreditTs = creditOrPayoutArches.length > 0
      ? (new Date(creditOrPayoutArches[creditOrPayoutArches.length - 1].date || 0).getTime() || 0)
      : 0;
    if (creditOrPayoutArches.length > 0) {
      const latestCreditArch = creditOrPayoutArches[creditOrPayoutArches.length - 1];
      const creditTs = latestCreditTs;
      if (creditTs > 0) {
        for (const t of txList) {
          if (
            !t ||
            t.isSettled ||
            settledTxUpdates.has(t.id) ||
            !belongsToClient(t) ||
            t.type !== 'client_payment' ||
            t.isCreditorPayout
          ) {
            continue;
          }
          const tTs = new Date(t.date || 0).getTime();
          if (tTs > 0 && tTs <= creditTs) {
            settledTxUpdates.set(t.id, latestCreditArch.id || 'healed-credit-cycle');
          }
        }
      }
    }

    // 2b. Restore active partial client_payment transactions that were erroneously marked isSettled: true
    //     by the earlier broad Step 2 check (leaving cash in drawer / debt on recipient without deducting payer).
    const legitClosureCutoffTs = Math.max(latestClosedTs || 0, latestCreditTs || 0);
    const openPartialArchById = new Map();
    const openPartialArchByTxId = new Map();
    for (const a of clientArch) {
      if (
        a &&
        !a.isClosedCycle &&
        a.resultingType === 'مدين' &&
        !legacyDecrementedArchiveIds.has(a.id)
      ) {
        if (a.id) openPartialArchById.set(a.id, a);
        if (a.transactionId) openPartialArchByTxId.set(a.transactionId, a);
      }
    }
    const clientSettledTs = hydratedClient.settledAt ? (new Date(hydratedClient.settledAt).getTime() || 0) : 0;
    for (const t of txList) {
      if (
        !t ||
        !t.isSettled ||
        t.type !== 'client_payment' ||
        t.isCreditorPayout ||
        t.fromLiquidityPurchaseId ||
        !belongsToClient(t)
      ) {
        continue;
      }
      const tTs = new Date(t.date || 0).getTime() || 0;
      if (legitClosureCutoffTs > 0 && tTs > 0 && tTs <= legitClosureCutoffTs) {
        continue;
      }
      const matchedOpenArch =
        (t.settledCycleId && openPartialArchById.get(t.settledCycleId)) ||
        openPartialArchByTxId.get(t.id) ||
        null;
      const missingClosedArchRef =
        typeof t.settledCycleId === 'string' &&
        t.settledCycleId.startsWith('arch-') &&
        tTs > clientSettledTs &&
        !clientArch.some(
          (a) =>
            a &&
            a.id === t.settledCycleId &&
            (isClosedCycleArchiveRecord(a) || a.resultingType === 'دائن')
        );
      if (t.settledCycleId === 'healed-partial-excess' || matchedOpenArch || missingClosedArchRef) {
        unsettledTxUpdates.add(t.id);
      }
    }

    // 4. Failsafe: if a مدين client with excessDebt STILL has leaked pre-recharge payments causing netBalance < 0
    // (when excessDebtDate is missing and old payments sit before newer recharges), fence off those old payments.
    const nextClientView = { ...hydratedClient, ...(clientPatches.get(hydratedClient.id) || {}) };
    if (nextClientView.clientType === 'مدين' && (Number(nextClientView.excessDebt) || 0) > 0 && !nextClientView.excessDebtDate) {
      const simulatedTxs = txList.map((t) =>
        settledTxUpdates.has(t.id) ? { ...t, isSettled: true, settledCycleId: settledTxUpdates.get(t.id) } : t
      );
      const snap = resolveClientLedgerSnapshot(nextClientView, simulatedTxs, { defaultClientType: 'مدين' });
      if (snap.hasExcessDebt && snap.netBalance < -0.009) {
        const latestRechargeTs = snap.activeRecharges.reduce(
          (max, r) => Math.max(max, new Date(r.date || 0).getTime() || 0),
          0
        );
        let fencedPaymentTs = 0;
        for (const p of snap.activePayments) {
          if (p.isCreditorPayout || p.fromLiquidityPurchaseId) continue;
          const pTs = new Date(p.date || 0).getTime() || 0;
          if (latestRechargeTs > 0 && pTs < latestRechargeTs) {
            settledTxUpdates.set(p.id, 'healed-stale-pre-recharge-payment');
            fencedPaymentTs = Math.max(fencedPaymentTs, pTs);
          }
        }
        if (fencedPaymentTs > 0) {
          const curSettledTs = nextClientView.settledAt ? new Date(nextClientView.settledAt).getTime() : 0;
          if (!curSettledTs || curSettledTs < fencedPaymentTs) {
            mergeClientPatch(hydratedClient.id, {
              excessDebtDate: new Date(fencedPaymentTs).toISOString(),
              settledAt: new Date(fencedPaymentTs).toISOString()
            });
          } else {
            mergeClientPatch(hydratedClient.id, { excessDebtDate: new Date(fencedPaymentTs).toISOString() });
          }
        }
      }
    }
  }

  const nextTransactions = txList.map((t) => {
    if (!t) return t;
    if (unsettledTxUpdates.has(t.id) && t.isSettled) {
      txChanged = true;
      return { ...t, isSettled: false, settledCycleId: null };
    }
    if (settledTxUpdates.has(t.id) && !t.isSettled) {
      txChanged = true;
      return { ...t, isSettled: true, settledCycleId: settledTxUpdates.get(t.id) };
    }
    return t;
  });

  const nextClients = clientList.map((c) => {
    const patch = c?.id ? clientPatches.get(c.id) : null;
    if (!patch) return c;
    const keysChanged = Object.keys(patch).some((k) => c[k] !== patch[k]);
    if (!keysChanged) return c;
    clientChanged = true;
    return { ...c, ...patch };
  });

  return {
    changed: txChanged || clientChanged,
    txChanged,
    clientChanged,
    clients: clientChanged ? nextClients : clientList,
    transactions: txChanged ? nextTransactions : txList
  };
}

const isSalesInvoiceAssignedTx = (t) =>
  Boolean(
    t?.salesInvoiceId ||
      t?.salesInvoiceNumber ||
      t?.assignedFromClientName === 'المحل (فاتورة مبيعات)' ||
      /فاتورة/.test(String(t?.notes || ''))
  );

/**
 * Summarizes a client's active debt composition (balance transfers/recharges vs. sales invoices vs. carried/transferred debt)
 * so UI tables clearly distinguish why the total due differs from recharge amounts alone.
 */
export function summarizeClientDebtSources(ledger, salesInvoices = [], clientId = null) {
  const activeAssigned = Array.isArray(ledger?.activeAssignedDebts) ? ledger.activeAssignedDebts : [];
  const invoiceTxs = activeAssigned.filter(isSalesInvoiceAssignedTx);
  const otherTxs = activeAssigned.filter((t) => !isSalesInvoiceAssignedTx(t));

  const assignedInvoicesTotal = Number(invoiceTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0).toFixed(2));
  const otherAssignedTotal = Number(otherTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0).toFixed(2));
  const invoiceRefs = [];
  let mappedInvoicesDebt = assignedInvoicesTotal;
  const otherRefs = otherTxs.map((t) => ({
    id: t.id,
    label: t.assignedFromSupplierName
      ? `من المورد: ${t.assignedFromSupplierName}`
      : t.assignedFromClientName
      ? `من العميل: ${t.assignedFromClientName}`
      : 'دين محوّل',
    amount: Number(t.amount) || 0,
    date: t.date || null
  }));
  invoiceTxs.forEach((t) => {
    invoiceRefs.push({
      id: t.salesInvoiceId || t.id,
      number: t.salesInvoiceNumber || '',
      amount: Number(t.amount) || 0,
      date: t.date || null
    });
  });

  let rechargeBase = 0;
  let rechargeDebt = 0;
  let invoicesDebt = mappedInvoicesDebt;
  let otherDebt = otherAssignedTotal;
  let carriedDebt = 0;

  if (!ledger?.hasExcessDebt && !ledger?.hasExcessCredit) {
    rechargeBase = Number((ledger?.totals?.baseAmount || 0).toFixed(2));
    rechargeDebt = Number((ledger?.totals?.finalAmount || 0).toFixed(2));
  } else if (ledger?.hasExcessDebt) {
    rechargeDebt = Number((ledger?.postRechargesAmt || 0).toFixed(2));
    rechargeBase = rechargeDebt;
    const rawExcess = Number((ledger?.excessDebt || 0).toFixed(2));

    if (invoicesDebt === 0 && clientId && Array.isArray(salesInvoices) && salesInvoices.length > 0) {
      const settledTs = Number(ledger?.settledTimestamp) || 0;
      const matchingInvoices = salesInvoices.filter((inv) => {
        if (!inv || inv.clientId !== clientId || (Number(inv.remainingAmount) || 0) <= 0) return false;
        const invTs = inv.date ? new Date(inv.date).getTime() : 0;
        return !settledTs || invTs > settledTs;
      });
      if (matchingInvoices.length > 0) {
        const invRemainingSum = Number(
          matchingInvoices.reduce((s, inv) => s + (Number(inv.remainingAmount) || 0), 0).toFixed(2)
        );
        const invPortion = Math.min(rawExcess, invRemainingSum);
        invoicesDebt = Number(invPortion.toFixed(2));
        carriedDebt = Math.max(0, Number((rawExcess - invoicesDebt).toFixed(2)));
        matchingInvoices.forEach((inv) => {
          invoiceRefs.push({
            id: inv.id,
            number: inv.invoiceNumber || '',
            amount: Number(inv.remainingAmount) || 0,
            date: inv.date || null
          });
        });
      } else {
        carriedDebt = rawExcess;
      }
    } else {
      carriedDebt = rawExcess;
    }
  }

  const hasRecharges = rechargeDebt > 0;
  const hasInvoices = invoicesDebt > 0;
  const hasOtherDebt = otherDebt > 0;
  const hasCarriedDebt = carriedDebt > 0;
  const activeSourceCount = [hasRecharges, hasInvoices, hasOtherDebt, hasCarriedDebt].filter(Boolean).length;
  const totalDebtBeforePayment = Number((rechargeDebt + invoicesDebt + otherDebt + carriedDebt).toFixed(2));

  return {
    rechargeBase,
    rechargeDebt,
    invoicesDebt,
    invoicesCount: invoiceRefs.length,
    invoiceRefs,
    otherDebt,
    otherCount: otherRefs.length,
    otherRefs,
    carriedDebt,
    hasRecharges,
    hasInvoices,
    hasOtherDebt,
    hasCarriedDebt,
    hasMixedSources: activeSourceCount > 1,
    activeSourceCount,
    totalDebtBeforePayment
  };
}

function parseFlexibleTimestampMs(val) {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? val : 0;
  }
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isFinite(t) && t > 0 ? t : 0;
  }
  if (typeof val === 'object') {
    if (typeof val.toMillis === 'function') {
      const t = val.toMillis();
      return Number.isFinite(t) && t > 0 ? t : 0;
    }
    if (typeof val.toDate === 'function') {
      const dt = val.toDate();
      const t = dt?.getTime?.();
      return Number.isFinite(t) && t > 0 ? t : 0;
    }
    const secs = val.seconds ?? val._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs) && secs > 0) {
      return secs * 1000;
    }
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return 0;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      const dt = new Date(y, m - 1, d, 12, 0, 0);
      return Number.isNaN(dt.getTime()) ? 0 : dt.getTime();
    }
    const t = new Date(trimmed).getTime();
    return Number.isFinite(t) && t > 0 ? t : 0;
  }
  return 0;
}

/**
 * Resolves the canonical chronological timestamp (ms) for an archive/ledger record.
 * Always prioritizes actual operation timestamps (`date`, `createdAt`, `dateOnly`)
 * so legacy/arbitrary numeric IDs never override newer operations. Falls back strictly to 13-digit epoch IDs.
 */
export function getArchiveRecordTimestamp(item) {
  if (!item) return 0;
  const fromDate = parseFlexibleTimestampMs(item.date);
  if (fromDate > 0) return fromDate;

  const fromCreated = parseFlexibleTimestampMs(item.createdAt);
  if (fromCreated > 0) return fromCreated;

  const dayFallback = item.dateOnly || item.shiftBusinessDate;
  const fromDay = parseFlexibleTimestampMs(dayFallback);
  if (fromDay > 0) return fromDay;

  const raw = String(item.transactionId || item.id || '');
  const m = raw.match(/(?:^|\D)(1\d{12})(?:\D|$)/);
  if (m) return Number(m[1]);
  return 0;
}

/**
 * Returns the best displayable date value for an archive/ledger record.
 */
export function resolveArchiveRecordDisplayDate(item) {
  if (!item) return '';
  if (parseFlexibleTimestampMs(item.date) > 0) return item.date;
  if (parseFlexibleTimestampMs(item.createdAt) > 0) return item.createdAt;
  if (item.dateOnly) return item.dateOnly;
  if (item.shiftBusinessDate) return item.shiftBusinessDate;
  const raw = String(item.transactionId || item.id || '');
  const m = raw.match(/(?:^|\D)(1\d{12})(?:\D|$)/);
  if (m) return new Date(Number(m[1])).toISOString();
  return '';
}

/**
 * Compares two archive records chronologically (oldest to newest) with deterministic
 * epoch-ID and recharge-before-payment tie-breaking.
 */
export function compareArchiveRecordsChronologically(a, b) {
  const tsA = getArchiveRecordTimestamp(a);
  const tsB = getArchiveRecordTimestamp(b);
  if (tsA !== tsB) return tsA - tsB;

  const getIdEpoch = (item) => {
    const raw = String(item?.transactionId || item?.id || '');
    const m = raw.match(/(?:^|\D)(1\d{12})(?:\D|$)/);
    return m ? Number(m[1]) : 0;
  };
  const idTsA = getIdEpoch(a);
  const idTsB = getIdEpoch(b);
  if (idTsA !== idTsB) return idTsA - idTsB;

  const isRechargeA = a?.operationCategory === 'recharge' || String(a?.cycleType || '').includes('شحن');
  const isRechargeB = b?.operationCategory === 'recharge' || String(b?.cycleType || '').includes('شحن');
  if (isRechargeA && !isRechargeB) return -1;
  if (!isRechargeA && isRechargeB) return 1;
  return 0;
}

/**
 * Finds an active matching `client_payment` already committed within `windowMs`
 * so accidental double clicks / network retries cannot duplicate payments and skew balances.
 */
export function findRecentMatchingClientPayment(transactions, criteria, windowMs = 20000) {
  if (!Array.isArray(transactions) || !criteria?.clientId) return null;
  const numAmount = Number(criteria.amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) return null;
  const method = criteria.paymentMethod || 'cash';
  const isPayout = Boolean(criteria.isCreditorPayout);
  const payToClientId = criteria.payToClientId || null;
  const payToSupplierId = criteria.payToSupplierId || null;
  const refNow = Number.isFinite(criteria.nowTs) ? criteria.nowTs : Date.now();

  return transactions.find((t) => {
    if (!t || t.type !== 'client_payment') return false;
    if ((t.clientId || t.customerId) !== criteria.clientId) return false;
    if (Boolean(t.isCreditorPayout) !== isPayout) return false;
    if ((t.paymentMethod || 'cash') !== method) return false;
    if ((t.payToClientId || null) !== payToClientId) return false;
    if ((t.payToSupplierId || null) !== payToSupplierId) return false;
    if (Math.abs((Number(t.amount) || 0) - numAmount) > 0.01) return false;
    const recTs = t.createdAt
      ? new Date(t.createdAt).getTime()
      : (t.date ? new Date(t.date).getTime() : 0);
    return recTs > 0 && Math.abs(refNow - recTs) <= windowMs;
  }) || null;
}

/**
 * Detects suspected duplicate `client_payment` transaction IDs (same client, amount,
 * paymentMethod, payout direction, cross-entity target, within `windowMs`).
 */
export function findDuplicateClientPaymentTxIds(transactions, windowMs = 120000) {
  const duplicateIds = new Set();
  if (!Array.isArray(transactions) || transactions.length < 2) return duplicateIds;

  const groups = new Map();
  for (const t of transactions) {
    if (!t || t.type !== 'client_payment') continue;
    const cId = t.clientId || t.customerId;
    const amt = Math.round((Number(t.amount) || 0) * 100);
    if (!cId || amt <= 0) continue;
    const key = [
      cId,
      amt,
      t.paymentMethod || 'cash',
      t.isCreditorPayout ? '1' : '0',
      t.payToClientId || '',
      t.payToSupplierId || ''
    ].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({
      tx: t,
      ts: t.createdAt ? new Date(t.createdAt).getTime() : (t.date ? new Date(t.date).getTime() : 0)
    });
  }

  for (const entries of groups.values()) {
    if (entries.length < 2) continue;
    entries.sort((a, b) => a.ts - b.ts);
    for (let i = 0; i < entries.length; i++) {
      const cur = entries[i];
      const prev = i > 0 ? entries[i - 1] : null;
      const next = i < entries.length - 1 ? entries[i + 1] : null;
      const matchesPrev = prev && (
        Math.abs(cur.ts - prev.ts) <= windowMs ||
        (cur.tx.dateOnly && prev.tx.dateOnly && cur.tx.dateOnly === prev.tx.dateOnly && cur.tx.time && cur.tx.time === prev.tx.time)
      );
      const matchesNext = next && (
        Math.abs(next.ts - cur.ts) <= windowMs ||
        (cur.tx.dateOnly && next.tx.dateOnly && cur.tx.dateOnly === next.tx.dateOnly && cur.tx.time && cur.tx.time === next.tx.time)
      );
      if (matchesPrev || matchesNext) {
        if (cur.tx.id) duplicateIds.add(cur.tx.id);
      }
    }
  }
  return duplicateIds;
}

/**
 * Computes shifted ISO date, dateOnly (`YYYY-MM-DD`), and Arabic time while preserving
 * the original local clock time (hours/minutes/seconds/ms) of the record.
 */
export function buildShiftedRecordDateParts(record, targetDayStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetDayStr || '').trim())) return null;
  const [y, m, d] = targetDayStr.trim().split('-').map(Number);

  const origMs = getArchiveRecordTimestamp(record);
  let hh = 12;
  let mm = 0;
  let ss = 0;
  let ms = 0;
  if (origMs > 0) {
    const orig = new Date(origMs);
    hh = orig.getHours();
    mm = orig.getMinutes();
    ss = orig.getSeconds();
    ms = orig.getMilliseconds();
  }
  const shifted = new Date(y, m - 1, d, hh, mm, ss, ms);
  if (Number.isNaN(shifted.getTime())) return null;
  return {
    isoDate: shifted.toISOString(),
    dateOnly: getLocalDateString(shifted),
    timeStr: formatTimeArabic(shifted)
  };
}

/**
 * Shifts the dates of selected client operations (`transactions`, `clientArchives`,
 * linked `suppliers` sub-records, and exact matching client cutoff timestamps)
 * without altering any monetary amounts or balances.
 */
export function applyClientRecordDatesShift({
  transactions = [],
  clientArchives = [],
  suppliers = [],
  clients = [],
  recordRefs = [],
  targetDayStr
} = {}) {
  const txList = Array.isArray(transactions) ? transactions : [];
  const archList = Array.isArray(clientArchives) ? clientArchives : [];
  const supList = Array.isArray(suppliers) ? suppliers : [];
  const clientList = Array.isArray(clients) ? clients : [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetDayStr || '').trim()) || !Array.isArray(recordRefs) || recordRefs.length === 0) {
    return {
      changedCount: 0,
      transactions: txList,
      clientArchives: archList,
      suppliers: supList,
      clients: clientList,
      updatedTxIds: [],
      updatedClientIds: []
    };
  }

  const targetTxIds = new Set();
  const targetArchIds = new Set();
  const targetSupTransferIds = new Set();
  const targetSupPaymentIds = new Set();
  const oldCutoffDateUpdates = new Map(); // exact oldIso -> newIso

  const addRefIds = (rec) => {
    if (!rec) return;
    if (typeof rec === 'string') {
      targetTxIds.add(rec);
      targetArchIds.add(rec);
      return;
    }
    if (rec.transactionId) targetTxIds.add(rec.transactionId);
    if (rec.id) {
      targetArchIds.add(rec.id);
      if (!rec.transactionId) targetTxIds.add(rec.id);
    }
  };

  for (const ref of recordRefs) {
    addRefIds(ref);
  }

  // Expand linked transaction & supplier IDs across matching transactions
  for (const t of txList) {
    if (!t || !targetTxIds.has(t.id)) continue;
    if (t.linkedPaymentId) targetTxIds.add(t.linkedPaymentId);
    if (t.linkedAssignedDebtId) targetTxIds.add(t.linkedAssignedDebtId);
    if (t.linkedShopOutgoingTxId) targetTxIds.add(t.linkedShopOutgoingTxId);
    if (t.linkedRechargeTxId) targetTxIds.add(t.linkedRechargeTxId);
    if (t.supplierTransferId) targetSupTransferIds.add(t.supplierTransferId);
    if (t.linkedSupplierPaymentId) targetSupPaymentIds.add(t.linkedSupplierPaymentId);
  }

  let changedCount = 0;
  const updatedTxIds = [];
  const nextTransactions = txList.map((t) => {
    if (!t || !targetTxIds.has(t.id)) return t;
    const parts = buildShiftedRecordDateParts(t, targetDayStr);
    if (!parts) return t;
    if (t.date && t.date !== parts.isoDate) {
      oldCutoffDateUpdates.set(t.date, parts.isoDate);
    }
    changedCount += 1;
    updatedTxIds.push(t.id);
    return {
      ...t,
      date: parts.isoDate,
      dateOnly: parts.dateOnly,
      ...(t.shiftBusinessDate ? { shiftBusinessDate: parts.dateOnly } : {}),
      time: parts.timeStr
    };
  });

  const nextArchives = archList.map((a) => {
    if (!a) return a;
    const matches = targetArchIds.has(a.id) || (a.transactionId && targetTxIds.has(a.transactionId));
    if (!matches) return a;
    const parts = buildShiftedRecordDateParts(a, targetDayStr);
    if (!parts) return a;
    if (a.date && a.date !== parts.isoDate) {
      oldCutoffDateUpdates.set(a.date, parts.isoDate);
    }
    if (!a.transactionId || !updatedTxIds.includes(a.transactionId)) {
      changedCount += 1;
    }
    return {
      ...a,
      date: parts.isoDate,
      dateOnly: parts.dateOnly,
      time: parts.timeStr
    };
  });

  const nextSuppliers = supList.map((sup) => {
    if (!sup) return sup;
    let supChanged = false;
    const nextTransfers = (sup.transfers || []).map((tr) => {
      if (!tr) return tr;
      const matches = targetSupTransferIds.has(tr.id);
      if (!matches) return tr;
      const parts = buildShiftedRecordDateParts(tr, targetDayStr);
      if (!parts) return tr;
      supChanged = true;
      return {
        ...tr,
        date: parts.isoDate,
        dateOnly: parts.dateOnly,
        ...(tr.shiftBusinessDate ? { shiftBusinessDate: parts.dateOnly } : {}),
        time: parts.timeStr
      };
    });
    const nextPayments = (sup.payments || []).map((pm) => {
      if (!pm) return pm;
      const matches = targetSupPaymentIds.has(pm.id) || (pm.linkedClientPaymentTxId && targetTxIds.has(pm.linkedClientPaymentTxId));
      if (!matches) return pm;
      const parts = buildShiftedRecordDateParts(pm, targetDayStr);
      if (!parts) return pm;
      supChanged = true;
      return {
        ...pm,
        date: parts.isoDate,
        dateOnly: parts.dateOnly,
        ...(pm.shiftBusinessDate ? { shiftBusinessDate: parts.dateOnly } : {}),
        time: parts.timeStr
      };
    });
    return supChanged ? { ...sup, transfers: nextTransfers, payments: nextPayments } : sup;
  });

  const updatedClientIds = [];
  const nextClients = clientList.map((c) => {
    if (!c) return c;
    const patch = {};
    if (c.settledAt && oldCutoffDateUpdates.has(c.settledAt)) {
      patch.settledAt = oldCutoffDateUpdates.get(c.settledAt);
    }
    if (c.excessDebtDate && oldCutoffDateUpdates.has(c.excessDebtDate)) {
      patch.excessDebtDate = oldCutoffDateUpdates.get(c.excessDebtDate);
    }
    if (c.excessCreditDate && oldCutoffDateUpdates.has(c.excessCreditDate)) {
      patch.excessCreditDate = oldCutoffDateUpdates.get(c.excessCreditDate);
    }
    if (Object.keys(patch).length > 0) {
      updatedClientIds.push(c.id);
      return { ...c, ...patch };
    }
    return c;
  });

  return {
    changedCount,
    transactions: nextTransactions,
    clientArchives: nextArchives,
    suppliers: nextSuppliers,
    clients: nextClients,
    updatedTxIds,
    updatedClientIds
  };
}
