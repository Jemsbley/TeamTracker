import { describe, expect, it } from 'vitest';
import { gameMvpPlayerId, seriesMvpPlayerId } from '../../src/utils/mvp';
import { game, stat } from './fixtures';

describe('gameMvpPlayerId', () => {
  it('is the highest ACS in the game', () => {
    const g = game({ stats: [stat({ playerId: 'a', acs: 200 }), stat({ playerId: 'b', acs: 310 }), stat({ playerId: 'c', acs: 150 })] });
    expect(gameMvpPlayerId(g)).toBe('b');
  });

  it('keeps the first on a tie', () => {
    const g = game({ stats: [stat({ playerId: 'a', acs: 250 }), stat({ playerId: 'b', acs: 250 })] });
    expect(gameMvpPlayerId(g)).toBe('a');
  });

  it('is undefined without stats', () => {
    expect(gameMvpPlayerId(game())).toBeUndefined();
  });
});

describe('seriesMvpPlayerId', () => {
  it('is the highest average ACS across the games, not the highest total', () => {
    const games = [
      game({ stats: [stat({ playerId: 'a', acs: 200 }), stat({ playerId: 'b', acs: 300 })] }),
      game({ stats: [stat({ playerId: 'a', acs: 200 })] }),
      game({ stats: [stat({ playerId: 'a', acs: 200 })] }),
    ];
    // a: 600 total but 200 avg; b: 300 avg.
    expect(seriesMvpPlayerId(games)).toBe('b');
  });

  it('averages each player\'s games', () => {
    const games = [
      game({ stats: [stat({ playerId: 'a', acs: 300 }), stat({ playerId: 'b', acs: 250 })] }),
      game({ stats: [stat({ playerId: 'a', acs: 100 }), stat({ playerId: 'b', acs: 250 })] }),
    ];
    expect(seriesMvpPlayerId(games)).toBe('b');
  });

  it('is undefined with no stats', () => {
    expect(seriesMvpPlayerId([])).toBeUndefined();
    expect(seriesMvpPlayerId([game()])).toBeUndefined();
  });
});
