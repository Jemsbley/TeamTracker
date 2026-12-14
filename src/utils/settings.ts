import type { DefaultDateRange, Game, SavedView, SeriesFormat, UserSettings, ValorantMap } from '../types';
import { SERIES_FORMATS } from '../types';
import { MAPS } from '../constants';
import { POOL_SIZE } from './pickBan';
import { TRADE_STAT_INFO } from './trades';
import { localISODate } from './dates';

export type ColorOption = {
  id: string;
  label: string;
  hex: string;
  /** Text color that reads on a solid fill of `hex`. */
  fg: string;
};

const LIGHT_FG = '#FFFFFF';
const DARK_FG = '#0F1923'; // valorant-dark

/** Accent ("flair") colors: the default red plus ten pastels. */
export const FLAIR_COLORS: ColorOption[] = [
  { id: 'red', label: 'Default Red', hex: '#FF4655', fg: LIGHT_FG },
  { id: 'blush', label: 'Blush', hex: '#F7A1C4', fg: DARK_FG },
  { id: 'coral', label: 'Coral', hex: '#FF9A8B', fg: DARK_FG },
  { id: 'peach', label: 'Peach', hex: '#FFB98A', fg: DARK_FG },
  { id: 'butter', label: 'Butter', hex: '#F3DC7A', fg: DARK_FG },
  { id: 'sage', label: 'Sage', hex: '#B4D98C', fg: DARK_FG },
  { id: 'mint', label: 'Mint', hex: '#8EE3C0', fg: DARK_FG },
  { id: 'aqua', label: 'Aqua', hex: '#86DDE0', fg: DARK_FG },
  { id: 'sky', label: 'Sky', hex: '#9CCBF5', fg: DARK_FG },
  { id: 'periwinkle', label: 'Periwinkle', hex: '#A9B4F7', fg: DARK_FG },
  { id: 'lavender', label: 'Lavender', hex: '#C9A9F2', fg: DARK_FG },
];

/** Best-stat highlight colors: the default gold plus ten shiny ones. */
export const BEST_COLORS: ColorOption[] = [
  { id: 'gold', label: 'Gold', hex: '#FDE047', fg: DARK_FG },
  { id: 'platinum', label: 'Platinum', hex: '#E6EEF5', fg: DARK_FG },
  { id: 'rosegold', label: 'Rose gold', hex: '#F7A8A0', fg: DARK_FG },
  { id: 'copper', label: 'Copper', hex: '#FF9F43', fg: DARK_FG },
  { id: 'ruby', label: 'Ruby', hex: '#FF4D7A', fg: DARK_FG },
  { id: 'magenta', label: 'Hot magenta', hex: '#FF5CDB', fg: DARK_FG },
  { id: 'amethyst', label: 'Amethyst', hex: '#C084FC', fg: DARK_FG },
  { id: 'sapphire', label: 'Sapphire', hex: '#4DA8FF', fg: DARK_FG },
  { id: 'cyan', label: 'Electric cyan', hex: '#22E5FF', fg: DARK_FG },
  { id: 'emerald', label: 'Emerald', hex: '#34E89E', fg: DARK_FG },
  { id: 'lime', label: 'Neon lime', hex: '#B6FF3B', fg: DARK_FG },
];

/**
 * Every per-player stat the site shows, in table order. Keys match the
 * Aggregate / PlayerAggregate fields. Hiding one in settings removes it from
 * every table, chart and slider that shows it (data entry forms excepted).
 */
export const BASE_STATS: { key: string; label: string; description: string }[] = [
  { key: 'vlrRating', label: 'VLR', description: 'VLR rating' },
  { key: 'acs', label: 'ACS', description: 'Average combat score' },
  { key: 'kdr', label: 'KDR', description: 'Kill/death ratio' },
  { key: 'assists', label: 'A', description: 'Assists' },
  { key: 'damageDelta', label: 'DDΔ', description: 'Damage delta' },
  { key: 'adr', label: 'ADR', description: 'Average damage per round' },
  { key: 'hsPercent', label: 'HS%', description: 'Headshot %' },
  { key: 'kastPercent', label: 'KAST%', description: 'KAST %' },
  { key: 'firstKills', label: 'FK', description: 'First kills' },
  { key: 'firstDeaths', label: 'FD', description: 'First deaths' },
  { key: 'multikills', label: 'MK', description: 'Multikills' },
  { key: 'firstBloodPercent', label: 'FB%', description: 'First blood %' },
  { key: 'firstDeathPercent', label: 'FD%', description: 'First death %' },
  { key: 'clutchPercent', label: 'CL%', description: 'Clutch win %' },
  { key: 'fdTradedPct', label: TRADE_STAT_INFO.fdTraded.short, description: TRADE_STAT_INFO.fdTraded.label },
  { key: 'fbTradedPct', label: TRADE_STAT_INFO.fbTraded.short, description: TRADE_STAT_INFO.fbTraded.label },
  { key: 'deathTradePct', label: TRADE_STAT_INFO.deathTrade.short, description: TRADE_STAT_INFO.deathTrade.label },
  { key: 'killTradePct', label: TRADE_STAT_INFO.killTrade.short, description: TRADE_STAT_INFO.killTrade.label },
];

export const DATE_RANGE_OPTIONS: { id: DefaultDateRange; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: '30d', label: 'Last 30 days' },
  { id: '60d', label: 'Last 60 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: '180d', label: 'Last 6 months' },
  { id: '365d', label: 'Last year' },
  { id: 'since', label: 'Since a date' },
];

export const DEFAULT_SETTINGS: UserSettings = {
  flair: 'red',
  best: 'gold',
  hiddenStats: [],
  currentPoolOnly: false,
  poolSource: 'latest',
  customPool: [],
  excludeSubsByDefault: false,
  defaultSeriesFormat: 'BO3',
  defaultDateRange: 'all',
  defaultSince: null,
  compactTables: false,
  hideHelpTips: false,
  tableCrosshair: true,
  colorblind: false,
  savedViews: [],
};

/** Most saved views a user can keep. */
export const MAX_SAVED_VIEWS = 20;
/** Longest query string a saved view may hold (keeps settings small enough
 * for the server's 64,000-character limit). */
export const MAX_VIEW_SEARCH_LENGTH = 2000;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Fill in defaults and drop anything unrecognized from stored settings. */
export function normalizeSettings(raw: unknown): UserSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof UserSettings, unknown>>;
  const bool = (k: keyof UserSettings) =>
    typeof r[k] === 'boolean' ? (r[k] as boolean) : (DEFAULT_SETTINGS[k] as boolean);
  const statKeys = new Set(BASE_STATS.map((s) => s.key));
  return {
    flair: FLAIR_COLORS.some((c) => c.id === r.flair) ? (r.flair as string) : DEFAULT_SETTINGS.flair,
    best: BEST_COLORS.some((c) => c.id === r.best) ? (r.best as string) : DEFAULT_SETTINGS.best,
    hiddenStats: Array.isArray(r.hiddenStats)
      ? r.hiddenStats.filter((k): k is string => typeof k === 'string' && statKeys.has(k))
      : [],
    currentPoolOnly: bool('currentPoolOnly'),
    poolSource: r.poolSource === 'custom' ? 'custom' : 'latest',
    customPool: Array.isArray(r.customPool)
      ? MAPS.filter((m) => (r.customPool as unknown[]).includes(m)).slice(0, POOL_SIZE)
      : [],
    excludeSubsByDefault: bool('excludeSubsByDefault'),
    defaultSeriesFormat: SERIES_FORMATS.includes(r.defaultSeriesFormat as SeriesFormat)
      ? (r.defaultSeriesFormat as SeriesFormat)
      : DEFAULT_SETTINGS.defaultSeriesFormat,
    defaultDateRange: DATE_RANGE_OPTIONS.some((o) => o.id === r.defaultDateRange)
      ? (r.defaultDateRange as DefaultDateRange)
      : DEFAULT_SETTINGS.defaultDateRange,
    defaultSince:
      typeof r.defaultSince === 'string' && ISO_DATE.test(r.defaultSince) ? r.defaultSince : null,
    compactTables: bool('compactTables'),
    hideHelpTips: bool('hideHelpTips'),
    tableCrosshair: bool('tableCrosshair'),
    colorblind: bool('colorblind'),
    savedViews: Array.isArray(r.savedViews)
      ? r.savedViews.filter(isSavedView).slice(0, MAX_SAVED_VIEWS)
      : [],
  };
}

function isSavedView(v: unknown): v is SavedView {
  const x = v as SavedView | null;
  return (
    !!x &&
    typeof x.id === 'string' &&
    typeof x.name === 'string' &&
    x.name.trim().length > 0 &&
    typeof x.path === 'string' &&
    x.path.startsWith('/') &&
    typeof x.search === 'string' &&
    (x.search === '' || x.search.startsWith('?')) &&
    x.search.length <= MAX_VIEW_SEARCH_LENGTH
  );
}

export function flairColor(id: string): ColorOption {
  return FLAIR_COLORS.find((c) => c.id === id) ?? FLAIR_COLORS[0];
}

export function bestColor(id: string): ColorOption {
  return BEST_COLORS.find((c) => c.id === id) ?? BEST_COLORS[0];
}

/** '#FF4655' -> '255 70 85', the form the Tailwind color variables take. */
export function hexToRgbChannels(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

function isoDaysAgo(days: number, today: Date): string {
  return localISODate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days));
}

/** The start date the default date range implies, or null for all time. */
export function defaultRangeStart(s: UserSettings, today = new Date()): string | null {
  switch (s.defaultDateRange) {
    case '30d':
      return isoDaysAgo(30, today);
    case '60d':
      return isoDaysAgo(60, today);
    case '90d':
      return isoDaysAgo(90, today);
    case '180d':
      return isoDaysAgo(182, today);
    case '365d':
      return isoDaysAgo(365, today);
    case 'since':
      return s.defaultSince;
    default:
      return null;
  }
}

/** Games on maps in `pool`; every game when the pool is empty (none known). */
export function gamesInPool(games: Game[], pool: readonly ValorantMap[]): Game[] {
  if (pool.length === 0) return games;
  const set = new Set(pool);
  return games.filter((g) => set.has(g.map));
}
