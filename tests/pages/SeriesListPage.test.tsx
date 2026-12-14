import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SeriesListPage from '../../src/pages/SeriesListPage';
import { flushPendingDeletes, useStore } from '../../src/store';
import type { Series } from '../../src/types';
import { fixtureState, requestBody } from '../fixtures';
import { flushPromises, loadState, mockApi, renderAt, resetApp, signIn, withHosts } from '../helpers';

const newest = () => useStore.getState().series.slice(-1)[0];

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
  // 9:30pm Eastern on Dec 14: already Dec 15 in UTC. Only the clock is
  // faked so user-event's timers still run.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T02:30:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

async function addSeries(opponent: string) {
  await userEvent.type(screen.getByPlaceholderText('Name'), opponent);
  await userEvent.click(screen.getByRole('button', { name: 'New series' }));
}

describe('Series list: new series form', () => {
  it('defaults the date to your local date, not UTC’s', () => {
    renderAt(<SeriesListPage />, '/series');
    expect(screen.getByDisplayValue('2026-12-14')).toBeInTheDocument();
  });

  it('creates a BO3 dated today on the primary roster by default', async () => {
    const api = mockApi({ 'POST /series': (b) => b });
    renderAt(<SeriesListPage />, '/series');
    await addSeries('  Harvard  ');
    expect(newest()).toMatchObject({
      opponent: 'Harvard',
      date: '2026-12-14',
      format: 'BO3',
      rosterId: 'r1',
    });
    await flushPromises();
    expect(requestBody(api)).toMatchObject({ opponent: 'Harvard', format: 'BO3' });
    // The form clears for the next one.
    expect(screen.getByPlaceholderText('Name')).toHaveValue('');
  });

  it('uses the default series format from settings', async () => {
    signIn(undefined, { defaultSeriesFormat: 'BO5' });
    mockApi({ 'POST /series': (b) => b });
    renderAt(<SeriesListPage />, '/series');
    await addSeries('Harvard');
    expect(newest().format).toBe('BO5');
  });

  it('a format picked by hand is used once, then the default returns', async () => {
    signIn(undefined, { defaultSeriesFormat: 'BO1' });
    mockApi({ 'POST /series': (b) => b });
    renderAt(<SeriesListPage />, '/series');
    await userEvent.click(screen.getByRole('button', { name: 'BO5' }));
    await addSeries('Harvard');
    expect(newest().format).toBe('BO5');
    await addSeries('Tufts');
    expect(newest().format).toBe('BO1');
  });

  it('starts the new series from the latest map pool', async () => {
    const pool = ['Ascent', 'Bind', 'Haven', 'Lotus', 'Pearl', 'Split', 'Sunset'] as const;
    const f = fixtureState();
    loadState({
      ...f,
      series: f.series.map((s): Series =>
        s.id === 's2' ? { ...s, pickBan: { pool: [...pool], team1: 'us', moves: [] } } : s
      ),
    });
    mockApi({ 'POST /series': (b) => b });
    renderAt(<SeriesListPage />, '/series');
    await addSeries('Harvard');
    expect(newest().pickBan).toEqual({ pool: [...pool], team1: 'us', moves: [] });
  });

  it('ignores a blank opponent', async () => {
    renderAt(<SeriesListPage />, '/series');
    await addSeries('   ');
    expect(useStore.getState().series).toHaveLength(4);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('cannot create on a roster you only view', async () => {
    renderAt(<SeriesListPage />, '/series');
    await userEvent.selectOptions(screen.getAllByRole('combobox')[1], 'Friends');
    expect(screen.getByRole('button', { name: 'New series' })).toBeDisabled();
  });
});

describe('Series list', () => {
  const opponents = () =>
    screen
      .getAllByRole('link', { name: /^vs\./ })
      .map((a) => within(a).getByText(/^vs\. /).textContent?.slice(4));

  it('shows the primary roster’s series, newest first', () => {
    renderAt(<SeriesListPage />, '/series');
    expect(opponents()).toEqual(['BU', 'MIT']);
  });

  it('"All rosters" shows everything, newest first', () => {
    renderAt(<SeriesListPage />, '/series?roster=all');
    expect(opponents()).toEqual(['Tufts', 'BU', 'WPI', 'MIT']);
  });
});

describe('Series list: deleting', () => {
  it('asks in an in-app dialog first, then deletes with an Undo toast', async () => {
    const api = mockApi({ 'DELETE /series/s2': () => undefined });
    const confirm = vi.spyOn(window, 'confirm');
    renderAt(withHosts(<SeriesListPage />), '/series');
    // Primary roster r1: BU (s2, newer) then MIT (s1).
    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Delete series vs. BU?' });
    expect(confirm).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(useStore.getState().series.map((x) => x.id)).toContain('s2');

    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete series' })
    );
    expect(useStore.getState().series.map((x) => x.id)).not.toContain('s2');
    await userEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }));
    expect(useStore.getState().series.map((x) => x.id)).toContain('s2');
    flushPendingDeletes();
    await flushPromises();
    expect(api).not.toHaveBeenCalled();
  });
});
