import { describe, it, expect } from 'vitest';
import {
  cleanEgyptianPhone,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  buildWhatsAppUrl,
  formatPhone,
  formatCurrency,
  getLocalDateString,
  calculateMultiplierCommission,
  toggleCommissionFactor,
  calculateClientCycleTotals,
  extractSupplierAttribution,
  getClientSupplierSummary,
  getSupplierTransferShopProfit,
  calculateWalletStats,
  DEFAULT_WALLET_LIMIT,
  DAILY_TRANSFER_OUT_LIMIT
} from '../src/utils/formatters.js';
import {
  getInstantProvider,
  getInstantTypeLabel,
  getInstantProviderTypes,
  isValidInstantType,
  getDefaultInstantType,
  formatInstantAccountLabel
} from '../src/utils/instantBalance.js';

describe('Egyptian Phone Validation & Normalization', () => {
  it('cleans Arabic digits, spaces, and international prefixes', () => {
    expect(cleanEgyptianPhone('٠١٠ ١٢٣٤ ٥٦٧٨')).toBe('01012345678');
    expect(cleanEgyptianPhone('+201012345678')).toBe('01012345678');
    expect(cleanEgyptianPhone('00201112345678')).toBe('01112345678');
    expect(cleanEgyptianPhone('201212345678')).toBe('01212345678');
  });

  it('validates all four Egyptian telecom carriers correctly', () => {
    expect(isValidEgyptianPhone('01011119018')).toBe(true);
    expect(isValidEgyptianPhone('01122223333')).toBe(true);
    expect(isValidEgyptianPhone('01233334444')).toBe(true);
    expect(isValidEgyptianPhone('01544445555')).toBe(true);

    expect(isValidEgyptianPhone('01911112222')).toBe(false);
    expect(isValidEgyptianPhone('010123456')).toBe(false);
    expect(getEgyptianPhoneError('010123')).toContain('ناقص');
    expect(getEgyptianPhoneError('01812345678')).toContain('غير صحيحة');
  });

  it('identifies telecom carrier and formats phone/WhatsApp URL', () => {
    expect(getEgyptianCarrier('01011119018').code).toBe('010');
    expect(getEgyptianCarrier('01555556666').code).toBe('015');
    expect(formatPhone('01011119018')).toBe('010 1111 9018');
    expect(buildWhatsAppUrl('01011119018', 'مرحبا')).toContain('https://wa.me/201011119018?text=');
  });
});

describe('Multiplier Commission & Dual Supplier/Client Profit Spreads', () => {
  it('computes deduction and addition multipliers accurately', () => {
    const deduct = calculateMultiplierCommission(10000, 'deduct', '0.995');
    expect(deduct.finalAmount).toBeCloseTo(9950, 2);
    expect(deduct.commissionAmount).toBeCloseTo(50, 2);
    expect(deduct.effectiveMode).toBe('deduct');

    const add = calculateMultiplierCommission(10000, 'add', '1.005');
    expect(add.finalAmount).toBeCloseTo(10050, 2);
    expect(add.commissionAmount).toBeCloseTo(50, 2);
    expect(add.effectiveMode).toBe('add');

    const none = calculateMultiplierCommission(10000, 'none', '0.995');
    expect(none.finalAmount).toBe(10000);
    expect(none.commissionAmount).toBe(0);
  });

  it('supports fraction rates < 0.5 as fallback percentage ratios', () => {
    const fracDeduct = calculateMultiplierCommission(10000, 'deduct', '0.005');
    expect(fracDeduct.finalAmount).toBeCloseTo(9950, 2);
    const fracAdd = calculateMultiplierCommission(10000, 'add', '0.01');
    expect(fracAdd.finalAmount).toBeCloseTo(10100, 2);
  });

  it('toggles factor symmetrically between add and deduct', () => {
    expect(toggleCommissionFactor('0.995', 'add')).toBe('1.005');
    expect(toggleCommissionFactor('1.005', 'deduct')).toBe('0.995');
    expect(toggleCommissionFactor('0.99', 'add')).toBe('1.01');
  });

  it('computes shop profit accurately when supplier charge differs from client charge', () => {
    // Raw transfer 10,000 -> supplier gets 0.990 (9,900), client charged 0.998 (9,980) -> shop profit = 80
    const profit1 = getSupplierTransferShopProfit({
      rawAmount: 10000,
      amount: 9900,
      clientAmount: 9980
    });
    expect(profit1).toBe(80);

    // Explicit stored shopProfit wins (e.g. from supplier 9,920 -> client 10,050 = 130)
    expect(getSupplierTransferShopProfit({ shopProfit: 130, amount: 9920, clientAmount: 10050 })).toBe(130);
  });
});

describe('Client Cycle Totals & Preset Commission Protection', () => {
  it('does NOT double-multiply transactions carrying hasPresetClientCommission', () => {
    const txs = [
      { id: 't1', amount: 10000 }, // regular line recharge -> multiplied by 0.995 = 9950
      {
        id: 't2',
        amount: 9980, // already calculated with client factor 0.998 from supplier
        rawAmount: 10000,
        hasPresetClientCommission: true
      }
    ];
    const totals = calculateClientCycleTotals(txs, 'deduct', '0.995');
    expect(totals.baseAmount).toBe(20000);
    expect(totals.finalAmount).toBeCloseTo(19930, 2); // 9950 + 9980 (NOT 9950 + 9930.10!)
    expect(totals.hasAnyPreset).toBe(true);
    expect(totals.hasOnlyPreset).toBe(false);
  });

  it('reports exact commission when all transactions have preset commissions', () => {
    const txs = [
      { id: 't1', amount: 10050, rawAmount: 10000, hasPresetClientCommission: true }
    ];
    const totals = calculateClientCycleTotals(txs, 'none', '0.995');
    expect(totals.finalAmount).toBe(10050);
    expect(totals.commissionAmount).toBe(50);
    expect(totals.effectiveMode).toBe('add');
    expect(totals.hasOnlyPreset).toBe(true);
  });
});

describe('Client-Supplier Attribution & Auto-Reconciliation Helper', () => {
  it('extracts supplier attribution from structured fields and Arabic note formats', () => {
    expect(extractSupplierAttribution({ supplierName: 'شركة النور', supplierId: 'sup-1' }))
      .toEqual({ supplierId: 'sup-1', supplierName: 'شركة النور' });
    expect(extractSupplierAttribution({ notes: 'محوّل من أبو علاء - كود TX123' }))
      .toEqual({ supplierId: null, supplierName: 'أبو علاء' });
    expect(extractSupplierAttribution({ notes: 'شحن بواسطة المورد (سيد) - تحويل رصيد' }))
      .toEqual({ supplierId: null, supplierName: 'سيد' });
  });

  it('prevents duplicate attribution between linked recharges and unlinked transfers', () => {
    const nowIso = new Date().toISOString();
    const client = {
      id: 'c1',
      name: 'أحمد محمود',
      wallets: [{ id: 'w1', phoneNumber: '01012345678' }]
    };
    const transactions = [
      {
        id: 'tx-1',
        type: 'recharge',
        walletId: 'w1',
        clientId: 'c1',
        amount: 5000,
        supplierId: 's1',
        supplierName: 'المورد الأول',
        supplierTransferId: 'tr-1',
        date: nowIso
      }
    ];
    const suppliers = [
      {
        id: 's1',
        name: 'المورد الأول',
        transfers: [
          {
            id: 'tr-1', // already recorded via tx-1
            clientId: 'c1',
            walletId: 'w1',
            amount: 5000,
            clientPaymentType: 'deferred',
            date: nowIso
          },
          {
            id: 'tr-2', // unlinked transfer
            recipientPhone: '01012345678',
            amount: 2000,
            clientPaymentType: 'deferred',
            date: nowIso
          },
          {
            id: 'tr-3', // immediate paid client transfer should NOT appear as unlinked debt
            recipientPhone: '01012345678',
            amount: 1000,
            clientPaymentType: 'immediate',
            date: nowIso
          }
        ]
      }
    ];

    const summary = getClientSupplierSummary({ client, transactions, suppliers });
    expect(summary.supplierAttributions).toHaveLength(1);
    expect(summary.supplierAttributions[0]).toMatchObject({ supplierName: 'المورد الأول', amount: 5000, count: 1 });
    expect(summary.unlinkedSupplierTransfers).toHaveLength(1);
    expect(summary.unlinkedSupplierTransfers[0].id).toBe('tr-2');
  });
});

describe('Wallet Stats & Daily / Monthly Limit Accounting', () => {
  it('enforces shop wallet 60k daily limit, 200k monthly cap, and actual spendable balance', () => {
    const todayKey = getLocalDateString(new Date());
    const activeMonth = todayKey.slice(0, 7);
    const wallet = {
      id: 'shop-wallet-1',
      label: 'خط 1',
      isShopWallet: true,
      balance: 45000,
      totalLimit: DEFAULT_WALLET_LIMIT
    };
    const txs = [
      {
        id: 'out-1',
        walletId: 'shop-wallet-1',
        type: 'transfer_out',
        amount: 30000,
        date: `${todayKey}T10:00:00`
      },
      {
        id: 'sup-pay-1',
        walletId: 'shop-wallet-1',
        type: 'purchase_payment',
        amount: 10000,
        date: `${todayKey}T12:00:00`
      },
      {
        id: 'in-1',
        walletId: 'shop-wallet-1',
        type: 'recharge',
        amount: 50000,
        date: `${todayKey}T09:00:00`
      }
    ];

    const stats = calculateWalletStats(wallet, txs, activeMonth);
    expect(stats.totalTransfersOut).toBe(40000);
    expect(stats.remainingLimit).toBe(DEFAULT_WALLET_LIMIT - 40000);
    expect(stats.remainingDailyTransfer).toBe(DAILY_TRANSFER_OUT_LIMIT - 40000); // 20,000 remaining today
    // Spendable now is bounded by min(45,000 balance, 20,000 daily remaining, 160,000 monthly remaining) = 20,000
    expect(stats.availableToTransfer).toBe(20000);
    expect(stats.totalMonthlyIncoming).toBe(50000);
    expect(stats.remainingIncomingLimit).toBe(150000);
  });

  it('tracks creditor payout & client collection impacts on shop wallet', () => {
    const todayKey = getLocalDateString(new Date());
    const activeMonth = todayKey.slice(0, 7);
    const wallet = {
      id: 'shop-wallet-2',
      isShopWallet: true,
      balance: 80000,
      totalLimit: 200000
    };
    const txs = [
      {
        id: 'p1',
        type: 'client_payment',
        shopWalletId: 'shop-wallet-2',
        paidChannel: 'vodafoneCash',
        isCreditorPayout: true,
        amount: 15000,
        date: `${todayKey}T11:00:00`
      },
      {
        id: 'p2',
        type: 'client_payment',
        shopWalletId: 'shop-wallet-2',
        paidChannel: 'vodafoneCash',
        isCreditorPayout: false,
        amount: 9950,
        rawAmount: 10000,
        date: `${todayKey}T13:00:00`
      }
    ];
    const stats = calculateWalletStats(wallet, txs, activeMonth);
    expect(stats.todayTransfersOut).toBe(15000);
    expect(stats.todayRecharges).toBe(10000); // rawAmount used for incoming liquidity
  });
});

describe('Instant Balance Providers & Currency Formatting', () => {
  it('validates fawry/masary/obay provider types and labels', () => {
    expect(getInstantProvider('fawry').label).toBe('فوري');
    expect(isValidInstantType('fawry', 'master')).toBe(true);
    expect(isValidInstantType('fawry', 'collector')).toBe(false);
    expect(isValidInstantType('obay', 'collector')).toBe(true);
    expect(getDefaultInstantType('obay')).toBe('collector');
    expect(getInstantProviderTypes('masary')).toEqual(['master', 'retail_machine']);
    expect(getInstantTypeLabel('retail_machine')).toBe('مكنة تجزئة');
    expect(formatInstantAccountLabel({ provider: 'fawry', numberType: 'master', label: 'فوري ١' }))
      .toBe('فوري ١ — فوري (ماستر)');
    expect(formatCurrency(12500.5)).toBe('12,500.5 ج.م');
  });
});
