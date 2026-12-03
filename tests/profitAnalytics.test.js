import { describe, it, expect } from 'vitest';
import { computeDailyProfitSummary } from '../src/utils/profitAnalytics.js';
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
});
