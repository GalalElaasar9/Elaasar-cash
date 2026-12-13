import { useState, useEffect, useRef, useCallback } from 'react';
import {
  getPersistedNavValue,
  setPersistedNavValue,
  removePersistedNavValue
} from '../utils/storage';

/**
 * Builds the scoped localStorage key for an entity's UI filter (shift/day).
 */
export function buildEntityFilterStorageKey(storagePrefix, entityId) {
  if (!storagePrefix || !entityId) return '';
  return `${storagePrefix}${entityId}`;
}

/**
 * Resolves the initial filter value for an entity from persisted navigation state,
 * falling back to `defaultValueOrResolver` when nothing was saved yet.
 * When `persistOnlyWhenScoped` is true, values are stored scoped to `scopeId` and cleared
 * once `scopeId` is null/empty (e.g. when all shifts are closed).
 */
export function resolveInitialEntityFilterValue(
  storageKey,
  defaultValueOrResolver,
  { scopeId = null, persistOnlyWhenScoped = false } = {}
) {
  const fallback =
    typeof defaultValueOrResolver === 'function' ? defaultValueOrResolver() : defaultValueOrResolver;
  if (!storageKey) return fallback;

  if (persistOnlyWhenScoped) {
    if (!scopeId) {
      removePersistedNavValue(storageKey);
      return fallback;
    }
    const raw = getPersistedNavValue(storageKey, '');
    const prefix = `${scopeId}::`;
    if (raw && raw.startsWith(prefix)) {
      return raw.slice(prefix.length);
    }
    return fallback;
  }

  return getPersistedNavValue(storageKey, fallback);
}

/**
 * Persists an entity-scoped UI filter (such as selected shift or business day) across
 * route/tab navigation and remounts, while restoring each entity's own saved selection
 * when `entityId` switches.
 */
export function usePersistedEntityFilter(
  storagePrefix,
  entityId,
  defaultValueOrResolver,
  { scopeId = null, persistOnlyWhenScoped = false } = {}
) {
  const storageKey = buildEntityFilterStorageKey(storagePrefix, entityId);
  const defaultResolverRef = useRef(defaultValueOrResolver);
  defaultResolverRef.current = defaultValueOrResolver;
  const scopeIdRef = useRef(scopeId);
  scopeIdRef.current = scopeId;
  const persistOnlyWhenScopedRef = useRef(persistOnlyWhenScoped);
  persistOnlyWhenScopedRef.current = persistOnlyWhenScoped;

  const [value, setValueState] = useState(() =>
    resolveInitialEntityFilterValue(storageKey, defaultValueOrResolver, {
      scopeId,
      persistOnlyWhenScoped
    })
  );
  const prevStorageKeyRef = useRef(storageKey);

  useEffect(() => {
    if (storageKey !== prevStorageKeyRef.current) {
      prevStorageKeyRef.current = storageKey;
      setValueState(
        resolveInitialEntityFilterValue(storageKey, defaultResolverRef.current, {
          scopeId: scopeIdRef.current,
          persistOnlyWhenScoped: persistOnlyWhenScopedRef.current
        })
      );
    }
  }, [storageKey]);

  useEffect(() => {
    if (persistOnlyWhenScoped && !scopeId && storageKey) {
      removePersistedNavValue(storageKey);
    }
  }, [persistOnlyWhenScoped, scopeId, storageKey]);

  const setPersistedValue = useCallback(
    (nextOrUpdater) => {
      setValueState((prev) => {
        const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
        if (storageKey) {
          if (persistOnlyWhenScopedRef.current) {
            if (scopeIdRef.current) {
              setPersistedNavValue(storageKey, `${scopeIdRef.current}::${next}`);
            } else {
              removePersistedNavValue(storageKey);
            }
          } else {
            setPersistedNavValue(storageKey, next);
          }
        }
        return next;
      });
    },
    [storageKey]
  );

  return [value, setPersistedValue];
}
