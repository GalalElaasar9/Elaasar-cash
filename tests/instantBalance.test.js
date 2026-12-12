import { describe, it, expect } from 'vitest';
import {
  DEFAULT_INSTANT_PURCHASE_COMMISSION_FACTOR,
  calculateInstantLiquidityCost,
  creditInstantAccountBalance,
  rollbackInstantAccountPurchase
} from '../src/utils/instantBalance.js';
import { computeSupplierAccounts } from '../src/utils/supplierAccounting.js';

describe('Instant Balance Purchase (Opay / Masary / Fawry)', () => {
  it('calculates instant balance purchase cost with default 0.999 multiplier and allows changing factor or mode', () => {
    expect(DEFAULT_INSTANT_PURCHASE_COMMISSION_FACTOR).toBe('0.999');

    // Default × 0.999 deduct
    const defCalc = calculateInstantLiquidityCost(10000);
    expect(defCalc).toMatchObject({
      receivedBalance: 10000,
      totalCost: 9990,
      commissionAmount: 10,
      effectiveMode: 'deduct',
      factorNum: 0.999,
      costRatePerUnit: 0.999,
      spreadProfit: 10
    });

    // Changed factor: × 0.998
    const customDeduct = calculateInstantLiquidityCost(50000, 'deduct', '0.998');
    expect(customDeduct).toMatchObject({
      receivedBalance: 50000,
      totalCost: 49900,
      commissionAmount: 100,
      effectiveMode: 'deduct',
      costRatePerUnit: 0.998,
      spreadProfit: 100
    });

    // Changed mode/factor: add × 1.002
    const addCalc = calculateInstantLiquidityCost(10000, 'add', '1.002');
    expect(addCalc).toMatchObject({
      receivedBalance: 10000,
      totalCost: 10020,
      commissionAmount: 20,
      effectiveMode: 'add',
      costRatePerUnit: 1.002,
      spreadProfit: -20
    });

    // None mode
    const noneCalc = calculateInstantLiquidityCost(10000, 'none', '0.999');
    expect(noneCalc).toMatchObject({
      receivedBalance: 10000,
      totalCost: 10000,
      commissionAmount: 0,
      effectiveMode: 'none',
      costRatePerUnit: 1,
      spreadProfit: 0
    });
  });

  it('credits instant account balance and costBasis proportionally and rolls back cleanly on deletion', () => {
    const initialAcc = {
      id: 'inst-obay-1',
      provider: 'obay',
      numberType: 'master',
      phoneNumber: '01012345678',
      label: 'ماستر أوباي الرئيسي',
      balance: 20000
    };

    const { totalCost } = calculateInstantLiquidityCost(10000, 'deduct', '0.999');
    const credited = creditInstantAccountBalance(initialAcc, 10000, totalCost);
    expect(credited.balance).toBe(30000);
    expect(credited.costBalance).toBe(29990);
    expect(credited.lastCostRate).toBeCloseTo(29990 / 30000, 5);
    expect(credited.hasTrackedCostBasis).toBe(true);

    const rolledBack = rollbackInstantAccountPurchase(credited, 10000, totalCost);
    expect(rolledBack.balance).toBe(20000);
    expect(rolledBack.costBalance).toBe(20000);
    expect(rolledBack.lastCostRate).toBe(1);
  });

  it('includes standalone instant_liquidity purchase invoices in supplier accounting cleanly', () => {
    const purchases = [
      {
        id: 'pur-inst-1',
        invoiceNumber: 'INST-2026-101',
        type: 'instant_liquidity',
        instantProvider: 'masary',
        supplierName: 'موزع مصاري',
        targetInstantAccountId: 'inst-mas-1',
        purchasedCashAmount: 20000,
        totalAmount: 19980,
        paidAmount: 10000,
        remainingAmount: 9980,
        date: '2026-12-12T10:00:00.000Z'
      }
    ];

    const accounts = computeSupplierAccounts({ suppliers: [], purchases });
    expect(accounts).toHaveLength(1);
    expect(accounts[0].allOwed).toBe(19980);
    expect(accounts[0].allPaid).toBe(10000);
    expect(accounts[0].netBalance).toBe(9980);
    expect(accounts[0].operations[0].label).toContain('INST-2026-101');
  });
});
