import { describe, it, expect } from 'vitest';
import {
  findLinkedShopOutgoingTx,
  findLinkedSupplierPayWalletTx,
  resolveRechargeCurrentSource,
  resolveRerouteTargetWallet,
  reconcileCrossShiftRechargeWallets,
  applyRerouteToClientArchives,
  removeRechargeFromClientArchives,
  getRerouteAuditText,
  formatCompactRerouteText,
  formatRerouteNotesText
} from '../src/utils/rechargeReroute.js';

describe('Recharge Source Detection & Reroute Safety', () => {
  it('resolves shop_balances (vodafone_cash) recharge with linked outgoing tx and refund wallet', () => {
    const shopWallets = [
      { id: 'sw-1', label: 'خط 1', phoneNumber: '01011111111', balance: 40000 },
      { id: 'sw-2', label: 'خط 2', phoneNumber: '01022222222', balance: 20000 }
    ];
    const rechargeTx = {
      id: 'tx-rc-1',
      type: 'recharge',
      isShopWallet: false,
      clientId: 'c-1',
      walletId: 'cw-1',
      amount: 10000,
      rawAmount: 10000,
      rechargeSource: 'shop_balances',
      sourceChannel: 'vodafone_cash',
      sourceShopWalletId: 'sw-1',
      linkedShopOutgoingTxId: 'tx-out-1',
      date: '2026-12-07T01:00:00.000Z'
    };
    const outTx = {
      id: 'tx-out-1',
      type: 'transfer_out',
      isShopWallet: true,
      walletId: 'sw-1',
      recipientClientId: 'c-1',
      recipientWalletId: 'cw-1',
      amount: 10000,
      costBasis: 9900,
      costRate: 0.99,
      date: '2026-12-07T00:59:59.950Z'
    };

    const info = resolveRechargeCurrentSource(rechargeTx, {
      transactions: [rechargeTx, outTx],
      shopWallets
    });

    expect(info.sourceType).toBe('shop_balances');
    expect(info.sourceChannel).toBe('vodafone_cash');
    expect(info.refundAmount).toBe(10000);
    expect(info.detectedAccountKind).toBe('shopWallet');
    expect(info.detectedAccountId).toBe('sw-1');
    expect(info.linkedShopOutgoingTx?.id).toBe('tx-out-1');
    expect(info.needsRefundAccountPicker).toBe(false);
  });

  it('falls back to timestamp/client/wallet matching for legacy shop_balances vodafone recharges without linked IDs', () => {
    const shopWallets = [
      { id: 'sw-1', label: 'خط المحل', phoneNumber: '01011111111', balance: 15000 }
    ];
    const legacyRc = {
      id: 'tx-rc-old',
      type: 'recharge',
      isShopWallet: false,
      clientId: 'c-1',
      walletId: 'cw-1',
      amount: 5000,
      rawAmount: 5000,
      rechargeSource: 'shop_balances',
      sourceChannel: 'vodafone_cash',
      date: '2026-12-06T12:00:00.000Z'
    };
    const legacyOut = {
      id: 'tx-out-old',
      type: 'transfer_out',
      isShopWallet: true,
      walletId: 'sw-1',
      recipientClientId: 'c-1',
      recipientWalletId: 'cw-1',
      amount: 5000,
      date: '2026-12-06T11:59:59.950Z'
    };

    expect(findLinkedShopOutgoingTx(legacyRc, [legacyRc, legacyOut])?.id).toBe('tx-out-old');
    const info = resolveRechargeCurrentSource(legacyRc, {
      transactions: [legacyRc, legacyOut],
      shopWallets
    });
    expect(info.detectedAccountId).toBe('sw-1');
    expect(info.needsRefundAccountPicker).toBe(false);
  });

  it('resolves paid supplier transfer refund details and matching shop wallet purchase_payment tx', () => {
    const tr = {
      id: 'str-1',
      supplierId: 'sup-1',
      amount: 9900,
      rawAmount: 10000,
      paymentStatus: 'paid',
      supplierPayRawAmount: 9900,
      supplierPayMethod: 'vodafone_cash',
      supplierPayWalletId: 'sw-1',
      date: '2026-12-06T10:00:00.000Z'
    };
    const payTx = {
      id: 'tx-pay-1',
      type: 'purchase_payment',
      walletId: 'sw-1',
      amount: 9900,
      date: '2026-12-06T10:00:00.000Z'
    };
    const suppliers = [{ id: 'sup-1', name: 'شركة المورد', transfers: [tr] }];
    const rc = {
      id: 'tx-rc-sup',
      type: 'recharge',
      isShopWallet: false,
      rechargeSource: 'supplier',
      supplierId: 'sup-1',
      supplierName: 'شركة المورد',
      supplierTransferId: 'str-1',
      amount: 9950,
      rawAmount: 10000
    };

    expect(findLinkedSupplierPayWalletTx(tr, [rc, payTx])?.id).toBe('tx-pay-1');
    const info = resolveRechargeCurrentSource(rc, { suppliers, transactions: [rc, payTx] });
    expect(info.sourceType).toBe('supplier');
    expect(info.refundAmount).toBe(9900);
    expect(info.detectedAccountKind).toBe('shopWallet');
    expect(info.detectedAccountId).toBe('sw-1');
  });

  it('resolves unregistered_client payout + instapay fee refund and flags picker when multiple instapay accounts exist without saved ID', () => {
    const instapayAccounts = [
      { id: 'ins-1', accountName: 'إنستا 1', isDefault: true },
      { id: 'ins-2', accountName: 'إنستا 2', isDefault: false }
    ];
    const rc = {
      id: 'tx-rc-unreg',
      type: 'recharge',
      isShopWallet: false,
      rechargeSource: 'unregistered_client',
      unregisteredPhone: '01099998888',
      unregisteredPayMethod: 'instapay',
      unregisteredPayoutAmount: 9900,
      unregisteredInstapayFeeAmount: 49.5,
      amount: 10000,
      rawAmount: 10000
    };

    const info = resolveRechargeCurrentSource(rc, { instapayAccounts });
    expect(info.sourceType).toBe('unregistered_client');
    expect(info.refundAmount).toBe(9949.5);
    expect(info.detectedAccountKind).toBe('instapay');
    expect(info.detectedAccountId).toBe('ins-1');
    expect(info.needsRefundAccountPicker).toBe(true);
  });

  it('treats plain unsourced client recharges as zero-refund without fabricating balances', () => {
    const rc = {
      id: 'tx-rc-plain',
      type: 'recharge',
      isShopWallet: false,
      rechargeSource: 'client',
      amount: 2000
    };
    const info = resolveRechargeCurrentSource(rc, {});
    expect(info.sourceType).toBe('legacy_client');
    expect(info.refundAmount).toBe(0);
  });

  it('propagates rerouted supplier attribution, cycleType, notes, and updated amounts into clientArchives', () => {
    const originalTx = {
      id: 'tx-rc-10',
      clientId: 'c-1',
      amount: 10000,
      rawAmount: 10000,
      rechargeSource: 'shop_balances',
      sourceChannel: 'vodafone_cash',
      date: '2026-12-07T02:00:00.000Z'
    };
    const updatedTx = {
      ...originalTx,
      amount: 9950,
      rawAmount: 10000,
      rechargeSource: 'supplier',
      sourceChannel: null,
      supplierId: 'sup-7',
      supplierName: 'المورد السريع',
      supplierTransferId: 'str-99',
      supplierTransactionCode: 'TR-123456',
      walletId: 'w-new',
      walletPhone: '01099998888',
      walletLabel: 'فودافون كاش',
      reroutedFromLabel: 'أرصدة المحل • فودافون كاش (خط 1)',
      reroutedToLabel: 'مورد: المورد السريع',
      rerouteNote: 'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش (خط 1)) إلى (مورد: المورد السريع)',
      notes: 'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش (خط 1)) إلى (مورد: المورد السريع)'
    };
    const initialArchives = [
      {
        id: 'arch-1',
        transactionId: 'tx-rc-10',
        clientId: 'c-1',
        walletId: 'w-old',
        walletPhone: '01011112222',
        operationCategory: 'recharge',
        cycleType: 'شحن رصيد للخط',
        rechargeAmount: 10000,
        rawRechargeAmount: 10000,
        amountPaid: 0,
        finalBalance: 10000,
        supplierId: null,
        supplierName: null,
        notes: 'شحن من أرصدة المحل',
        isClosedCycle: false
      },
      {
        id: 'arch-other',
        transactionId: 'tx-rc-other',
        clientId: 'c-2',
        operationCategory: 'recharge',
        cycleType: 'شحن رصيد للخط',
        rechargeAmount: 5000
      }
    ];

    const updatedArchives = applyRerouteToClientArchives(initialArchives, originalTx, updatedTx);
    expect(updatedArchives[0]).toMatchObject({
      transactionId: 'tx-rc-10',
      walletId: 'w-new',
      walletPhone: '01099998888',
      walletLabel: 'فودافون كاش',
      cycleType: 'شحن وتحويل من المورد (المورد السريع)',
      rechargeAmount: 9950,
      rawRechargeAmount: 10000,
      finalBalance: 9950,
      supplierId: 'sup-7',
      supplierName: 'المورد السريع',
      supplierTransferId: 'str-99',
      supplierTransactionCode: 'TR-123456',
      rechargeSource: 'supplier',
      reroutedFromLabel: 'أرصدة المحل • فودافون كاش (خط 1)',
      reroutedToLabel: 'مورد: المورد السريع',
      rerouteNote: 'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش (خط 1)) إلى (مورد: المورد السريع)',
      notes: 'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش (خط 1)) إلى (مورد: المورد السريع)'
    });
    expect(updatedArchives[1]).toEqual(initialArchives[1]);
  });

  it('matches legacy archive entries without transactionId via close timestamp, wallet, and amount and formats audit text', () => {
    const originalTx = {
      id: 'tx-rc-legacy',
      clientId: 'c-1',
      walletPhone: '01023234598',
      amount: 1000,
      rawAmount: 1000,
      date: '2026-12-07T02:00:00.000Z'
    };
    const updatedTx = {
      ...originalTx,
      amount: 994,
      rawAmount: 1000,
      rechargeSource: 'supplier',
      supplierId: 'sup-1',
      supplierName: 'جلال المازلاوى',
      reroutedFromLabel: 'أرصدة المحل • فودافون كاش',
      reroutedToLabel: 'مورد: جلال المازلاوى',
      rerouteNote: 'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش) إلى (مورد: جلال المازلاوى)',
      notes: 'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش) إلى (مورد: جلال المازلاوى)'
    };
    const legacyArchives = [
      {
        id: 'arch-legacy-1',
        clientId: 'c-1',
        walletPhone: '01023234598',
        operationCategory: 'recharge',
        cycleType: 'شحن رصيد للخط',
        rechargeAmount: 1000,
        rawRechargeAmount: 1000,
        date: '2026-12-07T02:00:02.500Z'
      }
    ];

    const updated = applyRerouteToClientArchives(legacyArchives, originalTx, updatedTx);
    expect(updated[0].supplierName).toBe('جلال المازلاوى');
    expect(updated[0].rechargeAmount).toBe(994);
    expect(getRerouteAuditText(updated[0])).toBe(
      'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش) إلى (مورد: جلال المازلاوى)'
    );
    expect(
      getRerouteAuditText({ reroutedFromLabel: 'أرصدة المحل', reroutedToLabel: 'مورد: أحمد' })
    ).toBe('تم تحويل مسار الشحنة من (أرصدة المحل) إلى (مورد: أحمد)');
  });

  it('recovers reroute audit text for earlier rerouted transactions from treasury.history', () => {
    const legacyTx = {
      id: 'tx-rc-old',
      type: 'recharge',
      isShopWallet: false,
      customerName: 'test',
      rawAmount: 1000,
      amount: 994,
      rechargeSource: 'supplier',
      supplierName: 'جلال المازلاوى',
      supplierTransferId: 'str-1796603100000',
      date: '2026-12-07T00:10:00.000Z'
    };
    const treasuryHistory = [
      {
        id: 'mov-1796603100005-reroute-revshop',
        type: 'shop_recharge_reversal',
        amount: 1000,
        date: '2026-12-07T00:25:00.000Z',
        notes: 'تعديل مسار شحن (test) — استرداد إلى (أرصدة المحل • فودافون كاش (محفظة 1))'
      }
    ];

    expect(getRerouteAuditText(legacyTx, { treasuryHistory })).toBe(
      'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش (محفظة 1)) إلى (مورد: جلال المازلاوى)'
    );
    expect(
      formatCompactRerouteText(
        'تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش (خط مبيعات المحل)) إلى (مورد: جلال المنزلاوى)'
      )
    ).toBe('تحويل مسار: من المحل إلى المورد جلال المنزلاوى');
    expect(
      formatRerouteNotesText(
        'ملاحظة يدوية — تم تحويل مسار الشحنة من (أرصدة المحل • فودافون كاش (خط مبيعات المحل)) إلى (مورد: جلال المنزلاوى)'
      )
    ).toBe('ملاحظة يدوية — تحويل مسار: من المحل إلى المورد جلال المنزلاوى');
  });

  it('removes cancelled recharge records from clientArchives while leaving unrelated archives untouched', () => {
    const cancelledTx = {
      id: 'tx-rc-cancel',
      clientId: 'c-1',
      walletPhone: '01023234598',
      amount: 1000,
      rawAmount: 1000,
      date: '2026-12-07T02:00:00.000Z'
    };
    const archives = [
      { id: 'a1', transactionId: 'tx-rc-cancel', clientId: 'c-1', operationCategory: 'recharge', rechargeAmount: 1000 },
      { id: 'a2', transactionId: 'tx-rc-keep', clientId: 'c-1', operationCategory: 'recharge', rechargeAmount: 500 }
    ];
    const remaining = removeRechargeFromClientArchives(archives, cancelledTx);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('a2');
  });

  it('updates rawRechargeAmount, rechargeAmount, and finalBalance in clientArchives when reroute changes amount', () => {
    const origTx = {
      id: 'tx-rc-amt',
      clientId: 'c-1',
      walletId: 'cw-1',
      walletPhone: '01023234598',
      amount: 1000,
      rawAmount: 1000,
      rechargeSource: 'shop_balances',
      sourceChannel: 'vodafone_cash',
      date: '2026-12-10T10:00:00.000Z'
    };
    const updatedTx = {
      ...origTx,
      rawAmount: 1500,
      amount: 1492.5,
      rechargeSource: 'supplier',
      supplierId: 'sup-1',
      supplierName: 'مورد 1',
      supplierTransferId: 'str-123',
      reroutedFromLabel: 'أرصدة المحل',
      reroutedToLabel: 'مورد: مورد 1',
      rerouteNote: 'تم تحويل مسار الشحنة من (أرصدة المحل) إلى (مورد: مورد 1)'
    };
    const archives = [
      {
        id: 'arch-1',
        transactionId: 'tx-rc-amt',
        clientId: 'c-1',
        operationCategory: 'recharge',
        rechargeAmount: 1000,
        rawRechargeAmount: 1000,
        amountPaid: 0,
        finalBalance: 1000,
        isClosedCycle: false
      }
    ];
    const updatedArchives = applyRerouteToClientArchives(archives, origTx, updatedTx);
    expect(updatedArchives[0].rawRechargeAmount).toBe(1500);
    expect(updatedArchives[0].rechargeAmount).toBe(1492.5);
    expect(updatedArchives[0].finalBalance).toBe(1492.5);
    expect(updatedArchives[0].supplierName).toBe('مورد 1');
  });

  it('resolves target wallet by explicit ID and shiftId when duplicate phone exists across shifts', () => {
    const client = {
      id: 'c-dup',
      wallets: [
        { id: 'w-old', phoneNumber: '01022222222', label: 'قديم', shiftId: 'shift-1' },
        { id: 'w-cur', phoneNumber: '01022222222', label: 'حالي', shiftId: 'shift-2' },
        { id: 'w-untagged', phoneNumber: '01033333333', label: 'عام', shiftId: null }
      ]
    };

    // 1. Explicit targetWalletId wins over earlier wallet with same phone
    expect(
      resolveRerouteTargetWallet(client, {
        targetWalletId: 'w-cur',
        targetPhone: '01022222222',
        txShiftId: 'shift-2'
      })?.id
    ).toBe('w-cur');

    // 2. Typed phone without targetWalletId matches txShiftId wallet instead of older shift duplicate
    expect(
      resolveRerouteTargetWallet(client, {
        targetWalletId: '',
        targetPhone: '01022222222',
        txShiftId: 'shift-2'
      })?.id
    ).toBe('w-cur');

    // 3. Fallback matches untagged wallet cleanly when no shift-specific wallet matches
    expect(
      resolveRerouteTargetWallet(client, {
        targetWalletId: '',
        targetPhone: '01033333333',
        txShiftId: 'shift-2'
      })?.id
    ).toBe('w-untagged');

    // 4. Stale targetWalletId from another phone ignores ID and resolves by phone + shiftId
    expect(
      resolveRerouteTargetWallet(client, {
        targetWalletId: 'w-untagged',
        targetPhone: '01022222222',
        txShiftId: 'shift-2'
      })?.id
    ).toBe('w-cur');

    // 5. Never crosses shifts: a wallet registered strictly in shift-1 is NOT returned for shift-2
    expect(
      resolveRerouteTargetWallet(
        { id: 'c-other', wallets: [{ id: 'w-past', phoneNumber: '01055556666', shiftId: 'shift-1' }] },
        { targetWalletId: 'w-past', targetPhone: '01055556666', txShiftId: 'shift-2' }
      )
    ).toBeNull();
  });

  it('reconciles cross-shift and unattached recharge transactions onto the matching same-shift wallet automatically', () => {
    const clients = [
      {
        id: 'c-fix',
        wallets: [
          { id: 'w-old-1', phoneNumber: '01011111111', label: 'رقم 1 قديم', shiftId: 'shift-1' },
          { id: 'w-old-2', phoneNumber: '01022222222', label: 'رقم 2 قديم', shiftId: 'shift-1' },
          { id: 'w-today-1', phoneNumber: '01011111111', label: 'رقم 1 اليوم', shiftId: 'shift-2' },
          { id: 'w-today-2', phoneNumber: '01022222222', label: 'رقم 2 اليوم', shiftId: 'shift-2' }
        ]
      }
    ];
    const transactions = [
      // Past closed shift tx stays untouched on w-old-1
      { id: 'tx-past', type: 'recharge', clientId: 'c-fix', walletId: 'w-old-1', walletPhone: '01011111111', shiftId: 'shift-1', amount: 10000 },
      // Buggy reroute snapped today's tx to w-old-2 instead of w-today-2
      { id: 'tx-today-a', type: 'recharge', clientId: 'c-fix', walletId: 'w-old-2', walletPhone: '01022222222', shiftId: 'shift-2', amount: 5000, reroutedAt: '2026-12-16T01:00:00.000Z' },
      // Missing walletId in today's shift
      { id: 'tx-today-b', type: 'recharge', clientId: 'c-fix', walletId: null, walletPhone: '01011111111', shiftId: 'shift-2', amount: 3000 }
    ];

    const res = reconcileCrossShiftRechargeWallets({ clients, transactions });
    expect(res.changed).toBe(true);
    expect(res.clientsChanged).toBe(false);
    expect(res.nextTransactions.find(t => t.id === 'tx-past')?.walletId).toBe('w-old-1');
    expect(res.nextTransactions.find(t => t.id === 'tx-today-a')?.walletId).toBe('w-today-2');
    expect(res.nextTransactions.find(t => t.id === 'tx-today-b')?.walletId).toBe('w-today-1');
    expect(res.repairedPairs).toHaveLength(2);

    // Running again is 100% idempotent
    const secondRun = reconcileCrossShiftRechargeWallets({ clients: res.nextClients, transactions: res.nextTransactions });
    expect(secondRun.changed).toBe(false);
  });
});
