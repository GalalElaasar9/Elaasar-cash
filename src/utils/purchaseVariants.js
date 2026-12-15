/**
 * Shared color swatches and multi-variant (color + piece count) helpers
 * for inventory products and goods purchase invoices.
 */

export const PALETTE_SWATCHES = [
  { name: 'أسود', hex: '#1e293b' },
  { name: 'أبيض', hex: '#ffffff' },
  { name: 'أزرق ثلجي', hex: '#38bdf8' },
  { name: 'أزرق سماوي', hex: '#60a5fa' },
  { name: 'كحلي داكن', hex: '#1e3a8a' },
  { name: 'أحمر', hex: '#dc2626' },
  { name: 'أخضر نعناعي', hex: '#10b981' },
  { name: 'أخضر زيتي', hex: '#15803d' },
  { name: 'ذهبي / تيتانيوم', hex: '#eab308' },
  { name: 'فضي معدني', hex: '#94a3b8' },
  { name: 'بنفسجي عميق', hex: '#9333ea' },
  { name: 'وردي هادئ', hex: '#f472b6' },
  { name: 'رمادي غامق', hex: '#475569' },
  { name: 'تيتانيوم صحراوي', hex: '#d97706' }
];

const DEFAULT_HEX = '#1e293b';

export function createDefaultVariantRow(overrides = {}) {
  return {
    color: '',
    hex: DEFAULT_HEX,
    quantity: 1,
    ...overrides
  };
}

/**
 * Builds the initial variant rows when linking an existing product or modal preset
 * into a purchase invoice item.
 */
export function resolveInitialItemVariants(product, fallbackColor = '', fallbackQuantity = 1) {
  const qty = Math.max(1, Number(fallbackQuantity) || 1);
  if (Array.isArray(product?.variants) && product.variants.length > 0) {
    const cleanFallback = (fallbackColor || '').trim().toLowerCase();
    const matched = cleanFallback
      ? product.variants.find((v) => (v.color || '').trim().toLowerCase() === cleanFallback)
      : product.variants[0];
    const target = matched || product.variants[0];
    return [
      createDefaultVariantRow({
        color: target.color || '',
        hex: target.hex || DEFAULT_HEX,
        quantity: qty
      })
    ];
  }

  return [
    createDefaultVariantRow({
      color: (fallbackColor || '').trim(),
      hex: DEFAULT_HEX,
      quantity: qty
    })
  ];
}

/**
 * Normalizes an invoice item's variant rows (supporting both new `variants` array
 * and legacy single `color` + `quantity` fields).
 */
export function getPurchaseItemVariants(item) {
  if (Array.isArray(item?.variants) && item.variants.length > 0) {
    return item.variants.map((v) => ({
      color: v?.color ?? '',
      hex: v?.hex || DEFAULT_HEX,
      quantity: Math.max(0, Number(v?.quantity) || 0)
    }));
  }

  return [
    {
      color: item?.color ?? '',
      hex: item?.hex || DEFAULT_HEX,
      quantity: Math.max(0, Number(item?.quantity) || 0)
    }
  ];
}

/**
 * Sums total pieces across all color variants of an invoice item.
 */
export function getPurchaseItemTotalQuantity(item) {
  if (Array.isArray(item?.variants) && item.variants.length > 0) {
    return item.variants.reduce((sum, v) => sum + Math.max(0, Number(v?.quantity) || 0), 0);
  }
  return Math.max(0, Number(item?.quantity) || 0);
}

/**
 * Validates and consolidates an invoice item's variant rows before saving.
 * Duplicate color names (case-insensitive) are merged by summing their piece counts.
 */
export function validateAndNormalizeItemVariants(item) {
  const rows = getPurchaseItemVariants(item);
  const activeRows = rows.filter((r) => (Number(r.quantity) || 0) > 0);
  const totalQuantity = activeRows.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0);

  if (totalQuantity <= 0) {
    return {
      ok: false,
      error: 'missing_quantity',
      variants: [],
      totalQuantity: 0,
      colorSummary: ''
    };
  }

  if (activeRows.length > 1 && activeRows.some((r) => !(r.color || '').trim())) {
    return {
      ok: false,
      error: 'missing_color_name',
      variants: [],
      totalQuantity,
      colorSummary: ''
    };
  }

  const merged = [];
  const keyToIdx = new Map();

  for (const row of activeRows) {
    const cleanColor = (row.color || '').trim();
    const key = cleanColor.toLowerCase();
    const qty = Number(row.quantity) || 0;
    if (keyToIdx.has(key)) {
      const idx = keyToIdx.get(key);
      merged[idx].quantity += qty;
    } else {
      keyToIdx.set(key, merged.length);
      merged.push({
        color: cleanColor,
        hex: row.hex || DEFAULT_HEX,
        quantity: qty
      });
    }
  }

  const colorSummary =
    merged.length === 1
      ? merged[0].color
      : merged.map((v) => `${v.color} (${v.quantity})`).join('، ');

  return {
    ok: true,
    error: null,
    variants: merged,
    totalQuantity,
    colorSummary
  };
}

/**
 * Merges a purchased item's colors and piece counts into an inventory product's `variants` list.
 * Supports both multi-variant items and legacy single-color items uniformly.
 */
export function mergePurchaseItemIntoInventoryVariants(
  existingVariants = [],
  item,
  fallbackColor = 'افتراضي'
) {
  const safeExisting = Array.isArray(existingVariants)
    ? existingVariants.map((v) => ({
        color: (v?.color || '').trim() || fallbackColor,
        hex: v?.hex || DEFAULT_HEX,
        quantity: Math.max(0, Number(v?.quantity) || 0)
      }))
    : [];

  const defaultColor = safeExisting[0]?.color || fallbackColor;
  const rawRows = getPurchaseItemVariants(item).filter((r) => (Number(r.quantity) || 0) > 0);
  const nextVariants = safeExisting.map((v) => ({ ...v }));

  for (const row of rawRows) {
    const qty = Number(row.quantity) || 0;
    if (qty <= 0) continue;
    const targetColor = (row.color || '').trim() || defaultColor;
    const targetKey = targetColor.toLowerCase();
    const targetHex = row.hex || DEFAULT_HEX;

    const existingMatch = nextVariants.find(
      (v) => (v.color || '').trim().toLowerCase() === targetKey
    );
    if (existingMatch) {
      existingMatch.quantity += qty;
      if (!existingMatch.hex && targetHex) {
        existingMatch.hex = targetHex;
      }
    } else {
      nextVariants.push({
        color: targetColor,
        hex: targetHex,
        quantity: qty
      });
    }
  }

  const totalQuantity = nextVariants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);
  return {
    variants: nextVariants,
    totalQuantity
  };
}
