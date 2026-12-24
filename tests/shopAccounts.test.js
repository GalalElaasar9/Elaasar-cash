import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { storage } from '../src/utils/storage.js';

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
});
