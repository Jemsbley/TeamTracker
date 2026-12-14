import { describe, expect, it } from 'vitest';
import {
  DECIDER_SIDE_TEAM,
  PICKBAN_STEPS,
  POOL_SIZE,
  isUs,
  latestMapPool,
  otherSide,
  ourStartingSide,
  playedMaps,
  sidePickerForStep,
} from '../../src/utils/pickBan';
import type { SeriesPickBan, ValorantMap } from '../../src/types';
import { series } from './fixtures';

const POOL: ValorantMap[] = ['Abyss', 'Ascent', 'Bind', 'Corrode', 'Haven', 'Lotus', 'Sunset'];

describe('PICKBAN_STEPS', () => {
  it('has six alternating steps per format, team 1 first', () => {
    for (const steps of Object.values(PICKBAN_STEPS)) {
      expect(steps).toHaveLength(6);
      expect(steps.map((s) => s.team)).toEqual([1, 2, 1, 2, 1, 2]);
    }
  });

  it('is all bans for BO1, ban-ban-pick-pick-ban-ban for BO3, ban-ban-pick×4 for BO5', () => {
    const kinds = (f: keyof typeof PICKBAN_STEPS) => PICKBAN_STEPS[f].map((s) => s.kind);
    expect(kinds('BO1')).toEqual(['ban', 'ban', 'ban', 'ban', 'ban', 'ban']);
    expect(kinds('BO3')).toEqual(['ban', 'ban', 'pick', 'pick', 'ban', 'ban']);
    expect(kinds('BO5')).toEqual(['ban', 'ban', 'pick', 'pick', 'pick', 'pick']);
  });

  it('leaves exactly one decider map from a pool of seven', () => {
    expect(POOL_SIZE).toBe(7);
    for (const steps of Object.values(PICKBAN_STEPS)) expect(POOL_SIZE - steps.length).toBe(1);
  });

  it('gives the decider side pick to team 1 in BO1/BO3 and team 2 in BO5', () => {
    expect(DECIDER_SIDE_TEAM).toEqual({ BO1: 1, BO3: 1, BO5: 2 });
  });
});

describe('side helpers', () => {
  it('has the other team pick the side on a pick step, nobody on a ban', () => {
    expect(sidePickerForStep({ team: 1, kind: 'pick' })).toBe(2);
    expect(sidePickerForStep({ team: 2, kind: 'pick' })).toBe(1);
    expect(sidePickerForStep({ team: 1, kind: 'ban' })).toBeUndefined();
  });

  it('flips sides', () => {
    expect(otherSide('Attack')).toBe('Defense');
    expect(otherSide('Defense')).toBe('Attack');
  });

  it('knows which team is us', () => {
    expect(isUs(1, 'us')).toBe(true);
    expect(isUs(2, 'us')).toBe(false);
    expect(isUs(1, 'opp')).toBe(false);
    expect(isUs(2, 'opp')).toBe(true);
  });

  it('gives our starting side: theirs if we picked it, the other one if they did', () => {
    expect(ourStartingSide(1, 'Attack', 'us')).toBe('Attack');
    expect(ourStartingSide(2, 'Attack', 'us')).toBe('Defense');
    expect(ourStartingSide(2, 'Defense', 'opp')).toBe('Defense');
    expect(ourStartingSide(1, 'Defense', 'opp')).toBe('Attack');
  });
});

describe('playedMaps', () => {
  const bo3: SeriesPickBan = {
    pool: POOL,
    team1: 'us',
    moves: [
      { map: 'Abyss' }, // us ban
      { map: 'Ascent' }, // opp ban
      { map: 'Bind', side: 'Attack' }, // us pick, opp chose Attack
      { map: 'Haven' }, // opp pick, side not chosen yet
      { map: 'Lotus' }, // us ban
      { map: 'Sunset' }, // opp ban
    ],
    deciderSide: 'Defense',
  };

  it('lists picks in order, then the decider', () => {
    const out = playedMaps('BO3', bo3);
    expect(out.map((m) => m.map)).toEqual(['Bind', 'Haven', 'Corrode']);
    expect(out.map((m) => m.number)).toEqual([1, 2, 3]);
    expect(out.map((m) => m.pickedBy)).toEqual([1, 2, null]);
  });

  it('works out who picks the side and our starting side', () => {
    const [m1, m2, decider] = playedMaps('BO3', bo3);
    expect(m1).toMatchObject({ sidePickerTeam: 2, sidePickerSide: 'Attack', ourSide: 'Defense' });
    expect(m2).toMatchObject({ sidePickerTeam: 1, sidePickerSide: undefined, ourSide: undefined });
    expect(decider).toMatchObject({ sidePickerTeam: 1, sidePickerSide: 'Defense', ourSide: 'Defense' });
  });

  it('flips everything when we are team 2', () => {
    const [m1, , decider] = playedMaps('BO3', { ...bo3, team1: 'opp' });
    // Team 2 (us) chose Attack on map 1; team 1 (them) chose Defense on the decider.
    expect(m1.ourSide).toBe('Attack');
    expect(decider.ourSide).toBe('Attack');
  });

  it('has no decider until six maps are out of the pool', () => {
    const partial = { ...bo3, moves: bo3.moves.slice(0, 4) };
    expect(playedMaps('BO3', partial).map((m) => m.map)).toEqual(['Bind', 'Haven']);
    expect(playedMaps('BO3', { pool: [], team1: 'us', moves: [] })).toEqual([]);
  });

  it('skips pick steps with no map chosen', () => {
    const moves = bo3.moves.map((m, i) => (i === 2 ? {} : m));
    expect(playedMaps('BO3', { ...bo3, moves }).map((m) => m.map)).toEqual(['Haven']);
  });

  it('plays only the decider in a BO1', () => {
    const out = playedMaps('BO1', {
      pool: POOL,
      team1: 'us',
      moves: POOL.slice(0, 6).map((map) => ({ map })),
      deciderSide: 'Attack',
    });
    expect(out).toEqual([
      { number: 1, map: 'Sunset', pickedBy: null, sidePickerTeam: 1, sidePickerSide: 'Attack', ourSide: 'Attack' },
    ]);
  });

  it('plays four picks and a decider in a BO5, team 2 picking the decider side', () => {
    const out = playedMaps('BO5', {
      pool: POOL,
      team1: 'us',
      moves: POOL.slice(0, 6).map((map) => ({ map, side: 'Attack' as const })),
      deciderSide: 'Attack',
    });
    expect(out.map((m) => m.map)).toEqual(['Bind', 'Corrode', 'Haven', 'Lotus', 'Sunset']);
    expect(out.map((m) => m.pickedBy)).toEqual([1, 2, 1, 2, null]);
    expect(out.map((m) => m.ourSide)).toEqual(['Defense', 'Attack', 'Defense', 'Attack', 'Defense']);
  });
});

describe('latestMapPool', () => {
  const full = (date: string, pool: ValorantMap[] = POOL) =>
    series({ date, pickBan: { pool, team1: 'us', moves: [] } });
  const other: ValorantMap[] = ['Breeze', 'Fracture', 'Icebox', 'Pearl', 'Split', 'Summit', 'Sunset'];

  it('takes the pool of the most recent series with a full pool', () => {
    expect(latestMapPool([full('2026-09-01'), full('2026-10-01', other)])).toEqual(other);
    expect(latestMapPool([full('2026-10-01', other), full('2026-09-01')])).toEqual(other);
  });

  it('ignores partial pools and series without pick/ban', () => {
    const partial = full('2026-12-01', POOL.slice(0, 5));
    expect(latestMapPool([full('2026-09-01'), partial, series({ date: '2026-12-02' })])).toEqual(POOL);
  });

  it('lets the later-added series win a tie on date', () => {
    expect(latestMapPool([full('2026-10-01'), full('2026-10-01', other)])).toEqual(other);
  });

  it('returns a copy, or [] when no series has a full pool', () => {
    const s = full('2026-10-01');
    const out = latestMapPool([s]);
    expect(out).not.toBe(s.pickBan!.pool);
    out.pop();
    expect(s.pickBan!.pool).toHaveLength(7);
    expect(latestMapPool([])).toEqual([]);
  });
});
