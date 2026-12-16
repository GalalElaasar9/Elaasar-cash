import { describe, it, expect } from 'vitest';
import {
  createDailyShiftSession,
  closeDailyShiftSession,
  reopenClosedDailyShiftSession,
  getLocalDateString
} from '../src/utils/formatters.js';
import {
  buildEntityDayShiftsAndUnshifted,
  buildClientSingleShiftWhatsApp,
  buildClientFullDayWhatsApp,
  buildSupplierSingleShiftWhatsApp,
  buildSupplierFullDayWhatsApp,
  buildClientShiftFilterOptions,
  filterClientWalletsByShift,
  resolveClientSearchWalletsAndShifts,
  resolveClientStatStripSummary,
  auditClientShiftWhatsApp,
  auditClientFullDayWhatsApp,
  applyMoveClientClosedShift,
  applyMoveSupplierClosedShift,
  applyDeleteClientDailyShift,
  applyDeleteSupplierDailyShift,
  applyRemoveOperationFromClientClosings,
  applyRemoveOperationFromSupplierClosings,
  applyRerouteToClientClosings,
  rebaseInboundArchiveShift,
  normalizePinnedClientsOrder,
  toggleClientPinInList,
  moveClientOrderInList,
  compactShiftOpsSnapshot,
  boundEntityClosingsSize
} from '../src/utils/entityDetails.js';
import { canAccessTab } from '../src/utils/securityPermissions.js';
import {
  buildOperationSignature,
  tryClaimOperation,
  createUniqueId
} from '../src/utils/operationGuard.js';

describe('Entity Details & Multiple Daily Shifts', () => {
  it('numbers same-day shifts sequentially (يومية 1, يومية 2) and supports custom titles', () => {
    const fixedNow1 = new Date('2026-12-07T10:00:00.000Z');
    const shift1 = createDailyShiftSession('c-1', 'cshift', fixedNow1, []);
    expect(shift1.sequenceNumber).toBe(1);
    expect(shift1.title).toBe('يومية 1');

    const { closedEntry: close1 } = closeDailyShiftSession({
      activeShift: shift1,
      existingClosings: [],
      idPrefix: 'cdclose',
      now: new Date('2026-12-07T14:00:00.000Z'),
      summary: { dayRechargesCount: 1, dayRechargesAmount: 1000, closingRemainingDebt: 1000 }
    });
    expect(close1.sequenceNumber).toBe(1);
    expect(close1.title).toBe('يومية 1');

    const fixedNow2 = new Date('2026-12-07T16:00:00.000Z');
    const shift2 = createDailyShiftSession('c-1', 'cshift', fixedNow2, [close1]);
    expect(shift2.sequenceNumber).toBe(2);
    expect(shift2.title).toBe('يومية 2');

    const { closedEntry: close2 } = closeDailyShiftSession({
      activeShift: { ...shift2, title: 'وردية المساء' },
      existingClosings: [close1],
      idPrefix: 'cdclose',
      now: new Date('2026-12-07T22:00:00.000Z'),
      summary: { dayRechargesCount: 1, dayRechargesAmount: 2000, closingRemainingDebt: 3000 }
    });
    expect(close2.sequenceNumber).toBe(2);
    expect(close2.title).toBe('وردية المساء');
  });

  it('isolates multiple shifts on the same day strictly by shiftId and builds single-shift & full-day WhatsApp reports', () => {
    const day = '2026-12-07';
    const client = {
      id: 'c-1',
      name: 'عميل تجريبي',
      wallets: [{ id: 'w-1', phoneNumber: '01012345678', label: 'الخط الرئيسي' }],
      dailyClosings: [
        {
          id: 'cd-1',
          shiftId: 'cshift-c-1-1',
          sequenceNumber: 1,
          title: 'يومية 1',
          businessDate: day,
          businessDateLabel: '7 ديسمبر 2026',
          startedAt: '2026-12-07T08:00:00.000Z',
          startedAtTimeStr: '08:00 ص',
          endedAt: '2026-12-07T14:00:00.000Z',
          endedAtTimeStr: '02:00 م',
          closingRemainingDebt: 1000,
          closingCreditExcess: 0
        },
        {
          id: 'cd-2',
          shiftId: 'cshift-c-1-2',
          sequenceNumber: 2,
          title: 'يومية 2 - المساء',
          businessDate: day,
          businessDateLabel: '7 ديسمبر 2026',
          startedAt: '2026-12-07T15:00:00.000Z',
          startedAtTimeStr: '03:00 م',
          endedAt: '2026-12-07T21:00:00.000Z',
          endedAtTimeStr: '09:00 م',
          closingRemainingDebt: 1500,
          closingCreditExcess: 0
        }
      ]
    };

    const transactions = [
      {
        id: 'tx-1',
        type: 'recharge',
        walletId: 'w-1',
        walletPhone: '01012345678',
        customerId: 'c-1',
        shiftId: 'cshift-c-1-1',
        shiftBusinessDate: day,
        rawAmount: 1000,
        amount: 1000,
        date: '2026-12-07T10:00:00.000Z',
        dateOnly: day
      },
      {
        id: 'tx-2',
        type: 'recharge',
        walletId: 'w-1',
        walletPhone: '01012345678',
        customerId: 'c-1',
        shiftId: 'cshift-c-1-2',
        shiftBusinessDate: day,
        rawAmount: 2000,
        amount: 2000,
        date: '2026-12-07T17:00:00.000Z',
        dateOnly: day
      },
      {
        id: 'tx-pay-2',
        type: 'client_payment',
        clientId: 'c-1',
        shiftId: 'cshift-c-1-2',
        shiftBusinessDate: day,
        amount: 1500,
        paymentMethod: 'cash',
        date: '2026-12-07T19:00:00.000Z',
        dateOnly: day
      }
    ];

    const { shiftCards, unshiftedItems } = buildEntityDayShiftsAndUnshifted({
      entity: client,
      transactions,
      dayKey: day,
      kind: 'client',
      commissionMode: 'none',
      commissionPercent: '1'
    });

    expect(unshiftedItems).toHaveLength(0);
    expect(shiftCards).toHaveLength(2);
    expect(shiftCards[0].title).toBe('يومية 1');
    expect(shiftCards[0].rawRechargesAmount).toBe(1000);
    expect(shiftCards[0].paymentsAmount).toBe(0);

    expect(shiftCards[1].title).toBe('يومية 2 - المساء');
    expect(shiftCards[1].rawRechargesAmount).toBe(2000);
    expect(shiftCards[1].paymentsAmount).toBe(1500);

    const singleMsg = buildClientSingleShiftWhatsApp({
      clientName: client.name,
      shiftCard: shiftCards[1],
      currentRemainingDebt: 1500
    });
    expect(singleMsg).toContain('يومية 2 - المساء');
    expect(singleMsg).toContain('\u2066010 1234 5678\u2069');
    expect(singleMsg).toContain('2,000');
    expect(singleMsg).not.toContain('يومية 1');

    const fullDayMsg = buildClientFullDayWhatsApp({
      clientName: client.name,
      dayKey: day,
      dayLabel: '7 ديسمبر 2026',
      shiftCards,
      unshiftedItems,
      currentRemainingDebt: 1500
    });
    expect(fullDayMsg).toContain('يومية 1');
    expect(fullDayMsg).toContain('يومية 2 - المساء');
    expect(fullDayMsg).toContain('\u2066010 1234 5678\u2069');
    expect(fullDayMsg).toContain('عدد اليوميات: 2');
    expect(fullDayMsg).toContain('3,000');
  });

  it('builds supplier shift & full-day WhatsApp reports and enforces Cashier Mode detail route access', () => {
    const sup = {
      id: 's-1',
      name: 'مورد الاختبار',
      transfers: [
        {
          id: 'tr-1',
          shiftId: 'sshift-s-1-1',
          shiftBusinessDate: '2026-12-07',
          amount: 5000,
          recipientName: 'عميل أ',
          recipientPhone: '01099998888',
          date: '2026-12-07T09:00:00.000Z'
        }
      ],
      payments: [],
      dailyClosings: [
        {
          id: 'sd-1',
          shiftId: 'sshift-s-1-1',
          sequenceNumber: 1,
          title: 'يومية الصباح',
          businessDate: '2026-12-07',
          businessDateLabel: '7 ديسمبر 2026',
          startedAt: '2026-12-07T08:00:00.000Z',
          startedAtTimeStr: '08:00 ص',
          endedAt: '2026-12-07T13:00:00.000Z',
          endedAtTimeStr: '01:00 م',
          closingNetBalance: 5000
        }
      ]
    };

    const { shiftCards } = buildEntityDayShiftsAndUnshifted({
      entity: sup,
      dayKey: '2026-12-07',
      kind: 'supplier'
    });
    expect(shiftCards).toHaveLength(1);
    expect(shiftCards[0].operationsAmount).toBe(5000);

    const supSingle = buildSupplierSingleShiftWhatsApp({
      supplierName: sup.name,
      shiftCard: shiftCards[0],
      netBalance: 5000
    });
    expect(supSingle).toContain('يومية الصباح');
    expect(supSingle).toContain('\u2066010 9999 8888\u2069');
    expect(supSingle).toContain('5,000');

    const supDay = buildSupplierFullDayWhatsApp({
      supplierName: sup.name,
      dayKey: '2026-12-07',
      shiftCards,
      netBalance: 5000
    });
    expect(supDay).toContain('عدد اليوميات: 1');
    expect(supDay).toContain('\u2066010 9999 8888\u2069');

    expect(canAccessTab('clientDetails', true, { cashierTabs: { clients: true, suppliers: false } })).toBe(true);
    expect(canAccessTab('supplierDetails', true, { cashierTabs: { clients: true, suppliers: false } })).toBe(false);
    expect(canAccessTab('supplierDetails', true, { cashierTabs: { clients: true, suppliers: true } })).toBe(true);
  });

  it('reopens a closed client shift, appends new operations to the same shiftId, and preserves identity on re-close', () => {
    const closing = {
      id: 'cd-close-1',
      shiftId: 'cshift-c1-1',
      sequenceNumber: 1,
      title: 'يومية الصباح',
      businessDate: '2026-12-07',
      businessDateLabel: '7 ديسمبر 2026',
      startedAt: '2026-12-07T08:00:00.000Z',
      startedAtTimeStr: '08:00 ص',
      endedAt: '2026-12-07T14:00:00.000Z',
      endedAtTimeStr: '02:00 م',
      closingRemainingDebt: 1000
    };

    const reopened = reopenClosedDailyShiftSession('c1', closing, 'cshift', new Date('2026-12-09T01:00:00.000Z'));
    expect(reopened.isActive).toBe(true);
    expect(reopened.shiftId).toBe('cshift-c1-1');
    expect(reopened.title).toBe('يومية الصباح');
    expect(reopened.businessDate).toBe('2026-12-07');
    expect(reopened.originalClosingId).toBe('cd-close-1');

    const client = {
      id: 'c1',
      name: 'عميل',
      wallets: [
        { id: 'w-1', phoneNumber: '01011112222', label: 'رقم 1' },
        { id: 'w-2', phoneNumber: '01033334444', label: 'رقم 2' }
      ],
      dailyShift: reopened,
      dailyClosings: []
    };

    const transactions = [
      {
        id: 'tx-old',
        type: 'recharge',
        walletId: 'w-1',
        walletPhone: '01011112222',
        customerId: 'c1',
        shiftId: 'cshift-c1-1',
        shiftBusinessDate: '2026-12-07',
        rawAmount: 1000,
        amount: 1000,
        date: '2026-12-07T10:00:00.000Z'
      },
      {
        id: 'tx-added-after-reopen',
        type: 'recharge',
        walletId: 'w-2',
        walletPhone: '01033334444',
        customerId: 'c1',
        shiftId: 'cshift-c1-1',
        shiftBusinessDate: '2026-12-07',
        rawAmount: 2500,
        amount: 2500,
        date: '2026-12-09T01:05:00.000Z'
      }
    ];

    const { shiftCards } = buildEntityDayShiftsAndUnshifted({
      entity: client,
      transactions,
      dayKey: '2026-12-07',
      kind: 'client'
    });
    expect(shiftCards).toHaveLength(1);
    expect(shiftCards[0].isOpen).toBe(true);
    expect(shiftCards[0].rechargesCount).toBe(2);
    expect(shiftCards[0].rawRechargesAmount).toBe(3500);

    const { closedEntry } = closeDailyShiftSession({
      activeShift: reopened,
      existingClosings: [],
      idPrefix: 'cdclose',
      now: new Date('2026-12-09T01:10:00.000Z'),
      summary: { dayRechargesCount: 2, dayRechargesAmount: 3500, closingRemainingDebt: 3500 }
    });
    expect(closedEntry.id).toBe('cd-close-1');
    expect(closedEntry.shiftId).toBe('cshift-c1-1');
    expect(closedEntry.title).toBe('يومية الصباح');
  });

  it('builds per-client shift dropdown options and filters wallets used in a chosen shift', () => {
    const client = {
      id: 'c-filter',
      name: 'عميل فلتر',
      wallets: [
        { id: 'w1', phoneNumber: '01011111111', label: 'أول رقم' },
        { id: 'w2', phoneNumber: '01022222222', label: 'تاني رقم' },
        { id: 'w3', phoneNumber: '01033333333', label: 'تالت رقم' }
      ],
      dailyShift: {
        isActive: true,
        shiftId: 'shift-open',
        title: 'يومية مفتوحة',
        businessDate: '2026-12-09',
        businessDateLabel: '9 ديسمبر 2026',
        startedAt: '2026-12-09T01:00:00.000Z',
        startedAtTimeStr: '01:00 ص'
      },
      dailyClosings: [
        {
          id: 'close-1',
          shiftId: 'shift-1',
          sequenceNumber: 1,
          title: 'يومية أمس',
          businessDate: '2026-12-08',
          businessDateLabel: '8 ديسمبر 2026',
          startedAt: '2026-12-08T09:00:00.000Z',
          endedAt: '2026-12-08T18:00:00.000Z'
        }
      ]
    };

    const transactions = [
      { id: 't1', type: 'recharge', walletId: 'w2', walletPhone: '01022222222', customerId: 'c-filter', shiftId: 'shift-1', amount: 1000, date: '2026-12-08T11:00:00.000Z' },
      { id: 't2', type: 'recharge', walletId: 'w1', walletPhone: '01011111111', customerId: 'c-filter', shiftId: 'shift-open', amount: 2000, date: '2026-12-09T01:30:00.000Z' },
      { id: 't3', type: 'recharge', walletId: 'w3', walletPhone: '01033333333', customerId: 'c-filter', shiftId: 'shift-open', amount: 500, date: '2026-12-09T01:45:00.000Z' }
    ];

    const options = buildClientShiftFilterOptions(client);
    expect(options).toHaveLength(2);
    expect(options[0].isOpen).toBe(true);
    expect(options[1].value).toBe('close-1');

    const allRes = filterClientWalletsByShift({ client, wallets: client.wallets, transactions, shiftFilterValue: 'all' });
    expect(allRes.wallets).toHaveLength(3);

    const closedShiftRes = filterClientWalletsByShift({ client, wallets: client.wallets, transactions, shiftFilterValue: 'close-1' });
    expect(closedShiftRes.wallets.map(w => w.id)).toEqual(['w2']);

    const openShiftRes = filterClientWalletsByShift({ client, wallets: client.wallets, transactions, shiftFilterValue: 'shift-open' });
    expect(openShiftRes.wallets.map(w => w.id)).toEqual(['w1', 'w3']);
  });

  it('isolates duplicate-phone wallets across shifts when filtering wallets by shift', () => {
    const client = {
      id: 'c-dup-filter',
      name: 'عميل مكرر',
      wallets: [
        { id: 'w-shift1', phoneNumber: '01012345678', label: 'شريحة يومية 1', shiftId: 's-1' },
        { id: 'w-shift2', phoneNumber: '01012345678', label: 'شريحة يومية 2', shiftId: 's-2' }
      ],
      dailyShift: {
        isActive: true,
        shiftId: 's-2',
        title: 'يومية 2',
        businessDate: '2026-12-09',
        businessDateLabel: '9 ديسمبر 2026',
        startedAt: '2026-12-09T09:00:00.000Z'
      },
      dailyClosings: [
        {
          id: 'c-1',
          shiftId: 's-1',
          sequenceNumber: 1,
          title: 'يومية 1',
          businessDate: '2026-12-08',
          businessDateLabel: '8 ديسمبر 2026',
          startedAt: '2026-12-08T09:00:00.000Z',
          endedAt: '2026-12-08T18:00:00.000Z'
        }
      ]
    };

    const transactions = [
      { id: 'tx-s1', type: 'recharge', walletId: 'w-shift1', walletPhone: '01012345678', customerId: 'c-dup-filter', shiftId: 's-1', amount: 1000, date: '2026-12-08T12:00:00.000Z' },
      { id: 'tx-s2', type: 'recharge', walletId: 'w-shift2', walletPhone: '01012345678', customerId: 'c-dup-filter', shiftId: 's-2', amount: 2000, date: '2026-12-09T10:00:00.000Z' }
    ];

    const res1 = filterClientWalletsByShift({ client, wallets: client.wallets, transactions, shiftFilterValue: 'c-1' });
    expect(res1.wallets.map(w => w.id)).toEqual(['w-shift1']);

    // Matching by shiftId directly also resolves the closed shift cleanly
    const resByShiftId = filterClientWalletsByShift({ client, wallets: client.wallets, transactions, shiftFilterValue: 's-1' });
    expect(resByShiftId.wallets.map(w => w.id)).toEqual(['w-shift1']);

    const res2 = filterClientWalletsByShift({ client, wallets: client.wallets, transactions, shiftFilterValue: 's-2' });
    expect(res2.wallets.map(w => w.id)).toEqual(['w-shift2']);

    // A brand-new wallet created inside an open shift appears immediately even before its first transaction
    const clientWithNewOpenWallet = {
      ...client,
      wallets: [
        ...client.wallets,
        { id: 'w-new-open', phoneNumber: '01099997777', label: 'رقم جديد بالمفتوحة', shiftId: 's-2' }
      ]
    };
    const resOpenLive = filterClientWalletsByShift({
      client: clientWithNewOpenWallet,
      wallets: clientWithNewOpenWallet.wallets,
      transactions,
      shiftFilterValue: 's-2'
    });
    expect(resOpenLive.wallets.map(w => w.id)).toEqual(['w-shift2', 'w-new-open']);
  });

  it('reopens a closed supplier shift cleanly and preserves shiftId & title on re-close', () => {
    const closing = {
      id: 'sdclose-1',
      shiftId: 'sshift-s1-1',
      sequenceNumber: 1,
      title: 'يومية التوريد 1',
      businessDate: '2026-12-08',
      businessDateLabel: '8 ديسمبر 2026',
      startedAt: '2026-12-08T09:00:00.000Z',
      endedAt: '2026-12-08T17:00:00.000Z',
      closingNetBalance: 5000
    };
    const reopened = reopenClosedDailyShiftSession('s1', closing, 'sshift', new Date('2026-12-09T03:00:00.000Z'));
    expect(reopened.isActive).toBe(true);
    expect(reopened.shiftId).toBe('sshift-s1-1');
    expect(reopened.title).toBe('يومية التوريد 1');
    expect(reopened.originalClosingId).toBe('sdclose-1');

    const sup = {
      id: 's1',
      name: 'مورد 1',
      transfers: [
        { id: 'tr-1', amount: 5000, shiftId: 'sshift-s1-1', date: '2026-12-08T11:00:00.000Z' },
        { id: 'tr-2', amount: 3000, shiftId: 'sshift-s1-1', date: '2026-12-09T03:05:00.000Z' }
      ],
      payments: [],
      dailyShift: reopened,
      dailyClosings: []
    };
    const { shiftCards } = buildEntityDayShiftsAndUnshifted({
      entity: sup,
      dayKey: '2026-12-08',
      kind: 'supplier'
    });
    expect(shiftCards).toHaveLength(1);
    expect(shiftCards[0].isOpen).toBe(true);
    expect(shiftCards[0].operationsAmount).toBe(8000);
  });

  it('moves a closed client shift with all its transactions, wallets, snapshot, and archives to another day', () => {
    const client = {
      id: 'c-move',
      name: 'عميل النقل',
      wallets: [
        { id: 'w-1', phoneNumber: '01011112222', shiftId: 'cs-1', shiftBusinessDate: '2026-12-08', createdAt: '2026-12-08T10:15:00.000Z' },
        { id: 'w-2', phoneNumber: '01011112222', shiftId: 'cs-2', shiftBusinessDate: '2026-12-09', createdAt: '2026-12-09T11:00:00.000Z' }
      ],
      dailyClosings: [
        {
          id: 'cd-1',
          shiftId: 'cs-1',
          sequenceNumber: 1,
          title: 'يومية 1',
          businessDate: '2026-12-08',
          businessDateLabel: 'الثلاثاء، 8 ديسمبر 2026',
          startedAt: '2026-12-08T09:30:00.000Z',
          endedAt: '2026-12-08T22:00:00.000Z',
          operationsSnapshot: [
            { id: 'tx-1', kind: 'recharge', amount: 1000, date: '2026-12-08T14:20:00.000Z' }
          ]
        },
        {
          id: 'cd-2',
          shiftId: 'cs-2',
          sequenceNumber: 1,
          title: 'يومية 1',
          businessDate: '2026-12-09',
          startedAt: '2026-12-09T09:00:00.000Z',
          endedAt: '2026-12-09T18:00:00.000Z',
          operationsSnapshot: []
        }
      ]
    };

    const transactions = [
      { id: 'tx-1', type: 'recharge', customerId: 'c-move', walletId: 'w-1', walletPhone: '01011112222', shiftId: 'cs-1', shiftBusinessDate: '2026-12-08', dateOnly: '2026-12-08', date: '2026-12-08T14:20:00.000Z', time: '04:20 م', amount: 1000 },
      { id: 'tx-2', type: 'client_payment', customerId: 'c-move', shiftId: 'cs-1', shiftBusinessDate: '2026-12-08', dateOnly: '2026-12-08', date: '2026-12-08T18:00:00.000Z', time: '08:00 م', amount: 500 },
      { id: 'tx-3', type: 'recharge', customerId: 'c-move', walletId: 'w-2', walletPhone: '01011112222', shiftId: 'cs-2', shiftBusinessDate: '2026-12-09', dateOnly: '2026-12-09', date: '2026-12-09T12:00:00.000Z', amount: 2000 }
    ];
    const archives = [
      { id: 'ar-1', transactionId: 'tx-1', dateOnly: '2026-12-08', date: '2026-12-08T14:20:00.000Z' }
    ];

    const sameDayReject = applyMoveClientClosedShift({ client, transactions, clientArchives: archives, closingId: 'cd-1', targetDateKey: '2026-12-08' });
    expect(sameDayReject.ok).toBe(false);

    const moved = applyMoveClientClosedShift({
      client,
      transactions,
      clientArchives: archives,
      closingId: 'cd-1',
      targetDateKey: '2026-12-09'
    });
    expect(moved.ok).toBe(true);
    expect(moved.movedTransactionsCount).toBe(2);
    expect(moved.movedWalletsCount).toBe(1);
    expect(moved.movedClosing.businessDate).toBe('2026-12-09');
    // Auto-title advances cleanly so both Dec 9 closings stay uniquely numbered
    expect(moved.movedClosing.sequenceNumber).toBe(2);
    expect(moved.movedClosing.title).toBe('يومية 2');
    expect(moved.movedClosing.operationsSnapshot[0].dateOnly).toBe('2026-12-09');

    const tx1 = moved.updatedTransactionsList.find(t => t.id === 'tx-1');
    const tx3 = moved.updatedTransactionsList.find(t => t.id === 'tx-3');
    expect(tx1.dateOnly).toBe('2026-12-09');
    expect(tx1.shiftBusinessDate).toBe('2026-12-09');
    expect(tx1.time).toBe('04:20 م');
    expect(tx3.dateOnly).toBe('2026-12-09');

    const w1 = moved.updatedClient.wallets.find(w => w.id === 'w-1');
    expect(w1.shiftBusinessDate).toBe('2026-12-09');
    expect(moved.updatedArchives[0].dateOnly).toBe('2026-12-09');
  });

  it('moves a closed supplier shift with all its transfers, payments, and purchases to another day', () => {
    const supplier = {
      id: 'sup-move',
      name: 'مورد النقل',
      transfers: [
        { id: 'tr-1', shiftId: 'ss-1', shiftBusinessDate: '2026-12-07', dateOnly: '2026-12-07', date: '2026-12-07T11:00:00.000Z', amount: 3000, purchaseId: 'pur-1' },
        { id: 'tr-other', shiftId: 'ss-other', shiftBusinessDate: '2026-12-08', dateOnly: '2026-12-08', date: '2026-12-08T15:00:00.000Z', amount: 1500 }
      ],
      payments: [
        { id: 'pm-1', shiftId: 'ss-1', shiftBusinessDate: '2026-12-07', dateOnly: '2026-12-07', date: '2026-12-07T16:00:00.000Z', amount: 2000 }
      ],
      dailyClosings: [
        {
          id: 'sd-1',
          shiftId: 'ss-1',
          sequenceNumber: 1,
          title: 'يومية مورد مخصصة',
          businessDate: '2026-12-07',
          startedAt: '2026-12-07T09:00:00.000Z',
          endedAt: '2026-12-07T20:00:00.000Z',
          operationsSnapshot: [{ id: 'tr-1', kind: 'transfer', amount: 3000, date: '2026-12-07T11:00:00.000Z' }]
        }
      ]
    };
    const purchases = [
      { id: 'pur-1', supplierId: 'sup-move', shiftId: 'ss-1', dateOnly: '2026-12-07', date: '2026-12-07T11:00:00.000Z', totalAmount: 3000 }
    ];

    const res = applyMoveSupplierClosedShift({
      supplier,
      purchases,
      closingId: 'sd-1',
      targetDateKey: '2026-12-09'
    });
    expect(res.ok).toBe(true);
    // Custom title must be preserved
    expect(res.movedClosing.title).toBe('يومية مورد مخصصة');
    expect(res.movedClosing.businessDate).toBe('2026-12-09');
    expect(res.updatedSupplier.transfers.find(t => t.id === 'tr-1').dateOnly).toBe('2026-12-09');
    expect(res.updatedSupplier.transfers.find(t => t.id === 'tr-other').dateOnly).toBe('2026-12-08');
    expect(res.updatedSupplier.payments[0].dateOnly).toBe('2026-12-09');
    expect(res.updatedPurchasesList[0].dateOnly).toBe('2026-12-09');
  });

  it('moves an inbound archived shift and preserves past-midnight offset and items', () => {
    const archiveEntry = {
      id: 'archived-2026-12-08-1',
      businessDate: '2026-12-08',
      businessDateLabel: 'الثلاثاء، 8 ديسمبر 2026',
      startedAt: '2026-12-08T21:00:00.000Z',
      endedAt: '2026-12-09T01:15:00.000Z',
      closedAt: '2026-12-09T01:15:00.000Z',
      isPastMidnightEnd: true,
      itemsCount: 1,
      totalAmount: 5000,
      items: [{ id: 'in-1', amount: 5000, label: 'وارد', date: '2026-12-08T18:00:00.000Z' }]
    };

    const moved = rebaseInboundArchiveShift(archiveEntry, '2026-12-10');
    expect(moved.ok).toBe(true);
    expect(moved.updatedArchiveEntry.businessDate).toBe('2026-12-10');
    expect(moved.updatedArchiveEntry.isPastMidnightEnd).toBe(true);
    expect(moved.updatedArchiveEntry.endedClockDate).toBe('2026-12-11');
    expect(getLocalDateString(moved.updatedArchiveEntry.items[0].date)).toBe('2026-12-10');
  });

  it('scopes ClientCard 4-column stat strip totals to the selected shift and preserves overall totals when all is selected', () => {
    const client = {
      id: 'c-stat-1',
      name: 'عميل اليوميات',
      commissionMode: 'deduct',
      commissionPercent: '0.994',
      dailyShift: {
        isActive: true,
        shiftId: 'cshift-open-2',
        title: 'يومية 2',
        businessDate: '2026-12-10',
        startedAt: '2026-12-10T10:00:00.000Z'
      },
      dailyClosings: [
        {
          id: 'cdclose-1',
          shiftId: 'cshift-closed-1',
          title: 'يومية 1',
          businessDate: '2026-12-09',
          startedAt: '2026-12-09T09:00:00.000Z',
          endedAt: '2026-12-09T20:00:00.000Z',
          commissionMode: 'deduct',
          commissionPercent: '0.994'
        }
      ],
      wallets: [
        { id: 'w-1', phoneNumber: '01011111111', label: 'رقم 1' },
        { id: 'w-2', phoneNumber: '01022222222', label: 'رقم 2' }
      ]
    };

    const transactions = [
      // Closed shift 1: 100,000 raw -> 99,400 net, paid 20,000 -> remaining 79,400
      {
        id: 'tx-1',
        clientId: 'c-stat-1',
        walletId: 'w-1',
        walletPhone: '01011111111',
        type: 'recharge',
        amount: 100000,
        shiftId: 'cshift-closed-1',
        date: '2026-12-09T11:00:00.000Z'
      },
      {
        id: 'tx-pay-1',
        clientId: 'c-stat-1',
        type: 'client_payment',
        amount: 20000,
        shiftId: 'cshift-closed-1',
        date: '2026-12-09T15:00:00.000Z'
      },
      // Open shift 2: 50,000 raw -> 49,700 net, paid 0 -> remaining 49,700
      {
        id: 'tx-2',
        clientId: 'c-stat-1',
        walletId: 'w-2',
        walletPhone: '01022222222',
        type: 'recharge',
        amount: 50000,
        shiftId: 'cshift-open-2',
        date: '2026-12-10T11:00:00.000Z'
      }
    ];

    const openShiftFilter = filterClientWalletsByShift({
      client,
      wallets: client.wallets,
      transactions,
      shiftFilterValue: 'cshift-open-2'
    });

    const openStrip = resolveClientStatStripSummary({
      selectedShiftOption: openShiftFilter.selectedOption,
      selectedShiftOps: openShiftFilter.shiftOps,
      baseAmount: 150000,
      finalAmount: 149100,
      paidAmount: 20000,
      remainingDebt: 129100,
      effectiveClientType: 'مدين',
      effectiveMode: 'deduct'
    });

    expect(openStrip.isShiftScoped).toBe(true);
    expect(openStrip.baseAmount).toBe(50000);
    expect(openStrip.requiredAmount).toBe(49700);
    expect(openStrip.paidAmount).toBe(0);
    expect(openStrip.remainingAmount).toBe(49700);
    expect(openStrip.isSettled).toBe(false);
    expect(openStrip.effectiveMode).toBe('deduct');

    const closedShiftFilter = filterClientWalletsByShift({
      client,
      wallets: client.wallets,
      transactions,
      shiftFilterValue: 'cdclose-1'
    });

    const closedStrip = resolveClientStatStripSummary({
      selectedShiftOption: closedShiftFilter.selectedOption,
      selectedShiftOps: closedShiftFilter.shiftOps,
      baseAmount: 150000,
      finalAmount: 149100,
      paidAmount: 20000,
      remainingDebt: 129100,
      effectiveClientType: 'مدين',
      effectiveMode: 'deduct'
    });

    expect(closedStrip.isShiftScoped).toBe(true);
    expect(closedStrip.baseAmount).toBe(100000);
    expect(closedStrip.requiredAmount).toBe(99400);
    expect(closedStrip.paidAmount).toBe(20000);
    expect(closedStrip.remainingAmount).toBe(79400);

    // When 'all' is selected, overall client cycle numbers are preserved (including excess debt / credit cases)
    const allStrip = resolveClientStatStripSummary({
      selectedShiftOption: null,
      selectedShiftOps: null,
      baseAmount: 150000,
      finalAmount: 149100,
      paidAmount: 20000,
      remainingDebt: 129100,
      effectiveClientType: 'مدين',
      effectiveMode: 'deduct'
    });

    expect(allStrip.isShiftScoped).toBe(false);
    expect(allStrip.baseAmount).toBe(150000);
    expect(allStrip.requiredAmount).toBe(149100);
    expect(allStrip.paidAmount).toBe(20000);
    expect(allStrip.remainingAmount).toBe(129100);
  });

  it('handles shift overpayment (دائن), exact settlement (خالص), and legacy snapshot fallback', () => {
    const overpaid = resolveClientStatStripSummary({
      selectedShiftOption: { value: 's-1', title: 'يومية 1', isOpen: false },
      selectedShiftOps: {
        rawRechargesAmount: 10000,
        netRechargesAmount: 9950,
        paymentsAmount: 15000,
        effectiveMode: 'deduct'
      }
    });
    expect(overpaid.requiredAmount).toBe(9950);
    expect(overpaid.paidAmount).toBe(15000);
    expect(overpaid.remainingAmount).toBe(0);
    expect(overpaid.creditExcess).toBe(5050);
    expect(overpaid.isSettled).toBe(false);

    const exactSettled = resolveClientStatStripSummary({
      selectedShiftOption: { value: 's-2', title: 'يومية 2', isOpen: true },
      selectedShiftOps: {
        rawRechargesAmount: 10000,
        netRechargesAmount: 10050,
        paymentsAmount: 10050,
        effectiveMode: 'add'
      }
    });
    expect(exactSettled.isSettled).toBe(true);
    expect(exactSettled.remainingAmount).toBe(0);
    expect(exactSettled.creditExcess).toBe(0);
    expect(exactSettled.effectiveMode).toBe('add');
  });

  it('strips timestamps, merges repeated phone numbers, and includes full shift total in WhatsApp messages', () => {
    const client = {
      id: 'c-wa-1',
      name: 'محمد دريقه',
      commissionMode: 'deduct',
      commissionPercent: '0.994',
      dailyShift: {
        isActive: true,
        shiftId: 'cshift-wa-1',
        sequenceNumber: 1,
        title: 'يومية 1',
        businessDate: '2026-12-10',
        businessDateLabel: 'الخميس، 10 ديسمبر 2026',
        startedAt: '2026-12-10T08:00:00.000Z',
        startedAtTimeStr: '10:00 ص'
      },
      dailyClosings: [],
      wallets: [
        { id: 'w-a', phoneNumber: '01011112222', label: 'رقم أ' },
        { id: 'w-b', phoneNumber: '01033334444', label: 'رقم ب' }
      ]
    };

    const transactions = [
      {
        id: 't1',
        type: 'recharge',
        customerId: 'c-wa-1',
        walletId: 'w-a',
        walletPhone: '01011112222',
        rawAmount: 20000,
        amount: 20000,
        shiftId: 'cshift-wa-1',
        date: '2026-12-10T09:15:00.000Z',
        time: '11:15 ص'
      },
      {
        id: 't2',
        type: 'recharge',
        customerId: 'c-wa-1',
        walletId: 'w-b',
        walletPhone: '01033334444',
        rawAmount: 15000,
        amount: 15000,
        shiftId: 'cshift-wa-1',
        date: '2026-12-10T10:30:00.000Z',
        time: '12:30 م'
      },
      {
        id: 't3',
        type: 'recharge',
        customerId: 'c-wa-1',
        walletId: 'w-a',
        walletPhone: '010 1111 2222',
        rawAmount: 30000,
        amount: 30000,
        shiftId: 'cshift-wa-1',
        date: '2026-12-10T11:45:00.000Z',
        time: '01:45 م'
      }
    ];

    const { shiftCards, unshiftedItems } = buildEntityDayShiftsAndUnshifted({
      entity: client,
      transactions,
      dayKey: '2026-12-10',
      kind: 'client',
      commissionMode: 'deduct',
      commissionPercent: '0.994'
    });

    const singleWa = buildClientSingleShiftWhatsApp({
      clientName: client.name,
      shiftCard: shiftCards[0],
      currentRemainingDebt: 64610
    });

    // No clock timestamps anywhere
    expect(singleWa).not.toContain('10:00 ص');
    expect(singleWa).not.toContain('11:15 ص');
    expect(singleWa).not.toContain('12:30 م');
    expect(singleWa).not.toContain('01:45 م');
    expect(singleWa).not.toContain('بدأت:');

    // Repeated phone merged: 20,000 + 30,000 = 50,000 on line 1, and only 2 operation lines total
    expect(singleWa).toContain('1. شحن \u2066010 1111 2222\u2069: 50,000 ج.م');
    expect(singleWa).toContain('2. شحن \u2066010 3333 4444\u2069: 15,000 ج.م');
    expect(singleWa).not.toContain('3. شحن');

    // Full shift total & post-commission total clearly present
    expect(singleWa).toContain('إجمالي مبلغ اليومية بالكامل');
    expect(singleWa).toContain('65,000 ج.م');
    expect(singleWa).toContain('64,610 ج.م');

    const fullDayWa = buildClientFullDayWhatsApp({
      clientName: client.name,
      dayKey: '2026-12-10',
      dayLabel: 'الخميس، 10 ديسمبر 2026',
      shiftCards,
      unshiftedItems,
      currentRemainingDebt: 64610
    });

    expect(fullDayWa).not.toContain('10:00 ص');
    expect(fullDayWa).not.toContain('11:15 ص');
    expect(fullDayWa).toContain('1. شحن \u2066010 1111 2222\u2069: 50,000 ج.م');
    expect(fullDayWa).toContain('إجمالي مبلغ اليومية بالكامل: 65,000 ج.م');
    expect(fullDayWa).toContain('إجمالي مبالغ اليوم بالكامل (3 عملية): 65,000 ج.م');

    // Supplier shift deduplication & timestamp removal
    const sup = {
      id: 'sup-wa-1',
      name: 'جلال المنزلاوى',
      dailyShift: {
        isActive: true,
        shiftId: 'sshift-wa-1',
        sequenceNumber: 1,
        title: 'يومية 1',
        businessDate: '2026-12-10',
        businessDateLabel: 'الخميس، 10 ديسمبر 2026',
        startedAt: '2026-12-10T09:00:00.000Z',
        startedAtTimeStr: '11:00 ص'
      },
      transfers: [
        {
          id: 'tr-a',
          shiftId: 'sshift-wa-1',
          shiftBusinessDate: '2026-12-10',
          amount: 10000,
          recipientName: 'محمد دريقه',
          recipientPhone: '01039603583',
          date: '2026-12-10T10:00:00.000Z',
          time: '12:00 م'
        },
        {
          id: 'tr-b',
          shiftId: 'sshift-wa-1',
          shiftBusinessDate: '2026-12-10',
          amount: 20000,
          recipientName: 'محمد دريقه',
          recipientPhone: '01039603583',
          date: '2026-12-10T11:00:00.000Z',
          time: '01:00 م'
        }
      ],
      payments: [],
      dailyClosings: []
    };
    const supShifts = buildEntityDayShiftsAndUnshifted({
      entity: sup,
      dayKey: '2026-12-10',
      kind: 'supplier'
    }).shiftCards;
    const supWa = buildSupplierSingleShiftWhatsApp({
      supplierName: sup.name,
      shiftCard: supShifts[0],
      netBalance: 30000
    });
    expect(supWa).not.toContain('11:00 ص');
    expect(supWa).not.toContain('12:00 م');
    expect(supWa).toContain('1. تحويل إلى محمد دريقه (\u2066010 3960 3583\u2069): 30,000 ج.م');
    expect(supWa).toContain('إجمالي مبلغ اليومية بالكامل (2 عملية): 30,000 ج.م');
  });

  it('pins client to top of list and allows moving clients up and down freely while keeping pinned anchored first', () => {
    const baseList = [
      { id: 'c1', name: 'عميل 1' },
      { id: 'c2', name: 'عميل 2' },
      { id: 'c3', name: 'عميل 3' },
      { id: 'c4', name: 'عميل 4' }
    ];

    // Move c3 up twice -> reaches index 0 when nothing is pinned
    let step = moveClientOrderInList(baseList, 'c3', 'up');
    expect(step.map(c => c.id)).toEqual(['c1', 'c3', 'c2', 'c4']);
    step = moveClientOrderInList(step, 'c3', 'up');
    expect(step.map(c => c.id)).toEqual(['c3', 'c1', 'c2', 'c4']);

    // Move c3 down once -> swaps back with c1
    step = moveClientOrderInList(step, 'c3', 'down');
    expect(step.map(c => c.id)).toEqual(['c1', 'c3', 'c2', 'c4']);

    // Pin c4 -> jumps immediately to index 0 (first at top)
    const pin1 = toggleClientPinInList(step, 'c4', new Date('2026-12-11T10:00:00.000Z'));
    expect(pin1.isPinned).toBe(true);
    expect(pin1.updatedClients.map(c => c.id)).toEqual(['c4', 'c1', 'c3', 'c2']);

    // Pin c2 -> jumps to index 0 above c4; both remain pinned above unpinned clients
    const pin2 = toggleClientPinInList(pin1.updatedClients, 'c2', new Date('2026-12-11T10:05:00.000Z'));
    expect(pin2.updatedClients.map(c => c.id)).toEqual(['c2', 'c4', 'c1', 'c3']);

    // Unpinned c1 cannot jump over pinned c4, while c3 can move up above c1
    const blockedUp = moveClientOrderInList(pin2.updatedClients, 'c1', 'up');
    expect(blockedUp.map(c => c.id)).toEqual(['c2', 'c4', 'c1', 'c3']);

    const movedUnpinned = moveClientOrderInList(pin2.updatedClients, 'c3', 'up');
    expect(movedUnpinned.map(c => c.id)).toEqual(['c2', 'c4', 'c3', 'c1']);

    // Pinned clients can reorder among themselves
    const movedPinned = moveClientOrderInList(movedUnpinned, 'c4', 'up');
    expect(movedPinned.map(c => c.id)).toEqual(['c4', 'c2', 'c3', 'c1']);

    // Unpin c4 -> drops immediately below remaining pinned client c2
    const unpinned = toggleClientPinInList(movedPinned, 'c4');
    expect(unpinned.isPinned).toBe(false);
    expect(unpinned.updatedClients.map(c => c.id)).toEqual(['c2', 'c4', 'c3', 'c1']);

    // Search-filtered movement swaps adjacent visible matches
    const filteredMoved = moveClientOrderInList(unpinned.updatedClients, 'c1', 'up', ['c4', 'c1']);
    expect(filteredMoved.map(c => c.id)).toEqual(['c2', 'c1', 'c3', 'c4']);

    // normalizePinnedClientsOrder places newly added/restored unpinned item below pinned
    const withNew = normalizePinnedClientsOrder([{ id: 'c-new', name: 'جديد' }, ...filteredMoved]);
    expect(withNew.map(c => c.id)).toEqual(['c2', 'c-new', 'c1', 'c3', 'c4']);
  });

  it('compacts shift closing snapshots and bounds cumulative dailyClosings payload below Firestore 1 MB doc cap', () => {
    const compacted = compactShiftOpsSnapshot([
      {
        id: 'op-1',
        kind: 'recharge',
        phone: '01012345678',
        amount: 5000,
        supplierName: '',
        rerouteNote: null,
        notes: 'ملاحظة طويلة '.repeat(30),
        rawTx: { huge: 'should-be-stripped' }
      }
    ]);
    expect(compacted).toHaveLength(1);
    expect(compacted[0].rawTx).toBeUndefined();
    expect(compacted[0].supplierName).toBeUndefined();
    expect(compacted[0].rerouteNote).toBeUndefined();
    expect(compacted[0].notes.length).toBeLessThanOrEqual(160);

    const closings = Array.from({ length: 12 }, (_, idx) => ({
      id: `cdclose-${idx}`,
      title: `يومية ${idx + 1}`,
      dayRechargesCount: 20,
      dayRechargesAmount: 10000,
      operationsSnapshot: Array.from({ length: 30 }, (__, j) => ({
        id: `op-${idx}-${j}`,
        kind: 'recharge',
        phone: '01012345678',
        amount: 500,
        notes: 'بيان عملية شحن رصيد متكررة'
      }))
    }));

    const bounded = boundEntityClosingsSize(closings, 8 * 1024);
    expect(bounded).toHaveLength(12);
    // Newest closings keep operationsSnapshot, oldest drop only heavy snapshot while preserving totals
    expect(Array.isArray(bounded[0].operationsSnapshot)).toBe(true);
    expect(bounded[11].operationsSnapshot).toBeUndefined();
    expect(bounded[11].dayRechargesAmount).toBe(10000);
  });

  it('deletes an open or closed client daily shift while keeping all transactions and wallets intact', () => {
    const client = {
      id: 'c-del-1',
      name: 'عميل تجربة الحذف',
      dailyShift: {
        isActive: true,
        shiftId: 'cshift-open-1',
        title: 'يومية 2',
        businessDate: '2026-12-12',
        businessDateLabel: 'السبت، 12 ديسمبر 2026'
      },
      dailyClosings: [
        {
          id: 'cdclose-1',
          shiftId: 'cshift-closed-1',
          title: 'يومية 1',
          businessDate: '2026-12-11',
          businessDateLabel: 'الجمعة، 11 ديسمبر 2026',
          endedAt: '2026-12-11T22:00:00.000Z'
        }
      ],
      wallets: [
        { id: 'w-1', phoneNumber: '01011111111', shiftId: 'cshift-open-1', shiftBusinessDate: '2026-12-12' },
        { id: 'w-2', phoneNumber: '01022222222', shiftId: 'cshift-closed-1', shiftBusinessDate: '2026-12-11' }
      ]
    };
    const transactions = [
      { id: 'tx-1', clientId: 'c-del-1', type: 'recharge', amount: 5000, shiftId: 'cshift-open-1', shiftBusinessDate: '2026-12-12' },
      { id: 'tx-2', clientId: 'c-del-1', type: 'client_payment', amount: 2000, shiftId: 'cshift-closed-1', shiftBusinessDate: '2026-12-11' },
      { id: 'tx-other', clientId: 'c-other', type: 'recharge', amount: 1000, shiftId: 'cshift-open-1' }
    ];

    // 1. Delete closed shift while open shift remains active
    const closedRes = applyDeleteClientDailyShift({
      client,
      transactions,
      targetId: 'cdclose-1',
      isOpen: false
    });
    expect(closedRes.ok).toBe(true);
    expect(closedRes.updatedClient.dailyClosings).toHaveLength(0);
    expect(closedRes.updatedClient.dailyShift.isActive).toBe(true);
    expect(closedRes.updatedClient.dailyShift.shiftId).toBe('cshift-open-1');
    expect(closedRes.deletedTransactionsCount).toBe(1);
    expect(closedRes.deletedTransactions[0]).toMatchObject({ id: 'tx-2', amount: 2000, shiftId: 'cshift-closed-1' });
    expect(closedRes.updatedClient.wallets.find(w => w.id === 'w-2').shiftId).toBeNull();
    expect(closedRes.updatedClient.wallets.find(w => w.id === 'w-1').shiftId).toBe('cshift-open-1');

    // 2. Delete open shift on original client: reverts to idle metadata derived from remaining closing
    const openRes = applyDeleteClientDailyShift({
      client,
      transactions,
      targetId: 'cshift-open-1',
      isOpen: true
    });
    expect(openRes.ok).toBe(true);
    expect(openRes.updatedClient.dailyShift).toMatchObject({
      isActive: false,
      businessDate: '2026-12-11',
      lastClosedDate: '2026-12-11'
    });
    expect(openRes.updatedClient.dailyClosings).toHaveLength(1);
    expect(openRes.deletedTransactionsCount).toBe(1);
    expect(openRes.deletedTransactions[0]).toMatchObject({ id: 'tx-1', amount: 5000, shiftId: 'cshift-open-1' });
    expect(openRes.updatedClient.wallets.find(w => w.id === 'w-1').shiftId).toBeNull();
  });

  it('deletes a supplier open or closed daily shift and resolves all shift transfers, payments, and linked purchases for full financial reversal', () => {
    const supplier = {
      id: 'sup-del-1',
      name: 'مورد التجربة',
      dailyShift: {
        isActive: false,
        businessDate: '2026-12-11'
      },
      dailyClosings: [
        {
          id: 'sdclose-2',
          shiftId: 'sshift-2',
          title: 'يومية 2',
          businessDate: '2026-12-11',
          businessDateLabel: 'الجمعة، 11 ديسمبر 2026',
          endedAt: '2026-12-11T21:00:00.000Z'
        },
        {
          id: 'sdclose-1',
          shiftId: 'sshift-1',
          title: 'يومية 1',
          businessDate: '2026-12-10',
          businessDateLabel: 'الخميس، 10 ديسمبر 2026',
          endedAt: '2026-12-10T21:00:00.000Z'
        }
      ],
      transfers: [
        { id: 'tr-1', amount: 15000, shiftId: 'sshift-2', shiftBusinessDate: '2026-12-11' },
        { id: 'tr-2', amount: 8000, shiftId: 'sshift-1', shiftBusinessDate: '2026-12-10' }
      ],
      payments: [
        { id: 'pm-1', amount: 4000, shiftId: 'sshift-2', shiftBusinessDate: '2026-12-11' },
        { id: 'pm-keep', amount: 1000, shiftId: 'sshift-1', shiftBusinessDate: '2026-12-10' }
      ]
    };
    const purchases = [
      {
        id: 'pur-1',
        supplierId: 'sup-del-1',
        totalAmount: 12000,
        paidAmount: 6000,
        shiftId: 'sshift-2',
        shiftBusinessDate: '2026-12-11',
        payments: [{ id: 'pp-1', amount: 6000, shiftId: 'sshift-2', shiftBusinessDate: '2026-12-11' }]
      },
      {
        id: 'pur-outside',
        supplierId: 'sup-del-1',
        totalAmount: 10000,
        paidAmount: 7000,
        remainingAmount: 3000,
        paymentStatus: 'partial',
        shiftId: 'sshift-1',
        payments: [
          { id: 'pp-old', amount: 4000, shiftId: 'sshift-1' },
          { id: 'pp-del', amount: 3000, shiftId: 'sshift-2' }
        ]
      }
    ];

    const res = applyDeleteSupplierDailyShift({
      supplier,
      purchases,
      targetId: 'sshift-2',
      isOpen: false
    });
    expect(res.ok).toBe(true);
    expect(res.updatedSupplier.dailyClosings).toHaveLength(1);
    expect(res.updatedSupplier.dailyClosings[0].id).toBe('sdclose-1');
    expect(res.updatedSupplier.dailyShift).toMatchObject({
      isActive: false,
      businessDate: '2026-12-10',
      lastClosedDate: '2026-12-10'
    });
    // Transfers & payments from sshift-2 removed; sshift-1 preserved
    expect(res.deletedTransfersCount).toBe(1);
    expect(res.deletedTransfers[0].id).toBe('tr-1');
    expect(res.updatedSupplier.transfers).toHaveLength(1);
    expect(res.updatedSupplier.transfers[0].id).toBe('tr-2');
    expect(res.deletedPaymentsCount).toBe(1);
    expect(res.deletedPayments[0].id).toBe('pm-1');
    expect(res.updatedSupplier.payments).toHaveLength(1);
    expect(res.updatedSupplier.payments[0].id).toBe('pm-keep');
    // Shift purchase marked for full deletion & outside purchase only has sshift-2 installment stripped
    expect(res.deletedPurchasesCount).toBe(1);
    expect(res.deletedPurchases[0].id).toBe('pur-1');
    expect(res.removedPurchasePayments).toHaveLength(1);
    expect(res.removedPurchasePayments[0].id).toBe('pp-del');
    expect(res.updatedPurchasesList).toHaveLength(1);
    expect(res.updatedPurchasesList[0]).toMatchObject({
      id: 'pur-outside',
      paidAmount: 4000,
      remainingAmount: 6000,
      paymentStatus: 'partial'
    });
    expect(res.updatedPurchasesList[0].payments).toHaveLength(1);

    const missingRes = applyDeleteSupplierDailyShift({
      supplier,
      purchases,
      targetId: 'non-existent',
      isOpen: false
    });
    expect(missingRes.ok).toBe(false);
  });

  it('includes shift-registered numbers with 0 recharge balance in single-shift and full-day WhatsApp invoices without cross-shift leakage', () => {
    const client = {
      id: 'c-zero-wa',
      name: 'محمد دريقه',
      commissionMode: 'deduct',
      commissionPercent: '0.994',
      dailyShift: {
        isActive: true,
        shiftId: 'cshift-open-now',
        sequenceNumber: 2,
        title: 'يومية 2',
        businessDate: '2026-12-11',
        businessDateLabel: 'الجمعة، 11 ديسمبر 2026',
        startedAt: '2026-12-11T10:00:00.000Z'
      },
      dailyClosings: [
        {
          id: 'cdclose-prev',
          shiftId: 'cshift-closed-prev',
          sequenceNumber: 1,
          title: 'يومية 1',
          businessDate: '2026-12-11',
          businessDateLabel: 'الجمعة، 11 ديسمبر 2026',
          startedAt: '2026-12-11T07:00:00.000Z',
          endedAt: '2026-12-11T09:30:00.000Z',
          commissionMode: 'deduct',
          commissionPercent: '0.994'
        }
      ],
      wallets: [
        { id: 'w-recharged', phoneNumber: '01011112222', label: 'مشحون', shiftId: 'cshift-open-now', createdAt: '2026-12-11T10:05:00.000Z' },
        { id: 'w-zero-1', phoneNumber: '01038172912', label: 'صبرين بدري', shiftId: 'cshift-open-now', createdAt: '2026-12-11T10:06:00.000Z' },
        { id: 'w-zero-legacy', phoneNumber: '01029514136', label: 'وهيبة', createdAt: '2026-12-11T10:07:00.000Z' },
        { id: 'w-other-shift-zero', phoneNumber: '01099990000', label: 'رقم يومية 1', shiftId: 'cshift-closed-prev', createdAt: '2026-12-11T07:10:00.000Z' }
      ]
    };

    const transactions = [
      {
        id: 'tx-r-1',
        type: 'recharge',
        customerId: 'c-zero-wa',
        walletId: 'w-recharged',
        walletPhone: '01011112222',
        rawAmount: 10000,
        amount: 10000,
        shiftId: 'cshift-open-now',
        date: '2026-12-11T10:15:00.000Z'
      }
    ];

    const { shiftCards, unshiftedItems } = buildEntityDayShiftsAndUnshifted({
      entity: client,
      transactions,
      dayKey: '2026-12-11',
      kind: 'client',
      commissionMode: 'deduct',
      commissionPercent: '0.994'
    });

    expect(shiftCards).toHaveLength(2);
    const closedCard = shiftCards[0];
    const openCard = shiftCards[1];

    // Closed shift had 0 recharges but 1 registered number -> must list it with 0 ج.م instead of empty message
    const closedWa = buildClientSingleShiftWhatsApp({
      clientName: client.name,
      shiftCard: closedCard,
      currentRemainingDebt: 9940
    });
    expect(closedWa).toContain('1. شحن \u2066010 9999 0000\u2069: 0 ج.م');
    expect(closedWa).not.toContain('لا توجد عمليات مسجلة في هذه اليومية');
    expect(closedWa).not.toContain('010 3817 2912');

    // Open shift lists recharged number + both zero-recharge numbers, without leaking shift 1's number
    const openWa = buildClientSingleShiftWhatsApp({
      clientName: client.name,
      shiftCard: openCard,
      currentRemainingDebt: 9940
    });
    expect(openWa).toContain('1. شحن \u2066010 1111 2222\u2069: 10,000 ج.م');
    expect(openWa).toContain('2. شحن \u2066010 3817 2912\u2069: 0 ج.م');
    expect(openWa).toContain('3. شحن \u2066010 2951 4136\u2069: 0 ج.م');
    expect(openWa).not.toContain('4. شحن');
    expect(openWa).not.toContain('010 9999 0000');
    expect(openWa).toContain('إجمالي مبلغ اليومية بالكامل (قبل العمولة — 1 عملية): 10,000 ج.م');

    // Full-day report includes zero-recharge numbers under their respective shifts
    const fullDayWa = buildClientFullDayWhatsApp({
      clientName: client.name,
      dayKey: '2026-12-11',
      dayLabel: 'الجمعة، 11 ديسمبر 2026',
      shiftCards,
      unshiftedItems,
      currentRemainingDebt: 9940
    });
    expect(fullDayWa).toContain('1. شحن \u2066010 9999 0000\u2069: 0 ج.م');
    expect(fullDayWa).toContain('2. شحن \u2066010 3817 2912\u2069: 0 ج.م');
    expect(fullDayWa).toContain('3. شحن \u2066010 2951 4136\u2069: 0 ج.م');
  });

  it('orders buildClientShiftFilterOptions strictly from newest to oldest by businessDate even when endedAt differs', () => {
    const client = {
      id: 'c-sort',
      name: 'عميل مرتب',
      dailyShift: {
        isActive: true,
        shiftId: 's-open',
        title: 'يومية اليوم',
        businessDate: '2026-12-15',
        startedAt: '2026-12-15T08:00:00.000Z'
      },
      dailyClosings: [
        {
          id: 'c-old-day-closed-late',
          shiftId: 's-old',
          title: 'يومية 10 ديسمبر',
          businessDate: '2026-12-10',
          startedAt: '2026-12-10T09:00:00.000Z',
          endedAt: '2026-12-14T20:00:00.000Z' // moved/closed later
        },
        {
          id: 'c-mid-day',
          shiftId: 's-mid',
          title: 'يومية 12 ديسمبر',
          businessDate: '2026-12-12',
          startedAt: '2026-12-12T09:00:00.000Z',
          endedAt: '2026-12-12T18:00:00.000Z'
        },
        {
          id: 'c-newer-day-moved',
          shiftId: 's-newer',
          title: 'يومية 14 ديسمبر',
          businessDate: '2026-12-14',
          startedAt: '2026-12-11T09:00:00.000Z',
          endedAt: '2026-12-11T15:00:00.000Z' // older timestamp but newer businessDate
        }
      ]
    };

    const options = buildClientShiftFilterOptions(client);
    expect(options.map(o => o.value)).toEqual([
      's-open',
      'c-newer-day-moved',
      'c-mid-day',
      'c-old-day-closed-late'
    ]);
  });

  it('resolves searched phone numbers to their owning shift(s) so search reveals them automatically', () => {
    const client = {
      id: 'c-search',
      name: 'محمد دريقه',
      wallets: [
        { id: 'w-open', phoneNumber: '01011111111', label: 'خط اليومية المفتوحة', shiftId: 's-open' },
        { id: 'w-closed', phoneNumber: '01038172912', label: 'صبرين بدري', shiftId: 's-1' },
        { id: 'w-dup-1', phoneNumber: '01055556666', label: 'مكرر 1', shiftId: 's-1' },
        { id: 'w-dup-2', phoneNumber: '01055556666', label: 'مكرر 2', shiftId: 's-open' }
      ],
      dailyShift: {
        isActive: true,
        shiftId: 's-open',
        title: 'يومية 2',
        businessDate: '2026-12-15',
        startedAt: '2026-12-15T09:00:00.000Z'
      },
      dailyClosings: [
        {
          id: 'c-1',
          shiftId: 's-1',
          title: 'يومية 1',
          businessDate: '2026-12-10',
          startedAt: '2026-12-10T09:00:00.000Z',
          endedAt: '2026-12-10T18:00:00.000Z'
        }
      ]
    };

    // Single-shift phone match auto-selects that closed shift
    const singleMatch = resolveClientSearchWalletsAndShifts({
      client,
      wallets: client.wallets,
      transactions: [],
      query: '01038172912'
    });
    expect(singleMatch.hasWalletMatches).toBe(true);
    expect(singleMatch.matchedWallets.map(w => w.id)).toEqual(['w-closed']);
    expect(singleMatch.autoShiftValue).toBe('c-1');
    expect(singleMatch.matchedShiftOptions).toHaveLength(1);
    expect(singleMatch.shiftByWalletId['w-closed'][0].title).toBe('يومية 1');

    // Multi-shift phone match reveals all shifts and labels each occurrence
    const multiMatch = resolveClientSearchWalletsAndShifts({
      client,
      wallets: client.wallets,
      transactions: [],
      query: '01055556666'
    });
    expect(multiMatch.hasWalletMatches).toBe(true);
    expect(multiMatch.matchedWallets.map(w => w.id)).toEqual(['w-dup-1', 'w-dup-2']);
    expect(multiMatch.autoShiftValue).toBe('all');
    expect(multiMatch.shiftByWalletId['w-dup-1'][0].value).toBe('c-1');
    expect(multiMatch.shiftByWalletId['w-dup-2'][0].value).toBe('s-open');

    // Client-name search leaves wallet shift filter untouched
    const nameOnly = resolveClientSearchWalletsAndShifts({
      client,
      wallets: client.wallets,
      transactions: [],
      query: 'محمد دريقه'
    });
    expect(nameOnly.hasWalletMatches).toBe(false);
    expect(nameOnly.autoShiftValue).toBeNull();
  });

  it('orders shift WhatsApp lines strictly according to shiftWallets order (رقم 1, رقم 2, رقم 3) including zero wallets in-place', () => {
    const client = {
      id: 'c-order',
      name: 'أحمد الترتيب',
      wallets: [
        { id: 'w-1', phoneNumber: '01011110001', shiftId: 's-1', createdAt: '2026-12-10T09:05:00.000Z' },
        { id: 'w-2', phoneNumber: '01011110002', shiftId: 's-1', createdAt: '2026-12-10T09:06:00.000Z' },
        { id: 'w-3', phoneNumber: '01011110003', shiftId: 's-1', createdAt: '2026-12-10T09:07:00.000Z' }
      ],
      dailyShift: {
        isActive: true,
        shiftId: 's-1',
        sequenceNumber: 1,
        title: 'يومية 1',
        businessDate: '2026-12-10',
        startedAt: '2026-12-10T09:00:00.000Z'
      },
      dailyClosings: []
    };

    const transactions = [
      // First recharge happens on w-3, then w-2, while w-1 has 0 EGP
      {
        id: 'tx-r1',
        type: 'recharge',
        customerId: 'c-order',
        walletId: 'w-3',
        walletPhone: '01011110003',
        shiftId: 's-1',
        amount: 3000,
        rawAmount: 3000,
        date: '2026-12-10T10:00:00.000Z'
      },
      {
        id: 'tx-r2',
        type: 'recharge',
        customerId: 'c-order',
        walletId: 'w-2',
        walletPhone: '01011110002',
        shiftId: 's-1',
        amount: 5000,
        rawAmount: 5000,
        date: '2026-12-10T11:00:00.000Z'
      },
      {
        id: 'tx-r3',
        type: 'recharge',
        customerId: 'c-order',
        walletId: 'w-3',
        walletPhone: '01011110003',
        shiftId: 's-1',
        amount: 2000,
        rawAmount: 2000,
        date: '2026-12-10T12:00:00.000Z'
      }
    ];

    const summary = buildEntityDayShiftsAndUnshifted({
      entity: client,
      kind: 'client',
      transactions,
      dayKey: '2026-12-10'
    });

    const msg = buildClientSingleShiftWhatsApp({
      clientName: client.name,
      shiftCard: summary.shiftCards[0],
      clientWallets: client.wallets
    });

    const idx1 = msg.indexOf('010 1111 0001');
    const idx2 = msg.indexOf('010 1111 0002');
    const idx3 = msg.indexOf('010 1111 0003');
    expect(idx1).toBeGreaterThan(-1);
    expect(idx2).toBeGreaterThan(idx1);
    expect(idx3).toBeGreaterThan(idx2);
    expect(msg).toContain('1. شحن \u2066010 1111 0001\u2069: 0 ج.م');
    expect(msg).toContain('2. شحن \u2066010 1111 0002\u2069: 5,000 ج.م');
    expect(msg).toContain('3. شحن \u2066010 1111 0003\u2069: 5,000 ج.م');
    expect(msg).toContain('10,000');
  });

  it('audits shift WhatsApp payloads and flags + strips foreign numbers not belonging to shiftWallets', () => {
    const cleanShiftCard = {
      shiftId: 's-audit',
      title: 'يومية 1',
      businessDate: '2026-12-10',
      shiftWallets: [
        { id: 'w-a', phoneNumber: '01022220001', shiftId: 's-audit' },
        { id: 'w-b', phoneNumber: '01022220002', shiftId: 's-audit' }
      ],
      items: [
        {
          id: 'tx-ok',
          kind: 'recharge',
          walletId: 'w-a',
          phone: '01022220001',
          rawAmount: 4000,
          amount: 4000,
          date: '2026-12-10T10:00:00.000Z'
        },
        {
          id: 'tx-stray',
          kind: 'recharge',
          walletId: 'w-foreign',
          phone: '01099998888',
          rawAmount: 7500,
          amount: 7500,
          date: '2026-12-10T11:00:00.000Z'
        }
      ],
      rawRechargesAmount: 11500,
      netRechargesAmount: 11500,
      rechargesCount: 2,
      paymentsCount: 0,
      paymentsTotal: 0
    };

    const audit = auditClientShiftWhatsApp({ shiftCard: cleanShiftCard });
    expect(audit.isValid).toBe(false);
    expect(audit.extraneousPhones).toEqual(['01099998888']);
    expect(audit.expectedRawTotal).toBe(11500);
    expect(audit.verifiedRawTotal).toBe(4000);
    expect(audit.verifiedShiftCard.rawRechargesAmount).toBe(4000);
    expect(audit.verifiedShiftCard.items).toHaveLength(1);

    const verifiedMsg = buildClientSingleShiftWhatsApp({
      clientName: 'عميل تدقيق',
      shiftCard: audit.verifiedShiftCard
    });
    expect(verifiedMsg).toContain('1. شحن \u2066010 2222 0001\u2069: 4,000 ج.م');
    expect(verifiedMsg).toContain('2. شحن \u2066010 2222 0002\u2069: 0 ج.م');
    expect(verifiedMsg).not.toContain('010 9999 8888');
    expect(verifiedMsg).not.toContain('01099998888');

    const fullDayAudit = auditClientFullDayWhatsApp({
      shiftCards: [audit.verifiedShiftCard]
    });
    expect(fullDayAudit.isValid).toBe(true);
    expect(fullDayAudit.issues).toEqual([]);
  });

  it('prevents reopened shift from sweeping post-close unshifted wallets or transactions', () => {
    const client = {
      id: 'c-reopen',
      name: 'عميل إعادة فتح',
      wallets: [
        { id: 'w-orig', phoneNumber: '01033330001', shiftId: 's-1', createdAt: '2026-12-10T09:10:00.000Z' },
        // Wallet created AFTER original closing time without shiftId should stay unshifted
        { id: 'w-later', phoneNumber: '01044440002', shiftId: null, createdAt: '2026-12-10T14:00:00.000Z' }
      ],
      dailyShift: {
        isActive: true,
        shiftId: 's-1',
        sequenceNumber: 1,
        title: 'يومية 1',
        businessDate: '2026-12-10',
        startedAt: '2026-12-10T09:00:00.000Z',
        reopenedFromEndedAt: '2026-12-10T12:00:00.000Z'
      },
      dailyClosings: []
    };

    const transactions = [
      {
        id: 'tx-inside',
        type: 'recharge',
        customerId: 'c-reopen',
        walletId: 'w-orig',
        walletPhone: '01033330001',
        shiftId: 's-1',
        amount: 2000,
        rawAmount: 2000,
        date: '2026-12-10T10:00:00.000Z'
      },
      {
        id: 'tx-after-close',
        type: 'recharge',
        customerId: 'c-reopen',
        walletId: 'w-later',
        walletPhone: '01044440002',
        shiftId: null,
        amount: 9000,
        rawAmount: 9000,
        date: '2026-12-10T14:30:00.000Z'
      }
    ];

    const dayView = buildEntityDayShiftsAndUnshifted({
      entity: client,
      kind: 'client',
      transactions,
      dayKey: '2026-12-10'
    });

    const shift1Card = dayView.shiftCards.find(sc => sc.shiftId === 's-1');
    expect(shift1Card).toBeDefined();
    expect(shift1Card.shiftWallets.map(w => w.id)).toEqual(['w-orig']);
    expect(shift1Card.rawRechargesAmount).toBe(2000);
    expect(dayView.unshiftedItems).toHaveLength(1);
    expect(dayView.unshiftedItems[0].rawAmount).toBe(9000);
  });

  it('prevents duplicate rapid operations while allowing distinct or delayed operations', () => {
    const guardMap = new Map();
    const sig1 = buildOperationSignature('recharge', ['w-1', 5000, 'cash']);
    const sig2 = buildOperationSignature('recharge', ['w-1', 5000.0001, 'CASH ']);
    const sigOther = buildOperationSignature('recharge', ['w-1', 6000, 'cash']);

    expect(sig1).toBe(sig2);
    expect(tryClaimOperation(guardMap, sig1, 10000)).toBe(true);
    // Immediate or delayed accidental double submission (< 5000ms default window) is blocked
    expect(tryClaimOperation(guardMap, sig2, 10500)).toBe(false);
    expect(tryClaimOperation(guardMap, sig2, 14999)).toBe(false);
    // Different amount is allowed immediately
    expect(tryClaimOperation(guardMap, sigOther, 10600)).toBe(true);
    // After default dedup window expires (>= 5000ms), same operation is allowed again
    expect(tryClaimOperation(guardMap, sig1, 15000)).toBe(true);

    const idA = createUniqueId('tx');
    const idB = createUniqueId('tx');
    expect(idA.startsWith('tx-')).toBe(true);
    expect(idB.startsWith('tx-')).toBe(true);
    expect(idA).not.toBe(idB);
  });

  it('recalculates closed client daily shift totals, snapshot, and closing balance when a shift operation is deleted', () => {
    const client = {
      id: 'c-del-op',
      name: 'عميل تعديل اليومية',
      commissionMode: 'deduct',
      commissionPercent: '0.994',
      wallets: [
        { id: 'w-del-1', phoneNumber: '01094474870', shiftId: 's-closed-1' }
      ],
      dailyClosings: [
        {
          id: 'cdclose-1',
          shiftId: 's-closed-1',
          title: 'يومية 1',
          businessDate: '2026-12-08',
          startedAt: '2026-12-08T04:24:00.000Z',
          endedAt: '2026-12-08T14:49:00.000Z',
          commissionMode: 'deduct',
          commissionPercent: '0.994',
          dayRechargesCount: 2,
          dayRawRechargesAmount: 30000,
          dayRechargesAmount: 29820,
          dayPaymentsAmount: 5000,
          closingRemainingDebt: 34820, // includes 10,000 carried prior debt + 29,820 - 5,000
          closingCreditExcess: 0,
          operationsSnapshot: [
            { id: 'tx-del-rc1', kind: 'recharge', rawAmount: 10000, amount: 9940, walletId: 'w-del-1', phone: '01094474870' },
            { id: 'tx-del-rc2', kind: 'recharge', rawAmount: 20000, amount: 19880, walletId: 'w-del-1', phone: '01094474870' },
            { id: 'tx-del-pay', kind: 'payment', amount: 5000, paymentMethod: 'cash' }
          ]
        },
        {
          id: 'cdclose-other',
          shiftId: 's-closed-other',
          title: 'يومية 2',
          businessDate: '2026-12-07',
          startedAt: '2026-12-07T08:00:00.000Z',
          endedAt: '2026-12-07T18:00:00.000Z',
          dayRechargesCount: 1,
          dayRawRechargesAmount: 10000,
          dayRechargesAmount: 10000,
          dayPaymentsAmount: 0,
          closingRemainingDebt: 10000,
          closingCreditExcess: 0,
          operationsSnapshot: [
            { id: 'tx-other-rc', kind: 'recharge', rawAmount: 10000, amount: 10000, walletId: 'w-del-1' }
          ]
        }
      ]
    };

    const transactions = [
      {
        id: 'tx-del-rc1',
        type: 'recharge',
        customerId: 'c-del-op',
        walletId: 'w-del-1',
        walletPhone: '01094474870',
        shiftId: 's-closed-1',
        hasPresetClientCommission: true,
        clientCommissionMode: 'deduct',
        clientCommissionFactor: '0.994',
        rawAmount: 10000,
        amount: 9940,
        date: '2026-12-08T05:00:00.000Z'
      },
      {
        id: 'tx-del-rc2',
        type: 'recharge',
        customerId: 'c-del-op',
        walletId: 'w-del-1',
        walletPhone: '01094474870',
        shiftId: 's-closed-1',
        hasPresetClientCommission: true,
        clientCommissionMode: 'deduct',
        clientCommissionFactor: '0.994',
        rawAmount: 20000,
        amount: 19880,
        date: '2026-12-08T06:00:00.000Z'
      },
      {
        id: 'tx-del-pay',
        type: 'client_payment',
        customerId: 'c-del-op',
        shiftId: 's-closed-1',
        amount: 5000,
        date: '2026-12-08T07:00:00.000Z'
      },
      {
        id: 'tx-other-rc',
        type: 'recharge',
        customerId: 'c-del-op',
        walletId: 'w-del-1',
        shiftId: 's-closed-other',
        rawAmount: 10000,
        amount: 10000,
        date: '2026-12-07T10:00:00.000Z'
      }
    ];

    // 1. Delete first recharge (10,000 raw / 9,940 net)
    const afterRcDeleteClosings = applyRemoveOperationFromClientClosings({
      client,
      deletedOps: [transactions[0]],
      transactionsBefore: transactions,
      commissionMode: 'deduct',
      commissionPercent: '0.994'
    });

    const updatedShift1 = afterRcDeleteClosings.find(c => c.id === 'cdclose-1');
    const untouchedShift2 = afterRcDeleteClosings.find(c => c.id === 'cdclose-other');
    expect(updatedShift1.dayRechargesCount).toBe(1);
    expect(updatedShift1.dayRawRechargesAmount).toBe(20000);
    expect(updatedShift1.dayRechargesAmount).toBe(19880);
    expect(updatedShift1.dayPaymentsAmount).toBe(5000);
    expect(updatedShift1.closingRemainingDebt).toBe(24880); // 34,820 - 9,940
    expect(updatedShift1.operationsSnapshot.map(op => op.id)).toEqual(['tx-del-rc2', 'tx-del-pay']);
    expect(untouchedShift2.closingRemainingDebt).toBe(10000);

    // 2. Now delete the 5,000 payment from that same closed shift -> debt increases by 5,000 back
    const afterPayDeleteClosings = applyRemoveOperationFromClientClosings({
      client: { ...client, dailyClosings: afterRcDeleteClosings },
      deletedOps: [transactions[2]],
      transactionsBefore: transactions.filter(t => t.id !== 'tx-del-rc1'),
      commissionMode: 'deduct',
      commissionPercent: '0.994'
    });
    const shift1AfterPayDel = afterPayDeleteClosings.find(c => c.id === 'cdclose-1');
    expect(shift1AfterPayDel.dayPaymentsAmount).toBe(0);
    expect(shift1AfterPayDel.closingRemainingDebt).toBe(29880);
  });

  it('recalculates closed supplier daily shift totals, snapshot, and closing net balance on operation deletion', () => {
    const supplier = {
      id: 'sup-del-op',
      name: 'محمد المصري',
      transfers: [
        { id: 'tr-1', shiftId: 'sup-s1', amount: 40000, immediatePaid: 0, paymentStatus: 'deferred', date: '2026-12-08T10:00:00.000Z' },
        { id: 'tr-2', shiftId: 'sup-s1', amount: 15000, immediatePaid: 0, paymentStatus: 'deferred', date: '2026-12-08T11:00:00.000Z' }
      ],
      payments: [
        { id: 'sp-1', shiftId: 'sup-s1', amount: 20000, date: '2026-12-08T12:00:00.000Z' }
      ],
      dailyClosings: [
        {
          id: 'sdclose-1',
          shiftId: 'sup-s1',
          title: 'يومية 1',
          businessDate: '2026-12-08',
          startedAt: '2026-12-08T09:00:00.000Z',
          endedAt: '2026-12-08T15:00:00.000Z',
          dayOperationsCount: 2,
          dayOperationsAmount: 55000,
          dayPaymentsAmount: 20000,
          closingNetBalance: 35000,
          closingRemainingCreditor: 35000,
          closingDebtorBalance: 0,
          operationsSnapshot: [
            { id: 'tr-1', kind: 'transfer', amount: 40000, immediatePaid: 0 },
            { id: 'tr-2', kind: 'transfer', amount: 15000, immediatePaid: 0 },
            { id: 'sp-1', kind: 'payment', amount: 20000 }
          ]
        }
      ]
    };

    // Delete tr-1 (40,000) -> remaining transfer 15,000 vs paid 20,000 => net flips to -5,000 (debtor!)
    const nextClosings = applyRemoveOperationFromSupplierClosings({
      supplier,
      deletedIds: ['tr-1'],
      purchasesBefore: [],
      purchasesAfter: []
    });

    const updated = nextClosings[0];
    expect(updated.dayOperationsCount).toBe(1);
    expect(updated.dayOperationsAmount).toBe(15000);
    expect(updated.dayPaymentsAmount).toBe(20000);
    expect(updated.closingNetBalance).toBe(-5000);
    expect(updated.closingRemainingCreditor).toBe(0);
    expect(updated.closingDebtorBalance).toBe(5000);
    expect(updated.operationsSnapshot.map(op => op.id)).toEqual(['tr-2', 'sp-1']);
  });

  it('never leaks an unused wallet from another shift into the current shift filter even if stale tx references it', () => {
    const client = {
      id: 'c-reroute-vis',
      name: 'عميل تحويل مسار',
      wallets: [
        { id: 'w-s1', phoneNumber: '01022222222', label: 'رقم من يومية 1', shiftId: 's-1' },
        { id: 'w-s2-src', phoneNumber: '01011111111', label: 'رقم يومية 2', shiftId: 's-2' }
      ],
      dailyShift: {
        isActive: true,
        shiftId: 's-2',
        title: 'يومية 2',
        businessDate: '2026-12-10',
        startedAt: '2026-12-10T09:00:00.000Z'
      },
      dailyClosings: [
        {
          id: 'cd-1',
          shiftId: 's-1',
          title: 'يومية 1',
          businessDate: '2026-12-09',
          startedAt: '2026-12-09T09:00:00.000Z',
          endedAt: '2026-12-09T18:00:00.000Z'
        }
      ]
    };

    const transactions = [
      { id: 'tx-1', type: 'recharge', customerId: 'c-reroute-vis', walletId: 'w-s1', walletPhone: '01022222222', shiftId: 's-2', amount: 5000, date: '2026-12-10T10:00:00.000Z' }
    ];

    const resS2 = filterClientWalletsByShift({
      client,
      wallets: client.wallets,
      transactions,
      shiftFilterValue: 's-2'
    });
    expect(resS2.wallets.map(w => w.id)).toEqual(['w-s2-src']);
  });

  it('updates closed client daily shift snapshot, target wallet, and totals when rerouting a closed-shift recharge', () => {
    const client = {
      id: 'c-close-reroute',
      name: 'عميل يومية مغلقة',
      wallets: [
        { id: 'w-1', phoneNumber: '01011111111', label: 'رقم 1', shiftId: 's-closed' },
        { id: 'w-2', phoneNumber: '01022222222', label: 'رقم 2', shiftId: 's-closed' }
      ],
      dailyClosings: [
        {
          id: 'cd-closed',
          shiftId: 's-closed',
          title: 'يومية 1',
          businessDate: '2026-12-09',
          startedAt: '2026-12-09T09:00:00.000Z',
          endedAt: '2026-12-09T18:00:00.000Z',
          commissionMode: 'none',
          commissionPercent: '1',
          dayRechargesCount: 1,
          dayRawRechargesAmount: 10000,
          dayRechargesAmount: 10000,
          dayPaymentsAmount: 0,
          closingRemainingDebt: 10000,
          closingCreditExcess: 0,
          operationsSnapshot: [
            {
              id: 'tx-c1',
              kind: 'recharge',
              walletId: 'w-1',
              phone: '01011111111',
              label: 'رقم 1',
              rawAmount: 10000,
              amount: 10000
            }
          ]
        }
      ]
    };

    const origTx = {
      id: 'tx-c1',
      type: 'recharge',
      customerId: 'c-close-reroute',
      walletId: 'w-1',
      walletPhone: '01011111111',
      walletLabel: 'رقم 1',
      shiftId: 's-closed',
      rawAmount: 10000,
      amount: 10000,
      date: '2026-12-09T11:00:00.000Z'
    };
    const updatedTx = {
      ...origTx,
      walletId: 'w-2',
      walletPhone: '01022222222',
      walletLabel: 'رقم 2',
      rawAmount: 12000,
      amount: 12000,
      supplierName: 'مورد جديد',
      rerouteNote: 'تم تحويل مسار الشحنة'
    };

    const nextClosings = applyRerouteToClientClosings({
      client,
      originalTx: origTx,
      updatedTx,
      transactionsBefore: [origTx],
      transactionsAfter: [updatedTx],
      commissionMode: 'none',
      commissionPercent: '1'
    });

    const updatedClosing = nextClosings[0];
    expect(updatedClosing.dayRechargesCount).toBe(1);
    expect(updatedClosing.dayRawRechargesAmount).toBe(12000);
    expect(updatedClosing.dayRechargesAmount).toBe(12000);
    expect(updatedClosing.closingRemainingDebt).toBe(12000);
    expect(updatedClosing.operationsSnapshot[0].walletId).toBe('w-2');
    expect(updatedClosing.operationsSnapshot[0].phone).toBe('01022222222');
    expect(updatedClosing.operationsSnapshot[0].supplierName).toBe('مورد جديد');
  });
});
