import { describe, expect, it } from 'vitest';
import { ALL_ROSTERS, defaultRosterId, resolveRosterFilter } from '../../src/utils/rosters';
import type { Roster } from '../../src/types';

const r = (id: string, isPrimary?: boolean): Roster => ({ id, name: id, isPrimary });

describe('defaultRosterId', () => {
  it('prefers the primary roster', () => {
    expect(defaultRosterId([r('a'), r('b', true), r('c')])).toBe('b');
  });

  it('falls back to the first roster, or "" with none', () => {
    expect(defaultRosterId([r('a'), r('b', false)])).toBe('a');
    expect(defaultRosterId([])).toBe('');
  });
});

describe('resolveRosterFilter', () => {
  const rosters = [r('a'), r('b', true)];

  it('keeps an explicit "all"', () => {
    expect(ALL_ROSTERS).toBe('all');
    expect(resolveRosterFilter('all', rosters)).toBe('all');
    expect(resolveRosterFilter('all', [])).toBe('all');
  });

  it('keeps a roster id that exists', () => {
    expect(resolveRosterFilter('a', rosters)).toBe('a');
  });

  it('defaults a missing or stale param to the primary roster', () => {
    expect(resolveRosterFilter(null, rosters)).toBe('b');
    expect(resolveRosterFilter('', rosters)).toBe('b');
    expect(resolveRosterFilter('deleted', rosters)).toBe('b');
  });

  it('falls back to "all" with no rosters', () => {
    expect(resolveRosterFilter(null, [])).toBe('all');
    expect(resolveRosterFilter('x', [])).toBe('all');
  });
});
