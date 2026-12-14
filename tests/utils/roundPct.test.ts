import { describe, expect, it } from 'vitest';
import type { Game, Player, Round } from '../../src/types';
import {
  encodeSubject,
  evaluateRoundPct,
  gameRoundDetail,
  needsRoundDetail,
  parseSubject,
  playerIdByAgent,
  resolveUsTeam,
  str,
  subjectLabel,
  teamOf,
  type RoundPctFilters,
  type Subject,
} from '../../src/utils/roundPct';
import { BLUE, RED, game, rounds, stat, tenPlayers, trackerMatch, type TRound } from './fixtures';

const F: RoundPctFilters = {
  side: 'both',
  firstEvent: 'any',
  firstSubject: '',
  firstTraded: 'any',
  maps: [],
  plant: 'any',
  plantSites: [],
  multikill: '',
  kills: [],
  deaths: [],
  assists: [],
  aliveUs: null,
  aliveThem: null,
  alivePlayers: [],
};
const f = (o: Partial<RoundPctFilters> = {}): RoundPctFilters => ({ ...F, ...o });

const [ACE, BOLT, CINDER, DUSK, ECHO] = RED;
const [FOX, GALE, HAZE, IRIS, JINX] = BLUE;

/** Red is us: p1..p5 on the canonical spellings of Red's agents. */
const OUR_AGENTS = ['Jett', 'Sova', 'Omen', 'Killjoy', 'KAY/O'];
const ourStats = () => OUR_AGENTS.map((agent, i) => stat({ playerId: `p${i + 1}`, agent }));

/**
 * Three rounds:
 *  R1 (Red wins, plant on A): Ace opens on Fox and is traded by Gale 2s later;
 *     Bolt and Gale / Haze and Bolt die on the same tick; Cinder 3k to close.
 *  R2 (Blue wins, no plant): all five of us die, opener untraded.
 *  R3 (Red wins, plant on B): Echo kills Fox, Ace assists.
 */
const TRACKER_ROUNDS: TRound[] = [
  {
    winner: 'Red',
    plant: { roundTime: 30000, site: 'a' },
    kills: [
      { t: 10000, killer: ACE, victim: FOX },
      { t: 12000, killer: GALE, victim: ACE },
      { t: 20000, killer: BOLT, victim: GALE },
      { t: 20000, killer: HAZE, victim: BOLT },
      { t: 25000, killer: CINDER, victim: HAZE },
      { t: 26000, killer: CINDER, victim: IRIS },
      { t: 27000, killer: CINDER, victim: JINX },
    ],
    lines: {
      [ACE]: { kills: 1, deaths: 1 },
      [BOLT]: { kills: 1, deaths: 1 },
      [CINDER]: { kills: 3 },
      [DUSK]: { assists: 1 },
    },
  },
  {
    winner: 'Blue',
    plant: null,
    kills: [
      { t: 5000, killer: FOX, victim: ACE },
      { t: 8000, killer: GALE, victim: BOLT },
      { t: 9000, killer: HAZE, victim: CINDER },
      { t: 15000, killer: IRIS, victim: DUSK },
      { t: 20000, killer: JINX, victim: ECHO },
    ],
    lines: {
      [ACE]: { deaths: 1 },
      [BOLT]: { deaths: 1 },
      [CINDER]: { deaths: 1 },
      [DUSK]: { deaths: 1 },
      [ECHO]: { deaths: 1 },
    },
  },
  {
    winner: 'Red',
    plant: { roundTime: 50000, site: 'b' },
    kills: [{ t: 3000, killer: ECHO, victim: FOX }],
    lines: { [ECHO]: { kills: 1 }, [ACE]: { assists: 1 } },
  },
];

const GAME_ROUNDS: Round[] = [
  { result: 'W', firstBlood: true, firstBloodPlayerId: 'p1', planted: true },
  { result: 'L', firstBlood: false, firstDeathPlayerId: 'p1', planted: false },
  { result: 'W', firstBlood: true, firstBloodPlayerId: 'p5', planted: true },
];

function trackerGame(overrides: Partial<Game> = {}): Game {
  return game({
    map: 'Ascent',
    startingSide: 'Attack',
    rounds: GAME_ROUNDS.map((r) => ({ ...r })),
    stats: ourStats(),
    rawJson: trackerMatch({ players: tenPlayers(), rounds: TRACKER_ROUNDS }),
    ...overrides,
  });
}

/* ---------------------------------------------------------------- subjects */

describe('subjects', () => {
  it('round-trips every kind through encode/parse', () => {
    const subjects: Subject[] = [
      { kind: 'player', id: 'p1' },
      { kind: 'agent', agent: 'KAY/O' },
      { kind: 'class', cls: 'duelist' },
      { kind: 'class', cls: 'controller' },
    ];
    for (const s of subjects) expect(parseSubject(encodeSubject(s))).toEqual(s);
    expect(encodeSubject({ kind: 'player', id: 'abc' })).toBe('p:abc');
    expect(encodeSubject({ kind: 'agent', agent: 'Jett' })).toBe('a:Jett');
    expect(encodeSubject({ kind: 'class', cls: 'sentinel' })).toBe('c:sentinel');
  });

  it('keeps everything after the prefix as the value', () => {
    expect(parseSubject('a:a:b')).toEqual({ kind: 'agent', agent: 'a:b' });
  });

  it('rejects unknown classes, empty values and unknown prefixes', () => {
    expect(parseSubject('c:wizard')).toBeNull();
    expect(parseSubject('p:')).toBeNull();
    expect(parseSubject('a:')).toBeNull();
    expect(parseSubject('x:foo')).toBeNull();
    expect(parseSubject('')).toBeNull();
  });

  it('labels subjects for display', () => {
    const players: Player[] = [{ id: 'p1', rosterId: 'r', name: 'Zeta', isMainRoster: true }];
    expect(subjectLabel('p:p1', players)).toBe('Zeta');
    expect(subjectLabel('p:missing', players)).toBe('Unknown player');
    expect(subjectLabel('a:Jett', players)).toBe('Jett');
    expect(subjectLabel('c:duelist', players)).toBe('Duelist');
    expect(subjectLabel('c:initiator', players)).toBe('Initiator');
    expect(subjectLabel('junk', players)).toBe('—');
  });
});

describe('str / teamOf', () => {
  it('str passes strings and blanks everything else', () => {
    expect(str('x')).toBe('x');
    expect(str(5)).toBe('');
    expect(str(null)).toBe('');
    expect(str(undefined)).toBe('');
  });

  it('teamOf only accepts exact Red / Blue', () => {
    expect(teamOf('Red')).toBe('Red');
    expect(teamOf('Blue')).toBe('Blue');
    expect(teamOf('red')).toBeNull();
    expect(teamOf('Neutral')).toBeNull();
    expect(teamOf(undefined)).toBeNull();
  });
});

/* ----------------------------------------------------------- resolveUsTeam */

describe('resolveUsTeam', () => {
  const red5 = Array<'Red'>(5).fill('Red');
  const blue5 = Array<'Blue'>(5).fill('Blue');

  it('trusts round results when 5+ rounds agree with Red', () => {
    // Agents point at Blue, but the results say Red.
    const g = game({ rounds: rounds('WWWWL'), stats: [stat({ agent: 'Raze' })] });
    const summaries = [{ team: 'Blue' as const, agent: 'Raze' }];
    expect(resolveUsTeam(g, summaries, ['Red', 'Red', 'Red', 'Red', 'Blue'])).toBe('Red');
  });

  it('trusts round results when 5+ rounds all disagree with Red', () => {
    const g = game({ rounds: rounds('WWWWW'), stats: [stat({ agent: 'Jett' })] });
    expect(resolveUsTeam(g, [{ team: 'Red', agent: 'Jett' }], blue5)).toBe('Blue');
  });

  it('falls back to agents with fewer than 5 comparable rounds', () => {
    const g = game({ rounds: rounds('WWWW'), stats: [stat({ agent: 'Jett' })] });
    expect(resolveUsTeam(g, [{ team: 'Blue', agent: 'Jett' }], red5)).toBe('Blue');
  });

  it('skips unentered rounds and unknown winners when comparing', () => {
    // 6 rounds but only 4 comparable (one blank result, one null winner).
    const g = game({ rounds: rounds('WW-WWW'), stats: [stat({ agent: 'Jett' })] });
    expect(
      resolveUsTeam(g, [{ team: 'Blue', agent: 'Jett' }], ['Red', 'Red', 'Red', null, 'Red', 'Red'])
    ).toBe('Blue');
  });

  it('falls back to agents when agreement is between 10% and 90%', () => {
    // 10 rounds, 8 agree with Red = 80%.
    const g = game({ rounds: rounds('WWWWWWWWWW'), stats: [stat({ agent: 'Jett' })] });
    const winners = [...Array(8).fill('Red'), 'Blue', 'Blue'];
    expect(resolveUsTeam(g, [{ team: 'Blue', agent: 'Jett' }], winners)).toBe('Blue');
  });

  it('picks the side with more of our agents, and null on a tie', () => {
    const g = game({ stats: [stat({ agent: 'Jett' }), stat({ agent: 'Sova' })] });
    expect(
      resolveUsTeam(
        g,
        [
          { team: 'Red', agent: 'Jett' },
          { team: 'Red', agent: 'Sova' },
          { team: 'Blue', agent: 'Raze' },
        ],
        []
      )
    ).toBe('Red');
    expect(
      resolveUsTeam(
        g,
        [
          { team: 'Red', agent: 'Jett' },
          { team: 'Blue', agent: 'Sova' },
        ],
        []
      )
    ).toBeNull();
    expect(resolveUsTeam(game({ stats: [] }), [{ team: 'Red', agent: 'Jett' }], [])).toBeNull();
  });
});

describe('playerIdByAgent', () => {
  it('maps agents to players, dropping agents two stat rows share and blanks', () => {
    const g = game({
      stats: [
        stat({ playerId: 'p1', agent: 'Jett' }),
        stat({ playerId: 'p2', agent: 'Sova' }),
        stat({ playerId: 'p3', agent: 'Jett' }),
        stat({ playerId: 'p4', agent: '' }),
      ],
    });
    const m = playerIdByAgent(g);
    expect([...m.entries()]).toEqual([['Sova', 'p2']]);
  });
});

/* ---------------------------------------------------------- gameRoundDetail */

describe('gameRoundDetail', () => {
  it('is null for games without a tracker response', () => {
    expect(gameRoundDetail(game({ stats: ourStats() }))).toBeNull();
    expect(gameRoundDetail(game({ rawJson: { foo: 1 } }))).toBeNull();
    expect(gameRoundDetail(game({ rawJson: { data: { segments: [] } } }))).toBeNull();
  });

  it('is null when there are no rounds or our team cannot be told apart', () => {
    expect(
      gameRoundDetail(game({ stats: ourStats(), rawJson: trackerMatch({ players: tenPlayers(), rounds: [] }) }))
    ).toBeNull();
    // Neither side's agents are ours, and only 3 rounds to compare.
    const stranger = trackerGame({ stats: [stat({ agent: 'Sage' }), stat({ agent: 'Neon' })] });
    expect(gameRoundDetail(stranger)).toBeNull();
  });

  it('reads plant sites, uppercased, and ignores unknown ones', () => {
    const d = gameRoundDetail(trackerGame())!;
    expect(d.rounds.map((r) => r.plantSite)).toEqual(['A', undefined, 'B']);
    const weird = trackerGame({
      rawJson: trackerMatch({
        players: tenPlayers(),
        rounds: [{ winner: 'Red', plant: { roundTime: 1, site: 'D' } }, { winner: 'Red', plant: { roundTime: 1 } }],
      }),
      rounds: rounds('WW'),
    });
    expect(gameRoundDetail(weird)!.rounds.map((r) => r.plantSite)).toEqual([undefined, undefined]);
  });

  it('lists only our players as actors, mapped to roster ids by agent', () => {
    const d = gameRoundDetail(trackerGame())!;
    expect(d.rounds).toHaveLength(3);
    const r1 = d.rounds[0].actors;
    expect(r1.map((a) => a.identifier)).toEqual(RED);
    expect(r1.map((a) => a.playerId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(r1.map((a) => a.agent)).toEqual(OUR_AGENTS); // Kayo -> KAY/O
    expect(r1.find((a) => a.identifier === CINDER)).toMatchObject({ kills: 3, deaths: 0, assists: 0 });
    expect(r1.find((a) => a.identifier === DUSK)).toMatchObject({ kills: 0, deaths: 0, assists: 1 });
    expect(d.rounds[2].actors.find((a) => a.identifier === ACE)).toMatchObject({ assists: 1 });
  });

  it('replays alive counts from 5v5, merging same-tick kills into one state', () => {
    const d = gameRoundDetail(trackerGame())!;
    const counts = (i: number) => d.rounds[i].states.map((s) => [s.us, s.them]);
    expect(counts(0)).toEqual([
      [5, 5],
      [5, 4],
      [4, 4],
      [3, 3], // Bolt and Gale die on the same tick: no 4v3 / 3v4 in between
      [3, 2],
      [3, 1],
      [3, 0],
    ]);
    expect(counts(1)).toEqual([
      [5, 5],
      [4, 5],
      [3, 5],
      [2, 5],
      [1, 5],
      [0, 5],
    ]);
    expect(counts(2)).toEqual([
      [5, 5],
      [5, 4],
    ]);
    expect(d.rounds[0].states[0].ourAlive).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(d.rounds[0].states[3].ourAlive).toEqual(['p3', 'p4', 'p5']);
    expect(d.rounds[1].states[5].ourAlive).toEqual([]);
  });

  it('works out whether each round opener was traded', () => {
    const d = gameRoundDetail(trackerGame())!;
    expect(d.rounds.map((r) => r.openerTraded)).toEqual([true, false, false]);
    const noKills = trackerGame({
      rawJson: trackerMatch({ players: tenPlayers(), rounds: [{ winner: 'Red' }] }),
      rounds: rounds('W'),
    });
    expect(gameRoundDetail(noKills)!.rounds[0].openerTraded).toBeUndefined();
  });

  it('counts from Blue when Blue is us', () => {
    const blueStats = ['Raze', 'Fade', 'Viper', 'Cypher', 'Skye'].map((agent, i) =>
      stat({ playerId: `b${i + 1}`, agent })
    );
    const d = gameRoundDetail(trackerGame({ stats: blueStats }))!;
    expect(d.rounds[0].actors.map((a) => a.identifier)).toEqual(BLUE);
    expect(d.rounds[0].states.slice(0, 3).map((s) => [s.us, s.them])).toEqual([
      [5, 5],
      [4, 5],
      [4, 4],
    ]);
  });

  it('caches per game object', () => {
    const g = trackerGame();
    const first = gameRoundDetail(g);
    expect(gameRoundDetail(g)).toBe(first);
    const plain = game();
    expect(gameRoundDetail(plain)).toBeNull();
    expect(gameRoundDetail(plain)).toBeNull();
    // A replaced (edited) game object gets a fresh build.
    expect(gameRoundDetail({ ...g })).not.toBe(first);
  });
});

/* ---------------------------------------------------------- needsRoundDetail */

describe('needsRoundDetail', () => {
  it('is false for the default filters and filters stored on Round itself', () => {
    expect(needsRoundDetail(F)).toBe(false);
    expect(needsRoundDetail(f({ side: 'Attack', firstEvent: 'fb', firstSubject: 'p:p1', plant: 'yes', maps: ['Bind'] }))).toBe(
      false
    );
  });

  it('needs traded detail only alongside a first event', () => {
    expect(needsRoundDetail(f({ firstTraded: 'yes' }))).toBe(false);
    expect(needsRoundDetail(f({ firstEvent: 'fd', firstTraded: 'no' }))).toBe(true);
  });

  it('needs plant sites only when filtering to planted rounds', () => {
    expect(needsRoundDetail(f({ plant: 'no', plantSites: ['A'] }))).toBe(false);
    expect(needsRoundDetail(f({ plant: 'yes', plantSites: ['A'] }))).toBe(true);
  });

  it('needs detail for every actor and XvX filter', () => {
    expect(needsRoundDetail(f({ multikill: 'p:p1' }))).toBe(true);
    expect(needsRoundDetail(f({ kills: ['p:p1'] }))).toBe(true);
    expect(needsRoundDetail(f({ deaths: ['p:p1'] }))).toBe(true);
    expect(needsRoundDetail(f({ assists: ['p:p1'] }))).toBe(true);
    expect(needsRoundDetail(f({ aliveUs: 0 }))).toBe(true);
    expect(needsRoundDetail(f({ aliveThem: 1 }))).toBe(true);
    expect(needsRoundDetail(f({ alivePlayers: ['p1'] }))).toBe(true);
  });
});

/* --------------------------------------------------------- evaluateRoundPct */

describe('evaluateRoundPct — filters stored on rounds', () => {
  // 14 rounds: 0-11 on Attack (6W), 12-13 on Defense (W, L).
  const ascent = () => game({ map: 'Ascent', startingSide: 'Attack', rounds: rounds('WLWLWLWLWLWL WL') });
  // No starting side, one blank round: 3 played, 2 won.
  const bind = () => game({ map: 'Bind', rounds: rounds('WW-L') });

  it('counts every played round with no filters', () => {
    const res = evaluateRoundPct([ascent(), bind()], F);
    expect(res.overall).toEqual({ wins: 9, total: 17 });
    expect(res.baseline).toEqual({ wins: 9, total: 17 });
    expect(res.bySide).toEqual({ Attack: { wins: 6, total: 12 }, Defense: { wins: 1, total: 2 } });
    expect(res.gamesConsidered).toBe(2);
    expect(res.gamesWithoutDetail).toBe(0);
    expect(res.matches[1].rounds).toEqual([1, 2, 4]); // 1-based, blank round 3 skipped
    expect(res.matches[1].wins).toBe(2);
  });

  it('keeps the baseline over every game even when a map filter narrows the rest', () => {
    const res = evaluateRoundPct([ascent(), bind()], f({ maps: ['Bind'] }));
    expect(res.baseline).toEqual({ wins: 9, total: 17 });
    expect(res.overall).toEqual({ wins: 2, total: 3 });
    expect(res.gamesConsidered).toBe(1);
    expect(res.byMap).toEqual([{ map: 'Bind', tally: { wins: 2, total: 3 } }]);
  });

  it('filters by side, using the second-half swap and skipping games with no starting side', () => {
    const def = evaluateRoundPct([ascent(), bind()], f({ side: 'Defense' }));
    expect(def.overall).toEqual({ wins: 1, total: 2 });
    expect(def.matches).toHaveLength(1);
    expect(def.matches[0].rounds).toEqual([13, 14]);
    const atk = evaluateRoundPct([ascent(), bind()], f({ side: 'Attack' }));
    expect(atk.overall).toEqual({ wins: 6, total: 12 });

    const defStart = game({ startingSide: 'Defense', rounds: rounds('WLWLWLWLWLWL WL') });
    expect(evaluateRoundPct([defStart], f({ side: 'Attack' })).overall).toEqual({ wins: 1, total: 2 });
  });

  it('sorts byMap by rounds matched, then by map name', () => {
    const games = [
      game({ map: 'Bind', rounds: rounds('WL') }),
      game({ map: 'Haven', rounds: rounds('WWL') }),
      game({ map: 'Ascent', rounds: rounds('LL') }),
    ];
    const res = evaluateRoundPct(games, F);
    expect(res.byMap.map((m) => m.map)).toEqual(['Haven', 'Ascent', 'Bind']);
    expect(res.byMap[0].tally).toEqual({ wins: 2, total: 3 });
  });

  describe('first blood / first death', () => {
    const fbGame = () =>
      game({
        stats: [
          stat({ playerId: 'p1', agent: 'Jett' }),
          stat({ playerId: 'p2', agent: 'Sova' }),
          stat({ playerId: 'p3', agent: 'Omen' }),
        ],
        rounds: [
          { result: 'W', firstBlood: true, firstBloodPlayerId: 'p1' },
          { result: 'L', firstBlood: true, firstBloodPlayerId: 'p2' },
          { result: 'L', firstBlood: false, firstDeathPlayerId: 'p3' },
          { result: 'W', firstBlood: false, firstDeathPlayerId: 'p1' },
          { result: 'W' },
          { result: 'W', firstBlood: true },
        ],
      });
    const run = (o: Partial<RoundPctFilters>) => evaluateRoundPct([fbGame()], f(o));

    it('fb keeps rounds we opened, fd rounds we lost the opener (unset counts as neither)', () => {
      expect(run({ firstEvent: 'fb' }).overall).toEqual({ wins: 2, total: 3 });
      expect(run({ firstEvent: 'fd' }).overall).toEqual({ wins: 1, total: 2 });
      expect(run({ firstEvent: 'fd' }).matches[0].rounds).toEqual([3, 4]);
    });

    it('narrows to the player, agent or class who got / gave up the opener', () => {
      expect(run({ firstEvent: 'fb', firstSubject: 'p:p1' }).matches[0].rounds).toEqual([1]);
      expect(run({ firstEvent: 'fb', firstSubject: 'a:Sova' }).matches[0].rounds).toEqual([2]);
      expect(run({ firstEvent: 'fb', firstSubject: 'c:initiator' }).matches[0].rounds).toEqual([2]);
      expect(run({ firstEvent: 'fb', firstSubject: 'c:duelist' }).matches[0].rounds).toEqual([1]);
      expect(run({ firstEvent: 'fd', firstSubject: 'p:p3' }).matches[0].rounds).toEqual([3]);
      expect(run({ firstEvent: 'fd', firstSubject: 'a:Jett' }).matches[0].rounds).toEqual([4]);
      expect(run({ firstEvent: 'fd', firstSubject: 'c:controller' }).matches[0].rounds).toEqual([3]);
      expect(run({ firstEvent: 'fb', firstSubject: 'a:Raze' }).matches).toEqual([]);
    });

    it('treats an unparseable subject as no constraint', () => {
      expect(run({ firstEvent: 'fb', firstSubject: 'x:nope' }).overall.total).toBe(3);
    });
  });

  it('filters by spike plant, treating unset as not planted', () => {
    const g = game({
      rounds: [
        { result: 'W', planted: true },
        { result: 'L', planted: true },
        { result: 'W', planted: false },
        { result: 'L' },
      ],
    });
    expect(evaluateRoundPct([g], f({ plant: 'yes' })).overall).toEqual({ wins: 1, total: 2 });
    const no = evaluateRoundPct([g], f({ plant: 'no' }));
    expect(no.overall).toEqual({ wins: 1, total: 2 });
    expect(no.matches[0].rounds).toEqual([3, 4]);
  });
});

describe('evaluateRoundPct — filters that read the tracker response', () => {
  const matched = (o: Partial<RoundPctFilters>, games: Game[] = [trackerGame()]) => {
    const res = evaluateRoundPct(games, f(o));
    return res.matches.flatMap((m) => m.rounds);
  };

  it('filters planted rounds by site', () => {
    expect(matched({ plant: 'yes', plantSites: ['A'] })).toEqual([1]);
    expect(matched({ plant: 'yes', plantSites: ['B'] })).toEqual([3]);
    expect(matched({ plant: 'yes', plantSites: ['A', 'B'] })).toEqual([1, 3]);
    expect(matched({ plant: 'yes', plantSites: ['C'] })).toEqual([]);
  });

  it('filters multikills (3+ kills) by subject', () => {
    expect(matched({ multikill: 'p:p3' })).toEqual([1]);
    expect(matched({ multikill: 'c:controller' })).toEqual([1]);
    expect(matched({ multikill: 'a:Omen' })).toEqual([1]);
    expect(matched({ multikill: 'p:p1' })).toEqual([]);
  });

  it('requires every listed subject to have a kill / death / assist', () => {
    expect(matched({ kills: ['p:p1'] })).toEqual([1]);
    expect(matched({ kills: ['a:KAY/O'] })).toEqual([3]);
    expect(matched({ kills: ['c:duelist'] })).toEqual([1]);
    expect(matched({ kills: ['p:p1', 'p:p3'] })).toEqual([1]);
    expect(matched({ kills: ['p:p1', 'p:p5'] })).toEqual([]);
    expect(matched({ deaths: ['p:p1'] })).toEqual([1, 2]);
    expect(matched({ deaths: ['p:p5'] })).toEqual([2]);
    expect(matched({ assists: ['p:p4'] })).toEqual([1]);
    expect(matched({ assists: ['p:p1'] })).toEqual([3]);
    expect(matched({ assists: ['c:sentinel'] })).toEqual([1]);
  });

  it('matches XvX layouts the round passed through', () => {
    expect(matched({ aliveUs: 3, aliveThem: 3 })).toEqual([1]);
    expect(matched({ aliveUs: 5, aliveThem: 4 })).toEqual([1, 3]);
    expect(matched({ aliveUs: 0 })).toEqual([2]);
    expect(matched({ aliveThem: 0 })).toEqual([1]);
    expect(matched({ aliveUs: 4, aliveThem: 3 })).toEqual([]); // skipped by the same-tick trade
    expect(matched({ aliveUs: 3, aliveThem: 0, alivePlayers: ['p3'] })).toEqual([1]);
    expect(matched({ aliveUs: 3, alivePlayers: ['p1'] })).toEqual([]);
    expect(matched({ alivePlayers: ['p1'] })).toEqual([1, 2, 3]);
    expect(matched({ aliveUs: 1, alivePlayers: ['p5'] })).toEqual([2]);
  });

  it('filters first blood / death by whether the opener was traded', () => {
    expect(matched({ firstEvent: 'fb', firstTraded: 'yes' })).toEqual([1]);
    expect(matched({ firstEvent: 'fb', firstTraded: 'no' })).toEqual([3]);
    expect(matched({ firstEvent: 'fd', firstTraded: 'no' })).toEqual([2]);
    expect(matched({ firstEvent: 'fd', firstTraded: 'yes' })).toEqual([]);
  });

  it('reports win tallies by side and map on detail filters', () => {
    const res = evaluateRoundPct([trackerGame()], f({ deaths: ['p:p1'] }));
    expect(res.overall).toEqual({ wins: 1, total: 2 });
    expect(res.bySide.Attack).toEqual({ wins: 1, total: 2 });
    expect(res.byMap).toEqual([{ map: 'Ascent', tally: { wins: 1, total: 2 } }]);
    expect(res.matches[0].wins).toBe(1);
  });

  it('skips games without detail and counts them, but only within the map filter', () => {
    const manual = game({ map: 'Ascent', rounds: rounds('WWW'), stats: ourStats() });
    const otherMap = game({ map: 'Bind', rounds: rounds('WWW'), stats: ourStats() });
    const res = evaluateRoundPct([trackerGame(), manual, otherMap], f({ kills: ['p:p1'], maps: ['Ascent'] }));
    expect(res.gamesConsidered).toBe(1);
    expect(res.gamesWithoutDetail).toBe(1);
    expect(res.overall).toEqual({ wins: 1, total: 1 });
    expect(res.baseline).toEqual({ wins: 8, total: 9 });
  });

  it('drops rounds the tracker response does not cover when a detail filter is on', () => {
    const g = trackerGame({ rounds: [...GAME_ROUNDS, { result: 'W' }] });
    expect(matched({ alivePlayers: ['p1'] }, [g])).toEqual([1, 2, 3]);
    expect(evaluateRoundPct([g], F).overall.total).toBe(4);
  });
});
