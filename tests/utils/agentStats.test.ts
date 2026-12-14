import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/constants';
import { computeAgentStats } from '../../src/utils/agentStats';
import type { Player, TradeCounts } from '../../src/types';
import { seedRandom, sampleState } from '../helpers';
import { scoreGame, stat } from './fixtures';

const players: Player[] = [
  { id: 'p1', rosterId: 'r', name: 'Ace', isMainRoster: true },
  { id: 'p2', rosterId: 'r', name: 'Bolt', isMainRoster: true },
];

const t = (kills: number, killsTraded: number): TradeCounts => ({
  kills, killsTraded, deaths: 0, deathsTraded: 0, firstKills: 0, firstKillsTraded: 0, firstDeaths: 0, firstDeathsTraded: 0,
});

describe('computeAgentStats', () => {
  const games = [
    scoreGame(13, 5, {
      map: 'Bind',
      stats: [
        stat({ playerId: 'p1', agent: 'Jett', acs: 300, vlrRating: 1.4, abilities: { c: 10, q: 20, e: 30, x: 2, rounds: 20 }, trades: t(10, 2) }),
        stat({ playerId: 'p2', agent: 'Omen', acs: 200 }),
        stat({ playerId: 'p3', agent: 'Sova', acs: 150 }),
      ],
    }),
    scoreGame(5, 13, {
      map: 'Bind',
      stats: [stat({ playerId: 'p2', agent: 'Jett', acs: 100 }), stat({ playerId: 'p1', agent: 'Omen', acs: 220 })],
    }),
    scoreGame(13, 9, {
      map: 'Haven',
      stats: [
        stat({ playerId: 'p1', agent: 'Jett', acs: 260, abilities: { c: 4, q: 4, e: 4, x: 1, rounds: 20 }, trades: t(6, 0) }),
        stat({ playerId: 'p2', agent: 'Sova', acs: 180 }),
      ],
    }),
    scoreGame(13, 9, { map: 'Haven', stats: [stat({ playerId: 'p2', agent: 'Sova', acs: 180 })] }),
  ];
  const out = computeAgentStats(games, players);
  const byAgent = Object.fromEntries(out.map((a) => [a.agent, a]));

  it('returns one row per agent played, most selected first', () => {
    expect(out.map((a) => a.agent).sort()).toEqual(['Jett', 'Omen', 'Sova']);
    expect(out[0].selections).toBe(3);
    for (let i = 1; i < out.length; i++) expect(out[i - 1].selections).toBeGreaterThanOrEqual(out[i].selections);
  });

  it('counts selections and wins per map, against total games on the map', () => {
    const jett = byAgent.Jett;
    expect(jett.selections).toBe(3);
    expect(jett.byMap).toHaveLength(MAPS.length);
    const bind = jett.byMap.find((m) => m.map === 'Bind')!;
    const haven = jett.byMap.find((m) => m.map === 'Haven')!;
    expect(bind).toEqual({ map: 'Bind', selectionsOnMap: 2, totalGamesOnMap: 2, wins: 1 });
    expect(haven).toEqual({ map: 'Haven', selectionsOnMap: 1, totalGamesOnMap: 2, wins: 1 });
    expect(jett.byMap.find((m) => m.map === 'Ascent')).toEqual({ map: 'Ascent', selectionsOnMap: 0, totalGamesOnMap: 0, wins: 0 });
  });

  it('averages ACS and VLR over the agent\'s stat lines', () => {
    expect(byAgent.Jett.avgAcs).toBeCloseTo((300 + 100 + 260) / 3);
    expect(byAgent.Jett.avgVlr).toBeCloseTo(1.4);
    expect(byAgent.Omen.avgVlr).toBeNaN();
  });

  it('picks the best player by average ACS on the agent, with their name', () => {
    expect(byAgent.Jett.bestPlayer).toMatchObject({ playerId: 'p1', name: 'Ace', avgAcs: 280, games: 2 });
    expect(byAgent.Jett.bestPlayer!.avgVlr).toBeCloseTo(1.4);
    expect(byAgent.Omen.bestPlayer).toMatchObject({ playerId: 'p1', avgAcs: 220, games: 1 });
    // p3 isn't on the roster.
    expect(byAgent.Sova.bestPlayer).toMatchObject({ playerId: 'p2', avgAcs: 180, games: 2 });
  });

  it('names an unknown best player "?"', () => {
    const [only] = computeAgentStats([scoreGame(13, 0, { stats: [stat({ playerId: 'ghost', agent: 'Neon' })] })], players);
    expect(only.bestPlayer!.name).toBe('?');
  });

  it('pools ability casts and trades, null when none recorded', () => {
    expect(byAgent.Jett.abilities).toMatchObject({ c: 14 / 40, q: 24 / 40, e: 34 / 40, x: 1.5, rounds: 40, maps: 2 });
    expect(byAgent.Jett.trades).toEqual(t(16, 2));
    expect(byAgent.Omen.abilities).toBeNull();
    expect(byAgent.Omen.trades).toBeNull();
  });

  it('ranks the top two partners by win rate, then games together, then name', () => {
    // Jett: with Omen 1/2, with Sova 2/2.
    expect(byAgent.Jett.topPartners).toEqual([
      { agent: 'Sova', wins: 2, total: 2 },
      { agent: 'Omen', wins: 1, total: 2 },
    ]);
    // Omen: with Jett 1/2, with Sova 1/1.
    expect(byAgent.Omen.topPartners).toEqual([
      { agent: 'Sova', wins: 1, total: 1 },
      { agent: 'Jett', wins: 1, total: 2 },
    ]);
  });

  it('breaks partner ties alphabetically and keeps only two', () => {
    const g = scoreGame(13, 5, {
      stats: ['Viper', 'Cypher', 'Breach', 'Astra'].map((agent, i) => stat({ playerId: `x${i}`, agent })),
    });
    const viper = computeAgentStats([g], []).find((a) => a.agent === 'Viper')!;
    expect(viper.topPartners.map((p) => p.agent)).toEqual(['Astra', 'Breach']);
  });

  it('is empty for no games, and ignores blank agents', () => {
    expect(computeAgentStats([], players)).toEqual([]);
    const out2 = computeAgentStats([scoreGame(13, 5, { stats: [stat({ agent: '' })] })], players);
    expect(out2).toEqual([]);
  });

  it('holds its invariants on the guest sample', () => {
    seedRandom(5);
    const s = sampleState();
    const rows = computeAgentStats(s.games, s.players);
    const lines = s.games.reduce((n, g) => n + g.stats.length, 0);
    let bestGames = 0;
    for (const r of rows) {
      expect(r.selections).toBe(r.byMap.reduce((n, m) => n + m.selectionsOnMap, 0));
      for (const m of r.byMap) {
        expect(m.wins).toBeLessThanOrEqual(m.selectionsOnMap);
        expect(m.selectionsOnMap).toBeLessThanOrEqual(m.totalGamesOnMap);
      }
      expect(Number.isFinite(r.avgAcs)).toBe(true);
      expect(r.topPartners.length).toBeLessThanOrEqual(2);
      bestGames += r.bestPlayer?.games ?? 0;
    }
    expect(bestGames).toBeLessThanOrEqual(lines);
  });
});
