import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveClientLedgerSnapshot,
  reconcileCorruptedClientCycles,
  compareArchiveRecordsChronologically,
  findRecentMatchingClientPayment,
  findDuplicateClientPaymentTxIds,
  getArchiveRecordTimestamp,
  resolveArchiveRecordDisplayDate,
  applyClientRecordDatesShift
} from '../src/utils/purchaseClientCredit.js';
import { calculateClientCycleTotals } from '../src/utils/formatters.js';
import { resolveClientStatStripSummary } from '../src/utils/entityDetails.js';

describe('Client Active Ledger Resolution (Fawry/Instant Deferred Recharges & Excess Debt)', () => {
  it('marks client as مدين (never falsely خالص/عادي) after deferred 100+100 Fawry recharges post-settlement', () => {
    const settledAt = '2026-12-24T12:00:00.000Z';
    const client = {
      id: 'cli-qalaqqa',
      name: 'قلاققة',
      clientType: 'مدين',
      settledAt,
      excessDebt: 0,
      excessDebtDate: null,
      excessCredit: 0,
      excessCreditDate: null,
      commissionMode: 'deduct',
      commissionPercent: '0.995',
      wallets: [
        { id: 'w-orange', phoneNumber: '01232326598', walletType: 'vodafone_cash' },
        { id: 'w-vf', phoneNumber: '01010101010', walletType: 'vodafone_cash' },
        { id: 'w-fawry', phoneNumber: '235689', walletType: 'fawry' }
      ]
    };

    const transactions = [
      // Two new deferred 100 EGP Fawry transfers after settlement (created via addRecharge with tx-rc-<ms>-<rand> ID)
      {
        id: 'tx-rc-1798132800000-4821',
        walletId: 'w-fawry',
        customerId: 'cli-qalaqqa',
        clientId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 100,
        rawAmount: 100,
        hasPresetClientCommission: true,
        clientCommissionMode: 'none',
        paymentType: 'deferred',
        isSettled: false,
        date: '2026-12-24T18:38:00.000Z'
      },
      {
        id: 'tx-rc-1798132700000-1923',
        walletId: 'w-fawry',
        customerId: 'cli-qalaqqa',
        clientId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 100,
        rawAmount: 100,
        hasPresetClientCommission: true,
        clientCommissionMode: 'none',
        paymentType: 'deferred',
        isSettled: false,
        date: '2026-12-24T18:35:00.000Z'
      },
      // Legacy pre-settlement recharges & payment (even if isSettled flag was missing from an older sync)
      {
        id: 'tx-pay-old',
        clientId: 'cli-qalaqqa',
        customerId: 'cli-qalaqqa',
        type: 'client_payment',
        amount: 100000,
        isCreditorPayout: false,
        isSettled: false,
        date: '2026-12-24T04:00:00.000Z'
      },
      {
        id: 'tx-rc-old-2',
        walletId: 'w-vf',
        customerId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 6000,
        rawAmount: 6000,
        isSettled: false,
        date: '2026-12-16T10:00:00.000Z'
      },
      {
        id: 'tx-rc-old-1',
        walletId: 'w-orange',
        customerId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 5000,
        rawAmount: 5000,
        isSettled: false,
        date: '2026-12-04T10:00:00.000Z'
      }
    ];

    const ledger = resolveClientLedgerSnapshot(client, transactions, { defaultClientType: 'مدين' });
    expect(ledger.effectiveClientType).toBe('مدين');
    expect(ledger.isSettled).toBe(false);
    expect(ledger.remainingDebt).toBe(200);
    expect(ledger.creditAmount).toBe(0);
    expect(ledger.activeRecharges).toHaveLength(2);
    expect(ledger.activePayments).toHaveLength(0);
  });

  it('transitions excessDebt client to دائن on overpayment instead of clamping to خالص', () => {
    const client = {
      id: 'cli-excess',
      name: 'عميل زائد',
      clientType: 'مدين',
      excessDebt: 500,
      excessDebtDate: '2026-12-24T10:00:00.000Z',
      settledAt: '2026-12-24T10:00:00.000Z',
      commissionMode: 'none',
      commissionPercent: '1',
      wallets: [{ id: 'w-1', phoneNumber: '235689', walletType: 'fawry' }]
    };

    const transactions = [
      {
        id: 'tx-pay-over',
        clientId: 'cli-excess',
        type: 'client_payment',
        amount: 1200,
        isCreditorPayout: false,
        isSettled: false,
        date: '2026-12-24T12:00:00.000Z'
      },
      {
        id: 'tx-rc-1798132800000-1111',
        walletId: 'w-1',
        customerId: 'cli-excess',
        type: 'recharge',
        amount: 200,
        isSettled: false,
        date: '2026-12-24T11:00:00.000Z'
      }
    ];

    const ledger = resolveClientLedgerSnapshot(client, transactions, { defaultClientType: 'مدين' });
    expect(ledger.hasExcessDebt).toBe(true);
    expect(ledger.effectiveClientType).toBe('دائن');
    expect(ledger.isSettled).toBe(false);
    expect(ledger.remainingDebt).toBe(0);
    expect(ledger.creditAmount).toBe(500);

    const strip = resolveClientStatStripSummary({
      hasExcessDebt: ledger.hasExcessDebt,
      clientExcessDebt: ledger.excessDebt,
      baseAmount: ledger.excessDebt + ledger.postRechargesAmt,
      finalAmount: ledger.excessDebt + ledger.postRechargesAmt,
      paidAmount: ledger.paidNet,
      remainingDebt: ledger.remainingDebt,
      creditExcess: ledger.creditAmount,
      isSettled: ledger.isSettled,
      effectiveClientType: ledger.effectiveClientType
    });
    expect(strip.isSettled).toBe(false);
    expect(strip.creditExcess).toBe(500);
    expect(strip.requiredAmount).toBe(0);
  });

  it('includes active assigned_debt transactions for standard clients without excessDebt', () => {
    const client = {
      id: 'cli-std',
      name: 'عميل قياسي',
      clientType: 'مدين',
      excessDebt: 0,
      commissionMode: 'none',
      commissionPercent: '1',
      wallets: []
    };

    const transactions = [
      {
        id: 'tx-debt-1',
        clientId: 'cli-std',
        type: 'assigned_debt',
        amount: 350,
        isSettled: false,
        date: '2026-12-24T14:00:00.000Z'
      }
    ];

    const ledger = resolveClientLedgerSnapshot(client, transactions, { defaultClientType: 'مدين' });
    expect(ledger.hasExcessDebt).toBe(false);
    expect(ledger.assignedDebtsSum).toBe(350);
    expect(ledger.remainingDebt).toBe(350);
    expect(ledger.effectiveClientType).toBe('مدين');
    expect(ledger.isSettled).toBe(false);
  });

  it('unifies all client account views and CashContext around resolveClientLedgerSnapshot', () => {
    const files = [
      'src/components/ClientAccountsView.jsx',
      'src/components/ClientCard.jsx',
      'src/components/ClientDetailsView.jsx',
      'src/context/CashContext.jsx'
    ];
    for (const rel of files) {
      const code = fs.readFileSync(path.resolve(rel), 'utf8');
      expect(code).toContain('resolveClientLedgerSnapshot');
    }

    const ctxCode = fs.readFileSync(path.resolve('src/context/CashContext.jsx'), 'utf8');
    expect(ctxCode).toContain('shouldClosePriorCycle');
    expect(ctxCode).toContain('excessDebtDate: nextType === \'مدين\' && nextExcessDebt > 0');
    expect(ctxCode).toContain('reconcileCorruptedClientCycles');

    const payModalCode = fs.readFileSync(path.resolve('src/components/ClientPaymentModal.jsx'), 'utf8');
    expect(payModalCode).not.toContain('updateClient(client.id, { excessDebt: nextExcess })');
  });

  it('heals closed archive cycles, stale excessDebt, and double-subtracted partial payments back to مدين 200', () => {
    const clients = [
      {
        id: 'cli-qalaqqa',
        name: 'قلاققة',
        clientType: 'مدين',
        settledAt: null,
        excessDebt: 500, // stale pre-settlement excessDebt
        excessDebtDate: null,
        commissionMode: 'deduct',
        commissionPercent: '0.995',
        wallets: [
          { id: 'w-orange', phoneNumber: '01232326598', walletType: 'vodafone_cash' },
          { id: 'w-vf', phoneNumber: '01010101010', walletType: 'vodafone_cash' },
          { id: 'w-fawry', phoneNumber: '235689', walletType: 'fawry' }
        ]
      }
    ];

    const transactions = [
      {
        id: 'tx-rc-1798132800000-4821',
        walletId: 'w-fawry',
        customerId: 'cli-qalaqqa',
        clientId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 100,
        rawAmount: 100,
        hasPresetClientCommission: true,
        clientCommissionMode: 'none',
        isSettled: false,
        date: '2026-12-24T18:38:00.000Z'
      },
      {
        id: 'tx-rc-1798132700000-1923',
        walletId: 'w-fawry',
        customerId: 'cli-qalaqqa',
        clientId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 100,
        rawAmount: 100,
        hasPresetClientCommission: true,
        clientCommissionMode: 'none',
        isSettled: false,
        date: '2026-12-24T18:35:00.000Z'
      },
      {
        id: 'tx-pay-100k',
        clientId: 'cli-qalaqqa',
        customerId: 'cli-qalaqqa',
        type: 'client_payment',
        amount: 100000,
        isCreditorPayout: false,
        isSettled: false,
        date: '2026-12-24T04:00:00.000Z'
      },
      {
        id: 'tx-rc-old-vf',
        walletId: 'w-vf',
        customerId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 6000,
        isSettled: false,
        date: '2026-12-16T10:00:00.000Z'
      },
      {
        id: 'tx-rc-old-orange',
        walletId: 'w-orange',
        customerId: 'cli-qalaqqa',
        type: 'recharge',
        amount: 5000,
        isSettled: false,
        date: '2026-12-04T10:00:00.000Z'
      }
    ];

    const clientArchives = [
      {
        id: 'arch-settled',
        clientId: 'cli-qalaqqa',
        clientName: 'قلاققة',
        cycleType: 'صرف مستحقات دائن وتصفير الحساب',
        resultingType: 'عادي',
        isClosedCycle: true,
        date: '2026-12-24T12:00:00.000Z'
      }
    ];

    const healed = reconcileCorruptedClientCycles({ clients, transactions, clientArchives });
    expect(healed.changed).toBe(true);

    const ledger = resolveClientLedgerSnapshot(healed.clients[0], healed.transactions, { defaultClientType: 'مدين' });
    expect(ledger.effectiveClientType).toBe('مدين');
    expect(ledger.isSettled).toBe(false);
    expect(ledger.remainingDebt).toBe(200);
    expect(ledger.creditAmount).toBe(0);
    expect(ledger.activeRecharges).toHaveLength(2);
    expect(ledger.activePayments).toHaveLength(0);

    // Double-subtracted partial payment on excessDebt case
    const partialHealed = reconcileCorruptedClientCycles({
      clients: [
        {
          id: 'cli-part',
          name: 'جزئي',
          clientType: 'مدين',
          excessDebt: 400,
          excessDebtDate: '2026-12-24T10:00:00.000Z',
          settledAt: '2026-12-24T10:00:00.000Z',
          wallets: [{ id: 'w-f', phoneNumber: '235689', walletType: 'fawry' }]
        }
      ],
      transactions: [
        {
          id: 'tx-rc-after',
          walletId: 'w-f',
          customerId: 'cli-part',
          type: 'recharge',
          amount: 200,
          hasPresetClientCommission: true,
          clientCommissionMode: 'none',
          isSettled: false,
          date: '2026-12-24T12:00:00.000Z'
        },
        {
          id: 'tx-pay-part',
          clientId: 'cli-part',
          type: 'client_payment',
          amount: 600,
          isCreditorPayout: false,
          isSettled: false,
          date: '2026-12-24T11:00:00.000Z'
        }
      ],
      clientArchives: [
        {
          id: 'arch-part',
          transactionId: 'tx-pay-part',
          clientId: 'cli-part',
          cycleType: 'سداد دفعة من المبلغ الزائد',
          debtBefore: 1000,
          amountPaid: 600,
          finalBalance: 400,
          resultingType: 'مدين',
          isClosedCycle: false,
          date: '2026-12-24T11:00:00.000Z'
        }
      ]
    });
    expect(partialHealed.changed).toBe(true);
    const partialLedger = resolveClientLedgerSnapshot(partialHealed.clients[0], partialHealed.transactions, {
      defaultClientType: 'مدين'
    });
    expect(partialLedger.effectiveClientType).toBe('مدين');
    expect(partialLedger.remainingDebt).toBe(600);
  });

  it('applies zero client commission on Fawry/Masary/OPay while keeping Vodafone Cash commission active', () => {
    const client = {
      id: 'cli-mixed',
      name: 'عميل متنوع',
      clientType: 'مدين',
      commissionMode: 'deduct',
      commissionPercent: '0.995',
      wallets: [
        { id: 'w-vf', phoneNumber: '01010101010', walletType: 'vodafone_cash' },
        { id: 'w-fawry', phoneNumber: '235689', walletType: 'fawry' },
        { id: 'w-masary', phoneNumber: 'حساب مصاري', walletType: 'masary' },
        { id: 'w-obay', phoneNumber: 'حساب أوباي', walletType: 'obay' }
      ]
    };

    // 1) Fawry/Masary/OPay only -> 0 commission even when client default is × 0.995
    const instantOnlyTxs = [
      { id: 't-f', walletId: 'w-fawry', customerId: 'cli-mixed', type: 'recharge', amount: 200, isSettled: false, date: '2026-12-24T12:00:00.000Z' },
      { id: 't-m', walletId: 'w-masary', customerId: 'cli-mixed', type: 'recharge', amount: 300, isSettled: false, date: '2026-12-24T12:01:00.000Z' },
      { id: 't-o', walletId: 'w-obay', customerId: 'cli-mixed', type: 'recharge', amount: 500, isSettled: false, date: '2026-12-24T12:02:00.000Z' }
    ];
    const instantTotals = calculateClientCycleTotals(instantOnlyTxs, 'deduct', '0.995', { clientWallets: client.wallets });
    expect(instantTotals.baseAmount).toBe(1000);
    expect(instantTotals.finalAmount).toBe(1000);
    expect(instantTotals.commissionAmount).toBe(0);
    expect(instantTotals.effectiveMode).toBe('none');
    expect(instantTotals.hasOnlyPreset).toBe(true);

    // 2) Mixed Vodafone Cash (5000 -> 4975) + Fawry (200 -> 200) = 5175
    const mixedTxs = [
      ...instantOnlyTxs.slice(0, 1),
      { id: 't-vf', walletId: 'w-vf', customerId: 'cli-mixed', type: 'recharge', amount: 5000, isSettled: false, date: '2026-12-24T12:05:00.000Z' }
    ];
    const mixedLedger = resolveClientLedgerSnapshot(client, mixedTxs, { defaultClientType: 'مدين' });
    expect(mixedLedger.totals.baseAmount).toBe(5200);
    expect(mixedLedger.totals.finalAmount).toBe(5175);
    expect(mixedLedger.totals.commissionAmount).toBe(25);
    expect(mixedLedger.remainingDebt).toBe(5175);
  });

  it('keeps partial drawer and client-to-client payments active and heals previously corrupted settled partial payments', () => {
    const clientB = {
      id: 'cli-b',
      name: 'عميل ب',
      clientType: 'مدين',
      excessDebt: 0,
      commissionMode: 'none',
      commissionPercent: '1',
      wallets: [{ id: 'w-b', phoneNumber: '235689', walletType: 'fawry' }]
    };

    const transactions = [
      {
        id: 'tx-pay-b-to-a',
        clientId: 'cli-b',
        customerId: 'cli-b',
        type: 'client_payment',
        amount: 1000,
        rawAmount: 1000,
        isCreditorPayout: false,
        payToClientId: 'cli-a',
        isSettled: true,
        settledCycleId: 'arch-part-b-1',
        date: '2026-12-26T02:00:00.000Z'
      },
      {
        id: 'tx-pay-b-cash',
        clientId: 'cli-b',
        customerId: 'cli-b',
        type: 'client_payment',
        amount: 500,
        rawAmount: 500,
        isCreditorPayout: false,
        isSettled: false,
        date: '2026-12-26T02:05:00.000Z'
      },
      {
        id: 'tx-rc-b-1',
        walletId: 'w-b',
        customerId: 'cli-b',
        type: 'recharge',
        amount: 4000,
        isSettled: false,
        date: '2026-12-26T01:00:00.000Z'
      }
    ];

    const clientArchives = [
      {
        id: 'arch-part-b-1',
        transactionId: 'tx-pay-b-to-a',
        clientId: 'cli-b',
        cycleType: 'سداد لعميل آخر (عميل أ)',
        debtBefore: 4000,
        amountPaid: 1000,
        finalBalance: 3000,
        resultingType: 'مدين',
        isClosedCycle: false,
        date: '2026-12-26T02:00:00.000Z'
      },
      {
        id: 'arch-part-b-2',
        transactionId: 'tx-pay-b-cash',
        clientId: 'cli-b',
        cycleType: 'سداد دفعة من الحساب',
        debtBefore: 3000,
        amountPaid: 500,
        finalBalance: 2500,
        resultingType: 'مدين',
        isClosedCycle: false,
        date: '2026-12-26T02:05:00.000Z'
      }
    ];

    const healed = reconcileCorruptedClientCycles({ clients: [clientB], transactions, clientArchives });
    expect(healed.txChanged).toBe(true);
    const txToA = healed.transactions.find((t) => t.id === 'tx-pay-b-to-a');
    const txCash = healed.transactions.find((t) => t.id === 'tx-pay-b-cash');
    expect(txToA.isSettled).toBe(false);
    expect(txToA.settledCycleId).toBe(null);
    expect(txCash.isSettled).toBe(false);

    const ledgerB = resolveClientLedgerSnapshot(healed.clients[0], healed.transactions, { defaultClientType: 'مدين' });
    expect(ledgerB.paidNet).toBe(1500);
    expect(ledgerB.remainingDebt).toBe(2500);
    expect(ledgerB.effectiveClientType).toBe('مدين');

    const accCode = fs.readFileSync(path.resolve('src/components/ClientAccountsView.jsx'), 'utf8');
    const cardCode = fs.readFileSync(path.resolve('src/components/ClientCard.jsx'), 'utf8');
    expect(accCode).toContain("useState('desc')");
    expect(cardCode).toContain("useState('desc')");
    expect(accCode).toContain('rerouteAttributions={group.rerouteAttributions}');
  });

  it('sorts archive records chronologically by item.date so Dec 26 operations always supersede Dec 24 even with long IDs', () => {
    const dec24RecordWithLongId = {
      id: 'arch-dec24',
      transactionId: 'tx-pay-99999999999999', // 14-digit legacy/arbitrary ID that previously hijacked sorting!
      cycleType: 'سداد دفعة من الحساب',
      amountPaid: 5000,
      date: '2026-12-24T05:03:00.000Z'
    };
    const dec26RecordToday = {
      id: 'arch-dec26',
      transactionId: 'tx-rc-1798280000000-101',
      operationCategory: 'recharge',
      cycleType: 'شحن رصيد للخط',
      rechargeAmount: 1000,
      date: '2026-12-26T10:15:00.000Z'
    };

    const sorted = [dec26RecordToday, dec24RecordWithLongId].sort(compareArchiveRecordsChronologically);
    expect(sorted.map((r) => r.id)).toEqual(['arch-dec24', 'arch-dec26']);
    expect(sorted[sorted.length - 1].date).toBe('2026-12-26T10:15:00.000Z');
  });

  it('detects duplicate client payments within short windows and keeps deleteTransaction + archive sync intact', () => {
    const txs = [
      {
        id: 'tx-pay-1',
        clientId: 'cli-1',
        type: 'client_payment',
        amount: 2500,
        paymentMethod: 'cash',
        isCreditorPayout: false,
        date: '2026-12-26T11:00:00.000Z',
        createdAt: '2026-12-26T11:00:00.000Z'
      },
      {
        id: 'tx-pay-2',
        clientId: 'cli-1',
        type: 'client_payment',
        amount: 2500,
        paymentMethod: 'cash',
        isCreditorPayout: false,
        date: '2026-12-26T11:00:08.000Z',
        createdAt: '2026-12-26T11:00:08.000Z'
      },
      {
        id: 'tx-pay-unique',
        clientId: 'cli-1',
        type: 'client_payment',
        amount: 1000,
        paymentMethod: 'vodafone_cash',
        isCreditorPayout: false,
        date: '2026-12-26T11:00:05.000Z'
      }
    ];

    const dupIds = findDuplicateClientPaymentTxIds(txs);
    expect(dupIds.has('tx-pay-1')).toBe(true);
    expect(dupIds.has('tx-pay-2')).toBe(true);
    expect(dupIds.has('tx-pay-unique')).toBe(false);

    const recentMatch = findRecentMatchingClientPayment(
      txs,
      {
        clientId: 'cli-1',
        amount: 2500,
        paymentMethod: 'cash',
        isCreditorPayout: false,
        nowTs: new Date('2026-12-26T11:00:15.000Z').getTime()
      },
      20000
    );
    expect(recentMatch?.id).toBe('tx-pay-1');

    const ctxCode = fs.readFileSync(path.resolve('src/context/CashContext.jsx'), 'utf8');
    expect(ctxCode).toContain('verifiedCommitted: true');
    expect(ctxCode).toContain('setClientArchives(prev => prev.filter(a => a.transactionId !== txId))');

    // Firestore Timestamp objects & dateOnly fallback never let older records beat newer ones
    const dec24Ts = {
      id: 'arch-dec24-legacy',
      transactionId: 'tx-pay-99999999999999',
      date: { seconds: Math.floor(new Date('2026-12-24T05:03:00.000Z').getTime() / 1000) }
    };
    const dec26DateOnly = {
      id: 'arch-dec26-today',
      transactionId: 'tx-rc-small',
      date: '',
      dateOnly: '2026-12-26'
    };
    const sortedMixed = [dec26DateOnly, dec24Ts].sort(compareArchiveRecordsChronologically);
    expect(sortedMixed[sortedMixed.length - 1].id).toBe('arch-dec26-today');
    expect(getArchiveRecordTimestamp(dec26DateOnly)).toBeGreaterThan(getArchiveRecordTimestamp(dec24Ts));
    expect(resolveArchiveRecordDisplayDate(dec26DateOnly)).toBe('2026-12-26');

    const cardCode = fs.readFileSync(path.resolve('src/components/ClientCard.jsx'), 'utf8');
    expect(cardCode).toContain('compareArchiveRecordsChronologically');
  });

  it('shifts selected Thursday Dec 24 operations to Saturday Dec 26 across transactions, archives, and linked suppliers without mutating amounts', () => {
    const oldIso1 = new Date(2026, 11, 24, 13, 50, 0).toISOString();
    const oldIso2 = new Date(2026, 11, 24, 4, 34, 0).toISOString();
    const keepIso = new Date(2026, 11, 24, 2, 10, 0).toISOString();

    const transactions = [
      { id: 'tx-move-1', clientId: 'cli-1', type: 'recharge', amount: 9999.64, date: oldIso1, dateOnly: '2026-12-24' },
      { id: 'tx-move-2', clientId: 'cli-1', type: 'client_payment', amount: 17631, payToSupplierId: 'sup-1', linkedSupplierPaymentId: 'spay-1', date: oldIso2, dateOnly: '2026-12-24' },
      { id: 'tx-stay', clientId: 'cli-1', type: 'recharge', amount: 500, date: keepIso, dateOnly: '2026-12-24' }
    ];
    const clientArchives = [
      { id: 'arch-1', transactionId: 'tx-move-1', clientId: 'cli-1', rechargeAmount: 9999.64, date: oldIso1, dateOnly: '2026-12-24' },
      { id: 'arch-2', transactionId: 'tx-move-2', clientId: 'cli-1', amountPaid: 17631, date: oldIso2, dateOnly: '2026-12-24' },
      { id: 'arch-stay', transactionId: 'tx-stay', clientId: 'cli-1', rechargeAmount: 500, date: keepIso, dateOnly: '2026-12-24' }
    ];
    const suppliers = [
      {
        id: 'sup-1',
        name: 'عز الدين',
        payments: [{ id: 'spay-1', linkedClientPaymentTxId: 'tx-move-2', amount: 17631, date: oldIso2, dateOnly: '2026-12-24' }]
      }
    ];
    const clients = [{ id: 'cli-1', name: 'محمد دريقة', settledAt: oldIso2 }];

    const res = applyClientRecordDatesShift({
      transactions,
      clientArchives,
      suppliers,
      clients,
      recordRefs: [clientArchives[0], clientArchives[1]],
      targetDayStr: '2026-12-26'
    });

    expect(res.changedCount).toBe(2);
    const movedTx1 = res.transactions.find((t) => t.id === 'tx-move-1');
    const stayedTx = res.transactions.find((t) => t.id === 'tx-stay');
    const movedSupPay = res.suppliers[0].payments[0];
    expect(movedTx1.dateOnly).toBe('2026-12-26');
    expect(new Date(movedTx1.date).getHours()).toBe(13);
    expect(new Date(movedTx1.date).getMinutes()).toBe(50);
    expect(movedTx1.amount).toBe(9999.64);
    expect(stayedTx.dateOnly).toBe('2026-12-24');
    expect(movedSupPay.dateOnly).toBe('2026-12-26');
    expect(res.clients[0].settledAt).toBe(res.transactions.find((t) => t.id === 'tx-move-2').date);
  });
});
