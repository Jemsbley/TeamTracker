import { afterEach, describe, expect, it, vi } from 'vitest';
import { localISODate } from '../../src/utils/dates';
import { parseTrackerMatch } from '../../src/utils/trackerImport';

describe('localISODate', () => {
  afterEach(() => vi.useRealTimers());

  it("gives the user's calendar date, not UTC's, in the evening", () => {
    // 9:30pm Eastern on Dec 14 is already Dec 15 in UTC.
    const evening = new Date('2026-12-15T02:30:00Z');
    expect(evening.toISOString().slice(0, 10)).toBe('2026-12-15');
    expect(localISODate(evening)).toBe('2026-12-14');
  });

  it('defaults to now', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-04T03:00:00Z')); // 11pm Jul 3 Eastern
    expect(localISODate()).toBe('2026-07-03');
  });

  it('zero-pads month and day', () => {
    expect(localISODate(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });
});

describe('tracker imports use the local match date', () => {
  it('dates an evening match on the day it was played', () => {
    const match = {
      data: {
        metadata: { mapName: 'Bind', dateStarted: '2026-12-15T01:00:00.000Z', modeKey: 'bomb' },
        segments: [],
      },
    };
    expect(parseTrackerMatch(match).date).toBe('2026-12-14');
  });
});
