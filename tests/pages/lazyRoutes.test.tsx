import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NuqsAdapter } from 'nuqs/adapters/react-router/v6';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App';
import { useStore } from '../../src/store';
import { loadGuestSample, resetApp, seedRandom, signIn } from '../helpers';

/**
 * The signed-in pages are code-split (React.lazy in App.tsx). Routed through
 * the real <App />, each one still arrives — inside the app header, with no
 * React errors — once its chunk has loaded.
 */

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  resetApp();
  seedRandom();
  consoleError = vi.spyOn(console, 'error');
});

function renderApp(url: string) {
  window.history.replaceState(null, '', url);
  return render(
    <MemoryRouter initialEntries={[url]}>
      <NuqsAdapter>
        <App />
      </NuqsAdapter>
    </MemoryRouter>
  );
}

const heading = (name: string | RegExp) =>
  screen.findByRole('heading', { level: 2, name }, { timeout: 5000 });

describe('lazy app routes', () => {
  beforeEach(() => {
    loadGuestSample();
    signIn();
  });

  const latestSeries = () =>
    [...useStore.getState().series].sort((a, b) => b.date.localeCompare(a.date))[0];

  it.each<[string, () => string, () => string | RegExp]>([
    ['stats', () => '/', () => 'Stats'],
    ['maps', () => '/maps', () => 'Maps'],
    ['heatmap', () => '/heatmap', () => 'Kill / Death Heatmap'],
    ['agents', () => '/agents', () => 'Agents'],
    ['players', () => '/players', () => 'Players'],
    ['roster', () => '/roster', () => 'Rosters'],
    ['series list', () => '/series', () => 'Series'],
    ['series detail', () => `/series/${latestSeries().id}`, () => `vs. ${latestSeries().opponent}`],
    ['new map form', () => `/series/${latestSeries().id}/games/new`, () => 'New map'],
    ['scouting', () => '/scouting', () => 'Scouting'],
    [
      'scouting report',
      () => `/scouting/${useStore.getState().scoutingReports[0].id}`,
      () => useStore.getState().scoutingReports[0].teamName,
    ],
  ])('%s', async (_name, url, title) => {
    renderApp(url());
    expect(await heading(title())).toBeInTheDocument();
    // Rendered inside Layout, under the shared header.
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('still shows "Page not found." for unknown paths', async () => {
    renderApp('/definitely-not-a-page');
    expect(await screen.findByText('Page not found.')).toBeInTheDocument();
  });
});

describe('signed-out shell', () => {
  it('renders the landing page without waiting on a chunk', () => {
    renderApp('/');
    // getBy, not findBy: the landing page is in the main bundle.
    expect(screen.getByRole('heading', { name: 'What it does' })).toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
