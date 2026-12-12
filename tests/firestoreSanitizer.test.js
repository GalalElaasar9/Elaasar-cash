import { describe, it, expect } from 'vitest';
import {
  sanitizeForFirestore,
  stableCanonicalStringify,
  shouldApplyRemoteSlice,
  buildStoreWritePlan,
  reassembleStoreDocs,
  buildSyncBatchChunks,
  buildBackupSnapshotPlan,
  prepareBackupSnapshotPlan,
  reassembleBackupSnapshot,
  reassembleBackupSnapshotAsync,
  computeBackupRetentionDeletes
} from '../src/utils/firestoreSanitizer.js';

describe('sanitizeForFirestore', () => {
  it('strips undefined fields from deferred client recharge transactions while keeping valid values', () => {
    const rawTransactions = [
      {
        id: 'tx-rc-1796340000',
        walletId: 'wallet-1',
        walletPhone: '01232659878',
        walletLabel: undefined,
        customerId: 'client-1',
        customerName: 'محمود السيد',
        type: 'recharge',
        isShopWallet: false,
        amount: 5000,
        paymentType: 'deferred',
        paidImmediately: false,
        paymentMethod: undefined,
        rechargeSource: 'shop_balances',
        sourceChannel: 'vodafone_cash',
        isSettled: false
      }
    ];

    const sanitized = sanitizeForFirestore(rawTransactions);
    expect(sanitized).toHaveLength(1);
    expect('paymentMethod' in sanitized[0]).toBe(false);
    expect('walletLabel' in sanitized[0]).toBe(false);
    expect(sanitized[0]).toMatchObject({
      id: 'tx-rc-1796340000',
      walletId: 'wallet-1',
      amount: 5000,
      paymentType: 'deferred',
      paidImmediately: false,
      isShopWallet: false,
      isSettled: false,
      rechargeSource: 'shop_balances',
      sourceChannel: 'vodafone_cash'
    });
  });

  it('handles nested objects, arrays with undefined items, Dates, and non-finite numbers', () => {
    const dt = new Date('2026-12-03T22:00:00.000Z');
    const input = {
      a: 0,
      b: '',
      c: false,
      d: null,
      e: undefined,
      f: Number.NaN,
      g: Infinity,
      createdAt: dt,
      nested: { keep: 1, drop: undefined },
      list: [{ id: 1, bad: undefined }, undefined, 'ok']
    };

    expect(sanitizeForFirestore(input)).toEqual({
      a: 0,
      b: '',
      c: false,
      d: null,
      f: null,
      g: null,
      createdAt: '2026-12-03T22:00:00.000Z',
      nested: { keep: 1 },
      list: [{ id: 1 }, null, 'ok']
    });
  });
});

describe('shouldApplyRemoteSlice', () => {
  it('always applies cloud slices during initial hydration', () => {
    expect(shouldApplyRemoteSlice({
      isHydrated: false,
      cloudSerialized: '[{"id":1}]',
      lastSyncedSerialized: undefined
    })).toBe(true);
  });

  it('skips unchanged cloud slice after hydration so pending local edits are never reverted', () => {
    const serverSnapshot = '[{"id":"old-tx"}]';
    expect(shouldApplyRemoteSlice({
      isHydrated: true,
      cloudSerialized: serverSnapshot,
      lastSyncedSerialized: serverSnapshot
    })).toBe(false);
  });

  it('applies genuine remote updates when cloud slice differs from last synced JSON', () => {
    expect(shouldApplyRemoteSlice({
      isHydrated: true,
      cloudSerialized: '[{"id":"remote-tx"},{"id":"old-tx"}]',
      lastSyncedSerialized: '[{"id":"old-tx"}]'
    })).toBe(true);
  });

  it('never overwrites local pending unsynced changes with older server data even during initial hydration', () => {
    expect(shouldApplyRemoteSlice({
      isHydrated: false,
      cloudSerialized: '[{"id":"old-server-tx"}]',
      lastSyncedSerialized: undefined,
      hasPendingLocalSync: true
    })).toBe(false);

    expect(shouldApplyRemoteSlice({
      isHydrated: true,
      cloudSerialized: '[{"id":"remote-tx"}]',
      lastSyncedSerialized: '[{"id":"old-server-tx"}]',
      hasPendingLocalSync: true
    })).toBe(false);
  });
});

describe('buildSyncBatchChunks', () => {
  it('splits operations cleanly when either operation count or payload byte budget is exceeded', () => {
    const ops = [
      { type: 'set', op: { docId: 'clients', kind: 'items', value: [{ id: 1, pad: 'a'.repeat(500) }] } },
      { type: 'set', op: { docId: 'treasury', kind: 'data', value: { drawerCash: 1000, pad: 'b'.repeat(500) } } },
      { type: 'set', op: { docId: 'transactions', kind: 'items', value: [{ id: 'tx-1', pad: 'c'.repeat(500) }] } },
      { type: 'delete', docId: 'transactions__s1' }
    ];

    // Large budget -> keeps related cross-slice ops in a single atomic batch
    const singleBatch = buildSyncBatchChunks(ops, { maxBatchOps: 400, maxBatchBytes: 100000 });
    expect(singleBatch).toHaveLength(1);
    expect(singleBatch[0]).toHaveLength(4);

    // Tight byte budget -> splits cleanly without losing any op
    const splitBatches = buildSyncBatchChunks(ops, { maxBatchOps: 400, maxBatchBytes: 900 });
    expect(splitBatches.length).toBeGreaterThanOrEqual(2);
    expect(splitBatches.flat()).toHaveLength(4);
  });
});

describe('Firestore Store Sharding & Reassembly (1 MB Limit Protection)', () => {
  it('keeps small existing slices as legacy single documents without altering format', () => {
    const txs = [
      { id: 'tx-2', amount: 500, notes: 'عملية حديثة' },
      { id: 'tx-1', amount: 300, notes: 'عملية قديمة' }
    ];
    const plan = buildStoreWritePlan('transactions', txs, {
      triggerBytes: 10000,
      maxShardBytes: 5000
    });
    expect(plan.isSharded).toBe(false);
    expect(plan.activeShardIds).toEqual([]);
    expect(plan.writes).toHaveLength(1);
    expect(plan.writes[0]).toEqual({ docId: 'transactions', kind: 'items', value: txs });

    const reassembled = reassembleStoreDocs({
      transactions: { uid: 'u1', items: txs }
    });
    expect(reassembled.transactions).toEqual(txs);
  });

  it('auto-shards oversized arrays tail-to-head preserving exact order and keeping tail shards stable on prepend', () => {
    // Newest at index 0, oldest at end (matches CashContext transactions ordering)
    const oldTxs = Array.from({ length: 12 }, (_, idx) => ({
      id: `tx-${12 - idx}`,
      amount: (12 - idx) * 100,
      notes: 'بيان المعاملة التجريبية الطويل نسبياً للاختبار'
    }));

    const plan1 = buildStoreWritePlan('transactions', oldTxs, {
      triggerBytes: 400,
      maxShardBytes: 450
    });
    expect(plan1.isSharded).toBe(true);
    expect(plan1.activeShardIds.length).toBeGreaterThanOrEqual(2);

    // Build mock Firestore snapshot map as store/docs
    const rawDocs1 = {};
    for (const w of plan1.writes) {
      rawDocs1[w.docId] = w.kind === 'items' ? { uid: 'u1', items: w.value } : { uid: 'u1', data: w.value };
    }
    expect(reassembleStoreDocs(rawDocs1).transactions).toEqual(oldTxs);

    // Prepend 1 new transaction -> oldest tail shard `transactions__s0` must stay byte-identical
    const updatedTxs = [{ id: 'tx-13', amount: 1300, notes: 'جديدة' }, ...oldTxs];
    const plan2 = buildStoreWritePlan('transactions', updatedTxs, {
      triggerBytes: 400,
      maxShardBytes: 450,
      keepSharded: true
    });
    const tailShard1 = plan1.writes.find(w => w.docId === 'transactions__s0');
    const tailShard2 = plan2.writes.find(w => w.docId === 'transactions__s0');
    expect(tailShard2).toEqual(tailShard1);

    const rawDocs2 = {};
    for (const w of plan2.writes) {
      rawDocs2[w.docId] = w.kind === 'items' ? { uid: 'u1', items: w.value } : { uid: 'u1', data: w.value };
    }
    expect(reassembleStoreDocs(rawDocs2).transactions).toEqual(updatedTxs);
  });

  it('ignores incomplete shard snapshots so partial reads never truncate live data', () => {
    const txs = Array.from({ length: 10 }, (_, idx) => ({ id: `tx-${idx}`, amount: 100 }));
    const plan = buildStoreWritePlan('transactions', txs, { triggerBytes: 200, maxShardBytes: 280 });
    const rawDocs = {};
    for (const w of plan.writes) {
      rawDocs[w.docId] = w.kind === 'items' ? { uid: 'u1', items: w.value } : { uid: 'u1', data: w.value };
    }
    // Remove one required child shard
    delete rawDocs[plan.activeShardIds[0]];
    const partial = reassembleStoreDocs(rawDocs);
    expect(partial.transactions).toBeUndefined();
  });

  it('auto-shards large treasury.history arrays while preserving balances and collapsing cleanly when shrunk', () => {
    const history = Array.from({ length: 12 }, (_, idx) => ({
      id: `mov-${12 - idx}`,
      amount: 250,
      notes: 'حركة خزينة يومية للاختبار'
    }));
    const treasury = {
      drawerCash: 15000,
      vodafoneCash: 25000,
      instapay: 5000,
      bankAccounts: 0,
      history
    };
    const plan = buildStoreWritePlan('treasury', treasury, {
      triggerBytes: 300,
      maxShardBytes: 400
    });
    expect(plan.isSharded).toBe(true);
    expect(plan.activeShardIds[0]).toMatch(/^treasury__h\d+$/);

    const rawDocs = {};
    for (const w of plan.writes) {
      rawDocs[w.docId] = w.kind === 'items' ? { uid: 'u1', items: w.value } : { uid: 'u1', data: w.value };
    }
    expect(reassembleStoreDocs(rawDocs).treasury).toEqual(treasury);

    // Collapsing below hysteresis collapses cleanly back to single map doc
    const smallPlan = buildStoreWritePlan('treasury', { ...treasury, history: [history[0]] }, {
      triggerBytes: 5000,
      hysteresisBytes: 3000,
      keepSharded: true
    });
    expect(smallPlan.isSharded).toBe(false);
    expect(smallPlan.activeShardIds).toEqual([]);
  });
});

describe('Automatic Rolling Cloud Backup Snapshots', () => {
  it('chunks Arabic + emoji payloads cleanly under byte limit and reassembles identically', () => {
    const bundle = {
      version: '4.3',
      clients: [
        { id: 'c1', name: 'محمد دريقه 🟢', wallets: [{ id: 'w1', phoneNumber: '01037887482' }] },
        { id: 'c2', name: 'عميل آخر للمراجعة', wallets: [] }
      ],
      transactions: Array.from({ length: 15 }, (_, i) => ({
        id: `tx-${i}`,
        amount: 1000 + i,
        notes: 'شحن رصيد فودافون كاش 💰 والتحقق من الفواصل',
        badUndef: undefined
      }))
    };

    const plan = buildBackupSnapshotPlan(
      '2026-12-11',
      bundle,
      { clientsCount: 2, transactionsCount: 15 },
      { maxChunkBytes: 350 }
    );

    expect(plan.parts.length).toBeGreaterThanOrEqual(3);
    const rawDocMap = {
      '2026-12-11': { uid: 'u1', data: plan.manifest }
    };
    for (const p of plan.parts) {
      expect(Buffer.byteLength(p.chunk, 'utf8')).toBeLessThanOrEqual(350);
      rawDocMap[p.docId] = { uid: 'u1', data: p };
    }

    const restored = reassembleBackupSnapshot('2026-12-11', rawDocMap);
    expect(restored.clients).toEqual(bundle.clients);
    expect(restored.transactions).toHaveLength(15);
    expect('badUndef' in restored.transactions[0]).toBe(false);

    // Partial missing chunk must return null cleanly
    const brokenMap = { ...rawDocMap };
    delete brokenMap[plan.parts[1].docId];
    expect(reassembleBackupSnapshot('2026-12-11', brokenMap)).toBeNull();
  });

  it('retains the newest 7 daily backup manifests and marks older days and parts for cleanup', () => {
    const rawDocs = {};
    for (let day = 1; day <= 9; day += 1) {
      const dateKey = `2026-12-0${day}`;
      rawDocs[dateKey] = { data: { __backupManifest: true, dateKey, partIds: [`${dateKey}__p0`] } };
      rawDocs[`${dateKey}__p0`] = { data: { dateKey, partIndex: 0, chunk: '{}' } };
    }
    const { keptDateKeys, deleteDocIds } = computeBackupRetentionDeletes(rawDocs, 7);
    expect(keptDateKeys).toHaveLength(7);
    expect(keptDateKeys[0]).toBe('2026-12-09');
    expect(keptDateKeys).not.toContain('2026-12-01');
    expect(keptDateKeys).not.toContain('2026-12-02');
    expect(deleteDocIds.sort()).toEqual([
      '2026-12-01',
      '2026-12-01__p0',
      '2026-12-02',
      '2026-12-02__p0'
    ]);

    // Default retention is 5 days
    const defaultRetention = computeBackupRetentionDeletes(rawDocs);
    expect(defaultRetention.keptDateKeys).toHaveLength(5);
    expect(defaultRetention.keptDateKeys[0]).toBe('2026-12-09');
    expect(defaultRetention.keptDateKeys[4]).toBe('2026-12-05');
  });

  it('compresses large repetitive backup bundles with gzip-base64 and restores both gzip and legacy plain backups', async () => {
    const bundle = {
      version: '4.3',
      clients: [{ id: 'c1', name: 'محمد دريقه', wallets: [{ id: 'w1', phoneNumber: '01037887482' }] }],
      transactions: Array.from({ length: 60 }, (_, i) => ({
        id: `tx-${i}`,
        clientId: 'c1',
        customerName: 'محمد دريقه',
        amount: 1000 + i,
        notes: 'شحن رصيد فودافون كاش مكرر لضغط الحجم وتقليل استهلاك المساحة'
      }))
    };

    const plan = await prepareBackupSnapshotPlan(
      '2026-12-11',
      bundle,
      { clientsCount: 1, transactionsCount: 60 },
      { maxChunkBytes: 500 }
    );

    expect(plan.manifest.encoding).toBe('gzip-base64');
    expect(plan.totalBytes).toBeLessThan(plan.originalBytes);

    const rawDocMap = {
      '2026-12-11': { uid: 'u1', data: plan.manifest }
    };
    for (const p of plan.parts) {
      rawDocMap[p.docId] = { uid: 'u1', data: p };
    }

    const restored = await reassembleBackupSnapshotAsync('2026-12-11', rawDocMap);
    expect(restored.clients).toEqual(bundle.clients);
    expect(restored.transactions).toHaveLength(60);

    // Sync reassembleBackupSnapshot returns null on gzip payload cleanly, while async handles plain too
    expect(reassembleBackupSnapshot('2026-12-11', rawDocMap)).toBeNull();

    const plainPlan = buildBackupSnapshotPlan('2026-12-10', bundle, { clientsCount: 1 });
    const plainDocMap = { '2026-12-10': { uid: 'u1', data: plainPlan.manifest } };
    for (const p of plainPlan.parts) {
      plainDocMap[p.docId] = { uid: 'u1', data: p };
    }
    const restoredPlain = await reassembleBackupSnapshotAsync('2026-12-10', plainDocMap);
    expect(restoredPlain.transactions).toHaveLength(60);
  });

  it('produces identical canonical strings regardless of Firestore map key ordering', () => {
    const localTreasury = {
      drawerCash: 50000,
      vodafoneCash: 80000,
      instapay: 10000,
      bankAccounts: 0,
      optionalField: undefined,
      history: [
        { id: 'h1', amount: 1000, notes: 'سحب', extra: NaN }
      ]
    };

    // Simulate Firestore returning map keys in lexicographical order
    const remoteTreasury = {
      bankAccounts: 0,
      drawerCash: 50000,
      history: [
        { amount: 1000, extra: null, id: 'h1', notes: 'سحب' }
      ],
      instapay: 10000,
      vodafoneCash: 80000
    };

    const localSig = stableCanonicalStringify(localTreasury);
    const remoteSig = stableCanonicalStringify(remoteTreasury);
    expect(localSig).toBe(remoteSig);

    // Confirm shouldApplyRemoteSlice does not false-trigger when only key order differs
    expect(
      shouldApplyRemoteSlice({
        isHydrated: true,
        cloudSerialized: remoteSig,
        lastSyncedSerialized: localSig,
        hasPendingLocalSync: false
      })
    ).toBe(false);
  });
});
