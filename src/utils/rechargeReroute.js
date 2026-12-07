import { extractSupplierAttribution, formatCurrency, getPaymentMethodLabel } from './formatters.js';

/**
 * Finds the auto-generated outgoing shop Vodafone Cash `transfer_out` transaction linked
 * to a client `recharge` funded from `shop_balances -> vodafone_cash`.
 */
export function findLinkedShopOutgoingTx(tx, transactions = []) {
  if (!tx || !Array.isArray(transactions)) return null;
  if (tx.linkedShopOutgoingTxId) {
    const direct = transactions.find(t => t.id === tx.linkedShopOutgoingTxId);
    if (direct) return direct;
  }

  const rawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
  const txTime = new Date(tx.date || 0).getTime();

  return (
    transactions.find((t) => {
      if (!t || t.id === tx.id) return false;
      if (t.type !== 'transfer_out' || !t.isShopWallet) return false;
      if (tx.clientId && t.recipientClientId && t.recipientClientId !== tx.clientId) return false;
      if (tx.walletId && t.recipientWalletId && t.recipientWalletId !== tx.walletId) return false;
      if (Math.abs((Number(t.amount) || 0) - rawAmt) > 0.01) return false;
      const dt = Math.abs(new Date(t.date || 0).getTime() - txTime);
      return dt <= 10000;
    }) || null
  );
}

/**
 * Finds an immediate `purchase_payment` transaction recorded on a shop wallet when paying a supplier immediately.
 */
export function findLinkedSupplierPayWalletTx(tr, transactions = []) {
  if (!tr || !tr.supplierPayWalletId || !Array.isArray(transactions)) return null;
  const refundAmt =
    tr.supplierPayRawAmount != null
      ? Number(tr.supplierPayRawAmount)
      : tr.supplierPaidAmount != null
      ? Number(tr.supplierPaidAmount)
      : (tr.paymentStatus === 'paid' ? (Number(tr.amount) || 0) : 0);

  return (
    transactions.find(
      (t) =>
        t.type === 'purchase_payment' &&
        t.walletId === tr.supplierPayWalletId &&
        Math.abs((Number(t.amount) || 0) - refundAmt) < 0.01 &&
        t.date === tr.date
    ) || null
  );
}

/**
 * Resolves the exact current funding source and refund target for an existing client `recharge`
 * transaction, handling both explicitly linked modern records and legacy records safely.
 */
export function resolveRechargeCurrentSource(
  tx,
  {
    transactions = [],
    suppliers = [],
    shopWallets = [],
    instapayAccounts = [],
    instantBalanceAccounts = []
  } = {}
) {
  if (!tx) {
    return {
      sourceType: 'legacy_client',
      label: 'غير محدد',
      refundAmount: 0,
      linkedShopOutgoingTx: null,
      supplierTransferRecord: null,
      supplierObj: null,
      detectedAccountKind: null,
      detectedAccountId: null,
      needsRefundAccountPicker: false,
      refundSummary: 'لا يوجد رصيد مخصوم للاسترداد'
    };
  }

  const rawAmt = Number(tx.rawAmount) > 0 ? Number(tx.rawAmount) : Number(tx.amount) || 0;
  const supAttr = extractSupplierAttribution(tx);

  // 1. Supplier source
  if (tx.supplierTransferId || tx.supplierId || tx.rechargeSource === 'supplier' || supAttr) {
    let supplierObj =
      (tx.supplierId ? suppliers.find(s => s.id === tx.supplierId) : null) ||
      (tx.supplierTransferId
        ? suppliers.find(s => (s.transfers || []).some(tr => tr.id === tx.supplierTransferId))
        : null) ||
      (supAttr?.supplierName
        ? suppliers.find(s => (s.name || '').trim() === supAttr.supplierName.trim())
        : null);

    const supplierTransferRecord =
      supplierObj?.transfers?.find(tr => tr.id === tx.supplierTransferId) || null;

    let refundAmount = 0;
    let detectedAccountKind = null;
    let detectedAccountId = null;
    let refundSummary = `سيتم حذف القيد من حساب المورد «${supplierObj?.name || supAttr?.supplierName || 'المورد'}»`;

    if (supplierTransferRecord && !supplierTransferRecord.purchaseId && (supplierTransferRecord.paymentStatus === 'paid' || supplierTransferRecord.paymentStatus === 'partial')) {
      refundAmount =
        supplierTransferRecord.supplierPayRawAmount != null
          ? Number(supplierTransferRecord.supplierPayRawAmount)
          : supplierTransferRecord.supplierPaidAmount != null
          ? Number(supplierTransferRecord.supplierPaidAmount)
          : (supplierTransferRecord.paymentStatus === 'paid' ? (Number(supplierTransferRecord.amount) || 0) : 0);

      if (refundAmount > 0) {
        const m = supplierTransferRecord.supplierPayMethod || 'cash';
        if (m === 'vodafone_cash' || m === 'wallet') {
          detectedAccountKind = 'shopWallet';
          detectedAccountId = supplierTransferRecord.supplierPayWalletId || null;
        } else if (m === 'instapay') {
          detectedAccountKind = 'instapay';
          detectedAccountId = supplierTransferRecord.supplierPayInstapayAccountId || null;
        } else if (['fawry', 'obay', 'opay', 'masary'].includes(m)) {
          detectedAccountKind = 'instantBalance';
          detectedAccountId = supplierTransferRecord.supplierPayInstantBalanceAccountId || null;
        } else {
          detectedAccountKind = 'drawerCash';
        }
        refundSummary = `سيتم حذف قيد المورد واسترداد ${formatCurrency(refundAmount)} المدفوعة فوراً إلى (${getPaymentMethodLabel(m)})`;
      }
    }

    return {
      sourceType: 'supplier',
      label: `مورد: ${supplierObj?.name || supAttr?.supplierName || tx.supplierName || 'غير محدد'}`,
      refundAmount,
      linkedShopOutgoingTx: null,
      supplierTransferRecord,
      supplierObj,
      detectedAccountKind,
      detectedAccountId,
      needsRefundAccountPicker: false,
      refundSummary
    };
  }

  // 2. Unregistered client source
  if (tx.rechargeSource === 'unregistered_client') {
    const basePayout = tx.unregisteredPayoutAmount != null ? Number(tx.unregisteredPayoutAmount) : rawAmt;
    const instaFee = Number(tx.unregisteredInstapayFeeAmount) || 0;
    const refundAmount = Number((basePayout + instaFee).toFixed(2));
    const isInsta = tx.unregisteredPayMethod === 'instapay';
    const explicitId = tx.unregisteredInstapayAccountId || null;
    const fallbackInstaId = instapayAccounts.find(a => a.isDefault)?.id || instapayAccounts[0]?.id || null;

    return {
      sourceType: 'unregistered_client',
      label: `عميل غير مسجل${tx.unregisteredPhone ? ` (${tx.unregisteredPhone})` : ''}`,
      refundAmount,
      linkedShopOutgoingTx: null,
      supplierTransferRecord: null,
      supplierObj: null,
      detectedAccountKind: isInsta ? 'instapay' : 'drawerCash',
      detectedAccountId: isInsta ? (explicitId || fallbackInstaId) : null,
      needsRefundAccountPicker: Boolean(isInsta && !explicitId && instapayAccounts.length > 1),
      refundSummary: isInsta
        ? `سيتم استرداد ${formatCurrency(refundAmount)} إلى حساب إنستاباي`
        : `سيتم استرداد ${formatCurrency(refundAmount)} إلى كاش الدرج`
    };
  }

  // 3. Shop balances source (or legacy outgoing-matched shop vodafone transfer)
  const linkedOut = findLinkedShopOutgoingTx(tx, transactions);
  if (tx.rechargeSource === 'shop_balances' || linkedOut) {
    const ch = tx.sourceChannel || (linkedOut ? 'vodafone_cash' : 'vodafone_cash');
    const notesStr = String(tx.notes || '');

    if (ch === 'vodafone_cash') {
      const explicitId = tx.sourceShopWalletId || linkedOut?.walletId || null;
      const noteMatched = !explicitId
        ? shopWallets.find(w => w.label && notesStr.includes(w.label))?.id || null
        : null;
      const chosenId = explicitId || noteMatched || shopWallets[0]?.id || null;
      const matchedWallet = shopWallets.find(w => w.id === chosenId);

      return {
        sourceType: 'shop_balances',
        sourceChannel: 'vodafone_cash',
        label: `أرصدة المحل • فودافون كاش${matchedWallet ? ` (${matchedWallet.label || matchedWallet.phoneNumber})` : ''}`,
        refundAmount: rawAmt,
        linkedShopOutgoingTx: linkedOut,
        supplierTransferRecord: null,
        supplierObj: null,
        detectedAccountKind: 'shopWallet',
        detectedAccountId: chosenId,
        needsRefundAccountPicker: Boolean(!explicitId && !noteMatched && shopWallets.length > 1),
        refundSummary: `سيتم إرجاع ${formatCurrency(rawAmt)} إلى خط المحل${matchedWallet ? ` (${matchedWallet.label || matchedWallet.phoneNumber})` : ''} وحذف قيد الخروج المرتبط`
      };
    }

    if (ch === 'instapay') {
      const explicitId = tx.sourceInstapayAccountId || null;
      const noteMatched = !explicitId
        ? instapayAccounts.find(a => a.accountName && notesStr.includes(a.accountName))?.id || null
        : null;
      const chosenId = explicitId || noteMatched || instapayAccounts.find(a => a.isDefault)?.id || instapayAccounts[0]?.id || null;
      const matchedAcc = instapayAccounts.find(a => a.id === chosenId);

      return {
        sourceType: 'shop_balances',
        sourceChannel: 'instapay',
        label: `أرصدة المحل • إنستاباي${matchedAcc ? ` (${matchedAcc.accountName})` : ''}`,
        refundAmount: rawAmt,
        linkedShopOutgoingTx: null,
        supplierTransferRecord: null,
        supplierObj: null,
        detectedAccountKind: 'instapay',
        detectedAccountId: chosenId,
        needsRefundAccountPicker: Boolean(!explicitId && !noteMatched && instapayAccounts.length > 1),
        refundSummary: `سيتم إرجاع ${formatCurrency(rawAmt)} إلى حساب إنستاباي${matchedAcc ? ` (${matchedAcc.accountName})` : ''}`
      };
    }

    // fawry / obay / opay / masary
    const providerCandidates = instantBalanceAccounts.filter(
      a => a.numberType === 'master' && (a.provider === ch || (ch === 'obay' && a.provider === 'opay') || (ch === 'opay' && a.provider === 'obay'))
    );
    const explicitId = tx.sourceInstantBalanceAccountId || null;
    const noteMatched = !explicitId
      ? providerCandidates.find(a => (a.label && notesStr.includes(a.label)) || (a.phoneNumber && notesStr.includes(a.phoneNumber)))?.id || null
      : null;
    const chosenId = explicitId || noteMatched || providerCandidates[0]?.id || null;
    const matchedAcc = instantBalanceAccounts.find(a => a.id === chosenId);

    return {
      sourceType: 'shop_balances',
      sourceChannel: ch,
      label: `أرصدة المحل • ${getPaymentMethodLabel(ch)}${matchedAcc ? ` (${matchedAcc.label || matchedAcc.phoneNumber})` : ''}`,
      refundAmount: rawAmt,
      linkedShopOutgoingTx: null,
      supplierTransferRecord: null,
      supplierObj: null,
      detectedAccountKind: 'instantBalance',
      detectedAccountId: chosenId,
      needsRefundAccountPicker: Boolean(!explicitId && !noteMatched && providerCandidates.length > 1),
      refundSummary: `سيتم إرجاع ${formatCurrency(rawAmt)} إلى حساب ${getPaymentMethodLabel(ch)}${matchedAcc ? ` (${matchedAcc.label || matchedAcc.phoneNumber})` : ''}`
    };
  }

  // 4. Plain / legacy client recharge without source balance deduction
  return {
    sourceType: 'legacy_client',
    label: 'شحن مباشر للعميل (غير مخصوم من مصدر)',
    refundAmount: 0,
    linkedShopOutgoingTx: null,
    supplierTransferRecord: null,
    supplierObj: null,
    detectedAccountKind: null,
    detectedAccountId: null,
    needsRefundAccountPicker: false,
    refundSummary: 'لم يُخصم هذا الشحن من رصيد المحل أو المورد سابقاً — سيتم ربطه مباشرة بالمسار الجديد'
  };
}

function parseTransferTimestamp(transferId) {
  if (typeof transferId !== 'string' || !transferId.startsWith('str-')) return NaN;
  const parsed = Number(transferId.slice(4));
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Resolves a human-readable reroute audit label if a recharge or archive record has been rerouted,
 * including backward-compatible recovery for earlier reroutes via `treasury.history`.
 */
export function getRerouteAuditText(record, context = {}) {
  if (!record) return null;
  if (record.rerouteNote) return record.rerouteNote;
  if (record.reroutedFromLabel && record.reroutedToLabel) {
    return `تم تحويل مسار الشحنة من (${record.reroutedFromLabel}) إلى (${record.reroutedToLabel})`;
  }

  const linkedTx =
    context.linkedTx ||
    (record.transactionId && context.transactionsById?.get(record.transactionId)) ||
    (Array.isArray(context.transactions)
      ? context.transactions.find((t) => t.type === 'recharge' && !t.isShopWallet && doesArchiveMatchTx(record, t))
      : null) ||
    null;
  if (linkedTx) {
    if (linkedTx.rerouteNote) return linkedTx.rerouteNote;
    if (linkedTx.reroutedFromLabel && linkedTx.reroutedToLabel) {
      return `تم تحويل مسار الشحنة من (${linkedTx.reroutedFromLabel}) إلى (${linkedTx.reroutedToLabel})`;
    }
  }

  const treasuryHistory = context.treasuryHistory;
  if (!Array.isArray(treasuryHistory) || treasuryHistory.length === 0) return null;

  const isRecharge =
    record.type === 'recharge' ||
    record.type === 'limit_reset' ||
    record.operationCategory === 'recharge' ||
    String(record.cycleType || '').includes('شحن');
  if (!isRecharge) return null;

  const cName = String(
    record.customerName || record.clientName || context.clientName || ''
  ).trim();
  const rawAmt =
    Number(
      record.rawAmount ??
        record.rawRechargeAmount ??
        record.rechargeAmount ??
        record.amount
    ) || 0;
  const supTransferMs = parseTransferTimestamp(
    record.supplierTransferId || linkedTx?.supplierTransferId
  );
  const recordMs = record.date ? new Date(record.date).getTime() : NaN;

  const matchingMovs = treasuryHistory.filter((mov) => {
    if (!mov) return false;
    const notes = String(mov.notes || '');
    const isRerouteMov =
      String(mov.id || '').includes('-reroute-') || notes.startsWith('تعديل مسار شحن');
    if (!isRerouteMov) return false;
    if (cName && !notes.includes(`(${cName})`)) return false;

    const movMs = mov.date ? new Date(mov.date).getTime() : NaN;
    if (!Number.isNaN(supTransferMs) && !Number.isNaN(movMs)) {
      if (Math.abs(movMs - supTransferMs) <= 60000) return true;
    }

    const movAmt = Number(mov.amount) || 0;
    const amtMatch = rawAmt > 0 && movAmt > 0 && Math.abs(movAmt - rawAmt) < 0.01;
    const timeOrderOk =
      Number.isNaN(recordMs) || Number.isNaN(movMs) || movMs >= recordMs - 10000;
    return amtMatch && timeOrderOk;
  });

  if (matchingMovs.length === 0) return null;

  const revMov = matchingMovs.find((m) =>
    ['shop_recharge_reversal', 'supplier_payment_reversal', 'unregistered_client_reversal'].includes(
      m.type
    )
  );
  const fwdMov = matchingMovs.find((m) =>
    ['shop_recharge_out', 'unregistered_client_payout'].includes(m.type)
  );

  let fromLabel = '';
  if (revMov?.notes) {
    const shopRevMatch = revMov.notes.match(/استرداد إلى \((.+)\)$/);
    const supRevMatch = revMov.notes.match(/استرداد سداد المورد \((.+)\)$/);
    if (shopRevMatch) {
      fromLabel = shopRevMatch[1];
    } else if (supRevMatch) {
      fromLabel = `مورد: ${supRevMatch[1]}`;
    } else if (revMov.type === 'unregistered_client_reversal') {
      fromLabel = 'عميل غير مسجل';
    }
  }

  let toLabel = '';
  const effSupplierName = record.supplierName || linkedTx?.supplierName || '';
  const effRechargeSource = record.rechargeSource || linkedTx?.rechargeSource || '';
  if (effSupplierName || effRechargeSource === 'supplier') {
    toLabel = `مورد: ${effSupplierName || 'مورد'}`;
  } else if (effRechargeSource === 'shop_balances' || fwdMov?.type === 'shop_recharge_out') {
    const fwdShopMatch = fwdMov?.notes?.match(/← من أرصدة المحل \((.+)\)$/);
    toLabel = fwdShopMatch ? `أرصدة المحل • ${fwdShopMatch[1]}` : 'أرصدة المحل';
  } else if (
    effRechargeSource === 'unregistered_client' ||
    fwdMov?.type === 'unregistered_client_payout'
  ) {
    const phone = record.unregisteredPhone || linkedTx?.unregisteredPhone;
    toLabel = `عميل غير مسجل${phone ? ` (${phone})` : ''}`;
  } else if (revMov && Array.isArray(context.suppliers) && context.suppliers.length > 0) {
    const revMs = revMov.date ? new Date(revMov.date).getTime() : NaN;
    if (!Number.isNaN(revMs)) {
      for (const sup of context.suppliers) {
        const matchedTr = (sup.transfers || []).find((tr) => {
          const trMs = parseTransferTimestamp(tr.id);
          if (Number.isNaN(trMs) || Math.abs(trMs - revMs) > 60000) return false;
          if (cName && tr.clientName && String(tr.clientName).trim() !== cName) return false;
          return true;
        });
        if (matchedTr) {
          toLabel = `مورد: ${sup.name || 'مورد'}`;
          break;
        }
      }
    }
  }

  if (fromLabel && toLabel) {
    return `تم تحويل مسار الشحنة من (${fromLabel}) إلى (${toLabel})`;
  }
  if (fromLabel) {
    return `تم تحويل مسار الشحنة من (${fromLabel})`;
  }
  if (toLabel && fwdMov) {
    return `تم تحويل مسار الشحنة إلى (${toLabel})`;
  }
  return null;
}

export function formatCompactRerouteLabel(rawLabel) {
  const trimmed = String(rawLabel || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('أرصدة المحل') || trimmed === 'المحل') {
    return 'المحل';
  }
  if (trimmed.startsWith('مورد:') || /^مورد\s+/.test(trimmed)) {
    const supName = trimmed.replace(/^مورد[:\s]+/, '').trim();
    return supName ? `المورد ${supName}` : 'المورد';
  }
  if (trimmed.startsWith('عميل غير مسجل')) {
    return 'عميل غير مسجل';
  }
  if (trimmed.startsWith('شحن مباشر')) {
    return 'شحن مباشر';
  }
  return trimmed;
}

export function formatCompactRerouteText(fullText) {
  if (!fullText) return '';
  const str = String(fullText).trim();
  const bothMatch = str.match(/^تم تحويل مسار الشحنة من \((.+)\) إلى \((.+)\)$/);
  if (bothMatch) {
    return `تحويل مسار: من ${formatCompactRerouteLabel(bothMatch[1])} إلى ${formatCompactRerouteLabel(bothMatch[2])}`;
  }
  const fromMatch = str.match(/^تم تحويل مسار الشحنة من \((.+)\)$/);
  if (fromMatch) {
    return `تحويل مسار: من ${formatCompactRerouteLabel(fromMatch[1])}`;
  }
  const toMatch = str.match(/^تم تحويل مسار الشحنة إلى \((.+)\)$/);
  if (toMatch) {
    return `تحويل مسار: إلى ${formatCompactRerouteLabel(toMatch[1])}`;
  }
  return str;
}

function doesArchiveMatchTx(arch, targetTx) {
  if (!arch || !targetTx) return false;
  const isDirectMatch =
    arch.transactionId === targetTx.id ||
    arch.id === targetTx.id ||
    arch.id === `tx_${targetTx.id}`;
  if (isDirectMatch) return true;

  const isSameClientRecharge =
    !arch.transactionId &&
    arch.clientId === (targetTx.clientId || targetTx.customerId) &&
    (arch.operationCategory === 'recharge' || arch.cycleType?.includes('شحن'));
  if (!isSameClientRecharge) return false;
  if (arch.date === targetTx.date) return true;

  const origClientAmt = Number(targetTx.amount) || 0;
  const origRawAmt =
    targetTx.rawAmount != null && Number(targetTx.rawAmount) > 0
      ? Number(targetTx.rawAmount)
      : origClientAmt;
  const origTime = targetTx.date ? new Date(targetTx.date).getTime() : NaN;
  const archTime = arch.date ? new Date(arch.date).getTime() : NaN;
  const origWalletPhone = String(targetTx.walletPhone || '').trim();
  const archWalletPhone = String(arch.walletPhone || '').trim();
  const walletMatches =
    !origWalletPhone || !archWalletPhone || origWalletPhone === archWalletPhone;
  const amountMatches =
    Number(arch.rechargeAmount) === origClientAmt ||
    Number(arch.rechargeAmount) === origRawAmt ||
    (Number(arch.rawRechargeAmount) > 0 && Number(arch.rawRechargeAmount) === origRawAmt);

  return (
    !Number.isNaN(origTime) &&
    !Number.isNaN(archTime) &&
    Math.abs(archTime - origTime) <= 10000 &&
    walletMatches &&
    amountMatches
  );
}

/**
 * Updates matching records inside `clientArchives` whenever a client recharge is rerouted
 * so archived statements, supplier badges, notes, and amounts reflect the new funding path immediately.
 */
export function applyRerouteToClientArchives(clientArchives = [], originalTx, updatedTx) {
  if (!Array.isArray(clientArchives) || !originalTx || !updatedTx) return clientArchives;

  const newCycleType =
    updatedTx.rechargeSource === 'supplier'
      ? `شحن وتحويل من المورد (${updatedTx.supplierName || 'مورد'})`
      : updatedTx.rechargeSource === 'unregistered_client'
      ? 'شحن رصيد من عميل غير مسجل'
      : 'شحن رصيد للخط (من أرصدة المحل)';

  const nextClientAmt = Number(updatedTx.amount) || 0;
  const nextRawAmt =
    updatedTx.rawAmount != null && Number(updatedTx.rawAmount) > 0
      ? Number(updatedTx.rawAmount)
      : nextClientAmt;

  return clientArchives.map((arch) => {
    if (!doesArchiveMatchTx(arch, originalTx)) return arch;

    return {
      ...arch,
      transactionId: updatedTx.id,
      walletId: updatedTx.walletId ?? arch.walletId ?? null,
      walletPhone: updatedTx.walletPhone ?? arch.walletPhone ?? '',
      walletLabel: updatedTx.walletLabel ?? arch.walletLabel ?? '',
      cycleType: newCycleType,
      rechargeAmount: nextClientAmt,
      rawRechargeAmount: nextRawAmt,
      finalBalance:
        !arch.isClosedCycle && arch.operationCategory === 'recharge' && (Number(arch.amountPaid) || 0) === 0
          ? nextClientAmt
          : arch.finalBalance,
      supplierId: updatedTx.supplierId || null,
      supplierName: updatedTx.supplierName || null,
      supplierTransferId: updatedTx.supplierTransferId || null,
      supplierTransactionCode: updatedTx.supplierTransactionCode || null,
      rechargeSource: updatedTx.rechargeSource || null,
      sourceChannel: updatedTx.sourceChannel || null,
      unregisteredPhone: updatedTx.unregisteredPhone || null,
      reroutedFromLabel: updatedTx.reroutedFromLabel || arch.reroutedFromLabel || null,
      reroutedToLabel: updatedTx.reroutedToLabel || arch.reroutedToLabel || null,
      reroutedAt: updatedTx.reroutedAt || arch.reroutedAt || null,
      rerouteNote: updatedTx.rerouteNote || arch.rerouteNote || null,
      notes: updatedTx.notes || arch.notes
    };
  });
}

/**
 * Enriches an archived recharge row with linked live transaction attributes (supplier, reroute audit,
 * and close-matched transactionId) so archived rows stay consistent with reroutes.
 */
export function enrichArchiveRechargeRecord(
  arch,
  { transactions = [], transactionsById = null, suppliers = [], treasuryHistory = [], clientName = '' } = {}
) {
  if (!arch) return arch;
  const linkedTx =
    (arch.transactionId && transactionsById?.get(arch.transactionId)) ||
    transactions.find((t) => t.type === 'recharge' && !t.isShopWallet && doesArchiveMatchTx(arch, t)) ||
    null;

  const resolvedAudit = getRerouteAuditText(arch, {
    linkedTx,
    transactions,
    transactionsById,
    suppliers,
    treasuryHistory,
    clientName: arch.clientName || clientName
  });

  const nextSupplierName = arch.supplierName || linkedTx?.supplierName || null;
  const nextSupplierId = arch.supplierId || linkedTx?.supplierId || null;
  const nextRechargeSource = arch.rechargeSource || linkedTx?.rechargeSource || null;
  const nextClientAmt = linkedTx ? Number(linkedTx.amount) || 0 : Number(arch.rechargeAmount) || 0;
  const nextRawAmt = linkedTx
    ? (linkedTx.rawAmount != null && Number(linkedTx.rawAmount) > 0 ? Number(linkedTx.rawAmount) : nextClientAmt)
    : Number(arch.rawRechargeAmount) || 0;
  const nextCycleType = linkedTx
    ? (linkedTx.supplierName
        ? `شحن وتحويل من المورد (${linkedTx.supplierName})`
        : linkedTx.rechargeSource === 'unregistered_client'
        ? 'شحن رصيد من عميل غير مسجل'
        : arch.cycleType)
    : arch.cycleType;

  return {
    ...arch,
    ...(linkedTx?.id && !arch.transactionId ? { transactionId: linkedTx.id } : {}),
    ...(nextCycleType ? { cycleType: nextCycleType } : {}),
    ...(linkedTx && nextClientAmt > 0 ? { rechargeAmount: nextClientAmt } : {}),
    ...(linkedTx && nextRawAmt > 0 ? { rawRechargeAmount: nextRawAmt } : {}),
    ...(linkedTx && !arch.isClosedCycle && arch.operationCategory === 'recharge' && (Number(arch.amountPaid) || 0) === 0 && nextClientAmt > 0
      ? { finalBalance: nextClientAmt }
      : {}),
    ...(nextSupplierId ? { supplierId: nextSupplierId } : {}),
    ...(nextSupplierName ? { supplierName: nextSupplierName } : {}),
    ...(nextRechargeSource ? { rechargeSource: nextRechargeSource } : {}),
    ...(resolvedAudit && !arch.rerouteNote ? { rerouteNote: resolvedAudit } : {})
  };
}

/**
 * Removes matching records inside `clientArchives` when a client recharge operation is cancelled.
 */
export function removeRechargeFromClientArchives(clientArchives = [], targetTx) {
  if (!Array.isArray(clientArchives) || !targetTx) return clientArchives;
  return clientArchives.filter((arch) => !doesArchiveMatchTx(arch, targetTx));
}
