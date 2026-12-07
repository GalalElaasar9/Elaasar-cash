import { describe, it, expect } from 'vitest';
import {
  createDailyShiftSession,
  closeDailyShiftSession
} from '../src/utils/formatters.js';
import {
  buildEntityDayShiftsAndUnshifted,
  buildClientSingleShiftWhatsApp,
  buildClientFullDayWhatsApp,
  buildSupplierSingleShiftWhatsApp,
  buildSupplierFullDayWhatsApp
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
});
