import { describe, it, expect } from 'vitest';
import { computeDailyProfitSummary } from '../src/utils/profitAnalytics.js';

describe('Daily Profit Analytics & Margin Computation', () => {
  it('aggregates all 5 profit streams accurately and subtracts general operating expenses', () => {
    const result = computeDailyProfitSummary({
      selectedDate: '2026-12-03',
      inventory: [{ id: 'prod-1', costPrice: 4000 }],
      daySalesTxs: [
        // Selling 2 phones @ 4500 each -> revenue 9000, cost 8000 -> profit 1000
        { id: 's1', productId: 'prod-1', productName: 'Galaxy A15', quantity: 2, amount: 9000, date: '2026-12-03T10:00:00Z' }
      ],
      dayTransactions: [
        // Cash transfer fee 35 + recharge fee 15 -> 50
        { id: 't1', type: 'transfer_out', amount: 5000, fee: 35, date: '2026-12-03T11:00:00Z' },
        { id: 't2', type: 'recharge', amount: 3000, fee: 15, date: '2026-12-03T12:00:00Z' }
      ],
      dayInboundShifts: [
        { id: 'inb-1', totalAmount: 20000, commissionValue: 120, closedAt: '2026-12-03T20:00:00Z' }
      ],
      activeInboundShift: { id: 'live', totalAmount: 10000, commissionValue: 50, startedAt: '2026-12-03T21:00:00Z' },
      dayPurchases: [
        // Bought 50,000 liquidity for 49,750 -> margin 250
        { id: 'liq-1', type: 'cash_liquidity', purchasedCashAmount: 50000, totalAmount: 49750, supplierName: 'فودافون', date: '2026-12-03T09:00:00Z' },
        // Operating expense 300
        { id: 'exp-1', type: 'general_expense', totalAmount: 300, date: '2026-12-03T14:00:00Z' }
      ],
      daySupplierTransfers: [
        // Raw 10,000 -> supplier 9,920, client 10,000 -> shop profit 80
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
    expect(result.totalLiquidityMargin).toBe(250);
    expect(result.totalSupplierTransferProfit).toBe(80);
    expect(result.grossDailyProfit).toBe(1550);
    expect(result.totalGeneralExpenses).toBe(300);
    expect(result.netDailyProfit).toBe(1250);
    expect(result.allProfitItems).toHaveLength(7);
  });

  it('never double-counts purchase-linked mirror transfers against cash_liquidity spread', () => {
    const result = computeDailyProfitSummary({
      dayPurchases: [
        {
          id: 'liq-1',
          type: 'cash_liquidity',
          purchasedCashAmount: 20000,
          totalAmount: 19800,
          date: '2026-12-03T10:00:00Z'
        }
      ],
      daySupplierTransfers: [
        // Mirror transfer generated automatically by addPurchase -> must be skipped
        {
          id: 'tr-mirror',
          purchaseId: 'liq-1',
          rawAmount: 20000,
          amount: 19800,
          date: '2026-12-03T10:00:00Z'
        },
        // Independent supplier-to-client transfer -> counted once (10,000 - 9,920 = 80)
        {
          id: 'tr-real',
          rawAmount: 10000,
          amount: 9920,
          clientAmount: 10000,
          date: '2026-12-03T11:00:00Z'
        }
      ]
    });

    expect(result.totalLiquidityMargin).toBe(200);
    expect(result.totalSupplierTransferProfit).toBe(80);
    expect(result.grossDailyProfit).toBe(280);
    expect(result.netDailyProfit).toBe(280);
  });

  it('handles empty day gracefully with zeroed metrics', () => {
    const empty = computeDailyProfitSummary({});
    expect(empty.grossDailyProfit).toBe(0);
    expect(empty.netDailyProfit).toBe(0);
    expect(empty.allProfitItems).toHaveLength(0);
  });
});
