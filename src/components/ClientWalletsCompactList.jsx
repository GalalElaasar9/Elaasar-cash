import React, { useState, useMemo } from 'react';
import { Popover } from '../design-system';
import { formatCurrency, formatPhone, convertArabicDigits } from '../utils/formatters';
import { Smartphone, ArrowDownToLine, ChevronDown, Search } from 'lucide-react';

function WalletRow({ wallet, client, onQuickRecharge }) {
  const carrierLabel = wallet?.carrier?.shortName || wallet?.carrier?.name || '';
  return (
    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/80 text-xs">
      <div className="flex items-center gap-1.5 min-w-0">
        <Smartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <span
          className="font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap"
          dir="ltr"
        >
          {formatPhone(wallet.phoneNumber)}
        </span>
        {carrierLabel && (
          <span
            className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200/75 dark:bg-slate-700 text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
            title={wallet?.carrier?.name || carrierLabel}
          >
            {carrierLabel}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <span className="font-mono font-black text-slate-900 dark:text-white whitespace-nowrap" dir="ltr">
          {formatCurrency(wallet.amount)}
        </span>
        {onQuickRecharge && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickRecharge(client, wallet);
            }}
            className="btn-interactive p-1 rounded-md text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 shrink-0"
            title="شحن رصيد إضافي لهذا الرقم"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Compact responsive wallets list for ClientAccountsView (mobile cards & desktop table).
 * Keeps phone numbers on a single line and collapses >3 wallets into a searchable max-h Popover
 * so rows stay tidy even when a client owns dozens of lines.
 */
export default function ClientWalletsCompactList({
  client,
  wallets = [],
  onQuickRecharge,
  maxInline = 3
}) {
  const [walletSearch, setWalletSearch] = useState('');

  const safeWallets = Array.isArray(wallets) ? wallets.filter(Boolean) : [];
  const filteredPopoverWallets = useMemo(() => {
    const rawQ = convertArabicDigits(walletSearch).trim().toLowerCase();
    if (!rawQ) return safeWallets;
    const digitQ = rawQ.replace(/\D/g, '');
    return safeWallets.filter((w) => {
      const phone = convertArabicDigits(w.phoneNumber || '').toLowerCase();
      const label = (w.label || '').toLowerCase();
      const carrier = (w.carrier?.name || '').toLowerCase();
      if (phone.includes(rawQ) || label.includes(rawQ) || carrier.includes(rawQ)) return true;
      return Boolean(digitQ && phone.replace(/\D/g, '').includes(digitQ));
    });
  }, [safeWallets, walletSearch]);

  if (safeWallets.length === 0) {
    return (
      <span className="text-[11px] font-bold text-slate-400">
        لا توجد أرقام مسجلة
      </span>
    );
  }

  const hasOverflow = safeWallets.length > maxInline;
  const visibleInline = hasOverflow ? safeWallets.slice(0, maxInline - 1) : safeWallets;
  const hiddenCount = safeWallets.length - visibleInline.length;

  return (
    <div className="space-y-1.5">
      {visibleInline.map((w) => (
        <WalletRow
          key={w.id}
          wallet={w}
          client={client}
          onQuickRecharge={onQuickRecharge}
        />
      ))}

      {hasOverflow && (
        <Popover
          variant="menu"
          size="md"
          placement="bottom-start"
          className="p-2 w-80 max-w-[calc(100vw-2rem)]"
          trigger={({ triggerProps, isOpen }) => (
            <button
              type="button"
              {...triggerProps}
              onClick={(e) => {
                e.stopPropagation();
                setWalletSearch('');
                triggerProps.onClick?.(e);
              }}
              className="btn-interactive w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70 text-[11px] font-black transition-colors"
            >
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>+{hiddenCount} أرقام أخرى (عرض كل {safeWallets.length} رقم)</span>
              </span>
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        >
          {() => (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100 dark:border-slate-800 text-[11px] font-black text-slate-600 dark:text-slate-300">
                <span className="truncate">أرقام {client?.name || 'العميل'}</span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                  {safeWallets.length}
                </span>
              </div>

              {safeWallets.length > 3 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={walletSearch}
                    onChange={(e) => setWalletSearch(e.target.value)}
                    placeholder="ابحث برقم الهاتف أو الشبكة..."
                    autoFocus
                    className="w-full pr-8 pl-2.5 py-1.5 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              )}

              <div className="max-h-64 overflow-y-auto overscroll-contain space-y-1.5 pr-0.5">
                {filteredPopoverWallets.length === 0 ? (
                  <div className="py-4 text-center text-[11px] font-bold text-slate-400">
                    لا توجد أرقام مطابقة للبحث
                  </div>
                ) : (
                  filteredPopoverWallets.map((w) => (
                    <WalletRow
                      key={w.id}
                      wallet={w}
                      client={client}
                      onQuickRecharge={onQuickRecharge}
                    />
                  ))
                )}
              </div>
            </div>
          )}
        </Popover>
      )}
    </div>
  );
}
