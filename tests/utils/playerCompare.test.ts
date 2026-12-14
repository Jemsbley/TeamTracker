import { describe, expect, it } from 'vitest';
import type { PlayerAggregate, PlayerStats } from '../../src/utils/playerStats';
import { computePlayerStats } from '../../src/utils/playerStats';
import {
  betterSide,
  buildCompareRows,
  compareTally,
  mostPlayedAgents,
  periodLabel,
  scopeGames,
  seriesPlayed,
  type CompareStatDef,
} from '../../src/utils/playerCompare';
import { fmt, fmtPct } from '../../src/utils/stats';
import { fixtureState, game, stat } from '../fixtures';

const COLUMNS: CompareStatDef[] = [
  { key: 'vlrRating', label: 'VLR', render: (v) => fmt(v, 2) },
  { key: 'acs', label: 'ACS', render: (v) => fmt(v, 0) },
  { key: 'kdr', label: 'KDR', render: (v) => fmt(v, 2) },
  { key: 'firstDeaths', label: 'FD', render: (v) => fmt(v, 1), bestIsLow: true },
  { key: 'fbTradedPct', label: 'FB Tr%', render: (v) => fmtPct(v, 0), bestIsLow: true },
];

/** An aggregate with the given stats (others zero / missing). */
function agg(overrides: Partial<PlayerAggregate>): PlayerAggregate {
  return {
    selections: 1,
    vlrRating: NaN,
    acs: 0,
    hsPercent: 0,
    kdr: 0,
    assists: 0,
    damageDelta: 0,
    adr: 0,
    kastPercent: 0,
    firstKills: 0,
    firstDeaths: 0,
    multikills: 0,
    firstBloodPercent: 0,
    firstDeathPercent: 0,
    clutchPercent: 0,
    fdTradedPct: NaN,
    fbTradedPct: NaN,
    deathTradePct: NaN,
    killTradePct: NaN,
    bestMap: null,
    abilities: null,
    ...overrides,
  };
}

const row = (rows: ReturnType<typeof buildCompareRows>, key: string) => {
  const r = rows.find((x) => x.key === key);
  if (!r) throw new Error(`no row ${key}`);
  return r;
};

describe('betterSide', () => {
  it('higher wins by default', () => {
    expect(betterSide(250, 200)).toBe('left');
    expect(betterSide(200, 250)).toBe('right');
  });

  it('lower wins for lower-is-better stats', () => {
    expect(betterSide(1.5, 0.5, true)).toBe('right');
    expect(betterSide(0.5, 1.5, true)).toBe('left');
  });

  it('equal values tie', () => {
    expect(betterSide(3, 3)).toBe('tie');
    expect(betterSide(0, 0, true)).toBe('tie');
  });

  it('missing or non-finite values cannot be compared', () => {
    expect(betterSide(NaN, 2)).toBeNull();
    expect(betterSide(2, NaN)).toBeNull();
    expect(betterSide(undefined, 2)).toBeNull();
    expect(betterSide(2, null)).toBeNull();
    expect(betterSide(Infinity, 2)).toBeNull();
  });
});

describe('buildCompareRows', () => {
  it('builds one row per column in order, with formatted values and the better side', () => {
    const rows = buildCompareRows(
      COLUMNS,
      agg({ acs: 250, kdr: 1.2, firstDeaths: 2 }),
      agg({ acs: 200, kdr: 1.5, firstDeaths: 1 })
    );
    expect(rows.map((r) => r.label)).toEqual(['VLR', 'ACS', 'KDR', 'FD', 'FB Tr%']);
    expect(row(rows, 'acs')).toMatchObject({ leftText: '250', rightText: '200', better: 'left' });
    expect(row(rows, 'kdr').better).toBe('right');
  });

  it('respects lower-is-better stats', () => {
    const rows = buildCompareRows(
      COLUMNS,
      agg({ firstDeaths: 2, fbTradedPct: 10 }),
      agg({ firstDeaths: 1, fbTradedPct: 30 })
    );
    expect(row(rows, 'firstDeaths').better).toBe('right');
    expect(row(rows, 'fbTradedPct').better).toBe('left');
  });

  it('values that format the same are a tie, not a highlight', () => {
    const rows = buildCompareRows(COLUMNS, agg({ acs: 200.2 }), agg({ acs: 200.4 }));
    expect(row(rows, 'acs')).toMatchObject({ leftText: '200', rightText: '200', better: 'tie' });
  });

  it('missing values (NaN) show a dash and pick no side', () => {
    const rows = buildCompareRows(COLUMNS, agg({ vlrRating: 1.1 }), agg({}));
    expect(row(rows, 'vlrRating')).toMatchObject({ leftText: '1.10', rightText: '–', better: null });
    expect(row(rows, 'fbTradedPct')).toMatchObject({ leftText: '–', rightText: '–', better: null });
  });

  it('a side with no games has no values and wins nothing', () => {
    const rows = buildCompareRows(COLUMNS, agg({ acs: 250 }), agg({ selections: 0 }));
    for (const r of rows) {
      expect(r.rightText).toBe('–');
      expect(r.better).toBeNull();
    }
    expect(buildCompareRows(COLUMNS, null, agg({ acs: 1 })).every((r) => r.better === null)).toBe(true);
  });

  it('leaves out hidden stats', () => {
    const rows = buildCompareRows(COLUMNS, agg({}), agg({}), new Set(['acs', 'firstDeaths']));
    expect(rows.map((r) => r.key)).toEqual(['vlrRating', 'kdr', 'fbTradedPct']);
  });
});

describe('compareTally', () => {
  it('counts wins per side and ties, ignoring rows that cannot be compared', () => {
    const rows = buildCompareRows(
      COLUMNS,
      agg({ acs: 250, kdr: 1, firstDeaths: 1 }),
      agg({ acs: 200, kdr: 2, firstDeaths: 1 })
    );
    expect(compareTally(rows)).toEqual({ left: 1, right: 1, tie: 1 });
  });
});

describe('mostPlayedAgents', () => {
  it('lists the most-played agents first, ties by name, up to the limit', () => {
    const stats = {
      byAgent: [
        { ...agg({ selections: 2 }), agent: 'Sova' },
        { ...agg({ selections: 5 }), agent: 'Jett' },
        { ...agg({ selections: 2 }), agent: 'Omen' },
        { ...agg({ selections: 1 }), agent: 'Viper' },
      ],
      total: agg({ selections: 10 }),
    } satisfies PlayerStats;
    expect(mostPlayedAgents(stats)).toEqual([
      { agent: 'Jett', selections: 5 },
      { agent: 'Omen', selections: 2 },
      { agent: 'Sova', selections: 2 },
    ]);
    expect(mostPlayedAgents(stats, 1)).toEqual([{ agent: 'Jett', selections: 5 }]);
    expect(mostPlayedAgents(null)).toEqual([]);
  });
});

describe('scopeGames / seriesPlayed', () => {
  const { games } = fixtureState();
  const r1 = new Set(['s1', 's2']);

  it('keeps the roster’s games, narrowed by series and date', () => {
    expect(scopeGames(games, r1, '', null, null).map((g) => g.id)).toEqual(['g1', 'g2', 'g3']);
    expect(scopeGames(games, r1, 's1', null, null).map((g) => g.id)).toEqual(['g1', 'g2']);
    expect(scopeGames(games, r1, '', '2026-11-01', null).map((g) => g.id)).toEqual(['g3']);
    expect(scopeGames(games, r1, '', null, '2026-10-01').map((g) => g.id)).toEqual(['g1', 'g2']);
  });

  it('counts distinct series a player appeared in, optionally on one map', () => {
    expect(seriesPlayed(games, 'p1')).toBe(2);
    expect(seriesPlayed(games, 'p2')).toBe(1);
    expect(seriesPlayed(games, 'p1', 'Haven')).toBe(1);
    expect(seriesPlayed(games, 'p4', 'Haven')).toBe(0);
  });

  it('feeds computePlayerStats the same way the page does', () => {
    const extra = [...games, game({ id: 'gx', seriesId: 's2', date: '2026-11-15', stats: [stat('p2', { acs: 400 })] })];
    const left = computePlayerStats(scopeGames(extra, r1, '', null, '2026-10-31'), 'p2', '');
    const right = computePlayerStats(scopeGames(extra, r1, '', '2026-11-01', null), 'p2', '');
    const rows = buildCompareRows(COLUMNS, left.total, right.total);
    expect(row(rows, 'acs')).toMatchObject({ leftText: '205', rightText: '400', better: 'right' });
  });
});

describe('periodLabel', () => {
  it('describes open and closed ranges', () => {
    expect(periodLabel(null, null)).toBe('All dates');
    expect(periodLabel('2026-10-01', null)).toBe('From Oct 1, 2026');
    expect(periodLabel(null, '2026-11-15')).toBe('Until Nov 15, 2026');
    expect(periodLabel('2026-10-01', '2026-11-15')).toBe('Oct 1, 2026 – Nov 15, 2026');
  });
});
