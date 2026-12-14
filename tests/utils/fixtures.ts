/**
 * Small hand-made fixtures for the pure-logic tests. Every builder takes
 * overrides so a test states only what it cares about, and the defaults are
 * round numbers so expected values can be worked out by hand.
 */
import type { Game, GameStat, Round, Series, Side, ValorantMap } from '../../src/types';

/* ------------------------------------------------------------- app records */

let nextId = 0;
const freshId = (prefix: string) => `${prefix}-${++nextId}`;

/** A stat line with zeroed numbers (acs 200, 10/10/5 by default). */
export function stat(overrides: Partial<GameStat> = {}): GameStat {
  return {
    playerId: 'p1',
    agent: 'Jett',
    acs: 200,
    hsPercent: 20,
    kills: 10,
    deaths: 10,
    assists: 5,
    damageDelta: 0,
    adr: 130,
    kastPercent: 70,
    firstKills: 2,
    firstDeaths: 2,
    multikills: 1,
    ...overrides,
  };
}

export function game(overrides: Partial<Game> = {}): Game {
  return {
    id: freshId('g'),
    seriesId: 's1',
    map: 'Ascent',
    date: '2026-10-01',
    stats: [],
    ...overrides,
  };
}

export function series(overrides: Partial<Series> = {}): Series {
  return {
    id: freshId('s'),
    rosterId: 'r1',
    opponent: 'Opp',
    date: '2026-10-01',
    ...overrides,
  };
}

/**
 * Rounds from a compact string: W/L per round, '-' for a round not entered
 * yet. Spaces are ignored, so halves can be written apart: "WWLLWWLLWWLL WWW".
 */
export function rounds(spec: string, extra: Partial<Round> = {}): Round[] {
  return spec
    .replace(/\s+/g, '')
    .split('')
    .map((c) => (c === '-' ? { ...extra } : { result: c as 'W' | 'L', ...extra }));
}

/** A game scored by hand (no round data). */
export function scoreGame(us: number, them: number, overrides: Partial<Game> = {}): Game {
  return game({ scoreFor: us, scoreAgainst: them, ...overrides });
}

/* ---------------------------------------------------------- tracker.gg JSON */

export type TeamColor = 'Red' | 'Blue';

export type TPlayer = {
  id: string; // "Name#TAG"
  team: TeamColor;
  agent: string;
  /** player-summary stats; anything missing is omitted from the segment. */
  stats?: Record<string, number>;
  /** player-summary metadata.tags, e.g. clutch tags. */
  tags?: Array<{ key: string; rounds: number[] }>;
};

export type TKill = {
  t: number;
  killer: string;
  victim: string;
  killerLoc?: { x: number; y: number };
  victimLoc?: { x: number; y: number };
  view?: number;
  bomb?: boolean;
};

export type TRound = {
  winner: TeamColor;
  plant?: { roundTime: number; site?: string } | null;
  kills?: TKill[];
  /** Per-player loadout value this round; defaults to 3900 for everyone. */
  loadout?: Partial<Record<string, number>>;
  /** Per-player per-round line stats (kills/deaths/assists) on player-round. */
  lines?: Partial<Record<string, { kills?: number; deaths?: number; assists?: number }>>;
  damage?: Array<{ from: string; to: string; dmg: number }>;
};

export const MAP_DETAILS = {
  xMultiplier: 0.0001,
  yMultiplier: -0.0001,
  xScalarToAdd: 0.5,
  yScalarToAdd: 0.25,
};

const v = (value: number) => ({ value });

/**
 * A tracker.gg match API response with the segment types the app reads.
 * Red is the attacker in rounds 1-12 (unless `redStarts` says otherwise) and
 * sides swap at round 13 and every OT round.
 */
export function trackerMatch(opts: {
  id?: string;
  map?: string;
  dateStarted?: string;
  modeKey?: string;
  players: TPlayer[];
  rounds: TRound[];
  redStarts?: 'attacker' | 'defender';
  mapDetails?: typeof MAP_DETAILS | null;
}): {
  data: {
    attributes: { id: string };
    metadata: Record<string, unknown>;
    segments: Array<Record<string, unknown>>;
  };
} {
  const redStarts = opts.redStarts ?? 'attacker';
  const other = (s: 'attacker' | 'defender') => (s === 'attacker' ? 'defender' : 'attacker');
  const sideOf = (team: TeamColor, roundNum: number): 'attacker' | 'defender' => {
    const idx = roundNum - 1;
    let red: 'attacker' | 'defender';
    if (idx < 12) red = redStarts;
    else if (idx < 24) red = other(redStarts);
    else red = (idx - 24) % 2 === 0 ? other(redStarts) : redStarts;
    return team === 'Red' ? red : other(red);
  };

  const segments: Array<Record<string, unknown>> = [];
  const won = { Red: 0, Blue: 0 };
  opts.rounds.forEach((r) => (won[r.winner] += 1));
  for (const team of ['Red', 'Blue'] as const) {
    segments.push({
      type: 'team-summary',
      attributes: { teamId: team },
      metadata: {},
      stats: { roundsWon: v(won[team]), roundsLost: v(opts.rounds.length - won[team]) },
    });
  }
  for (const p of opts.players) {
    const stats: Record<string, { value: number }> = {};
    for (const [k, n] of Object.entries(p.stats ?? {})) stats[k] = v(n);
    segments.push({
      type: 'player-summary',
      attributes: { platformUserIdentifier: p.id },
      metadata: { teamId: p.team, agentName: p.agent, tags: p.tags ?? [] },
      stats,
    });
  }
  const loc = { x: 1000, y: 2000 };
  opts.rounds.forEach((r, i) => {
    const roundNum = i + 1;
    segments.push({
      type: 'round-summary',
      attributes: { round: roundNum },
      metadata: { plant: r.plant ?? null },
      stats: { winningTeam: { value: r.winner } },
    });
    for (const p of opts.players) {
      const line = r.lines?.[p.id] ?? {};
      segments.push({
        type: 'player-round',
        attributes: { round: roundNum, platformUserIdentifier: p.id },
        metadata: { teamId: p.team, teamSide: sideOf(p.team, roundNum), agentName: p.agent },
        stats: {
          loadoutValue: v(r.loadout?.[p.id] ?? 3900),
          kills: v(line.kills ?? 0),
          deaths: v(line.deaths ?? 0),
          assists: v(line.assists ?? 0),
        },
      });
    }
    for (const k of r.kills ?? []) {
      segments.push({
        type: 'player-round-kills',
        attributes: {
          round: roundNum,
          platformUserIdentifier: k.killer,
          opponentPlatformUserIdentifier: k.victim,
        },
        metadata: {
          roundTime: k.t,
          playerLocations: [
            {
              platformUserIdentifier: k.killer,
              location: k.killerLoc ?? loc,
              ...(k.view !== undefined ? { viewRadians: k.view } : {}),
            },
          ],
          opponentLocation: k.victimLoc ?? { x: 1500, y: 2500 },
          finishingDamage: { damageType: k.bomb ? 'Bomb' : 'Weapon' },
        },
        stats: {},
      });
    }
    for (const d of r.damage ?? []) {
      segments.push({
        type: 'player-round-damage',
        attributes: {
          round: roundNum,
          platformUserIdentifier: d.from,
          opponentPlatformUserIdentifier: d.to,
        },
        metadata: {},
        stats: { damage: v(d.dmg) },
      });
    }
  });

  const metadata: Record<string, unknown> = {
    map: 'map-uuid',
    mapName: opts.map ?? 'Ascent',
    dateStarted: opts.dateStarted ?? '2026-10-01T18:00:00.000Z',
    modeKey: opts.modeKey ?? 'bomb',
  };
  if (opts.mapDetails !== null) metadata.mapDetails = opts.mapDetails ?? MAP_DETAILS;
  return { data: { attributes: { id: opts.id ?? 'match-1' }, metadata, segments } };
}

export const RED = ['Ace#NA1', 'Bolt#NA1', 'Cinder#NA1', 'Dusk#NA1', 'Echo#NA1'];
export const BLUE = ['Fox#EU1', 'Gale#EU1', 'Haze#EU1', 'Iris#EU1', 'Jinx#EU1'];
export const RED_AGENTS = ['Jett', 'Sova', 'Omen', 'Killjoy', 'Kayo'];
export const BLUE_AGENTS = ['Raze', 'Fade', 'Viper', 'Cypher', 'Skye'];

/** Ten players, Red and Blue, with simple summary stats. */
export function tenPlayers(statsFor: (id: string, team: TeamColor) => Record<string, number> = () => ({})): TPlayer[] {
  return [
    ...RED.map((id, i) => ({ id, team: 'Red' as const, agent: RED_AGENTS[i], stats: statsFor(id, 'Red') })),
    ...BLUE.map((id, i) => ({ id, team: 'Blue' as const, agent: BLUE_AGENTS[i], stats: statsFor(id, 'Blue') })),
  ];
}

/** Our side's starting side given that Red starts on `redStarts`. */
export function startSide(team: TeamColor, redStarts: 'attacker' | 'defender' = 'attacker'): Side {
  const redAttack = redStarts === 'attacker';
  return (team === 'Red') === redAttack ? 'Attack' : 'Defense';
}

export type { ValorantMap };
