import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calculateMultiplierCommission } from '../src/utils/formatters.js';

describe('Purchase Defaults (0.99 Discount & Supplier Credit)', () => {
  it('computes 0.99 deduct discount cleanly without double-discounting', () => {
    const res = calculateMultiplierCommission(10000, 'deduct', '0.99');
    expect(res.finalAmount).toBe(9900);
    expect(res.commissionAmount).toBe(100);
    expect(res.effectiveMode).toBe('deduct');
  });

  it('defaults AddPurchaseModal liquidity purchases to deduct 0.99 and supplier payment to credit (آجل بالكامل)', () => {
    const modalSrc = fs.readFileSync(
      path.resolve('src/components/AddPurchaseModal.jsx'),
      'utf8'
    );

    expect(modalSrc).toContain("useClientCommission('deduct', '0.99')");
    expect(modalSrc).toContain("cashCommission.reset('deduct', '0.99')");
    expect(modalSrc).toContain("instapayBuyCommission.reset('deduct', '0.99')");
    expect(modalSrc).toContain("setPaymentMethod(isBalanceDefault ? 'credit' : 'cash')");
    expect(modalSrc).toContain("useClientCommission('none', '1.001', { allowDeduct: false })");
    expect(modalSrc).toContain('const canPayViaInstapayMethod = !isInstapayLiquidity;');
    expect(modalSrc).toContain('{!isInstapayLiquidity && (');
  });
});
