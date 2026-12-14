import type { Side } from '../types';
import { str, teamOf, type RawSegment, type TeamColor } from './roundPct';

/** A first kill this early (ms into the round) still shows where each team
 * spawned: nobody has had time to rotate. */
export const SPAWN_WINDOW_MS = 10_000;

type Point = { x: number; y: number };

function segmentsOf(raw: unknown): RawSegment[] {
  const segments = (raw as { data?: { segments?: unknown } } | null)?.data?.segments;
  return Array.isArray(segments) ? (segments as RawSegment[]) : [];
}

const roundOf = (s: RawSegment) => Number(s.attributes?.round);

function isPoint(v: unknown): v is Point {
  const p = v as Point | null;
  return !!p && typeof p.x === 'number' && typeof p.y === 'number';
}

function mean(points: Point[]): Point | null {
  if (points.length === 0) return null;
  return {
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
  };
}

const dist2 = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/**
 * The side `us` played in every round of a tracker.gg match response, in
 * round order (index-aligned with Game.rounds), or undefined where nothing in
 * the match says. Nothing is assumed from the round number, so overtime
 * rounds are read from what happened in them. Evidence, strongest first:
 *
 * 1. tracker's own per-round side for our players (`teamSide`).
 * 2. A plant: attackers always plant, so the planter's team attacked.
 * 3. How the round ended: won on time or by defusing means the winner
 *    defended; a detonation means the winner attacked.
 * 4. Where we spawned: in a round whose first kill came within the first
 *    10 seconds, our players' positions at that kill are compared with the
 *    same moment in rounds of this match whose side is already known.
 */
export function detectRoundSides(raw: unknown, us: TeamColor): Array<Side | undefined> {
  const segs = segmentsOf(raw);
  const roundNums = segs
    .filter((s) => s.type === 'round-summary')
    .map(roundOf)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  // Each player's team: per round where known, else for the whole match.
  const teamByRoundPlayer = new Map<string, TeamColor>();
  const teamByPlayer = new Map<string, TeamColor>();
  const sides = new Map<number, Side>();
  for (const s of segs) {
    if (s.type !== 'player-round' && s.type !== 'player-summary') continue;
    const id = str(s.attributes?.platformUserIdentifier);
    const team = teamOf(s.metadata?.teamId);
    if (!id || !team) continue;
    if (!teamByPlayer.has(id)) teamByPlayer.set(id, team);
    if (s.type !== 'player-round') continue;
    teamByRoundPlayer.set(`${roundOf(s)}:${id}`, team);
    // 1. tracker's recorded side.
    const side = s.metadata?.teamSide;
    if (team === us && (side === 'attacker' || side === 'defender') && !sides.has(roundOf(s))) {
      sides.set(roundOf(s), side === 'attacker' ? 'Attack' : 'Defense');
    }
  }
  const teamIn = (round: number, id: string) =>
    teamByRoundPlayer.get(`${round}:${id}`) ?? teamByPlayer.get(id) ?? null;
  const ourSideIfAttackers = (team: TeamColor): Side => (team === us ? 'Attack' : 'Defense');

  for (const s of segs) {
    if (s.type !== 'round-summary') continue;
    const round = roundOf(s);
    if (sides.has(round)) continue;
    // 2. The planter's team attacked.
    const plant = s.metadata?.plant as { platformUserIdentifier?: unknown } | null | undefined;
    const planterTeam = plant ? teamIn(round, str(plant.platformUserIdentifier)) : null;
    if (planterTeam) {
      sides.set(round, ourSideIfAttackers(planterTeam));
      continue;
    }
    // 3. The end of the round.
    const result = (s.stats?.roundResult as { value?: unknown } | undefined)?.value;
    const winner = teamOf((s.stats?.winningTeam as { value?: unknown } | undefined)?.value);
    if (!winner) continue;
    if (result === 'Time' || result === 'Defuse') {
      sides.set(round, winner === us ? 'Defense' : 'Attack');
    } else if (result === 'Detonate') {
      sides.set(round, ourSideIfAttackers(winner));
    }
  }

  // 4. Spawn positions, learned from this match's known rounds.
  const spawnByRound = new Map<number, { t: number; at: Point }>();
  for (const s of segs) {
    if (s.type !== 'player-round-kills') continue;
    const round = roundOf(s);
    const meta = s.metadata as { roundTime?: unknown; playerLocations?: unknown } | undefined;
    const t = typeof meta?.roundTime === 'number' ? meta.roundTime : NaN;
    if (!(t <= SPAWN_WINDOW_MS) || !Array.isArray(meta?.playerLocations)) continue;
    const prior = spawnByRound.get(round);
    if (prior && prior.t <= t) continue; // only the round's first kill
    const ours = (meta.playerLocations as Array<{ platformUserIdentifier?: unknown; location?: unknown }>)
      .filter((l) => teamIn(round, str(l.platformUserIdentifier)) === us && isPoint(l.location))
      .map((l) => l.location as Point);
    const at = mean(ours);
    if (at) spawnByRound.set(round, { t, at });
  }
  const byKnownSide: Record<Side, Point[]> = { Attack: [], Defense: [] };
  for (const [round, { at }] of spawnByRound) {
    const side = sides.get(round);
    if (side) byKnownSide[side].push(at);
  }
  const attackSpawn = mean(byKnownSide.Attack);
  const defenseSpawn = mean(byKnownSide.Defense);
  if (attackSpawn && defenseSpawn) {
    for (const [round, { at }] of spawnByRound) {
      if (sides.has(round)) continue;
      sides.set(round, dist2(at, attackSpawn) <= dist2(at, defenseSpawn) ? 'Attack' : 'Defense');
    }
  }

  return roundNums.map((n) => sides.get(n));
}
