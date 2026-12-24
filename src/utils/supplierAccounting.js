import {
  formatCurrency,
  formatNumber,
  formatTimeArabic,
  formatBusinessDayArabic,
  getTodayString,
  getLocalDateString,
  getPaymentMethodLabel
} from './formatters.js';

/**
 * Computes normalized supplier accounts combining registered suppliers (transfers & payments)
 * with linked purchase invoices (deduplicating `cash_liquidity` transfers via `purchaseId`).
 */
export function computeSupplierAccounts({
  suppliers = [],
  purchases = [],
  timeRange = 'all',
  todayKey = '',
  currentMonthKey = ''
} = {}) {
  const validPurchases = (purchases || []).filter(
    p => p && p.type !== 'general_expense' && !p.clientId && p.liquiditySourceType !== 'registered_client'
  );
  const allPurchaseIds = new Set(validPurchases.map(p => p.id).filter(Boolean));
  const purchasesBySupplierId = new Map();
  const purchasesBySupplierName = new Map();

  for (const p of validPurchases) {
    if (p.supplierId) {
      if (!purchasesBySupplierId.has(p.supplierId)) purchasesBySupplierId.set(p.supplierId, []);
      purchasesBySupplierId.get(p.supplierId).push(p);
    }
    const nameKey = (p.supplierName || '').trim().toLowerCase();
    if (nameKey) {
      if (!purchasesBySupplierName.has(nameKey)) purchasesBySupplierName.set(nameKey, []);
      purchasesBySupplierName.get(nameKey).push(p);
    }
  }

  const buildAccount = (sup, matchedPurchases = []) => {
    const rawTransfers = sup.transfers || [];
    const transfers = rawTransfers.filter(tr => !(tr.purchaseId && allPurchaseIds.has(tr.purchaseId)));
    const payments = sup.payments || [];
    const effectiveTodayKey = (sup.dailyShift?.isActive && sup.dailyShift?.businessDate)
      ? sup.dailyShift.businessDate
      : todayKey;

    const matchAccountRange = (dateStr, fallbackDateOnly = '') => {
      const dk = fallbackDateOnly || (dateStr ? getLocalDateString(dateStr) : '');
      if (timeRange === 'today') return dk === effectiveTodayKey;
      if (timeRange === 'month') return dk.slice(0, 7) === currentMonthKey;
      return true;
    };

    const operationsList = [];
    const paymentRecordsList = [];

    let allOwed = 0;
    let allPaid = 0;
    let periodOwed = 0;
    let periodPaid = 0;

    // 1. Non-purchase transfers from supplier (client transfers & free charges)
    for (const tr of transfers) {
      const amt = Number(tr.amount) || 0;
      const dStr = tr.date || tr.createdAt || '';
      const dOnly = tr.shiftBusinessDate || tr.dateOnly || (dStr ? getLocalDateString(dStr) : '');
      allOwed += amt;
      if (matchAccountRange(dStr, dOnly)) periodOwed += amt;

      operationsList.push({
        id: tr.id,
        kind: 'transfer',
        supplierId: sup.id,
        label: tr.recipientName ? `تحويل للعميل (${tr.recipientName})` : 'تحويل رصيد من المورد',
        recipientPhone: tr.recipientPhone || '',
        amount: amt,
        rawAmount: Number(tr.rawAmount ?? amt) || amt,
        code: tr.transactionCode || '',
        notes: tr.notes || '',
        date: dStr,
        dateOnly: dOnly,
        shiftBusinessDate: tr.shiftBusinessDate || null,
        time: tr.time || (dStr ? formatTimeArabic(dStr) : '')
      });

      if (tr.paymentStatus === 'paid' || tr.paymentStatus === 'partial') {
        const immAmt = tr.supplierPaidAmount != null
          ? Number(tr.supplierPaidAmount)
          : (tr.paymentStatus === 'paid' ? amt : 0);
        if (immAmt > 0) {
          allPaid += immAmt;
          if (matchAccountRange(dStr, dOnly)) periodPaid += immAmt;
          paymentRecordsList.push({
            id: `${tr.id}-imm`,
            kind: 'immediate_transfer_pay',
            isDebtorCollection: false,
            amount: immAmt,
            paymentMethod: tr.supplierPayMethod || 'cash',
            notes: `سداد فوري عند الشحن (${tr.recipientName || 'عميل'})`,
            date: dStr,
            dateOnly: dOnly,
            shiftBusinessDate: tr.shiftBusinessDate || null,
            time: tr.time || (dStr ? formatTimeArabic(dStr) : '')
          });
        }
      }
    }

    // 2. Purchases invoices linked to this supplier
    for (const inv of matchedPurchases) {
      const tot = Number(inv.totalAmount) || 0;
      const paid = Number(inv.paidAmount) || 0;
      const dStr = inv.date || '';
      const dOnly = inv.shiftBusinessDate || inv.dateOnly || (dStr ? getLocalDateString(dStr) : '');
      allOwed += tot;
      allPaid += paid;
      if (matchAccountRange(dStr, dOnly)) {
        periodOwed += tot;
        periodPaid += paid;
      }

      operationsList.push({
        id: inv.id,
        kind: 'purchase',
        label: inv.type === 'cash_liquidity'
          ? `تغذية كاش (${inv.invoiceNumber || 'فاتورة'})`
          : inv.type === 'instant_liquidity'
          ? `تغذية فوري/أوباي/مصاري (${inv.invoiceNumber || 'فاتورة'})`
          : inv.type === 'instapay_liquidity'
          ? `تغذية إنستاباي (${inv.invoiceNumber || 'فاتورة'})`
          : `فاتورة مشتريات (${inv.invoiceNumber || 'بضاعة'})`,
        recipientPhone: inv.targetWalletPhone || '',
        amount: tot,
        rawAmount: tot,
        code: inv.invoiceNumber || '',
        notes: inv.notes || '',
        date: dStr,
        dateOnly: dOnly,
        shiftBusinessDate: inv.shiftBusinessDate || null,
        time: dStr ? formatTimeArabic(dStr) : ''
      });

      if (paid > 0) {
        paymentRecordsList.push({
          id: `${inv.id}-paid`,
          kind: 'invoice_payment',
          isDebtorCollection: false,
          amount: paid,
          paymentMethod: inv.paymentMethod || 'cash',
          notes: `سداد من فاتورة (${inv.invoiceNumber || 'مشتريات'})`,
          date: dStr,
          dateOnly: dOnly,
          shiftBusinessDate: inv.shiftBusinessDate || null,
          time: dStr ? formatTimeArabic(dStr) : ''
        });
      }
    }

    // 3. Explicit supplier payments & debtor collections
    for (const pm of payments) {
      const amt = Number(pm.amount) || 0;
      const netContribution = pm.isDebtorCollection ? -amt : amt;
      const dStr = pm.date || '';
      const dOnly = pm.shiftBusinessDate || pm.dateOnly || (dStr ? getLocalDateString(dStr) : '');
      allPaid += netContribution;
      if (matchAccountRange(dStr, dOnly)) periodPaid += netContribution;

      paymentRecordsList.push({
        id: pm.id,
        kind: 'payment',
        supplierId: sup.id,
        isDebtorCollection: Boolean(pm.isDebtorCollection),
        amount: amt,
        paymentMethod: pm.paymentMethod || 'cash',
        notes: pm.notes || (pm.isDebtorCollection ? 'تحصيل من المورد' : 'سداد دفعة للمورد'),
        date: dStr,
        dateOnly: dOnly,
        shiftBusinessDate: pm.shiftBusinessDate || null,
        time: pm.time || (dStr ? formatTimeArabic(dStr) : '')
      });
    }

    const overallNet = Number((allOwed - allPaid).toFixed(2));
    const effectiveType = overallNet > 0 ? 'دائن' : overallNet < 0 ? 'مدين' : 'عادي';
    const remainingCreditor = overallNet > 0 ? overallNet : 0;
    const debtorBalance = overallNet < 0 ? Math.abs(overallNet) : 0;

    // Combined timeline for statement & archive
    const events = [
      ...operationsList.map(op => ({
        ...op,
        isCreditIncrease: true,
        sortTime: new Date(op.date || 0).getTime() || 0
      })),
      ...paymentRecordsList.map(pm => ({
        ...pm,
        label: pm.isDebtorCollection ? 'تحصيل من المورد (مدين)' : `سداد للمورد (${getPaymentMethodLabel(pm.paymentMethod)})`,
        isCreditIncrease: Boolean(pm.isDebtorCollection),
        sortTime: new Date(pm.date || 0).getTime() || 0
      }))
    ].sort((a, b) => a.sortTime - b.sortTime);

    let running = 0;
    const chronologicalSteps = events.map((ev, idx) => {
      running = Number((running + (ev.isCreditIncrease ? ev.amount : -ev.amount)).toFixed(2));
      return {
        ...ev,
        stepNumber: idx + 1,
        balanceAfter: running
      };
    });

    const latestEvent = events.length > 0 ? events[events.length - 1] : null;
    const periodOps = operationsList.filter(o => matchAccountRange(o.date, o.dateOnly));
    const periodPays = paymentRecordsList.filter(p => matchAccountRange(p.date, p.dateOnly));

    return {
      supplier: sup,
      isInvoiceOnly: Boolean(sup.isInvoiceOnly),
      currentDayKey: effectiveTodayKey,
      effectiveType,
      allOwed: Number(allOwed.toFixed(2)),
      allPaid: Number(allPaid.toFixed(2)),
      periodOwed: Number(periodOwed.toFixed(2)),
      periodPaid: Number(periodPaid.toFixed(2)),
      netBalance: overallNet,
      remainingCreditor,
      debtorBalance,
      operationsCount: periodOps.length,
      paymentsCount: periodPays.length,
      allOperationsCount: operationsList.length,
      allPaymentsCount: paymentRecordsList.length,
      operations: operationsList.slice().sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()),
      payments: paymentRecordsList.slice().sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime()),
      chronologicalSteps,
      latestDate: latestEvent?.date || sup.createdAt || '',
      openPurchases: matchedPurchases.filter(p => (Number(p.remainingAmount) || 0) > 0)
    };
  };

  const handledPurchaseIds = new Set();
  const handledNameKeys = new Set();
  const accounts = [];

  for (const sup of (suppliers || [])) {
    const nameKey = (sup.name || '').trim().toLowerCase();
    if (nameKey) handledNameKeys.add(nameKey);
    const seenInv = new Set();
    const matched = [];
    [...(purchasesBySupplierId.get(sup.id) || []), ...(nameKey ? (purchasesBySupplierName.get(nameKey) || []) : [])].forEach(p => {
      if (seenInv.has(p.id)) return;
      if (p.supplierId && p.supplierId !== sup.id) return;
      seenInv.add(p.id);
      matched.push(p);
      handledPurchaseIds.add(p.id);
    });
    accounts.push(buildAccount(sup, matched));
  }

  for (const [nameKey, invList] of purchasesBySupplierName.entries()) {
    const remainingInvs = invList.filter(inv => !handledPurchaseIds.has(inv.id));
    if (remainingInvs.length === 0) continue;
    const latestInv = remainingInvs[0];
    const syntheticSup = {
      id: `inv-sup-${nameKey}`,
      name: latestInv?.supplierName || 'مورد',
      phone: remainingInvs.find(i => i.supplierPhone)?.supplierPhone || '',
      whatsappPhone: remainingInvs.find(i => i.supplierPhone)?.supplierPhone || '',
      notes: 'مورد من فواتير المشتريات',
      transfers: [],
      payments: [],
      isInvoiceOnly: true,
      createdAt: latestInv?.date || ''
    };
    accounts.push(buildAccount(syntheticSup, remainingInvs));
  }

  return accounts;
}

/**
 * Computes global supplier payable totals consistently across the entire app
 * without double-counting `cash_liquidity` purchase invoices linked to `transfers`.
 */
export function computeTotalSupplierDebt(suppliers = [], purchases = []) {
  const accounts = computeSupplierAccounts({ suppliers, purchases });
  const rawPurchaseRem = Number(
    (purchases || [])
      .filter(p => p && !p.clientId && p.liquiditySourceType !== 'registered_client')
      .reduce((sum, p) => sum + Math.max(0, Number(p?.remainingAmount) || 0), 0)
      .toFixed(2)
  );
  const total = Number(
    accounts.reduce((sum, acc) => sum + Math.max(0, Number(acc.remainingCreditor) || 0), 0).toFixed(2)
  );
  return {
    purchaseSupplierDebt: rawPurchaseRem,
    transferSupplierDebt: Math.max(0, Number((total - rawPurchaseRem).toFixed(2))),
    totalSupplierDebt: total
  };
}

/**
 * Builds a unified descending feed of incoming transfers from suppliers
 * (both direct supplier-to-client/shop transfers and purchase-linked liquidity transfers).
 */
export function buildSupplierTransfersFeed(suppliers = []) {
  const feed = [];
  for (const sup of (suppliers || [])) {
    for (const tr of (sup.transfers || [])) {
      feed.push({
        ...tr,
        supplierId: tr.supplierId || sup.id,
        supplierName: tr.supplierName || sup.name,
        supplierPhone: sup.whatsappPhone || sup.phone || ''
      });
    }
  }
  return feed.sort((a, b) => {
    const tb = new Date(b.date || b.createdAt || 0).getTime() || 0;
    const ta = new Date(a.date || a.createdAt || 0).getTime() || 0;
    return tb - ta;
  });
}

/**
 * Generates a polite Arabic WhatsApp statement for a supplier, breaking down
 * multi-day payable balances cleanly (FIFO settlement across business days)
 * when dues span prior day(s) and today.
 */
export function buildSupplierWhatsAppStatement(account, currentDayKey = null) {
  const supName = account?.supplier?.name || account?.name || '';
  const netBalance = Number(account?.netBalance) || 0;
  const remainingCreditor = account?.remainingCreditor != null ? Number(account.remainingCreditor) : Math.max(0, netBalance);
  const debtorBalance = account?.debtorBalance != null ? Number(account.debtorBalance) : (netBalance < 0 ? Math.abs(netBalance) : 0);
  const allOwed = Number(account?.allOwed ?? account?.totalTransferred ?? 0) || 0;
  const allPaid = Number(account?.allPaid ?? account?.totalPaid ?? 0) || 0;
  const ops = account?.operations || account?.transfers || [];
  const todayKey = currentDayKey || account?.currentDayKey || getLocalDateString(new Date());

  if (remainingCreditor > 0.009 && ops.length > 0) {
    const dayMap = new Map();
    for (const op of ops) {
      const dk = op.shiftBusinessDate || op.dateOnly || getLocalDateString(op.date || op.createdAt);
      if (!dayMap.has(dk)) dayMap.set(dk, { dayKey: dk, grossDue: 0, count: 0 });
      const b = dayMap.get(dk);
      b.grossDue = Number((b.grossDue + (Number(op.amount) || 0)).toFixed(2));
      b.count += 1;
    }

    const sortedDays = Array.from(dayMap.values()).sort((a, b) => a.dayKey.localeCompare(b.dayKey));
    const totalGross = sortedDays.reduce((s, d) => s + d.grossDue, 0);
    let toAllocate = Math.max(0, Number((totalGross - remainingCreditor).toFixed(2)));

    const unpaidDays = sortedDays
      .map((d) => {
        const paidApplied = Number(Math.min(d.grossDue, toAllocate).toFixed(2));
        toAllocate = Math.max(0, Number((toAllocate - paidApplied).toFixed(2)));
        const remaining = Math.max(0, Number((d.grossDue - paidApplied).toFixed(2)));
        return {
          ...d,
          dayLabel: formatBusinessDayArabic(d.dayKey),
          paidApplied,
          remaining
        };
      })
      .filter((d) => d.remaining > 0.009);

    const prevDays = unpaidDays.filter((d) => d.dayKey < todayKey);
    const todayItem = unpaidDays.find((d) => d.dayKey === todayKey) || null;
    const futureDays = unpaidDays.filter((d) => d.dayKey > todayKey);

    if (prevDays.length > 0) {
      const lines = [];
      for (const prev of prevDays) {
        if (prev.paidApplied > 0.009) {
          lines.push(
            `• متبقي لحضرتكم من يوم (${prev.dayLabel}): ${formatCurrency(prev.remaining)} (من أصل ${formatCurrency(prev.grossDue)} — تم سداد ${formatCurrency(prev.paidApplied)})`
          );
        } else {
          lines.push(`• مستحق لحضرتكم من يوم (${prev.dayLabel}): ${formatCurrency(prev.remaining)} (${prev.count} عملية)`);
        }
      }
      if (todayItem) {
        if (todayItem.paidApplied > 0.009) {
          lines.push(
            `• ومستحق اليوم (${todayItem.dayLabel}): ${formatCurrency(todayItem.remaining)} (من أصل ${formatCurrency(todayItem.grossDue)} — تم سداد ${formatCurrency(todayItem.paidApplied)})`
          );
        } else {
          lines.push(`• ومستحق اليوم (${todayItem.dayLabel}): ${formatCurrency(todayItem.remaining)} (${todayItem.count} عملية)`);
        }
      }
      for (const fut of futureDays) {
        lines.push(`• بتاريخ (${fut.dayLabel}): ${formatCurrency(fut.remaining)} (${fut.count} عملية)`);
      }

      return `السلام عليكم ورحمة الله وبركاته،
كشف حساب مورد - محلات الأعصر
المورد: ${supName}
-----------------------------
${lines.join('\n')}
-----------------------------
إجمالي المستحق لحضرتكم الآن: ${formatCurrency(remainingCreditor)}
-----------------------------
شاكرين لحضرتكم، نسعد بالتعاون الدائم معكم.`;
    }
  }

  const statusLine =
    remainingCreditor > 0.009
      ? `المتبقي المستحق لحضرتكم (دائن): ${formatNumber(remainingCreditor)} ج.م`
      : debtorBalance > 0.009
      ? `الرصيد المتبقي لصالح المحل (مدين): ${formatNumber(debtorBalance)} ج.م`
      : 'الحساب خالص تماماً (0 ج.م)';

  return `السلام عليكم ورحمة الله،
كشف حساب مورد - محلات الأعصر:
المورد: ${supName}
-----------------------------
إجمالي التوريدات والتحويلات: ${formatNumber(allOwed)} ج.م
إجمالي المدفوعات المسددة: ${formatNumber(allPaid)} ج.م
${statusLine}
-----------------------------
شاكرين لحضرتكم، نسعد بالتعاون الدائم معكم.`;
}

/**
 * Builds shift-closing summary metrics and confirmation message for a supplier's open daily shift.
 */
export function buildSupplierDailyShiftCloseSummary(accountItem) {
  const sup = accountItem?.supplier || accountItem || {};
  const activeShift = sup.dailyShift?.isActive ? sup.dailyShift : null;
  if (!activeShift) return null;

  const dayKey = activeShift.businessDate || getTodayString();
  const activeShiftId = activeShift.shiftId || null;
  const startedTs = activeShift.startedAt ? new Date(activeShift.startedAt).getTime() : NaN;
  const operations = accountItem?.operations || [];
  const payments = accountItem?.payments || [];

  const matchesActiveShift = (rec) => {
    if (!rec) return false;
    if (activeShiftId && rec.shiftId) {
      return rec.shiftId === activeShiftId;
    }
    if (activeShiftId && !rec.shiftId && !Number.isNaN(startedTs)) {
      const recTs = new Date(rec.date || rec.createdAt || 0).getTime();
      return !Number.isNaN(recTs) && recTs >= startedTs - 1000;
    }
    return (rec.shiftBusinessDate || rec.dateOnly) === dayKey;
  };

  const dayOps = operations.filter(matchesActiveShift);
  const dayPays = payments.filter(
    p => !p.isDebtorCollection && matchesActiveShift(p)
  );

  const dayOperationsCount = dayOps.length;
  const dayOperationsAmount = dayOps.reduce((sum, op) => sum + (Number(op.amount) || 0), 0);
  const dayPaymentsAmount =
    dayOps.reduce((sum, op) => sum + (Number(op.immediatePaid) || 0), 0) +
    dayPays.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const netBalance = Number(accountItem?.netBalance) || 0;
  const remainingCreditor = Math.max(0, netBalance);
  const debtorBalance = netBalance < 0 ? Math.abs(netBalance) : 0;

  const confirmMessage = [
    `تقفيل يومية المورد "${sup.name || ''}" عن يوم (${activeShift.businessDateLabel || dayKey})؟`,
    `• عمليات اليوم: ${dayOperationsCount} عملية بإجمالي ${formatCurrency(dayOperationsAmount)}`,
    `• المسدد في اليومية: ${formatCurrency(dayPaymentsAmount)}`,
    remainingCreditor > 0
      ? `• المتبقي المستحق للمورد (دائن سيُرحّل): ${formatCurrency(remainingCreditor)}`
      : debtorBalance > 0
      ? `• الرصيد لصالح المحل عند المورد (مدين): ${formatCurrency(debtorBalance)}`
      : '• الحساب خالص (0 ج.م)'
  ].join('\n');

  return {
    activeShift,
    summary: {
      dayOperationsCount,
      dayOperationsAmount,
      dayPaymentsAmount,
      closingNetBalance: netBalance,
      closingRemainingCreditor: remainingCreditor,
      closingDebtorBalance: debtorBalance
    },
    confirmMessage
  };
}
