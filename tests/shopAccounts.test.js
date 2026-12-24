import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { storage } from '../src/utils/storage.js';
import {
  INSTAPAY_SINGLE_TX_LIMIT,
  INSTAPAY_DAILY_TRANSFER_LIMIT,
  calculateInstapayServiceFee,
  calculateInstapayAccountStats,
  CLIENT_WALLET_TYPES,
  cleanClientWalletNumber,
  isValidClientWalletNumber,
  resolveWalletCarrier,
  findClientSameShiftDuplicateWallet,
  filterClientWalletsByServiceType,
  isNameClientWalletType,
  hasWalletLimit,
  normalizeClientTier,
  REGULAR_CLIENT_SERVICE_SLOTS,
  extractRegularClientSlotValues,
  buildRegularClientWallets,
  resolveClientWalletRechargeNavigation,
  calculateWalletStats,
  getTodayString
} from '../src/utils/formatters.js';

describe('InstaPay Optional Handle, Edit Balance Lock & Bank Accounts Tab', () => {
  beforeEach(() => {
    const store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
      key: (i) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      }
    };
    storage.setActiveUserScope('test-uid');
  });

  it('keeps payment address optional and locks balance when editing InstaPay accounts', () => {
    const modalSrc = fs.readFileSync(
      path.resolve('src/components/AddInstapayAccountModal.jsx'),
      'utf8'
    );
    const contextSrc = fs.readFileSync(
      path.resolve('src/context/CashContext.jsx'),
      'utf8'
    );

    expect(modalSrc).toContain('عنوان الدفع');
    expect(modalSrc).toContain('رقم الهاتف <span className="text-rose-500 font-black">*</span>');
    expect(modalSrc).not.toContain('عنوان الدفع اللحظي (IPA) أو رقم الهاتف (اختياري)');
    expect(modalSrc).not.toContain('يرجى كتابة عنوان الدفع أو رقم الهاتف');
    expect(modalSrc).toContain('الرصيد محمي ضد التعديل');
    expect(contextSrc).toContain('if (!options?.allowBalanceChange)');
    expect(contextSrc).not.toContain('يرجى إدخال عنوان الدفع أو رقم الهاتف الخاص بحساب إنستاباي');
  });

  it('provides Bank Accounts tab, locked edit balance modal, and storage slice support', () => {
    const inventorySrc = fs.readFileSync(
      path.resolve('src/components/InventoryView.jsx'),
      'utf8'
    );
    const bankModalSrc = fs.readFileSync(
      path.resolve('src/components/AddBankAccountModal.jsx'),
      'utf8'
    );

    expect(inventorySrc).toContain("'shop_bank'");
    expect(inventorySrc).toContain('الحسابات البنكية');
    expect(inventorySrc).toContain('<BankAccountsInventorySection />');

    expect(bankModalSrc).toContain('الرصيد الافتتاحي للحساب (ج.م)');
    expect(bankModalSrc).toContain('الرصيد محمي ضد التعديل');

    expect(storage.getBankAccounts()).toEqual([]);
    expect(storage.saveBankAccounts([{ id: 'bank-1', accountName: 'البنك الأهلي' }])).toBe(true);
    const cleared = storage.clearAll();
    expect(cleared.bankAccountsList).toEqual([]);
  });

  it('calculates InstaPay service fee (1 EGP/1000 capped at 20 EGP) and enforces 70k single-tx and 120k daily limits', () => {
    expect(INSTAPAY_SINGLE_TX_LIMIT).toBe(70000);
    expect(INSTAPAY_DAILY_TRANSFER_LIMIT).toBe(120000);

    expect(calculateInstapayServiceFee(0)).toBe(0);
    expect(calculateInstapayServiceFee(1000)).toBe(1);
    expect(calculateInstapayServiceFee(5000)).toBe(5);
    expect(calculateInstapayServiceFee(20000)).toBe(20);
    expect(calculateInstapayServiceFee(45000)).toBe(20);
    expect(calculateInstapayServiceFee(70000)).toBe(20);

    const acc = { id: 'insta-1', accountName: 'الأهلي', balance: 150000 };
    const txs = [
      {
        id: 'tx-insta-1',
        type: 'transfer_out',
        paymentMethod: 'instapay',
        instapayAccountId: 'insta-1',
        amount: 70000,
        serviceFee: 20,
        totalDebited: 70020,
        date: '2026-12-24T01:00:00.000Z',
        dateOnly: '2026-12-24'
      },
      {
        id: 'tx-insta-2',
        type: 'transfer_out',
        paymentMethod: 'instapay',
        instapayAccountId: 'insta-1',
        amount: 25000,
        serviceFee: 20,
        totalDebited: 25020,
        date: '2026-12-24T02:00:00.000Z',
        dateOnly: '2026-12-24'
      },
      // Previous day should NOT count toward today's 120k daily cap
      {
        id: 'tx-insta-old',
        type: 'transfer_out',
        paymentMethod: 'instapay',
        instapayAccountId: 'insta-1',
        amount: 60000,
        date: '2026-12-23T12:00:00.000Z',
        dateOnly: '2026-12-23'
      }
    ];

    const stats = calculateInstapayAccountStats(acc, txs, '2026-12-24');
    expect(stats.todayTransfersOut).toBe(95000);
    expect(stats.remainingDailyTransfer).toBe(25000);
    expect(stats.isDailyTransferExhausted).toBe(false);
    expect(stats.maxAllowedTransferPrincipal).toBe(25000);

    const transferModalSrc = fs.readFileSync(
      path.resolve('src/components/NewTransferModal.jsx'),
      'utf8'
    );
    expect(transferModalSrc).toContain("{transferChannel !== 'instapay' && (");
    expect(transferModalSrc).toContain('instapayCommMode');
    expect(transferModalSrc).toContain('[5, 6, 7, 8, 9, 10]');
    expect(transferModalSrc).toContain('instapayCommRateNum < 5 || instapayCommRateNum > 10');
  });

  it('locks Fawry/Opay/Masary balances when editing while allowing initial balance on creation', () => {
    const modalSrc = fs.readFileSync(
      path.resolve('src/components/AddInstantBalanceModal.jsx'),
      'utf8'
    );
    const contextSrc = fs.readFileSync(
      path.resolve('src/context/CashContext.jsx'),
      'utf8'
    );
    const inventorySrc = fs.readFileSync(
      path.resolve('src/components/InstantBalanceInventorySection.jsx'),
      'utf8'
    );

    expect(modalSrc).toContain('isEdit ?');
    expect(modalSrc).toContain('الرصيد محمي ضد التعديل');
    expect(contextSrc).toContain('updateInstantBalanceAccount = (id, updatedFields, options = {})');
    expect(contextSrc).toContain('delete fieldsToUpdate.balance;');
    expect(contextSrc).toContain('delete fieldsToUpdate.cardAirBalance;');
    expect(inventorySrc).toContain("setActiveModal('transfer')");
    expect(inventorySrc).toContain('تحويل منه');

    const purchaseModalSrc = fs.readFileSync(
      path.resolve('src/components/AddPurchaseModal.jsx'),
      'utf8'
    );
    expect(purchaseModalSrc).toContain('!isCashWalkin && !isInstantLiquidity');
    expect(purchaseModalSrc).not.toContain('رصيد كارت وهوا');

    // Regression guard: ensure stray isInstapayOrigin was removed from transferFromInstapay/addTransaction/addClientPayment
    const originMatches = contextSrc.match(/const isInstapayOrigin\s*=/g) || [];
    expect(originMatches).toHaveLength(1);

    // Fawry transfers are restricted to registered shop clients or retail machines only
    const transferModalSrc = fs.readFileSync(
      path.resolve('src/components/NewTransferModal.jsx'),
      'utf8'
    );
    expect(transferModalSrc).toContain('isFawryTransfer');
    expect(transferModalSrc).toContain("recipientMode === 'retail_machine'");
    expect(contextSrc).toContain('targetRetailMachineId');
  });

  it('supports 5 client number service types with strict Egyptian mobile validation only on Vodafone Cash and InstaPay', () => {
    expect(CLIENT_WALLET_TYPES.map((t) => t.id)).toEqual([
      'vodafone_cash',
      'instapay',
      'masary',
      'fawry',
      'obay'
    ]);

    // Strict validation on Vodafone Cash & InstaPay
    expect(isValidClientWalletNumber('01012345678', 'vodafone_cash')).toBe(true);
    expect(isValidClientWalletNumber('554433', 'vodafone_cash')).toBe(false);
    expect(isValidClientWalletNumber('01298765432', 'instapay')).toBe(true);
    expect(isValidClientWalletNumber('998877', 'instapay')).toBe(false);

    // Flexible validation on Masary / Fawry / OPay (mobile or any other number/code)
    expect(isValidClientWalletNumber('01012345678', 'fawry')).toBe(true);
    expect(isValidClientWalletNumber('554433', 'fawry')).toBe(true);
    expect(isValidClientWalletNumber('١٢٣٤٥٦٧٨٩٠١٢٣', 'masary')).toBe(true);
    expect(cleanClientWalletNumber('١٢٣٤٥٦٧٨٩٠١٢٣', 'masary')).toBe('1234567890123');
    expect(isValidClientWalletNumber('OP-9021', 'obay')).toBe(true);
    expect(isValidClientWalletNumber('', 'fawry')).toBe(false);

    // Carrier/channel label resolution
    expect(resolveWalletCarrier({ phoneNumber: '554433', walletType: 'fawry' })?.name).toBe('فوري');
    expect(resolveWalletCarrier({ phoneNumber: '123456', walletType: 'masary' })?.name).toBe('مصاري');
    expect(resolveWalletCarrier({ phoneNumber: '778899', walletType: 'obay' })?.name).toBe('أوباي');
    expect(resolveWalletCarrier({ phoneNumber: '01012345678', walletType: 'instapay' })?.name).toBe('إنستاباي');

    // Same-shift duplicate detection respects walletType and long Fawry numbers (>11 digits)
    const client = {
      id: 'c-1',
      dailyShift: { isActive: true, shiftId: 's-1', businessDate: '2026-12-24' },
      wallets: [
        { id: 'w-f1', phoneNumber: '12345678901234', walletType: 'fawry', shiftId: 's-1', shiftBusinessDate: '2026-12-24' },
        { id: 'w-vc1', phoneNumber: '01012345678', walletType: 'vodafone_cash', shiftId: 's-1', shiftBusinessDate: '2026-12-24' }
      ]
    };
    const now = new Date('2026-12-24T12:00:00Z');
    expect(findClientSameShiftDuplicateWallet(client, '12345678901234', null, now, 'fawry')?.id).toBe('w-f1');
    expect(findClientSameShiftDuplicateWallet(client, '12345678901299', null, now, 'fawry')).toBeNull();
    // Same mobile allowed across different service types (Vodafone Cash vs InstaPay)
    expect(findClientSameShiftDuplicateWallet(client, '01012345678', null, now, 'instapay')).toBeNull();
    expect(findClientSameShiftDuplicateWallet(client, '01012345678', null, now, 'vodafone_cash')?.id).toBe('w-vc1');

    // Modal contracts
    const addWalletSrc = fs.readFileSync(path.resolve('src/components/AddWalletModal.jsx'), 'utf8');
    const addClientSrc = fs.readFileSync(path.resolve('src/components/AddClientModal.jsx'), 'utf8');
    const editLimitSrc = fs.readFileSync(path.resolve('src/components/EditLimitModal.jsx'), 'utf8');
    const contextSrc2 = fs.readFileSync(path.resolve('src/context/CashContext.jsx'), 'utf8');
    expect(addWalletSrc).toContain('CLIENT_WALLET_TYPES');
    expect(addWalletSrc).toContain('isValidClientWalletNumber');
    expect(addClientSrc).toContain('CLIENT_WALLET_TYPES');
    expect(editLimitSrc).toContain('CLIENT_WALLET_TYPES');
    expect(contextSrc2).toContain('isValidClientWalletNumber');

    // Channel-scoped client recipient wallet filtering (Fawry -> only Fawry numbers, etc.)
    const mixedWallets = [
      { id: 'w-legacy', phoneNumber: '01011111111' },
      { id: 'w-vc', phoneNumber: '01022222222', walletType: 'vodafone_cash' },
      { id: 'w-ipa', phoneNumber: '01133333333', walletType: 'instapay' },
      { id: 'w-fawry', phoneNumber: '554433', walletType: 'fawry' },
      { id: 'w-masary', phoneNumber: '776655', walletType: 'masary' },
      { id: 'w-obay', phoneNumber: '998877', walletType: 'obay' }
    ];
    expect(filterClientWalletsByServiceType(mixedWallets, 'fawry').map((w) => w.id)).toEqual(['w-fawry']);
    expect(filterClientWalletsByServiceType(mixedWallets, 'masary').map((w) => w.id)).toEqual(['w-masary']);
    expect(filterClientWalletsByServiceType(mixedWallets, 'obay').map((w) => w.id)).toEqual(['w-obay']);
    expect(filterClientWalletsByServiceType(mixedWallets, 'opay').map((w) => w.id)).toEqual(['w-obay']);
    expect(filterClientWalletsByServiceType(mixedWallets, 'instapay').map((w) => w.id)).toEqual(['w-ipa']);
    expect(filterClientWalletsByServiceType(mixedWallets, 'vodafone_cash').map((w) => w.id)).toEqual([
      'w-legacy',
      'w-vc'
    ]);

    const transferModalSrc2 = fs.readFileSync(path.resolve('src/components/NewTransferModal.jsx'), 'utf8');
    expect(transferModalSrc2).toContain('expectedRecipientWalletType');
    expect(transferModalSrc2).toContain('filterClientWalletsByServiceType(selectedRecipientClient?.wallets, expectedRecipientWalletType)');
    expect(transferModalSrc2).not.toContain('instantCommission');
    expect(transferModalSrc2).toContain('<form noValidate onSubmit={handleSubmit}');
    expect(transferModalSrc2).toContain('value={selectedInstantBalanceAcc?.id || \'\'}');
    expect(transferModalSrc2).toContain('openSessionKeyRef');

    // OPay & Masary are named accounts (preserve spaces), and ONLY Vodafone Cash has limits
    expect(isNameClientWalletType('obay')).toBe(true);
    expect(isNameClientWalletType('masary')).toBe(true);
    expect(isNameClientWalletType('fawry')).toBe(false);
    expect(isNameClientWalletType('instapay')).toBe(false);
    expect(isNameClientWalletType('vodafone_cash')).toBe(false);

    expect(cleanClientWalletNumber('أحمد   محمد - أوباي', 'obay', { trim: true })).toBe('أحمد محمد - أوباي');
    expect(cleanClientWalletNumber('فرع مصاري الرئيسي', 'masary', { trim: true })).toBe('فرع مصاري الرئيسي');
    expect(isValidClientWalletNumber('أحمد محمد', 'obay')).toBe(true);
    expect(isValidClientWalletNumber('   ', 'masary')).toBe(false);

    expect(hasWalletLimit('vodafone_cash')).toBe(true);
    expect(hasWalletLimit({ id: 'shop-wallet-1', phoneNumber: '01012345678' })).toBe(true);
    expect(hasWalletLimit('instapay')).toBe(false);
    expect(hasWalletLimit('fawry')).toBe(false);
    expect(hasWalletLimit('masary')).toBe(false);
    expect(hasWalletLimit('obay')).toBe(false);

    const today = getTodayString();
    const txs = [
      { id: 't1', walletId: 'w-vc', type: 'recharge', amount: 250000, dateOnly: today, date: `${today}T10:00:00Z` },
      { id: 't2', walletId: 'w-obay', type: 'recharge', amount: 250000, dateOnly: today, date: `${today}T10:00:00Z` }
    ];
    const vcStats = calculateWalletStats({ id: 'w-vc', walletType: 'vodafone_cash', totalLimit: 200000 }, txs);
    expect(vcStats.hasLimit).toBe(true);
    expect(vcStats.isClientMonthlyOver).toBe(true);

    const obayStats = calculateWalletStats({ id: 'w-obay', walletType: 'obay', totalLimit: 0 }, txs);
    expect(obayStats.hasLimit).toBe(false);
    expect(obayStats.isClientMonthlyOver).toBe(false);
    expect(obayStats.isClientDailyOver).toBe(false);
    expect(obayStats.isLocked).toBe(false);

    const rechargeSrc = fs.readFileSync(path.resolve('src/components/RechargeWalletModal.jsx'), 'utf8');
    const matrixSrc = fs.readFileSync(path.resolve('src/components/LimitMatrixView.jsx'), 'utf8');
    expect(rechargeSrc).toContain('walletHasLimit');
    expect(matrixSrc).toContain('hasWalletLimit');
    expect(addWalletSrc).toContain('walletUsesLimit');
    expect(editLimitSrc).toContain('walletUsesLimit');

    // Clicking "شحن" on client's Fawry/Masary/OPay/InstaPay opens its own dedicated transfer popup preselected to that client & line
    const sampleClient = { id: 'cli-1', name: 'قلاقققة' };
    const shopInst = [
      { id: 'ib-f1', provider: 'fawry', numberType: 'master', phoneNumber: '01123234566' },
      { id: 'ib-m1', provider: 'masary', numberType: 'master', phoneNumber: '01010101010' },
      { id: 'ib-o1', provider: 'obay', numberType: 'master', phoneNumber: '01212121212' }
    ];
    const shopIpa = [{ id: 'ipa-1', accountName: 'إنستاباي', isDefault: true }];

    expect(
      resolveClientWalletRechargeNavigation({ id: 'w-f', walletType: 'fawry', phoneNumber: '235689' }, sampleClient, {
        instapayAccounts: shopIpa,
        instantBalanceAccounts: shopInst
      })
    ).toEqual({
      modalName: 'transfer',
      modalData: {
        channel: 'instant_balance',
        instantProvider: 'fawry',
        instantBalanceAccountId: 'ib-f1',
        recipientMode: 'client',
        recipientClientId: 'cli-1',
        recipientWalletId: 'w-f'
      }
    });
    expect(
      resolveClientWalletRechargeNavigation({ id: 'w-o', walletType: 'obay', phoneNumber: 'أوباي المحل' }, sampleClient, {
        instapayAccounts: shopIpa,
        instantBalanceAccounts: shopInst
      }).modalData
    ).toMatchObject({ channel: 'instant_balance', instantProvider: 'obay', instantBalanceAccountId: 'ib-o1', recipientWalletId: 'w-o' });
    expect(
      resolveClientWalletRechargeNavigation({ id: 'w-ipa', walletType: 'instapay', phoneNumber: '01012345678' }, sampleClient, {
        instapayAccounts: shopIpa,
        instantBalanceAccounts: shopInst
      })
    ).toEqual({
      modalName: 'transfer',
      modalData: {
        channel: 'instapay',
        instapayAccountId: 'ipa-1',
        recipientMode: 'client',
        recipientClientId: 'cli-1',
        recipientWalletId: 'w-ipa'
      }
    });
    expect(
      resolveClientWalletRechargeNavigation({ id: 'w-vc', walletType: 'vodafone_cash', phoneNumber: '01099998888' }, sampleClient, {
        instapayAccounts: shopIpa,
        instantBalanceAccounts: shopInst
      }).modalName
    ).toBe('rechargeWallet');
  });

  it('supports splitting clients into vip and regular tiers with 5 fixed optional service slots for regular clients', () => {
    expect(normalizeClientTier(undefined)).toBe('vip');
    expect(normalizeClientTier('vip')).toBe('vip');
    expect(normalizeClientTier('regular')).toBe('regular');

    expect(REGULAR_CLIENT_SERVICE_SLOTS.map((s) => s.walletType)).toEqual([
      'vodafone_cash',
      'instapay',
      'fawry',
      'masary',
      'obay'
    ]);

    const built = buildRegularClientWallets(
      {
        vodafone_cash: { phoneNumber: '01012345678' },
        instapay: { phoneNumber: '' },
        fawry: { phoneNumber: '235689' },
        masary: { phoneNumber: 'حساب مصاري' },
        obay: { phoneNumber: '' }
      },
      { todayStr: '2026-12-24', nowStamp: 1000 }
    );
    expect(built).toHaveLength(3);
    expect(built.map((w) => w.walletType)).toEqual(['vodafone_cash', 'fawry', 'masary']);

    const extracted = extractRegularClientSlotValues(built);
    expect(extracted.vodafone_cash.phoneNumber).toBe('01012345678');
    expect(extracted.instapay.phoneNumber).toBe('');
    expect(extracted.fawry.phoneNumber).toBe('235689');
    expect(extracted.masary.phoneNumber).toBe('حساب مصاري');
    expect(extracted.obay.phoneNumber).toBe('');

    const addClientSrc = fs.readFileSync(path.resolve('src/components/AddClientModal.jsx'), 'utf8');
    const regularSectionMatch = addClientSrc.match(/clientTier === 'regular' \? \([\s\S]*?\) : \(/);
    expect(regularSectionMatch).toBeTruthy();
    expect(regularSectionMatch[0]).not.toContain('اختياري');
    expect(regularSectionMatch[0]).not.toContain('إضافة رقم إضافي');

    const ctxSrc = fs.readFileSync(path.resolve('src/context/CashContext.jsx'), 'utf8');
    expect(ctxSrc).toContain('skipDuplicateCheck: true');

    const cardSrc = fs.readFileSync(path.resolve('src/components/ClientCard.jsx'), 'utf8');
    const detailsSrc = fs.readFileSync(path.resolve('src/components/ClientDetailsView.jsx'), 'utf8');
    const accountsSrc = fs.readFileSync(path.resolve('src/components/ClientAccountsView.jsx'), 'utf8');
    expect(cardSrc).toContain('handleSetClientTier');
    expect(detailsSrc).toContain('handleSetClientTier');
    expect(accountsSrc).toContain('handleSetClientTier');
    expect(addClientSrc).toContain('preservedExtraWallets');
  });
});
