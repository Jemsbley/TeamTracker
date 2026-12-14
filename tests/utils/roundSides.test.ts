import { describe, expect, it } from 'vitest';
import type { Game, Side } from '../../src/types';
import { aggregateEconomy, sideInRound, sideOfRound } from '../../src/utils/rounds';
import { detectRoundSides, SPAWN_WINDOW_MS } from '../../src/utils/roundSides';
import { parseTrackerMatch, projectRoundsForTeam } from '../../src/utils/trackerImport';
import { withTrackerDerived } from '../../src/utils/trackerDerived';
import { game, rounds, stat, trackerMatch, type TPlayer } from './fixtures';

/* -------------------------------------------------------------- raw builder */

type Pt = { x: number; y: number };
type RawRound = {
  /** Red's tracker-recorded side this round; omitted = tracker didn't say. */
  redSide?: 'attacker' | 'defender';
  winner?: 'Red' | 'Blue';
  result?: 'Elimination' | 'Time' | 'Defuse' | 'Detonate';
  planter?: string;
  /** The round's first kill: when, and where Red's two players stood. */
  firstKill?: { t: number; redAt: Pt };
  /** Out-of-order round number, to check ordering; defaults to position + 1. */
  n?: number;
};

const RED = ['red1#R', 'red2#R'];
const BLUE = ['blue1#B', 'blue2#B'];

/** A tracker.gg-shaped response with exactly the evidence each round lists.
 * Red is "us" throughout. */
function raw(rs: RawRound[]) {
  const segments: Array<Record<string, unknown>> = [];
  for (const id of RED) segments.push({ type: 'player-summary', attributes: { platformUserIdentifier: id }, metadata: { teamId: 'Red' } });
  for (const id of BLUE) segments.push({ type: 'player-summary', attributes: { platformUserIdentifier: id }, metadata: { teamId: 'Blue' } });
  rs.forEach((r, i) => {
    const round = r.n ?? i + 1;
    segments.push({
      type: 'round-summary',
      attributes: { round },
      metadata: { plant: r.planter ? { platformUserIdentifier: r.planter, roundTime: 50_000, site: 'A' } : null },
      stats: {
        winningTeam: { value: r.winner ?? 'Red' },
        roundResult: { value: r.result ?? 'Elimination' },
      },
    });
    for (const [team, ids] of [['Red', RED], ['Blue', BLUE]] as const) {
      for (const id of ids) {
        const side = r.redSide && (team === 'Red' ? r.redSide : r.redSide === 'attacker' ? 'defender' : 'attacker');
        segments.push({
          type: 'player-round',
          attributes: { round, platformUserIdentifier: id },
          metadata: { teamId: team, ...(side ? { teamSide: side } : {}) },
        });
      }
    }
    if (r.firstKill) {
      segments.push({
        type: 'player-round-kills',
        attributes: { round, platformUserIdentifier: RED[0], opponentPlatformUserIdentifier: BLUE[0] },
        metadata: {
          roundTime: r.firstKill.t,
          playerLocations: [
            { platformUserIdentifier: RED[0], location: r.firstKill.redAt },
            { platformUserIdentifier: RED[1], location: { x: r.firstKill.redAt.x + 2, y: r.firstKill.redAt.y + 2 } },
            { platformUserIdentifier: BLUE[1], location: { x: 5000, y: 5000 } },
          ],
        },
      });
    }
  });
  return { data: { segments } };
}

const ATTACK_SPAWN = { x: 0, y: 0 };
const DEFENSE_SPAWN = { x: 1000, y: 1000 };

/* ----------------------------------------------------------- detection */

describe('detectRoundSides', () => {
  it("reads tracker's recorded side for each round, overtime included", () => {
    // Starting on attack, then a 25th round tracker says we also attacked,
    // which a fixed alternation rule would get wrong.
    const rs: RawRound[] = Array.from({ length: 25 }, (_, i) => ({
      redSide: i < 12 ? 'attacker' : i < 24 ? 'defender' : 'attacker',
    }));
    const sides = detectRoundSides(raw(rs), 'Red');
    expect(sides).toHaveLength(25);
    expect(sides[0]).toBe('Attack');
    expect(sides[12]).toBe('Defense');
    expect(sides[24]).toBe('Attack');
    expect(sideOfRound(24, 'Attack')).toBe('Defense'); // the old assumption
  });

  it("reads the other team's view for Blue", () => {
    expect(detectRoundSides(raw([{ redSide: 'attacker' }]), 'Blue')).toEqual(['Defense']);
  });

  it('knows the planting team attacked', () => {
    expect(detectRoundSides(raw([{ planter: RED[1] }, { planter: BLUE[0] }]), 'Red')).toEqual(['Attack', 'Defense']);
  });

  it('knows a round won on time or by defuse was won by the defenders', () => {
    const rs: RawRound[] = [
      { winner: 'Red', result: 'Time' },
      { winner: 'Blue', result: 'Time' },
      { winner: 'Red', result: 'Defuse' },
      { winner: 'Blue', result: 'Defuse' },
    ];
    expect(detectRoundSides(raw(rs), 'Red')).toEqual(['Defense', 'Attack', 'Defense', 'Attack']);
  });

  it('knows a detonation was won by the attackers', () => {
    expect(detectRoundSides(raw([{ winner: 'Red', result: 'Detonate' }, { winner: 'Blue', result: 'Detonate' }]), 'Red')).toEqual([
      'Attack',
      'Defense',
    ]);
  });

  it('cannot tell from an elimination alone', () => {
    expect(detectRoundSides(raw([{ winner: 'Red', result: 'Elimination' }]), 'Red')).toEqual([undefined]);
  });

  it('tells the side from where we spawned when the first kill came within 10 seconds', () => {
    const rs: RawRound[] = [
      { redSide: 'attacker', firstKill: { t: 4000, redAt: ATTACK_SPAWN } },
      { redSide: 'defender', firstKill: { t: 6000, redAt: DEFENSE_SPAWN } },
      { firstKill: { t: 5000, redAt: { x: 950, y: 980 } } }, // near the defender spawn
      { firstKill: { t: 9000, redAt: { x: 40, y: 10 } } }, // near the attacker spawn
    ];
    expect(detectRoundSides(raw(rs), 'Red')).toEqual(['Attack', 'Defense', 'Defense', 'Attack']);
  });

  it('ignores a first kill later than 10 seconds: players have moved by then', () => {
    const rs: RawRound[] = [
      { redSide: 'attacker', firstKill: { t: 4000, redAt: ATTACK_SPAWN } },
      { redSide: 'defender', firstKill: { t: 4000, redAt: DEFENSE_SPAWN } },
      { firstKill: { t: SPAWN_WINDOW_MS + 1, redAt: DEFENSE_SPAWN } },
    ];
    expect(detectRoundSides(raw(rs), 'Red')[2]).toBeUndefined();
  });

  it('needs a known round on each side before judging by position', () => {
    const rs: RawRound[] = [
      { redSide: 'attacker', firstKill: { t: 4000, redAt: ATTACK_SPAWN } },
      { firstKill: { t: 4000, redAt: ATTACK_SPAWN } },
    ];
    expect(detectRoundSides(raw(rs), 'Red')[1]).toBeUndefined();
  });

  it('prefers stronger evidence: the recorded side beats a plant', () => {
    // A plant by Blue would say we defended; tracker says we attacked.
    expect(detectRoundSides(raw([{ redSide: 'attacker', planter: BLUE[0] }]), 'Red')).toEqual(['Attack']);
  });

  it('prefers a plant over how the round ended', () => {
    // Red planted (attack) even though the round was won by Blue on time.
    expect(detectRoundSides(raw([{ planter: RED[0], winner: 'Blue', result: 'Time' }]), 'Red')).toEqual(['Attack']);
  });

  it('returns sides in round order even when segments are not', () => {
    const rs: RawRound[] = [
      { n: 2, redSide: 'defender' },
      { n: 1, redSide: 'attacker' },
    ];
    expect(detectRoundSides(raw(rs), 'Red')).toEqual(['Attack', 'Defense']);
  });

  it('returns nothing for input that is not a tracker.gg match', () => {
    expect(detectRoundSides(null, 'Red')).toEqual([]);
    expect(detectRoundSides({ data: {} }, 'Red')).toEqual([]);
    expect(detectRoundSides('nope', 'Red')).toEqual([]);
  });
});

/* ------------------------------------------------------- using the sides */

describe('sideInRound', () => {
  it('uses the side recorded on the round first', () => {
    const g = game({ startingSide: 'Attack', rounds: [{ result: 'W', side: 'Defense' }] });
    expect(sideInRound(g, 0)).toBe('Defense');
  });

  it('falls back to the starting side and the usual alternation', () => {
    const g = game({ startingSide: 'Attack', rounds: rounds('W'.repeat(26)) });
    expect(sideInRound(g, 0)).toBe('Attack');
    expect(sideInRound(g, 12)).toBe('Defense');
    expect(sideInRound(g, 24)).toBe(sideOfRound(24, 'Attack'));
  });

  it('is undefined when neither is known', () => {
    expect(sideInRound(game({ rounds: rounds('W') }), 0)).toBeUndefined();
  });
});

describe('round economy uses recorded overtime sides', () => {
  it('counts an overtime round on the side the match recorded', () => {
    const regulation = rounds('W'.repeat(24));
    const base = { startingSide: 'Attack' as Side };
    const byRule = aggregateEconomy([game({ ...base, rounds: [...regulation, { result: 'W' }] })]);
    const recorded = aggregateEconomy([game({ ...base, rounds: [...regulation, { result: 'W', side: 'Attack' }] })]);
    // The rule puts round 25 on defense; the recorded side says attack.
    expect(byRule.attack.rounds).toBe(12);
    expect(byRule.defense.rounds).toBe(13);
    expect(recorded.attack.rounds).toBe(13);
    expect(recorded.defense.rounds).toBe(12);
  });
});

/* ------------------------------------------------------------ import path */

const players: TPlayer[] = [
  { id: 'Ace#1', team: 'Red', agent: 'Jett' },
  { id: 'Bolt#2', team: 'Red', agent: 'Sova' },
  { id: 'Cat#3', team: 'Blue', agent: 'Omen' },
  { id: 'Dot#4', team: 'Blue', agent: 'Sage' },
];

/** A 26-round match (overtime) where tracker shows Red attacking in round 25,
 * unlike the alternation rule. */
function overtimeMatch() {
  const m = trackerMatch({
    players,
    redStarts: 'attacker',
    rounds: Array.from({ length: 26 }, (_, i) => ({ winner: i % 2 === 0 ? ('Red' as const) : ('Blue' as const) })),
  });
  for (const seg of m.data.segments) {
    const attrs = seg.attributes as { round?: number };
    const meta = seg.metadata as { teamId?: string; teamSide?: string };
    if (seg.type === 'player-round' && attrs.round === 25) {
      meta.teamSide = meta.teamId === 'Red' ? 'attacker' : 'defender';
    }
  }
  return m;
}

describe('importing a match records each round’s side', () => {
  it('stores the side tracker shows for every round, overtime included', () => {
    const result = parseTrackerMatch(overtimeMatch());
    const { rounds: ours, startingSide } = projectRoundsForTeam(result, 'Red');
    expect(startingSide).toBe('Attack');
    expect(ours.map((r) => r.side)).toEqual([
      ...Array(12).fill('Attack'),
      ...Array(12).fill('Defense'),
      'Attack',
      'Attack',
    ]);
    // The other team sees the mirror image.
    const theirs = projectRoundsForTeam(result, 'Blue').rounds;
    expect(theirs[24].side).toBe('Defense');
  });
});

describe('games imported before rounds carried a side', () => {
  it('get their sides from the stored match when loaded', () => {
    const raw = overtimeMatch();
    const old: Game = game({
      rawJson: raw,
      startingSide: 'Attack',
      rounds: rounds('WL'.repeat(13)), // Red won the odd rounds, as in the match
      stats: [stat({ playerId: 'p-ace', agent: 'Jett' }), stat({ playerId: 'p-bolt', agent: 'Sova' })],
    });
    const loaded = withTrackerDerived(old);
    expect(loaded.rounds?.[24].side).toBe('Attack');
    expect(loaded.rounds?.[0].side).toBe('Attack');
    expect(loaded.rounds?.[12].side).toBe('Defense');
    expect(old.rounds?.[24].side).toBeUndefined(); // input untouched
  });

  it('keep a side that is already recorded', () => {
    const recorded = rounds('WL'.repeat(13));
    recorded[24] = { ...recorded[24], side: 'Defense' };
    const old: Game = game({
      rawJson: overtimeMatch(),
      startingSide: 'Attack',
      rounds: recorded,
      stats: [stat({ playerId: 'p-ace', agent: 'Jett' })],
    });
    expect(withTrackerDerived(old).rounds?.[24].side).toBe('Defense');
  });
});
