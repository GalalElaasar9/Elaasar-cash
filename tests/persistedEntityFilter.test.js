import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getPersistedNavValue, setPersistedNavValue } from '../src/utils/storage.js';
import {
  buildEntityFilterStorageKey,
  resolveInitialEntityFilterValue
} from '../src/hooks/usePersistedEntityFilter.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    clear() {
      map.clear();
    }
  };
}

describe('Entity shift & day filter persistence across navigation', () => {
  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
  });

  it('builds entity-scoped storage keys and returns empty string if entityId is missing', () => {
    expect(buildEntityFilterStorageKey('elaasar_client_shift_filter_', 'client-1')).toBe(
      'elaasar_client_shift_filter_client-1'
    );
    expect(buildEntityFilterStorageKey('elaasar_client_shift_filter_', '')).toBe('');
    expect(buildEntityFilterStorageKey('elaasar_client_shift_filter_', null)).toBe('');
  });

  it('defaults to the currently open shift across navigation and resets to all once all shifts close', () => {
    const key = buildEntityFilterStorageKey('elaasar_client_shift_filter_', 'client-abc');

    // Open shift active -> defaults directly to the open shift even before user clicks dropdown
    expect(
      resolveInitialEntityFilterValue(key, () => 'shift-open-1', {
        scopeId: 'shift-open-1',
        persistOnlyWhenScoped: true
      })
    ).toBe('shift-open-1');

    // User manually selects another option while open shift is active -> preserved across navigation
    setPersistedNavValue(key, 'shift-open-1::shift-closed-0');
    expect(
      resolveInitialEntityFilterValue(key, () => 'shift-open-1', {
        scopeId: 'shift-open-1',
        persistOnlyWhenScoped: true
      })
    ).toBe('shift-closed-0');

    // Once all shifts are closed (scopeId = null), navigating away and back clears selection to 'all'
    expect(
      resolveInitialEntityFilterValue(key, () => 'all', {
        scopeId: null,
        persistOnlyWhenScoped: true
      })
    ).toBe('all');
    expect(globalThis.localStorage.getItem(key)).toBeNull();

    // When a brand new open shift starts later, old selection is ignored and new open shift is selected
    setPersistedNavValue(key, 'shift-open-1::shift-closed-0');
    expect(
      resolveInitialEntityFilterValue(key, () => 'shift-open-2', {
        scopeId: 'shift-open-2',
        persistOnlyWhenScoped: true
      })
    ).toBe('shift-open-2');
  });

  it('restores selected day ("all" or historical date) in ClientDetails/SupplierDetails without clobbering defaults when unset', () => {
    const clientDayKey = buildEntityFilterStorageKey('elaasar_client_details_day_', 'c-1');
    const dynamicDefault = () => '2026-12-13';

    expect(resolveInitialEntityFilterValue(clientDayKey, dynamicDefault)).toBe('2026-12-13');

    setPersistedNavValue(clientDayKey, 'all');
    expect(resolveInitialEntityFilterValue(clientDayKey, dynamicDefault)).toBe('all');

    setPersistedNavValue(clientDayKey, '2026-12-09');
    expect(resolveInitialEntityFilterValue(clientDayKey, dynamicDefault)).toBe('2026-12-09');
    expect(getPersistedNavValue(clientDayKey, '2026-12-13')).toBe('2026-12-09');
  });

  it('uses a temporary searchShiftOverride during phone search so clearing the search restores persisted selectedShiftFilter', () => {
    const clientCardSrc = fs.readFileSync(
      path.resolve('src/components/ClientCard.jsx'),
      'utf8'
    );
    expect(clientCardSrc).toContain('const [searchShiftOverride, setSearchShiftOverride] = useState(null);');
    expect(clientCardSrc).toContain('const effectiveShiftFilter =');
    expect(clientCardSrc).toContain('setSearchShiftOverride(null);');
    expect(clientCardSrc).toContain('setSearchShiftOverride(nextShiftVal);');
  });
});
