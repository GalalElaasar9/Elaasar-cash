/**
 * Security, Cashier Mode, and Granular Manager Permissions System
 * All permissions and PIN verification helpers are pure and storage/Firestore-safe.
 */

export const TAB_PERMISSION_DEFINITIONS = [
  {
    id: 'clients',
    label: 'دليل العملاء',
    description: 'عرض العملاء، صفحة تفاصيل العميل، اليوميات، وإجراء التحويلات',
    defaultCashier: true,
    sensitive: false
  },
  {
    id: 'accounts',
    label: 'حسابات العملاء',
    description: 'كشوف حسابات العملاء الدائن والمدين والسدادات والواتساب',
    defaultCashier: true,
    sensitive: false
  },
  {
    id: 'daily',
    label: 'دفتر اليومية الشامل',
    description: 'متابعة عمليات اليوم والجرد اليومي وسجل التحويلات',
    defaultCashier: true,
    sensitive: false
  },
  {
    id: 'inventory',
    label: 'قائمة المنتجات والحسابات',
    description: 'عرض المنتجات والخطوط وحسابات أوباي ومصاري وفوري وإنستاباي',
    defaultCashier: true,
    sensitive: false
  },
  {
    id: 'sales',
    label: 'فواتير البيع',
    description: 'إنشاء فواتير بيع من المحل للعملاء ومتابعة سجل المبيعات',
    defaultCashier: true,
    sensitive: false
  },
  {
    id: 'matrix',
    label: 'مراقبة الليمت',
    description: 'متابعة حدود الخطوط الشهرية واليومية (مع ترحيل الرصيد)',
    defaultCashier: true,
    sensitive: false
  },
  {
    id: 'inbound',
    label: 'الوارد والعمولة (له)',
    description: 'حاسبة الوارد والعمولات والورديات وأرشيفها',
    defaultCashier: true,
    sensitive: false
  },
  {
    id: 'suppliers',
    label: 'دليل الموردين',
    description: 'عرض الموردين، صفحة تفاصيل المورد، ويوميات الموردين والشحن',
    defaultCashier: false,
    sensitive: true
  },
  {
    id: 'supplierAccounts',
    label: 'حسابات الموردين',
    description: 'كشوف حسابات الموردين (دائن/مدين) والسدادات والأرشيف',
    defaultCashier: false,
    sensitive: true
  },
  {
    id: 'purchases',
    label: 'سجل المشتريات والمصروفات',
    description: 'فواتير البضاعة بالألوان والقطع، شراء أرصدة (كاش/فوري/إنستاباي)، والمصروفات',
    defaultCashier: false,
    sensitive: true
  },
  {
    id: 'capital',
    label: 'رأس المال والسيولة',
    description: 'الخزنة، صافي رأس المال، وحركات الإيداع والسحب',
    defaultCashier: false,
    sensitive: true
  },
  {
    id: 'reports',
    label: 'التقارير المالية',
    description: 'تقارير الأرباح والرسوم البيانية التفصيلية',
    defaultCashier: false,
    sensitive: true
  },
  {
    id: 'trash',
    label: 'سلة المحذوفات',
    description: 'استرجاع أو إزالة السجلات نهائياً',
    defaultCashier: false,
    sensitive: true
  }
];

export const DATA_VISIBILITY_DEFINITIONS = [
  {
    id: 'viewProfits',
    label: 'عرض صافي الأرباح والعمولات',
    description: 'إظهار أرباح المبيعات والتحويلات وتبويب الأرباح اليومية',
    defaultCashier: false
  },
  {
    id: 'viewCostPrices',
    label: 'عرض أسعار التكلفة والجملة',
    description: 'إظهار سعر شراء الأجهزة والرصيد وهامش الربح في المخزون والتحويل',
    defaultCashier: false
  },
  {
    id: 'viewCapitalTotals',
    label: 'عرض إجماليات رأس المال والخزنة',
    description: 'إظهار إجمالي السيولة والديون وصافي قيمة المحل',
    defaultCashier: false
  },
  {
    id: 'viewPastDays',
    label: 'تصفح سجلات الأيام السابقة',
    description: 'السماح بتغيير التاريخ في اليومية وفتح أرشيف الأيام السابقة',
    defaultCashier: false
  }
];

export const ACTION_PERMISSION_DEFINITIONS = [
  // Operational permissions (default ON for cashier)
  {
    id: 'allowNewTransfer',
    group: 'operational',
    label: 'إجراء تحويل كاش جديد',
    description: 'تنفيذ تحويلات فودافون كاش وإنستاباي من خطوط المحل',
    defaultCashier: true
  },
  {
    id: 'allowProductSale',
    group: 'operational',
    label: 'بيع أجهزة وإكسسوارات',
    description: 'إتمام عمليات البيع من المخزون وإصدار الإيصال',
    defaultCashier: true
  },
  {
    id: 'allowClientPayment',
    group: 'operational',
    label: 'تحصيل وسداد العملاء',
    description: 'استلام مبالغ سداد من العملاء وتقييدها في حساباتهم',
    defaultCashier: true
  },
  {
    id: 'allowAddClient',
    group: 'operational',
    label: 'إضافة عميل أو رقم محفظة جديد',
    description: 'تسجيل عملاء جدد وإضافة أرقام محافظ لهم',
    defaultCashier: true
  },
  {
    id: 'allowInbound',
    group: 'operational',
    label: 'تسجيل الوارد والعمولة',
    description: 'إضافة عمليات الوارد والعمولة في الوردية الحالية',
    defaultCashier: true
  },
  {
    id: 'allowDailyAudit',
    group: 'operational',
    label: 'جرد وإقفال اليومية',
    description: 'تسجيل افتتاح اليومية أو جرد وإقفال الشفت',
    defaultCashier: true
  },
  {
    id: 'allowDailyShifts',
    group: 'operational',
    label: 'فتح وتقفيل يوميات العملاء',
    description: 'بدء يومية عميل جديدة، تقفيل اليومية المفتوحة، وتعديل اسمها',
    defaultCashier: true
  },
  // Sensitive / administrative permissions (default OFF for cashier)
  {
    id: 'allowDelete',
    group: 'sensitive',
    label: 'الحذف وحذف اليوميات وإفراغ المحذوفات',
    description: 'حذف تحويلات، عملاء، محافظ، منتجات، فواتير، أو حذف اليوميات بكامل مبالغها',
    defaultCashier: false
  },
  {
    id: 'allowEdit',
    group: 'sensitive',
    label: 'تعديل السجلات والأسعار والحدود والترتيب',
    description: 'تعديل بيانات العملاء وترتيبهم، ليميت الخطوط، أسعار المنتجات، أو المعاملات السابقة',
    defaultCashier: false
  },
  {
    id: 'allowRerouteRecharge',
    group: 'sensitive',
    label: 'تعديل مسار الشحن والمبالغ',
    description: 'تغيير مصدر/محفظة عملية شحن سابقة أو تعديل مبلغ الشحن بعد التنفيذ',
    defaultCashier: false
  },
  {
    id: 'allowReopenAndMoveShifts',
    group: 'sensitive',
    label: 'إعادة فتح ونقل تواريخ اليوميات',
    description: 'إعادة فتح يومية مغلقة للعميل أو المورد، أو نقل يومية/أرشيف وارد ليوم آخر',
    defaultCashier: false
  },
  {
    id: 'allowPurchasesAndSuppliers',
    group: 'sensitive',
    label: 'المشتريات وشراء الأرصدة والموردين',
    description: 'فواتير البضاعة (بالألوان والقطع)، شراء أرصدة كاش/فوري/إنستاباي، المصروفات، والموردين',
    defaultCashier: false
  },
  {
    id: 'allowManageWalletsAndTreasury',
    group: 'sensitive',
    label: 'إدارة خطوط المحل وحسابات الدفع والخزنة',
    description: 'إضافة/تعديل خطوط المحل، إنستاباي، وأوباي/مصاري/فوري، أو تعديل الخزنة ورأس المال',
    defaultCashier: false
  },
  {
    id: 'allowBackupAndCloud',
    group: 'sensitive',
    label: 'النسخ الاحتياطي وإدارة البيانات',
    description: 'تصدير/استيراد النسخة الاحتياطية، مسح البيانات، أو المزامنة اليدوية',
    defaultCashier: false
  }
];

export const PERMISSION_PRESETS = {
  strict: {
    id: 'strict',
    label: 'قفل مشدّد للموظف (افتراضي)',
    description: 'يسمح بعمل الموظف اليومي ويقفل الأرباح والتكلفة ورأس المال والتقارير والمشتريات والحذف والتعديل والنسخ الاحتياطي.',
    tabs: {
      clients: true,
      accounts: true,
      daily: true,
      inventory: true,
      sales: true,
      matrix: true,
      inbound: true,
      suppliers: false,
      supplierAccounts: false,
      purchases: false,
      capital: false,
      reports: false,
      trash: false
    },
    rules: {
      viewProfits: false,
      viewCostPrices: false,
      viewCapitalTotals: false,
      viewPastDays: false,
      allowNewTransfer: true,
      allowProductSale: true,
      allowClientPayment: true,
      allowAddClient: true,
      allowInbound: true,
      allowDailyAudit: true,
      allowDailyShifts: true,
      allowDelete: false,
      allowEdit: false,
      allowRerouteRecharge: false,
      allowReopenAndMoveShifts: false,
      allowPurchasesAndSuppliers: false,
      allowManageWalletsAndTreasury: false,
      allowBackupAndCloud: false
    }
  },
  standard: {
    id: 'standard',
    label: 'صلاحيات موسّعة للموظف',
    description: 'يفتح الموردين وتصفح الأيام السابقة والتعديل البسيط مع إبقاء الأرباح والتكلفة ورأس المال والحذف وتعديل المسار ونقل اليوميات مقفولين.',
    tabs: {
      clients: true,
      accounts: true,
      daily: true,
      inventory: true,
      sales: true,
      matrix: true,
      inbound: true,
      suppliers: true,
      supplierAccounts: false,
      purchases: false,
      capital: false,
      reports: false,
      trash: false
    },
    rules: {
      viewProfits: false,
      viewCostPrices: false,
      viewCapitalTotals: false,
      viewPastDays: true,
      allowNewTransfer: true,
      allowProductSale: true,
      allowClientPayment: true,
      allowAddClient: true,
      allowInbound: true,
      allowDailyAudit: true,
      allowDailyShifts: true,
      allowDelete: false,
      allowEdit: true,
      allowRerouteRecharge: false,
      allowReopenAndMoveShifts: false,
      allowPurchasesAndSuppliers: false,
      allowManageWalletsAndTreasury: false,
      allowBackupAndCloud: false
    }
  }
};

export const DEFAULT_SECURITY_CONFIG = {
  ownerPinHash: '',
  autoLockMinutes: 0, // 0 = disabled, or 5, 10, 15, 30
  cashierTabs: { ...PERMISSION_PRESETS.strict.tabs },
  cashierRules: { ...PERMISSION_PRESETS.strict.rules },
  cashiers: []
};

/**
 * Pure-JS SHA-256 implementation so PIN hashing works reliably in every environment
 * (HTTPS, localhost, LAN HTTP 192.168.x.x where crypto.subtle is unavailable, and Vitest).
 */
export function sha256Hex(input) {
  const str = unescape(encodeURIComponent(String(input ?? '')));
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ];

  const words = [];
  for (let i = 0; i < str.length; i += 1) {
    words[i >> 2] |= (str.charCodeAt(i) & 0xff) << (24 - (i % 4) * 8);
  }
  const bitLen = str.length * 8;
  words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
  words[(((bitLen + 64) >> 9) << 4) + 15] = bitLen;

  const W = new Array(64);
  for (let i = 0; i < words.length; i += 16) {
    let a = H[0], b = H[1], c = H[2], d = H[3];
    let e = H[4], f = H[5], g = H[6], h = H[7];

    for (let t = 0; t < 64; t += 1) {
      if (t < 16) {
        W[t] = words[i + t] | 0;
      } else {
        const s0 = ((W[t - 15] >>> 7) | (W[t - 15] << 25)) ^ ((W[t - 15] >>> 18) | (W[t - 15] << 14)) ^ (W[t - 15] >>> 3);
        const s1 = ((W[t - 2] >>> 17) | (W[t - 2] << 15)) ^ ((W[t - 2] >>> 19) | (W[t - 2] << 13)) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ ((~e) & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;

      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }

    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

export function hashPin(pin) {
  const clean = String(pin ?? '').trim();
  if (!clean) return '';
  return sha256Hex(`elaasar-cash-pin-v1:${clean}`);
}

export function verifyPinHash(pin, expectedHash) {
  if (!expectedHash) return false;
  return hashPin(pin) === expectedHash;
}

export function sanitizeSecurityConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};

  const cashierTabs = {};
  TAB_PERMISSION_DEFINITIONS.forEach((t) => {
    cashierTabs[t.id] = src.cashierTabs?.[t.id] !== undefined
      ? Boolean(src.cashierTabs[t.id])
      : Boolean(t.defaultCashier);
  });

  const cashierRules = {};
  [...DATA_VISIBILITY_DEFINITIONS, ...ACTION_PERMISSION_DEFINITIONS].forEach((r) => {
    cashierRules[r.id] = src.cashierRules?.[r.id] !== undefined
      ? Boolean(src.cashierRules[r.id])
      : Boolean(r.defaultCashier);
  });

  const cashiers = Array.isArray(src.cashiers)
    ? src.cashiers
        .filter((c) => c && typeof c === 'object' && String(c.name || '').trim())
        .map((c, idx) => {
          const cleanName = String(c.name).trim().slice(0, 60);
          return {
            id: String(c.id || `cashier-${idx + 1}`),
            name: cleanName === 'كاشير المحل' ? 'موظف المحل' : cleanName,
            pinHash: typeof c.pinHash === 'string' ? c.pinHash : ''
          };
        })
    : [];

  const allowedAutoLock = [0, 5, 10, 15, 30];
  const parsedAutoLock = Number(src.autoLockMinutes) || 0;

  return {
    ownerPinHash: typeof src.ownerPinHash === 'string' ? src.ownerPinHash : '',
    autoLockMinutes: allowedAutoLock.includes(parsedAutoLock) ? parsedAutoLock : 0,
    cashierTabs,
    cashierRules,
    cashiers
  };
}

export function canAccessTab(tabId, isCashierMode, securityConfig) {
  if (!isCashierMode) return true;
  if (tabId === 'permissions') return false;
  const cfg = sanitizeSecurityConfig(securityConfig);
  if (tabId === 'clientDetails') return Boolean(cfg.cashierTabs.clients);
  if (tabId === 'supplierDetails') return Boolean(cfg.cashierTabs.suppliers);
  return Boolean(cfg.cashierTabs[tabId]);
}

export function canPerformRule(ruleId, isCashierMode, securityConfig) {
  if (!isCashierMode) return true;
  const cfg = sanitizeSecurityConfig(securityConfig);
  return Boolean(cfg.cashierRules[ruleId]);
}

export function getFirstAllowedTab(isCashierMode, securityConfig) {
  if (!isCashierMode) return 'clients';
  const cfg = sanitizeSecurityConfig(securityConfig);
  const first = TAB_PERMISSION_DEFINITIONS.find((t) => cfg.cashierTabs[t.id]);
  return first ? first.id : 'clients';
}

export function getRuleLabel(ruleId) {
  const found = [...DATA_VISIBILITY_DEFINITIONS, ...ACTION_PERMISSION_DEFINITIONS].find(
    (item) => item.id === ruleId
  );
  return found?.label || 'هذه العملية';
}

export function findCashierByPin(pin, cashiers = []) {
  const clean = String(pin ?? '').trim();
  if (!clean) return null;
  const targetHash = hashPin(clean);
  if (!targetHash) return null;
  return (cashiers || []).find((c) => c?.pinHash && c.pinHash === targetHash) || null;
}

export function validateEmployeePin(pin, cashiers = [], ownerPinHash = '', excludeCashierId = null) {
  const clean = String(pin ?? '').trim();
  if (clean.length < 4 || clean.length > 8) {
    return { ok: false, error: 'يجب أن يتكون رمز الموظف (PIN) من 4 إلى 8 أرقام' };
  }
  const candidateHash = hashPin(clean);
  if (ownerPinHash && candidateHash === ownerPinHash) {
    return { ok: false, error: 'رمز الموظف يجب أن يختلف عن الرمز السري للمدير' };
  }
  const duplicate = (cashiers || []).find(
    (c) => c.id !== excludeCashierId && c.pinHash && c.pinHash === candidateHash
  );
  if (duplicate) {
    return { ok: false, error: `هذا الرمز مستخدم بالفعل للموظف "${duplicate.name}"، اختر رمزاً مختلفاً` };
  }
  return { ok: true, pinHash: candidateHash };
}

/**
 * Authenticates the post-login Role Gate page for either the shop Manager ('owner')
 * or an Employee ('employee') with per-employee PIN support.
 */
export function authenticateRoleGate({
  role = 'owner',
  pin = '',
  confirmPin = '',
  cashierId = 'auto',
  allowSkipInitialOwnerSetup = false,
  securityConfig
}) {
  const cfg = sanitizeSecurityConfig(securityConfig);
  const cleanPin = String(pin ?? '').trim();
  const cleanConfirm = String(confirmPin ?? '').trim();

  if (role === 'owner') {
    if (cfg.ownerPinHash) {
      if (!cleanPin) {
        return { ok: false, error: 'يرجى إدخال الرمز السري للمدير (PIN)' };
      }
      if (!verifyPinHash(cleanPin, cfg.ownerPinHash)) {
        return { ok: false, error: 'الرمز السري للمدير غير صحيح، حاول مرة أخرى' };
      }
      return { ok: true, isCashierMode: false, setupOwnerPinHash: null };
    }

    if (allowSkipInitialOwnerSetup && !cleanPin) {
      return { ok: true, isCashierMode: false, setupOwnerPinHash: null };
    }

    if (cleanPin.length < 4 || cleanPin.length > 8) {
      return { ok: false, error: 'يجب أن يتكون الرمز السري للمدير من 4 إلى 8 أرقام' };
    }
    if (cleanPin !== cleanConfirm) {
      return { ok: false, error: 'الرمز السري وتأكيده غير متطابقين' };
    }
    const newHash = hashPin(cleanPin);
    const conflictEmp = cfg.cashiers.find((c) => c.pinHash && c.pinHash === newHash);
    if (conflictEmp) {
      return { ok: false, error: `هذا الرمز مستخدم للموظف "${conflictEmp.name}"، اختر رمزاً مختلفاً للمدير` };
    }
    return { ok: true, isCashierMode: false, setupOwnerPinHash: newHash };
  }

  if (!cfg.ownerPinHash) {
    return {
      ok: false,
      error: 'يجب على المدير تعيين رمز أمان المدير (PIN) أولاً من تبويب (أنا المدير) لتأمين وضع الموظف'
    };
  }

  if (cfg.cashiers.length === 0) {
    return {
      ok: false,
      error: 'لم يضف المدير أي موظف بعد — يجب على المدير إضافة موظف وتعيين رمز PIN له أولاً'
    };
  }

  if (!cashierId || cashierId === 'auto') {
    if (!cleanPin) {
      return { ok: false, error: 'أدخل رمز الموظف (PIN) الخاص بك أو اختر اسمك من القائمة' };
    }
    const matched = findCashierByPin(cleanPin, cfg.cashiers);
    if (!matched) {
      return { ok: false, error: 'رمز الموظف (PIN) غير صحيح، تأكد من الرمز أو اختر اسمك' };
    }
    return { ok: true, isCashierMode: true, cashier: matched };
  }

  const chosen = cfg.cashiers.find((c) => c.id === cashierId);
  if (!chosen) {
    return { ok: false, error: 'الموظف المحدد غير موجود' };
  }
  if (chosen.pinHash) {
    if (!cleanPin) {
      return { ok: false, error: `يرجى إدخال رمز PIN الخاص بالموظف "${chosen.name}"` };
    }
    if (!verifyPinHash(cleanPin, chosen.pinHash)) {
      return { ok: false, error: `الرمز السري للموظف "${chosen.name}" غير صحيح` };
    }
  }
  return { ok: true, isCashierMode: true, cashier: chosen };
}

/**
 * Only show the post-login Role Gate page when the Manager has configured
 * an Owner PIN; before any PIN is created, the Manager enters the app directly.
 */
export function shouldRequireRoleGate({ securityConfig, isRoleVerified }) {
  const hasOwnerPin = Boolean(securityConfig?.ownerPinHash);
  if (!hasOwnerPin) return false;
  return !isRoleVerified;
}
