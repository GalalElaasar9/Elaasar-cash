/**
 * Elaasar Cash — Fixed 5-Family Color Palette & Design System Tokens (JS Single Source of Truth)
 * Strictly enforces 5 color families across the entire app:
 *  1. brand   (red / rose)  — Primary brand actions, Vodafone Cash, unpaid/overdue debt, danger
 *  2. neutral (slate)       — Surfaces, borders, text hierarchy, secondary buttons, bank accounts
 *  3. success (emerald)     — Cash drawer, settled/paid balances, Etisalat, Obay, net profits
 *  4. warning (amber)       — Partial settlements, warnings, Orange Cash, Fawry, credit alerts
 *  5. info    (blue)        — Daily shifts, date filters, InstaPay, Masary, WE Pay, sync & analytics
 *
 * Aligned with CSS custom properties in src/design-system/tokens.css and tailwind.config.js.
 */

export const ALLOWED_TAILWIND_FAMILIES = [
  'slate',
  'neutral',
  'red',
  'rose',
  'brand',
  'danger',
  'emerald',
  'success',
  'amber',
  'warning',
  'blue',
  'info',
  'vodafone'
];

export const FORBIDDEN_OFF_PALETTE_FAMILIES = [
  'indigo',
  'purple',
  'violet',
  'fuchsia',
  'pink',
  'orange',
  'teal',
  'cyan',
  'lime',
  'yellow',
  'sky',
  'gray',
  'zinc',
  'stone'
];

export const PALETTE = {
  brand: {
    50: '#fff1f2',
    100: '#ffe4e6',
    200: '#fecdd3',
    300: '#fda4af',
    400: '#fb7185',
    500: '#f43f5e',
    600: '#e60000', // Primary Elaasar / Vodafone Red
    700: '#c80000',
    800: '#9f1239',
    900: '#881337',
    950: '#4c0519',
  },
  neutral: {
    0: '#ffffff',
    50: '#f8fafc',
    100: '#f1f5f9',
    200: '#e2e8f0',
    300: '#cbd5e1',
    400: '#94a3b8',
    500: '#64748b',
    600: '#475569',
    700: '#334155',
    800: '#1e293b',
    900: '#0f172a',
    950: '#020617',
  },
  semantic: {
    success: {
      50: '#ecfdf5',
      100: '#d1fae5',
      200: '#a7f3d0',
      500: '#10b981',
      600: '#059669',
      700: '#047857',
      800: '#065f46',
      950: '#022c22',
    },
    warning: {
      50: '#fffbeb',
      100: '#fef3c7',
      200: '#fde68a',
      500: '#f59e0b',
      600: '#d97706',
      700: '#b45309',
      800: '#92400e',
      950: '#451a03',
    },
    danger: {
      50: '#fff1f2',
      100: '#ffe4e6',
      200: '#fecdd3',
      500: '#f43f5e',
      600: '#e11d48',
      700: '#be123c',
      800: '#9f1239',
      950: '#4c0519',
    },
    info: {
      50: '#eff6ff',
      100: '#dbeafe',
      200: '#bfdbfe',
      500: '#3b82f6',
      600: '#2563eb',
      700: '#1d4ed8',
      800: '#1e40af',
      950: '#172554',
    },
  },
  /** Fixed domain-specific channel colors (strictly within the 5-color site palette) */
  channels: {
    drawerCash: '#059669',     // Success Emerald 600
    vodafoneCash: '#e60000',   // Brand Red
    instapay: '#2563eb',       // Info Blue 600
    bankAccounts: '#475569',   // Neutral Slate 600
    fawry: '#d97706',          // Warning Amber 600
    obay: '#059669',           // Success Emerald 600
    masary: '#2563eb',         // Info Blue 600
  },
  /** Fixed carrier palette keys */
  carriers: {
    vodafone: 'rose',
    etisalat: 'emerald',
    orange: 'amber',
    we: 'blue',
  },
};

export const SEMANTIC_TOKENS = {
  light: {
    canvas: PALETTE.neutral[50],
    surface: PALETTE.neutral[0],
    elevated: PALETTE.neutral[0],
    subtle: PALETTE.neutral[100],
    textPrimary: PALETTE.neutral[900],
    textSecondary: PALETTE.neutral[600],
    textMuted: PALETTE.neutral[500],
    border: PALETTE.neutral[200],
    brand: PALETTE.brand[600],
    brandHover: PALETTE.brand[700],
  },
  dark: {
    canvas: PALETTE.neutral[950],
    surface: PALETTE.neutral[900],
    elevated: '#162033',
    subtle: PALETTE.neutral[800],
    textPrimary: '#f8fafc',
    textSecondary: PALETTE.neutral[300],
    textMuted: PALETTE.neutral[400],
    border: PALETTE.neutral[800],
    brand: '#e11d48',
    brandHover: '#f43f5e',
  },
};

export default PALETTE;
