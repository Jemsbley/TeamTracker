import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Game, GameStat, ScoutHeatEvent, ScoutMatch, ScoutingReport } from '../../src/types';
import {
  DEFAULT_MIN_PLAYERS,
  buildScoutScript,
  compAbilityRows,
  defaultScoutSince,
  favoriteMap,
  ingestScoutFiles,
  isLegacyReport,
  isMR24,
  isRiotId,
  parseTagList,
  rosterCount,
  scoutGames,
  scoutKey,
  scoutMapRows,
  scoutPlayers,
  scoutSince,
  scoutSummary,
  trackerCustomsUrl,
  visibleScoutMatches,
} from '../../src/utils/scouting';
import { BLUE, MAP_DETAILS, RED, game, rounds, scoreGame, stat, tenPlayers, trackerMatch, type TRound } from './fixtures';

afterEach(() => vi.useRealTimers());

/* ----------------------------------------------------------------- helpers */

const [ACE, BOLT, , , ECHO] = RED;
const [FOX, GALE] = BLUE;

let n = 0;
function sm(o: Partial<ScoutMatch> = {}): ScoutMatch {
  return { id: `sm-${++n}`, map: 'Ascent', date: '2026-10-01', rounds: [], stats: [], names: {}, ...o };
}

function report(o: Partial<ScoutingReport> = {}): ScoutingReport {
  return { id: 'rep-1', teamName: 'Opp', tags: [], ...o };
}

/** Five stat lines keyed by the scoutKeys of `ids`. */
function keyedStats(ids: string[], agents = ['Jett', 'Sova', 'Omen', 'Killjoy', 'Sage']): GameStat[] {
  return ids.map((id, i) => stat({ playerId: scoutKey(id), agent: agents[i] }));
}

/** Three rounds, Red wins 1 and 3. Ace opens R1 on Fox and is traded by Gale. */
const ROUNDS: TRound[] = [
  {
    winner: 'Red',
    kills: [
      { t: 10000, killer: ACE, victim: FOX, view: 1.23456 },
      { t: 12000, killer: GALE, victim: ACE, view: -0.98765 },
    ],
  },
  { winner: 'Blue', kills: [{ t: 5000, killer: FOX, victim: BOLT }] },
  { winner: 'Red', plant: { roundTime: 40000, site: 'b' }, kills: [{ t: 50000, killer: ECHO, victim: GALE }] },
];

type Resp = ReturnType<typeof trackerMatch>;
function resp(id: string, dateStarted: string, o: Partial<Parameters<typeof trackerMatch>[0]> = {}): Resp {
  return trackerMatch({ id, dateStarted, players: tenPlayers(), rounds: ROUNDS, ...o });
}
const file = (name: string, doc: unknown) => ({ name, text: JSON.stringify(doc) });
const bundle = (matches: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  source: 'teamtracker-scout',
  keptCount: Object.keys(matches).length,
  matches,
  ...extra,
});

/* ------------------------------------------------------------- Riot IDs */

describe('Riot ID helpers', () => {
  it('scoutKey trims, lowercases, tightens the # and collapses spaces', () => {
    expect(scoutKey('Ace#NA1')).toBe('ace#na1');
    expect(scoutKey('  Ace #  NA1 ')).toBe('ace#na1');
    expect(scoutKey('Big   Name#Tag')).toBe('big name#tag');
    expect(scoutKey('Big\tName # T')).toBe('big name#t');
  });

  it('isRiotId wants exactly one # with something on both sides', () => {
    expect(isRiotId('a#b')).toBe(true);
    expect(isRiotId('  Big Name#NA1  ')).toBe(true);
    expect(isRiotId('ab')).toBe(false);
    expect(isRiotId('#b')).toBe(false);
    expect(isRiotId('a#')).toBe(false);
    expect(isRiotId('a#b#c')).toBe(false);
    expect(isRiotId('')).toBe(false);
  });

  it('parseTagList splits on lines, commas, semicolons and tabs, never spaces, and dedupes', () => {
    const text = 'Ace#NA1\nace # na1, Bolt#NA1;Cinder Name # X\tDusk#NA1\r\n\n  ,';
    expect(parseTagList(text)).toEqual(['Ace#NA1', 'Bolt#NA1', 'Cinder Name#X', 'Dusk#NA1']);
    expect(parseTagList('')).toEqual([]);
  });

  it('trackerCustomsUrl encodes the Riot ID', () => {
    expect(trackerCustomsUrl(' Ace#NA1 ')).toBe('https://tracker.gg/valorant/profile/riot/Ace%23NA1/customs');
    expect(trackerCustomsUrl('Big Name#T')).toBe('https://tracker.gg/valorant/profile/riot/Big%20Name%23T/customs');
  });
});

/* ------------------------------------------------------- report settings */

describe('report settings', () => {
  it('defaultScoutSince is Sep 1 once it has passed, else Jan 1, in local time', () => {
    expect(defaultScoutSince(new Date(2026, 0, 1))).toBe('2026-01-01');
    expect(defaultScoutSince(new Date(2026, 7, 31, 23, 59))).toBe('2026-01-01');
    expect(defaultScoutSince(new Date(2026, 8, 1))).toBe('2026-09-01');
    expect(defaultScoutSince(new Date(2026, 11, 31))).toBe('2026-09-01');
    // 11pm Aug 31 in New York is already Sep 1 in UTC.
    expect(defaultScoutSince(new Date('2026-09-01T03:00:00Z'))).toBe('2026-01-01');
  });

  it('defaultScoutSince defaults to today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    expect(defaultScoutSince()).toBe('2026-09-01');
    vi.setSystemTime(new Date(2027, 2, 1, 12));
    expect(defaultScoutSince()).toBe('2027-01-01');
  });

  it('scoutSince uses the report date, falling back to the default', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    expect(scoutSince(report({ since: '2026-03-04' }))).toBe('2026-03-04');
    expect(scoutSince(report({ since: null }))).toBe('2026-09-01');
    expect(scoutSince(report({ since: '' }))).toBe('2026-09-01');
    expect(scoutSince(report())).toBe('2026-09-01');
  });

  it('isLegacyReport is true only without a tag list', () => {
    expect(isLegacyReport(report({ tags: undefined }))).toBe(true);
    expect(isLegacyReport(report({ tags: null }))).toBe(true);
    expect(isLegacyReport(report({ tags: [] }))).toBe(false);
    expect(isLegacyReport(report({ tags: ['Ace#NA1'] }))).toBe(false);
  });
});

/* ---------------------------------------------------------------- script */

describe('buildScoutScript', () => {
  const opts = { teamName: 'Opp Team', tags: ['Ace #NA1', 'Bolt#NA1'], minPlayers: 4, since: '2026-09-01' };

  it('fills every placeholder', () => {
    const s = buildScoutScript(opts);
    expect(s).not.toMatch(/__(TEAM_LABEL|TEAM|ROSTER|MIN|SINCE)__/);
    expect(s.split('\n')[0]).toBe('// TeamTracker scouting script for Opp Team.');
    expect(s).toContain('const TEAM = "Opp Team";');
    expect(s).toContain('const ROSTER = ["ace#na1","bolt#na1"];');
    expect(s).toContain('const MIN_ON_TEAM = 4;');
    expect(s).toContain('const SINCE = "2026-09-01";');
  });

  it('inserts $-patterns literally', () => {
    const s = buildScoutScript({ ...opts, teamName: "A $& B $1 $$ $' $`", tags: ['Bolt$&#X', 'C$1#Y'] });
    expect(s.split('\n')[0]).toBe("// TeamTracker scouting script for A $& B $1 $$ $' $`.");
    expect(s).toContain('const TEAM = "A $& B $1 $$ $\' $`";');
    expect(s).toContain('const ROSTER = ["bolt$&#x","c$1#y"];');
  });

  it('does not let a value pick up a later placeholder', () => {
    const s = buildScoutScript({ ...opts, teamName: '__SINCE__ __ROSTER__' });
    expect(s).toContain('const TEAM = "__SINCE__ __ROSTER__";');
    expect(s).toContain('const SINCE = "2026-09-01";');
  });

  it('keeps line terminators out of the comment label but not the name', () => {
    const name = 'Evil\nalert(1)\u2028x\r\ny\u2029)(';
    const s = buildScoutScript({ ...opts, teamName: name });
    const firstLine = s.split(/\r\n|[\n\r\u2028\u2029]/)[0];
    expect(firstLine).toBe('// TeamTracker scouting script for Evil alert(1) x y )(.');
    expect(s).toContain(`const TEAM = ${JSON.stringify(name)};`);
    // Still a valid script: nothing escaped the comment.
    expect(() => new Function(s)).not.toThrow();
  });

  it('produces a script that parses for an ordinary roster', () => {
    expect(() => new Function(buildScoutScript(opts))).not.toThrow();
  });
});

/* ---------------------------------------------------------------- ingest */

describe('ingestScoutFiles', () => {
  it('reads a single tracker.gg response and projects it from the roster side', () => {
    const s = ingestScoutFiles([file('one.json', resp('m1', '2026-10-01T18:00:00.000Z'))], RED, []);
    expect(s).toMatchObject({ added: 1, updated: 0, duplicates: 0, skipped: 0, unreadable: 0, errors: [] });
    const m = s.matches[0];
    expect(m.id).toBe('m1');
    expect(m.map).toBe('Ascent');
    expect(m.date).toBe('2026-10-01');
    expect(m.startingSide).toBe('Attack');
    expect(m.rounds.map((r) => r.result)).toEqual(['W', 'L', 'W']);
    expect(m.rounds[0]).toMatchObject({ firstBlood: true, firstBloodPlayerId: 'ace#na1' });
    expect(m.rounds[1]).toMatchObject({ firstBlood: false, firstDeathPlayerId: 'bolt#na1' });
    expect(m.rounds.map((r) => r.planted)).toEqual([false, false, true]);
    expect(m.stats.map((st) => st.playerId)).toEqual(RED.map(scoutKey));
    expect(m.stats.map((st) => st.agent)).toEqual(['Jett', 'Sova', 'Omen', 'Killjoy', 'KAY/O']);
    expect(m.names).toEqual(Object.fromEntries(RED.map((id) => [scoutKey(id), id])));
  });

  it('dates an evening match on the local day it was played', () => {
    const s = ingestScoutFiles([file('a.json', resp('m1', '2026-10-02T01:30:00.000Z'))], RED, []);
    expect(s.matches[0].date).toBe('2026-10-01');
  });

  it("keeps the roster side's kills and deaths as heatmap points", () => {
    const m = ingestScoutFiles([file('a.json', resp('m1', '2026-10-01T18:00:00Z'))], RED, []).matches[0];
    expect(m.heatmap?.mapDetails).toEqual(MAP_DETAILS);
    const ev = m.heatmap!.events;
    // Red kills: Ace on Fox, Echo on Gale. Red deaths: Ace (to Gale), Bolt (to Fox).
    expect(ev.map((e) => [e.kind, e.player, e.opponent])).toEqual([
      ['kill', ACE, FOX],
      ['death', ACE, GALE],
      ['death', BOLT, FOX],
      ['kill', ECHO, GALE],
    ]);
    for (const e of ev) {
      expect(e).not.toHaveProperty('gameId');
      expect(e).not.toHaveProperty('team');
    }
    expect(ev[0].viewRadians).toBe(1.235);
    expect(ev[1].opponentViewRadians).toBe(-0.988);
    expect(ev[1].viewRadians).toBeUndefined();
    expect(ev[3].afterPlant).toBe(true);
    expect(ev[3].plantSite).toBe('B');
  });

  it('projects from Blue when the roster played Blue', () => {
    const m = ingestScoutFiles([file('a.json', resp('m1', '2026-10-01T18:00:00Z'))], BLUE.slice(0, 3), []).matches[0];
    expect(m.rounds.map((r) => r.result)).toEqual(['L', 'W', 'L']);
    expect(m.startingSide).toBe('Defense');
    expect(m.stats.map((st) => st.playerId)).toEqual(BLUE.map(scoutKey));
  });

  it('has no heatmap when the response lacks mapDetails', () => {
    const m = ingestScoutFiles(
      [file('a.json', resp('m1', '2026-10-01T18:00:00Z', { mapDetails: null }))],
      RED,
      []
    ).matches[0];
    expect(m.heatmap).toBeUndefined();
  });

  it('reads script bundles, dedupes across files and sorts by date', () => {
    const m1 = resp('m1', '2026-10-01T18:00:00Z');
    const m2 = resp('m2', '2026-09-15T18:00:00Z');
    const m3 = resp('m3', '2026-11-20T18:00:00Z');
    const s = ingestScoutFiles(
      [file('ace.json', bundle({ m1, m2 })), file('bolt.json', bundle({ m1, m3 })), file('single.json', m2)],
      RED,
      []
    );
    expect(s.added).toBe(3);
    expect(s.duplicates).toBe(2);
    expect(s.matches.map((m) => m.id)).toEqual(['m2', 'm1', 'm3']);
  });

  it('counts already-uploaded matches as duplicates and keeps existing ones', () => {
    const first = ingestScoutFiles([file('a.json', resp('m1', '2026-10-01T18:00:00Z'))], RED, []);
    const older = sm({ id: 'old', date: '2026-01-01' });
    const again = ingestScoutFiles(
      [file('a.json', resp('m1', '2026-10-01T18:00:00Z'))],
      RED,
      [older, ...first.matches]
    );
    expect(again).toMatchObject({ added: 0, duplicates: 1, updated: 0 });
    expect(again.matches.map((m) => m.id)).toEqual(['old', 'm1']);
    expect(again.matches[1]).toBe(first.matches[0]);
  });

  it('replaces an old copy that has no heatmap', () => {
    const prior = sm({ id: 'm1', date: '2026-10-01' });
    const s = ingestScoutFiles([file('a.json', resp('m1', '2026-10-01T18:00:00Z'))], RED, [prior]);
    expect(s).toMatchObject({ added: 0, updated: 1, duplicates: 0 });
    expect(s.matches).toHaveLength(1);
    expect(s.matches[0].heatmap).toBeDefined();
    expect(s.matches[0].stats).toHaveLength(5);
  });

  it("doesn't count a heatmap-less re-upload as an update", () => {
    const prior = sm({ id: 'm1', date: '2026-10-01' });
    const s = ingestScoutFiles(
      [file('a.json', resp('m1', '2026-10-01T18:00:00Z', { mapDetails: null }))],
      RED,
      [prior]
    );
    expect(s).toMatchObject({ updated: 0, duplicates: 1 });
    expect(s.matches[0]).toBe(prior);
  });

  it('skips matches that do not qualify', () => {
    const noId = resp('x', '2026-10-01T18:00:00Z');
    (noId.data.attributes as { id?: string }).id = undefined;
    const files = [
      file('mode.json', resp('a', '2026-10-01T18:00:00Z', { modeKey: 'deathmatch' })),
      file('map.json', resp('b', '2026-10-01T18:00:00Z', { map: 'The Range' })),
      file('empty.json', resp('c', '2026-10-01T18:00:00Z', { rounds: [] })),
      file('noid.json', noId),
    ];
    const s = ingestScoutFiles(files, RED, []);
    expect(s).toMatchObject({ added: 0, skipped: 4, unreadable: 0, errors: [] });
    expect(s.matches).toEqual([]);
  });

  it('skips internal practice (roster on both sides) and too few roster players', () => {
    const r = resp('m1', '2026-10-01T18:00:00Z');
    expect(ingestScoutFiles([file('a.json', r)], [...RED.slice(0, 4), BLUE[0]], []).skipped).toBe(1);
    expect(ingestScoutFiles([file('a.json', r)], RED.slice(0, 2), []).skipped).toBe(1);
    // Three is enough, whatever the report's own minimum.
    expect(ingestScoutFiles([file('a.json', r)], RED.slice(0, 3), []).added).toBe(1);
    // Matching is by scoutKey, so case and spacing don't matter.
    expect(ingestScoutFiles([file('a.json', r)], ['ace # na1', 'BOLT#NA1', ' cinder#na1 '], []).added).toBe(1);
  });

  it('counts a malformed match as unreadable without losing the rest of the upload', () => {
    const bad = resp('bad', '2026-10-05T18:00:00Z');
    const kill = bad.data.segments.find((s) => s.type === 'player-round-kills')!;
    delete (kill.metadata as Record<string, unknown>).playerLocations;
    const s = ingestScoutFiles(
      [
        file('ace.json', bundle({ m1: resp('m1', '2026-10-01T18:00:00Z'), bad, m2: resp('m2', '2026-10-09T18:00:00Z') })),
        file('bolt.json', resp('m3', '2026-10-03T18:00:00Z')),
      ],
      RED,
      []
    );
    expect(s.unreadable).toBe(1);
    expect(s.added).toBe(3);
    expect(s.errors).toEqual([]);
    expect(s.matches.map((m) => m.id)).toEqual(['m1', 'm3', 'm2']);
  });

  it('explains files that are not JSON, empty bundles and unrelated JSON', () => {
    const s = ingestScoutFiles(
      [
        { name: 'broken.json', text: '{nope' },
        file('empty.json', bundle({}, { keptCount: 0 })),
        file('other.json', { foo: 1 }),
        file('null.json', null),
        file('good.json', resp('m1', '2026-10-01T18:00:00Z')),
      ],
      RED,
      []
    );
    expect(s.errors).toEqual([
      "broken.json isn't valid JSON.",
      'empty.json has no matches in it — the script found none for this roster on that profile.',
      "other.json isn't a scouting script download or a tracker.gg match.",
      "null.json isn't a scouting script download or a tracker.gg match.",
    ]);
    expect(s.added).toBe(1);
  });
});

/* -------------------------------------------------------------- analysis */

describe('isMR24', () => {
  it('is true only for 24 played rounds not ending 13-11 either way', () => {
    expect(isMR24(sm({ rounds: rounds('W'.repeat(12) + 'L'.repeat(12)) }))).toBe(true);
    expect(isMR24(sm({ rounds: rounds('W'.repeat(14) + 'L'.repeat(10)) }))).toBe(true);
    expect(isMR24(sm({ rounds: rounds('W'.repeat(13) + 'L'.repeat(11)) }))).toBe(false);
    expect(isMR24(sm({ rounds: rounds('W'.repeat(11) + 'L'.repeat(13)) }))).toBe(false);
    expect(isMR24(sm({ rounds: rounds('W'.repeat(13) + 'L'.repeat(10)) }))).toBe(false);
    expect(isMR24(sm({ rounds: rounds('W'.repeat(14) + 'L'.repeat(12)) }))).toBe(false);
    // Blank rounds aren't played: 23 played + 1 blank.
    expect(isMR24(sm({ rounds: rounds('W'.repeat(12) + 'L'.repeat(11) + '-') }))).toBe(false);
    expect(isMR24(sm({ rounds: [] }))).toBe(false);
  });
});

describe('rosterCount / visibleScoutMatches', () => {
  const tags = ['Ace#NA1', 'Bolt#NA1', 'Cinder#NA1', 'Dusk#NA1', 'Echo#NA1'];

  it('rosterCount counts stat lines belonging to the tags', () => {
    const m = sm({ stats: keyedStats(['Ace#NA1', 'bolt # na1', 'Sub#X', 'Other#Y', 'Echo#NA1']) });
    expect(rosterCount(m, tags)).toBe(3);
    expect(rosterCount(m, [])).toBe(0);
  });

  it('applies the since date, minimum players and MR24 setting', () => {
    const full = keyedStats(tags);
    const four = keyedStats([...tags.slice(0, 4), 'Sub#X']);
    const early = sm({ id: 'early', date: '2026-08-31', stats: full, rounds: rounds('W') });
    const onDay = sm({ id: 'onDay', date: '2026-09-01', stats: full, rounds: rounds('W') });
    const fourMan = sm({ id: 'four', date: '2026-10-01', stats: four, rounds: rounds('W') });
    const mr24 = sm({ id: 'mr24', date: '2026-10-02', stats: full, rounds: rounds('W'.repeat(12) + 'L'.repeat(12)) });
    const matches = [early, onDay, fourMan, mr24];
    const ids = (r: Partial<ScoutingReport>) =>
      visibleScoutMatches(report({ tags, since: '2026-09-01', matches, ...r })).map((m) => m.id);

    expect(ids({})).toEqual(['onDay']); // default min is 5, MR24 off
    expect(DEFAULT_MIN_PLAYERS).toBe(5);
    expect(ids({ minPlayers: 4 })).toEqual(['onDay', 'four']);
    expect(ids({ includeMR24: true })).toEqual(['onDay', 'mr24']);
    expect(ids({ minPlayers: 4, includeMR24: true, since: '2026-01-01' })).toEqual(['early', 'onDay', 'four', 'mr24']);
    expect(visibleScoutMatches(report({ tags, matches: null }))).toEqual([]);
  });

  it('uses the default cutoff when the report has none', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 14, 12));
    const full = keyedStats(tags);
    const matches = [sm({ id: 'aug', date: '2026-08-30', stats: full }), sm({ id: 'oct', date: '2026-10-01', stats: full })];
    expect(visibleScoutMatches(report({ tags, matches })).map((m) => m.id)).toEqual(['oct']);
  });
});

describe('scoutGames', () => {
  const heat = (o: Partial<ScoutHeatEvent>): ScoutHeatEvent => ({
    round: 1,
    kind: 'kill',
    side: 'attacker',
    player: ACE,
    agent: 'Jett',
    x: 0,
    y: 0,
    roundTime: 0,
    afterPlant: false,
    opponent: FOX,
    opponentAgent: 'Raze',
    ...o,
  });

  it('turns matches into games with the same rounds and stats', () => {
    const m = sm({ id: 'm1', map: 'Bind', date: '2026-10-03', startingSide: 'Defense', rounds: rounds('WL'), stats: [stat()] });
    const [g] = scoutGames([m]);
    expect(g).toEqual({
      id: 'm1',
      seriesId: '',
      map: 'Bind',
      date: '2026-10-03',
      startingSide: 'Defense',
      rounds: m.rounds,
      stats: m.stats,
    });
  });

  it('fills missing trades from the heatmap kill timeline', () => {
    const own = { kills: 9, killsTraded: 9, deaths: 9, deathsTraded: 9, firstKills: 9, firstKillsTraded: 9, firstDeaths: 9, firstDeathsTraded: 9 };
    const m = sm({
      stats: [
        stat({ playerId: 'ace#na1' }),
        stat({ playerId: 'bolt#na1', trades: own }),
        stat({ playerId: 'cinder#na1' }),
      ],
      heatmap: {
        mapDetails: MAP_DETAILS,
        events: [
          // Ace kills Fox, Gale trades him 2s later.
          heat({ kind: 'kill', player: ACE, opponent: FOX, roundTime: 1000 }),
          heat({ kind: 'death', player: ACE, opponent: GALE, roundTime: 3000 }),
          heat({ kind: 'kill', player: BOLT, opponent: GALE, roundTime: 4000 }),
        ],
      },
    });
    const [g] = scoutGames([m]);
    expect(g.stats[0].trades).toEqual({
      kills: 1,
      killsTraded: 1,
      deaths: 1,
      deathsTraded: 1, // Bolt killed Gale 1s after Gale killed Ace
      firstKills: 1,
      firstKillsTraded: 1,
      firstDeaths: 0,
      firstDeathsTraded: 0,
    });
    expect(g.stats[1].trades).toBe(own); // kept, not recomputed
    expect(g.stats[2].trades).toBeUndefined(); // no kills on the timeline
  });

  it('leaves stats alone without a heatmap', () => {
    const m = sm({ stats: [stat({ playerId: 'ace#na1' })] });
    expect(scoutGames([m])[0].stats).toBe(m.stats);
  });
});

describe('scoutPlayers', () => {
  it("lists the report's players first, then subs, dropping #tags", () => {
    const rep = report({ id: 'rep-9', tags: ['Ace#NA1', 'bolt#na1'] });
    const matches = [
      sm({ names: { 'ace#na1': 'Ace#NA1', 'sub#x': 'Sub Name#X' } }),
      sm({ names: { 'bolt#na1': 'Bolt#NA1', 'sub#x': 'Sub Name#X' } }),
    ];
    expect(scoutPlayers(rep, matches)).toEqual([
      { id: 'ace#na1', rosterId: 'rep-9', name: 'Ace', isMainRoster: true },
      { id: 'bolt#na1', rosterId: 'rep-9', name: 'Bolt', isMainRoster: true },
      { id: 'sub#x', rosterId: 'rep-9', name: 'Sub Name', isMainRoster: false },
    ]);
  });

  it('names roster players from their tag when they have no matches', () => {
    expect(scoutPlayers(report({ tags: ['Cinder#NA1'] }), [])).toEqual([
      { id: 'cinder#na1', rosterId: 'rep-1', name: 'Cinder', isMainRoster: true },
    ]);
    expect(scoutPlayers(report({ tags: null }), [])).toEqual([]);
  });
});

describe('scoutSummary', () => {
  it('counts wins, losses and level (or unscored) maps as draws', () => {
    const games: Game[] = [
      game({ rounds: rounds('WWL') }),
      scoreGame(13, 7),
      scoreGame(5, 13),
      scoreGame(12, 12),
      game(),
    ];
    const s = scoutSummary(games);
    expect(s).toMatchObject({ wins: 2, losses: 1, draws: 2 });
    expect(s.economy.total).toBe(3);
    expect(s.economy.totalWins).toBe(2);
  });
});

describe('scoutMapRows / favoriteMap', () => {
  const X = ['Jett', 'Sova', 'Omen', 'Killjoy', 'Sage'];
  const Y = ['Raze', 'Fade', 'Viper', 'Cypher', 'Skye'];
  const Z = ['Neon', 'Breach', 'Brimstone', 'Chamber', 'Gekko'];
  const withComp = (map: Game['map'], comp: string[], won: boolean) =>
    game({ map, rounds: rounds(won ? 'W' : 'L'), stats: comp.map((agent, i) => stat({ playerId: `p${i}`, agent })) });

  it('lists maps played, most played first, then by name, with the top comp', () => {
    const rows = scoutMapRows([
      withComp('Lotus', X, true),
      withComp('Ascent', X, true),
      withComp('Ascent', X, false),
      withComp('Ascent', Y, true),
      withComp('Haven', Z, false),
      withComp('Haven', Y, true),
      game({ map: 'Bind', rounds: rounds('W'), stats: X.slice(0, 4).map((agent) => stat({ agent })) }),
    ]);
    expect(rows.map((r) => [r.map, r.plays, r.wins, r.losses])).toEqual([
      ['Ascent', 3, 2, 1],
      ['Haven', 2, 1, 1],
      ['Bind', 1, 1, 0],
      ['Lotus', 1, 1, 0],
    ]);
    // Most picked wins over a better record.
    expect(rows[0].topComp).toEqual({ agents: [...X].sort(), picks: 2, wins: 1, losses: 1 });
    // Tied on picks: the better record.
    expect(rows[1].topComp?.agents).toEqual([...Y].sort());
    // Only four agents: no comp.
    expect(rows[2].topComp).toBeNull();
  });

  it('breaks full ties alphabetically', () => {
    const rows = scoutMapRows([withComp('Ascent', Y, true), withComp('Ascent', X, true)]);
    // Same picks and record: "Cypher,Fade,…" sorts before "Jett,Killjoy,…".
    expect(rows[0].topComp?.agents).toEqual([...Y].sort());
  });

  it('favoriteMap is the most played map among the counted matches', () => {
    const tags = ['A#1', 'B#1', 'C#1', 'D#1', 'E#1'];
    const stats = keyedStats(tags);
    const rep = report({
      tags,
      since: '2026-01-01',
      matches: [
        sm({ map: 'Bind', stats, rounds: rounds('W') }),
        sm({ map: 'Haven', stats, rounds: rounds('W') }),
        sm({ map: 'Haven', stats, rounds: rounds('L') }),
        // Too early to count, so Split doesn't win.
        sm({ map: 'Split', date: '2025-12-01', stats }),
        sm({ map: 'Split', date: '2025-12-01', stats }),
        sm({ map: 'Split', date: '2025-12-01', stats }),
      ],
    });
    expect(favoriteMap(rep)).toBe('Haven');
    expect(favoriteMap(report({ tags, matches: [] }))).toBeNull();
  });
});

describe('compAbilityRows', () => {
  const COMP = ['Jett', 'Sova', 'Omen', 'Killjoy', 'Sage'];
  const names = { 'ace#na1': 'Ace#NA1', 'bolt#na1': 'Bolt#NA1' };
  const compMatch = (abilities: Partial<Record<string, GameStat['abilities']>>, comp = COMP) =>
    sm({
      names,
      stats: comp.map((agent, i) =>
        stat({ playerId: i === 0 ? 'ace#na1' : i === 1 ? 'bolt#na1' : `p${i}`, agent, abilities: abilities[agent] })
      ),
    });

  it('pools casts per player and agent over matches with exactly that comp', () => {
    const matches = [
      compMatch({ Jett: { c: 2, q: 4, e: 6, x: 1, rounds: 20 }, Sova: { c: 10, q: 0, e: 0, x: 0, rounds: 20 } }),
      compMatch({ Jett: { c: 2, q: 0, e: 4, x: 3, rounds: 20 } }),
      // Different comp: ignored.
      compMatch({ Jett: { c: 100, q: 100, e: 100, x: 100, rounds: 1 } }, ['Jett', 'Sova', 'Omen', 'Killjoy', 'Cypher']),
    ];
    const rows = compAbilityRows(matches, ['Sova', 'Jett', 'Omen', 'Killjoy', 'Sage']);
    expect(rows.map((r) => [r.agent, r.name, r.playerId])).toEqual([
      ['Sova', 'Bolt', 'bolt#na1'],
      ['Jett', 'Ace', 'ace#na1'],
    ]);
    const jett = rows[1].usage;
    expect(jett.totals).toEqual({ c: 4, q: 4, e: 10, x: 4 });
    expect(jett.rounds).toBe(40);
    expect(jett.maps).toBe(2);
    expect(jett.c).toBeCloseTo(0.1);
    expect(jett.q).toBeCloseTo(0.1);
    expect(jett.e).toBeCloseTo(0.25);
    expect(jett.x).toBe(2);
    expect(rows[0].usage.c).toBeCloseTo(0.5);
    expect(rows[0].usage.maps).toBe(1);
  });

  it('matches the comp regardless of agent order and is empty without casts', () => {
    expect(compAbilityRows([compMatch({})], COMP)).toEqual([]);
    const rows = compAbilityRows([compMatch({ Omen: { c: 1, q: 1, e: 1, x: 1, rounds: 1 } })], [...COMP].reverse());
    expect(rows.map((r) => r.agent)).toEqual(['Omen']);
    expect(rows[0].name).toBe('p2'); // no Riot ID on file: the key, minus any #tag
  });
});
