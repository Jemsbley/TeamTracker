import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PlayerStatsTable from '../../src/components/PlayerStatsTable';
import { hydrateSettings } from '../../src/settingsStore';
import type { Game, Player } from '../../src/types';
import { BASE_STATS } from '../../src/utils/settings';
import { fixtureState } from '../fixtures';
import { resetApp } from '../helpers';

const f = fixtureState();
// Series s1: Alpha and Bravo play both maps, Charlie (a sub) only the first.
const games: Game[] = f.games.filter((g) => g.seriesId === 's1');
const players: Player[] = f.players;

function renderTable(props: Partial<Parameters<typeof PlayerStatsTable>[0]> = {}) {
  return render(
    <PlayerStatsTable games={games} players={players} filters={{}} includeSubs {...props} />
  );
}

const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent);

/** The cell in `rowName`'s row under the column headed `column`. */
function cell(rowName: RegExp | string, column: string) {
  const idx = headers().indexOf(column);
  expect(idx, `column ${column}`).toBeGreaterThanOrEqual(0);
  const row = screen.getByRole('row', { name: rowName });
  return within(row).getAllByRole('cell')[idx];
}

beforeEach(() => {
  resetApp();
});

describe('PlayerStatsTable', () => {
  it('shows every base stat column after Player', () => {
    renderTable();
    const tableStats = BASE_STATS.filter(
      (s) => !['firstBloodPercent', 'firstDeathPercent', 'clutchPercent'].includes(s.key)
    ).map((s) => s.label);
    expect(headers()).toEqual(['Player', ...tableStats]);
  });

  it('has a team row, then one row per player who played, best ACS first', () => {
    renderTable();
    const rows = screen.getAllByRole('row').slice(1); // drop the header row
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual([
      'Team avg',
      'Alpha',
      'Bravo',
      'CharlieSub',
    ]);
    // Delta never played these games.
    expect(screen.queryByText('Delta')).not.toBeInTheDocument();
  });

  it('averages each player across their games', () => {
    renderTable();
    expect(cell(/Alpha/, 'ACS')).toHaveTextContent('275'); // (300 + 250) / 2
    expect(cell(/Bravo/, 'ACS')).toHaveTextContent('205');
  });

  it('drops columns for stats hidden in settings', () => {
    hydrateSettings({ hiddenStats: ['acs', 'kastPercent'] }, false);
    renderTable();
    expect(headers()).not.toContain('ACS');
    expect(headers()).not.toContain('KAST%');
    expect(headers()).toContain('KDR');
  });

  it('marks the best value in each column with the best-stat color', () => {
    renderTable();
    expect(cell(/Alpha/, 'ACS')).toHaveClass('text-valorant-best');
    expect(cell(/Bravo/, 'ACS')).not.toHaveClass('text-valorant-best');
    expect(cell(/Charlie/, 'ACS')).not.toHaveClass('text-valorant-best');
  });

  it('treats lower as better for first deaths', () => {
    renderTable();
    // Averages: Alpha 1.5, Bravo 0.5, Charlie 2.0.
    expect(cell(/Bravo/, 'FD')).toHaveClass('text-valorant-best');
    expect(cell(/Alpha/, 'FD')).not.toHaveClass('text-valorant-best');
    expect(cell(/Charlie/, 'FD')).not.toHaveClass('text-valorant-best');
  });

  it('leaves substitutes out when includeSubs is off', () => {
    renderTable({ includeSubs: false });
    expect(screen.queryByRole('row', { name: /Charlie/ })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Alpha/ })).toBeInTheDocument();
  });

  it('is not selectable without onSelectPlayer', () => {
    renderTable();
    expect(screen.queryByRole('button', { name: 'Any' })).not.toBeInTheDocument();
  });

  describe('row selection', () => {
    it('clicking a row selects that player', async () => {
      const onSelect = vi.fn();
      renderTable({ onSelectPlayer: onSelect, selectedPlayerId: null });
      await userEvent.click(screen.getByRole('row', { name: /Bravo/ }));
      expect(onSelect).toHaveBeenCalledWith('p2');
    });

    it('clicking the selected row clears it', async () => {
      const onSelect = vi.fn();
      renderTable({ onSelectPlayer: onSelect, selectedPlayerId: 'p2' });
      expect(screen.getByRole('row', { name: /Bravo/ })).toHaveAttribute(
        'title',
        'Show every player'
      );
      await userEvent.click(screen.getByRole('row', { name: /Bravo/ }));
      expect(onSelect).toHaveBeenCalledWith(null);
    });

    it('"Any" clears the selection', async () => {
      const onSelect = vi.fn();
      renderTable({ onSelectPlayer: onSelect, selectedPlayerId: 'p1' });
      await userEvent.click(screen.getByRole('button', { name: 'Any' }));
      expect(onSelect).toHaveBeenCalledWith(null);
    });

    it('the team row is not selectable', async () => {
      const onSelect = vi.fn();
      renderTable({ onSelectPlayer: onSelect });
      await userEvent.click(screen.getByText('Team avg'));
      expect(onSelect).not.toHaveBeenCalled();
    });
  });

  it('shows change against comparison games', () => {
    renderTable({ games: games.slice(0, 1), compareGames: games });
    // Alpha: 300 in g1 against a 275 baseline.
    expect(cell(/Alpha/, 'ACS')).toHaveTextContent('300▲25');
  });
});
