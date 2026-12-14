import { describe, expect, it } from 'vitest';
import {
  ANALYTICS_PATHS,
  SHARED_FILTER_KEYS,
  isAnalyticsPath,
  sharedFiltersQuery,
  type SharedFilterKey,
} from '../../src/utils/sharedFilters';

const none: Record<SharedFilterKey, string | null> = {
  roster: null,
  map: null,
  series: null,
  start: null,
  end: null,
  agents: null,
};

describe('shared filters', () => {
  it('shares roster, map, series, dates and agents but not player', () => {
    expect([...SHARED_FILTER_KEYS]).toEqual(['roster', 'map', 'series', 'start', 'end', 'agents']);
    expect((SHARED_FILTER_KEYS as readonly string[]).includes('player')).toBe(false);
  });

  it('recognizes the analytics pages exactly', () => {
    for (const p of ANALYTICS_PATHS) expect(isAnalyticsPath(p)).toBe(true);
    expect(isAnalyticsPath('/series')).toBe(false);
    expect(isAnalyticsPath('/maps/')).toBe(false);
    expect(isAnalyticsPath('/maps?map=Bind')).toBe(false);
    expect(isAnalyticsPath('')).toBe(false);
  });

  it('is empty when nothing is set', () => {
    expect(sharedFiltersQuery(none)).toBe('');
    expect(sharedFiltersQuery({ ...none, map: '' })).toBe('');
  });

  it('builds a query string in key order, skipping empty values', () => {
    expect(sharedFiltersQuery({ ...none, agents: 'Jett,Omen', map: 'Bind', roster: 'r1', series: '' })).toBe(
      '?roster=r1&map=Bind&agents=Jett%2COmen'
    );
  });

  it('encodes values', () => {
    expect(sharedFiltersQuery({ ...none, agents: 'KAY/O', start: '2026-01-01', end: '2026-12-31' })).toBe(
      '?start=2026-01-01&end=2026-12-31&agents=KAY%2FO'
    );
  });
});
