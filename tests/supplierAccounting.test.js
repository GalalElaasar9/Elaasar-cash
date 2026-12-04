import { describe, it, expect } from 'vitest';
import {
  computeSupplierAccounts,
  computeTotalSupplierDebt,
  buildSupplierTransfersFeed,
  buildSupplierWhatsAppStatement,
  buildSupplierDailyShiftCloseSummary
} from '../src/utils/supplierAccounting.js';

describe('Supplier Accounting & Financial Linkage Logic', () => {
  it('classifies Creditor (دائن), Debtor (مدين), and Settled (عادي) suppliers accurately', () => {
    const suppliers = [
      {
        id: 'sup-creditor',
        name: 'مورد دائن',
        transfers: [
          { id: 't1', amount: 10000, paymentStatus: 'deferred', date: '2026-12-01T10:00:00Z' }
        ],
        payments: [
          { id: 'p1', amount: 4000, isDebtorCollection: false, date: '2026-12-01T12:00:00Z' }
        ]
      },
      {
        id: 'sup-debtor',
        name: 'مورد مدين',
        transfers: [
          { id: 't2', amount: 3000, paymentStatus: 'deferred', date: '2026-12-01T10:00:00Z' }
        ],
        payments: [
          { id: 'p2', amount: 5000, isDebtorCollection: false, date: '2026-12-01T12:00:00Z' }
        ]
      },
      {
        id: 'sup-settled',
        name: 'مورد خالص',
        transfers: [
          { id: 't3', amount: 2500, paymentStatus: 'paid', supplierPaidAmount: 2500, date: '2026-12-01T10:00:00Z' }
        ],
        payments: []
      }
    ];

    const accounts = computeSupplierAccounts({ suppliers, purchases: [] });
    const creditor = accounts.find(a => a.supplier.id === 'sup-creditor');
    const debtor = accounts.find(a => a.supplier.id === 'sup-debtor');
    const settled = accounts.find(a => a.supplier.id === 'sup-settled');

    expect(creditor.effectiveType).toBe('دائن');
    expect(creditor.remainingCreditor).toBe(6000);
    expect(creditor.debtorBalance).toBe(0);

    expect(debtor.effectiveType).toBe('مدين');
    expect(debtor.debtorBalance).toBe(2000);
    expect(debtor.remainingCreditor).toBe(0);

    expect(settled.effectiveType).toBe('عادي');
    expect(settled.netBalance).toBe(0);
  });

  it('reduces debtor balance correctly when collecting from a مدين supplier', () => {
    const suppliers = [
      {
        id: 'sup-1',
        name: 'أبو كريم',
        transfers: [
          { id: 't1', amount: 5000, paymentStatus: 'deferred', date: '2026-12-01T09:00:00Z' }
        ],
        payments: [
          // Paid 8,000 -> supplier owes shop 3,000 (مدين)
          { id: 'p1', amount: 8000, isDebtorCollection: false, date: '2026-12-01T10:00:00Z' },
          // Shop collects 3,000 back -> net becomes 0 (عادي)
          { id: 'p2', amount: 3000, isDebtorCollection: true, date: '2026-12-01T11:00:00Z' }
        ]
      }
    ];

    const [account] = computeSupplierAccounts({ suppliers, purchases: [] });
    expect(account.allOwed).toBe(5000);
    expect(account.allPaid).toBe(5000);
    expect(account.netBalance).toBe(0);
    expect(account.effectiveType).toBe('عادي');
    expect(account.chronologicalSteps.map(s => s.balanceAfter)).toEqual([5000, -3000, 0]);
  });

  it('prevents double-counting cash_liquidity purchases linked via purchaseId', () => {
    const purchases = [
      {
        id: 'pur-liq-1',
        invoiceNumber: 'CASH-1001',
        type: 'cash_liquidity',
        supplierId: 'sup-1',
        supplierName: 'المورد السريع',
        totalAmount: 10000,
        paidAmount: 2000,
        remainingAmount: 8000,
        date: '2026-12-02T10:00:00Z'
      }
    ];
    const suppliers = [
      {
        id: 'sup-1',
        name: 'المورد السريع',
        // CashContext.addPurchase automatically pushes a linked mirror transfer with purchaseId!
        transfers: [
          {
            id: 'tr-liq-1',
            purchaseId: 'pur-liq-1',
            amount: 10000,
            paymentStatus: 'partial',
            supplierPaidAmount: 2000,
            date: '2026-12-02T10:00:00Z'
          },
          // Also an independent client transfer of 5,000 deferred
          {
            id: 'tr-client-1',
            amount: 5000,
            paymentStatus: 'deferred',
            date: '2026-12-02T11:00:00Z'
          }
        ],
        payments: [
          // Explicit payment via SupplierAccountsView reducing remaining debt by 1,500
          { id: 'pay-1', amount: 1500, isDebtorCollection: false, date: '2026-12-02T12:00:00Z' }
        ]
      }
    ];

    const [acc] = computeSupplierAccounts({ suppliers, purchases });
    // Should be 10,000 + 5,000 = 15,000 (NOT 25,000!)
    expect(acc.allOwed).toBe(15000);
    // Should be 2,000 + 1,500 = 3,500 (NOT 5,500!)
    expect(acc.allPaid).toBe(3500);
    // Net remaining = 11,500
    expect(acc.remainingCreditor).toBe(11500);

    const globalTotals = computeTotalSupplierDebt(suppliers, purchases);
    expect(globalTotals.totalSupplierDebt).toBe(11500);
  });

  it('includes invoice-only suppliers and excludes general_expense entries', () => {
    const purchases = [
      {
        id: 'pur-goods',
        type: 'inventory_goods',
        supplierName: 'تاجر جملة غير مسجل',
        totalAmount: 12000,
        paidAmount: 7000,
        remainingAmount: 5000,
        date: '2026-12-02T09:00:00Z'
      },
      {
        id: 'pur-exp',
        type: 'general_expense',
        supplierName: 'فاتورة كهرباء',
        totalAmount: 800,
        paidAmount: 800,
        remainingAmount: 0,
        date: '2026-12-02T09:30:00Z'
      }
    ];

    const accounts = computeSupplierAccounts({ suppliers: [], purchases });
    expect(accounts).toHaveLength(1);
    expect(accounts[0].isInvoiceOnly).toBe(true);
    expect(accounts[0].supplier.name).toBe('تاجر جملة غير مسجل');
    expect(accounts[0].remainingCreditor).toBe(5000);

    const totals = computeTotalSupplierDebt([], purchases);
    expect(totals.totalSupplierDebt).toBe(5000);
  });

  it('supports today and month timeRange period calculations while keeping net balance accurate', () => {
    const suppliers = [
      {
        id: 'sup-period',
        name: 'مورد فترات',
        transfers: [
          { id: 't-old', amount: 4000, paymentStatus: 'deferred', date: '2026-11-15T10:00:00Z', dateOnly: '2026-11-15' },
          { id: 't-new', amount: 6000, paymentStatus: 'deferred', date: '2026-12-03T10:00:00Z', dateOnly: '2026-12-03' }
        ],
        payments: [
          { id: 'p-new', amount: 2000, isDebtorCollection: false, date: '2026-12-03T11:00:00Z', dateOnly: '2026-12-03' }
        ]
      }
    ];

    const [todayAcc] = computeSupplierAccounts({
      suppliers,
      purchases: [],
      timeRange: 'today',
      todayKey: '2026-12-03',
      currentMonthKey: '2026-12'
    });

    expect(todayAcc.periodOwed).toBe(6000);
    expect(todayAcc.periodPaid).toBe(2000);
    // Overall net balance reflects ALL periods (10,000 - 2,000 = 8,000)
    expect(todayAcc.remainingCreditor).toBe(8000);
  });

  it('builds a descending chronological feed of all incoming supplier transfers', () => {
    const suppliers = [
      {
        id: 's1',
        name: 'أ',
        transfers: [
          { id: 'tr-1', amount: 1000, date: '2026-12-01T10:00:00Z' },
          { id: 'tr-3', amount: 3000, date: '2026-12-03T10:00:00Z' }
        ]
      },
      {
        id: 's2',
        name: 'ب',
        transfers: [
          { id: 'tr-2', amount: 2000, date: '2026-12-02T10:00:00Z' }
        ]
      }
    ];

    const feed = buildSupplierTransfersFeed(suppliers);
    expect(feed.map(t => t.id)).toEqual(['tr-3', 'tr-2', 'tr-1']);
    expect(feed[1].supplierName).toBe('ب');
  });

  it('pins post-midnight operations to the open supplier dailyShift businessDate in today filter and shift-close summary', () => {
    const shiftDay = '2026-12-03';
    const nextClockDay = '2026-12-04';
    const suppliers = [
      {
        id: 'sup-shift',
        name: 'مورد اليومية',
        dailyShift: {
          isActive: true,
          shiftId: 'sshift-sup-shift-2026-12-03-1',
          businessDate: shiftDay,
          businessDateLabel: '٣ ديسمبر ٢٠٢٦',
          startedAtTimeStr: '10:00 م'
        },
        transfers: [
          {
            id: 'tr-post-midnight',
            amount: 7000,
            paymentStatus: 'deferred',
            date: `${nextClockDay}T01:10:00`,
            dateOnly: shiftDay,
            shiftBusinessDate: shiftDay
          }
        ],
        payments: [
          {
            id: 'sp-post-midnight',
            amount: 2000,
            isDebtorCollection: false,
            date: `${nextClockDay}T01:30:00`,
            dateOnly: shiftDay,
            shiftBusinessDate: shiftDay
          }
        ]
      }
    ];

    const [acc] = computeSupplierAccounts({
      suppliers,
      purchases: [],
      timeRange: 'today',
      todayKey: nextClockDay,
      currentMonthKey: '2026-12'
    });

    expect(acc.currentDayKey).toBe(shiftDay);
    expect(acc.periodOwed).toBe(7000);
    expect(acc.periodPaid).toBe(2000);
    expect(acc.remainingCreditor).toBe(5000);

    const closePayload = buildSupplierDailyShiftCloseSummary(acc);
    expect(closePayload.summary).toEqual({
      dayOperationsCount: 1,
      dayOperationsAmount: 7000,
      dayPaymentsAmount: 2000,
      closingNetBalance: 5000,
      closingRemainingCreditor: 5000,
      closingDebtorBalance: 0
    });
    expect(closePayload.confirmMessage).toContain('5,000');
  });

  it('builds a polite multi-day FIFO WhatsApp statement for creditor suppliers', () => {
    const yesterday = '2026-12-03';
    const today = '2026-12-04';
    const suppliers = [
      {
        id: 'sup-wa',
        name: 'الحاج محمود',
        transfers: [
          { id: 't1', amount: 10000, paymentStatus: 'deferred', dateOnly: yesterday, date: `${yesterday}T14:00:00` },
          { id: 't2', amount: 6000, paymentStatus: 'deferred', dateOnly: today, date: `${today}T11:00:00` }
        ],
        payments: [
          { id: 'p1', amount: 3000, isDebtorCollection: false, dateOnly: yesterday, date: `${yesterday}T20:00:00` }
        ]
      }
    ];

    const [account] = computeSupplierAccounts({
      suppliers,
      purchases: [],
      timeRange: 'all',
      todayKey: today,
      currentMonthKey: '2026-12'
    });

    const msg = buildSupplierWhatsAppStatement(account, today);
    expect(msg).toContain('الحاج محمود');
    expect(msg).toContain('متبقي لحضرتكم من يوم');
    expect(msg).toContain('7,000');
    expect(msg).toContain('ومستحق اليوم');
    expect(msg).toContain('6,000');
    expect(msg).toContain('إجمالي المستحق لحضرتكم الآن: 13,000 ج.م');
  });
});
