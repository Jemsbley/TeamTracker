import { describe, expect, it } from 'vitest';
import {
  STAT_DEFS,
  ZERO_AGG,
  aggregate,
  aggregateForGame,
  aggregateForPlayer,
  aggregateForSeries,
  aggregateTeam,
  avgVlr,
  collectStats,
  fmt,
  fmtPct,
  fmtSigned,
  gameMatches,
  gameOutcome,
  rankItemsByStats,
  seriesOutcome,
  type Aggregate,
  type StatDef,
} from '../../src/utils/stats';
import type { TradeCounts } from '../../src/types';
import { seedRandom, sampleState } from '../helpers';
import { game, rounds, scoreGame, series, stat } from './fixtures';

const trades = (o: Partial<TradeCounts> = {}): TradeCounts => ({
  kills: 0,
  killsTraded: 0,
  deaths: 0,
  deathsTraded: 0,
  firstKills: 0,
  firstKillsTraded: 0,
  firstDeaths: 0,
  firstDeathsTraded: 0,
  ...o,
});

describe('gameMatches', () => {
  const g = game({
    map: 'Bind',
    seriesId: 's9',
    date: '2026-10-15',
    stats: [stat({ playerId: 'p1', agent: 'Jett' }), stat({ playerId: 'p2', agent: 'Omen' })],
  });

  it('passes everything with no filters', () => {
    expect(gameMatches(g, {})).toBe(true);
  });

  it('filters by map, treating "all" as no filter', () => {
    expect(gameMatches(g, { map: 'Bind' })).toBe(true);
    expect(gameMatches(g, { map: 'Ascent' })).toBe(false);
    expect(gameMatches(g, { map: 'all' })).toBe(true);
  });

  it('filters by series, treating "all" as no filter', () => {
    expect(gameMatches(g, { seriesId: 's9' })).toBe(true);
    expect(gameMatches(g, { seriesId: 's1' })).toBe(false);
    expect(gameMatches(g, { seriesId: 'all' })).toBe(true);
  });

  it('applies inclusive date bounds', () => {
    expect(gameMatches(g, { startDate: '2026-10-15' })).toBe(true);
    expect(gameMatches(g, { startDate: '2026-10-16' })).toBe(false);
    expect(gameMatches(g, { endDate: '2026-10-15' })).toBe(true);
    expect(gameMatches(g, { endDate: '2026-10-14' })).toBe(false);
    expect(gameMatches(g, { startDate: '2026-10-01', endDate: '2026-10-31' })).toBe(true);
  });

  it('requires the player to have played', () => {
    expect(gameMatches(g, { playerId: 'p2' })).toBe(true);
    expect(gameMatches(g, { playerId: 'p3' })).toBe(false);
  });

  it('requires every listed agent in the lineup', () => {
    expect(gameMatches(g, { agents: ['Jett'] })).toBe(true);
    expect(gameMatches(g, { agents: ['Jett', 'Omen'] })).toBe(true);
    expect(gameMatches(g, { agents: ['Jett', 'Sova'] })).toBe(false);
    expect(gameMatches(g, { agents: [] })).toBe(true);
  });

  it('narrows the agent check to the player when both are set', () => {
    expect(gameMatches(g, { playerId: 'p1', agents: ['Jett'] })).toBe(true);
    expect(gameMatches(g, { playerId: 'p1', agents: ['Omen'] })).toBe(false);
    expect(gameMatches(g, { playerId: 'p2', agents: ['Omen'] })).toBe(true);
  });
});

describe('collectStats', () => {
  const g1 = game({ map: 'Bind', stats: [stat({ playerId: 'p1', agent: 'Jett' }), stat({ playerId: 'p2', agent: 'Omen' })] });
  const g2 = game({ map: 'Haven', stats: [stat({ playerId: 'p1', agent: 'Raze' })] });

  it('returns every stat line of matching games', () => {
    expect(collectStats([g1, g2], {})).toHaveLength(3);
    expect(collectStats([g1, g2], { map: 'Haven' })).toHaveLength(1);
  });

  it('keeps only stat lines on the filtered agents', () => {
    const out = collectStats([g1, g2], { agents: ['Omen'] });
    expect(out.map((s) => s.agent)).toEqual(['Omen']);
  });

  it('applies the extra predicate', () => {
    const out = collectStats([g1, g2], {}, (s) => s.playerId === 'p1');
    expect(out.map((s) => s.agent)).toEqual(['Jett', 'Raze']);
  });
});

describe('aggregate', () => {
  it('returns a fresh zero aggregate for no stats', () => {
    const a = aggregate([]);
    expect(a).toEqual(ZERO_AGG);
    expect(a).not.toBe(ZERO_AGG);
    expect(a.games).toBe(0);
    expect(a.vlrRating).toBeNaN();
    expect(a.killTradePct).toBeNaN();
  });

  it('averages per-game stats and pools kills/deaths for KDR', () => {
    const a = aggregate([
      stat({ acs: 200, kills: 20, deaths: 10, assists: 4, hsPercent: 20, adr: 150, kastPercent: 80, damageDelta: 20, firstKills: 3, firstDeaths: 1, multikills: 2 }),
      stat({ acs: 100, kills: 10, deaths: 20, assists: 8, hsPercent: 30, adr: 90, kastPercent: 60, damageDelta: -40, firstKills: 1, firstDeaths: 3, multikills: 0 }),
    ]);
    expect(a.games).toBe(2);
    expect(a.acs).toBe(150);
    expect(a.kills).toBe(30);
    expect(a.deaths).toBe(30);
    expect(a.kdr).toBe(1);
    expect(a.assists).toBe(6);
    expect(a.hsPercent).toBe(25);
    expect(a.adr).toBe(120);
    expect(a.kastPercent).toBe(70);
    expect(a.damageDelta).toBe(-10);
    expect(a.firstKills).toBe(2);
    expect(a.firstDeaths).toBe(2);
    expect(a.multikills).toBe(1);
  });

  it('pools KDR rather than averaging ratios', () => {
    // 30/10 and 10/30: ratio average would be 1.67, pooled is 40/40 = 1.
    const a = aggregate([stat({ kills: 30, deaths: 10 }), stat({ kills: 10, deaths: 30 })]);
    expect(a.kdr).toBe(1);
  });

  it('uses total kills as KDR when there are no deaths', () => {
    expect(aggregate([stat({ kills: 7, deaths: 0 })]).kdr).toBe(7);
  });

  it('counts a missing ADR as 0', () => {
    const a = aggregate([stat({ adr: undefined }), stat({ adr: 100 })]);
    expect(a.adr).toBe(50);
  });

  it('averages VLR only over lines that have one, NaN when none do', () => {
    expect(aggregate([stat({ vlrRating: 1.2 }), stat(), stat({ vlrRating: 0.8 })]).vlrRating).toBeCloseTo(1.0);
    expect(aggregate([stat(), stat()]).vlrRating).toBeNaN();
  });

  it('computes trade rates from pooled trade counts', () => {
    const a = aggregate([
      stat({ trades: trades({ kills: 10, killsTraded: 2, deaths: 8, deathsTraded: 4, firstKills: 2, firstKillsTraded: 1, firstDeaths: 4, firstDeathsTraded: 1 }) }),
      stat({ trades: trades({ kills: 10, killsTraded: 3, deaths: 12, deathsTraded: 6, firstKills: 2, firstKillsTraded: 0, firstDeaths: 0, firstDeathsTraded: 0 }) }),
      stat(), // no trade data: ignored
    ]);
    expect(a.killTradePct).toBe(25); // 5/20
    expect(a.deathTradePct).toBe(50); // 10/20
    expect(a.fbTradedPct).toBe(25); // 1/4
    expect(a.fdTradedPct).toBe(25); // 1/4
  });

  it('leaves trade rates NaN without trade data', () => {
    const a = aggregate([stat(), stat()]);
    expect(a.fdTradedPct).toBeNaN();
    expect(a.fbTradedPct).toBeNaN();
    expect(a.deathTradePct).toBeNaN();
    expect(a.killTradePct).toBeNaN();
  });
});

describe('avgVlr', () => {
  it('ignores non-finite ratings', () => {
    expect(avgVlr([stat({ vlrRating: NaN }), stat({ vlrRating: 1.5 }), stat({ vlrRating: Infinity })])).toBe(1.5);
  });
});

describe('aggregateForPlayer / aggregateTeam / aggregateForGame / aggregateForSeries', () => {
  const g1 = game({
    seriesId: 'sA',
    map: 'Bind',
    stats: [stat({ playerId: 'p1', acs: 300 }), stat({ playerId: 'p2', acs: 100 })],
  });
  const g2 = game({
    seriesId: 'sB',
    map: 'Haven',
    stats: [stat({ playerId: 'p1', acs: 200 }), stat({ playerId: 'p2', acs: 200 })],
  });

  it('aggregates one player across games', () => {
    const a = aggregateForPlayer([g1, g2], 'p1');
    expect(a.games).toBe(2);
    expect(a.acs).toBe(250);
  });

  it('applies filters to the player', () => {
    const a = aggregateForPlayer([g1, g2], 'p1', { map: 'Haven' });
    expect(a.games).toBe(1);
    expect(a.acs).toBe(200);
  });

  it('returns zero for a player with no games', () => {
    expect(aggregateForPlayer([g1, g2], 'nobody').games).toBe(0);
  });

  it('aggregates the whole team', () => {
    const a = aggregateTeam([g1, g2]);
    expect(a.games).toBe(4);
    expect(a.acs).toBe(200);
    expect(aggregateTeam([g1, g2], { map: 'Bind' }).acs).toBe(200);
  });

  it('aggregates one game', () => {
    expect(aggregateForGame(g1).acs).toBe(200);
    expect(aggregateForGame(g1, { agents: ['Omen'] }).games).toBe(0);
  });

  it('aggregates only the series\' games', () => {
    const s = series({ id: 'sB' });
    const a = aggregateForSeries(s, [g1, g2]);
    expect(a.games).toBe(2);
    expect(a.acs).toBe(200);
  });
});

describe('fmt / fmtSigned / fmtPct', () => {
  it('formats to fixed digits, dash for non-finite', () => {
    expect(fmt(1.234)).toBe('1.2');
    expect(fmt(1.25, 2)).toBe('1.25');
    expect(fmt(200, 0)).toBe('200');
    expect(fmt(NaN)).toBe('–');
    expect(fmt(Infinity)).toBe('–');
  });

  it('adds a plus to positive values only', () => {
    expect(fmtSigned(12)).toBe('+12');
    expect(fmtSigned(-12)).toBe('-12');
    expect(fmtSigned(0)).toBe('0');
    expect(fmtSigned(1.26, 1)).toBe('+1.3');
    expect(fmtSigned(NaN)).toBe('–');
  });

  it('does not show "+0" or "-0" for values that round to zero', () => {
    expect(fmtSigned(0.4)).toBe('0');
    expect(fmtSigned(-0.4)).toBe('0');
  });

  it('formats percentages', () => {
    expect(fmtPct(50)).toBe('50.0%');
    expect(fmtPct(33.333, 0)).toBe('33%');
    expect(fmtPct(NaN)).toBe('–');
  });
});

describe('STAT_DEFS', () => {
  it('has unique keys and every key is an Aggregate field', () => {
    const keys = STAT_DEFS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k in ZERO_AGG).toBe(true);
  });

  it('marks first deaths and the "traded back" rates as lower-is-better', () => {
    const lower = STAT_DEFS.filter((d) => d.lowerIsBetter).map((d) => d.key).sort();
    expect(lower).toEqual(['fbTradedPct', 'firstDeaths', 'killTradePct']);
  });

  it('formats each stat as shown in the tables', () => {
    const byKey = Object.fromEntries(STAT_DEFS.map((d) => [d.key, d]));
    expect(byKey.vlrRating.format(1.234)).toBe('1.23');
    expect(byKey.acs.format(212.6)).toBe('213');
    expect(byKey.damageDelta.format(15)).toBe('+15');
    expect(byKey.hsPercent.format(22.25)).toMatch(/^22\.[23]%$/);
    expect(byKey.killTradePct.format(12.5)).toBe('12.5%');
    expect(byKey.hsPercent.isPercent).toBe(true);
    expect(byKey.acs.isPercent).toBe(false);
  });
});

describe('gameOutcome', () => {
  it('reads the round-derived score first', () => {
    expect(gameOutcome(game({ rounds: rounds('WWL') }))).toBe('W');
    expect(gameOutcome(game({ rounds: rounds('LLW'), scoreFor: 13, scoreAgainst: 0 }))).toBe('L');
  });

  it('falls back to the manual score', () => {
    expect(gameOutcome(scoreGame(13, 7))).toBe('W');
    expect(gameOutcome(scoreGame(9, 13))).toBe('L');
  });

  it('is undefined for ties and unscored games', () => {
    expect(gameOutcome(scoreGame(12, 12))).toBeUndefined();
    expect(gameOutcome(game())).toBeUndefined();
    expect(gameOutcome(game({ scoreFor: 13 }))).toBeUndefined();
  });
});

describe('seriesOutcome', () => {
  const s = series({ id: 'sx' });

  it('counts decided games in the series', () => {
    const games = [
      scoreGame(13, 5, { seriesId: 'sx' }),
      scoreGame(5, 13, { seriesId: 'sx' }),
      scoreGame(13, 11, { seriesId: 'sx' }),
      scoreGame(0, 13, { seriesId: 'other' }),
      scoreGame(0, 13, { seriesId: 'other' }),
    ];
    expect(seriesOutcome(s, games)).toBe('W');
  });

  it('is L when more maps are lost', () => {
    expect(seriesOutcome(s, [scoreGame(5, 13, { seriesId: 'sx' })])).toBe('L');
  });

  it('is undefined when level or nothing decided', () => {
    expect(seriesOutcome(s, [])).toBeUndefined();
    expect(seriesOutcome(s, [game({ seriesId: 'sx' })])).toBeUndefined();
    expect(
      seriesOutcome(s, [scoreGame(13, 5, { seriesId: 'sx' }), scoreGame(5, 13, { seriesId: 'sx' })])
    ).toBeUndefined();
  });
});

describe('rankItemsByStats', () => {
  const agg = (o: Partial<Aggregate>): Aggregate => ({ ...ZERO_AGG, games: 1, ...o });
  const acsDef = STAT_DEFS.find((d) => d.key === 'acs')!;
  const fdDef = STAT_DEFS.find((d) => d.key === 'firstDeaths')!;
  const vlrDef = STAT_DEFS.find((d) => d.key === 'vlrRating')!;

  it('ranks best-first by average rank across the given stats', () => {
    const items = { a: agg({ acs: 300, firstDeaths: 1 }), b: agg({ acs: 200, firstDeaths: 2 }), c: agg({ acs: 100, firstDeaths: 3 }) };
    const out = rankItemsByStats(['c', 'a', 'b'], (k) => items[k as keyof typeof items], 'best', [acsDef, fdDef]);
    expect(out.map((x) => x.item)).toEqual(['a', 'b', 'c']);
    expect(out.map((x) => x.avgRank)).toEqual([1, 2, 3]);
    expect(out[0].agg).toBe(items.a);
  });

  it('flips lower-is-better stats', () => {
    // Highest first deaths is worst: 'hi' ranks last.
    const items = { lo: agg({ firstDeaths: 1 }), hi: agg({ firstDeaths: 5 }) };
    const out = rankItemsByStats(['hi', 'lo'], (k) => items[k as keyof typeof items], 'best', [fdDef]);
    expect(out.map((x) => x.item)).toEqual(['lo', 'hi']);
  });

  it('orders worst-first for direction "worst"', () => {
    const items = { a: agg({ acs: 300 }), b: agg({ acs: 200 }), c: agg({ acs: 100 }) };
    const out = rankItemsByStats(['a', 'b', 'c'], (k) => items[k as keyof typeof items], 'worst', [acsDef]);
    expect(out.map((x) => x.item)).toEqual(['c', 'b', 'a']);
  });

  it('averages ranks across mixed results', () => {
    const items = { a: agg({ acs: 300, firstDeaths: 5 }), b: agg({ acs: 200, firstDeaths: 1 }) };
    const out = rankItemsByStats(['a', 'b'], (k) => items[k as keyof typeof items], 'best', [acsDef, fdDef]);
    expect(out.map((x) => x.avgRank)).toEqual([1.5, 1.5]);
  });

  // Regression: ties used to take consecutive ranks by input order, so blank
  // stats (VLR, trades on hand-entered maps) ranked items by list position.
  it('gives tied items the same rank, whatever order they come in', () => {
    const same = agg({ acs: 200, vlrRating: NaN });
    const out = rankItemsByStats(['first', 'second'], () => same, 'best', [acsDef, vlrDef]);
    expect(out[0].avgRank).toBe(out[1].avgRank);
    expect(out[0].avgRank).toBe(1.5);
  });

  it('gives a tie the average of the places it spans', () => {
    const items = { top: agg({ acs: 300 }), a: agg({ acs: 200 }), b: agg({ acs: 200 }), last: agg({ acs: 100 }) };
    const out = rankItemsByStats(['top', 'a', 'b', 'last'], (k) => items[k as keyof typeof items], 'best', [acsDef]);
    expect(Object.fromEntries(out.map((x) => [x.item, x.avgRank]))).toEqual({ top: 1, a: 2.5, b: 2.5, last: 4 });
  });

  it('lets a blank stat no longer decide the order', () => {
    // Identical except input order; VLR is NaN for both.
    const items = { x: agg({ acs: 250, vlrRating: NaN }), y: agg({ acs: 250, vlrRating: NaN }) };
    const forward = rankItemsByStats(['x', 'y'], (k) => items[k as keyof typeof items], 'best', [acsDef, vlrDef]);
    const backward = rankItemsByStats(['y', 'x'], (k) => items[k as keyof typeof items], 'best', [acsDef, vlrDef]);
    expect(forward.map((r) => r.avgRank)).toEqual(backward.map((r) => r.avgRank));
  });

  it('ranks missing (NaN) values last', () => {
    const items = { none: agg({ vlrRating: NaN }), low: agg({ vlrRating: 0.5 }), high: agg({ vlrRating: 1.5 }) };
    const out = rankItemsByStats(['none', 'low', 'high'], (k) => items[k as keyof typeof items], 'best', [vlrDef]);
    expect(out.map((x) => x.item)).toEqual(['high', 'low', 'none']);
  });

  it('drops items with zero games and returns [] when nothing is left', () => {
    const items = { a: agg({ acs: 300 }), z: { ...ZERO_AGG } };
    const out = rankItemsByStats(['a', 'z'], (k) => items[k as keyof typeof items], 'best', [acsDef]);
    expect(out.map((x) => x.item)).toEqual(['a']);
    expect(rankItemsByStats(['z'], () => ZERO_AGG, 'best')).toEqual([]);
    expect(rankItemsByStats([], () => ZERO_AGG, 'best')).toEqual([]);
  });

  it('returns [] with no stat definitions', () => {
    expect(rankItemsByStats(['a'], () => agg({}), 'best', [] as StatDef[])).toEqual([]);
  });

  it('uses every stat by default', () => {
    const out = rankItemsByStats(['a'], () => agg({ acs: 1 }), 'best');
    expect(out).toHaveLength(1);
    expect(out[0].avgRank).toBe(1);
  });
});

describe('on the guest sample', () => {
  it('produces finite team and player aggregates and consistent series outcomes', () => {
    seedRandom(7);
    const state = sampleState();
    const team = aggregateTeam(state.games);
    expect(team.games).toBe(state.games.reduce((n, g) => n + g.stats.length, 0));
    for (const k of ['acs', 'kdr', 'assists', 'adr', 'kastPercent', 'hsPercent'] as const) {
      expect(Number.isFinite(team[k])).toBe(true);
    }
    for (const p of state.players) {
      const a = aggregateForPlayer(state.games, p.id);
      expect(a.games).toBeGreaterThan(0);
      expect(Number.isFinite(a.acs)).toBe(true);
    }
    let w = 0;
    let l = 0;
    let open = 0;
    for (const s of state.series) {
      const o = seriesOutcome(s, state.games);
      if (o === 'W') w++;
      else if (o === 'L') l++;
      else open++;
    }
    expect(w + l + open).toBe(state.series.length);
    const ranked = rankItemsByStats(state.players, (p) => aggregateForPlayer(state.games, p.id), 'best');
    expect(ranked).toHaveLength(state.players.length);
    for (let i = 1; i < ranked.length; i++) expect(ranked[i].avgRank).toBeGreaterThanOrEqual(ranked[i - 1].avgRank);
  });
});
