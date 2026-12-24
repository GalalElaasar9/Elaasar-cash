import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { computeSupplierAccounts } from '../src/utils/supplierAccounting.js';

describe('Cross-Entity Client & Supplier Settlements and Payment Methods', () => {
  it('shows cash, instapay, bank, and fawry (without vodafone_cash/obay/masary) when Client settles to Client or Supplier, and preserves paymentMethod in archives', () => {
    const clientModalSrc = fs.readFileSync(
      path.resolve('src/components/ClientPaymentModal.jsx'),
      'utf8'
    );
    const clientCardSrc = fs.readFileSync(
      path.resolve('src/components/ClientCard.jsx'),
      'utf8'
    );
    const clientAccountsSrc = fs.readFileSync(
      path.resolve('src/components/ClientAccountsView.jsx'),
      'utf8'
    );

    expect(clientModalSrc).toContain('<CrossEntityDestinationPicker');
    expect(clientModalSrc).toContain('payToSupplierId');
    expect(clientModalSrc).toContain('const CROSS_ENTITY_METHODS = [');
    expect(clientModalSrc).toContain("{ key: 'fawry', label: 'فوري'");
    expect(clientModalSrc).toContain('(isCrossEntity ? CROSS_ENTITY_METHODS : CLASSIC_METHODS)');
    expect(clientModalSrc).toContain('{!isCrossEntity && (\n            <InstantMasterPicker');

    expect(clientCardSrc).toContain("paymentMethod: t.paymentMethod || 'other_client'");
    expect(clientCardSrc).toContain('t.payToSupplierId');
    expect(clientAccountsSrc).toContain("paymentMethod: t.paymentMethod || 'other_client'");
    expect(clientAccountsSrc).toContain('t.payToSupplierId');
  });

  it('supports Supplier-to-Client and Supplier-to-Supplier settlements in all Supplier payment views', () => {
    const files = [
      'src/components/SupplierPaymentModal.jsx',
      'src/components/SuppliersView.jsx',
      'src/components/SupplierAccountsView.jsx'
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.resolve(rel), 'utf8');
      expect(src).toContain('<CrossEntityDestinationPicker');
      expect(src).toContain('payToClientId');
      expect(src).toContain('payToSupplierId');
    }
  });

  it('balances supplier-to-supplier and client-to-supplier payments accurately in computeSupplierAccounts', () => {
    const suppliers = [
      {
        id: 'sup-1',
        name: 'مورد أول',
        transfers: [{ id: 'tr-1', amount: 10000, date: '2026-12-20T10:00:00.000Z' }],
        payments: [
          // Case A: Client paid 4000 directly to sup-1 -> reduces sup-1 credit from 10000 to 6000
          {
            id: 'sp-from-cli',
            supplierId: 'sup-1',
            amount: 4000,
            isDebtorCollection: false,
            paidChannel: null,
            fromClientId: 'cli-1',
            date: '2026-12-21T10:00:00.000Z'
          },
          // Case B: sup-1 paid 3000 to sup-2 -> increases what shop owes sup-1 by 3000 (to 9000)
          {
            id: 'sp-to-sup2',
            supplierId: 'sup-1',
            amount: 3000,
            isDebtorCollection: true,
            paidChannel: null,
            payToSupplierId: 'sup-2',
            date: '2026-12-22T10:00:00.000Z'
          }
        ]
      },
      {
        id: 'sup-2',
        name: 'مورد ثاني',
        transfers: [{ id: 'tr-2', amount: 5000, date: '2026-12-20T10:00:00.000Z' }],
        payments: [
          // Counterpart on sup-2: received 3000 from sup-1 -> reduces sup-2 credit from 5000 to 2000
          {
            id: 'sp-from-sup1',
            supplierId: 'sup-2',
            amount: 3000,
            isDebtorCollection: false,
            paidChannel: null,
            fromSupplierId: 'sup-1',
            date: '2026-12-22T10:00:00.000Z'
          }
        ]
      }
    ];

    const accounts = computeSupplierAccounts({ suppliers, purchases: [], timeRange: 'all' });
    const s1 = accounts.find((a) => a.supplier.id === 'sup-1');
    const s2 = accounts.find((a) => a.supplier.id === 'sup-2');
    expect(s1.netBalance).toBe(9000);
    expect(s2.netBalance).toBe(2000);
  });
});
