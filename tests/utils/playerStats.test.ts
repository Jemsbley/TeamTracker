import { describe, expect, it } from 'vitest';
import { computePlayerStats } from '../../src/utils/playerStats';
import type { Round, TradeCounts } from '../../src/types';
import { seedRandom, sampleState } from '../helpers';
import { game, scoreGame, stat } from './fixtures';

const W = (o: Partial<Round> = {}): Round => ({ result: 'W', ...o });
const L = (o: Partial<Round> = {}): Round => ({ result: 'L', ...o });

const tr = (o: Partial<TradeCounts>): TradeCounts => ({
  kills: 0, killsTraded: 0, deaths: 0, deathsTraded: 0, firstKills: 0, firstKillsTraded: 0, firstDeaths: 0, firstDeathsTraded: 0, ...o,
});

describe('computePlayerStats', () => {
  const games = [
    // 20 rounds from the manual score.
    scoreGame(13, 7, {
      map: 'Bind',
      stats: [
        stat({ playerId: 'p1', agent: 'Jett', acs: 300, kills: 20, deaths: 10, firstKills: 4, firstDeaths: 2, vlrRating: 1.3, trades: tr({ deaths: 10, deathsTraded: 5 }) }),
        stat({ playerId: 'p2', agent: 'Omen', acs: 999 }),
      ],
    }),
    // 4 rounds from round data, two clutches by p1 (one won, one lost by result) and one by p2.
    game({
      map: 'Haven',
      rounds: [
        W({ clutch: true, clutchPlayerId: 'p1' }),
        L({ clutch: true, clutchPlayerId: 'p1' }),
        W({ clutch: true, clutchPlayerId: 'p2' }),
        W({ clutch: false, clutchPlayerId: 'p1' }),
      ],
      stats: [stat({ playerId: 'p1', agent: 'Jett', acs: 200, kills: 10, deaths: 10, firstKills: 0, firstDeaths: 2, adr: undefined })],
    }),
    // 10 rounds, on Raze.
    scoreGame(5, 5, {
      map: 'Bind',
      stats: [stat({ playerId: 'p1', agent: 'Raze', acs: 100, kills: 0, deaths: 10, firstKills: 1, firstDeaths: 1, abilities: { c: 5, q: 10, e: 10, x: 1, rounds: 10 } })],
    }),
  ];
  const { total, byAgent } = computePlayerStats(games, 'p1', '');

  it('totals every game the player played', () => {
    expect(total.selections).toBe(3);
    expect(total.acs).toBe(200);
    expect(total.kdr).toBe(1); // 30 / 30
    expect(total.adr).toBeCloseTo(260 / 3); // 130 + 0 + 130
  });

  it('puts first blood/death % over rounds played', () => {
    // 5 first kills, 5 first deaths, 20 + 4 + 10 = 34 rounds.
    expect(total.firstBloodPercent).toBeCloseTo((5 / 34) * 100);
    expect(total.firstDeathPercent).toBeCloseTo((5 / 34) * 100);
  });

  it('counts only the player\'s marked clutches', () => {
    expect(total.clutchPercent).toBe(50);
  });

  it('computes VLR and trade rates over lines that have them', () => {
    expect(total.vlrRating).toBeCloseTo(1.3);
    expect(total.deathTradePct).toBe(50);
    expect(total.killTradePct).toBeNaN();
  });

  it('pools ability casts', () => {
    expect(total.abilities).toMatchObject({ c: 0.5, q: 1, e: 1, x: 1, maps: 1, rounds: 10 });
  });

  it('picks the best map by average ACS', () => {
    // Bind: (300 + 100) / 2 = 200; Haven: 200. Bind is seen first and ties don't replace it.
    expect(total.bestMap).toMatchObject({ map: 'Bind', avgAcs: 200, games: 2 });
  });

  it('splits rows by agent, most played first', () => {
    expect(byAgent.map((r) => [r.agent, r.selections])).toEqual([
      ['Jett', 2],
      ['Raze', 1],
    ]);
    const jett = byAgent[0];
    expect(jett.acs).toBe(250);
    expect(jett.kdr).toBe(1.5);
    expect(jett.firstBloodPercent).toBeCloseTo((4 / 24) * 100);
    expect(jett.bestMap).toMatchObject({ map: 'Bind', avgAcs: 300 });
    expect(byAgent[1].abilities).not.toBeNull();
    expect(jett.abilities).toBeNull();
  });

  it('filters by map', () => {
    const { total: onHaven } = computePlayerStats(games, 'p1', 'Haven');
    expect(onHaven.selections).toBe(1);
    expect(onHaven.firstDeathPercent).toBe(50); // 2 / 4
    expect(onHaven.clutchPercent).toBe(50);
  });

  it('returns zeros (and NaN ratings) for a player with no games', () => {
    const { total: none, byAgent: rows } = computePlayerStats(games, 'nobody', '');
    expect(rows).toEqual([]);
    expect(none.selections).toBe(0);
    expect(none.acs).toBe(0);
    expect(none.vlrRating).toBeNaN();
    expect(none.bestMap).toBeNull();
    expect(none.firstBloodPercent).toBe(0);
  });

  it('uses kills as KDR with no deaths and 0% with no rounds', () => {
    const { total: t } = computePlayerStats([game({ stats: [stat({ kills: 4, deaths: 0 })] })], 'p1', '');
    expect(t.kdr).toBe(4);
    expect(t.firstBloodPercent).toBe(0);
    expect(t.clutchPercent).toBe(0);
  });

  it('gives finite numbers for every sample player', () => {
    seedRandom(9);
    const s = sampleState();
    for (const p of s.players) {
      const { total: t, byAgent: rows } = computePlayerStats(s.games, p.id, '');
      expect(rows.reduce((n, r) => n + r.selections, 0)).toBe(t.selections);
      for (const k of ['acs', 'kdr', 'firstBloodPercent', 'firstDeathPercent', 'clutchPercent'] as const) {
        expect(Number.isFinite(t[k])).toBe(true);
      }
      expect(t.clutchPercent).toBeLessThanOrEqual(100);
    }
  });
});
