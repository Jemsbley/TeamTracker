import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/constants';
import {
  computeMapAggregates,
  computePickOutcomes,
  gamePickType,
  gameWinForUs,
} from '../../src/utils/mapStats';
import type { Round, SeriesPickBan, TradeCounts, ValorantMap } from '../../src/types';
import { seedRandom, sampleState } from '../helpers';
import { game, rounds, scoreGame, series, stat } from './fixtures';

const POOL: ValorantMap[] = ['Abyss', 'Ascent', 'Bind', 'Corrode', 'Haven', 'Lotus', 'Sunset'];
const bo3PickBan = (team1: 'us' | 'opp'): SeriesPickBan => ({
  pool: POOL,
  team1,
  moves: ['Abyss', 'Ascent', 'Bind', 'Haven', 'Lotus', 'Sunset'].map((map) => ({ map: map as ValorantMap })),
});

describe('gameWinForUs', () => {
  it('is true/false/undefined for win/loss/undecided', () => {
    expect(gameWinForUs(scoreGame(13, 2))).toBe(true);
    expect(gameWinForUs(scoreGame(2, 13))).toBe(false);
    expect(gameWinForUs(scoreGame(12, 12))).toBeUndefined();
    expect(gameWinForUs(game())).toBeUndefined();
    expect(gameWinForUs(game({ rounds: rounds('LLW') }))).toBe(false);
  });
});

describe('gamePickType', () => {
  const s = series({ format: 'BO3', pickBan: bo3PickBan('us') });

  it('classifies maps by who picked them, by order', () => {
    expect(gamePickType(game({ order: 1 }), s)).toBe('ourPick');
    expect(gamePickType(game({ order: 2 }), s)).toBe('enemyPick');
    expect(gamePickType(game({ order: 3 }), s)).toBe('decider');
    expect(gamePickType(game({ order: 4 }), s)).toBeUndefined();
  });

  it('flips when we are team 2', () => {
    const s2 = series({ format: 'BO3', pickBan: bo3PickBan('opp') });
    expect(gamePickType(game({ order: 1 }), s2)).toBe('enemyPick');
    expect(gamePickType(game({ order: 2 }), s2)).toBe('ourPick');
  });

  it('makes the only BO1 map the decider', () => {
    const s1 = series({ format: 'BO1', pickBan: bo3PickBan('us') });
    expect(gamePickType(game({ order: 1 }), s1)).toBe('decider');
  });

  it('handles BO5 picks alternating us/them', () => {
    const s5 = series({ format: 'BO5', pickBan: bo3PickBan('us') });
    expect([1, 2, 3, 4, 5].map((order) => gamePickType(game({ order }), s5))).toEqual([
      'ourPick',
      'enemyPick',
      'ourPick',
      'enemyPick',
      'decider',
    ]);
  });

  it('is undefined without format, pick/ban or order', () => {
    expect(gamePickType(game({ order: 1 }), series({ pickBan: bo3PickBan('us') }))).toBeUndefined();
    expect(gamePickType(game({ order: 1 }), series({ format: 'BO3' }))).toBeUndefined();
    expect(gamePickType(game(), s)).toBeUndefined();
  });
});

describe('computePickOutcomes', () => {
  it('tallies decided games by pick type, skipping unknown series and undecided maps', () => {
    const s = series({ id: 'sp', format: 'BO3', pickBan: bo3PickBan('us') });
    const out = computePickOutcomes(
      [s],
      [
        scoreGame(13, 5, { seriesId: 'sp', order: 1 }),
        scoreGame(5, 13, { seriesId: 'sp', order: 2 }),
        scoreGame(13, 11, { seriesId: 'sp', order: 3 }),
        scoreGame(13, 11, { seriesId: 'sp', order: 1 }),
        game({ seriesId: 'sp', order: 2 }), // unscored
        scoreGame(13, 0, { seriesId: 'missing', order: 1 }),
      ]
    );
    expect(out).toEqual({
      ourPick: { wins: 2, losses: 0 },
      enemyPick: { wins: 0, losses: 1 },
      decider: { wins: 1, losses: 0 },
    });
  });
});

describe('computeMapAggregates', () => {
  it('has an entry for every map even with no data', () => {
    const { byMap, ourPickTotal, ourBanSeriesTotal, enemyBanSeriesTotal } = computeMapAggregates([], []);
    expect(Object.keys(byMap).sort()).toEqual([...MAPS].sort());
    expect(byMap.Bind.plays).toBe(0);
    expect(byMap.Bind.topComp).toBeNull();
    expect([ourPickTotal, ourBanSeriesTotal, enemyBanSeriesTotal]).toEqual([0, 0, 0]);
  });

  it('counts picks and bans per map and per series', () => {
    const s1 = series({ format: 'BO3', pickBan: bo3PickBan('us') });
    // Same veto but we're team 2: our ban is Ascent/Sunset, our pick Haven.
    const s2 = series({ format: 'BO3', pickBan: bo3PickBan('opp') });
    // Only the first ban recorded: one-sided.
    const s3 = series({ format: 'BO3', pickBan: { pool: POOL, team1: 'us', moves: [{ map: 'Abyss' }] } });
    const noFormat = series({ pickBan: bo3PickBan('us') });
    const { byMap, ourPickTotal, ourBanSeriesTotal, enemyBanSeriesTotal } = computeMapAggregates(
      [s1, s2, s3, noFormat],
      []
    );
    expect(byMap.Abyss.ourBanCount).toBe(2); // s1, s3
    expect(byMap.Abyss.enemyBanCount).toBe(1); // s2
    expect(byMap.Ascent.ourBanCount).toBe(1);
    expect(byMap.Ascent.enemyBanCount).toBe(1);
    expect(byMap.Bind.ourPickCount).toBe(1); // s1 only; in s2 the opponent picked it
    expect(byMap.Haven.ourPickCount).toBe(1); // s2
    expect(byMap.Corrode.ourPickCount + byMap.Corrode.ourBanCount + byMap.Corrode.enemyBanCount).toBe(0);
    expect(ourPickTotal).toBe(2);
    expect(ourBanSeriesTotal).toBe(3);
    expect(enemyBanSeriesTotal).toBe(2);
  });

  it('counts plays, wins and losses per map', () => {
    const { byMap } = computeMapAggregates(
      [],
      [scoreGame(13, 5, { map: 'Bind' }), scoreGame(5, 13, { map: 'Bind' }), game({ map: 'Bind' }), scoreGame(13, 1, { map: 'Haven' })]
    );
    expect(byMap.Bind).toMatchObject({ plays: 3, wins: 1, losses: 1 });
    expect(byMap.Haven).toMatchObject({ plays: 1, wins: 1, losses: 0 });
  });

  it('splits pistols and all rounds by side', () => {
    const rs: Round[] = [
      ...rounds('WLLWWWWWWWWW'), // first half, attack: 10-2
      ...rounds('LWWW'), // second half, defense: 3-1
    ];
    const { byMap } = computeMapAggregates([], [game({ map: 'Lotus', startingSide: 'Attack', rounds: rs })]);
    expect(byMap.Lotus.attackPistol).toEqual({ wins: 1, total: 1 });
    expect(byMap.Lotus.defensePistol).toEqual({ wins: 0, total: 1 });
    expect(byMap.Lotus.attackRounds).toEqual({ wins: 10, total: 12 });
    expect(byMap.Lotus.defenseRounds).toEqual({ wins: 3, total: 4 });
  });

  it('skips side splits without a starting side, and unplayed pistol rounds', () => {
    const { byMap } = computeMapAggregates(
      [],
      [game({ map: 'Lotus', rounds: rounds('WW') }), game({ map: 'Lotus', startingSide: 'Defense', rounds: rounds('W') })]
    );
    expect(byMap.Lotus.defensePistol).toEqual({ wins: 1, total: 1 });
    expect(byMap.Lotus.attackPistol).toEqual({ wins: 0, total: 0 });
    expect(byMap.Lotus.defenseRounds).toEqual({ wins: 1, total: 1 });
  });

  it('sums ACS, VLR, openings and trades', () => {
    const t: TradeCounts = {
      kills: 5, killsTraded: 1, deaths: 4, deathsTraded: 2,
      firstKills: 1, firstKillsTraded: 0, firstDeaths: 1, firstDeathsTraded: 1,
    };
    const { byMap } = computeMapAggregates(
      [],
      [
        scoreGame(13, 7, {
          map: 'Split',
          stats: [
            stat({ acs: 250, vlrRating: 1.2, firstKills: 3, firstDeaths: 1, trades: t }),
            stat({ acs: 150, vlrRating: NaN, firstKills: 1, firstDeaths: 2 }),
          ],
        }),
        scoreGame(13, 7, { map: 'Split' }), // no stats: no opening rounds
      ]
    );
    const s = byMap.Split;
    expect(s.acsSum).toBe(400);
    expect(s.acsCount).toBe(2);
    expect(s.vlrSum).toBeCloseTo(1.2);
    expect(s.vlrCount).toBe(1);
    expect(s.firstKills).toBe(4);
    expect(s.firstDeaths).toBe(3);
    expect(s.openingRounds).toBe(20);
    expect(s.trades).toEqual(t);
  });

  it('picks the top comp by win rate, then plays', () => {
    const comp = (agents: string[]) => agents.map((agent, i) => stat({ playerId: `p${i}`, agent }));
    const A = ['Jett', 'Sova', 'Omen', 'Killjoy', 'Sage'];
    const B = ['Raze', 'Fade', 'Viper', 'Cypher', 'Skye'];
    const C = ['Neon', 'Breach', 'Astra', 'Chamber', 'Gekko'];
    const { byMap } = computeMapAggregates(
      [],
      [
        scoreGame(13, 5, { map: 'Icebox', stats: comp(A) }),
        scoreGame(5, 13, { map: 'Icebox', stats: comp(A) }),
        scoreGame(13, 5, { map: 'Icebox', stats: comp(B) }),
        scoreGame(13, 5, { map: 'Pearl', stats: comp(B) }),
        scoreGame(13, 5, { map: 'Pearl', stats: comp(C) }),
        scoreGame(13, 5, { map: 'Pearl', stats: comp(C) }),
        scoreGame(13, 5, { map: 'Breeze', stats: comp(A).slice(0, 4) }), // not a full comp
      ]
    );
    expect(byMap.Icebox.topComp).toEqual({ agents: [...B].sort(), wins: 1, total: 1 });
    expect(byMap.Pearl.topComp).toEqual({ agents: [...C].sort(), wins: 2, total: 2 });
    expect(byMap.Breeze.topComp).toBeNull();
  });

  it('holds its invariants on the guest sample', () => {
    seedRandom(3);
    const { series: ser, games } = sampleState();
    const { byMap, ourPickTotal } = computeMapAggregates(ser, games);
    let plays = 0;
    let picks = 0;
    for (const m of MAPS) {
      const a = byMap[m];
      plays += a.plays;
      picks += a.ourPickCount;
      expect(a.wins + a.losses).toBeLessThanOrEqual(a.plays);
      expect(a.attackPistol.wins).toBeLessThanOrEqual(a.attackPistol.total);
      expect(a.acsCount).toBeGreaterThanOrEqual(a.vlrCount);
      if (a.topComp) expect(a.topComp.agents).toHaveLength(5);
    }
    expect(plays).toBe(games.length);
    expect(picks).toBe(ourPickTotal);
    const po = computePickOutcomes(ser, games);
    const decided = po.ourPick.wins + po.ourPick.losses + po.enemyPick.wins + po.enemyPick.losses + po.decider.wins + po.decider.losses;
    expect(decided).toBeLessThanOrEqual(games.length);
  });
});
