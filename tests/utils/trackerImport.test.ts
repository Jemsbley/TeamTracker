import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RoundCategoryUser } from '../../src/types';
import {
  parseTrackerMatch,
  parseTrackerMatchJson,
  projectRoundsForTeam,
  type TrackerImportResult,
} from '../../src/utils/trackerImport';
import { BLUE, RED, tenPlayers, trackerMatch, type TPlayer, type TRound } from './fixtures';

const [ACE, BOLT, CINDER, DUSK, ECHO] = RED;
const [FOX, GALE, HAZE] = BLUE;

const winners = (spec: string): TRound[] =>
  spec.split('').map((c) => ({ winner: c === 'R' ? 'Red' : 'Blue' }));

/* ------------------------------------------------------------------ parsing */

describe('parseTrackerMatchJson', () => {
  it('rejects text that is not JSON with a friendly message', () => {
    expect(() => parseTrackerMatchJson('{not json')).toThrow(/valid JSON/);
  });

  it('parses a JSON string the same as the decoded object', () => {
    const m = trackerMatch({ players: tenPlayers(), rounds: winners('RB') });
    const fromText = parseTrackerMatchJson(JSON.stringify(m));
    expect(fromText.map).toBe('Ascent');
    expect(fromText.rounds.map((r) => r.winner)).toEqual(['Red', 'Blue']);
  });
});

describe('parseTrackerMatch: format', () => {
  it.each([[null], [{}], [{ data: {} }], [{ data: { segments: 'nope' } }], ['text']])(
    'rejects %j as an unrecognized format',
    (input) => {
      expect(() => parseTrackerMatch(input)).toThrow(/Unrecognized format/);
    }
  );

  it('accepts an empty segment list', () => {
    const r = parseTrackerMatch({ data: { metadata: { mapName: 'Bind' }, segments: [] } });
    expect(r.map).toBe('Bind');
    expect(r.players).toEqual([]);
    expect(r.rounds).toEqual([]);
    expect(r.teams.Red).toEqual({ roundsWon: 0, roundsLost: 0, startingSide: null });
  });

  it('keeps the raw response verbatim', () => {
    const m = trackerMatch({ players: tenPlayers(), rounds: winners('R') });
    expect(parseTrackerMatch(m).raw).toBe(m);
  });

  it('gives a null map for a map the app does not know', () => {
    const m = trackerMatch({ map: 'Kasbah', players: tenPlayers(), rounds: winners('R') });
    expect(parseTrackerMatch(m).map).toBeNull();
  });

  it.each(['Ascent', 'Abyss', 'Corrode', 'Summit'])('recognizes %s', (map) => {
    expect(parseTrackerMatch(trackerMatch({ map, players: [], rounds: [] })).map).toBe(map);
  });
});

describe('parseTrackerMatch: date', () => {
  afterEach(() => vi.useRealTimers());

  it('uses the local calendar date, not UTC, for an evening match', () => {
    // 9pm Eastern on Dec 14 = 02:00 UTC Dec 15.
    const m = trackerMatch({ dateStarted: '2026-12-15T02:00:00.000Z', players: [], rounds: [] });
    expect(parseTrackerMatch(m).date).toBe('2026-12-14');
  });

  it('keeps the same date for an afternoon match', () => {
    const m = trackerMatch({ dateStarted: '2026-10-01T18:00:00.000Z', players: [], rounds: [] });
    expect(parseTrackerMatch(m).date).toBe('2026-10-01');
  });

  it('handles the summer (EDT) offset too', () => {
    // 11:30pm EDT on Jul 3 = 03:30 UTC Jul 4.
    const m = trackerMatch({ dateStarted: '2026-07-04T03:30:00.000Z', players: [], rounds: [] });
    expect(parseTrackerMatch(m).date).toBe('2026-07-03');
  });

  it("falls back to today's local date when dateStarted is unparseable", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-10T02:00:00Z')); // 10pm Mar 9 Eastern
    const m = trackerMatch({ dateStarted: 'garbage', players: [], rounds: [] });
    expect(parseTrackerMatch(m).date).toBe('2026-03-09');
  });

  it("falls back to today's local date when dateStarted is missing", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-20T15:00:00Z'));
    const r = parseTrackerMatch({ data: { metadata: {}, segments: [] } });
    expect(r.date).toBe('2026-11-20');
    expect(r.map).toBeNull();
  });
});

describe('parseTrackerMatch: teams', () => {
  it('reads rounds won and lost from the team summaries', () => {
    const r = parseTrackerMatch(trackerMatch({ players: tenPlayers(), rounds: winners('RRBRB') }));
    expect(r.teams.Red.roundsWon).toBe(3);
    expect(r.teams.Red.roundsLost).toBe(2);
    expect(r.teams.Blue.roundsWon).toBe(2);
    expect(r.teams.Blue.roundsLost).toBe(3);
  });

  it('takes each starting side from round 1', () => {
    const r = parseTrackerMatch(trackerMatch({ players: tenPlayers(), rounds: winners('RB') }));
    expect(r.teams.Red.startingSide).toBe('Attack');
    expect(r.teams.Blue.startingSide).toBe('Defense');
  });

  it('reads a defender start too', () => {
    const r = parseTrackerMatch(
      trackerMatch({ players: tenPlayers(), rounds: winners('RB'), redStarts: 'defender' })
    );
    expect(r.teams.Red.startingSide).toBe('Defense');
    expect(r.teams.Blue.startingSide).toBe('Attack');
  });

  it('ignores team summaries for unknown team ids', () => {
    const m = trackerMatch({ players: tenPlayers(), rounds: winners('R') });
    m.data.segments.push({
      type: 'team-summary',
      attributes: { teamId: 'Neutral' },
      metadata: {},
      stats: { roundsWon: { value: 99 } },
    });
    const r = parseTrackerMatch(m);
    expect(r.teams.Red.roundsWon).toBe(1);
    expect(Object.keys(r.teams).sort()).toEqual(['Blue', 'Red']);
  });
});

describe('parseTrackerMatch: rounds', () => {
  it('orders rounds by round number, not by segment order', () => {
    const m = trackerMatch({ players: tenPlayers(), rounds: winners('RBB') });
    m.data.segments.reverse();
    const r = parseTrackerMatch(m);
    expect(r.rounds.map((x) => x.winner)).toEqual(['Red', 'Blue', 'Blue']);
    expect(r.teams.Red.startingSide).toBe('Attack');
  });

  it('marks planted rounds', () => {
    const r = parseTrackerMatch(
      trackerMatch({
        players: tenPlayers(),
        rounds: [
          { winner: 'Red', plant: { roundTime: 40000, site: 'A' } },
          { winner: 'Blue', plant: null },
          { winner: 'Blue' },
        ],
      })
    );
    expect(r.rounds.map((x) => x.planted)).toEqual([true, false, false]);
  });

  it('finds first blood and first death from the earliest kill, whatever the segment order', () => {
    const r = parseTrackerMatch(
      trackerMatch({
        players: tenPlayers(),
        rounds: [
          {
            winner: 'Red',
            kills: [
              { t: 5000, killer: BOLT, victim: FOX },
              { t: 3000, killer: HAZE, victim: ACE },
              { t: 9000, killer: CINDER, victim: GALE },
            ],
          },
          { winner: 'Blue', kills: [{ t: 1200, killer: DUSK, victim: GALE }] },
          { winner: 'Red' },
        ],
      })
    );
    expect(r.rounds[0]).toMatchObject({
      firstBloodTeam: 'Blue',
      firstBloodIdentifier: HAZE,
      firstDeathIdentifier: ACE,
    });
    expect(r.rounds[1]).toMatchObject({
      firstBloodTeam: 'Red',
      firstBloodIdentifier: DUSK,
      firstDeathIdentifier: GALE,
    });
    expect(r.rounds[2]).toMatchObject({
      firstBloodTeam: null,
      firstBloodIdentifier: null,
      firstDeathIdentifier: null,
    });
  });

  it('splits clutch tags into won and lost by key', () => {
    const players: TPlayer[] = tenPlayers().map((p) =>
      p.id === ACE
        ? { ...p, tags: [{ key: 'clutch1v2', rounds: [2, 3] }, { key: 'ace', rounds: [1] }] }
        : p.id === FOX
          ? { ...p, tags: [{ key: 'clutchLost1v1', rounds: [2] }] }
          : p
    );
    const r = parseTrackerMatch(trackerMatch({ players, rounds: winners('BRR') }));
    expect(r.rounds.map((x) => x.clutchWonIdentifier)).toEqual([null, ACE, ACE]);
    expect(r.rounds.map((x) => x.clutchLostIdentifier)).toEqual([null, FOX, null]);
  });

  it('ignores clutch tags without round numbers', () => {
    const players: TPlayer[] = tenPlayers().map((p) =>
      p.id === ACE ? { ...p, tags: [{ key: 'clutch1v3', rounds: [] }] } : p
    );
    const r = parseTrackerMatch(trackerMatch({ players, rounds: winners('R') }));
    expect(r.rounds[0].clutchWonIdentifier).toBeNull();
  });

  it("groups each round's loadouts by team, in player order", () => {
    const r = parseTrackerMatch(
      trackerMatch({
        players: tenPlayers(),
        rounds: [
          { winner: 'Red', loadout: { [ACE]: 800, [BOLT]: 400, [FOX]: 1000 } },
          { winner: 'Red' },
        ],
      })
    );
    expect(r.rounds[0].loadoutByTeam.Red).toEqual([800, 400, 3900, 3900, 3900]);
    expect(r.rounds[0].loadoutByTeam.Blue).toEqual([1000, 3900, 3900, 3900, 3900]);
    expect(r.rounds[1].loadoutByTeam.Red).toEqual([3900, 3900, 3900, 3900, 3900]);
  });
});

describe('parseTrackerMatch: players', () => {
  const statsFor = (id: string): Record<string, number> =>
    id === ACE
      ? {
          scorePerRound: 245.6,
          hsAccuracy: 23.456,
          kast: 71.25,
          kills: 21,
          deaths: 14,
          assists: 6,
          firstKills: 4,
          firstDeaths: 2,
          multiKills: 3,
          tripleKills: 9,
          damage: 3000,
          damagePerRound: 140.4,
          damageDeltaPerRound: -12.6,
        }
      : id === BOLT
        ? { tripleKills: 2, quadraKills: 1, pentaKills: 1, doubleKills: 5, damage: 100 }
        : { damage: 100 };

  const parsed = () => parseTrackerMatch(trackerMatch({ players: tenPlayers(statsFor), rounds: winners('RB') }));

  it('lists every player with name, team and canonical agent', () => {
    const r = parsed();
    expect(r.players).toHaveLength(10);
    const ace = r.players[0];
    expect(ace).toMatchObject({ identifier: ACE, name: 'Ace', team: 'Red', agent: 'Jett' });
    const echo = r.players.find((p) => p.identifier === ECHO)!;
    expect(echo.agent).toBe('KAY/O'); // tracker said "Kayo"
    expect(echo.stat.agent).toBe('KAY/O');
    expect(r.players.find((p) => p.identifier === FOX)!.team).toBe('Blue');
  });

  it('rounds ACS, HS%, KAST%, ADR and damage delta like the app shows them', () => {
    const s = parsed().players[0].stat;
    expect(s.acs).toBe(246);
    expect(s.hsPercent).toBe(23.5);
    expect(s.kastPercent).toBe(71.3);
    expect(s.adr).toBe(140);
    expect(s.damageDelta).toBe(-13);
    expect(s).toMatchObject({ kills: 21, deaths: 14, assists: 6, firstKills: 4, firstDeaths: 2 });
  });

  it("prefers tracker's multiKills stat", () => {
    expect(parsed().players[0].stat.multikills).toBe(3);
  });

  it('otherwise sums 3k/4k/5k rounds, never counting 2ks', () => {
    expect(parsed().players[1].stat.multikills).toBe(4);
  });

  it('defaults missing numbers to 0', () => {
    const s = parsed().players[2].stat;
    expect(s).toMatchObject({ acs: 0, hsPercent: 0, kills: 0, multikills: 0, adr: 0, damageDelta: 0 });
  });

  it('adds trades and a VLR rating from the kill feed, and abilities only when casts are recorded', () => {
    const r = parseTrackerMatch(
      trackerMatch({
        players: tenPlayers((id): Record<string, number> =>
          id === ACE ? { kills: 1, damage: 150, grenadeCasts: 3, ability1Casts: 2, ability2Casts: 1, ultimateCasts: 1 } : { damage: 100 }
        ),
        rounds: [{ winner: 'Red', kills: [{ t: 1000, killer: ACE, victim: FOX }] }, { winner: 'Blue' }],
      })
    );
    const ace = r.players[0].stat;
    expect(typeof ace.vlrRating).toBe('number');
    expect(ace.abilities).toEqual({ c: 3, q: 2, e: 1, x: 1, rounds: 2 });
    expect(ace.trades).toMatchObject({ kills: 1, firstKills: 1, killsTraded: 0 });
    const bolt = r.players[1].stat;
    expect(bolt.abilities).toBeUndefined();
    expect(bolt.trades).toMatchObject({ kills: 0, deaths: 0 });
    expect(r.players.find((p) => p.identifier === FOX)!.stat.trades).toMatchObject({ deaths: 1, firstDeaths: 1 });
  });

  it("rebuilds ADR and damage delta from the round feed when tracker reports 0 damage", () => {
    const r = parseTrackerMatch(
      trackerMatch({
        players: tenPlayers((id) =>
          id === ACE
            ? { damage: 0, damagePerRound: 0, damageDeltaPerRound: -30 }
            : { damage: 300, damagePerRound: 150.4, damageDeltaPerRound: 20.5 }
        ),
        rounds: [
          {
            winner: 'Red',
            damage: [
              { from: ACE, to: FOX, dmg: 150 },
              { from: FOX, to: ACE, dmg: 60 },
              { from: BOLT, to: ACE, dmg: 999 }, // team damage: ignored
            ],
          },
          { winner: 'Blue', damage: [{ from: ACE, to: GALE, dmg: 100 }] },
        ],
      })
    );
    const ace = r.players[0].stat;
    expect(ace.adr).toBe(125); // 250 / 2 rounds
    expect(ace.damageDelta).toBe(95); // (250 - 60) / 2
    // Unaffected players keep tracker's own (rounded) numbers.
    const bolt = r.players[1].stat;
    expect(bolt.adr).toBe(150);
    expect(bolt.damageDelta).toBe(21);
  });
});

/* --------------------------------------------------------------- projection */

function result(
  rounds: Array<Partial<TrackerImportResult['rounds'][number]> & { winner: 'Red' | 'Blue' }>
): TrackerImportResult {
  const player = (identifier: string, team: 'Red' | 'Blue') => ({
    identifier,
    name: identifier.split('#')[0],
    team,
    agent: 'Jett',
    stat: {
      agent: 'Jett',
      acs: 0,
      hsPercent: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      damageDelta: 0,
      kastPercent: 0,
      firstKills: 0,
      firstDeaths: 0,
      multikills: 0,
    },
  });
  return {
    map: 'Ascent',
    date: '2026-10-01',
    raw: null,
    teams: {
      Red: { roundsWon: 0, roundsLost: 0, startingSide: 'Attack' },
      Blue: { roundsWon: 0, roundsLost: 0, startingSide: 'Defense' },
    },
    players: [...RED.map((id) => player(id, 'Red')), ...BLUE.map((id) => player(id, 'Blue'))],
    rounds: rounds.map((r) => ({
      planted: false,
      firstBloodTeam: null,
      firstBloodIdentifier: null,
      firstDeathIdentifier: null,
      clutchWonIdentifier: null,
      clutchLostIdentifier: null,
      loadoutByTeam: { Red: [], Blue: [] },
      ...r,
    })),
  };
}

describe('projectRoundsForTeam: round fields', () => {
  it('writes results and starting side from our team', () => {
    const res = result([{ winner: 'Red' }, { winner: 'Blue' }, { winner: 'Red' }]);
    const red = projectRoundsForTeam(res, 'Red');
    expect(red.startingSide).toBe('Attack');
    expect(red.rounds.map((r) => r.result)).toEqual(['W', 'L', 'W']);
    const blue = projectRoundsForTeam(res, 'Blue');
    expect(blue.startingSide).toBe('Defense');
    expect(blue.rounds.map((r) => r.result)).toEqual(['L', 'W', 'L']);
  });

  it('leaves the starting side undefined when tracker had none', () => {
    const res = result([{ winner: 'Red' }]);
    res.teams.Red.startingSide = null;
    expect(projectRoundsForTeam(res, 'Red').startingSide).toBeUndefined();
  });

  it('copies planted', () => {
    const res = result([{ winner: 'Red', planted: true }, { winner: 'Red' }]);
    expect(projectRoundsForTeam(res, 'Red').rounds.map((r) => r.planted)).toEqual([true, false]);
  });

  it('attributes first blood to our player through the assignments', () => {
    const res = result([
      { winner: 'Red', firstBloodTeam: 'Red', firstBloodIdentifier: ACE, firstDeathIdentifier: FOX },
      { winner: 'Blue', firstBloodTeam: 'Blue', firstBloodIdentifier: FOX, firstDeathIdentifier: BOLT },
      { winner: 'Red' },
    ]);
    const { rounds } = projectRoundsForTeam(res, 'Red', { [ACE]: 'p-ace', [BOLT]: 'p-bolt' });
    expect(rounds[0]).toMatchObject({ firstBlood: true, firstBloodPlayerId: 'p-ace', firstDeathPlayerId: undefined });
    expect(rounds[1]).toMatchObject({ firstBlood: false, firstBloodPlayerId: undefined, firstDeathPlayerId: 'p-bolt' });
    expect(rounds[2].firstBlood).toBeUndefined();
    expect(rounds[2].firstBloodPlayerId).toBeUndefined();
    expect(rounds[2].firstDeathPlayerId).toBeUndefined();
  });

  it('leaves player ids unset for unassigned identifiers', () => {
    const res = result([{ winner: 'Red', firstBloodTeam: 'Red', firstBloodIdentifier: ACE }]);
    const { rounds } = projectRoundsForTeam(res, 'Red');
    expect(rounds[0].firstBlood).toBe(true);
    expect(rounds[0].firstBloodPlayerId).toBeUndefined();
  });

  it('records clutches only for our players, won or lost', () => {
    const res = result([
      { winner: 'Red', clutchWonIdentifier: ACE },
      { winner: 'Blue', clutchLostIdentifier: BOLT },
      { winner: 'Blue', clutchWonIdentifier: FOX }, // theirs only
      { winner: 'Blue', clutchWonIdentifier: FOX, clutchLostIdentifier: CINDER },
      { winner: 'Red' },
    ]);
    const { rounds } = projectRoundsForTeam(res, 'Red', { [ACE]: 'p-ace', [BOLT]: 'p-bolt', [CINDER]: 'p-cin' });
    expect(rounds[0]).toMatchObject({ clutch: true, clutchWon: true, clutchPlayerId: 'p-ace' });
    expect(rounds[1]).toMatchObject({ clutch: true, clutchWon: false, clutchPlayerId: 'p-bolt' });
    expect(rounds[2].clutch).toBeUndefined();
    expect(rounds[2].clutchWon).toBeUndefined();
    expect(rounds[3]).toMatchObject({ clutch: true, clutchWon: false, clutchPlayerId: 'p-cin' });
    expect(rounds[4].clutch).toBeUndefined();

    const blue = projectRoundsForTeam(res, 'Blue', { [FOX]: 'p-fox' }).rounds;
    expect(blue[0].clutch).toBeUndefined();
    expect(blue[2]).toMatchObject({ clutch: true, clutchWon: true, clutchPlayerId: 'p-fox' });
  });

  it('works end to end on a parsed match', () => {
    const r = parseTrackerMatch(
      trackerMatch({
        players: tenPlayers(),
        rounds: [
          { winner: 'Blue', kills: [{ t: 2000, killer: FOX, victim: ACE }], plant: { roundTime: 30000, site: 'A' } },
          { winner: 'Red', kills: [{ t: 2000, killer: ACE, victim: FOX }] },
        ],
      })
    );
    const blue = projectRoundsForTeam(r, 'Blue', { [FOX]: 'p-fox' });
    expect(blue.startingSide).toBe('Defense');
    expect(blue.rounds[0]).toMatchObject({ result: 'W', planted: true, firstBlood: true, firstBloodPlayerId: 'p-fox' });
    expect(blue.rounds[1]).toMatchObject({ result: 'L', planted: false, firstBlood: false, firstDeathPlayerId: 'p-fox' });
  });
});

describe('projectRoundsForTeam: buy category guesses', () => {
  /** Categories for Red, given Red's results ('W'/'L' per round) and loadouts by round index. */
  function cats(results: string, loadouts: Record<number, number[]> = {}): Array<RoundCategoryUser | undefined> {
    const res = result(
      results.split('').map((c, i) => ({
        winner: c === 'W' ? ('Red' as const) : ('Blue' as const),
        loadoutByTeam: { Red: loadouts[i] ?? [], Blue: [] },
      }))
    );
    return projectRoundsForTeam(res, 'Red').rounds.map((r) => r.category);
  }
  const full = [4500, 4500, 4500, 4500, 4500];

  it('never tags a pistol round', () => {
    expect(cats('W', { 0: full })[0]).toBeUndefined();
    expect(cats('L', { 0: [100, 100, 100, 100, 100] })[0]).toBeUndefined();
    // Second-half pistol too.
    expect(cats('WWWWWWWWWWWW' + 'L', { 12: full })[12]).toBeUndefined();
  });

  describe('round 2 of a half', () => {
    it('stays antieco (untagged) after a won pistol, however the team buys', () => {
      expect(cats('WW', { 1: full })[1]).toBeUndefined();
      expect(cats('WL', { 1: [2000, 2000, 2000, 2000, 2000] })[1]).toBeUndefined();
    });

    it('is gun after a lost pistol when 3+ players are over 4000', () => {
      expect(cats('LL', { 1: [4100, 4100, 4100, 500, 500] })[1]).toBe('gun');
    });

    it('is force after a lost pistol when 3+ players are over 1500', () => {
      expect(cats('LL', { 1: [2000, 2000, 2000, 500, 500] })[1]).toBe('force');
      expect(cats('LL', { 1: [4100, 4100, 2000, 500, 500] })[1]).toBe('force');
    });

    it('is left untagged (eco) after a lost pistol on a light buy', () => {
      expect(cats('LL', { 1: [1600, 1600, 500, 500, 500] })[1]).toBeUndefined();
      expect(cats('LL', { 1: [1500, 1500, 1500, 1500, 1500] })[1]).toBeUndefined(); // over, not at
    });

    it('is untagged with no loadout data', () => {
      expect(cats('LL')[1]).toBeUndefined();
    });

    it('applies to the second half, keyed off its own pistol', () => {
      const firstHalf = 'WWWWWWWWWWWW';
      const force = [2000, 2000, 2000, 500, 500];
      expect(cats(firstHalf + 'LL', { 13: force })[13]).toBe('force');
      expect(cats(firstHalf + 'WL', { 13: force })[13]).toBeUndefined();
    });
  });

  describe('round 3 of a half', () => {
    it('is always bonus (untagged) after two wins', () => {
      expect(cats('WWW', { 2: full })[2]).toBeUndefined();
      expect(cats('WWL', { 2: [100, 100, 100, 100, 100] })[2]).toBeUndefined();
    });

    it('after two losses is a guaranteed gun round when round 2 was a save', () => {
      expect(cats('LLW', { 1: [500, 500, 500, 500, 500] })[2]).toBe('gun');
      // Even with no loadout data at all.
      expect(cats('LLW')[2]).toBe('gun');
      // Or when round 2 was itself a full buy.
      expect(cats('LLW', { 1: full, 2: [500, 500, 500, 500, 500] })).toEqual([undefined, 'gun', 'gun']);
    });

    describe('after two losses with a forced round 2', () => {
      const forced = [2000, 2000, 2000, 500, 500];
      it('is gun on a full buy', () => {
        expect(cats('LLW', { 1: forced, 2: [4100, 4100, 4100, 800, 800] })).toEqual([undefined, 'force', 'gun']);
      });
      it('is untagged when everyone is under 3000', () => {
        expect(cats('LLW', { 1: forced, 2: [2900, 2900, 2900, 2900, 2900] })[2]).toBeUndefined();
      });
      it('is force otherwise', () => {
        expect(cats('LLW', { 1: forced, 2: [3500, 3500, 1000, 1000, 1000] })[2]).toBe('force');
      });
      it('is untagged without loadout data', () => {
        expect(cats('LLW', { 1: forced })[2]).toBeUndefined();
      });
    });

    describe('after a split', () => {
      it.each(['WL', 'LW'])('%s: gun on 3+ over 4000', (first) => {
        expect(cats(first + 'W', { 2: [4100, 4100, 4100, 1000, 1000] })[2]).toBe('gun');
      });
      it.each(['WL', 'LW'])('%s: force when someone is at 3000+', (first) => {
        expect(cats(first + 'W', { 2: [3000, 500, 500, 500, 500] })[2]).toBe('force');
      });
      it.each(['WL', 'LW'])('%s: untagged when everyone is under 3000', (first) => {
        expect(cats(first + 'W', { 2: [2999, 2999, 2999, 2999, 2999] })[2]).toBeUndefined();
      });
      it('untagged without loadout data', () => {
        expect(cats('WLW')[2]).toBeUndefined();
      });
    });
  });

  describe('rounds 4-12 and overtime', () => {
    const at = (loadout: number[]) => cats('WWWW', { 3: loadout })[3];

    it('is gun when 4+ players are over 3900', () => {
      expect(at([3950, 3950, 3950, 3950, 500])).toBe('gun');
    });
    it('is save when everyone is under 3000', () => {
      expect(at([2999, 800, 800, 800, 800])).toBe('save');
    });
    it('is gun when 3 players are over 4000', () => {
      expect(at([4100, 4100, 4100, 2000, 2000])).toBe('gun');
    });
    it('is force otherwise', () => {
      expect(at([3500, 3500, 3500, 3500, 1000])).toBe('force');
      expect(at([3950, 3950, 3950, 1000, 1000])).toBe('force');
    });
    it('is untagged with no loadout data', () => {
      expect(at([])).toBeUndefined();
    });

    it('treats overtime rounds the same way', () => {
      const reg = 'WL'.repeat(12);
      const c = cats(reg + 'WL', { 24: [800, 800, 800, 800, 800], 25: full });
      expect(c[24]).toBe('save');
      expect(c[25]).toBe('gun');
    });
  });
});
