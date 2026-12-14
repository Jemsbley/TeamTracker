import { newBlankStat } from '../src/store';
import type { AppState, Game, GameStat } from '../src/types';

/** A stat line with the given overrides on top of a blank one. */
export function stat(playerId: string, overrides: Partial<GameStat> = {}): GameStat {
  return { ...newBlankStat(playerId, 'Jett'), ...overrides };
}

/** A game with sensible defaults; pass what the test cares about. */
export function game(overrides: Partial<Game> & Pick<Game, 'id' | 'seriesId'>): Game {
  return {
    map: 'Ascent',
    date: '2026-10-01',
    scoreFor: 13,
    scoreAgainst: 7,
    stats: [],
    ...overrides,
  };
}

/**
 * A small hand-built dataset, so store and component tests don't depend on
 * the random sample:
 * - r1 "Varsity" (owner, primary): Alpha, Bravo (main), Charlie (sub);
 *   series s1 (Oct 1) and s2 (Nov 15)
 * - r2 "Academy" (owner): Delta; series s3 (Nov 20)
 * - r3 "Friends" (viewer only): series s4 (Nov 1)
 * - reports: sr1 (r1, Oct 5), sr2 (r2, Nov 25), sr3 (no roster, Nov 1),
 *   sr4 (r1, no createdAt)
 */
export function fixtureState(): AppState {
  return {
    rosters: [
      { id: 'r1', name: 'Varsity', isPrimary: true, myRole: 'owner' },
      { id: 'r2', name: 'Academy', myRole: 'owner' },
      { id: 'r3', name: 'Friends', myRole: 'viewer' },
    ],
    players: [
      { id: 'p1', rosterId: 'r1', name: 'Alpha', isMainRoster: true },
      { id: 'p2', rosterId: 'r1', name: 'Bravo', isMainRoster: true },
      { id: 'p3', rosterId: 'r1', name: 'Charlie', isMainRoster: false },
      { id: 'p4', rosterId: 'r2', name: 'Delta', isMainRoster: true },
    ],
    series: [
      { id: 's1', rosterId: 'r1', opponent: 'MIT', date: '2026-10-01', format: 'BO3' },
      { id: 's2', rosterId: 'r1', opponent: 'BU', date: '2026-11-15', format: 'BO1' },
      { id: 's3', rosterId: 'r2', opponent: 'Tufts', date: '2026-11-20', format: 'BO1' },
      { id: 's4', rosterId: 'r3', opponent: 'WPI', date: '2026-11-01', format: 'BO1' },
    ],
    games: [
      game({
        id: 'g1',
        seriesId: 's1',
        order: 1,
        map: 'Ascent',
        date: '2026-10-01',
        stats: [
          stat('p1', { acs: 300, kills: 20, deaths: 10, firstDeaths: 3 }),
          stat('p2', { acs: 200, kills: 15, deaths: 15, firstDeaths: 1 }),
          stat('p3', { acs: 150, kills: 10, deaths: 20, firstDeaths: 2 }),
        ],
      }),
      game({
        id: 'g2',
        seriesId: 's1',
        order: 2,
        map: 'Bind',
        date: '2026-10-01',
        stats: [stat('p1', { acs: 250 }), stat('p2', { acs: 210 })],
      }),
      game({
        id: 'g3',
        seriesId: 's2',
        order: 1,
        map: 'Haven',
        date: '2026-11-15',
        stats: [stat('p1'), stat('p3')],
      }),
      game({ id: 'g4', seriesId: 's3', order: 1, map: 'Lotus', date: '2026-11-20', stats: [stat('p4')] }),
      game({ id: 'g5', seriesId: 's4', order: 1, map: 'Split', date: '2026-11-01' }),
    ],
    scoutingReports: [
      { id: 'sr1', teamName: 'Opp One', rosterId: 'r1', createdAt: '2026-10-05', tags: [] },
      { id: 'sr2', teamName: 'Opp Two', rosterId: 'r2', createdAt: '2026-11-25', tags: [] },
      { id: 'sr3', teamName: 'Opp Three', rosterId: null, createdAt: '2026-11-01', tags: [] },
      { id: 'sr4', teamName: 'Opp Four', rosterId: 'r1', tags: [] },
    ],
  };
}

/** "METHOD /path" for each request a fetch mock received, in order. */
export function requests(fetchMock: { mock: { calls: unknown[][] } }): string[] {
  return fetchMock.mock.calls.map(([input, init]) => {
    const url = new URL(String(input));
    return `${(init as RequestInit | undefined)?.method ?? 'GET'} ${url.pathname}`;
  });
}

/** Parsed JSON body of the nth request a fetch mock received. */
export function requestBody(fetchMock: { mock: { calls: unknown[][] } }, n = 0): unknown {
  const init = fetchMock.mock.calls[n]?.[1] as RequestInit | undefined;
  return init?.body ? JSON.parse(String(init.body)) : undefined;
}
