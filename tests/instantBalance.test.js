import { describe, it, expect } from 'vitest';
import {
  DEFAULT_INSTANT_PURCHASE_COMMISSION_FACTOR,
  calculateInstantLiquidityCost,
  calculateBalancePurchaseCost,
  creditInstantAccountBalance,
  rollbackInstantAccountPurchase,
  creditInstapayAccountBalance,
  rollbackInstapayAccountPurchase,
  debitAccountWithCostBasis,
  restoreAccountWithCostBasis,
  getInstantAccountTotalBalance,
  transferFawryMainToCardAirBalance,
  healInstantBalanceAccountsCostBasis
} from '../src/utils/instantBalance.js';
import { getShopWalletCostRate } from '../src/utils/formatters.js';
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

  it('supports instapay_liquidity balance purchase with optional or custom commission, atomic credit/rollback, and supplier accounting', () => {
    const ipa = {
      id: 'ipa-1',
      accountName: 'حساب إنستاباي الرئيسي',
      bankName: 'CIB',
      handle: 'elaasar@instapay',
      balance: 50000
    };

    // 1. Add commission (+ mode, × 1.005)
    const addCost = calculateBalancePurchaseCost(20000, 'add', '1.005');
    expect(addCost).toMatchObject({
      receivedBalance: 20000,
      totalCost: 20100,
      commissionAmount: 100,
      effectiveMode: 'add'
    });

    // 2. Credit & rollback InstaPay account cleanly
    const credited = creditInstapayAccountBalance(ipa, 20000, addCost.totalCost);
    expect(credited.balance).toBe(70000);
    expect(credited.costBalance).toBe(70100);

    const rolledBack = rollbackInstapayAccountPurchase(credited, 20000, addCost.totalCost);
    expect(rolledBack.balance).toBe(50000);
    expect(rolledBack.costBalance).toBe(50000);

    // 3. Supplier statement integration
    const purchases = [
      {
        id: 'pur-insta-1',
        invoiceNumber: 'INSTA-2026-205',
        type: 'instapay_liquidity',
        supplierName: 'موزع إنستاباي',
        targetInstapayAccountId: 'ipa-1',
        purchasedCashAmount: 20000,
        totalAmount: 19960,
        paidAmount: 19960,
        remainingAmount: 0,
        date: '2026-12-12T12:00:00.000Z'
      }
    ];
    const supAccounts = computeSupplierAccounts({ suppliers: [], purchases });
    expect(supAccounts).toHaveLength(1);
    expect(supAccounts[0].allOwed).toBe(19960);
    expect(supAccounts[0].netBalance).toBe(0);
    expect(supAccounts[0].operations[0].label).toContain('INSTA-2026-205');
  });

  it('supports Fawry dual balances (main & cardAir) and allows converting main -> cardAir ONLY on Fawry master lines', () => {
    const fawryMaster = {
      id: 'fawry-m1',
      provider: 'fawry',
      numberType: 'master',
      phoneNumber: '01099998888',
      label: 'فوري ماستر 1',
      balance: 10000,
      cardAirBalance: 2500
    };

    expect(getInstantAccountTotalBalance(fawryMaster)).toBe(12500);

    const res = transferFawryMainToCardAirBalance(fawryMaster, 3000);
    expect(res.ok).toBe(true);
    expect(res.nextMain).toBe(7000);
    expect(res.nextCardAir).toBe(5500);
    expect(getInstantAccountTotalBalance(res.account)).toBe(12500);

    // Blocks over-balance transfer
    const overRes = transferFawryMainToCardAirBalance(res.account, 8000);
    expect(overRes.ok).toBe(false);

    // Blocks retail_machine and non-Fawry providers
    const fawryRetail = {
      id: 'fawry-r1',
      provider: 'fawry',
      numberType: 'retail_machine',
      phoneNumber: '01077776666',
      balance: 5000,
      cardAirBalance: 1000
    };
    expect(transferFawryMainToCardAirBalance(fawryRetail, 1000).ok).toBe(false);

    const masaryMaster = {
      id: 'masary-m1',
      provider: 'masary',
      numberType: 'master',
      phoneNumber: '01055554444',
      balance: 5000,
      cardAirBalance: 1000
    };
    expect(getInstantAccountTotalBalance(masaryMaster)).toBe(5000);
    expect(transferFawryMainToCardAirBalance(masaryMaster, 1000).ok).toBe(false);

    // Supports crediting and rolling back Fawry card_air purchases cleanly
    const creditedCardAir = creditInstantAccountBalance(fawryMaster, 2000, 1998, 'card_air');
    expect(creditedCardAir.balance).toBe(10000);
    expect(creditedCardAir.cardAirBalance).toBe(4500);
    const rolledCardAir = rollbackInstantAccountPurchase(creditedCardAir, 2000, 1998, 'card_air');
    expect(rolledCardAir.cardAirBalance).toBe(2500);

    // Moving balance from Fawry main -> card_air preserves 1:1 costRate (no false 1.0526 inflation)
    const parFawry = creditInstantAccountBalance(
      { id: 'f-par', provider: 'fawry', numberType: 'master', balance: 0, cardAirBalance: 0, costBalance: 0, lastCostRate: 1 },
      10000,
      10000,
      'main'
    );
    const moved500 = transferFawryMainToCardAirBalance(parFawry, 500);
    expect(moved500.ok).toBe(true);
    expect(moved500.account.balance).toBe(9500);
    expect(moved500.account.cardAirBalance).toBe(500);
    expect(moved500.account.costBalance).toBe(9500);
    expect(moved500.account.lastCostRate).toBe(1);
    expect(getShopWalletCostRate(moved500.account).hasCostBasis).toBe(false);
    expect(getShopWalletCostRate(moved500.account).costRate).toBe(1);

    // Heals legacy corrupted Fawry accounts that already had costBalance=10000 with balance=9500, cardAirBalance=500
    const [healed] = healInstantBalanceAccountsCostBasis([
      {
        id: 'f-legacy-corrupted',
        provider: 'fawry',
        numberType: 'master',
        balance: 9500,
        cardAirBalance: 500,
        costBalance: 10000,
        lastCostRate: 1,
        hasTrackedCostBasis: true
      }
    ]);
    expect(healed.costBalance).toBe(9500);
    expect(getShopWalletCostRate(healed).hasCostBasis).toBe(false);
    expect(getShopWalletCostRate(healed).costRate).toBe(1);
  });

  it('debits and restores InstaPay account cost basis proportionally after discounted purchase (100k for 99k)', () => {
    const ipaZero = { id: 'ipa-z', accountName: 'إنستاباي', balance: 0, costBalance: 0, lastCostRate: 1 };
    const funded = creditInstapayAccountBalance(ipaZero, 100000, 99000);
    expect(funded.balance).toBe(100000);
    expect(funded.costBalance).toBe(99000);
    expect(funded.lastCostRate).toBe(0.99);

    const afterTransfer = debitAccountWithCostBasis(funded, 50020);
    expect(afterTransfer.balance).toBe(49980);
    expect(afterTransfer.costBalance).toBe(49480.2);
    expect(afterTransfer.lastCostRate).toBe(0.99);

    const restored = restoreAccountWithCostBasis(afterTransfer, 50020, 49519.8, 0.99);
    expect(restored.balance).toBe(100000);
    expect(restored.costBalance).toBe(99000);
    expect(restored.lastCostRate).toBe(0.99);
  });
});
