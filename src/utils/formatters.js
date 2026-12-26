/**
 * Utilities for formatting currencies, phone numbers, and dates
 * Always using Western Latin digits (0-9) as requested: "الأرقام كلها بالإنجليزي"
 */

export function formatCurrency(amount) {
  if (amount === undefined || amount === null || isNaN(amount)) {
    return '0 ج.م';
  }
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0
  }).format(amount);
  
  return `${formatted} ج.م`;
}

export function formatNumber(amount) {
  if (amount === undefined || amount === null || isNaN(amount)) return '0';
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0
  }).format(amount);
}

/**
 * Converts Arabic-Indic (٠١٢٣٤٥٦٧٨٩) and Extended Arabic-Indic (۰۱۲۳۴۵۶۷۸۹) digits to Latin digits (0-9)
 */
export function convertArabicDigits(str) {
  if (str === null || str === undefined || str === '') return '';
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(str)
    .replace(/[٠-٩]/g, d => arabicDigits.indexOf(d).toString())
    .replace(/[۰-۹]/g, d => persianDigits.indexOf(d).toString());
}

/**
 * Normalizes numeric/decimal input into strict Latin ASCII digits (0-9) and a single dot (.),
 * converting Arabic numerals & Arabic decimal separator (٫) so amount inputs never render or
 * retain Eastern-Arabic numerals on Arabic-locale client devices.
 */
export function sanitizeDecimalInput(value, { allowDecimal = true, allowNegative = false } = {}) {
  if (value === null || value === undefined || value === '') return '';
  let normalized = convertArabicDigits(String(value))
    .replace(/\u066B/g, '.')
    .replace(/,/g, '');

  const hasLeadingMinus = allowNegative && normalized.trimStart().startsWith('-');
  normalized = normalized.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '');

  if (allowDecimal) {
    const firstDotIdx = normalized.indexOf('.');
    if (firstDotIdx !== -1) {
      const beforeDot = normalized.slice(0, firstDotIdx + 1);
      const afterDot = normalized.slice(firstDotIdx + 1).replace(/\./g, '');
      normalized = beforeDot + afterDot;
    }
  }

  return `${hasLeadingMinus ? '-' : ''}${normalized}`;
}

/**
 * Cleans and normalizes Egyptian mobile phone input:
 * - Converts Arabic digits to English digits
 * - Strips all non-digit characters (+, spaces, dashes)
 * - Normalizes international prefixes (+20, 0020, 20)
 * - Restricts max length to 11 digits
 */
export function cleanEgyptianPhone(value) {
  if (!value) return '';
  let str = convertArabicDigits(value);
  let digits = str.replace(/\D/g, '');

  // Strip international prefix if entered (e.g., 002010... or 2010... or 20010...)
  if (digits.startsWith('002001') && digits.length >= 14) {
    digits = digits.slice(4);
  } else if (digits.startsWith('00201') && digits.length >= 13) {
    digits = '0' + digits.slice(4);
  } else if (digits.startsWith('2001') && digits.length >= 13) {
    digits = digits.slice(2);
  } else if (digits.startsWith('201') && digits.length >= 12) {
    digits = '0' + digits.slice(2);
  }

  return digits.slice(0, 11);
}

/**
 * Normalizes Fawry / Masary / OPay account or terminal numbers without truncating length
 * or requiring Egyptian 01x mobile prefixes.
 */
export function cleanInstantAccountNumber(value) {
  if (!value) return '';
  return convertArabicDigits(String(value)).trim().replace(/\s+/g, '');
}

/**
 * Matches a client against a search query by name, notes, wallet label, WhatsApp phone,
 * or any wallet number (normalizes Arabic digits and strips formatting spaces/dashes).
 */
export function matchesWalletSearch(wallet, query) {
  if (!query || !query.trim()) return true;
  if (!wallet) return false;
  const rawQ = convertArabicDigits(query).toLowerCase().trim();
  const digitQ = rawQ.replace(/\D/g, '');
  if ((wallet.label || '').toLowerCase().includes(rawQ)) return true;
  const phoneRaw = convertArabicDigits(wallet.phoneNumber || '').toLowerCase();
  const phoneDigits = phoneRaw.replace(/\D/g, '');
  if (phoneRaw.includes(rawQ)) return true;
  return Boolean(digitQ && phoneDigits.includes(digitQ));
}

export function matchesClientSearch(client, query) {
  if (!query || !query.trim()) return true;
  if (!client) return false;
  const rawQ = convertArabicDigits(query).toLowerCase().trim();
  const digitQ = rawQ.replace(/\D/g, '');
  if ((client.name || '').toLowerCase().includes(rawQ)) return true;
  if ((client.notes || '').toLowerCase().includes(rawQ)) return true;
  const whatsappRaw = convertArabicDigits(client.whatsappPhone || '').toLowerCase();
  const whatsappDigits = whatsappRaw.replace(/\D/g, '');
  if (whatsappRaw.includes(rawQ)) return true;
  if (digitQ && whatsappDigits.includes(digitQ)) return true;
  return (client.wallets || []).some((w) => matchesWalletSearch(w, query));
}

/**
 * Filters a client's wallets when a search query matches specific wallet(s) (e.g. a phone number inside
 * a client with 10 wallets). Falls back to all wallets if the query only matched client name/notes/WhatsApp.
 */
export function filterClientWalletsForQuery(client, wallets, query) {
  const list = Array.isArray(wallets) ? wallets : [];
  if (!query || !query.trim()) return list;
  const matched = list.filter((w) => matchesWalletSearch(w, query));
  return matched.length > 0 ? matched : list;
}

/**
 * Strictly validates an Egyptian mobile phone number:
 * - Must start with 010, 011, 012, or 015
 * - Must be exactly 11 digits
 */
export function isValidEgyptianPhone(phone) {
  if (!phone) return false;
  const clean = cleanEgyptianPhone(phone);
  return /^01[0125][0-9]{8}$/.test(clean);
}

/**
 * Returns a human-friendly Arabic validation error, or null if valid.
 */
export function getEgyptianPhoneError(phone) {
  if (!phone || !String(phone).trim()) {
    return 'يرجى إدخال رقم الهاتف';
  }
  const clean = cleanEgyptianPhone(phone);
  if (clean.length < 3) {
    return 'يجب أن يبدأ الرقم بـ 010 أو 011 أو 012 أو 015';
  }
  const prefix = clean.slice(0, 3);
  if (!['010', '011', '012', '015'].includes(prefix)) {
    return `البداية (${prefix}) غير صحيحة! يجب أن يبدأ بـ 010 أو 011 أو 012 أو 015`;
  }
  if (clean.length < 11) {
    return `رقم الهاتف ناقص (${clean.length}/11 رقماً)`;
  }
  if (clean.length > 11) {
    return 'رقم الهاتف يجب أن يتكون من 11 رقماً فقط';
  }
  return null;
}

export const CLIENT_WALLET_TYPES = [
  { id: 'vodafone_cash', name: 'فودافون كاش', shortName: 'فودافون كاش', requiresEgyptianPhone: true, isNameAccount: false, hasLimit: true, color: 'rose' },
  { id: 'instapay', name: 'إنستاباي', shortName: 'إنستاباي', requiresEgyptianPhone: true, isNameAccount: false, hasLimit: false, color: 'blue' },
  { id: 'masary', name: 'مصاري', shortName: 'مصاري', requiresEgyptianPhone: false, isNameAccount: true, hasLimit: false, color: 'amber' },
  { id: 'fawry', name: 'فوري', shortName: 'فوري', requiresEgyptianPhone: false, isNameAccount: false, hasLimit: false, color: 'amber' },
  { id: 'obay', name: 'أوباي', shortName: 'أوباي', requiresEgyptianPhone: false, isNameAccount: true, hasLimit: false, color: 'emerald' }
];

export function normalizeClientWalletType(walletType) {
  const key = String(walletType || '').trim().toLowerCase();
  if (key === 'opay') return 'obay';
  if (CLIENT_WALLET_TYPES.some((t) => t.id === key)) return key;
  return 'vodafone_cash';
}

export function getClientWalletTypeMeta(walletType = 'vodafone_cash') {
  const normalized = normalizeClientWalletType(walletType);
  return CLIENT_WALLET_TYPES.find((t) => t.id === normalized) || CLIENT_WALLET_TYPES[0];
}

export function isEgyptianPhoneRequiredForWalletType(walletType = 'vodafone_cash') {
  return Boolean(getClientWalletTypeMeta(walletType).requiresEgyptianPhone);
}

export function isNameClientWalletType(walletType = 'vodafone_cash') {
  return Boolean(getClientWalletTypeMeta(walletType).isNameAccount);
}

export function hasWalletLimit(walletOrType) {
  if (!walletOrType) return true;
  if (typeof walletOrType === 'string') {
    return Boolean(getClientWalletTypeMeta(walletOrType).hasLimit);
  }
  if (walletOrType.isShopWallet || String(walletOrType.id || '').startsWith('shop-wallet-')) {
    return true;
  }
  return Boolean(getClientWalletTypeMeta(walletOrType.walletType).hasLimit);
}

/**
 * Normalizes a client wallet/account identifier according to its service type:
 * - Vodafone Cash / InstaPay: strict 11-digit Egyptian mobile normalization
 * - Masary / OPay: account names (preserves spaces between words)
 * - Fawry: any mobile or arbitrary account/terminal number
 */
export function cleanClientWalletNumber(value, walletType = 'vodafone_cash', { trim = false } = {}) {
  const meta = getClientWalletTypeMeta(walletType);
  if (meta.requiresEgyptianPhone) {
    return cleanEgyptianPhone(value);
  }
  if (meta.isNameAccount) {
    const normalized = convertArabicDigits(String(value || '')).replace(/\s+/g, ' ');
    return trim ? normalized.trim() : normalized.trimStart();
  }
  if (!value) return '';
  return convertArabicDigits(String(value)).replace(/\s+/g, '');
}

export function isValidClientWalletNumber(value, walletType = 'vodafone_cash') {
  const meta = getClientWalletTypeMeta(walletType);
  if (meta.requiresEgyptianPhone) {
    return isValidEgyptianPhone(value);
  }
  if (meta.isNameAccount) {
    return String(value || '').trim().length > 0;
  }
  return cleanInstantAccountNumber(value).length > 0;
}

export function getClientWalletNumberError(value, walletType = 'vodafone_cash') {
  const meta = getClientWalletTypeMeta(walletType);
  if (meta.requiresEgyptianPhone) {
    return getEgyptianPhoneError(value);
  }
  if (meta.isNameAccount) {
    return String(value || '').trim().length > 0 ? null : 'يرجى إدخال الاسم';
  }
  return cleanInstantAccountNumber(value).length > 0 ? null : 'يرجى إدخال الرقم أو الكود';
}

export function filterClientWalletsByServiceType(wallets = [], serviceType = 'vodafone_cash') {
  const list = Array.isArray(wallets) ? wallets : [];
  const targetType = normalizeClientWalletType(serviceType);
  return list.filter((w) => w && normalizeClientWalletType(w.walletType) === targetType);
}

export const CLIENT_TIERS = [
  { id: 'vip', label: 'كبار عملاء' },
  { id: 'regular', label: 'عملاء عاديين' }
];

export function normalizeClientTier(tier) {
  return tier === 'regular' ? 'regular' : 'vip';
}

export const REGULAR_CLIENT_SERVICE_SLOTS = [
  { walletType: 'vodafone_cash', label: 'فودافون كاش', placeholder: '010XXXXXXXX' },
  { walletType: 'instapay', label: 'إنستاباي', placeholder: '010XXXXXXXX' },
  { walletType: 'fawry', label: 'فوري', placeholder: 'رقم أو كود فوري' },
  { walletType: 'masary', label: 'مصاري', placeholder: 'اسم أو كود مصاري' },
  { walletType: 'obay', label: 'أوباي', placeholder: 'اسم أو كود أوباي' }
];

/**
 * Extracts the 5 fixed service values for a regular client from their saved wallets list.
 */
export function extractRegularClientSlotValues(wallets = []) {
  const list = Array.isArray(wallets) ? wallets : [];
  const slots = {};
  for (const slot of REGULAR_CLIENT_SERVICE_SLOTS) {
    const matched = list.find((w) => w && normalizeClientWalletType(w.walletType) === slot.walletType) || null;
    slots[slot.walletType] = {
      id: matched?.id || null,
      createdAt: matched?.createdAt || null,
      shiftId: matched?.shiftId || null,
      shiftBusinessDate: matched?.shiftBusinessDate || '',
      phoneNumber: matched?.phoneNumber || '',
      carrier: matched?.carrier || '',
      totalLimit: Number(matched?.totalLimit) || DEFAULT_WALLET_LIMIT
    };
  }
  return slots;
}

/**
 * Builds normalized wallet records for the 5 fixed optional slots of a regular client.
 */
export function buildRegularClientWallets(slots = {}, { activeShiftObj = null, todayStr = getTodayString(), nowStamp = Date.now() } = {}) {
  const result = [];
  REGULAR_CLIENT_SERVICE_SLOTS.forEach((def, idx) => {
    const entry = slots?.[def.walletType] || {};
    const wt = def.walletType;
    const typeMeta = getClientWalletTypeMeta(wt);
    const clean = cleanClientWalletNumber(entry.phoneNumber || '', wt, { trim: true });
    if (!clean) return;
    const usesLimit = hasWalletLimit(wt);
    result.push({
      id: entry.id || `wallet-${nowStamp}-${idx}`,
      phoneNumber: clean,
      walletType: wt,
      carrier: wt === 'vodafone_cash' ? (entry.carrier || getEgyptianCarrier(clean)?.id || '') : wt,
      label: def.label || typeMeta.name,
      totalLimit: usesLimit ? (Number(entry.totalLimit) || DEFAULT_WALLET_LIMIT) : 0,
      shiftId: entry.id ? (entry.shiftId || null) : (activeShiftObj?.shiftId || null),
      shiftBusinessDate: entry.id ? (entry.shiftBusinessDate || todayStr) : (activeShiftObj?.businessDate || todayStr),
      createdAt: entry.createdAt || new Date().toISOString()
    });
  });
  return result;
}

/**
 * Resolves which popup and initial modalData should open when clicking "شحن" on a client's wallet/account:
 * - Fawry / Masary / OPay -> opens their own Instant Balance transfer popup with that provider + client preselected
 * - InstaPay -> opens InstaPay transfer popup with client preselected
 * - Vodafone Cash -> opens client RechargeWalletModal
 */
export function resolveClientWalletRechargeNavigation(
  wallet,
  client,
  { instapayAccounts = [], instantBalanceAccounts = [] } = {}
) {
  const wt = normalizeClientWalletType(wallet?.walletType);
  if (wt === 'fawry' || wt === 'masary' || wt === 'obay') {
    const matchingAcc =
      (instantBalanceAccounts || []).find((a) => a.provider === wt && a.numberType === 'master') ||
      (instantBalanceAccounts || []).find((a) => a.provider === wt) ||
      null;
    return {
      modalName: 'transfer',
      modalData: {
        channel: 'instant_balance',
        instantProvider: wt,
        instantBalanceAccountId: matchingAcc?.id || '',
        recipientMode: 'client',
        recipientClientId: client?.id || '',
        recipientWalletId: wallet?.id || ''
      }
    };
  }
  if (wt === 'instapay') {
    const defInsta =
      (instapayAccounts || []).find((a) => a.isDefault) ||
      (instapayAccounts || [])[0] ||
      null;
    return {
      modalName: 'transfer',
      modalData: {
        channel: 'instapay',
        instapayAccountId: defInsta?.id || '',
        recipientMode: 'client',
        recipientClientId: client?.id || '',
        recipientWalletId: wallet?.id || ''
      }
    };
  }
  return {
    modalName: 'rechargeWallet',
    modalData: {
      clientId: client?.id || '',
      clientName: client?.name || '',
      client,
      wallet
    }
  };
}

export const EGYPTIAN_CARRIERS = [
  { id: 'vodafone', name: 'فودافون كاش', shortName: 'فودافون', code: '010', color: 'rose' },
  { id: 'etisalat', name: 'اتصالات كاش', shortName: 'اتصالات', code: '011', color: 'emerald' },
  { id: 'orange', name: 'أورنج كاش', shortName: 'أورنج', code: '012', color: 'amber' },
  { id: 'we', name: 'وي باي (WE)', shortName: 'وي (WE)', code: '015', color: 'blue' }
];

function getPrefixCarrier(phone) {
  if (!phone) return null;
  const clean = cleanEgyptianPhone(phone);
  if (clean.length < 3) return null;
  const prefix = clean.slice(0, 3);
  return EGYPTIAN_CARRIERS.find((c) => c.code === prefix) || null;
}

export function findCarrierByIdOrName(carrierId) {
  if (!carrierId) return null;
  const key = String(carrierId).trim().toLowerCase();
  return EGYPTIAN_CARRIERS.find(
    (c) => c.id === key || c.name === carrierId || c.shortName === carrierId
  ) || null;
}

/**
 * Returns the Egyptian telecom carrier information, preferring an explicit
 * MNP carrier override when provided and falling back to phone prefix suggestion.
 */
export function getEgyptianCarrier(phone, customCarrier = null) {
  const prefixCarrier = getPrefixCarrier(phone);
  const overrideCarrier = findCarrierByIdOrName(customCarrier);

  if (overrideCarrier) {
    return {
      id: overrideCarrier.id,
      name: overrideCarrier.name,
      shortName: overrideCarrier.shortName,
      code: prefixCarrier?.code || overrideCarrier.code,
      color: overrideCarrier.color,
      isCustom: Boolean(prefixCarrier && prefixCarrier.id !== overrideCarrier.id)
    };
  }

  if (!prefixCarrier) return null;
  return {
    id: prefixCarrier.id,
    name: prefixCarrier.name,
    shortName: prefixCarrier.shortName,
    code: prefixCarrier.code,
    color: prefixCarrier.color,
    isCustom: false
  };
}

/**
 * Resolves a saved wallet object's effective carrier/channel (service type > explicit override > phone prefix).
 */
export function resolveWalletCarrier(wallet) {
  if (!wallet) return null;
  const wt = normalizeClientWalletType(wallet.walletType);
  if (wt !== 'vodafone_cash') {
    const meta = getClientWalletTypeMeta(wt);
    return {
      id: meta.id,
      name: meta.name,
      shortName: meta.shortName,
      code: '',
      color: meta.color,
      walletType: wt,
      isCustom: false
    };
  }
  return getEgyptianCarrier(wallet.phoneNumber, wallet.carrier);
}

/**
 * Returns the Egyptian telecom network name without wallet "كاش" suffix
 */
export function getEgyptianNetworkName(phone) {
  if (!phone) return null;
  const clean = cleanEgyptianPhone(phone);
  if (clean.length < 3) return null;
  switch (clean.slice(0, 3)) {
    case '010':
      return { name: 'خط فودافون', code: '010' };
    case '011':
      return { name: 'خط اتصالات', code: '011' };
    case '012':
      return { name: 'خط أورنج', code: '012' };
    case '015':
      return { name: 'خط وي (WE)', code: '015' };
    default:
      return null;
  }
}

/**
 * Builds an official direct WhatsApp Web/Mobile link:
 * - Automatically ensures Egyptian international prefix 20 (e.g. 010... -> 2010...)
 * - Encodes message text safely
 */
export function buildWhatsAppUrl(phone, messageText = '') {
  if (!phone) return '';
  const clean = cleanEgyptianPhone(phone);
  if (!clean) return '';
  let intlPhone = clean;
  if (clean.startsWith('0')) {
    intlPhone = '20' + clean.slice(1);
  } else if (!clean.startsWith('20')) {
    intlPhone = '20' + clean;
  }
  const encoded = messageText ? `?text=${encodeURIComponent(messageText)}` : '';
  return `https://wa.me/${intlPhone}${encoded}`;
}

export function formatPhone(phone) {
  if (!phone) return '';
  const str = convertArabicDigits(String(phone)).trim();
  const rawDigits = str.replace(/\D/g, '');
  const clean = cleanEgyptianPhone(str);
  if (clean.length === 11 && clean.startsWith('01') && rawDigits.length <= 13 && (rawDigits === clean || rawDigits.startsWith('20') || rawDigits.startsWith('0020'))) {
    // Format Egyptian mobile: 010 1234 5678
    return `${clean.slice(0, 3)} ${clean.slice(3, 7)} ${clean.slice(7)}`;
  }
  return str;
}

/**
 * Wraps a formatted phone string in Unicode Left-to-Right Isolate characters (`\u2066...\u2069`)
 * so spaced digit groups never reverse visually inside RTL `<option>` elements.
 */
export function formatPhoneLtr(phone) {
  const formatted = formatPhone(phone);
  return formatted ? `\u2066${formatted}\u2069` : '';
}

export function getLocalDateString(dateInput = new Date()) {
  if (!dateInput) return getTodayString();
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return getTodayString();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthKey() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`; // e.g. "2026-11"
}

/**
 * Returns information about the next monthly limit reset (1st of next month)
 */
export function getNextMonthResetInfo() {
  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const day = nextMonth.getDate(); // 1
  const month = nextMonth.getMonth() + 1; // 12
  const year = nextMonth.getFullYear();
  
  const diffTime = nextMonth.getTime() - now.getTime();
  const daysRemaining = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

  let currentMonthName = '';
  let nextMonthName = '';
  try {
    currentMonthName = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long' }).format(now);
    nextMonthName = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long' }).format(nextMonth);
  } catch {
    currentMonthName = `شهر ${now.getMonth() + 1}`;
    nextMonthName = `شهر ${month}`;
  }

  return {
    nextResetDateShort: `${day}/${month}`, // e.g. "1/12"
    nextResetDateFull: `${day}/${month}/${year}`, // e.g. "1/12/2026"
    currentMonthName,
    nextMonthName,
    daysRemaining
  };
}

export function normalizeFlexibleDateValue(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (typeof val === 'object') {
    if (typeof val.toDate === 'function') {
      const dt = val.toDate();
      return Number.isNaN(dt?.getTime?.()) ? null : dt;
    }
    if (typeof val.toMillis === 'function') {
      const dt = new Date(val.toMillis());
      return Number.isNaN(dt.getTime()) ? null : dt;
    }
    const secs = val.seconds ?? val._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) {
      const dt = new Date(secs * 1000);
      return Number.isNaN(dt.getTime()) ? null : dt;
    }
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, day] = trimmed.split('-').map(Number);
      const dt = new Date(y, m - 1, day, 12, 0, 0);
      return Number.isNaN(dt.getTime()) ? null : dt;
    }
  }
  const dt = new Date(val);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatDateArabic(dateStr) {
  if (!dateStr) return '';
  try {
    const d = normalizeFlexibleDateValue(dateStr);
    if (!d) return typeof dateStr === 'string' ? dateStr : '';
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(d);
  } catch {
    return typeof dateStr === 'string' ? dateStr : '';
  }
}

export function formatTimeArabic(dateStr) {
  if (!dateStr) return '';
  try {
    // If it's already in 12-hour format with Arabic or English AM/PM markers
    if (typeof dateStr === 'string' && (dateStr.includes('ص') || dateStr.includes('م') || dateStr.includes('AM') || dateStr.includes('PM'))) {
      return dateStr.trim();
    }

    // If it's a 24-hour time string like "14:35" or "14:35:00" or "09:15"
    if (typeof dateStr === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(dateStr.trim())) {
      const parts = dateStr.trim().split(':');
      let hours = parseInt(parts[0], 10);
      const minutes = parts[1];
      const period = hours >= 12 ? 'م' : 'ص';
      hours = hours % 12 || 12;
      const formattedHours = hours < 10 ? `0${hours}` : `${hours}`;
      return `${formattedHours}:${minutes} ${period}`;
    }

    const d = dateStr instanceof Date ? dateStr : new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(d);
  } catch {
    return String(dateStr);
  }
}

export function formatDateTimeArabic(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(d);
  } catch {
    return dateStr;
  }
}

export const DEFAULT_WALLET_LIMIT = 200000;
export const DAILY_TRANSFER_OUT_LIMIT = 60000;
export const DAILY_RECHARGE_LIMIT = Infinity;
export const MAX_WALLET_BALANCE_CAP = 200000;

export const INSTAPAY_SINGLE_TX_LIMIT = 70000;
export const INSTAPAY_DAILY_TRANSFER_LIMIT = 120000;
export const INSTAPAY_SERVICE_FEE_PER_1000 = 1;
export const INSTAPAY_SERVICE_FEE_CAP = 20;

/**
 * Computes InstaPay outgoing transfer service fee: 1 EGP per 1,000 EGP, capped at 20 EGP.
 */
export function calculateInstapayServiceFee(
  amount,
  ratePer1000 = INSTAPAY_SERVICE_FEE_PER_1000,
  maxFee = INSTAPAY_SERVICE_FEE_CAP
) {
  const base = Math.max(0, Number(amount) || 0);
  if (base <= 0) return 0;
  const rawFee = Number(((base * ratePer1000) / 1000).toFixed(2));
  return Number(Math.min(maxFee, rawFee).toFixed(2));
}

/**
 * Computes daily outgoing transfer stats for an InstaPay account (120,000 EGP/day & 70,000 EGP/tx).
 */
export function calculateInstapayAccountStats(account, transactions = [], targetDateKey = null) {
  const todayKey = targetDateKey || getTodayString();
  const actualBalance = Math.max(0, Number(account?.balance) || 0);
  const dailyLimit = INSTAPAY_DAILY_TRANSFER_LIMIT;
  const singleTxLimit = INSTAPAY_SINGLE_TX_LIMIT;

  if (!account?.id) {
    return {
      actualBalance: 0,
      todayTransfersOut: 0,
      dailyTransferLimit: dailyLimit,
      remainingDailyTransfer: dailyLimit,
      singleTxLimit,
      isDailyTransferExhausted: false,
      maxAllowedTransferPrincipal: 0
    };
  }

  const todayTransfersOut = (transactions || [])
    .filter((t) => {
      if (!t || t.instapayAccountId !== account.id) return false;
      const isOutgoing =
        (t.type === 'transfer_out' && t.paymentMethod === 'instapay') ||
        (t.type === 'client_payment' && t.isCreditorPayout && t.paidChannel === 'instapay');
      if (!isOutgoing) return false;
      const txDay = t.date ? getLocalDateString(t.date) : (t.dateOnly || '');
      return txDay === todayKey;
    })
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const remainingDailyTransfer = Math.max(0, Number((dailyLimit - todayTransfersOut).toFixed(2)));
  const isDailyTransferExhausted = remainingDailyTransfer <= 0;
  const maxAllowedTransferPrincipal = Math.min(actualBalance, remainingDailyTransfer, singleTxLimit);

  return {
    actualBalance,
    todayTransfersOut: Number(todayTransfersOut.toFixed(2)),
    dailyTransferLimit: dailyLimit,
    remainingDailyTransfer,
    singleTxLimit,
    isDailyTransferExhausted,
    maxAllowedTransferPrincipal: Math.max(0, Number(maxAllowedTransferPrincipal.toFixed(2)))
  };
}

export function getPaymentMethodLabel(method) {
  switch (method) {
    case 'vodafone_cash':
    case 'wallet':
      return 'فودافون كاش';
    case 'instapay':
      return 'إنستاباي';
    case 'bank':
      return 'تحويل بنكي';
    case 'fawry':
      return 'فوري (ماستر)';
    case 'obay':
    case 'opay':
      return 'أوباي (ماستر)';
    case 'masary':
      return 'مصاري (ماستر)';
    case 'other_client':
      return 'تحويل لعميل آخر';
    case 'split':
      return 'دفع متعدد';
    case 'cash':
    default:
      return 'نقدي (كاش)';
  }
}

/**
 * Calculates monthly financial metrics for a specific wallet:
 * - For shop wallets (`isShopWallet`):
 *   - actualBalance: Real spendable liquidity currently inside the SIM card (`wallet.balance`)
 *   - totalLimit: Monthly outgoing transfer limit ceiling (default 200,000) — just a counter/cap, NOT real balance!
 *   - remainingLimit: Remaining monthly outgoing limit (`totalLimit - totalTransfersOut`), independent of recharges/deposits
 *   - remainingDailyTransfer: Remaining daily outgoing limit (`60,000 - todayTransfersOut`)
 *   - availableToTransfer: Real amount that can be sent out right now = min(actualBalance, remainingDailyTransfer, remainingLimit)
 * - For client wallets (`!isShopWallet`):
 *   - Tracks client recharge & monthly/daily volume against limits
 */
export function calculateWalletStats(wallet, transactions = [], targetMonth = null) {
  const isShop = Boolean(wallet?.isShopWallet || String(wallet?.id || '').startsWith('shop-wallet-'));
  const walletHasLimit = hasWalletLimit(wallet);
  const totalLimit = walletHasLimit ? (Number(wallet?.totalLimit) || DEFAULT_WALLET_LIMIT) : 0;
  const actualBalance = isShop ? Math.max(0, Number(wallet?.balance) || 0) : null;
  const activeMonth = targetMonth || getCurrentMonthKey(); // e.g. "2026-11"
  const todayKey = getTodayString(); // Local Egyptian date (resets immediately after 12:00 AM midnight)

  const isShopCreditorPayout = (t) =>
    isShop &&
    t.shopWalletId === wallet.id &&
    t.type === 'client_payment' &&
    t.isCreditorPayout &&
    t.paidChannel === 'vodafoneCash';

  const isSplitVfMatch = (sp) =>
    sp &&
    (sp.channel === 'vodafoneCash' || sp.method === 'vodafone_cash') &&
    sp.shopWalletId === wallet.id;

  const isShopIncomingTx = (t) =>
    isShop && (
      (t.walletId === wallet.id && (t.type === 'recharge' || t.type === 'limit_reset')) ||
      (t.shopWalletId === wallet.id && t.type === 'client_payment' && !t.isCreditorPayout && t.paidChannel === 'vodafoneCash') ||
      (t.type === 'product_sale' && (
        (t.shopWalletId === wallet.id && (t.paidChannel === 'vodafoneCash' || t.paymentMethod === 'vodafone_cash')) ||
        (Array.isArray(t.paymentSplits) && t.paymentSplits.some((sp) => isSplitVfMatch(sp) && (Number(sp.collectedAmount ?? sp.amount) || 0) > 0))
      ))
    );

  const getShopIncomingAmount = (t) => {
    if (t?.type === 'product_sale' && Array.isArray(t.paymentSplits) && t.paymentSplits.length > 0) {
      const splitSum = t.paymentSplits
        .filter(isSplitVfMatch)
        .reduce((s, sp) => s + (Number(sp.collectedAmount ?? sp.amount) || 0), 0);
      if (splitSum > 0) return splitSum;
    }
    return getTxRawRechargeAmount(t);
  };

  const isOutgoingTransfer = (t) =>
    t.type === 'transfer_out' || t.type === 'purchase_payment' || isShopCreditorPayout(t);

  // Filter all transactions for this wallet in the active monthly cycle
  const walletTx = transactions.filter(t => {
    const belongsToWallet = (wallet?.id != null && t.walletId === wallet.id) || isShopCreditorPayout(t) || isShopIncomingTx(t);
    if (!belongsToWallet) return false;
    const txDateStr = t.date ? getLocalDateString(t.date) : (t.dateOnly || '');
    const txMonth = txDateStr.slice(0, 7);
    return txMonth === activeMonth;
  });

  const totalTransfersOut = walletTx
    .filter(isOutgoingTransfer)
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  const totalRecharges = isShop
    ? walletTx.filter(isShopIncomingTx).reduce((sum, t) => sum + getShopIncomingAmount(t), 0)
    : walletTx.filter(t => t.type === 'recharge' || t.type === 'limit_reset').reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);

  // For shop lines: track total monthly incoming liquidity (capped at monthlyReceiveLimit = totalLimit / 200,000)
  // AND remaining physical wallet capacity (monthlyReceiveLimit - actualBalance) so carryover balance from
  // previous months keeps its place and leaves only the remaining room up to the wallet cap (e.g. 50k left -> 150k receivable).
  const extraMonthlyInflow = isShop && wallet?.monthlyInflowMonth === activeMonth
    ? (Number(wallet?.monthlyInflowExtra) || 0)
    : 0;
  const monthlyReceiveLimit = totalLimit;
  const totalMonthlyIncoming = isShop ? (totalRecharges + extraMonthlyInflow) : totalRecharges;
  const remainingMonthlyReceive = isShop ? Math.max(0, monthlyReceiveLimit - totalMonthlyIncoming) : Infinity;
  const remainingWalletCapacity = isShop ? Math.max(0, monthlyReceiveLimit - (actualBalance || 0)) : Infinity;
  const remainingIncomingLimit = isShop
    ? Math.min(remainingMonthlyReceive, remainingWalletCapacity)
    : Infinity;
  const isCappedByWalletBalance = isShop && remainingWalletCapacity < remainingMonthlyReceive;
  const isReceiveExhausted = isShop && remainingIncomingLimit <= 0;
  const isReceiveOverCap = isShop && (totalMonthlyIncoming > monthlyReceiveLimit || (actualBalance || 0) > monthlyReceiveLimit);
  const overReceiveAmount = isReceiveOverCap
    ? Math.max(0, totalMonthlyIncoming - monthlyReceiveLimit, (actualBalance || 0) - monthlyReceiveLimit)
    : 0;
  const percentIncomingUsed = isShop && monthlyReceiveLimit > 0
    ? Math.min(100, Math.max(0, (Math.max(totalMonthlyIncoming, actualBalance || 0) / monthlyReceiveLimit) * 100))
    : 0;

  // For shop lines: limit is strictly an outgoing counter (200k/month); deposits go to wallet.balance (liquidity), NOT limit!
  const rawRemaining = isShop
    ? (totalLimit - totalTransfersOut)
    : (totalLimit - totalTransfersOut + totalRecharges);
  const remainingLimit = Math.max(0, rawRemaining);
  const isOverBalanceCap = isShop ? false : remainingLimit > totalLimit;
  const overBalanceAmount = isOverBalanceCap ? remainingLimit - totalLimit : 0;

  const percentUsed = totalLimit > 0
    ? Math.min(100, Math.max(0, ((isShop ? totalTransfersOut : (totalTransfersOut - totalRecharges)) / totalLimit) * 100))
    : 0;

  // Today's specific transactions for daily transfer & recharge tracking (Strict local calendar day)
  const todayTx = walletTx.filter(t => {
    const txDateStr = t.date ? getLocalDateString(t.date) : (t.dateOnly || '');
    return txDateStr === todayKey;
  });

  // 1. Daily Transfer OUT tracking (Max 60,000 EGP / day)
  const todayTransfersOut = todayTx
    .filter(isOutgoingTransfer)
    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const remainingDailyTransfer = Math.max(0, DAILY_TRANSFER_OUT_LIMIT - todayTransfersOut);
  const isDailyTransferExhausted = remainingDailyTransfer <= 0;

  // 2. Daily Recharge / Deposit tracking
  const todayRecharges = isShop
    ? todayTx.filter(isShopIncomingTx).reduce((sum, t) => sum + getShopIncomingAmount(t), 0)
    : todayTx.filter(t => t.type === 'recharge' || t.type === 'limit_reset').reduce((sum, t) => sum + getTxRawRechargeAmount(t), 0);
  const remainingDailyRecharge = Infinity;
  // Room in wallet to reach totalLimit (0 if already at or above cap)
  const roomInWallet = isShop ? remainingIncomingLimit : Math.max(0, totalLimit - remainingLimit);
  // Shop lines can receive only up to remainingIncomingLimit (200k/month cap)
  const maxAllowedDeposit = isShop ? remainingIncomingLimit : Infinity;
  const isDailyRechargeExhausted = isShop ? isReceiveExhausted : false;

  // Real spendable transfer amount for shop lines (bounded by actual liquidity, daily 60k, and monthly 200k)
  const isBalanceEmpty = isShop ? actualBalance <= 0 : false;
  const availableToTransfer = isShop
    ? Math.max(0, Math.min(actualBalance, remainingDailyTransfer, remainingLimit))
    : remainingLimit;

  // Status flags:
  // 1) RED / LOCKED: Limit is 0 or less (Exhausted / Ended - Wallet is locked!)
  const isExhausted = remainingLimit <= 0;
  const isLocked = isExhausted;
  // 2) YELLOW / AMBER: Approaching limit (> 0 and <= 20% remaining)
  const isNearLimit = remainingLimit > 0 && remainingLimit <= (totalLimit * 0.20);
  // 3) GREEN: Safe (> 20% remaining)
  const isSafe = walletHasLimit ? remainingLimit > (totalLimit * 0.20) : true;

  const resetInfo = getNextMonthResetInfo();

  if (!isShop && !walletHasLimit) {
    return {
      isShop: false,
      hasLimit: false,
      actualBalance: null,
      isBalanceEmpty: false,
      availableToTransfer: Infinity,
      totalLimit: 0,
      totalTransfersOut,
      totalRecharges,
      remainingLimit: Infinity,
      percentUsed: 0,
      transactionsCount: walletTx.length,
      isExhausted: false,
      isLocked: false,
      isNearLimit: false,
      isSafe: true,
      isOverBalanceCap: false,
      overBalanceAmount: 0,
      roomInWallet: 0,

      todayTransfersOut,
      dailyTransferLimit: null,
      remainingDailyTransfer: Infinity,
      isDailyTransferExhausted: false,

      todayRecharges,
      monthlyReceiveLimit: 0,
      totalMonthlyIncoming: totalRecharges,
      remainingMonthlyReceive: Infinity,
      remainingWalletCapacity: Infinity,
      remainingIncomingLimit: Infinity,
      isCappedByWalletBalance: false,
      isReceiveExhausted: false,
      isReceiveOverCap: false,
      overReceiveAmount: 0,
      percentIncomingUsed: 0,
      dailyRechargeLimit: null,
      remainingDailyRecharge: Infinity,
      maxAllowedDeposit: Infinity,
      isDailyRechargeExhausted: false,
      maxWalletBalanceCap: 0,

      clientDailyLimit: null,
      remainingClientDaily: Infinity,
      isClientDailyOver: false,
      clientDailyOverAmount: 0,

      clientMonthlyLimit: 0,
      remainingClientMonthly: Infinity,
      isClientMonthlyOver: false,
      clientMonthlyOverAmount: 0,

      nextResetDateShort: resetInfo.nextResetDateShort,
      nextResetDateFull: resetInfo.nextResetDateFull,
      daysUntilReset: resetInfo.daysRemaining
    };
  }

  return {
    isShop,
    hasLimit: true,
    actualBalance,
    isBalanceEmpty,
    availableToTransfer,
    totalLimit,
    totalTransfersOut,
    totalRecharges,
    remainingLimit,
    percentUsed: Number(percentUsed.toFixed(1)),
    transactionsCount: walletTx.length,
    isExhausted, // <= 0 (RED)
    isLocked,    // Wallet locked because monthly limit reached
    isNearLimit, // > 0 and <= 20% (YELLOW / AMBER)
    isSafe,      // > 20% (GREEN)
    isOverBalanceCap, // > totalLimit (e.g. > 200,000)
    overBalanceAmount, // amount exceeding totalLimit
    roomInWallet,

    // Daily transfer out stats
    todayTransfersOut,
    dailyTransferLimit: DAILY_TRANSFER_OUT_LIMIT, // 60,000
    remainingDailyTransfer, // 60,000 - todayTransfersOut
    isDailyTransferExhausted,

    // Daily recharge / Monthly incoming liquidity stats
    todayRecharges,
    monthlyReceiveLimit,
    totalMonthlyIncoming,
    remainingMonthlyReceive,
    remainingWalletCapacity,
    remainingIncomingLimit,
    isCappedByWalletBalance,
    isReceiveExhausted,
    isReceiveOverCap,
    overReceiveAmount,
    percentIncomingUsed: Number(percentIncomingUsed.toFixed(1)),
    dailyRechargeLimit: null,
    remainingDailyRecharge: Infinity,
    maxAllowedDeposit,
    isDailyRechargeExhausted: false,
    maxWalletBalanceCap: MAX_WALLET_BALANCE_CAP, // 200,000

    // Client-specific recharge limits tracking (60k daily, 200k monthly)
    clientDailyLimit: 60000,
    remainingClientDaily: Math.max(0, 60000 - todayRecharges),
    isClientDailyOver: todayRecharges > 60000,
    clientDailyOverAmount: todayRecharges > 60000 ? todayRecharges - 60000 : 0,

    clientMonthlyLimit: totalLimit || 200000,
    remainingClientMonthly: Math.max(0, (totalLimit || 200000) - totalRecharges),
    isClientMonthlyOver: totalRecharges > (totalLimit || 200000),
    clientMonthlyOverAmount: totalRecharges > (totalLimit || 200000) ? totalRecharges - (totalLimit || 200000) : 0,

    nextResetDateShort: resetInfo.nextResetDateShort, // e.g. "1/12"
    nextResetDateFull: resetInfo.nextResetDateFull,
    daysUntilReset: resetInfo.daysRemaining
  };
}

/**
 * Shared client-style multiplier commission math (e.g. 0.995 for deduct, 1.005 for add).
 * Supports both full multipliers (>= 0.5, e.g. 0.995) and fraction rates (< 0.5, e.g. 0.005).
 */
export function calculateMultiplierCommission(baseAmount, mode = 'deduct', factorValue = '0.995') {
  const base = Number(baseAmount) || 0;
  const factorNum = Number(factorValue);
  const isValid = !isNaN(factorNum) && factorNum > 0;

  if (mode === 'none' || !isValid || base <= 0) {
    return {
      finalAmount: base,
      commissionAmount: 0,
      effectiveMode: mode === 'none' ? 'none' : mode,
      factorNum: isValid ? factorNum : 1,
      isValid,
    };
  }

  let finalAmount = base;
  let effectiveMode = mode;
  let commissionAmount = 0;

  if (factorNum >= 0.5) {
    finalAmount = base * factorNum;
    effectiveMode = factorNum === 1 ? 'none' : factorNum < 1 ? 'deduct' : 'add';
    commissionAmount = Math.abs(base - finalAmount);
  } else if (mode === 'deduct') {
    finalAmount = Math.max(0, base * (1 - factorNum));
    commissionAmount = base * factorNum;
  } else {
    finalAmount = base * (1 + factorNum);
    commissionAmount = base * factorNum;
  }

  return {
    finalAmount,
    commissionAmount,
    effectiveMode,
    factorNum,
    isValid,
  };
}

/**
 * Flips multiplier symmetrically between add and deduct (e.g. 0.995 <-> 1.005).
 */
export function toggleCommissionFactor(currentFactor, nextMode) {
  const num = Number(currentFactor);
  if (isNaN(num) || num <= 0) {
    return nextMode === 'add' ? '1.005' : '0.995';
  }
  if (nextMode === 'add' && num < 1 && num > 0.8) {
    const diff = 1 - num;
    return (1 + diff).toFixed(4).replace(/\.?0+$/, '');
  }
  if (nextMode === 'deduct' && num > 1 && num < 1.2) {
    const diff = num - 1;
    return (1 - diff).toFixed(4).replace(/\.?0+$/, '');
  }
  if (num === 1) {
    return nextMode === 'add' ? '1.005' : '0.995';
  }
  return String(currentFactor);
}

/**
 * Resolves saved default commission `{ mode, factor }` for a supplier or client entity.
 */
export function resolveEntityCommissionPreset(entity, fallbackFactor = '0.995') {
  if (!entity) return { mode: 'none', factor: fallbackFactor };
  const rawMode = entity.defaultCommissionMode || entity.commissionMode || 'none';
  const rawFactor =
    entity.defaultCommissionFactor ??
    entity.commissionPercent ??
    fallbackFactor;
  const factorNum = Number(rawFactor);
  if (rawMode === 'none' || !rawFactor || isNaN(factorNum) || factorNum <= 0 || factorNum === 1) {
    return { mode: 'none', factor: fallbackFactor };
  }
  const effectiveMode = factorNum >= 0.5 ? (factorNum < 1 ? 'deduct' : 'add') : rawMode;
  return { mode: effectiveMode, factor: String(rawFactor) };
}

/**
 * Formats a compact Arabic commission badge string (e.g. "خصم ×0.994" or "إضافة ×1.005").
 */
export function formatCommissionBadgeText(mode, factor) {
  if (!mode || mode === 'none') return '';
  const num = Number(factor);
  if (isNaN(num) || num <= 0 || num === 1) return '';
  const effectiveMode = num >= 0.5 ? (num < 1 ? 'deduct' : 'add') : mode;
  return effectiveMode === 'add' ? `إضافة ×${factor}` : `خصم ×${factor}`;
}

/**
 * Extracts supplier attribution ({ supplierId, supplierName }) from a transaction or archive record.
 * Supports both structured fields (`supplierName`, `rechargeSource === 'supplier'`) and legacy notes.
 */
export function extractSupplierAttribution(record) {
  if (!record) return null;
  if (record.supplierName) {
    return {
      supplierId: record.supplierId || null,
      supplierName: String(record.supplierName).trim()
    };
  }
  const notes = typeof record.notes === 'string' ? record.notes : '';
  const parenMatch = notes.match(/(?:شحن بواسطة المورد|تحويل من المورد)\s*\(([^)]+)\)/);
  if (parenMatch && parenMatch[1]) {
    return {
      supplierId: record.supplierId || null,
      supplierName: parenMatch[1].trim()
    };
  }
  const directMatch = notes.match(/^(?:محوّل من|محول من)\s+([^\-\n]+?)(?:\s+-|$)/);
  if (directMatch && directMatch[1]) {
    return {
      supplierId: record.supplierId || null,
      supplierName: directMatch[1].trim()
    };
  }
  if (record.rechargeSource === 'supplier') {
    return {
      supplierId: record.supplierId || null,
      supplierName: 'مورد'
    };
  }
  return null;
}

/**
 * Detects whether a client recharge / archive / timeline record was funded from InstaPay
 * (either direct InstaPay transfer or `shop_balances -> instapay`).
 */
export function isInstapayFundedRecord(record) {
  if (!record) return false;
  if (record.isInstapayFunded) return true;
  if (record.sourceChannel === 'instapay') return true;
  if (record.sourceInstapayAccountId) return true;
  const notes = typeof record.notes === 'string' ? record.notes : '';
  const cycleType = typeof record.cycleType === 'string' ? record.cycleType : '';
  return (
    notes.includes('محول من إنستاباي') ||
    notes.includes('من أرصدة المحل (إنستاباي') ||
    cycleType.includes('من إنستاباي')
  );
}

/**
 * Computes active supplier-funded attribution summary and any unlinked supplier transfers
 * for a given client so both ClientAccountsView and ClientCard stay consistent without duplication.
 */
export function getClientSupplierSummary({
  client,
  transactions = [],
  suppliers = [],
  isTxInActiveCycle,
  settledTimestamp = 0,
  dismissedArchiveIds = null
}) {
  if (!client) {
    return { supplierAttributions: [], unlinkedSupplierTransfers: [] };
  }
  const walletIds = new Set((client.wallets || []).map(w => w.id));
  const walletPhones = new Set(
    (client.wallets || []).map(w => cleanEgyptianPhone(w.phoneNumber || '')).filter(Boolean)
  );
  const cleanWhatsapp = cleanEgyptianPhone(client.whatsappPhone || '');
  const trimmedClientName = (client.name || '').trim();

  // 1. Active supplier-funded recharges in the current cycle
  const supplierTotals = new Map();
  for (const t of (transactions || [])) {
    if (t.type !== 'recharge' && t.type !== 'limit_reset') continue;
    const matchesClient =
      walletIds.has(t.walletId) ||
      (!t.isShopWallet && (t.customerId === client.id || t.clientId === client.id));
    if (!matchesClient) continue;
    if (typeof isTxInActiveCycle === 'function' && !isTxInActiveCycle(t)) continue;
    const attr = extractSupplierAttribution(t);
    if (!attr) continue;
    const key = attr.supplierName;
    const prev = supplierTotals.get(key) || { supplierId: attr.supplierId, supplierName: attr.supplierName, amount: 0, count: 0 };
    prev.amount += Number(t.amount) || 0;
    prev.count += 1;
    supplierTotals.set(key, prev);
  }

  // 2. Unlinked supplier transfers targeting this client that are not yet reflected in active transactions
  const unlinkedSupplierTransfers = [];
  for (const sup of (suppliers || [])) {
    for (const tr of (sup.transfers || [])) {
      if (tr.clientPaymentType === 'immediate') continue;
      if (dismissedArchiveIds?.has(tr.id)) continue;
      const trTime = new Date(tr.date || tr.createdAt || 0).getTime();
      if (settledTimestamp > 0 && trTime > 0 && trTime <= settledTimestamp) continue;

      const trCleanPhone = cleanEgyptianPhone(tr.recipientPhone || '');
      const trName = (tr.recipientName || tr.clientName || '').trim();
      const matchesThisClient =
        tr.clientId === client.id ||
        (tr.walletId && walletIds.has(tr.walletId)) ||
        (trCleanPhone && (walletPhones.has(trCleanPhone) || (cleanWhatsapp && cleanWhatsapp === trCleanPhone))) ||
        (trimmedClientName && trName === trimmedClientName);

      if (!matchesThisClient) continue;

      const expectedAmt = Number(tr.rawAmount ?? tr.amount) || 0;
      const alreadyRecorded = (transactions || []).some(t => {
        if (t.type !== 'recharge' && t.type !== 'limit_reset') return false;
        if (t.isShopWallet) return false;
        const belongsToClient =
          walletIds.has(t.walletId) || t.customerId === client.id || t.clientId === client.id;
        if (!belongsToClient) return false;
        if (t.supplierTransferId && t.supplierTransferId === tr.id) return true;
        if (tr.transactionCode && typeof t.notes === 'string' && t.notes.includes(tr.transactionCode)) return true;
        const tTime = new Date(t.date || 0).getTime();
        const clientExpected = Number(tr.clientAmount ?? expectedAmt) || 0;
        if (
          expectedAmt > 0 &&
          (Math.abs((Number(t.amount) || 0) - expectedAmt) < 0.01 ||
            (clientExpected > 0 && Math.abs((Number(t.amount) || 0) - clientExpected) < 0.01)) &&
          Math.abs(tTime - trTime) < 10000
        ) {
          return true;
        }
        return false;
      });

      if (!alreadyRecorded) {
        unlinkedSupplierTransfers.push({
          ...tr,
          supplierId: sup.id,
          supplierName: sup.name
        });
      }
    }
  }

  return {
    supplierAttributions: Array.from(supplierTotals.values()),
    unlinkedSupplierTransfers
  };
}

export const NO_COMMISSION_INSTANT_CHANNELS = new Set(['fawry', 'masary', 'obay', 'opay']);

/**
 * Returns true if a client recharge belongs to Fawry / Masary / OPay (zero client commission by business rule).
 * Vodafone Cash continues using normal client commission.
 */
export function isNoCommissionInstantTx(tx, clientWallets = null) {
  if (!tx) return false;
  const srcCh = String(tx.sourceChannel || '').toLowerCase();
  const wType = String(tx.walletType || '').toLowerCase();
  const instProv = String(tx.instantProvider || '').toLowerCase();
  if (
    NO_COMMISSION_INSTANT_CHANNELS.has(srcCh) ||
    NO_COMMISSION_INSTANT_CHANNELS.has(wType) ||
    NO_COMMISSION_INSTANT_CHANNELS.has(instProv)
  ) {
    return true;
  }
  if (Array.isArray(clientWallets) && tx.walletId) {
    const matchedWallet = clientWallets.find((w) => w && w.id === tx.walletId);
    if (matchedWallet) {
      const normType = normalizeClientWalletType(matchedWallet.walletType);
      if (NO_COMMISSION_INSTANT_CHANNELS.has(normType)) {
        return true;
      }
    }
  }
  if (typeof tx.notes === 'string') {
    const notes = tx.notes;
    if (
      notes.includes('محول من فوري') ||
      notes.includes('محول من مصاري') ||
      notes.includes('محول من أوباي')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Computes client cycle totals while respecting transactions that already carry a preset
 * per-transfer commission (`hasPresetClientCommission: true`, e.g. from supplier-to-client transfers)
 * and forcing zero client commission on Fawry / Masary / OPay recharges while keeping Vodafone Cash commission active.
 */
export function calculateClientCycleTotals(
  txList = [],
  commissionMode = 'deduct',
  commissionPercent = '0.995',
  options = {}
) {
  const list = Array.isArray(txList) ? txList : [];
  const clientWallets = options?.clientWallets || null;
  const presetTx = [];
  const zeroCommInstantTx = [];
  const regularTx = [];
  for (const t of list) {
    if (isNoCommissionInstantTx(t, clientWallets)) {
      zeroCommInstantTx.push(t);
    } else if (t?.hasPresetClientCommission) {
      presetTx.push(t);
    } else {
      regularTx.push(t);
    }
  }

  const regularBase = regularTx.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const regularCalc = calculateMultiplierCommission(regularBase, commissionMode, commissionPercent);

  const presetRawBase = presetTx.reduce((s, t) => s + (Number(t.rawAmount ?? t.amount) || 0), 0);
  const presetFinal = presetTx.reduce((s, t) => s + (Number(t.amount) || 0), 0);

  const zeroInstantRawBase = zeroCommInstantTx.reduce((s, t) => s + (Number(t.rawAmount ?? t.amount) || 0), 0);
  const normalizedZeroInstantTx = zeroCommInstantTx.map((t) => ({
    ...t,
    clientCommissionMode: 'none',
    clientCommissionFactor: null,
    clientCommissionAmt: 0
  }));

  const baseAmount = regularBase + presetRawBase + zeroInstantRawBase;
  const finalAmount = Number((regularCalc.finalAmount + presetFinal + zeroInstantRawBase).toFixed(2));
  const commissionAmount = Math.abs(Number((baseAmount - finalAmount).toFixed(2)));
  const allPresetEntries = [...presetTx, ...normalizedZeroInstantTx];
  const hasOnlyPreset = regularTx.length === 0 && allPresetEntries.length > 0;
  const effectiveMode = hasOnlyPreset
    ? (finalAmount > baseAmount ? 'add' : finalAmount < baseAmount ? 'deduct' : 'none')
    : regularCalc.effectiveMode;

  return {
    baseAmount,
    finalAmount,
    commissionAmount,
    effectiveMode,
    hasOnlyPreset,
    hasAnyPreset: allPresetEntries.length > 0,
    presetTx: allPresetEntries,
  };
}

/**
 * Returns the physical shipped amount for a wallet transaction (`rawAmount` if recorded, otherwise `amount`).
 */
export function getTxRawRechargeAmount(tx) {
  if (!tx) return 0;
  return tx.rawAmount != null && Number(tx.rawAmount) > 0
    ? Number(tx.rawAmount)
    : (Number(tx.amount) || 0);
}

/**
 * Extracts original shipped SIM amount (`rawRechargeAmt`) and net billed amount after commission (`netRechargeAmt`)
 * for client archive recharge rows, falling back to the linked wallet transaction when legacy archives lack `rawRechargeAmount`.
 */
export function resolveArchiveRechargeAmounts(arch, txById = null) {
  const isRecharge = arch?.operationCategory === 'recharge' || arch?.cycleType?.includes('شحن');
  if (!isRecharge) {
    return { rawRechargeAmt: 0, netRechargeAmt: 0, hasCommissionDiff: false };
  }
  const netRechargeAmt =
    Number(arch.rechargeAmount) ||
    Number(arch.amountPaid) ||
    Number(arch.amount) ||
    Number(arch.finalBalance) ||
    0;
  const linkedTx = txById && arch.transactionId ? txById.get(arch.transactionId) : null;
  const rawCandidate =
    Number(arch.rawRechargeAmount) ||
    Number(linkedTx?.rawAmount) ||
    Number(arch.rawAmount) ||
    netRechargeAmt;
  const rawRechargeAmt = rawCandidate > 0 ? rawCandidate : netRechargeAmt;
  const hasCommissionDiff =
    rawRechargeAmt > 0 && Math.abs(rawRechargeAmt - netRechargeAmt) > 0.009;
  return { rawRechargeAmt, netRechargeAmt, hasCommissionDiff };
}

/**
 * Returns the shop owner's net profit (client charge minus supplier charge)
 * for a supplier-to-client transfer record.
 */
export function getSupplierTransferShopProfit(tr) {
  if (!tr) return 0;
  if (tr.shopProfit !== undefined && tr.shopProfit !== null) {
    return Number(tr.shopProfit) || 0;
  }
  const clientAmt = Number(tr.clientAmount ?? tr.rawAmount ?? tr.amount) || 0;
  const supplierAmt = Number(tr.amount) || 0;
  return Number((clientAmt - supplierAmt).toFixed(2));
}

/**
 * Returns the weighted-average purchase cost rate for a shop Vodafone Cash wallet.
 * Falls back to 1.0 (par cost) when no discounted liquidity purchase cost is tracked.
 */
export function getShopWalletCostRate(wallet) {
  const balance = Math.max(0, Number(wallet?.balance) || 0);
  const storedLastRate = Number(wallet?.lastCostRate) > 0 ? Number(wallet.lastCostRate) : 1;

  if (wallet?.costBalance !== undefined && wallet?.costBalance !== null && balance > 0) {
    const costBalance = Math.max(0, Number(wallet.costBalance) || 0);
    const costRate = Number((costBalance / balance).toFixed(6));
    return {
      hasCostBasis: Boolean(wallet.hasTrackedCostBasis || Math.abs(costRate - 1) > 0.00001),
      balance,
      costBalance,
      costRate: costRate > 0 ? costRate : 1,
    };
  }

  return {
    hasCostBasis: Boolean(wallet?.hasTrackedCostBasis || Math.abs(storedLastRate - 1) > 0.00001),
    balance,
    costBalance: Number((balance * storedLastRate).toFixed(2)),
    costRate: storedLastRate,
  };
}

/**
 * Computes realized sale profit/loss and break-even warnings for selling/transferring
 * electronic cash balance from a shop line against its weighted-average purchase cost rate.
 */
export function calculateShopSaleProfit({ faceAmount = 0, saleAmount = 0, costRate = 1 } = {}) {
  const face = Math.max(0, Number(faceAmount) || 0);
  const rate = Number(costRate) > 0 ? Number(costRate) : 1;
  const costBasis = Number((face * rate).toFixed(2));
  const sale = Math.max(0, Number(saleAmount) || 0);
  const profit = Number((sale - costBasis).toFixed(2));
  const saleRate = face > 0 ? Number((sale / face).toFixed(6)) : 1;
  const isLoss = face > 0 && profit < -0.009;
  const isBreakEven = face > 0 && Math.abs(profit) <= 0.009;

  return {
    faceAmount: face,
    costRate: rate,
    costBasis,
    saleAmount: sale,
    saleRate,
    profit,
    isLoss,
    isBreakEven,
  };
}

/**
 * Resolves an active per-entity (client or supplier) daily shift's business date metadata.
 * Operations created while a shift is open stay attributed to `shift.businessDate`
 * even after midnight until the user clicks Close Day.
 */
export function resolveActiveEntityShiftMeta(entity, explicitDate = null) {
  const shift = entity?.dailyShift;
  if (!shift?.isActive || !shift?.businessDate) {
    return { shiftId: null, shiftBusinessDate: null };
  }
  if (explicitDate) {
    const reqDay = getLocalDateString(new Date(explicitDate));
    const nowDay = getTodayString();
    if (reqDay !== nowDay && reqDay !== shift.businessDate) {
      return { shiftId: null, shiftBusinessDate: null };
    }
  }
  return {
    shiftId: shift.shiftId || null,
    shiftBusinessDate: shift.businessDate
  };
}

/**
 * Creates a new open daily shift session anchored to today's local business date,
 * auto-assigning a same-day sequence number (`يومية 1`, `يومية 2`, ...).
 */
export function createDailyShiftSession(entityId, idPrefix = 'shift', now = new Date(), existingClosings = []) {
  const businessDate = getLocalDateString(now);
  const sameDayCount = Array.isArray(existingClosings)
    ? existingClosings.filter((c) => (c?.businessDate || '').slice(0, 10) === businessDate).length
    : 0;
  const sequenceNumber = sameDayCount + 1;
  return {
    isActive: true,
    shiftId: `${idPrefix}-${entityId}-${businessDate}-${now.getTime()}`,
    sequenceNumber,
    title: `يومية ${sequenceNumber}`,
    businessDate,
    businessDateLabel: formatDateArabic(now),
    startedAt: now.toISOString(),
    startedAtTimeStr: formatTimeArabic(now)
  };
}

/**
 * Closes an open daily shift and returns both the closed archive snapshot
 * (always locked to `activeShift.businessDate` with numbered/editable `title`)
 * and the next inactive shift state.
 */
export function closeDailyShiftSession({
  activeShift,
  existingClosings = [],
  summary = {},
  closedBy = '',
  idPrefix = 'dclose',
  now = new Date()
}) {
  const bDate = activeShift?.businessDate || getLocalDateString(now);
  const bLabel = activeShift?.businessDateLabel || formatDateArabic(now);
  const endClockDate = getLocalDateString(now);
  const sameDayCount = Array.isArray(existingClosings)
    ? existingClosings.filter((c) => (c?.businessDate || '').slice(0, 10) === bDate).length
    : 0;
  const sequenceNumber = activeShift?.sequenceNumber || (sameDayCount + 1);
  const title = String(activeShift?.title || summary?.title || '').trim() || `يومية ${sequenceNumber}`;

  const closedEntry = {
    id: activeShift?.originalClosingId || `${idPrefix}-${bDate}-${now.getTime()}`,
    shiftId: activeShift?.shiftId || null,
    sequenceNumber,
    title,
    businessDate: bDate,
    businessDateLabel: bLabel,
    startedAt: activeShift?.startedAt || now.toISOString(),
    startedAtTimeStr: activeShift?.startedAtTimeStr || formatTimeArabic(now),
    endedAt: now.toISOString(),
    endedAtTimeStr: formatTimeArabic(now),
    endedClockDate: endClockDate,
    isPastMidnightEnd: endClockDate !== bDate,
    closedBy,
    ...summary
  };

  const nextShiftState = {
    isActive: false,
    businessDate: bDate,
    businessDateLabel: bLabel,
    lastClosedDate: bDate,
    lastClosedDateLabel: bLabel,
    lastEndedAt: now.toISOString(),
    lastClosingBalance:
      summary?.closingRemainingDebt !== undefined
        ? Number(summary.closingRemainingDebt) || 0
        : Number(summary?.closingNetBalance) || 0
  };

  return { closedEntry, nextShiftState };
}

/**
 * Reopens a previously closed daily shift so the user can keep adding operations
 * to the same shift session (keeping its original shiftId, title, and businessDate).
 */
export function reopenClosedDailyShiftSession(entityId, closing, idPrefix = 'cshift', now = new Date()) {
  if (!closing) return null;
  const businessDate = (closing.businessDate || '').slice(0, 10) || getLocalDateString(now);
  const businessDateLabel = closing.businessDateLabel || formatBusinessDayArabic(businessDate);
  const shiftId = closing.shiftId || `${idPrefix}-${entityId}-${businessDate}-${now.getTime()}`;
  const sequenceNumber = Number(closing.sequenceNumber) || 1;
  const title = String(closing.title || '').trim() || `يومية ${sequenceNumber}`;

  return {
    isActive: true,
    shiftId,
    sequenceNumber,
    title,
    businessDate,
    businessDateLabel,
    startedAt: closing.startedAt || now.toISOString(),
    startedAtTimeStr: closing.startedAtTimeStr || formatTimeArabic(now),
    reopenedAt: now.toISOString(),
    reopenedFromEndedAt: closing.endedAt || null,
    originalClosingId: closing.id || null
  };
}

/**
 * Checks whether a phone number already exists in `shopWallets` (shop lines must NEVER duplicate).
 */
export function findShopDuplicateWallet(shopWallets = [], phoneNumber, excludeWalletId = null) {
  const cleanPhone = cleanEgyptianPhone(phoneNumber);
  if (!cleanPhone) return null;
  return (shopWallets || []).find(
    w => w && w.id !== excludeWalletId && cleanEgyptianPhone(w.phoneNumber) === cleanPhone
  ) || null;
}

/**
 * Resolves the active shift anchor (or current unshifted day session) for a client.
 */
export function getClientActiveShiftAnchor(client, now = new Date()) {
  const activeShift = client?.dailyShift?.isActive ? client.dailyShift : null;
  if (activeShift?.shiftId) {
    return {
      isActiveShift: true,
      shiftId: activeShift.shiftId,
      businessDate: (activeShift.businessDate || '').slice(0, 10) || getLocalDateString(now),
      startedAtMs: activeShift.startedAt ? new Date(activeShift.startedAt).getTime() : 0,
      lastEndedAtMs: 0
    };
  }
  return {
    isActiveShift: false,
    shiftId: null,
    businessDate: getLocalDateString(now),
    startedAtMs: 0,
    lastEndedAtMs: client?.dailyShift?.lastEndedAt ? new Date(client.dailyShift.lastEndedAt).getTime() : 0
  };
}

/**
 * Determines whether an existing wallet `wallet` on `client` belongs to the same shift
 * as `referenceWallet` (or `client`'s current shift when `referenceWallet` is omitted).
 */
export function isWalletInSameClientShift(wallet, client, referenceWallet = null, now = new Date()) {
  if (!wallet) return false;
  const target = referenceWallet
    ? {
        isActiveShift: Boolean(referenceWallet.shiftId),
        shiftId: referenceWallet.shiftId || null,
        businessDate:
          (referenceWallet.shiftBusinessDate || '').slice(0, 10) ||
          (referenceWallet.createdAt ? getLocalDateString(referenceWallet.createdAt) : getLocalDateString(now)),
        startedAtMs: 0,
        lastEndedAtMs: 0
      }
    : getClientActiveShiftAnchor(client, now);

  const wCreatedMs = wallet.createdAt ? new Date(wallet.createdAt).getTime() : 0;
  const wDate =
    (wallet.shiftBusinessDate || '').slice(0, 10) ||
    (wallet.createdAt ? getLocalDateString(wallet.createdAt) : '');

  if (target.shiftId) {
    if (wallet.shiftId) {
      return wallet.shiftId === target.shiftId;
    }
    if (target.startedAtMs > 0 && wCreatedMs > 0) {
      return wCreatedMs >= target.startedAtMs;
    }
    return Boolean(wDate && wDate === target.businessDate);
  }

  if (wallet.shiftId) {
    return false;
  }
  if (!wDate || wDate !== target.businessDate) {
    return false;
  }
  if (target.lastEndedAtMs > 0 && wCreatedMs > 0 && wCreatedMs <= target.lastEndedAtMs) {
    return false;
  }
  return true;
}

/**
 * Checks whether a client already has `phoneNumber` registered inside the SAME daily shift.
 * Client numbers MAY repeat across different daily shifts (or different clients).
 */
export function findClientSameShiftDuplicateWallet(
  client,
  phoneNumber,
  excludeWalletId = null,
  now = new Date(),
  walletType = null
) {
  const hasExplicitType = walletType !== null && walletType !== undefined;
  const resolvedType = hasExplicitType ? normalizeClientWalletType(walletType) : 'vodafone_cash';
  const cleanPhone = (
    hasExplicitType
      ? cleanClientWalletNumber(phoneNumber, resolvedType, { trim: true })
      : cleanEgyptianPhone(phoneNumber)
  ).toLowerCase();
  if (!cleanPhone || !client) return null;
  const wallets = client.wallets || [];
  const editingWallet = excludeWalletId
    ? (wallets.find(w => w.id === excludeWalletId) || null)
    : null;
  const refWallet = editingWallet && (editingWallet.shiftId || editingWallet.shiftBusinessDate || editingWallet.createdAt)
    ? editingWallet
    : null;

  return wallets.find(
    w => {
      if (!w || w.id === excludeWalletId) return false;
      const wType = normalizeClientWalletType(w.walletType);
      if (hasExplicitType && wType !== resolvedType) return false;
      const wClean = (
        hasExplicitType
          ? cleanClientWalletNumber(w.phoneNumber, wType, { trim: true })
          : cleanEgyptianPhone(w.phoneNumber)
      ).toLowerCase();
      return wClean === cleanPhone && isWalletInSameClientShift(w, client, refWallet, now);
    }
  ) || null;
}

/**
 * Formats a YYYY-MM-DD business date key safely in Arabic without timezone day-shifts.
 */
export function formatBusinessDayArabic(dayKey) {
  if (!dayKey) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(dayKey))) {
    return formatDateArabic(`${dayKey}T12:00:00`);
  }
  return formatDateArabic(dayKey);
}

function formatArabicOpCount(count) {
  const n = Number(count) || 0;
  if (n <= 0) return '';
  if (n === 1) return 'عملية واحدة';
  if (n === 2) return 'عمليتان';
  if (n <= 10) return `${n} عمليات`;
  return `${n} عملية`;
}

/**
 * Computes chronological per-day unpaid debt breakdown (FIFO settlement against oldest days first)
 * so multi-day unpaid balances show each prior day's remaining debt alongside today's new charges.
 */
export function computeClientMultiDayBreakdown({
  recharges = [],
  payments = [],
  commissionMode = 'deduct',
  commissionPercent = '0.995',
  excessDebt = 0,
  excessDebtDate = null,
  remainingDebt = 0,
  currentDayKey = null,
  clientWallets = null
} = {}) {
  const todayKey = currentDayKey || getLocalDateString(new Date());
  const dayBuckets = new Map();

  for (const t of (recharges || [])) {
    const dayKey = t.shiftBusinessDate || t.dateOnly || getLocalDateString(t.date);
    if (!dayBuckets.has(dayKey)) {
      dayBuckets.set(dayKey, { dayKey, txs: [], priorCarriedDebt: 0 });
    }
    dayBuckets.get(dayKey).txs.push(t);
  }

  const extraDebtNum = Math.max(0, Number(excessDebt) || 0);
  if (extraDebtNum > 0) {
    const priorKey = excessDebtDate ? getLocalDateString(excessDebtDate) : '0000-01-01';
    if (!dayBuckets.has(priorKey)) {
      dayBuckets.set(priorKey, { dayKey: priorKey, txs: [], priorCarriedDebt: 0 });
    }
    dayBuckets.get(priorKey).priorCarriedDebt += extraDebtNum;
  }

  const sortedRaw = Array.from(dayBuckets.values())
    .sort((a, b) => a.dayKey.localeCompare(b.dayKey))
    .map((bucket) => {
      const totals = calculateClientCycleTotals(bucket.txs, commissionMode, commissionPercent, { clientWallets });
      const grossDue = Number((totals.finalAmount + bucket.priorCarriedDebt).toFixed(2));
      return {
        dayKey: bucket.dayKey,
        dayLabel: bucket.dayKey === '0000-01-01' ? 'رصيد سابق مرحّل' : formatBusinessDayArabic(bucket.dayKey),
        txCount: bucket.txs.length,
        baseAmount: Number((totals.baseAmount + bucket.priorCarriedDebt).toFixed(2)),
        grossDue,
        hasPriorCarriedDebt: bucket.priorCarriedDebt > 0
      };
    })
    .filter((d) => d.grossDue > 0);

  const totalGross = sortedRaw.reduce((sum, d) => sum + d.grossDue, 0);
  const directPaymentsTotal = (payments || [])
    .filter((p) => !p.isCreditorPayout)
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  const authoritativeRemaining = Math.max(0, Number(remainingDebt) || 0);
  // Allocate all credits/payments FIFO against oldest days so day remainders sum accurately to remainingDebt
  let toAllocate = sortedRaw.length > 0
    ? Math.max(0, Number((totalGross - authoritativeRemaining).toFixed(2)))
    : Math.max(0, directPaymentsTotal);

  const days = sortedRaw.map((d) => {
    const paidApplied = Number(Math.min(d.grossDue, toAllocate).toFixed(2));
    toAllocate = Math.max(0, Number((toAllocate - paidApplied).toFixed(2)));
    const remaining = Math.max(0, Number((d.grossDue - paidApplied).toFixed(2)));
    return {
      ...d,
      paidApplied,
      remaining,
      isToday: d.dayKey === todayKey,
      isPreviousDay: d.dayKey < todayKey
    };
  });

  const unpaidDays = days.filter((d) => d.remaining > 0.009);
  const previousUnpaidDays = unpaidDays.filter((d) => d.isPreviousDay);
  const todayUnpaid = unpaidDays.find((d) => d.isToday) || null;
  const futureUnpaidDays = unpaidDays.filter((d) => !d.isPreviousDay && !d.isToday);

  return {
    todayKey,
    days,
    unpaidDays,
    previousUnpaidDays,
    todayUnpaid,
    futureUnpaidDays,
    hasPreviousUnpaid: previousUnpaidDays.length > 0
  };
}

/**
 * Generates a polite, itemized Arabic WhatsApp statement for a client,
 * clearly showing prior unpaid days ("كان عليك من يوم كذا مبلغ كذا") and today's charges
 * whenever debt spans across days.
 */
export function buildClientWhatsAppStatement({
  clientName = '',
  walletsCount = 0,
  timeRange = 'all',
  baseAmount = 0,
  commissionPercent = '0.995',
  commissionAmount = 0,
  effectiveMode = 'deduct',
  hasExcessDebt = false,
  finalAmount = 0,
  paidAmount = 0,
  remainingDebt = 0,
  creditExcess = 0,
  isSettled = false,
  recharges = [],
  payments = [],
  excessDebt = 0,
  excessDebtDate = null,
  currentDayKey = null,
  clientWallets = null
} = {}) {
  const isAdd = effectiveMode === 'add';
  const modeText = isAdd ? 'إضافة' : 'خصم';
  const periodLabel = timeRange === 'today' ? 'اليوم' : timeRange === 'month' ? 'هذا الشهر' : 'الإجمالي';

  if (remainingDebt > 0.009) {
    const breakdown = computeClientMultiDayBreakdown({
      recharges,
      payments,
      commissionMode: effectiveMode === 'none' ? 'deduct' : effectiveMode,
      commissionPercent,
      excessDebt: hasExcessDebt ? excessDebt : 0,
      excessDebtDate,
      remainingDebt,
      currentDayKey,
      clientWallets
    });

    const showMultiDay =
      breakdown.previousUnpaidDays.length > 0 &&
      (breakdown.unpaidDays.length > 1 || Boolean(breakdown.todayUnpaid) || breakdown.previousUnpaidDays.length >= 1);

    if (showMultiDay && breakdown.unpaidDays.length > 0) {
      const lines = [];

      for (const prev of breakdown.previousUnpaidDays) {
        const dayText = prev.dayKey === '0000-01-01' ? 'رصيد سابق مرحّل' : `من يوم (${prev.dayLabel})`;
        if (prev.paidApplied > 0.009) {
          lines.push(
            `• كان متبقي على حضرتكم ${dayText}: ${formatCurrency(prev.remaining)} (من أصل ${formatCurrency(prev.grossDue)} — تم سداد ${formatCurrency(prev.paidApplied)})`
          );
        } else {
          const opsText = formatArabicOpCount(prev.txCount);
          lines.push(
            `• كان على حضرتكم ${dayText}: ${formatCurrency(prev.remaining)}${opsText ? ` (${opsText})` : ''}`
          );
        }
      }

      if (breakdown.todayUnpaid) {
        const td = breakdown.todayUnpaid;
        if (td.paidApplied > 0.009) {
          lines.push(
            `• وعليكم اليوم (${td.dayLabel}): ${formatCurrency(td.remaining)} (من أصل ${formatCurrency(td.grossDue)} — تم سداد ${formatCurrency(td.paidApplied)})`
          );
        } else {
          const opsText = formatArabicOpCount(td.txCount);
          lines.push(
            `• وعليكم اليوم (${td.dayLabel}): ${formatCurrency(td.remaining)}${opsText ? ` (${opsText})` : ''}`
          );
        }
      }

      for (const fut of breakdown.futureUnpaidDays) {
        const opsText = formatArabicOpCount(fut.txCount);
        lines.push(
          `• ومستحق بتاريخ (${fut.dayLabel}): ${formatCurrency(fut.remaining)}${opsText ? ` (${opsText})` : ''}`
        );
      }

      return `السلام عليكم ورحمة الله وبركاته،
تحية طيبة من محلات الأعصر
بيان حساب العميل: ${clientName}
-----------------------------
${lines.join('\n')}
-----------------------------
إجمالي المبلغ المطلوب سداده الآن: ${formatCurrency(remainingDebt)}
-----------------------------
شاكرين لحضرتكم، ونسعد دائماً بخدمتكم.`;
    }
  }

  let balanceLine = '';
  if (creditExcess > 0.009) {
    balanceLine = paidAmount > 0
      ? `المبالغ المسددة: ${formatCurrency(paidAmount)}\nالرصيد الدائن المستحق لحضرتكم: ${formatCurrency(creditExcess)}`
      : `الرصيد الدائن المستحق لحضرتكم: ${formatCurrency(creditExcess)}`;
  } else if (isSettled || remainingDebt <= 0.009) {
    balanceLine = paidAmount > 0
      ? `المبالغ المسددة: ${formatCurrency(paidAmount)}\nالحساب خالص تماماً (0 ج.م)`
      : `الحساب خالص تماماً (0 ج.م)`;
  } else if (paidAmount > 0) {
    balanceLine = `المبالغ المسددة: ${formatCurrency(paidAmount)}\nالمتبقي المطلوب سداده: ${formatCurrency(remainingDebt)}`;
  } else {
    balanceLine = `المطلوب سداده: ${formatCurrency(remainingDebt > 0 ? remainingDebt : finalAmount)}`;
  }

  return `السلام عليكم ورحمة الله وبركاته،
كشف حساب (${periodLabel}) - محلات الأعصر:
العميل: ${clientName}
عدد الخطوط: ${walletsCount}
-----------------------------
المبلغ قبل العمولة: ${formatCurrency(baseAmount)}
${hasExcessDebt ? 'العمولة: بدون عمولة (صافي نقدي مباشر)' : `معامل الحساب: × ${commissionPercent} (${modeText} ${formatCurrency(commissionAmount)})`}
المبلغ الأساسي المطلوب (قبل السداد): ${formatCurrency(finalAmount)}
-----------------------------
${balanceLine}
-----------------------------
شاكرين لحضرتكم، ونسعد دائماً بخدمتكم.`;
}

/**
 * Generates compact pagination items (page numbers + `'ellipsis-left'` / `'ellipsis-right'` markers).
 * Shows all pages directly when `totalPages <= maxDirect` (default 8), and switches to
 * first/last + current window with ellipsis when `totalPages > maxDirect`.
 */
export function getPaginationItems(currentPage, totalPages, maxDirect = 8) {
  const total = Math.max(1, Number(totalPages) || 1);
  const current = Math.min(Math.max(1, Number(currentPage) || 1), total);
  if (total <= maxDirect) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const items = [1];
  const leftSibling = Math.max(2, current - 1);
  const rightSibling = Math.min(total - 1, current + 1);

  const showLeftDots = leftSibling > 3;
  const showRightDots = rightSibling < total - 2;

  if (!showLeftDots && showRightDots) {
    for (let p = 2; p <= Math.max(4, rightSibling); p++) {
      items.push(p);
    }
    items.push('ellipsis-right');
  } else if (showLeftDots && !showRightDots) {
    items.push('ellipsis-left');
    for (let p = Math.min(total - 3, leftSibling); p <= total - 1; p++) {
      items.push(p);
    }
  } else if (showLeftDots && showRightDots) {
    items.push('ellipsis-left');
    for (let p = leftSibling; p <= rightSibling; p++) {
      items.push(p);
    }
    items.push('ellipsis-right');
  } else {
    for (let p = 2; p <= total - 1; p++) {
      items.push(p);
    }
  }

  items.push(total);
  return items;
}

/**
 * Computes net settled amount, remaining debt, and status for a sales invoice.
 * For registered directory clients, shortfalls from Vodafone Cash commission deductions
 * (e.g. 10,000 transferred * 0.99 = 9,900 received) remain owed on the client (100 EGP).
 */
export function computeSalesInvoiceSettlement({
  netTotal = 0,
  nominalPaid = 0,
  walletCollectedAmount = 0,
  isClientMode = false
} = {}) {
  const safeNet = Math.max(0, Number(netTotal) || 0);
  const safeNominal = Math.max(0, Number(nominalPaid) || 0);
  const safeCollected = Math.max(0, Number(walletCollectedAmount) || 0);

  if (!isClientMode) {
    const paid = safeNominal > 0 ? Math.min(safeNet, safeNominal) : 0;
    return {
      settledPaidAmount: Number(paid.toFixed(2)),
      remainingAmount: Math.max(0, Number((safeNet - paid).toFixed(2))),
      paymentStatus: paid <= 0 ? 'unpaid' : paid < safeNet ? 'partial' : 'paid'
    };
  }

  const settled = safeNominal <= 0 ? 0 : Math.min(safeNet, safeCollected);
  const settledRounded = Number(settled.toFixed(2));
  const remaining = Math.max(0, Number((safeNet - settledRounded).toFixed(2)));
  const status = settledRounded <= 0 ? 'unpaid' : remaining > 0 ? 'partial' : 'paid';
  return {
    settledPaidAmount: settledRounded,
    remainingAmount: remaining,
    paymentStatus: status
  };
}
