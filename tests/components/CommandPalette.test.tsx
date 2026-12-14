import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import AppHeader from '../../src/components/AppHeader';
import type { SavedView } from '../../src/types';
import { fixtureState } from '../fixtures';
import { TEST_USER, loadState, renderAt, resetApp, signIn, withHosts } from '../helpers';

function Where() {
  const loc = useLocation();
  return <output aria-label="location">{loc.pathname + loc.search}</output>;
}

const where = () => screen.getByRole('status', { name: 'location' });
const palette = () => screen.queryByRole('dialog', { name: 'Quick search' });
const box = () => screen.getByRole('combobox');
const options = () => screen.getAllByRole('option');
const selected = () => screen.getByRole('option', { selected: true });

function renderHeader(url = '/series', saved: SavedView[] = []) {
  signIn(TEST_USER, { savedViews: saved });
  return renderAt(
    withHosts(
      <>
        <AppHeader />
        <Where />
      </>
    ),
    url
  );
}

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
});

describe('Quick switcher', () => {
  it('Ctrl+K opens it with the box focused, and toggles it closed', async () => {
    renderHeader();
    expect(palette()).not.toBeInTheDocument();
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(palette()).toBeInTheDocument();
    expect(box()).toHaveFocus();
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(palette()).not.toBeInTheDocument();
  });

  it('Cmd+K opens it too', async () => {
    renderHeader();
    await userEvent.keyboard('{Meta>}k{/Meta}');
    expect(palette()).toBeInTheDocument();
  });

  it('the search button opens it, and Escape closes it, returning focus', async () => {
    renderHeader();
    const button = screen.getByRole('button', { name: 'Search' });
    await userEvent.click(button);
    expect(palette()).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(palette()).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('a click outside closes it', async () => {
    renderHeader();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.click(palette()!.parentElement!);
    expect(palette()).not.toBeInTheDocument();
  });

  it('with nothing typed lists pages, saved views and recent series', async () => {
    renderHeader('/series', [{ id: 'v1', name: 'Ascent only', path: '/maps', search: '?map=Ascent' }]);
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    const groups = within(screen.getByRole('listbox')).getAllByRole('group');
    expect(groups.map((g) => g.firstChild!.textContent)).toEqual([
      'Pages',
      'Saved views',
      'Series',
    ]);
    expect(within(groups[0]).queryByRole('option', { name: /Admin/ })).not.toBeInTheDocument();
    expect(selected()).toHaveTextContent('Stats');
  });

  it('typing filters the results, grouped by type', async () => {
    renderHeader();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(box(), 'mit');
    expect(screen.getByRole('group', { name: 'Opponents' })).toHaveTextContent('MIT');
    expect(screen.getByRole('group', { name: 'Series' })).toHaveTextContent('vs. MIT · 2026-10-01');
    expect(screen.queryByRole('group', { name: 'Players' })).not.toBeInTheDocument();
    // The best match comes first.
    expect(selected()).toHaveTextContent('MIT');

    await userEvent.clear(box());
    await userEvent.type(box(), 'zzzz');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('Nothing matches “zzzz”.')).toBeInTheDocument();
  });

  it('arrow keys move the selection (wrapping) and Enter opens it', async () => {
    renderHeader();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(box(), 'opp');
    const labels = options().map((o) => o.textContent);
    expect(selected()).toBe(options()[0]);
    expect(box()).toHaveAttribute('aria-activedescendant', options()[0].id);

    await userEvent.keyboard('{ArrowUp}');
    expect(selected()).toBe(options()[labels.length - 1]);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(selected()).toBe(options()[2]);
    expect(box()).toHaveAttribute('aria-activedescendant', options()[2].id);
    expect(selected()).toHaveTextContent('Opp Four');

    await userEvent.keyboard('{Enter}');
    expect(palette()).not.toBeInTheDocument();
    expect(where()).toHaveTextContent('/scouting/sr4');
  });

  it('players open the Players page on that player', async () => {
    renderHeader();
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.type(box(), 'delta{Enter}');
    expect(where()).toHaveTextContent('/players?roster=r2&player=p4');
  });

  it('clicking a result opens it', async () => {
    renderHeader('/');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(box(), 'tufts');
    await userEvent.click(screen.getByRole('option', { name: /vs\. Tufts/ }));
    expect(where()).toHaveTextContent('/series/s3');
    expect(palette()).not.toBeInTheDocument();
  });

  it('opens saved views', async () => {
    renderHeader('/series', [{ id: 'v1', name: 'Ascent only', path: '/maps', search: '?map=Ascent' }]);
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(box(), 'ascent only{Enter}');
    expect(where()).toHaveTextContent('/maps?map=Ascent');
  });

  it('shows Admin to admins', async () => {
    signIn({ ...TEST_USER, accountType: 'admin' });
    renderAt(withHosts(<><AppHeader /><Where /></>), '/series');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.type(box(), 'admin{Enter}');
    expect(where()).toHaveTextContent('/admin');
  });

  it('keeps focus inside while open', async () => {
    renderHeader();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.tab();
    expect(box()).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(box()).toHaveFocus();
    expect(palette()).toHaveAttribute('aria-modal', 'true');
  });
});
