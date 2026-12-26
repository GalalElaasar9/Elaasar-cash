import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calculateMultiplierCommission } from '../src/utils/formatters.js';
import {
  resolveClientLedgerSnapshot,
  buildRegisteredClientPurchaseCredit,
  buildRegisteredClientDeletePatch
} from '../src/utils/purchaseClientCredit.js';
import {
  computeSupplierAccounts,
  computeTotalSupplierDebt
} from '../src/utils/supplierAccounting.js';
import {
  computePurchaseMetrics,
  buildGoodsFinalItems,
  resolveScopedGoodsSearch,
  resolveSupplierPurchaseCommission,
  resolveClientPurchaseCommission
} from '../src/utils/purchaseFormUtils.js';
import {
  readPinnedQuickProductIds,
  readPinnedQuickBalanceKeys,
  readPinnedQuickPurchaseProductIds,
  readHiddenQuickPurchaseProductIds,
  togglePinnedQuickPurchaseProductId,
  hideQuickPurchaseProductId,
  buildQuickBalanceKey,
  readPinnedQuickPurchaseBalanceKeys,
  togglePinnedQuickPurchaseBalanceKey
} from '../src/utils/quickSellPrefs.js';
import { storage } from '../src/utils/storage.js';

describe('Purchase Defaults (0.99 Discount, Source Tabs & Registered Client Credits)', () => {
  it('computes 0.99 deduct discount cleanly without double-discounting', () => {
    const res = calculateMultiplierCommission(10000, 'deduct', '0.99');
    expect(res.finalAmount).toBe(9900);
    expect(res.commissionAmount).toBe(100);
    expect(res.effectiveMode).toBe('deduct');
  });

  it('defaults AddPurchaseModal liquidity purchases to deduct 0.99, exposes 3 source tabs, and includes registered directory clients', () => {
    const modalSrc = fs.readFileSync(
      path.resolve('src/components/AddPurchaseModal.jsx'),
      'utf8'
    );
    const selectSrc = fs.readFileSync(
      path.resolve('src/components/SearchableClientSelect.jsx'),
      'utf8'
    );

    expect(modalSrc).toContain("useClientCommission('deduct', '0.99')");
    expect(modalSrc).toContain("cashCommission.reset('deduct', '0.99')");
    expect(modalSrc).toContain("useClientCommission('none', '0.99')");
    expect(modalSrc).toContain("instapayBuyCommission.reset('none', '0.99')");
    expect(modalSrc).toContain("setPaymentMethod(isBalanceDefault ? 'credit' : 'cash')");
    expect(modalSrc).toContain("useClientCommission('none', '1.001', { allowDeduct: false })");
    expect(modalSrc).toContain('const canPayViaInstapayMethod = !isInstapayLiquidity;');
    expect(modalSrc).toContain('{!isInstapayLiquidity && (');

    // 3 source tabs for Vodafone Cash & InstaPay balance purchases
    expect(modalSrc).toContain('من أحد الموردين');
    expect(modalSrc).toContain('عميل من دليل العملاء');
    expect(modalSrc).toContain('عميل غير مسجل');
    expect(modalSrc).toContain("setLiquiditySourceType('registered_client')");
    expect(modalSrc).toContain('SearchableClientSelect');
    expect(selectSrc).toContain('export default function SearchableClientSelect');
  });

  it('credits a debtor registered client (reducing debt -> clear -> creditor) and rolls back cleanly on delete', () => {
    const client = {
      id: 'cli-1',
      name: 'أحمد محمد',
      clientType: 'مدين',
      commissionMode: 'deduct',
      commissionPercent: '0.995',
      wallets: [{ id: 'w-1', phoneNumber: '01011112222' }]
    };

    // Client has active recharge of 15,000 * 0.995 = 14,925 EGP
    const initialTxs = [
      {
        id: 'tx-rc-1',
        clientId: 'cli-1',
        customerId: 'cli-1',
        walletId: 'w-1',
        type: 'recharge',
        amount: 15000,
        rawAmount: 15000,
        date: '2026-12-24T01:00:00.000Z'
      }
    ];

    // 1) Partial debt reduction: client sells 10,000 * 0.99 = 9,900 EGP balance on credit
    const res1 = buildRegisteredClientPurchaseCredit({
      client,
      transactions: initialTxs,
      purchaseId: 'pur-1',
      invoiceNumber: 'CASH-2026-101',
      kindLabel: 'فودافون كاش',
      creditAmount: 9900,
      dateIso: '2026-12-24T02:00:00.000Z',
      txId: 'tx-pay-1'
    });

    expect(res1.creditTx).not.toBeNull();
    expect(res1.creditTx.paidChannel).toBeNull();
    expect(res1.creditTx.isLiquiditySaleCredit).toBe(true);
    expect(res1.creditTx.amount).toBe(9900);
    expect(res1.clientPatch).toBeNull(); // still مدين with 5,025 EGP debt

    const txsAfterFirst = [res1.creditTx, ...initialTxs];
    expect(resolveClientLedgerSnapshot(client, txsAfterFirst).netBalance).toBeCloseTo(5025, 2);

    // 2) Second credit sale of 8,000 EGP overflows remaining 5,025 -> client becomes دائن with 2,975 EGP
    const res2 = buildRegisteredClientPurchaseCredit({
      client,
      transactions: txsAfterFirst,
      purchaseId: 'pur-2',
      invoiceNumber: 'INSTA-2026-102',
      kindLabel: 'إنستاباي',
      creditAmount: 8000,
      dateIso: '2026-12-24T03:00:00.000Z',
      txId: 'tx-pay-2'
    });

    expect(res2.clientPatch).toEqual({ clientType: 'دائن' });
    const txsAfterSecond = [res2.creditTx, ...txsAfterFirst];
    expect(resolveClientLedgerSnapshot({ ...client, clientType: 'دائن' }, txsAfterSecond).netBalance).toBeCloseTo(-2975, 2);

    // 3) Deleting the second purchase restores client back to مدين
    const deletePatch = buildRegisteredClientDeletePatch({
      client: { ...client, clientType: 'دائن' },
      remainingTransactions: txsAfterFirst,
      purchase: { id: 'pur-2', clientId: 'cli-1', linkedClientPaymentTxId: 'tx-pay-2' }
    });
    expect(deletePatch).toEqual({ clientType: 'مدين' });
  });

  it('transitions an excessDebt client to دائن on overflow and restores previous state on delete', () => {
    const client = {
      id: 'cli-2',
      name: 'محمود علي',
      clientType: 'مدين',
      excessDebt: 1500,
      excessDebtDate: '2026-12-20T10:00:00.000Z',
      settledAt: '2026-12-20T10:00:00.000Z',
      excessCredit: 0,
      excessCreditDate: null,
      wallets: []
    };

    const res = buildRegisteredClientPurchaseCredit({
      client,
      transactions: [],
      purchaseId: 'pur-3',
      invoiceNumber: 'CASH-2026-103',
      kindLabel: 'فودافون كاش',
      creditAmount: 4950,
      dateIso: '2026-12-24T04:00:00.000Z',
      txId: 'tx-pay-3'
    });

    expect(res.previousClientLedgerState).toEqual({
      clientType: 'مدين',
      excessDebt: 1500,
      excessDebtDate: '2026-12-20T10:00:00.000Z',
      excessCredit: 0,
      excessCreditDate: null,
      settledAt: '2026-12-20T10:00:00.000Z'
    });
    expect(res.creditTx.isSettled).toBe(true);
    expect(res.clientPatch).toMatchObject({
      clientType: 'دائن',
      excessCredit: 3450,
      excessDebt: 0,
      excessDebtDate: null
    });

    const rollbackPatch = buildRegisteredClientDeletePatch({
      client: { ...client, ...res.clientPatch },
      remainingTransactions: [],
      purchase: {
        id: 'pur-3',
        clientId: 'cli-2',
        linkedClientPaymentTxId: 'tx-pay-3',
        previousClientLedgerState: res.previousClientLedgerState
      }
    });
    expect(rollbackPatch).toEqual(res.previousClientLedgerState);
  });

  it('excludes registered-client liquidity purchases from supplier debt and synthetic supplier accounts', () => {
    const purchases = [
      {
        id: 'pur-cli-1',
        type: 'cash_liquidity',
        liquiditySourceType: 'registered_client',
        clientId: 'cli-1',
        clientName: 'عميل مسجل',
        supplierName: 'عميل مسجل',
        totalAmount: 9900,
        paidAmount: 0,
        remainingAmount: 9900,
        date: '2026-12-24T04:00:00.000Z'
      }
    ];

    const accounts = computeSupplierAccounts({ suppliers: [], purchases });
    const totals = computeTotalSupplierDebt([], purchases);
    expect(accounts).toHaveLength(0);
    expect(totals.totalSupplierDebt).toBe(0);
    expect(totals.purchaseSupplierDebt).toBe(0);
  });

  it('wires PurchasesView with SalesView-style split workspace while preserving all Purchases metrics & guards', () => {
    const purchasesViewSrc = fs.readFileSync(path.resolve('src/components/PurchasesView.jsx'), 'utf8');
    expect(purchasesViewSrc).toContain('startResizeSplit');
    expect(purchasesViewSrc).toContain('lg:h-[calc(100vh-2rem)] lg:overflow-hidden');
    expect(purchasesViewSrc).toContain('lg:h-full lg:sticky lg:top-4');
    expect(purchasesViewSrc).toContain('سجل المشتريات');
    expect(purchasesViewSrc).toContain('purchaseDraft');
    expect(purchasesViewSrc).toContain('addPurchase');
    expect(purchasesViewSrc).not.toContain('InstantMasterPicker');
    expect(purchasesViewSrc).not.toContain('<option value="fawry">');
    expect(purchasesViewSrc).not.toContain('<option value="obay">');
    expect(purchasesViewSrc).not.toContain('<option value="masary">');
    expect(purchasesViewSrc).not.toContain("label: 'مصروف عام', Icon:");
    expect(purchasesViewSrc).not.toContain('expenseStatement');
    expect(purchasesViewSrc).toContain('isCustomDateManual');
    expect(purchasesViewSrc).toContain('InstapayFeeControl');
    expect(purchasesViewSrc).toContain('من أحد الموردين');
    expect(purchasesViewSrc).toContain('عميل من دليل العملاء');
    expect(purchasesViewSrc).toContain('عميل غير مسجل');

    const metrics = computePurchaseMetrics({
      purchaseType: 'cash_liquidity',
      purchasedCashAmount: '10000',
      cashCostAmount: '10000',
      cashCommissionMode: 'deduct',
      cashCommissionFactor: '0.99',
      paymentMethod: 'cash',
      liquiditySourceType: 'supplier',
      treasury: { drawerCash: 5000 }
    });
    expect(metrics.totalInvoiceAmount).toBe(9900);
    expect(metrics.isPurchaseInsufficient).toBe(true);
    expect(metrics.isPurchaseBlocked).toBe(true);

    const accItems = buildGoodsFinalItems({
      goodsFocus: 'accessories',
      items: [
        {
          name: 'شاحن أصلي',
          category: 'chargers',
          unitCost: 200,
          suggestedSalePrice: 300,
          variants: [{ color: '', hex: '#1e293b', quantity: 5 }]
        }
      ]
    });
    expect(accItems[0].quantity).toBe(5);
    expect(accItems[0].totalCost).toBe(1000);
  });

  it('auto-switches from phones to accessories when searching accessories and returns all matching items without an 8-item cap', () => {
    const sampleInventory = [
      { id: 'ph-1', name: 'Samsung Galaxy A55', brand: 'Samsung', storage: '256GB', category: 'phones', variants: [{ color: 'أزرق', quantity: 2 }] },
      ...Array.from({ length: 15 }, (_, idx) => ({
        id: `acc-${idx + 1}`,
        name: `شاحن سريع رقم ${idx + 1}`,
        brand: 'Anker',
        category: 'chargers',
        variants: [{ color: '', quantity: 10 }]
      }))
    ];

    const fromPhonesToAcc = resolveScopedGoodsSearch({
      inventory: sampleInventory,
      goodsFocus: 'phones',
      searchQuery: 'شاحن'
    });
    expect(fromPhonesToAcc.didAutoSwitch).toBe(true);
    expect(fromPhonesToAcc.nextFocus).toBe('accessories');
    expect(fromPhonesToAcc.matches).toHaveLength(15);

    const fromAccToPhones = resolveScopedGoodsSearch({
      inventory: sampleInventory,
      goodsFocus: 'accessories',
      searchQuery: 'A55'
    });
    expect(fromAccToPhones.didAutoSwitch).toBe(true);
    expect(fromAccToPhones.nextFocus).toBe('phones');
    expect(fromAccToPhones.matches).toHaveLength(1);

    const purchasesViewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/PurchasesView.jsx'),
      'utf8'
    );
    expect(purchasesViewSrc).toContain('handleGoodsSearchChange');
    expect(purchasesViewSrc).toContain('goodsSearchLimit');
    expect(purchasesViewSrc).toContain('visibleQuickInventory');
  });

  it('pins and removes quick purchase products independently from quick sales in storage and wires the Quick Purchases section in PurchasesView', () => {
    const prevLS = globalThis.localStorage;
    const prevUid = storage.getActiveUserScope();
    const map = new Map();
    globalThis.localStorage = {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      clear: () => map.clear()
    };
    storage.setActiveUserScope('test-quick-purchase-user');

    try {
      const added = togglePinnedQuickPurchaseProductId('prod-acc-1');
      expect(added.added).toBe(true);
      expect(added.nextIds).toEqual(['prod-acc-1']);
      expect(readPinnedQuickPurchaseProductIds()).toEqual(['prod-acc-1']);
      expect(readPinnedQuickProductIds()).toEqual([]);

      hideQuickPurchaseProductId('prod-acc-2');
      expect(readHiddenQuickPurchaseProductIds()).toEqual(['prod-acc-2']);

      // Re-pinning unhides cleanly
      togglePinnedQuickPurchaseProductId('prod-acc-2');
      expect(readHiddenQuickPurchaseProductIds()).toEqual([]);

      const removed = togglePinnedQuickPurchaseProductId('prod-acc-1');
      expect(removed.added).toBe(false);
      expect(readPinnedQuickPurchaseProductIds()).toEqual(['prod-acc-2']);

      const vfBalKey = buildQuickBalanceKey('vodafone_cash', 'w-1', 'main');
      const instaBalKey = buildQuickBalanceKey('instapay', 'ins-1', 'main');
      const balPin1 = togglePinnedQuickPurchaseBalanceKey(vfBalKey);
      expect(balPin1.added).toBe(true);
      togglePinnedQuickPurchaseBalanceKey(instaBalKey);
      expect(readPinnedQuickPurchaseBalanceKeys()).toEqual([instaBalKey, vfBalKey]);
      expect(readPinnedQuickBalanceKeys()).toEqual([]);

      const balUnpin = togglePinnedQuickPurchaseBalanceKey(vfBalKey);
      expect(balUnpin.added).toBe(false);
      expect(readPinnedQuickPurchaseBalanceKeys()).toEqual([instaBalKey]);
    } finally {
      storage.setActiveUserScope(prevUid);
      globalThis.localStorage = prevLS;
    }

    const purchasesViewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/PurchasesView.jsx'),
      'utf8'
    );
    expect(purchasesViewSrc).toContain('المشتريات السريعة');
    expect(purchasesViewSrc).toContain('togglePinQuickPurchaseProduct');
    expect(purchasesViewSrc).toContain('removeProductFromQuickPurchases');
    expect(purchasesViewSrc).toContain('togglePinQuickPurchaseBalance');
    expect(purchasesViewSrc).toContain('handleQuickSelectPurchaseBalance');
    expect(purchasesViewSrc).toContain('showQuickBalancePicker');
    expect(purchasesViewSrc).toContain('paginatedQuickPurchaseItems');
    expect(purchasesViewSrc).toContain('QUICK_PURCHASE_PAGE_SIZE = 10');
    expect(purchasesViewSrc).toContain('<QuickSectionPagination');
  });

  it('applies supplier default multiplier commission when buying balance and separates VIP/Regular tiers in SearchableClientSelect & Client Directory', () => {
    const supDeduct = { id: 'sup-1', defaultCommissionMode: 'deduct', defaultCommissionFactor: '0.995' };
    const supAdd = { id: 'sup-2', defaultCommissionMode: 'add', defaultCommissionFactor: '1.005' };

    expect(resolveSupplierPurchaseCommission(supDeduct, 'cash_liquidity')).toEqual({ mode: 'deduct', factor: '0.995' });
    expect(resolveSupplierPurchaseCommission(supDeduct, 'instapay_liquidity')).toEqual({ mode: 'deduct', factor: '0.995' });
    expect(resolveSupplierPurchaseCommission(supAdd, 'instant_liquidity')).toEqual({ mode: 'add', factor: '1.005' });
    expect(resolveSupplierPurchaseCommission(null, 'cash_liquidity')).toEqual({ mode: 'deduct', factor: '0.99' });

    const multipliedMetrics = computePurchaseMetrics({
      purchaseType: 'cash_liquidity',
      purchasedCashAmount: '100000',
      cashCostAmount: '100000',
      cashCommissionMode: 'deduct',
      cashCommissionFactor: '0.995',
      paymentMethod: 'credit',
      liquiditySourceType: 'supplier',
      treasury: { drawerCash: 0 }
    });
    expect(multipliedMetrics.totalInvoiceAmount).toBe(99500);

    const selectSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/SearchableClientSelect.jsx'),
      'utf8'
    );
    expect(selectSrc).toContain('normalizeClientTier');
    expect(selectSrc).toContain('كبار العملاء');
    expect(selectSrc).toContain('العملاء العاديين');
    expect(selectSrc).toContain('<optgroup');

    const purchasesViewSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/PurchasesView.jsx'),
      'utf8'
    );
    expect(purchasesViewSrc).toContain('resolveSupplierPurchaseCommission');
    expect(purchasesViewSrc).toContain('resolveClientPurchaseCommission');

    // Regular client defaults to * 0.99; VIP client uses their custom saved commission rate
    const regClient = { id: 'c-reg', clientTier: 'regular', commissionMode: 'none', commissionPercent: '0.995' };
    const vipClientCustom = { id: 'c-vip-1', clientTier: 'vip', commissionMode: 'deduct', commissionPercent: '0.992' };
    const vipClientAdd = { id: 'c-vip-2', clientTier: 'vip', commissionMode: 'add', commissionPercent: '1.005' };
    const vipClientNone = { id: 'c-vip-3', clientTier: 'vip', commissionMode: 'none', commissionPercent: '0.995' };

    expect(resolveClientPurchaseCommission(regClient, 'cash_liquidity')).toEqual({ mode: 'deduct', factor: '0.99' });
    expect(resolveClientPurchaseCommission(regClient, 'instapay_liquidity')).toEqual({ mode: 'deduct', factor: '0.99' });
    expect(resolveClientPurchaseCommission(vipClientCustom, 'cash_liquidity')).toEqual({ mode: 'deduct', factor: '0.992' });
    expect(resolveClientPurchaseCommission(vipClientAdd, 'instapay_liquidity')).toEqual({ mode: 'add', factor: '1.005' });
    expect(resolveClientPurchaseCommission(vipClientNone, 'cash_liquidity')).toEqual({ mode: 'none', factor: '0.995' });

    // All registered suppliers appear in uniqueSuppliers & goods/balance purchase forms
    const ctxSrc = fs.readFileSync(path.join(process.cwd(), 'src/context/CashContext.jsx'), 'utf8');
    expect(ctxSrc).toMatch(/uniqueSuppliers[\s\S]*\(suppliers \|\| \[\]\)\.forEach/);
    expect(purchasesViewSrc).toContain("purchaseType === 'inventory_goods' || (isBalanceTopUp && liquiditySourceType === 'supplier')");
    const modalSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/AddPurchaseModal.jsx'), 'utf8');
    expect(modalSrc).toContain("purchaseType === 'inventory_goods' && suppliers.length > 0");
  });
});
