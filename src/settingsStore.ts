import { useMemo } from 'react';
import { create } from 'zustand';
import { me } from './api/endpoints';
import { runSync, useStore } from './store';
import type { Game, UserSettings, ValorantMap } from './types';
import { latestMapPool } from './utils/pickBan';
import { setColorblindPalette } from './utils/palette';
import {
  DEFAULT_SETTINGS,
  bestColor,
  flairColor,
  gamesInPool,
  hexToRgbChannels,
  normalizeSettings,
} from './utils/settings';

/** Last-known settings, so colors apply on boot before /me answers. */
const CACHE_KEY = 'tt-settings';

type SettingsState = {
  settings: UserSettings;
  /** Only signed-in users save to the server; guests change them locally. */
  canSync: boolean;
};

function readCache(): UserSettings {
  try {
    return normalizeSettings(JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null'));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const useSettingsStore = create<SettingsState>(() => ({
  settings: readCache(),
  canSync: false,
}));

/** Push settings into the page: color variables and root-level toggles. */
function applyToDocument(s: UserSettings) {
  const root = document.documentElement;
  const flair = flairColor(s.flair);
  const best = bestColor(s.best);
  root.style.setProperty('--flair', hexToRgbChannels(flair.hex));
  root.style.setProperty('--flair-fg', hexToRgbChannels(flair.fg));
  root.style.setProperty('--best', hexToRgbChannels(best.hex));
  root.classList.toggle('compact-tables', s.compactTables);
  root.classList.toggle('colorblind', s.colorblind);
  setColorblindPalette(s.colorblind);
}

applyToDocument(useSettingsStore.getState().settings);
useSettingsStore.subscribe((state, prev) => {
  if (state.settings === prev.settings) return;
  applyToDocument(state.settings);
  localStorage.setItem(CACHE_KEY, JSON.stringify(state.settings));
});

/** Load settings from the signed-in user's account (or defaults for guests). */
export function hydrateSettings(raw: unknown, canSync: boolean) {
  useSettingsStore.setState({ settings: normalizeSettings(raw), canSync });
}

/** Optimistic: applies at once, saves in the background, rolls back on failure. */
export function updateSettings(patch: Partial<UserSettings>) {
  const { settings: prev, canSync } = useSettingsStore.getState();
  const next = normalizeSettings({ ...prev, ...patch });
  useSettingsStore.setState({ settings: next });
  if (!canSync) return;
  runSync(
    me.update({ settings: next }),
    () => {
      // Only undo if nothing newer has replaced this change since.
      if (useSettingsStore.getState().settings === next) {
        useSettingsStore.setState({ settings: prev });
      }
    },
    () => updateSettings(patch)
  );
}

export function resetSettings() {
  updateSettings(DEFAULT_SETTINGS);
}

export function useSettings(): UserSettings {
  return useSettingsStore((s) => s.settings);
}

/** Keys of base stats the user has hidden. */
export function useHiddenStats(): Set<string> {
  const hidden = useSettingsStore((s) => s.settings.hiddenStats);
  return useMemo(() => new Set(hidden), [hidden]);
}

/**
 * The maps analytics pages may show when "Only show maps in the most recent
 * pool" is on: the pool chosen in settings, or the latest series' pick/ban
 * pool. Null (every map) when the setting is off or that pool is empty.
 */
export function useMapPool(): ValorantMap[] | null {
  const { currentPoolOnly: on, poolSource, customPool } = useSettingsStore((s) => s.settings);
  const series = useStore((s) => s.series);
  return useMemo(() => {
    if (!on) return null;
    const pool = poolSource === 'custom' ? customPool : latestMapPool(series);
    return pool.length > 0 ? pool : null;
  }, [on, poolSource, customPool, series]);
}

/** Every game, minus those on maps outside the pool when that setting is on. */
export function usePoolGames(): Game[] {
  const games = useStore((s) => s.games);
  const pool = useMapPool();
  return useMemo(() => (pool ? gamesInPool(games, pool) : games), [games, pool]);
}
