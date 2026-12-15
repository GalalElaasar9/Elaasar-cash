import { describe, it, expect } from 'vitest';
import {
  resolveInitialItemVariants,
  getPurchaseItemTotalQuantity,
  validateAndNormalizeItemVariants,
  mergePurchaseItemIntoInventoryVariants
} from '../src/utils/purchaseVariants.js';

describe('Purchase invoice multi-color & piece-count management', () => {
  it('resolves initial variants from existing product or defaults cleanly', () => {
    const product = {
      id: 'p1',
      variants: [
        { color: 'أسود', hex: '#1e293b', quantity: 4 },
        { color: 'أبيض', hex: '#ffffff', quantity: 2 }
      ]
    };

    expect(resolveInitialItemVariants(product, '', 1)).toEqual([
      { color: 'أسود', hex: '#1e293b', quantity: 1 }
    ]);

    expect(resolveInitialItemVariants(product, 'أبيض', 3)).toEqual([
      { color: 'أبيض', hex: '#ffffff', quantity: 3 }
    ]);

    expect(resolveInitialItemVariants(null, '', 2)).toEqual([
      { color: '', hex: '#1e293b', quantity: 2 }
    ]);
  });

  it('validates, deduplicates, and totals multi-color variants for an invoice item', () => {
    const valid = validateAndNormalizeItemVariants({
      variants: [
        { color: 'أسود', hex: '#1e293b', quantity: 5 },
        { color: ' أزرق ثلجي ', hex: '#38bdf8', quantity: 3 },
        { color: 'أسود', hex: '#1e293b', quantity: 2 },
        { color: 'أحمر', hex: '#dc2626', quantity: 0 }
      ]
    });

    expect(valid.ok).toBe(true);
    expect(valid.totalQuantity).toBe(10);
    expect(valid.variants).toEqual([
      { color: 'أسود', hex: '#1e293b', quantity: 7 },
      { color: 'أزرق ثلجي', hex: '#38bdf8', quantity: 3 }
    ]);
    expect(valid.colorSummary).toBe('أسود (7)، أزرق ثلجي (3)');

    expect(getPurchaseItemTotalQuantity({ variants: valid.variants })).toBe(10);
  });

  it('rejects zero total pieces or unnamed colors when distributing across multiple colors', () => {
    const zeroQty = validateAndNormalizeItemVariants({
      variants: [{ color: 'أسود', hex: '#1e293b', quantity: 0 }]
    });
    expect(zeroQty.ok).toBe(false);
    expect(zeroQty.error).toBe('missing_quantity');

    const missingName = validateAndNormalizeItemVariants({
      variants: [
        { color: 'أسود', hex: '#1e293b', quantity: 2 },
        { color: '   ', hex: '#2563eb', quantity: 3 }
      ]
    });
    expect(missingName.ok).toBe(false);
    expect(missingName.error).toBe('missing_color_name');

    // Single generic item without color name remains valid
    const singleGeneric = validateAndNormalizeItemVariants({
      variants: [{ color: '', hex: '#1e293b', quantity: 4 }]
    });
    expect(singleGeneric.ok).toBe(true);
    expect(singleGeneric.totalQuantity).toBe(4);
  });

  it('merges multi-color invoice items into existing and new inventory products accurately', () => {
    const existing = [
      { color: 'أسود', hex: '#1e293b', quantity: 2 },
      { color: 'أبيض', hex: '#ffffff', quantity: 1 }
    ];

    const updated = mergePurchaseItemIntoInventoryVariants(existing, {
      variants: [
        { color: 'أسود', hex: '#1e293b', quantity: 5 },
        { color: 'أزرق ثلجي', hex: '#38bdf8', quantity: 3 }
      ]
    });

    expect(updated.variants).toEqual([
      { color: 'أسود', hex: '#1e293b', quantity: 7 },
      { color: 'أبيض', hex: '#ffffff', quantity: 1 },
      { color: 'أزرق ثلجي', hex: '#38bdf8', quantity: 3 }
    ]);
    expect(updated.totalQuantity).toBe(11);

    // Brand-new product created with multi-color variants
    const brandNew = mergePurchaseItemIntoInventoryVariants([], {
      variants: [
        { color: 'تيتانيوم صحراوي', hex: '#d97706', quantity: 4 },
        { color: 'أسود', hex: '#1e293b', quantity: 6 }
      ]
    });
    expect(brandNew.totalQuantity).toBe(10);
    expect(brandNew.variants).toHaveLength(2);

    // Legacy single-color fallback
    const legacy = mergePurchaseItemIntoInventoryVariants(existing, {
      color: 'أبيض',
      quantity: 3
    });
    expect(legacy.variants.find((v) => v.color === 'أبيض')?.quantity).toBe(4);
    expect(legacy.totalQuantity).toBe(6);
  });
});
