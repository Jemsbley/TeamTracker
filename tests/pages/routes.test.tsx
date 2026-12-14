import { screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminPage from '../../src/pages/AdminPage';
import AgentsPage from '../../src/pages/AgentsPage';
import GameFormPage from '../../src/pages/GameFormPage';
import HeatmapPage from '../../src/pages/HeatmapPage';
import MapsPage from '../../src/pages/MapsPage';
import PlayersPage from '../../src/pages/PlayersPage';
import RosterPage from '../../src/pages/RosterPage';
import ScoutingPage from '../../src/pages/ScoutingPage';
import ScoutingReportPage from '../../src/pages/ScoutingReportPage';
import SeriesDetailPage from '../../src/pages/SeriesDetailPage';
import SeriesListPage from '../../src/pages/SeriesListPage';
import SettingsPage from '../../src/pages/SettingsPage';
import StatsPage from '../../src/pages/StatsPage';
import { useStore } from '../../src/store';
import { TEST_USER, loadGuestSample, mockApi, renderAt, resetApp, seedRandom, signIn } from '../helpers';

/**
 * Every routed page renders on a full season of sample data without
 * crashing or logging a React error.
 */

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  resetApp();
  seedRandom();
  loadGuestSample();
  signIn();
  consoleError = vi.spyOn(console, 'error');
});

function expectCleanRender() {
  expect(consoleError).not.toHaveBeenCalled();
}

const heading = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });

const firstSeries = () => {
  const { series } = useStore.getState();
  return [...series].sort((a, b) => b.date.localeCompare(a.date))[0];
};

describe('Stats page tabs', () => {
  it.each([
    ['overall', 'Team avg'],
    ['wins', null],
    ['losses', null],
    ['examine', null],
    ['roundpct', null],
    ['progression', null],
  ])('?tab=%s', async (tab, marker) => {
    renderAt(<StatsPage />, `/?tab=${tab}`);
    expect(await heading('Stats')).toBeInTheDocument();
    if (marker) expect(screen.getByText(marker)).toBeInTheDocument();
    expect(screen.getByRole('button', { pressed: true })).toHaveTextContent(
      {
        overall: 'Overall stats',
        wins: 'When we win',
        losses: 'When we lose',
        examine: 'Examine closer',
        roundpct: 'Round%',
        progression: 'Progression',
      }[tab]!
    );
    expectCleanRender();
  });
});

describe('analytics pages', () => {
  it.each<[string, () => ReactElement, string]>([
    ['/maps', () => <MapsPage />, 'Maps'],
    ['/heatmap', () => <HeatmapPage />, 'Kill / Death Heatmap'],
    ['/agents', () => <AgentsPage />, 'Agents'],
    ['/players', () => <PlayersPage />, 'Players'],
  ])('%s', async (url, page, title) => {
    renderAt(page(), url);
    expect(await heading(title)).toBeInTheDocument();
    expectCleanRender();
  });
});

describe('series pages', () => {
  it('series list', async () => {
    renderAt(<SeriesListPage />, '/series');
    expect(await heading('Series')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^vs\./ }).length).toBe(
      useStore.getState().series.length
    );
    expectCleanRender();
  });

  it('series detail', async () => {
    const s = firstSeries();
    renderAt(<SeriesDetailPage />, `/series/${s.id}`, '/series/:seriesId');
    expect(await heading(`vs. ${s.opponent}`)).toBeInTheDocument();
    expectCleanRender();
  });

  it('series detail for a missing series', async () => {
    renderAt(<SeriesDetailPage />, '/series/nope', '/series/:seriesId');
    expect(await screen.findByText(/not found/i)).toBeInTheDocument();
  });

  it('new map form', async () => {
    const s = firstSeries();
    renderAt(<GameFormPage />, `/series/${s.id}/games/new`, '/series/:seriesId/games/new');
    expect(await heading('New map')).toBeInTheDocument();
    expectCleanRender();
  });

  it('edit map form', async () => {
    const s = firstSeries();
    const g = useStore.getState().games.find((x) => x.seriesId === s.id)!;
    renderAt(
      <GameFormPage />,
      `/series/${s.id}/games/${g.id}`,
      '/series/:seriesId/games/:gameId'
    );
    expect(await heading('Edit map')).toBeInTheDocument();
    expectCleanRender();
  });
});

describe('scouting pages', () => {
  it('scouting list', async () => {
    renderAt(<ScoutingPage />, '/scouting');
    expect(await heading('Scouting')).toBeInTheDocument();
    expect(screen.getByText('MIT Esports')).toBeInTheDocument();
    expectCleanRender();
  });

  it('scouting report', async () => {
    const r = useStore.getState().scoutingReports[0];
    renderAt(<ScoutingReportPage />, `/scouting/${r.id}`, '/scouting/:reportId');
    expect(await heading(r.teamName)).toBeInTheDocument();
    expect(await screen.findByText('Notes')).toBeInTheDocument();
    expectCleanRender();
  });

  it('legacy (hand-entered) scouting report', async () => {
    useStore.setState({
      scoutingReports: [
        {
          id: 'legacy',
          teamName: 'Old Rivals',
          maps: [{ map: 'Bind', wins: 2, losses: 1, comps: [['Jett', 'Sova', '', '', '']] }],
        },
      ],
    });
    renderAt(<ScoutingReportPage />, '/scouting/legacy', '/scouting/:reportId');
    expect(await heading('Old Rivals')).toBeInTheDocument();
    expectCleanRender();
  });

  it('missing scouting report', async () => {
    renderAt(<ScoutingReportPage />, '/scouting/nope', '/scouting/:reportId');
    expect(await screen.findByText('Scouting report not found.')).toBeInTheDocument();
  });
});

describe('account pages', () => {
  it('roster', async () => {
    renderAt(<RosterPage />, '/roster');
    expect(await heading('Rosters')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Zeta')).toBeInTheDocument();
    expectCleanRender();
  });

  it.each(['account', 'appearance'])('settings ?tab=%s', async (tab) => {
    renderAt(<SettingsPage />, `/settings?tab=${tab}`);
    expect(await heading('Settings')).toBeInTheDocument();
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(
      tab === 'account' ? 'Account' : 'Appearance and Layout'
    );
    if (tab === 'account') expect(screen.getByText('Danger zone')).toBeInTheDocument();
    else expect(screen.getByText('Flair color')).toBeInTheDocument();
    expectCleanRender();
  });

  it('admin', async () => {
    signIn({ ...TEST_USER, accountType: 'admin' });
    mockApi({
      'GET /admin/users': () => [
        {
          id: TEST_USER.id,
          email: TEST_USER.email,
          username: TEST_USER.username,
          accountType: 'admin',
          createdAt: '2026-01-01',
          rosterCount: 1,
          membershipCount: 1,
        },
      ],
    });
    renderAt(<AdminPage />, '/admin');
    expect(await heading('User management')).toBeInTheDocument();
    expect(await screen.findByText(TEST_USER.email)).toBeInTheDocument();
    expectCleanRender();
  });
});
