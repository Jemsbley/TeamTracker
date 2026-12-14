import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/constants';
import {
  blankScoutMap,
  favoriteMap,
  hasRecord,
  sortScoutMaps,
  withAllMaps,
} from '../../src/utils/legacyScouting';
import type { ScoutMap, ValorantMap } from '../../src/types';

const sm = (map: ValorantMap, wins: number, losses: number): ScoutMap => ({ ...blankScoutMap(map), wins, losses });

describe('blankScoutMap / hasRecord', () => {
  it('starts with an empty record', () => {
    expect(blankScoutMap('Bind')).toEqual({
      map: 'Bind',
      wins: 0,
      losses: 0,
      note: '',
      comps: [],
      attackNotes: '',
      defenseNotes: '',
    });
    expect(hasRecord(blankScoutMap('Bind'))).toBe(false);
    expect(hasRecord(sm('Bind', 0, 1))).toBe(true);
    expect(hasRecord(sm('Bind', 1, 0))).toBe(true);
  });
});

describe('withAllMaps', () => {
  it('lists every map once, in map order, keeping existing data', () => {
    const existing = [sm('Haven', 3, 1), sm('Abyss', 0, 2)];
    const out = withAllMaps(existing);
    expect(out.map((m) => m.map)).toEqual(MAPS);
    expect(out.find((m) => m.map === 'Haven')).toBe(existing[0]);
    expect(out.find((m) => m.map === 'Bind')).toEqual(blankScoutMap('Bind'));
  });

  it('works with nothing', () => {
    expect(withAllMaps()).toHaveLength(MAPS.length);
  });
});

describe('favoriteMap', () => {
  it('is the most played map, ties going to the alphabetically first', () => {
    expect(favoriteMap([sm('Bind', 1, 1), sm('Haven', 3, 0), sm('Lotus', 0, 1)])).toBe('Haven');
    expect(favoriteMap([sm('Split', 2, 0), sm('Bind', 1, 1)])).toBe('Bind');
  });

  it('is null when nothing has been played', () => {
    expect(favoriteMap([])).toBeNull();
    expect(favoriteMap([sm('Bind', 0, 0)])).toBeNull();
  });
});

describe('sortScoutMaps', () => {
  it('sorts by wins, then fewest losses, then name, unrecorded maps last', () => {
    const maps = [sm('Abyss', 0, 0), sm('Split', 2, 3), sm('Bind', 2, 1), sm('Ascent', 2, 1), sm('Haven', 0, 4), sm('Lotus', 5, 5)];
    expect(sortScoutMaps(maps).map((m) => m.map)).toEqual(['Lotus', 'Ascent', 'Bind', 'Split', 'Haven', 'Abyss']);
  });

  it('does not mutate the input', () => {
    const maps = [sm('Bind', 0, 0), sm('Ascent', 1, 0)];
    sortScoutMaps(maps);
    expect(maps[0].map).toBe('Bind');
  });
});
