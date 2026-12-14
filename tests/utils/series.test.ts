import { describe, expect, it } from 'vitest';
import { mapScore, seriesStatus } from '../../src/utils/series';
import { FORMAT_TO_WIN } from '../../src/types';
import { game, rounds, scoreGame, series } from './fixtures';

describe('mapScore', () => {
  it('counts decided maps for each side', () => {
    expect(mapScore([scoreGame(13, 5), scoreGame(7, 13), scoreGame(14, 12)])).toEqual([2, 1]);
  });

  it('skips unscored and tied maps', () => {
    expect(mapScore([game(), scoreGame(12, 12), game({ scoreFor: 13 })])).toEqual([0, 0]);
    expect(mapScore([])).toEqual([0, 0]);
  });

  it('reads round data when present', () => {
    expect(mapScore([game({ rounds: rounds('WWL') }), game({ rounds: rounds('LL') })])).toEqual([1, 1]);
  });
});

describe('seriesStatus', () => {
  const W = () => scoreGame(13, 5);
  const L = () => scoreGame(5, 13);

  it('needs 1/2/3 maps to win a BO1/BO3/BO5', () => {
    expect(FORMAT_TO_WIN).toEqual({ BO1: 1, BO3: 2, BO5: 3 });
  });

  it('is unset without a format, still reporting the map score', () => {
    expect(seriesStatus(series(), [W(), L(), W()])).toEqual({ kind: 'unset', mapsFor: 2, mapsAgainst: 1 });
  });

  it('settles a BO1 on one map', () => {
    const s = series({ format: 'BO1' });
    expect(seriesStatus(s, [])).toEqual({ kind: 'in_progress', mapsFor: 0, mapsAgainst: 0, toWin: 1 });
    expect(seriesStatus(s, [W()])).toEqual({ kind: 'won', mapsFor: 1, mapsAgainst: 0 });
    expect(seriesStatus(s, [L()])).toEqual({ kind: 'lost', mapsFor: 0, mapsAgainst: 1 });
  });

  it('plays a BO3 out to two maps', () => {
    const s = series({ format: 'BO3' });
    expect(seriesStatus(s, [W()])).toEqual({ kind: 'in_progress', mapsFor: 1, mapsAgainst: 0, toWin: 2 });
    expect(seriesStatus(s, [W(), L()])).toEqual({ kind: 'in_progress', mapsFor: 1, mapsAgainst: 1, toWin: 2 });
    expect(seriesStatus(s, [W(), L(), W()])).toEqual({ kind: 'won', mapsFor: 2, mapsAgainst: 1 });
    expect(seriesStatus(s, [L(), L()])).toEqual({ kind: 'lost', mapsFor: 0, mapsAgainst: 2 });
  });

  it('plays a BO5 out to three maps', () => {
    const s = series({ format: 'BO5' });
    expect(seriesStatus(s, [W(), W(), L(), L()])).toMatchObject({ kind: 'in_progress', toWin: 3 });
    expect(seriesStatus(s, [W(), W(), L(), L(), W()])).toEqual({ kind: 'won', mapsFor: 3, mapsAgainst: 2 });
    expect(seriesStatus(s, [L(), L(), L()])).toEqual({ kind: 'lost', mapsFor: 0, mapsAgainst: 3 });
  });

  it('ignores an undecided map in progress', () => {
    const s = series({ format: 'BO3' });
    expect(seriesStatus(s, [W(), game({ rounds: rounds('WL') })]).kind).toBe('in_progress');
  });
});
