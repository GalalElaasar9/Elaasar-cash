import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeDailyProfitSummary, computePeriodProfitSummary } from '../src/utils/profitAnalytics.js';
import { calculateWalletStats, computeSalesInvoiceSettlement } from '../src/utils/formatters.js';
import { summarizeClientDebtSources } from '../src/utils/purchaseClientCredit.js';
import { TAB_PERMISSION_DEFINITIONS, PERMISSION_PRESETS } from '../src/utils/securityPermissions.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function readSrc(relPath) {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

describe('Masary & OPay Transfers Audit', () => {
  it('allows 1+ char recipient codes/names and completes immediate payment crediting in CashContext', () => {
    const modalCode = readSrc('src/components/NewTransferModal.jsx');
    expect(modalCode).toMatch(/recipientMode === 'unregistered' && recipientPhone\.trim\(\)\.length > 0/);
    expect(modalCode).not.toMatch(/recipientMode === 'unregistered' && recipientPhone\.trim\(\)\.length >= 3/);

    const ctxCode = readSrc('src/context/CashContext.jsx');
    expect(ctxCode).toMatch(/import\s*\{[\s\S]*\bgetShopWalletCostRate\b[\s\S]*\}\s*from\s*'\.\.\/utils\/formatters'/);
    expect(ctxCode).toMatch(/if\s*\(recordClientRecharge && recipientClientId\)\s*\{/);
    expect(ctxCode).toMatch(/if\s*\(!targetRetailAcc && recordClientRecharge && recipientClientId\)\s*\{/);
    expect(ctxCode).not.toMatch(/else if\s*\(recordClientRecharge && recipientClientId && !recipientWalletId\)/);

    const directStats = calculateWalletStats(
      { id: null, walletType: 'fawry', phoneNumber: '235689' },
      [
        { id: 't1', type: 'recharge', amount: 1000, walletId: null, date: new Date().toISOString() },
        { id: 't2', type: 'transfer_out', amount: 500, walletId: undefined, date: new Date().toISOString() }
      ]
    );
    expect(directStats.hasLimit).toBe(false);
    expect(directStats.totalRecharges).toBe(0);

    const toastCode = readSrc('src/design-system/components/Toast/Toast.jsx');
    expect(toastCode).toMatch(/popover="manual"/);
    expect(toastCode).toMatch(/el\.showPopover\(\)/);
  });
});

describe('Sales Invoice Page & Context Integration', () => {
  it('wires sales tab navigation, storage slice, permission presets, and context actions', () => {
    const appCode = readSrc('src/App.jsx');
    const sidebarCode = readSrc('src/components/Sidebar.jsx');
    const storageCode = readSrc('src/utils/storage.js');
    const ctxCode = readSrc('src/context/CashContext.jsx');
    const salesViewCode = readSrc('src/components/SalesView.jsx');
    const indexCssCode = readSrc('src/index.css');
    const inventoryViewCode = readSrc('src/components/InventoryView.jsx');
    const instantSectionCode = readSrc('src/components/InstantBalanceInventorySection.jsx');
    const bankSectionCode = readSrc('src/components/BankAccountsInventorySection.jsx');

    const salesTab = TAB_PERMISSION_DEFINITIONS.find((t) => t.id === 'sales');
    expect(salesTab).toBeTruthy();
    expect(salesTab.defaultCashier).toBe(true);
    expect(PERMISSION_PRESETS.strict.tabs.sales).toBe(true);
    expect(PERMISSION_PRESETS.standard.tabs.sales).toBe(true);

    expect(appCode).toMatch(/'sales'/);
    expect(appCode).toMatch(/activeTab === 'sales'/);
    expect(sidebarCode).toMatch(/id: 'sales'/);
    expect(storageCode).toMatch(/SALES_INVOICES:\s*'elaasar_cash_sales_invoices_v1'/);
    expect(storageCode).toMatch(/getSalesInvoices\(\)/);
    expect(storageCode).toMatch(/saveSalesInvoices\(/);
    expect(ctxCode).toMatch(/const addSalesInvoice =/);
    expect(ctxCode).toMatch(/const updateSalesInvoice =/);
    expect(ctxCode).toMatch(/const renameSalesInvoice =/);
    expect(ctxCode).toMatch(/const deleteSalesInvoice =/);
    expect(ctxCode).toMatch(/requirePermission\('allowProductSale', 'إصدار فاتورة بيع'\)/);
    expect(ctxCode).toMatch(/requirePermission\('allowEdit', 'تعديل فاتورة مبيعات'\)/);
    expect(ctxCode).toMatch(/const syncAffectedClientAfterTxDeletion =/);
    expect(salesViewCode).toMatch(/hasPermission\('allowProductSale'\)/);
    expect(salesViewCode).toMatch(/hasPermission\('allowEdit'\)/);
    expect(salesViewCode).toContain('سجل الفواتير');
    expect(salesViewCode).toContain('handleStartEditInvoice');
    expect(salesViewCode).toContain('updateSalesInvoice');
    expect(salesViewCode).toContain('renameSalesInvoice');
    expect(salesViewCode).toContain('invoiceName');
    expect(salesViewCode).toContain('handleSendWhatsApp');
    expect(salesViewCode).toContain('buildWhatsAppUrl');
    expect(salesViewCode).toContain('editingInvoice');
    expect(salesViewCode).toMatch(/useDialogPresence\(/);
    expect(salesViewCode).toMatch(/<dialog/);
    expect(salesViewCode).toMatch(/normalizeClientTier\([^)]*\)\s*===\s*'regular'/);
    expect(salesViewCode).toContain('askConfirm');
    expect(salesViewCode).not.toContain('showConfirm');
    expect(salesViewCode).toContain('deleteSalesInvoice');
    expect(salesViewCode).not.toContain('handleAddLineItem');
    expect(salesViewCode).not.toContain('createDialogRef');
    expect(salesViewCode).toContain('المنتجات والأرصدة السريعة');
    expect(salesViewCode).toContain('togglePinQuickProduct');
    expect(salesViewCode).toContain('togglePinQuickBalance');
    expect(salesViewCode).toContain('removeProductFromQuick');
    expect(salesViewCode).toContain('hasActiveSearch');
    expect(salesViewCode).toContain('startResizeSplit');
    expect(salesViewCode).toContain('lg:sticky lg:top-4');
    expect(appCode).toContain('overflow-x-clip');
    expect(salesViewCode).toContain('BALANCE_PROVIDER_FILTERS');
    expect(salesViewCode).not.toContain('cardAirBalance');
    expect(salesViewCode).toContain("itemType: 'balance'");
    expect(inventoryViewCode).toContain('togglePinnedQuickProductId');
    expect(inventoryViewCode).toContain('togglePinnedQuickBalanceKey');
    expect(instantSectionCode).toContain('togglePinnedQuickBalanceKey');
    expect(bankSectionCode).toContain('togglePinnedQuickBalanceKey');
    expect(salesViewCode).toContain('openStatKeys');
    expect(salesViewCode).toContain('salesInvoiceDraft');
    expect(ctxCode).toContain('salesInvoiceDraft');
    expect(ctxCode).toMatch(/\/\/ Sales Invoices Actions[\s\S]*?salesInvoiceDraft,[\s\S]*?setSalesInvoiceDraft,/);
    expect(salesViewCode).toContain('ClientCommissionControl');
    expect(salesViewCode).toContain('useClientCommission');
    expect(salesViewCode).toMatch(
      /useClientCommission\(\s*salesInvoiceDraft\?\.vodafoneMode \|\| 'deduct',\s*salesInvoiceDraft\?\.vodafoneFactor \|\| '0\.99',\s*\{\s*allowAdd:\s*false\s*\}\s*\)/
    );
    expect(salesViewCode).toContain('allowAdd={false}');
    expect(salesViewCode).not.toContain('تقدير الربح');
    expect(salesViewCode).not.toContain('estimatedProfit');
    expect(salesViewCode).toContain('عمولة فودافون كاش');
    expect(salesViewCode).toContain("customerModeFilter !== 'walkin'");
    expect(salesViewCode).toContain("const effectiveStatus = customerMode === 'client' ? paymentStatus : 'paid';");
    expect(salesViewCode).toContain('handlePaidAmountChange');
    expect(salesViewCode).toContain('handleSelectPaymentStatus');
    expect(salesViewCode).toContain('isCustomDateManual');
    expect(salesViewCode).toContain('المبلغ المدفوع من العميل');
    const optionsBlock = salesViewCode.match(/const PAYMENT_METHOD_OPTIONS = \[[\s\S]*?\];/)?.[0] || '';
    expect(optionsBlock).toContain("'cash'");
    expect(optionsBlock).toContain("'vodafone_cash'");
    expect(optionsBlock).toContain("'instapay'");
    expect(optionsBlock).not.toMatch(/'bank'|'fawry'|'obay'|'masary'/);
    expect(ctxCode).toContain('vodafoneCommission');
    expect(ctxCode).toContain('walletCollectedAmount');
    expect(ctxCode).toContain("item?.itemType === 'balance'");
    expect(ctxCode).toContain('paymentSplits');
    expect(ctxCode).toContain('updateSalesInvoiceCustomerName');
    expect(salesViewCode).toContain('vfCustomWalletAmount');
    expect(salesViewCode).toContain('handleAddSplitMethod');
    expect(salesViewCode).toContain('handleSplitAmountChange');
    expect(salesViewCode).toContain('formatInvoicePaymentText');
    expect(salesViewCode).toContain('ElaasarLogo');
    expect(salesViewCode).toContain('إدارة أ/ أحمد الأعصر');
    expect(salesViewCode).toContain('updateSalesInvoiceCustomerName');
    expect(salesViewCode).toContain('print:hidden');
    expect(salesViewCode).toContain('dateFilter');
    expect(salesViewCode).toContain('dayScopedInvoices');
    expect(salesViewCode).toContain('showQuickExpenseModal');
    expect(salesViewCode).toContain("type: 'general_expense'");
    expect(salesViewCode).toContain("paidChannel: 'drawerCash'");
    expect(indexCssCode).toMatch(/@page\s*\{[\s\S]*margin:\s*0mm/);
    expect(indexCssCode).toContain('print-color-adjust: exact');
  });

  it('tracks split Vodafone Cash wallet share accurately in calculateWalletStats', () => {
    const todayIso = new Date().toISOString();
    const walletStats = calculateWalletStats(
      { id: 'shop-wallet-1', isShopWallet: true, walletType: 'vodafone_cash', phoneNumber: '01000000001', totalLimit: 200000, balance: 10000 },
      [
        {
          id: 'tx-split-1',
          type: 'product_sale',
          paymentMethod: 'split',
          amount: 1500,
          walletCollectedAmount: 590,
          shopWalletId: 'shop-wallet-1',
          date: todayIso,
          paymentSplits: [
            { method: 'cash', amount: 900, collectedAmount: 900 },
            { method: 'vodafone_cash', amount: 600, collectedAmount: 590, shopWalletId: 'shop-wallet-1' }
          ]
        }
      ]
    );
    expect(walletStats.hasLimit).toBe(true);
    expect(walletStats.totalRecharges).toBe(590);
    expect(walletStats.todayRecharges).toBe(590);
  });

  it('aggregates pro-rated sales invoice product_sale transactions accurately in profit analytics', () => {
    const dateOnly = '2026-12-24';
    // 2 items on one discounted sales invoice:
    // Item A: 1x Phone 10000 (cost 8500), Item B: 2x Cover 200 each = 400 (cost 100 each = 200)
    // Subtotal = 10400, Discount = 400 -> Net = 10000, Cost = 8700 -> Expected Profit = 1300
    const itemANet = Number((10000 * (10000 / 10400)).toFixed(2));
    const itemBNet = Number((10000 - itemANet).toFixed(2));
    const itemAProfit = Number((itemANet - 8500).toFixed(2));
    const itemBProfit = Number((itemBNet - 200).toFixed(2));

    const txs = [
      {
        id: 'tx-sale-a',
        type: 'product_sale',
        salesInvoiceId: 'sinv-1',
        productName: 'هاتف تجريبي',
        quantity: 1,
        amount: itemANet,
        costPrice: 8500,
        profit: itemAProfit,
        dateOnly,
        date: '2026-12-24T12:00:00.000Z'
      },
      {
        id: 'tx-sale-b',
        type: 'product_sale',
        salesInvoiceId: 'sinv-1',
        productName: 'جراب حماية',
        quantity: 2,
        amount: itemBNet,
        costPrice: 100,
        profit: itemBProfit,
        dateOnly,
        date: '2026-12-24T12:00:00.000Z'
      }
    ];

    const dailySummary = computeDailyProfitSummary({
      daySalesTxs: txs,
      dayTransactions: txs,
      dayPurchases: [],
      selectedDate: dateOnly
    });

    expect(dailySummary.totalSalesRevenue).toBe(10000);
    expect(dailySummary.totalSalesCost).toBe(8700);
    expect(dailySummary.totalSalesProfit).toBe(1300);
    expect(dailySummary.productRows).toHaveLength(2);

    const periodSummary = computePeriodProfitSummary({
      transactions: txs,
      purchases: [],
      period: 'today',
      targetDate: dateOnly
    });

    expect(periodSummary.totalSalesRevenue).toBe(10000);
    expect(periodSummary.totalSalesProfit).toBe(1300);
  });

  it('supports selling multiple colors of the same product in SalesView, SellProductModal, and CashContext', () => {
    const ctxCode = readSrc('src/context/CashContext.jsx');
    const salesViewCode = readSrc('src/components/SalesView.jsx');
    const sellModalCode = readSrc('src/components/SellProductModal.jsx');

    expect(ctxCode).toContain('executeProductVariantSale');
    expect(ctxCode).toContain('sellProductVariants');
    expect(ctxCode).toMatch(/sellProductVariant[\s\S]*sellProductVariants/);

    expect(salesViewCode).toContain('handleAddProductVariantLine');
    expect(salesViewCode).toContain('getMaxForLineColor');
    expect(salesViewCode).toContain('لون آخر');
    expect(salesViewCode).not.toContain('handleAddLineItem');

    expect(sellModalCode).toContain('isMultiColor');
    expect(sellModalCode).toContain('multiQtys');
    expect(sellModalCode).toContain('sellProductVariants');

    const quickPagCode = readSrc('src/components/QuickSectionPagination.jsx');
    expect(quickPagCode).toContain('if (totalItems <= pageSize) return null;');
    expect(salesViewCode).toContain('paginatedQuickItems');
    expect(salesViewCode).toContain('QUICK_PAGE_SIZE = 10');
    expect(salesViewCode).toContain('<QuickSectionPagination');
    expect(salesViewCode).not.toContain('QUICK_BALANCE_AMOUNTS');
    expect(salesViewCode).not.toContain('نفس المبلغ');
    expect(salesViewCode).toContain('computeSalesInvoiceSettlement');
    expect(salesViewCode).toContain('settledPaymentStatus');
    expect(salesViewCode).toContain('displayedStatus === st.id');

    // Client paying 10,000 via Vodafone Cash (0.99 = 9,900 net) leaves 100 remaining debt on client
    const fullVf = computeSalesInvoiceSettlement({
      netTotal: 10000,
      nominalPaid: 10000,
      walletCollectedAmount: 9900,
      isClientMode: true
    });
    expect(fullVf.settledPaidAmount).toBe(9900);
    expect(fullVf.remainingAmount).toBe(100);
    expect(fullVf.paymentStatus).toBe('partial');

    // Split payment 920 cash + 10,000 Vodafone Cash (9,900 net) on 10,920 invoice = 10,820 settled, 100 remaining
    const splitVf = computeSalesInvoiceSettlement({
      netTotal: 10920,
      nominalPaid: 10920,
      walletCollectedAmount: 10820,
      isClientMode: true
    });
    expect(splitVf.settledPaidAmount).toBe(10820);
    expect(splitVf.remainingAmount).toBe(100);
    expect(splitVf.paymentStatus).toBe('partial');

    // Split payment 10,000 Vodafone Cash (9,900 net) + 100 InstaPay (10,100 nominal / 10,000 collected) on 10,000 invoice = fully settled (0 remaining)
    const vfPlusInstapay = computeSalesInvoiceSettlement({
      netTotal: 10000,
      nominalPaid: 10000,
      walletCollectedAmount: 10000,
      isClientMode: true
    });
    expect(vfPlusInstapay.settledPaidAmount).toBe(10000);
    expect(vfPlusInstapay.remainingAmount).toBe(0);
    expect(vfPlusInstapay.paymentStatus).toBe('paid');

    const walkinVfPlusInstapay = computeSalesInvoiceSettlement({
      netTotal: 10000,
      nominalPaid: 10100,
      walletCollectedAmount: 10000,
      isClientMode: false
    });
    expect(walkinVfPlusInstapay.settledPaidAmount).toBe(10000);
    expect(walkinVfPlusInstapay.remainingAmount).toBe(0);
    expect(walkinVfPlusInstapay.paymentStatus).toBe('paid');

    expect(salesViewCode).toContain('max-h-[42vh] lg:max-h-[46%] overflow-y-auto');
    expect(salesViewCode).toContain('Math.abs(walletCollectedAmount - effectivePaid) <= 0.05');
    expect(salesViewCode).toContain('submitBlockReason');
    expect(salesViewCode).toContain('يرجى اختيار العميل العادي المسجل لإتمام الفاتورة');
    expect(salesViewCode).toContain('walletDepositAmount: sp.amount');
    expect(salesViewCode).not.toContain('تقسيم الدفع:');
    expect(salesViewCode).not.toContain('الصافي المستلم على فودافون كاش');
    expect(ctxCode).toContain('matchesNetWithVfFee');
    expect(ctxCode).toContain('walletDepositAmount');
    expect(ctxCode).toContain('const spDepositAmt = Number(sp.walletDepositAmount ?? spInvoiceAmt) || 0;');

    const debtSummary = summarizeClientDebtSources(
      {
        hasExcessDebt: false,
        hasExcessCredit: false,
        totals: { baseAmount: 4000, finalAmount: 4000 },
        activeAssignedDebts: [
          {
            id: 'tx-inv-debt-1',
            salesInvoiceId: 'sinv-1',
            salesInvoiceNumber: 'INV-123456',
            amount: 990,
            assignedFromClientName: 'المحل (فاتورة مبيعات)',
            date: '2026-12-26T00:00:00.000Z'
          }
        ]
      },
      [],
      'c-1'
    );
    expect(debtSummary.rechargeDebt).toBe(4000);
    expect(debtSummary.invoicesDebt).toBe(990);
    expect(debtSummary.invoicesCount).toBe(1);
    expect(debtSummary.hasMixedSources).toBe(true);
    expect(debtSummary.totalDebtBeforePayment).toBe(4990);

    const clientAccCode = readSrc('src/components/ClientAccountsView.jsx');
    expect(clientAccCode).toContain('summarizeClientDebtSources');
    expect(clientAccCode).toContain('ClientDebtBreakdownChip');
    expect(clientAccCode).toContain('MoreVertical');
    expect(clientAccCode).toContain('PopoverItem');
    expect(clientAccCode).toContain('max-h-[min(75vh,26rem)] flex flex-col overflow-hidden');
    expect(clientAccCode).toContain('رصيد');
    expect(clientAccCode).toContain('فواتير');
  });
});
