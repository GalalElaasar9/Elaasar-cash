import { describe, it, expect } from 'vitest';
import {
  createDailyShiftSession,
  closeDailyShiftSession,
  reopenClosedDailyShiftSession
} from '../src/utils/formatters.js';
import {
  buildEntityDayShiftsAndUnshifted,
  buildClientSingleShiftWhatsApp,
  buildClientFullDayWhatsApp,
  buildSupplierSingleShiftWhatsApp,
  buildSupplierFullDayWhatsApp,
  buildClientShiftFilterOptions,
  filterClientWalletsByShift
} from '../src/utils/entityDetails.js';
import { canAccessTab } from '../src/utils/securityPermissions.js';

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
});
