import { describe, expect, it } from 'vitest';
import type { Game } from '../../src/types';
import { deriveTrackerPlayers, withTrackerDerived } from '../../src/utils/trackerDerived';
import { ZERO_TRADES } from '../../src/utils/trades';
import { BLUE, RED, game, rounds, stat, tenPlayers, trackerMatch, type TRound } from './fixtures';

const [ACE, BOLT, , , ECHO] = RED;
const [FOX, GALE] = BLUE;

/** Two rounds: Ace's kill on Fox is traded by Gale within 5s; Ace's summary
 * damage is 0 (tracker's bug) while the round feed shows 250 dealt. */
function sampleMatch() {
  return trackerMatch({
    players: tenPlayers((id): Record<string, number> =>
      id === ACE
        ? { kills: 1, assists: 0, damage: 0, grenadeCasts: 4, ability1Casts: 6, ability2Casts: 2, ultimateCasts: 1 }
        : id === BOLT
          ? { kills: 0, damage: 300, ultimateCasts: 0 }
          : id === GALE
            ? { kills: 1, damage: 200 }
            : id === RED[3]
              ? {}
              : { damage: 100 }
    ),
    rounds: [
      {
        winner: 'Red',
        kills: [
          { t: 1000, killer: ACE, victim: FOX },
          { t: 3000, killer: GALE, victim: ACE },
        ],
        damage: [
          { from: ACE, to: FOX, dmg: 150 },
          { from: FOX, to: ACE, dmg: 60 },
          { from: BOLT, to: ACE, dmg: 999 }, // team damage
          { from: ACE, to: ACE, dmg: 40 }, // self damage
        ],
      },
      { winner: 'Blue', damage: [{ from: ACE, to: GALE, dmg: 100 }] },
    ],
  });
}

describe('deriveTrackerPlayers', () => {
  it.each([[null], [undefined], [{}], [{ data: {} }], [{ data: { segments: 'x' } }], ['text']])(
    'returns null for %j',
    (raw) => {
      expect(deriveTrackerPlayers(raw)).toBeNull();
    }
  );

  it('returns null when there are no player summaries', () => {
    expect(deriveTrackerPlayers({ data: { segments: [] } })).toBeNull();
    expect(deriveTrackerPlayers(trackerMatch({ players: [], rounds: [{ winner: 'Red' }] }))).toBeNull();
  });

  it('keys every player by identifier with team and canonical agent', () => {
    const d = deriveTrackerPlayers(sampleMatch())!;
    expect(d.size).toBe(10);
    expect(d.get(ACE)).toMatchObject({ identifier: ACE, team: 'Red', agent: 'Jett' });
    expect(d.get(ECHO)!.agent).toBe('KAY/O');
    expect(d.get(FOX)!.team).toBe('Blue');
  });

  it('counts only damage to enemies, per round of the match', () => {
    const ace = deriveTrackerPlayers(sampleMatch())!.get(ACE)!;
    expect(ace.adr).toBe(125); // (150 + 100) / 2
    expect(ace.damageDelta).toBe(95); // (250 - 60) / 2
    const fox = deriveTrackerPlayers(sampleMatch())!.get(FOX)!;
    expect(fox.adr).toBe(30); // 60 / 2
    expect(fox.damageDelta).toBe(-45); // (60 - 150) / 2
  });

  it('rounds half-values the way Math.round does', () => {
    const m = trackerMatch({
      players: tenPlayers(() => ({ damage: 1 })),
      rounds: [{ winner: 'Red', damage: [{ from: ACE, to: FOX, dmg: 101 }] }, { winner: 'Red' }],
    });
    const d = deriveTrackerPlayers(m)!;
    expect(d.get(ACE)!.adr).toBe(51); // 50.5
    expect(d.get(FOX)!.damageDelta).toBe(-50); // -50.5 rounds toward +∞
  });

  it("flags tracker's 0-damage bug only when the feed shows damage", () => {
    const d = deriveTrackerPlayers(sampleMatch())!;
    expect(d.get(ACE)!.damageBugged).toBe(true);
    expect(d.get(BOLT)!.damageBugged).toBe(false); // summary has damage
    // Summary 0 and no feed damage either: not the bug, just no damage.
    expect(d.get(RED[3])!.damageBugged).toBe(false);
  });

  it('reads ability casts, with rounds from the player-round count', () => {
    const d = deriveTrackerPlayers(sampleMatch())!;
    expect(d.get(ACE)!.abilities).toEqual({ c: 4, q: 6, e: 2, x: 1, rounds: 2 });
    // Any one cast stat present is enough; the rest count as 0.
    expect(d.get(BOLT)!.abilities).toEqual({ c: 0, q: 0, e: 0, x: 0, rounds: 2 });
    expect(d.get(FOX)!.abilities).toBeNull();
  });

  it('uses rounds the player actually played for abilities, but match rounds for ADR', () => {
    const m = sampleMatch();
    m.data.segments = m.data.segments.filter(
      (s) =>
        !(
          s.type === 'player-round' &&
          (s.attributes as { round: number; platformUserIdentifier: string }).round === 2 &&
          (s.attributes as { platformUserIdentifier: string }).platformUserIdentifier === ACE
        )
    );
    const ace = deriveTrackerPlayers(m)!.get(ACE)!;
    expect(ace.abilities!.rounds).toBe(1);
    expect(ace.adr).toBe(125);
  });

  it('works out trades from the kill timeline', () => {
    const d = deriveTrackerPlayers(sampleMatch())!;
    expect(d.get(ACE)!.trades).toEqual({
      ...ZERO_TRADES,
      kills: 1,
      killsTraded: 1,
      firstKills: 1,
      firstKillsTraded: 1,
      deaths: 1,
    });
    expect(d.get(FOX)!.trades).toEqual({
      ...ZERO_TRADES,
      deaths: 1,
      deathsTraded: 1,
      firstDeaths: 1,
      firstDeathsTraded: 1,
    });
    expect(d.get(GALE)!.trades).toEqual({ ...ZERO_TRADES, kills: 1 });
    expect(d.get(BOLT)!.trades).toEqual(ZERO_TRADES);
  });

  it('gives every player a VLR rating, higher for the better performance', () => {
    const d = deriveTrackerPlayers(sampleMatch())!;
    for (const p of d.values()) {
      expect(typeof p.vlrRating).toBe('number');
      expect(p.vlrRating!).toBeGreaterThanOrEqual(0.01);
      expect(Number.isFinite(p.vlrRating!)).toBe(true);
    }
    // Gale got the only clean kill and survived; Fox died without a kill.
    expect(d.get(GALE)!.vlrRating!).toBeGreaterThan(d.get(FOX)!.vlrRating!);
  });
});

/* ------------------------------------------------------- withTrackerDerived */

function ourGame(overrides: Partial<Game> = {}): Game {
  return game({
    rawJson: sampleMatch(),
    stats: [
      stat({ playerId: 'p-ace', agent: 'Jett', adr: 0, damageDelta: -30 }),
      stat({ playerId: 'p-bolt', agent: 'Sova', adr: 150, damageDelta: 20 }),
      stat({ playerId: 'p-echo', agent: 'KAY/O' }),
      stat({ playerId: 'p-sub', agent: 'Neon' }), // no Red Neon in the match
    ],
    ...overrides,
  });
}

describe('withTrackerDerived', () => {
  it('returns the same game when there is no tracker response', () => {
    const g = game({ stats: [stat()] });
    expect(withTrackerDerived(g)).toBe(g);
    const foreign = game({ stats: [stat()], rawJson: { some: 'thing' } });
    expect(withTrackerDerived(foreign)).toBe(foreign);
  });

  it('returns the same game when it cannot tell which team is us', () => {
    const g = ourGame({ stats: [stat({ playerId: 'p1', agent: 'Neon' })] });
    expect(withTrackerDerived(g)).toBe(g);
  });

  it("fills VLR rating, abilities and trades on our players' lines by agent", () => {
    const out = withTrackerDerived(ourGame());
    const [ace, bolt, echo] = out.stats;
    expect(typeof ace.vlrRating).toBe('number');
    expect(ace.abilities).toEqual({ c: 4, q: 6, e: 2, x: 1, rounds: 2 });
    expect(ace.trades).toMatchObject({ kills: 1, killsTraded: 1 });
    expect(bolt.abilities).toEqual({ c: 0, q: 0, e: 0, x: 0, rounds: 2 });
    expect(echo.trades).toEqual(ZERO_TRADES);
    expect(typeof echo.vlrRating).toBe('number');
    expect(echo.abilities).toBeUndefined();
  });

  it('leaves a line whose agent is not on our side untouched', () => {
    const g = ourGame();
    expect(withTrackerDerived(g).stats[3]).toBe(g.stats[3]);
  });

  it('does not mutate the input game', () => {
    const g = ourGame();
    const before = JSON.stringify(g.stats);
    withTrackerDerived(g);
    expect(JSON.stringify(g.stats)).toBe(before);
  });

  it('repairs ADR and damage delta the importer wrote as 0', () => {
    const ace = withTrackerDerived(ourGame()).stats[0];
    expect(ace.adr).toBe(125);
    expect(ace.damageDelta).toBe(95);
  });

  it('repairs a missing ADR too', () => {
    const g = ourGame();
    g.stats[0] = { ...g.stats[0], adr: undefined };
    expect(withTrackerDerived(g).stats[0].adr).toBe(125);
  });

  it('keeps a hand-entered ADR even on a bugged match', () => {
    const g = ourGame();
    g.stats[0] = { ...g.stats[0], adr: 140, damageDelta: 12 };
    const ace = withTrackerDerived(g).stats[0];
    expect(ace.adr).toBe(140);
    expect(ace.damageDelta).toBe(12);
  });

  it('never touches damage on players unaffected by the bug', () => {
    const bolt = withTrackerDerived(ourGame()).stats[1];
    expect(bolt.adr).toBe(150);
    expect(bolt.damageDelta).toBe(20);
  });

  describe('picking our team from round results', () => {
    const winnerRounds = (spec: string): TRound[] =>
      spec.split('').map((c) => ({ winner: c === 'R' ? ('Red' as const) : ('Blue' as const) }));
    // One Red agent and one Blue agent: the agents alone are a tie.
    const tiedStats = () => [
      stat({ playerId: 'p-ace', agent: 'Jett' }),
      stat({ playerId: 'p-fox', agent: 'Raze' }),
    ];
    const matchWith = (spec: string) =>
      trackerMatch({ players: tenPlayers(() => ({ damage: 100 })), rounds: winnerRounds(spec) });

    it('uses 5+ agreeing rounds to pick Blue', () => {
      const g = game({ rawJson: matchWith('RRBRBB'), rounds: rounds('LLWLWW'), stats: tiedStats() });
      const out = withTrackerDerived(g);
      expect(out.stats[0]).toBe(g.stats[0]);
      expect(out.stats[1].trades).toBeDefined();
      expect(typeof out.stats[1].vlrRating).toBe('number');
    });

    it('uses 5+ agreeing rounds to pick Red', () => {
      const g = game({ rawJson: matchWith('RRBRBB'), rounds: rounds('WWLWLL'), stats: tiedStats() });
      const out = withTrackerDerived(g);
      expect(out.stats[0].trades).toBeDefined();
      expect(out.stats[1]).toBe(g.stats[1]);
    });

    it('falls back to agents with fewer than 5 rounds to compare', () => {
      const g = game({ rawJson: matchWith('RRBRBB'), rounds: rounds('WWLW'), stats: tiedStats() });
      expect(withTrackerDerived(g)).toBe(g);
    });

    it('accepts 90% agreement', () => {
      // 9 of 10 rounds agree with Red.
      const g = game({ rawJson: matchWith('RRRRRRRRRR'), rounds: rounds('WWWWWWWWWL'), stats: tiedStats() });
      expect(withTrackerDerived(g).stats[0].trades).toBeDefined();
    });

    it('does not trust 80% agreement', () => {
      const g = game({ rawJson: matchWith('RRRRRRRRRR'), rounds: rounds('WWWWWWWWLL'), stats: tiedStats() });
      expect(withTrackerDerived(g)).toBe(g);
    });
  });
});
