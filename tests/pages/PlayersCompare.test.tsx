import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PlayersPage from '../../src/pages/PlayersPage';
import { hydrateSettings } from '../../src/settingsStore';
import type { AppState } from '../../src/types';
import { fixtureState, stat } from '../fixtures';
import { loadState, renderAt, resetApp } from '../helpers';

/**
 * Fixture roster r1 with Alpha (p1) also playing g3 (Nov 15, Haven):
 * - Alpha, all dates: g1 300 ACS 20/10 3 FD, g2 250 ACS, g3 220 ACS 12/12
 *   -> 257 ACS, 1.45 KDR, 1.0 FD over 3 maps / 2 series
 * - Alpha, November only: 220 ACS, 1.00 KDR, 0.0 FD over 1 map / 1 series
 * - Bravo: g1 200 ACS 15/15 1 FD, g2 210 ACS -> 205 ACS, 1.00 KDR, 0.5 FD
 *   over 2 maps / 1 series
 */
function state(): AppState {
  const s = fixtureState();
  s.games = s.games.map((g) =>
    g.id === 'g3'
      ? { ...g, stats: [stat('p1', { acs: 220, kills: 12, deaths: 12 }), stat('p3')] }
      : g
  );
  return s;
}

const panel = () => screen.getByRole('region', { name: 'Player comparison' });

/** [left, right] value cells of a stat's row in the comparison. */
function values(label: string) {
  const tr = within(panel()).getByRole('rowheader', { name: label }).closest('tr');
  if (!tr) throw new Error(`no row for ${label}`);
  return within(tr).getAllByRole('cell');
}

/** Column headers of the comparison table: [left, 'Stat', right]. */
const sides = () => within(panel()).getAllByRole('columnheader').map((h) => h.textContent);

const isBest = (el: HTMLElement) => el.classList.contains('text-valorant-best');

beforeEach(() => {
  resetApp();
  loadState(state());
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Players page: compare', () => {
  it('is off by default', () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    expect(screen.queryByRole('region', { name: 'Player comparison' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Off' })).toHaveClass('bg-valorant-red');
  });

  it('compares against another player, highlighting the better value', async () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    await userEvent.click(screen.getByRole('button', { name: 'vs Player' }));

    // Starts on the first other main-roster player.
    const picker = screen.getByLabelText('Compare with');
    expect(picker).toHaveValue('p2');
    expect(within(picker).queryByRole('option', { name: 'Alpha' })).not.toBeInTheDocument();
    expect(sides()).toEqual(['Alpha · All dates', 'Stat', 'Bravo · All dates']);

    const [acsL, acsR] = values('ACS');
    expect(acsL).toHaveTextContent('257');
    expect(acsR).toHaveTextContent('205');
    expect(isBest(acsL)).toBe(true);
    expect(isBest(acsR)).toBe(false);

    const [kdrL, kdrR] = values('KDR');
    expect(kdrL).toHaveTextContent('1.45');
    expect(kdrR).toHaveTextContent('1.00');
    expect(isBest(kdrL)).toBe(true);

    // First deaths: lower is better.
    const [fdL, fdR] = values('FD');
    expect(fdL).toHaveTextContent('1.0');
    expect(fdR).toHaveTextContent('0.5');
    expect(isBest(fdR)).toBe(true);
    expect(isBest(fdL)).toBe(false);

    // Even stats (both 0 assists) highlight neither side.
    const [aL, aR] = values('A');
    expect(isBest(aL) || isBest(aR)).toBe(false);

    // Maps and series played per side.
    const boxes = within(panel())
      .getAllByText(/^(Maps|Series)$/)
      .map((l) => `${l.textContent} ${l.nextElementSibling?.textContent}`);
    expect(boxes).toEqual(['Maps 3', 'Series 2', 'Maps 2', 'Series 1']);

    await waitFor(() => {
      const q = new URLSearchParams(window.location.search);
      expect(q.get('cmp')).toBe('player');
      expect(q.get('cmpPlayer')).toBe('p2');
    });
  });

  it('switching the other player updates the right side', async () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&cmp=player&cmpPlayer=p2');
    await userEvent.selectOptions(screen.getByLabelText('Compare with'), 'p3');
    expect(sides()[2]).toBe('Charlie · All dates');
    // Charlie: g1 150 ACS, g3 0 ACS -> 75.
    expect(values('ACS')[1]).toHaveTextContent('75');
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('cmpPlayer')).toBe('p3'));
  });

  it('applies the page filters to both players', () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&map=Ascent&cmp=player&cmpPlayer=p2');
    const [l, r] = values('ACS');
    expect(l).toHaveTextContent('300');
    expect(r).toHaveTextContent('200');
  });

  it('compares the same player over a different period', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00'));
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    await userEvent.click(screen.getByRole('button', { name: 'vs Period' }));
    expect(screen.queryByLabelText('Compare with')).not.toBeInTheDocument();
    // No comparison range yet: the right side is all dates too.
    expect(sides()).toEqual(['Alpha · All dates', 'Stat', 'Alpha · All dates']);

    // The second date picker is the comparison period.
    const pickers = screen.getAllByRole('button', { name: /All dates/ });
    await userEvent.click(pickers[pickers.length - 1]);
    await userEvent.click(screen.getByRole('button', { name: 'This month' }));
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));

    expect(sides()).toEqual(['Alpha · All dates', 'Stat', 'Alpha · Nov 1, 2026 – Nov 30, 2026']);
    const [acsL, acsR] = values('ACS');
    expect(acsL).toHaveTextContent('257');
    expect(acsR).toHaveTextContent('220');
    expect(isBest(acsL)).toBe(true);
    const [fdL, fdR] = values('FD');
    expect(fdR).toHaveTextContent('0.0');
    expect(isBest(fdR)).toBe(true);
    expect(isBest(fdL)).toBe(false);

    await waitFor(() => {
      const q = new URLSearchParams(window.location.search);
      expect(q.get('cmp')).toBe('period');
      expect(q.get('cmpStart')).toBe('2026-11-01');
      expect(q.get('cmpEnd')).toBe('2026-11-30');
      expect(q.get('cmpPlayer')).toBeNull();
    });
  });

  it('opens a shared link straight into the comparison', () => {
    renderAt(
      <PlayersPage />,
      '/players?roster=r1&player=p1&start=2026-10-01&end=2026-10-31&cmp=period&cmpStart=2026-11-01&cmpEnd=2026-11-30'
    );
    expect(screen.getByRole('button', { name: 'vs Period' })).toHaveClass('bg-valorant-red');
    expect(sides()).toEqual([
      'Alpha · Oct 1, 2026 – Oct 31, 2026',
      'Stat',
      'Alpha · Nov 1, 2026 – Nov 30, 2026',
    ]);
    // October: (300 + 250) / 2.
    expect(values('ACS')[0]).toHaveTextContent('275');
    expect(values('ACS')[1]).toHaveTextContent('220');
  });

  it('turning compare off clears its URL state', async () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&cmp=player&cmpPlayer=p2');
    expect(panel()).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(screen.queryByRole('region', { name: 'Player comparison' })).not.toBeInTheDocument();
    await waitFor(() => {
      const q = new URLSearchParams(window.location.search);
      expect(q.get('cmp')).toBeNull();
      expect(q.get('cmpPlayer')).toBeNull();
    });
  });

  it('asks for a player when the linked one is not on the roster', () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&cmp=player&cmpPlayer=p4');
    expect(screen.queryByRole('region', { name: 'Player comparison' })).not.toBeInTheDocument();
    expect(screen.getByText(/Pick a player to compare Alpha with/)).toBeInTheDocument();
    expect(screen.getByLabelText('Compare with')).toHaveValue('');
  });

  it('leaves out stats hidden in settings', () => {
    hydrateSettings({ hiddenStats: ['acs', 'firstDeaths'] }, false);
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&cmp=player&cmpPlayer=p2');
    const labels = within(panel())
      .getAllByRole('rowheader')
      .map((h) => h.textContent);
    expect(labels).not.toContain('ACS');
    expect(labels).not.toContain('FD');
    expect(labels).toContain('KDR');
    expect(labels).toContain('FD%');
  });
});

describe('Players page: choosing who or when to compare', () => {
  it('the right-hand name is itself the dropdown, so you swap players by clicking it', async () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    await userEvent.click(screen.getByRole('button', { name: 'vs Player' }));
    const name = within(panel()).getByRole('combobox', { name: 'Compare with' });
    // Shows the compared player's name, in large text, and there's no
    // separate picker anywhere else on the page.
    expect((name as HTMLSelectElement).selectedOptions[0].textContent).toBe('Bravo');
    expect(name).toHaveClass('text-xl');
    expect(screen.getAllByRole('combobox', { name: 'Compare with' })).toHaveLength(1);

    await userEvent.selectOptions(name, 'p3');
    expect((name as HTMLSelectElement).selectedOptions[0].textContent).toBe('Charlie (sub)');
    expect(sides()[2]).toMatch(/^Charlie/);
  });

  it('the left name stays plain, large text', async () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&cmp=player&cmpPlayer=p2');
    const left = within(panel()).getAllByText('Alpha')[0];
    expect(left).toHaveClass('text-xl');
    expect(left.tagName).not.toBe('SELECT');
  });

  it('vs Period: the right-hand date line opens the date picker', async () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1');
    await userEvent.click(screen.getByRole('button', { name: 'vs Period' }));
    const period = within(panel()).getByRole('button', { name: 'Compare period: All dates' });
    await userEvent.click(period);
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeInTheDocument();
    expect(screen.queryByText('Compare period')).not.toBeInTheDocument(); // no separate label
  });

  it('shows the name dropdown in the "pick a player" card when no one is chosen yet', async () => {
    renderAt(<PlayersPage />, '/players?roster=r1&player=p1&cmp=player&cmpPlayer=nobody');
    const card = screen.getByText(/Pick a player to compare/).closest('.card') as HTMLElement;
    await userEvent.selectOptions(within(card).getByRole('combobox', { name: 'Compare with' }), 'p2');
    expect(screen.getByRole('region', { name: 'Player comparison' })).toBeInTheDocument();
  });
});
