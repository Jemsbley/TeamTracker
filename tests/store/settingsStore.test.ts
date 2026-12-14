import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  hydrateSettings,
  resetSettings,
  updateSettings,
  useHiddenStats,
  useMapPool,
  usePoolGames,
  useSettingsStore,
} from '../../src/settingsStore';
import { useStore } from '../../src/store';
import type { Series, ValorantMap } from '../../src/types';
import { DEFAULT_SETTINGS } from '../../src/utils/settings';
import { fixtureState, requestBody, requests } from '../fixtures';
import { flushPromises, loadState, mockApi, resetApp, signIn } from '../helpers';

const settings = () => useSettingsStore.getState().settings;
const cssVar = (name: string) => document.documentElement.style.getPropertyValue(name);
const cached = () => JSON.parse(localStorage.getItem('tt-settings') ?? 'null');

const POOL: ValorantMap[] = ['Ascent', 'Bind', 'Haven', 'Lotus', 'Pearl', 'Sunset', 'Icebox'];

beforeEach(() => {
  resetApp();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('hydrateSettings', () => {
  it('fills defaults and drops unknown or invalid values', () => {
    hydrateSettings(
      {
        flair: 'mint',
        best: 'not-a-color',
        hiddenStats: ['acs', 'bogus', 7],
        customPool: ['Haven', 'Atlantis', 'Bind'],
        defaultSeriesFormat: 'BO9',
        defaultSince: 'yesterday',
        compactTables: 'yes',
        extra: true,
      },
      true
    );
    expect(settings()).toEqual({
      ...DEFAULT_SETTINGS,
      flair: 'mint',
      hiddenStats: ['acs'],
      // Kept in map-list order.
      customPool: ['Bind', 'Haven'],
    });
    expect(useSettingsStore.getState().canSync).toBe(true);
  });

  it('treats null (a guest, or no saved settings) as defaults', () => {
    hydrateSettings(null, false);
    expect(settings()).toEqual(DEFAULT_SETTINGS);
    expect(useSettingsStore.getState().canSync).toBe(false);
  });

  it('applies colors to the page and caches them', () => {
    hydrateSettings({ flair: 'sky', best: 'emerald', compactTables: true }, false);
    expect(cssVar('--flair')).toBe('156 203 245'); // #9CCBF5
    expect(cssVar('--flair-fg')).toBe('15 25 35'); // dark text on a pastel
    expect(cssVar('--best')).toBe('52 232 158'); // #34E89E
    expect(document.documentElement).toHaveClass('compact-tables');
    expect(cached()).toMatchObject({ flair: 'sky', best: 'emerald', compactTables: true });
  });

  it('boots from the cached settings before the account answers', async () => {
    localStorage.setItem('tt-settings', JSON.stringify({ flair: 'lavender', hideHelpTips: true }));
    vi.resetModules();
    const fresh = await import('../../src/settingsStore');
    expect(fresh.useSettingsStore.getState().settings).toMatchObject({
      flair: 'lavender',
      hideHelpTips: true,
      best: 'gold',
    });
    expect(cssVar('--flair')).toBe('201 169 242'); // #C9A9F2
  });

  it('boots with defaults when the cache is corrupt', async () => {
    localStorage.setItem('tt-settings', '{not json');
    vi.resetModules();
    const fresh = await import('../../src/settingsStore');
    expect(fresh.useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe('updateSettings', () => {
  it('applies immediately: CSS variables, compact class and cache', () => {
    updateSettings({ flair: 'butter', compactTables: true });
    expect(settings().flair).toBe('butter');
    expect(cssVar('--flair')).toBe('243 220 122');
    expect(document.documentElement).toHaveClass('compact-tables');
    expect(cached()).toMatchObject({ flair: 'butter', compactTables: true });

    updateSettings({ compactTables: false });
    expect(document.documentElement).not.toHaveClass('compact-tables');
  });

  it('the default red flair keeps white text', () => {
    updateSettings({ flair: 'red' });
    expect(cssVar('--flair')).toBe('255 70 85');
    expect(cssVar('--flair-fg')).toBe('255 255 255');
  });

  it('normalizes the patch', () => {
    updateSettings({ flair: 'nope', hiddenStats: ['adr', 'bogus'] });
    expect(settings().flair).toBe('red');
    expect(settings().hiddenStats).toEqual(['adr']);
  });

  it('stays local for guests and signed-out users', async () => {
    updateSettings({ flair: 'coral' });
    await flushPromises();
    expect(fetch).not.toHaveBeenCalled();
    expect(settings().flair).toBe('coral');
  });

  it('saves the full settings to the account when signed in', async () => {
    signIn();
    const api = mockApi({ 'PATCH /me': (body) => body });
    updateSettings({ flair: 'coral' });
    await flushPromises();
    expect(requests(api)).toEqual(['PATCH /me']);
    expect(requestBody(api)).toEqual({ settings: { ...DEFAULT_SETTINGS, flair: 'coral' } });
    expect(settings().flair).toBe('coral');
  });

  it('rolls back and reports the error when the save fails', async () => {
    signIn(undefined, { flair: 'mint' });
    mockApi({ 'PATCH /me': { status: 500, body: { error: 'Nope' } } });
    updateSettings({ flair: 'coral' });
    expect(settings().flair).toBe('coral');
    await flushPromises();
    expect(settings().flair).toBe('mint');
    expect(cssVar('--flair')).toBe('142 227 192');
    expect(useStore.getState().syncError).toBe('Nope');
  });

  it('does not roll back a failed save once a newer change has replaced it', async () => {
    signIn();
    let failFirst!: () => void;
    let call = 0;
    mockApi({
      'PATCH /me': (body) => {
        call += 1;
        if (call === 1) {
          return new Promise((_, reject) => {
            failFirst = () => reject(new Error('timed out'));
          });
        }
        return body;
      },
    });
    updateSettings({ flair: 'coral' });
    updateSettings({ flair: 'sky' });
    await flushPromises();
    failFirst();
    await flushPromises();
    expect(settings().flair).toBe('sky');
  });
});

describe('resetSettings', () => {
  it('puts everything back to the defaults and saves that', async () => {
    signIn(undefined, { flair: 'mint', hiddenStats: ['acs'], compactTables: true });
    const api = mockApi({ 'PATCH /me': (body) => body });
    resetSettings();
    expect(settings()).toEqual(DEFAULT_SETTINGS);
    expect(document.documentElement).not.toHaveClass('compact-tables');
    await flushPromises();
    expect(requestBody(api)).toEqual({ settings: DEFAULT_SETTINGS });
  });
});

describe('useHiddenStats', () => {
  it('is the set of hidden stat keys', () => {
    hydrateSettings({ hiddenStats: ['acs', 'kdr'] }, false);
    const { result } = renderHook(() => useHiddenStats());
    expect([...result.current].sort()).toEqual(['acs', 'kdr']);
  });
});

describe('useMapPool / usePoolGames', () => {
  const withPool = (id: string, date: string, pool: ValorantMap[]): Series => ({
    id,
    rosterId: 'r1',
    opponent: id,
    date,
    pickBan: { pool, team1: 'us', moves: [] },
  });

  beforeEach(() => {
    const f = fixtureState();
    loadState({
      ...f,
      series: [
        ...f.series,
        withPool('old', '2026-09-01', ['Abyss', 'Breeze', 'Corrode', 'Fracture', 'Pearl', 'Summit', 'Sunset']),
        withPool('new', '2026-12-01', POOL),
        // Newer, but not a full 7-map pool, so it doesn't count.
        withPool('partial', '2026-12-10', ['Abyss', 'Breeze']),
      ],
    });
  });

  it('is null (every map) when the setting is off', () => {
    hydrateSettings({ currentPoolOnly: false, poolSource: 'custom', customPool: POOL }, false);
    expect(renderHook(() => useMapPool()).result.current).toBeNull();
    expect(renderHook(() => usePoolGames()).result.current).toHaveLength(5);
  });

  it('uses the latest series with a full pool', () => {
    hydrateSettings({ currentPoolOnly: true, poolSource: 'latest' }, false);
    expect(renderHook(() => useMapPool()).result.current).toEqual(POOL);
    const games = renderHook(() => usePoolGames()).result.current;
    // The Split game (g5) is outside the pool.
    expect(games.map((g) => g.map).sort()).toEqual(['Ascent', 'Bind', 'Haven', 'Lotus']);
  });

  it('uses the custom pool when chosen', () => {
    hydrateSettings(
      { currentPoolOnly: true, poolSource: 'custom', customPool: ['Ascent', 'Haven'] },
      false
    );
    expect(renderHook(() => useMapPool()).result.current).toEqual(['Ascent', 'Haven']);
    const games = renderHook(() => usePoolGames()).result.current;
    expect(games.map((g) => g.id)).toEqual(['g1', 'g3']);
  });

  it('is null when the custom pool is empty', () => {
    hydrateSettings({ currentPoolOnly: true, poolSource: 'custom', customPool: [] }, false);
    expect(renderHook(() => useMapPool()).result.current).toBeNull();
    expect(renderHook(() => usePoolGames()).result.current).toHaveLength(5);
  });

  it('is null when no series has a full pool yet', () => {
    loadState(fixtureState());
    hydrateSettings({ currentPoolOnly: true, poolSource: 'latest' }, false);
    expect(renderHook(() => useMapPool()).result.current).toBeNull();
  });
});
