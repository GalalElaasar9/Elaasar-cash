import { calculateMultiplierCommission } from './formatters.js';

export const DEFAULT_INSTANT_PURCHASE_COMMISSION_FACTOR = '0.999';

export const INSTANT_PROVIDERS = {
  fawry: {
    id: 'fawry',
    label: 'فوري',
    types: ['master', 'retail_machine']
  },
  masary: {
    id: 'masary',
    label: 'مصاري',
    types: ['master', 'retail_machine']
  },
  obay: {
    id: 'obay',
    label: 'أوباي',
    types: ['collector', 'master', 'retail_machine']
  }
};

export const INSTANT_NUMBER_TYPES = {
  master: 'ماستر',
  retail_machine: 'مكنة تجزئة',
  collector: 'كورلكتور'
};

export const INSTANT_PROVIDER_ORDER = ['fawry', 'masary', 'obay'];

export function getInstantProvider(providerId) {
  return INSTANT_PROVIDERS[providerId] || null;
}

export function getInstantTypeLabel(typeId) {
  return INSTANT_NUMBER_TYPES[typeId] || typeId || '—';
}

export function getInstantProviderTypes(providerId) {
  return INSTANT_PROVIDERS[providerId]?.types || [];
}

export function isValidInstantType(providerId, typeId) {
  return getInstantProviderTypes(providerId).includes(typeId);
}

export function getDefaultInstantType(providerId) {
  return getInstantProviderTypes(providerId)[0] || 'master';
}

export function formatInstantAccountLabel(account) {
  if (!account) return '';
  const provider = getInstantProvider(account.provider)?.label || account.provider;
  const type = getInstantTypeLabel(account.numberType);
  const name = account.label?.trim();
  if (name) return `${name} — ${provider} (${type})`;
  return `${provider} • ${type}`;
}

/**
 * Computes invoice cost & spread for purchasing Opay / Masary / Fawry instant balance
 * using the unified multiplier commission (default ×0.999 deduct mode, user-editable).
 */
export function calculateInstantLiquidityCost(
  purchasedAmount = 0,
  commissionMode = 'deduct',
  commissionFactor = DEFAULT_INSTANT_PURCHASE_COMMISSION_FACTOR
) {
  const receivedBalance = Math.max(0, Number(purchasedAmount) || 0);
  const calc = calculateMultiplierCommission(receivedBalance, commissionMode, commissionFactor);
  const totalCost = Number((Number(calc.finalAmount) || 0).toFixed(2));
  const commissionAmount = Number((Number(calc.commissionAmount) || 0).toFixed(2));
  const costRatePerUnit = receivedBalance > 0 ? Number((totalCost / receivedBalance).toFixed(6)) : 1;
  const spreadProfit = Number((receivedBalance - totalCost).toFixed(2));

  return {
    receivedBalance,
    totalCost,
    commissionAmount,
    effectiveMode: calc.effectiveMode,
    factorNum: calc.factorNum,
    isValid: calc.isValid,
    costRatePerUnit,
    spreadProfit
  };
}

/**
 * Returns total spendable liquidity on an instant balance account
 * (for Fawry lines: main `balance` + `cardAirBalance`).
 */
export function getInstantAccountTotalBalance(account) {
  if (!account) return 0;
  const main = Math.max(0, Number(account.balance) || 0);
  const cardAir = account.provider === 'fawry' ? Math.max(0, Number(account.cardAirBalance) || 0) : 0;
  return Number((main + cardAir).toFixed(2));
}

/**
 * Transfers balance from main (`balance`) to card/air (`cardAirBalance`) on the same Fawry Master line.
 * Restricted strictly to `provider === 'fawry'` and `numberType === 'master'`.
 */
export function transferFawryMainToCardAirBalance(account, amount) {
  if (!account || account.provider !== 'fawry') {
    return { ok: false, error: 'التحويل بين الرصيد الأساسي ورصيد الكارت والهوا متاح لخطوط فوري فقط' };
  }
  if (account.numberType !== 'master') {
    return { ok: false, error: 'التحويل من الرصيد الأساسي إلى رصيد كارت وهوا متاح للنوع الماستر فقط' };
  }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    return { ok: false, error: 'يرجى إدخال مبلغ تحويل صحيح أكبر من صفر' };
  }
  const mainBal = Math.max(0, Number(account.balance) || 0);
  if (amt > mainBal) {
    return { ok: false, error: 'المبلغ المطلوب تحويله أكبر من الرصيد الأساسي المتاح على الخط' };
  }
  const cardAirBal = Math.max(0, Number(account.cardAirBalance) || 0);
  const curCostBal =
    account.costBalance !== undefined && account.costBalance !== null
      ? Math.max(0, Number(account.costBalance) || 0)
      : mainBal;
  const rate =
    mainBal > 0
      ? curCostBal / mainBal
      : (Number(account.lastCostRate) > 0 ? Number(account.lastCostRate) : 1);
  const movedCost = Number((amt * rate).toFixed(2));
  const nextMain = Number((mainBal - amt).toFixed(2));
  const nextCardAir = Number((cardAirBal + amt).toFixed(2));
  const nextCostBal = nextMain <= 0 ? 0 : Math.max(0, Number((curCostBal - movedCost).toFixed(2)));
  const nextRate = nextMain > 0 ? Number((nextCostBal / nextMain).toFixed(6)) : rate;

  return {
    ok: true,
    amount: amt,
    nextMain,
    nextCardAir,
    account: {
      ...account,
      balance: nextMain,
      cardAirBalance: nextCardAir,
      costBalance: nextCostBal,
      lastCostRate: nextRate,
      hasTrackedCostBasis: Math.abs(nextRate - 1) > 0.00001
    }
  };
}

/**
 * Heals existing persisted Fawry accounts whose `costBalance` remained un-debited after
 * a legacy `transferFawryMainToCardAirBalance` moved funds from `balance` into `cardAirBalance`.
 */
export function healInstantBalanceAccountsCostBasis(accounts = []) {
  if (!Array.isArray(accounts)) return [];
  return accounts.map((acc) => {
    if (!acc || acc.provider !== 'fawry') return acc;
    const mainBal = Math.max(0, Number(acc.balance) || 0);
    const cardAirBal = Math.max(0, Number(acc.cardAirBalance) || 0);
    if (mainBal <= 0 || cardAirBal <= 0) return acc;
    if (acc.costBalance === undefined || acc.costBalance === null) return acc;

    const curCostBal = Math.max(0, Number(acc.costBalance) || 0);
    const expectedRate = Number(acc.lastCostRate) > 0 ? Number(acc.lastCostRate) : 1;
    if (
      curCostBal > mainBal * expectedRate + 1 &&
      Math.abs(curCostBal - (mainBal + cardAirBal) * expectedRate) <= 1.5
    ) {
      return {
        ...acc,
        costBalance: Number((mainBal * expectedRate).toFixed(2)),
        lastCostRate: expectedRate,
        hasTrackedCostBasis: Math.abs(expectedRate - 1) > 0.00001
      };
    }
    return acc;
  });
}

/**
 * Applies a purchased instant balance top-up to an account record, maintaining proportional cost basis.
 */
export function creditInstantAccountBalance(account, receivedBalance = 0, purchaseCost = 0, balanceTarget = 'main') {
  if (!account) return account;
  const creditAmt = Math.max(0, Number(receivedBalance) || 0);
  const costAmt = Math.max(0, Number(purchaseCost) || 0);
  const isCardAir = balanceTarget === 'card_air' && account.provider === 'fawry';
  if (isCardAir) {
    const prevCardAir = Math.max(0, Number(account.cardAirBalance) || 0);
    return {
      ...account,
      cardAirBalance: Number((prevCardAir + creditAmt).toFixed(2))
    };
  }
  const prevBal = Math.max(0, Number(account.balance) || 0);
  const prevCostBal =
    account.costBalance !== undefined && account.costBalance !== null
      ? Math.max(0, Number(account.costBalance) || 0)
      : prevBal;
  const nextBal = Number((prevBal + creditAmt).toFixed(2));
  const nextCostBal = Number((prevCostBal + costAmt).toFixed(2));
  const nextRate = nextBal > 0 ? Number((nextCostBal / nextBal).toFixed(6)) : 1;

  return {
    ...account,
    balance: nextBal,
    costBalance: nextCostBal,
    lastCostRate: nextRate,
    hasTrackedCostBasis: Math.abs(nextRate - 1) > 0.00001
  };
}

/**
 * Reverses a previously credited instant balance purchase (used on purchase / shift deletion).
 */
export function rollbackInstantAccountPurchase(account, receivedBalance = 0, purchaseCost = 0, balanceTarget = 'main') {
  if (!account) return account;
  const creditAmt = Math.max(0, Number(receivedBalance) || 0);
  const costAmt = Math.max(0, Number(purchaseCost) || 0);
  const isCardAir = balanceTarget === 'card_air' && account.provider === 'fawry';
  if (isCardAir) {
    const prevCardAir = Math.max(0, Number(account.cardAirBalance) || 0);
    return {
      ...account,
      cardAirBalance: Math.max(0, Number((prevCardAir - creditAmt).toFixed(2)))
    };
  }
  const prevBal = Math.max(0, Number(account.balance) || 0);
  const prevCostBal =
    account.costBalance !== undefined && account.costBalance !== null
      ? Math.max(0, Number(account.costBalance) || 0)
      : prevBal;
  const nextBal = Math.max(0, Number((prevBal - creditAmt).toFixed(2)));
  const nextCostBal =
    nextBal <= 0 ? 0 : Math.max(0, Number((prevCostBal - costAmt).toFixed(2)));

  return {
    ...account,
    balance: nextBal,
    costBalance: nextCostBal,
    lastCostRate: nextBal > 0 ? Number((nextCostBal / nextBal).toFixed(6)) : (account.lastCostRate || 1)
  };
}

export const calculateBalancePurchaseCost = calculateInstantLiquidityCost;
export const creditInstapayAccountBalance = creditInstantAccountBalance;
export const rollbackInstapayAccountPurchase = rollbackInstantAccountPurchase;

/**
 * Debits `amount` from an account (e.g. InstaPay or Shop Wallet) and reduces proportional `costBalance`
 * while preserving the weighted cost rate on remaining liquidity.
 */
export function debitAccountWithCostBasis(account, amount = 0, explicitCostBasis = null) {
  if (!account) return account;
  const debitAmt = Math.max(0, Number(amount) || 0);
  if (debitAmt <= 0) return account;
  const curBal = Math.max(0, Number(account.balance) || 0);
  const curCostBal =
    account.costBalance !== undefined && account.costBalance !== null
      ? Math.max(0, Number(account.costBalance) || 0)
      : curBal;
  const rate = curBal > 0 ? curCostBal / curBal : (Number(account.lastCostRate) > 0 ? Number(account.lastCostRate) : 1);
  const costBasis =
    explicitCostBasis !== null && explicitCostBasis !== undefined
      ? Math.max(0, Number(explicitCostBasis) || 0)
      : Number((debitAmt * rate).toFixed(2));
  const nextBal = Math.max(0, Number((curBal - debitAmt).toFixed(2)));
  const nextCostBal = nextBal <= 0 ? 0 : Math.max(0, Number((curCostBal - costBasis).toFixed(2)));

  return {
    ...account,
    balance: nextBal,
    costBalance: nextCostBal,
    lastCostRate: nextBal > 0 ? Number((nextCostBal / nextBal).toFixed(6)) : (Number(account.lastCostRate) || 1)
  };
}

/**
 * Restores `amount` and its `costBasis` back onto an account (used on transaction deletion / reversal).
 */
export function restoreAccountWithCostBasis(account, amount = 0, explicitCostBasis = null, fallbackRate = 1) {
  if (!account) return account;
  const restoreAmt = Math.max(0, Number(amount) || 0);
  if (restoreAmt <= 0) return account;
  const curBal = Math.max(0, Number(account.balance) || 0);
  const curCostBal =
    account.costBalance !== undefined && account.costBalance !== null
      ? Math.max(0, Number(account.costBalance) || 0)
      : curBal;
  const revertRate =
    Number(fallbackRate) > 0
      ? Number(fallbackRate)
      : (curBal > 0 ? curCostBal / curBal : (Number(account.lastCostRate) > 0 ? Number(account.lastCostRate) : 1));
  const restoreCost =
    explicitCostBasis !== null && explicitCostBasis !== undefined
      ? Math.max(0, Number(explicitCostBasis) || 0)
      : Number((restoreAmt * revertRate).toFixed(2));
  const nextBal = Number((curBal + restoreAmt).toFixed(2));
  const nextCostBal = nextBal <= 0 ? 0 : Number((curCostBal + restoreCost).toFixed(2));

  return {
    ...account,
    balance: nextBal,
    costBalance: nextCostBal,
    lastCostRate: nextBal > 0 ? Number((nextCostBal / nextBal).toFixed(6)) : (Number(account.lastCostRate) || 1)
  };
}
