import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { parseAsString, useQueryState } from 'nuqs';
import { useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../../package.json';
import AppHeader from '../../src/components/AppHeader';
import { useAuth } from '../../src/authStore';
import { hydrateSettings } from '../../src/settingsStore';
import { useStore } from '../../src/store';
import { CHANGELOG } from '../../src/utils/changelog';
import type { UserSettings } from '../../src/types';
import { fixtureState } from '../fixtures';
import { TEST_USER, loadGuestSample, loadState, renderAt, resetApp, seedRandom, signIn } from '../helpers';

/** Shows where the router is, so navigation can be asserted. */
function Where() {
  const loc = useLocation();
  return <output aria-label="location">{loc.pathname}</output>;
}

/** The shared `start` date filter as the pages read it, plus a way to clear it. */
function StartFilter() {
  const [start, setStart] = useQueryState('start', parseAsString);
  return (
    <>
      <output aria-label="start filter">{start ?? ''}</output>
      <button type="button" onClick={() => setStart(null)}>
        clear start
      </button>
    </>
  );
}

function renderHeader(url = '/') {
  return renderAt(
    <>
      <AppHeader />
      <Where />
      <StartFilter />
    </>,
    url
  );
}

const nav = () => screen.getByRole('navigation');
const startFilter = () => screen.getByRole('status', { name: 'start filter' });

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
});

describe('AppHeader', () => {
  it('links to every page', () => {
    signIn();
    renderHeader();
    const links = within(nav()).getAllByRole('link').map((a) => a.textContent);
    expect(links).toEqual([
      'Stats',
      'Maps',
      'Heatmap',
      'Agents',
      'Players',
      'Series',
      'Scouting',
      'Roster',
    ]);
  });

  it('shows the Admin link only to admins', () => {
    signIn({ ...TEST_USER, accountType: 'admin' });
    renderHeader();
    expect(within(nav()).getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
  });

  it.each(['user', 'test'] as const)('hides the Admin link from %s accounts', (accountType) => {
    signIn({ ...TEST_USER, accountType });
    renderHeader();
    expect(within(nav()).queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('your name opens Settings', async () => {
    signIn();
    renderHeader('/maps');
    await userEvent.click(screen.getByRole('button', { name: TEST_USER.username! }));
    expect(screen.getByRole('status', { name: 'location' })).toHaveTextContent('/settings');
  });

  it('falls back to your email when you have no username', () => {
    signIn({ ...TEST_USER, username: null });
    renderHeader();
    expect(screen.getByRole('button', { name: TEST_USER.email })).toBeInTheDocument();
  });

  it('Log out signs out, clears data and goes to the login page', async () => {
    signIn();
    renderHeader();
    await userEvent.click(screen.getByRole('button', { name: 'Log out' }));
    expect(useAuth.getState().status).toBe('unauthenticated');
    expect(useStore.getState().rosters).toEqual([]);
    expect(screen.getByRole('status', { name: 'location' })).toHaveTextContent('/login');
  });

  it('shows the guest banner with a way to sign in', async () => {
    seedRandom();
    loadGuestSample();
    useAuth.setState({ status: 'guest', user: null });
    renderHeader();
    expect(screen.getByText(/viewing sample data as a guest/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Sign in' })[0]);
    expect(screen.getByRole('status', { name: 'location' })).toHaveTextContent('/login');
  });

  it('shows Saving… while syncing; sync errors are toasts now, not a header bar', () => {
    signIn();
    useStore.setState({ pending: 1, syncError: 'Server said no' });
    renderHeader();
    expect(screen.getByText('Saving…')).toBeInTheDocument();
    expect(screen.queryByText(/Sync error/)).not.toBeInTheDocument();
  });

  it('shows whose data an admin is viewing', () => {
    signIn({ ...TEST_USER, accountType: 'admin' });
    useStore.setState({ adminViewing: { userId: 'u9', label: 'Coach' } });
    renderHeader();
    expect(screen.getByText('Coach')).toBeInTheDocument();
    expect(screen.getByText(/data \(read-only\)/)).toBeInTheDocument();
  });

  describe('version chip', () => {
    it('shows the package version, which is the newest changelog entry', () => {
      signIn();
      renderHeader();
      expect(screen.getByRole('button', { name: `v${pkg.version}` })).toBeInTheDocument();
      expect(pkg.version).toBe(CHANGELOG[0].version);
    });

    it('opens the version history, and Escape closes it', async () => {
      signIn();
      renderHeader();
      await userEvent.click(screen.getByRole('button', { name: `v${pkg.version}` }));
      expect(screen.getByRole('heading', { name: 'Version history' })).toBeInTheDocument();
      expect(screen.getByText(CHANGELOG[0].title)).toBeInTheDocument();
      expect(screen.getByText(CHANGELOG[CHANGELOG.length - 1].title)).toBeInTheDocument();
      await userEvent.keyboard('{Escape}');
      expect(screen.queryByRole('heading', { name: 'Version history' })).not.toBeInTheDocument();
    });
  });

  // Each test uses its own range: the header remembers (per session) which
  // setting it has already applied, so it only fills the filter in once.
  describe('default date range', () => {
    const today = new Date(2026, 11, 14, 21, 0); // 9pm Eastern, already Dec 15 in UTC
    const withRange = (s: Partial<UserSettings>) => {
      signIn(TEST_USER, s);
    };

    beforeEach(() => {
      // Freeze only the clock; timers stay real so user-event works.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(today);
      return () => vi.useRealTimers();
    });

    it('fills in the start date on an analytics page', async () => {
      withRange({ defaultDateRange: '30d' });
      renderHeader('/');
      expect(await screen.findByText('2026-11-14')).toBeInTheDocument();
    });

    it('applies only once: clearing it sticks across pages', async () => {
      withRange({ defaultDateRange: '60d' });
      renderHeader('/');
      expect(await screen.findByText('2026-10-15')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'clear start' }));
      expect(startFilter()).toHaveTextContent(/^$/);
      await userEvent.click(within(nav()).getByRole('link', { name: 'Maps' }));
      expect(screen.getByRole('status', { name: 'location' })).toHaveTextContent('/maps');
      expect(startFilter()).toHaveTextContent(/^$/);
    });

    it('never overrides a date already in the URL', async () => {
      withRange({ defaultDateRange: '90d' });
      renderHeader('/maps?start=2026-01-01');
      await act(async () => {});
      expect(startFilter()).toHaveTextContent('2026-01-01');
    });

    it('waits for an analytics page', async () => {
      withRange({ defaultDateRange: '180d' });
      renderHeader('/series');
      await act(async () => {});
      expect(startFilter()).toHaveTextContent(/^$/);
      await userEvent.click(within(nav()).getByRole('link', { name: 'Players' }));
      expect(await screen.findByText('2026-06-15')).toBeInTheDocument();
    });

    it('uses the chosen date for "since"', async () => {
      withRange({ defaultDateRange: 'since', defaultSince: '2026-08-01' });
      renderHeader('/agents');
      expect(await screen.findByText('2026-08-01')).toBeInTheDocument();
    });

    it('does nothing when signed out', async () => {
      hydrateSettings({ defaultDateRange: '365d' }, false);
      renderHeader('/');
      await act(async () => {});
      expect(startFilter()).toHaveTextContent(/^$/);
    });
  });
});
