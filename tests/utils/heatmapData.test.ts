import { describe, expect, it } from 'vitest';
import {
  buildHeatmapMatchFromRawExport,
  gameToImageUV,
  invertHeatmapEvents,
  isHeatmapRawExport,
  mergeHeatmapMatches,
  viewDirectionUV,
  type HeatmapEvent,
  type HeatmapMatch,
  type RawExport,
} from '../../src/utils/heatmapData';
import { BLUE, MAP_DETAILS, RED, tenPlayers, trackerMatch, type TRound } from './fixtures';

const [ACE, BOLT, , , ECHO] = RED;
const [FOX, GALE, HAZE] = BLUE;

/** 13 rounds so round 13 is on the other side. Round 1 has a B plant at
 * 30s; round 13 has an unlabeled plant. */
function sampleExport(): RawExport {
  const rs: TRound[] = Array.from({ length: 13 }, () => ({ winner: 'Red' as const }));
  rs[0] = {
    winner: 'Red',
    plant: { roundTime: 30000, site: 'b' },
    kills: [
      { t: 20000, killer: ACE, victim: FOX, killerLoc: { x: 100, y: 200 }, victimLoc: { x: 300, y: 400 }, view: 1.5 },
      { t: 30000, killer: HAZE, victim: BOLT, killerLoc: { x: 10, y: 20 }, victimLoc: { x: 30, y: 40 } },
      { t: 45000, killer: BOLT, victim: GALE, killerLoc: { x: 50, y: 60 }, victimLoc: { x: 70, y: 80 }, view: -0.5 },
    ],
  };
  rs[12] = {
    winner: 'Blue',
    plant: { roundTime: 10000 },
    kills: [{ t: 15000, killer: ECHO, victim: HAZE, killerLoc: { x: 1, y: 2 }, victimLoc: { x: 3, y: 4 } }],
  };
  return trackerMatch({ map: 'Ascent', players: tenPlayers(), rounds: rs }) as unknown as RawExport;
}

describe('isHeatmapRawExport', () => {
  it.each([
    [null],
    [undefined],
    ['text'],
    [42],
    [{}],
    [{ data: null }],
    [{ data: {} }],
    [{ data: { segments: [] } }],
    [{ data: { metadata: {}, segments: [] } }],
    [{ data: { metadata: { mapName: 7 }, segments: [] } }],
    [{ data: { metadata: { mapName: 'Bind' }, segments: {} } }],
  ])('rejects %j', (raw) => {
    expect(isHeatmapRawExport(raw)).toBe(false);
  });

  it('accepts a tracker.gg match response', () => {
    expect(isHeatmapRawExport({ data: { metadata: { mapName: 'Bind' }, segments: [] } })).toBe(true);
    expect(isHeatmapRawExport(sampleExport())).toBe(true);
  });
});

describe('buildHeatmapMatchFromRawExport', () => {
  const hm = () => buildHeatmapMatchFromRawExport(sampleExport(), 'game-7');

  it('carries the map, its transform and the full roster', () => {
    const m = hm();
    expect(m.map).toBe('Ascent');
    expect(m.mapDetails).toEqual(MAP_DETAILS);
    expect(m.players).toHaveLength(10);
    expect(m.players[0]).toEqual({ alias: ACE, id: ACE, team: 'Red', agent: 'Jett' });
    expect(m.players.find((p) => p.id === ECHO)!.agent).toBe('KAY/O');
  });

  it('makes a kill point and a death point per kill', () => {
    const m = hm();
    expect(m.events).toHaveLength(8);
    expect(m.events.filter((e) => e.kind === 'kill')).toHaveLength(4);
    expect(m.events.every((e) => e.gameId === 'game-7')).toBe(true);
  });

  it("places the kill point at the killer, with their facing and the victim as opponent", () => {
    const [kill] = hm().events;
    expect(kill).toEqual({
      round: 1,
      gameId: 'game-7',
      kind: 'kill',
      team: 'Red',
      side: 'attacker',
      player: ACE,
      agent: 'Jett',
      x: 100,
      y: 200,
      roundTime: 20000,
      afterPlant: false,
      plantSite: 'B',
      viewRadians: 1.5,
      opponent: FOX,
      opponentAgent: 'Raze',
      opponentX: 300,
      opponentY: 400,
    });
  });

  it("places the death point at the victim, with the killer's facing as the opponent's", () => {
    const death = hm().events[1];
    expect(death).toMatchObject({
      kind: 'death',
      team: 'Blue',
      side: 'defender',
      player: FOX,
      agent: 'Raze',
      x: 300,
      y: 400,
      opponent: ACE,
      opponentAgent: 'Jett',
      opponentX: 100,
      opponentY: 200,
      opponentViewRadians: 1.5,
    });
    expect(death.viewRadians).toBeUndefined();
  });

  it('counts a kill as after the plant only when strictly later', () => {
    const ev = hm().events.filter((e) => e.round === 1 && e.kind === 'kill');
    expect(ev.map((e) => [e.roundTime, e.afterPlant])).toEqual([
      [20000, false],
      [30000, false], // same moment as the plant
      [45000, true],
    ]);
  });

  it('reads each side per round, so sides swap at the half', () => {
    const r13 = hm().events.filter((e) => e.round === 13);
    expect(r13.map((e) => [e.kind, e.team, e.side, e.agent])).toEqual([
      ['kill', 'Red', 'defender', 'KAY/O'],
      ['death', 'Blue', 'attacker', 'Viper'],
    ]);
    // A plant with no site gives afterPlant but no site label.
    expect(r13[0].afterPlant).toBe(true);
    expect(r13[0].plantSite).toBeUndefined();
  });

  it('lists every plant with its site uppercased', () => {
    expect(hm().plants).toEqual([
      { time: 30000, site: 'B' },
      { time: 10000, site: '' },
    ]);
  });

  it('skips the kill point when the killer has no recorded location', () => {
    const raw = sampleExport();
    const killSeg = raw.data.segments.find((s) => s.type === 'player-round-kills')!;
    (killSeg.metadata as { playerLocations: unknown[] }).playerLocations = [
      { platformUserIdentifier: 'someone-else', location: { x: 0, y: 0 } },
    ];
    const ev = buildHeatmapMatchFromRawExport(raw, 'g').events.filter((e) => e.roundTime === 20000);
    expect(ev.map((e) => e.kind)).toEqual(['death']);
    expect(ev[0].opponentX).toBeUndefined();
    expect(ev[0].opponentViewRadians).toBeUndefined();
  });

  it('skips points for players missing from the roster', () => {
    const raw = sampleExport();
    raw.data.segments = raw.data.segments.filter(
      (s) => !(s.type === 'player-summary' && s.attributes.platformUserIdentifier === FOX)
    );
    const ev = buildHeatmapMatchFromRawExport(raw, 'g').events.filter((e) => e.roundTime === 20000);
    expect(ev.map((e) => e.kind)).toEqual(['kill']);
    expect(ev[0].opponent).toBe(FOX);
    expect(ev[0].opponentAgent).toBe('');
  });

  it('defaults the side to attacker when the round has no player-round line', () => {
    const raw = sampleExport();
    raw.data.segments = raw.data.segments.filter((s) => s.type !== 'player-round');
    const ev = buildHeatmapMatchFromRawExport(raw, 'g').events;
    expect(ev.every((e) => e.side === 'attacker')).toBe(true);
  });
});

/* -------------------------------------------------------------- merging */

function ev(overrides: Partial<HeatmapEvent>): HeatmapEvent {
  return {
    gameId: 'g',
    round: 1,
    kind: 'kill',
    team: 'Red',
    side: 'attacker',
    player: ACE,
    agent: 'Jett',
    x: 0,
    y: 0,
    roundTime: 1000,
    afterPlant: false,
    opponent: FOX,
    opponentAgent: 'Raze',
    ...overrides,
  };
}

function hmMatch(map: string, players: Array<[string, 'Red' | 'Blue']>, events: HeatmapEvent[], plants = [] as HeatmapMatch['plants']): HeatmapMatch {
  return {
    map,
    mapDetails: { ...MAP_DETAILS, xScalarToAdd: map === 'Bind' ? 9 : 0.5 },
    players: players.map(([id, team]) => ({ alias: id, id, team, agent: 'Jett' })),
    events,
    plants,
  };
}

describe('mergeHeatmapMatches', () => {
  const anchors = new Set([ACE]);
  const names = new Map([[ACE, 'Ace (app)']]);

  it('returns null when no match has an anchor player', () => {
    expect(mergeHeatmapMatches([], anchors, names)).toBeNull();
    const m = hmMatch('Ascent', [[FOX, 'Blue']], [ev({ team: 'Blue', player: FOX })]);
    expect(mergeHeatmapMatches([m], anchors, names)).toBeNull();
  });

  it("keeps only the anchor's team from each match, whatever color it was", () => {
    const m1 = hmMatch(
      'Ascent',
      [[ACE, 'Red'], [BOLT, 'Red'], [FOX, 'Blue']],
      [ev({ gameId: 'm1', team: 'Red' }), ev({ gameId: 'm1', team: 'Blue', player: FOX })],
      [{ time: 100, site: 'A' }]
    );
    const m2 = hmMatch(
      'Ascent',
      [[ACE, 'Blue'], [GALE, 'Blue'], [BOLT, 'Red']],
      [ev({ gameId: 'm2', team: 'Blue' }), ev({ gameId: 'm2', team: 'Red', player: BOLT })],
      [{ time: 200, site: 'B' }]
    );
    const out = mergeHeatmapMatches([m1, m2], anchors, names)!;
    expect(out.events.map((e) => `${e.gameId}:${e.team}`)).toEqual(['m1:Red', 'm2:Blue']);
    expect(out.players.map((p) => p.id)).toEqual([ACE, BOLT, GALE]);
    expect(out.plants).toEqual([
      { time: 100, site: 'A' },
      { time: 200, site: 'B' },
    ]);
  });

  it('skips matches without an anchor, and takes the map from the first that has one', () => {
    const skipped = hmMatch('Bind', [[FOX, 'Red']], [ev({ gameId: 'skip' })], [{ time: 1, site: 'C' }]);
    const kept = hmMatch('Ascent', [[ACE, 'Red']], [ev({ gameId: 'keep' })]);
    const out = mergeHeatmapMatches([skipped, kept], anchors, names)!;
    expect(out.map).toBe('Ascent');
    expect(out.mapDetails.xScalarToAdd).toBe(0.5);
    expect(out.events.map((e) => e.gameId)).toEqual(['keep']);
    expect(out.plants).toEqual([]);
  });

  it('adds app names where known and lists each player once', () => {
    const m = hmMatch('Ascent', [[ACE, 'Red'], [BOLT, 'Red']], []);
    const out = mergeHeatmapMatches([m, m], anchors, names)!;
    expect(out.players).toEqual([
      { alias: ACE, id: ACE, team: 'Red', agent: 'Jett', appName: 'Ace (app)' },
      { alias: BOLT, id: BOLT, team: 'Red', agent: 'Jett', appName: undefined },
    ]);
  });
});

describe('invertHeatmapEvents', () => {
  it('moves each point to the opponent and swaps the two players', () => {
    const e = ev({
      kind: 'kill',
      side: 'attacker',
      player: ACE,
      agent: 'Jett',
      x: 1,
      y: 2,
      viewRadians: 0.5,
      opponent: FOX,
      opponentAgent: 'Raze',
      opponentX: 3,
      opponentY: 4,
    });
    const [inv] = invertHeatmapEvents([e]);
    expect(inv).toMatchObject({
      kind: 'kill', // kept, so color still means who got the kill
      team: 'Red',
      side: 'defender',
      player: FOX,
      agent: 'Raze',
      x: 3,
      y: 4,
      viewRadians: undefined,
      opponent: ACE,
      opponentAgent: 'Jett',
      opponentX: 1,
      opponentY: 2,
      opponentViewRadians: 0.5,
    });
  });

  it('flips defender to attacker', () => {
    const [inv] = invertHeatmapEvents([ev({ side: 'defender', opponentX: 0, opponentY: 0 })]);
    expect(inv.side).toBe('attacker');
  });

  it('drops points without an opponent location', () => {
    const out = invertHeatmapEvents([
      ev({ opponentX: 1 }),
      ev({ opponentY: 1 }),
      ev({}),
      ev({ opponentX: 0, opponentY: 0, roundTime: 7 }),
    ]);
    expect(out.map((e) => e.roundTime)).toEqual([7]);
  });

  it('round-trips back to the original', () => {
    const e = ev({ x: 1, y: 2, opponentX: 3, opponentY: 4, viewRadians: 1, opponentViewRadians: 2 });
    expect(invertHeatmapEvents(invertHeatmapEvents([e]))).toEqual([e]);
  });

  it('does not mutate its input', () => {
    const e = ev({ opponentX: 3, opponentY: 4 });
    const copy = { ...e };
    invertHeatmapEvents([e]);
    expect(e).toEqual(copy);
  });
});

/* -------------------------------------------------------------- geometry */

describe('gameToImageUV', () => {
  it('drives u from world y and v from world x', () => {
    const { u, v } = gameToImageUV(1000, 2000, MAP_DETAILS);
    expect(u).toBeCloseTo(2000 * 0.0001 + 0.5); // 0.7
    expect(v).toBeCloseTo(1000 * -0.0001 + 0.25); // 0.15
  });

  it('maps the origin to the scalar offsets', () => {
    expect(gameToImageUV(0, 0, MAP_DETAILS)).toEqual({ u: 0.5, v: 0.25 });
  });
});

describe('viewDirectionUV', () => {
  it('is a unit vector', () => {
    for (const a of [0, 0.3, 1, 2.5, -1.2, Math.PI]) {
      const { du, dv } = viewDirectionUV(500, -300, a, MAP_DETAILS);
      expect(Math.hypot(du, dv)).toBeCloseTo(1, 10);
    }
  });

  it('points along world +x (image -v here) at yaw 0', () => {
    const { du, dv } = viewDirectionUV(0, 0, 0, MAP_DETAILS);
    expect(du).toBeCloseTo(0, 10);
    expect(dv).toBeCloseTo(-1, 10);
  });

  it('points along world +y (image +u) at yaw π/2', () => {
    const { du, dv } = viewDirectionUV(0, 0, Math.PI / 2, MAP_DETAILS);
    expect(du).toBeCloseTo(1, 10);
    expect(dv).toBeCloseTo(0, 10);
  });

  it('gives a zero vector rather than NaN for a degenerate transform', () => {
    const flat = { xMultiplier: 0, yMultiplier: 0, xScalarToAdd: 0, yScalarToAdd: 0 };
    expect(viewDirectionUV(0, 0, 1, flat)).toEqual({ du: 0, dv: 0 });
  });
});
