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
