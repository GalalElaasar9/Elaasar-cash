import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeDailyProfitSummary,
  computePeriodProfitSummary,
  computeActiveInboundShiftFromSession,
  groupInvoiceProfitItems
} from '../src/utils/profitAnalytics.js';
import { getShopWalletCostRate, calculateShopSaleProfit } from '../src/utils/formatters.js';

describe('Daily Profit Analytics & Sale-Time Margin Computation', () => {
  it('defers cash_liquidity profit until actual sale/transfer time and prevents double counting', () => {
    const result = computeDailyProfitSummary({
      selectedDate: '2026-12-03',
      inventory: [{ id: 'prod-1', costPrice: 4000 }],
      daySalesTxs: [
        // Selling 2 phones @ 4500 each -> revenue 9000, cost 8000 -> profit 1000
        { id: 's1', productId: 'prod-1', productName: 'Galaxy A15', quantity: 2, amount: 9000, date: '2026-12-03T10:00:00Z' }
      ],
      dayTransactions: [
        // Client wallet transfer fee 35 + recharge fee 15 -> 50 (in feeRows)
        { id: 't1', type: 'transfer_out', amount: 5000, fee: 35, date: '2026-12-03T11:00:00Z' },
        { id: 't2', type: 'recharge', amount: 3000, fee: 15, date: '2026-12-03T12:00:00Z' },
        // Shop line sale of 10,000 bought @ 0.99 (costBasis 9900), sold @ 0.995 (9950) -> realized profit +50
        // Must NOT be double counted in feeRows even if fee field exists
        { id: 't3', type: 'transfer_out', isShopWallet: true, amount: 10000, costBasis: 9900, saleAmount: 9950, saleProfit: 50, fee: 50, date: '2026-12-03T13:00:00Z' }
      ],
      dayInboundShifts: [
        { id: 'inb-1', totalAmount: 20000, commissionValue: 120, closedAt: '2026-12-03T20:00:00Z' }
      ],
      activeInboundShift: { id: 'live', totalAmount: 10000, commissionValue: 50, startedAt: '2026-12-03T21:00:00Z' },
      dayPurchases: [
        // Buying liquidity does NOT realize profit yet (realized only at sale time)
        { id: 'liq-1', type: 'cash_liquidity', purchasedCashAmount: 50000, totalAmount: 49500, supplierName: 'فودافون', date: '2026-12-03T09:00:00Z' },
        // Operating expense 300
        { id: 'exp-1', type: 'general_expense', totalAmount: 300, date: '2026-12-03T14:00:00Z' }
      ],
      daySupplierTransfers: [
        // Independent supplier-to-client transfer -> counted once (10,000 - 9,920 = 80)
        {
          id: 'st-1',
          supplierName: 'المورد السريع',
          recipientName: 'محمد',
          rawAmount: 10000,
          amount: 9920,
          clientAmount: 10000,
          date: '2026-12-03T15:00:00Z'
        }
      ]
    });

    expect(result.totalSalesProfit).toBe(1000);
    expect(result.totalTransfersFees).toBe(50);
    expect(result.totalInboundProfit).toBe(170);
    expect(result.totalLiquidityMargin).toBe(50);
    expect(result.totalSupplierTransferProfit).toBe(80);
    expect(result.grossDailyProfit).toBe(1350);
    expect(result.totalGeneralExpenses).toBe(300);
    expect(result.netDailyProfit).toBe(1050);
    expect(result.allProfitItems).toHaveLength(7);
  });

  it('tracks weighted average shop wallet cost basis and flags break-even & loss sales accurately', () => {
    // Bought 100,000 at 0.99 -> costBalance = 99,000
    const info = getShopWalletCostRate({ balance: 100000, costBalance: 99000, hasTrackedCostBasis: true });
    expect(info.costRate).toBeCloseTo(0.99, 5);
    expect(info.hasCostBasis).toBe(true);

    // Profitable sale at 0.995 (10,000 -> 9,950 vs 9,900 cost = +50)
    const winSale = calculateShopSaleProfit({ faceAmount: 10000, saleAmount: 9950, costRate: info.costRate });
    expect(winSale.profit).toBe(50);
    expect(winSale.isLoss).toBe(false);
    expect(winSale.isBreakEven).toBe(false);

    // Same discount 0.99 (10,000 -> 9,900 vs 9,900 cost = 0 break-even)
    const evenSale = calculateShopSaleProfit({ faceAmount: 10000, saleAmount: 9900, costRate: info.costRate });
    expect(evenSale.profit).toBe(0);
    expect(evenSale.isLoss).toBe(false);
    expect(evenSale.isBreakEven).toBe(true);

    // Lower discount / higher discount to buyer 0.985 (10,000 -> 9,850 vs 9,900 cost = -50 loss)
    const lossSale = calculateShopSaleProfit({ faceAmount: 10000, saleAmount: 9850, costRate: info.costRate });
    expect(lossSale.profit).toBe(-50);
    expect(lossSale.isLoss).toBe(true);
    expect(lossSale.isBreakEven).toBe(false);

    // Loss rolls into daily profit correctly
    const summaryWithLoss = computeDailyProfitSummary({
      dayTransactions: [
        { id: 't-loss', type: 'transfer_out', isShopWallet: true, amount: 10000, costBasis: lossSale.costBasis, saleAmount: lossSale.saleAmount, saleProfit: lossSale.profit, date: '2026-12-03T16:00:00Z' }
      ]
    });
    expect(summaryWithLoss.totalLiquidityMargin).toBe(-50);
    expect(summaryWithLoss.grossDailyProfit).toBe(-50);
    expect(summaryWithLoss.netDailyProfit).toBe(-50);
  });

  it('handles empty day gracefully with zeroed metrics', () => {
    const empty = computeDailyProfitSummary({});
    expect(empty.grossDailyProfit).toBe(0);
    expect(empty.netDailyProfit).toBe(0);
    expect(empty.allProfitItems).toHaveLength(0);
  });

  it('matches Daily Log exactly for today across midnight inbound shifts, custom dateOnly, and orphaned purchaseId transfers', () => {
    const today = '2026-12-05';
    const transactions = [
      { id: 't-today', type: 'transfer_out', amount: 2000, fee: 20, dateOnly: today, date: '2026-12-04T22:30:00.000Z' },
      { id: 't-yday', type: 'transfer_out', amount: 3000, fee: 30, dateOnly: '2026-12-04', date: '2026-12-05T00:05:00' }
    ];
    const purchases = [
      { id: 'p-exp', type: 'general_expense', totalAmount: 50, dateOnly: today, date: '2026-12-05T01:00:00' }
    ];
    const suppliers = [
      {
        id: 'sup-1',
        name: 'مورد',
        transfers: [
          // Linked to a deleted purchaseId (should still count once because purchase no longer exists)
          { id: 'st-orphan', purchaseId: 'deleted-pur', amount: 9900, clientAmount: 9950, rawAmount: 10000, dateOnly: today },
          // Different day
          { id: 'st-old', amount: 9900, clientAmount: 9990, rawAmount: 10000, dateOnly: '2026-12-04' }
        ]
      }
    ];
    // Shift belongs to yesterday's businessDate even though closed after midnight on 2026-12-05
    const closedShifts = [
      { id: 'sh-1', businessDate: '2026-12-04', closedAt: '2026-12-05T01:15:00.000Z', totalAmount: 10000, commissionValue: 100 },
      { id: 'sh-2', businessDate: today, closedAt: '2026-12-05T02:00:00.000Z', totalAmount: 5000, commissionValue: 40 }
    ];

    const periodResult = computePeriodProfitSummary({
      transactions,
      purchases,
      suppliers,
      closedShifts,
      period: 'today',
      targetDate: today
    });

    expect(periodResult.totalTransfersFees).toBe(20);
    expect(periodResult.totalSupplierTransferProfit).toBe(50);
    expect(periodResult.totalInboundProfit).toBe(40);
    expect(periodResult.grossDailyProfit).toBe(110);
    expect(periodResult.totalGeneralExpenses).toBe(50);
    expect(periodResult.netDailyProfit).toBe(60);
  });

  it('includes unregistered_client recharge spread profit and live inbound session profit', () => {
    const today = '2026-12-05';
    const liveSession = {
      items: [{ id: '1', amount: 20000 }],
      config: { commissionType: 'percentage', commissionRate: 0.5, commissionMode: 'deduct', targetAmount: 0 },
      shiftSession: { isActive: true, businessDate: today, startedAt: '2026-12-05T10:00:00Z' }
    };
    const activeShift = computeActiveInboundShiftFromSession(liveSession);
    expect(activeShift?.commissionValue).toBe(100);

    const txs = [
      {
        id: 'tx-unreg-1',
        type: 'recharge',
        rechargeSource: 'unregistered_client',
        unregisteredPhone: '01099887766',
        amount: 9950,
        rawAmount: 10000,
        unregisteredPayoutAmount: 9900,
        unregisteredInstapayFeeAmount: 5,
        dateOnly: today,
        date: '2026-12-05T12:00:00Z'
      }
    ];

    const periodResult = computePeriodProfitSummary({
      transactions: txs,
      activeShift,
      period: 'today',
      targetDate: today
    });

    expect(periodResult.totalLiquidityMargin).toBe(45);
    expect(periodResult.totalInboundProfit).toBe(100);
    expect(periodResult.grossDailyProfit).toBe(145);
    expect(periodResult.netDailyProfit).toBe(145);
  });

  it('realizes profit immediately when buying 100,000 InstaPay for 99,000 (+1,000) without double counting transfers', () => {
    const today = '2026-12-24';

    const purchases = [
      {
        id: 'pur-insta-100k',
        type: 'instapay_liquidity',
        targetInstapayAccountId: 'ipa-1',
        targetInstapayAccountName: 'إنستاباي الرئيسي',
        supplierName: 'موزع إنستاباي',
        purchasedCashAmount: 100000,
        totalAmount: 99000,
        instapayFeeAmount: 0,
        dateOnly: today,
        date: '2026-12-24T09:00:00Z'
      }
    ];

    // 1. Immediately after purchase, +1,000 profit is realized
    const immediateSummary = computePeriodProfitSummary({
      purchases,
      period: 'today',
      targetDate: today
    });
    expect(immediateSummary.totalLiquidityMargin).toBe(1000);
    expect(immediateSummary.grossDailyProfit).toBe(1000);
    expect(immediateSummary.netDailyProfit).toBe(1000);
    expect(immediateSummary.liquidityRows[0].sourceLabel).toBe('ربح شراء رصيد إنستاباي');

    // 2. Subsequent transfer with +5/1000 commission (+250) minus 20 EGP bank fee (+230) combines cleanly -> 1230 total
    const combinedSummary = computePeriodProfitSummary({
      purchases,
      transactions: [
        {
          id: 'tx-insta-sale-1',
          type: 'transfer_out',
          paymentMethod: 'instapay',
          instapayAccountId: 'ipa-1',
          instapayAccountName: 'إنستاباي الرئيسي',
          amount: 50000,
          costBasis: 50020,
          costRate: 1,
          saleAmount: 50250,
          saleProfit: 230,
          dateOnly: today,
          date: '2026-12-24T10:00:00Z'
        }
      ],
      period: 'today',
      targetDate: today
    });

    expect(combinedSummary.totalLiquidityMargin).toBe(1230);
    expect(combinedSummary.grossDailyProfit).toBe(1230);
    expect(combinedSummary.netDailyProfit).toBe(1230);
    expect(combinedSummary.liquidityRows.some(r => r.sourceLabel === 'ربح بيع رصيد إنستاباي')).toBe(true);
  });

  it('groups same-invoice product_sale profit items into a single invoice row with itemized details and opens on sales tab by default', () => {
    const summary = computeDailyProfitSummary({
      selectedDate: '2026-12-26',
      daySalesTxs: [
        {
          id: 'tx-1',
          type: 'product_sale',
          salesInvoiceId: 'inv-1',
          salesInvoiceNumber: 'INV-101',
          customerName: 'محمد حسن',
          productName: 'آيفون 15',
          quantity: 1,
          amount: 40000,
          costPrice: 37000,
          profit: 3000,
          date: '2026-12-26T10:00:00Z'
        },
        {
          id: 'tx-2',
          type: 'product_sale',
          salesInvoiceId: 'inv-1',
          salesInvoiceNumber: 'INV-101',
          customerName: 'محمد حسن',
          productName: 'اسكرينة سيراميك',
          quantity: 2,
          amount: 200,
          costPrice: 30,
          profit: 140,
          date: '2026-12-26T10:00:00Z'
        },
        {
          id: 'tx-3',
          type: 'product_sale',
          productName: 'بيع مباشر',
          quantity: 1,
          amount: 100,
          costPrice: 60,
          profit: 40,
          date: '2026-12-26T11:00:00Z'
        }
      ]
    });

    const grouped = groupInvoiceProfitItems(summary.allProfitItems, [
      { id: 'inv-1', invoiceNumber: 'INV-101', customerName: 'محمد حسن', netTotal: 40200, paidAmount: 40200, remainingAmount: 0, paymentMethod: 'cash' }
    ]);

    expect(grouped).toHaveLength(2);
    const invRow = grouped.find((r) => r.salesInvoiceId === 'inv-1');
    expect(invRow).toBeTruthy();
    expect(invRow.isInvoiceGroup).toBe(true);
    expect(invRow.party).toBe('محمد حسن');
    expect(invRow.revenue).toBe(40200);
    expect(invRow.cost).toBe(37060);
    expect(invRow.profit).toBe(3140);
    expect(invRow.groupedItems).toHaveLength(2);

    const appSrc = fs.readFileSync(path.resolve('src/App.jsx'), 'utf8');
    expect(appSrc).toContain("getPersistedNavValue('elaasar_active_tab', 'sales', VALID_TABS)");
  });
});
