import React from 'react';
import { formatCurrency } from '../utils/formatters';
import { INSTANT_PROVIDERS } from '../utils/instantBalance';
import { Zap } from 'lucide-react';

const PROVIDERS = [
  { key: 'fawry', label: 'فوري', activeClass: 'bg-amber-600 text-white border-amber-600 shadow-sm' },
  { key: 'obay', label: 'أوباي', activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm' },
  { key: 'masary', label: 'مصاري', activeClass: 'bg-blue-600 text-white border-blue-600 shadow-sm' }
];

export function isInstantMethodKey(methodKey) {
  return ['fawry', 'obay', 'masary'].includes(methodKey);
}

export function getMasterAccountsForProvider(accounts = [], providerKey) {
  return (accounts || []).filter(
    acc => acc.provider === providerKey && acc.numberType === 'master'
  );
}

export default function InstantMasterPicker({
  paymentMethod,
  onSelectMethod,
  selectedAccountId,
  onSelectAccountId,
  accounts = [],
  selectLabel,
  showMasterSelect = true,
  showBalances = true,
}) {
  const isInstantActive = isInstantMethodKey(paymentMethod);
  const masterAccounts = isInstantActive ? getMasterAccountsForProvider(accounts, paymentMethod) : [];
  const selectedAcc = isInstantActive
    ? (masterAccounts.find(acc => acc.id === selectedAccountId) || masterAccounts[0] || null)
    : null;
  const providerLabel = isInstantActive ? (INSTANT_PROVIDERS[paymentMethod]?.label || paymentMethod) : '';

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {PROVIDERS.map(({ key, label, activeClass }) => {
          const active = paymentMethod === key;
          const providerBal = getMasterAccountsForProvider(accounts, key)
            .reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0);
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                const firstMaster = getMasterAccountsForProvider(accounts, key)[0];
                onSelectMethod(key, firstMaster?.id || '');
              }}
              className={`p-2 rounded-xl text-xs font-bold border flex flex-col items-center justify-center gap-1 transition-all ${
                active
                  ? activeClass
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center gap-1">
                <Zap className="w-3.5 h-3.5" />
                <span>{label}</span>
              </div>
              {showBalances && (
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 rounded-full ${
                    active ? 'bg-black/20 text-white' : 'text-slate-500 bg-slate-100 dark:bg-slate-800'
                  }`}
                >
                  {formatCurrency(providerBal)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {showMasterSelect && isInstantActive && (
        <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-emerald-600" />
              <span>{selectLabel || `رقم ${providerLabel} الماستر المستلم:`}</span>
            </label>
            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              {masterAccounts.length} ماستر
            </span>
          </div>
          <select
            value={selectedAcc?.id || ''}
            onChange={(e) => onSelectAccountId(e.target.value)}
            className="w-full px-3 py-2 text-xs font-bold font-mono bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
          >
            {masterAccounts.length === 0 ? (
              <option value="">-- لا توجد أرقام ماستر مسجلة لـ {providerLabel} --</option>
            ) : (
              masterAccounts.map(acc => (
                <option key={acc.id} value={acc.id}>
                  {acc.label?.trim() ? `${acc.label} ` : ''}{acc.phoneNumber} (ماستر) — رصيد: {formatCurrency(acc.balance || 0)}
                </option>
              ))
            )}
          </select>
        </div>
      )}
    </div>
  );
}
