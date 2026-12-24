import { describe, it, expect } from 'vitest';
import {
  cleanEgyptianPhone,
  convertArabicDigits,
  sanitizeDecimalInput,
  cleanInstantAccountNumber,
  matchesClientSearch,
  filterClientWalletsForQuery,
  isValidEgyptianPhone,
  getEgyptianPhoneError,
  getEgyptianCarrier,
  resolveWalletCarrier,
  buildWhatsAppUrl,
  formatPhone,
  formatPhoneLtr,
  formatCurrency,
  getLocalDateString,
  calculateMultiplierCommission,
  toggleCommissionFactor,
  calculateClientCycleTotals,
  extractSupplierAttribution,
  isInstapayFundedRecord,
  getClientSupplierSummary,
  getSupplierTransferShopProfit,
  calculateWalletStats,
  computeClientMultiDayBreakdown,
  buildClientWhatsAppStatement,
  resolveActiveEntityShiftMeta,
  createDailyShiftSession,
  closeDailyShiftSession,
  resolveArchiveRechargeAmounts,
  getTxRawRechargeAmount,
  resolveEntityCommissionPreset,
  formatCommissionBadgeText,
  findShopDuplicateWallet,
  findClientSameShiftDuplicateWallet,
  getPaginationItems,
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
    // Ported MNP number: 011 prefix manually set to Vodafone Cash
    const ported = getEgyptianCarrier('01122223333', 'vodafone');
    expect(ported.id).toBe('vodafone');
    expect(ported.name).toBe('فودافون كاش');
    expect(ported.code).toBe('011');
    expect(ported.isCustom).toBe(true);
    expect(resolveWalletCarrier({ phoneNumber: '01122223333', carrier: 'vodafone' }).name).toBe('فودافون كاش');
    expect(resolveWalletCarrier({ phoneNumber: '01233334444' }).name).toBe('أورنج كاش');
    expect(formatPhone('01011119018')).toBe('010 1111 9018');
    expect(formatPhoneLtr('01212121212')).toBe('\u2066012 1212 1212\u2069');
    expect(formatPhoneLtr('')).toBe('');
    expect(formatPhone('88812345')).toBe('88812345');
    expect(formatPhone('12345678901234')).toBe('12345678901234');
    expect(cleanInstantAccountNumber('١٢٣٤٥٦')).toBe('123456');
    expect(cleanInstantAccountNumber('90012345678901')).toBe('90012345678901');
    expect(matchesClientSearch({ name: 'قلاققة', whatsappPhone: '01232326598', wallets: [{ phoneNumber: '01045698745', label: 'فودافون' }] }, 'قلاق')).toBe(true);
    expect(matchesClientSearch({ name: 'قلاققة', whatsappPhone: '01232326598', wallets: [{ phoneNumber: '01045698745', label: 'فودافون' }] }, '4569')).toBe(true);
    expect(matchesClientSearch({ name: 'قلاققة', whatsappPhone: '01232326598', wallets: [{ phoneNumber: '01045698745', label: 'فودافون' }] }, '٠١٢٣٢')).toBe(true);
    expect(matchesClientSearch({ name: 'قلاققة', whatsappPhone: '01232326598', wallets: [{ phoneNumber: '01045698745', label: 'فودافون' }] }, '015999')).toBe(false);
    const tenWallets = Array.from({ length: 10 }, (_, idx) => ({ id: `w-${idx}`, phoneNumber: `0100000000${idx}`, label: `محفظة ${idx + 1}` }));
    const multiClient = { name: 'محمود', wallets: tenWallets };
    expect(filterClientWalletsForQuery(multiClient, tenWallets, '0007').map(w => w.id)).toEqual(['w-7']);
    expect(filterClientWalletsForQuery(multiClient, tenWallets, 'محمود')).toHaveLength(10);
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

  it('resolves saved default commission presets and badges for both suppliers and clients', () => {
    const sup = { defaultCommissionMode: 'deduct', defaultCommissionFactor: '0.994' };
    expect(resolveEntityCommissionPreset(sup)).toEqual({ mode: 'deduct', factor: '0.994' });
    expect(formatCommissionBadgeText('deduct', '0.994')).toBe('خصم ×0.994');

    const cli = { commissionMode: 'add', commissionPercent: 1.005 };
    expect(resolveEntityCommissionPreset(cli)).toEqual({ mode: 'add', factor: '1.005' });
    expect(formatCommissionBadgeText('add', 1.005)).toBe('إضافة ×1.005');

    const neutral = { defaultCommissionMode: 'none', defaultCommissionFactor: '1' };
    expect(resolveEntityCommissionPreset(neutral)).toEqual({ mode: 'none', factor: '0.995' });
    expect(formatCommissionBadgeText('none', '1')).toBe('');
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

  it('deducts physical rawAmount (e.g. 5,000) instead of discounted client accounting amount (e.g. 4,970) from client wallet daily and monthly limits', () => {
    const todayKey = getLocalDateString(new Date());
    const activeMonth = todayKey.slice(0, 7);
    const clientWallet = {
      id: 'client-w-1',
      isShopWallet: false,
      totalLimit: DEFAULT_WALLET_LIMIT
    };
    const txs = [
      {
        id: 'rc-sup-1',
        walletId: 'client-w-1',
        type: 'recharge',
        isShopWallet: false,
        amount: 4970, // Net client debt after 0.994 commission
        rawAmount: 5000, // Actual amount sent into the SIM wallet
        hasPresetClientCommission: true,
        date: `${todayKey}T14:00:00`
      }
    ];

    const stats = calculateWalletStats(clientWallet, txs, activeMonth);
    expect(stats.todayRecharges).toBe(5000);
    expect(stats.totalRecharges).toBe(5000);
    expect(stats.remainingClientDaily).toBe(55000);
    expect(stats.remainingClientMonthly).toBe(195000);

    // Client billing still reflects net 4,970
    const cycleTotals = calculateClientCycleTotals(txs);
    expect(cycleTotals.baseAmount).toBe(5000);
    expect(cycleTotals.finalAmount).toBe(4970);

    // Archive display helper resolves shipped 5,000 from linked tx even on legacy archive rows lacking rawRechargeAmount
    expect(getTxRawRechargeAmount(txs[0])).toBe(5000);
    expect(getTxRawRechargeAmount({ amount: 4970 })).toBe(4970);
    const txById = new Map(txs.map(t => [t.id, t]));
    const legacyArch = {
      id: 'arch-1',
      transactionId: 'rc-sup-1',
      operationCategory: 'recharge',
      rechargeAmount: 4970
    };
    expect(resolveArchiveRechargeAmounts(legacyArch, txById)).toEqual({
      rawRechargeAmt: 5000,
      netRechargeAmt: 4970,
      hasCommissionDiff: true
    });
  });

  it('caps shop wallet receivable amount in a new month by carryover balance (50k left -> 150k receivable to reach 200k)', () => {
    const wallet = {
      id: 'shop-wallet-carryover',
      label: 'خط المحل',
      isShopWallet: true,
      balance: 50000,
      totalLimit: 200000,
      monthlyInflowMonth: '2026-11',
      monthlyInflowExtra: 200000
    };
    const prevMonthTxs = [
      { id: 'm1-in', walletId: 'shop-wallet-carryover', type: 'recharge', amount: 200000, date: '2026-11-05T10:00:00' },
      { id: 'm1-out', walletId: 'shop-wallet-carryover', type: 'transfer_out', amount: 150000, date: '2026-11-20T12:00:00' }
    ];

    const newMonthStats = calculateWalletStats(wallet, prevMonthTxs, '2026-12');
    expect(newMonthStats.actualBalance).toBe(50000);
    expect(newMonthStats.totalMonthlyIncoming).toBe(0);
    expect(newMonthStats.remainingMonthlyReceive).toBe(200000);
    expect(newMonthStats.remainingWalletCapacity).toBe(150000);
    expect(newMonthStats.remainingIncomingLimit).toBe(150000);
    expect(newMonthStats.roomInWallet).toBe(150000);
    expect(newMonthStats.maxAllowedDeposit).toBe(150000);
    expect(newMonthStats.isCappedByWalletBalance).toBe(true);
    expect(newMonthStats.isReceiveExhausted).toBe(false);

    // After topping up 150,000 in the new month, balance reaches 200,000 and incoming room is 0
    const toppedUpStats = calculateWalletStats(
      { ...wallet, balance: 200000 },
      [...prevMonthTxs, { id: 'm2-in', walletId: 'shop-wallet-carryover', type: 'recharge', amount: 150000, date: '2026-12-02T10:00:00' }],
      '2026-12'
    );
    expect(toppedUpStats.remainingIncomingLimit).toBe(0);
    expect(toppedUpStats.isReceiveExhausted).toBe(true);
    expect(toppedUpStats.isReceiveOverCap).toBe(false);

    // Exceeding 200k balance via deposit flags over-cap even if monthly inflow <= 200k
    const overBalStats = calculateWalletStats(
      { ...wallet, balance: 210000 },
      [...prevMonthTxs, { id: 'm2-in-over', walletId: 'shop-wallet-carryover', type: 'recharge', amount: 160000, date: '2026-12-02T10:00:00' }],
      '2026-12'
    );
    expect(overBalStats.remainingIncomingLimit).toBe(0);
    expect(overBalStats.isReceiveOverCap).toBe(true);
    expect(overBalStats.overReceiveAmount).toBe(10000);
  });

  it('blocks duplicate shop wallet phones unconditionally while allowing duplicate client phones across different shifts', () => {
    const shopWallets = [
      { id: 'sw-1', phoneNumber: '01099998888', label: 'خط المحل 1' }
    ];
    expect(findShopDuplicateWallet(shopWallets, '010 9999 8888')?.id).toBe('sw-1');
    expect(findShopDuplicateWallet(shopWallets, '01099998888', 'sw-1')).toBeNull();
    expect(findShopDuplicateWallet(shopWallets, '01011112222')).toBeNull();

    const now = new Date('2026-12-09T10:00:00.000Z');
    // Active shift 1 has 01012345678 -> blocked if added again in shift 1
    const clientInShift1 = {
      id: 'c-dup',
      dailyShift: {
        isActive: true,
        shiftId: 'shift-1',
        businessDate: '2026-12-09',
        startedAt: '2026-12-09T08:00:00.000Z'
      },
      wallets: [
        {
          id: 'w-s1',
          phoneNumber: '01012345678',
          shiftId: 'shift-1',
          shiftBusinessDate: '2026-12-09',
          createdAt: '2026-12-09T08:15:00.000Z'
        }
      ]
    };
    expect(findClientSameShiftDuplicateWallet(clientInShift1, '01012345678', null, now)?.id).toBe('w-s1');

    // Once shift 1 is closed and shift 2 is active -> adding 01012345678 in shift 2 is allowed!
    const clientInShift2 = {
      ...clientInShift1,
      dailyShift: {
        isActive: true,
        shiftId: 'shift-2',
        businessDate: '2026-12-09',
        startedAt: '2026-12-09T11:00:00.000Z'
      }
    };
    expect(findClientSameShiftDuplicateWallet(clientInShift2, '01012345678', null, now)).toBeNull();

    // If shift 1 was closed and no new shift opened yet -> adding again is allowed, then adding twice in the new unshifted window is blocked
    const afterCloseClient = {
      id: 'c-dup',
      dailyShift: {
        isActive: false,
        lastEndedAt: '2026-12-09T10:30:00.000Z'
      },
      wallets: [
        ...clientInShift1.wallets
      ]
    };
    expect(findClientSameShiftDuplicateWallet(afterCloseClient, '01012345678', null, new Date('2026-12-09T11:00:00.000Z'))).toBeNull();

    // Unshifted wallet from yesterday (2026-12-08) does NOT block adding the same number today (2026-12-09)
    const multiDayClient = {
      id: 'c-days',
      wallets: [
        {
          id: 'w-yesterday',
          phoneNumber: '01055556666',
          shiftId: null,
          shiftBusinessDate: '2026-12-08',
          createdAt: '2026-12-08T12:00:00.000Z'
        }
      ]
    };
    expect(findClientSameShiftDuplicateWallet(multiDayClient, '01055556666', null, new Date('2026-12-09T10:00:00.000Z'))).toBeNull();
    expect(findClientSameShiftDuplicateWallet(multiDayClient, '01055556666', null, new Date('2026-12-08T15:00:00.000Z'))?.id).toBe('w-yesterday');
  });

  it('shows all page numbers up to 8 pages and collapses with ellipsis when > 8 pages', () => {
    expect(getPaginationItems(1, 5, 8)).toEqual([1, 2, 3, 4, 5]);
    expect(getPaginationItems(4, 8, 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);

    expect(getPaginationItems(1, 12, 8)).toEqual([1, 2, 3, 4, 'ellipsis-right', 12]);
    expect(getPaginationItems(6, 12, 8)).toEqual([1, 'ellipsis-left', 5, 6, 7, 'ellipsis-right', 12]);
    expect(getPaginationItems(12, 12, 8)).toEqual([1, 'ellipsis-left', 9, 10, 11, 12]);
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

describe('Client Multi-Day Unpaid Breakdown & WhatsApp Statement', () => {
  it('breaks down yesterday unpaid balance after partial payment plus today charges accurately', () => {
    const yesterday = '2026-12-03';
    const today = '2026-12-04';
    const recharges = [
      ...Array.from({ length: 10 }, (_, idx) => ({
        id: `rc-y-${idx}`,
        type: 'recharge',
        amount: 1000,
        hasPresetClientCommission: true,
        date: `${yesterday}T14:00:00`,
        dateOnly: yesterday,
        shiftBusinessDate: yesterday
      })),
      {
        id: 'rc-t-1',
        type: 'recharge',
        amount: 2000,
        hasPresetClientCommission: true,
        date: `${today}T10:00:00`,
        dateOnly: today
      },
      {
        id: 'rc-t-2',
        type: 'recharge',
        amount: 3000,
        hasPresetClientCommission: true,
        date: `${today}T11:00:00`,
        dateOnly: today
      }
    ];
    const payments = [
      { id: 'pay-1', type: 'client_payment', amount: 4000, date: `${yesterday}T20:00:00`, dateOnly: yesterday }
    ];

    const breakdown = computeClientMultiDayBreakdown({
      recharges,
      payments,
      commissionMode: 'none',
      commissionPercent: '1',
      remainingDebt: 11000,
      currentDayKey: today
    });

    expect(breakdown.previousUnpaidDays).toHaveLength(1);
    expect(breakdown.previousUnpaidDays[0].dayKey).toBe(yesterday);
    expect(breakdown.previousUnpaidDays[0].grossDue).toBe(10000);
    expect(breakdown.previousUnpaidDays[0].paidApplied).toBe(4000);
    expect(breakdown.previousUnpaidDays[0].remaining).toBe(6000);

    expect(breakdown.todayUnpaid).not.toBeNull();
    expect(breakdown.todayUnpaid.dayKey).toBe(today);
    expect(breakdown.todayUnpaid.remaining).toBe(5000);

    const msg = buildClientWhatsAppStatement({
      clientName: 'محمود السيد',
      walletsCount: 2,
      baseAmount: 15000,
      effectiveMode: 'none',
      finalAmount: 15000,
      paidAmount: 4000,
      remainingDebt: 11000,
      recharges,
      payments,
      currentDayKey: today
    });

    expect(msg).toContain('محمود السيد');
    expect(msg).toContain('كان متبقي على حضرتكم من يوم');
    expect(msg).toContain('6,000 ج.م');
    expect(msg).toContain('تم سداد 4,000 ج.م');
    expect(msg).toContain('وعليكم اليوم');
    expect(msg).toContain('5,000 ج.م');
    expect(msg).toContain('إجمالي المبلغ المطلوب سداده الآن: 11,000 ج.م');
  });

  it('attributes post-midnight recharges under open shiftBusinessDate until day close', () => {
    const shiftDay = '2026-12-03';
    const nextDay = '2026-12-04';
    const recharges = [
      {
        id: 'rc-late',
        type: 'recharge',
        amount: 2500,
        hasPresetClientCommission: true,
        date: `${nextDay}T00:45:00`,
        dateOnly: shiftDay,
        shiftBusinessDate: shiftDay
      }
    ];

    const breakdownWhileOpen = computeClientMultiDayBreakdown({
      recharges,
      payments: [],
      remainingDebt: 2500,
      currentDayKey: shiftDay
    });
    expect(breakdownWhileOpen.todayUnpaid?.dayKey).toBe(shiftDay);
    expect(breakdownWhileOpen.previousUnpaidDays).toHaveLength(0);

    const breakdownNextDay = computeClientMultiDayBreakdown({
      recharges,
      payments: [],
      remainingDebt: 2500,
      currentDayKey: nextDay
    });
    expect(breakdownNextDay.previousUnpaidDays).toHaveLength(1);
    expect(breakdownNextDay.previousUnpaidDays[0].dayKey).toBe(shiftDay);
  });

  it('uses FIFO payment allocation so fully paid prior days drop out when payments exceed prior balance', () => {
    const yesterday = '2026-12-03';
    const today = '2026-12-04';
    const recharges = [
      { id: 'r1', type: 'recharge', amount: 10000, hasPresetClientCommission: true, dateOnly: yesterday },
      { id: 'r2', type: 'recharge', amount: 5000, hasPresetClientCommission: true, dateOnly: today }
    ];
    const payments = [{ id: 'p1', type: 'client_payment', amount: 12000, dateOnly: today }];

    const breakdown = computeClientMultiDayBreakdown({
      recharges,
      payments,
      remainingDebt: 3000,
      currentDayKey: today
    });

    expect(breakdown.previousUnpaidDays).toHaveLength(0);
    expect(breakdown.todayUnpaid?.remaining).toBe(3000);
    expect(breakdown.todayUnpaid?.paidApplied).toBe(2000);
  });
});

describe('Shared Daily Shift Session Helpers (Clients & Suppliers)', () => {
  it('creates an active shift session and resolves post-midnight transactions into the open businessDate', () => {
    const startNow = new Date(2026, 11, 3, 21, 30, 0);
    const session = createDailyShiftSession('sup-99', 'sshift', startNow);

    expect(session.isActive).toBe(true);
    expect(session.shiftId).toContain('sshift-sup-99-2026-12-03');
    expect(session.businessDate).toBe('2026-12-03');

    const sup = { id: 'sup-99', dailyShift: session };
    // Even if a transfer arrives with no explicit date or today's clock date while open, it stays in 2026-12-03
    const metaNoExplicit = resolveActiveEntityShiftMeta(sup, null);
    expect(metaNoExplicit).toEqual({
      shiftId: session.shiftId,
      shiftBusinessDate: '2026-12-03'
    });

    // Explicitly backdated historical entry should NOT hijack into the active shift unless it's today or shift day
    const metaHistorical = resolveActiveEntityShiftMeta(sup, '2025-01-15T10:00:00');
    expect(metaHistorical).toEqual({ shiftId: null, shiftBusinessDate: null });
  });

  it('closes an open shift session with past-midnight flag and archives closing balance', () => {
    const startNow = new Date(2026, 11, 3, 22, 0, 0);
    const session = createDailyShiftSession('sup-99', 'sshift', startNow);
    const closeNow = new Date(2026, 11, 4, 1, 15, 0);

    const { closedEntry, nextShiftState } = closeDailyShiftSession({
      activeShift: session,
      idPrefix: 'sdclose',
      closedBy: 'محمد',
      now: closeNow,
      summary: { dayOperationsCount: 4, closingNetBalance: 4500 }
    });

    expect(closedEntry.businessDate).toBe('2026-12-03');
    expect(closedEntry.endedClockDate).toBe('2026-12-04');
    expect(closedEntry.isPastMidnightEnd).toBe(true);
    expect(closedEntry.closedBy).toBe('محمد');
    expect(closedEntry.dayOperationsCount).toBe(4);

    expect(nextShiftState.isActive).toBe(false);
    expect(nextShiftState.lastClosedDate).toBe('2026-12-03');
    expect(nextShiftState.lastClosingBalance).toBe(4500);
  });
});

describe('Latin Digits Normalization (convertArabicDigits & sanitizeDecimalInput)', () => {
  it('converts both Arabic-Indic (٠-٩) and Persian (۰-۹) digits to Latin ASCII digits (0-9)', () => {
    expect(convertArabicDigits('١٠٠٠')).toBe('1000');
    expect(convertArabicDigits('١٢٣٤٥٦٧٨٩٠')).toBe('1234567890');
    expect(convertArabicDigits('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890');
    expect(convertArabicDigits('المبلغ ١٥٠٠٫٧٥ ج.م')).toBe('المبلغ 1500٫75 ج.م');
  });

  it('sanitizes decimal numeric inputs into strict Latin 0-9 format', () => {
    expect(sanitizeDecimalInput('١٠٠٠')).toBe('1000');
    expect(sanitizeDecimalInput('١٥٠٠٫٧٥')).toBe('1500.75');
    expect(sanitizeDecimalInput('1,000.50')).toBe('1000.50');
    expect(sanitizeDecimalInput('12.3.4')).toBe('12.34');
    expect(sanitizeDecimalInput('abc100def')).toBe('100');
    expect(sanitizeDecimalInput('12.34', { allowDecimal: false })).toBe('1234');
    expect(sanitizeDecimalInput('-500', { allowNegative: false })).toBe('500');
    expect(sanitizeDecimalInput('-500', { allowNegative: true })).toBe('-500');
    expect(sanitizeDecimalInput('12-34', { allowNegative: true })).toBe('1234');
    expect(sanitizeDecimalInput(null)).toBe('');
  });

  it('identifies client recharges and transfers funded via InstaPay', () => {
    expect(isInstapayFundedRecord({ isInstapayFunded: true })).toBe(true);
    expect(isInstapayFundedRecord({ sourceChannel: 'instapay' })).toBe(true);
    expect(isInstapayFundedRecord({ sourceInstapayAccountId: 'ipa-1' })).toBe(true);
    expect(isInstapayFundedRecord({ notes: 'شحن رصيد محول من إنستاباي المحل (CIB)' })).toBe(true);
    expect(isInstapayFundedRecord({ notes: 'شحن من أرصدة المحل (إنستاباي CIB)' })).toBe(true);
    expect(isInstapayFundedRecord({ sourceChannel: 'vodafone_cash', notes: 'شحن من أرصدة المحل' })).toBe(false);
  });
});
