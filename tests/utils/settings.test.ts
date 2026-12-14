import { describe, expect, it } from 'vitest';
import { MAPS } from '../../src/constants';
import {
  BASE_STATS,
  BEST_COLORS,
  DATE_RANGE_OPTIONS,
  DEFAULT_SETTINGS,
  MAX_SAVED_VIEWS,
  MAX_VIEW_SEARCH_LENGTH,
  FLAIR_COLORS,
  bestColor,
  defaultRangeStart,
  flairColor,
  gamesInPool,
  hexToRgbChannels,
  normalizeSettings,
} from '../../src/utils/settings';
import type { DefaultDateRange, UserSettings, ValorantMap } from '../../src/types';
import { game } from './fixtures';

describe('palettes', () => {
  for (const [name, palette, first] of [
    ['FLAIR_COLORS', FLAIR_COLORS, 'red'],
    ['BEST_COLORS', BEST_COLORS, 'gold'],
  ] as const) {
    describe(name, () => {
      it('has the default plus ten options', () => {
        expect(palette).toHaveLength(11);
        expect(palette[0].id).toBe(first);
      });

      it('has unique ids and labels', () => {
        expect(new Set(palette.map((c) => c.id)).size).toBe(11);
        expect(new Set(palette.map((c) => c.label)).size).toBe(11);
      });

      it('uses valid 6-digit hex for fills and text', () => {
        for (const c of palette) {
          expect(c.hex).toMatch(/^#[0-9A-Fa-f]{6}$/);
          expect(c.fg).toMatch(/^#[0-9A-Fa-f]{6}$/);
        }
      });
    });
  }

  it('looks colors up by id, falling back to the default', () => {
    expect(flairColor('mint').hex).toBe('#8EE3C0');
    expect(flairColor('nope')).toBe(FLAIR_COLORS[0]);
    expect(bestColor('emerald').hex).toBe('#34E89E');
    expect(bestColor('')).toBe(BEST_COLORS[0]);
  });
});

describe('hexToRgbChannels', () => {
  it('turns a hex color into space-separated channels', () => {
    expect(hexToRgbChannels('#FF4655')).toBe('255 70 85');
    expect(hexToRgbChannels('#000000')).toBe('0 0 0');
    expect(hexToRgbChannels('#ffffff')).toBe('255 255 255');
    expect(hexToRgbChannels('#0F1923')).toBe('15 25 35');
  });

  it('converts every palette color to three channels in 0-255', () => {
    for (const c of [...FLAIR_COLORS, ...BEST_COLORS]) {
      const parts = hexToRgbChannels(c.hex).split(' ').map(Number);
      expect(parts).toHaveLength(3);
      for (const p of parts) expect(p >= 0 && p <= 255).toBe(true);
    }
  });
});

describe('BASE_STATS / DATE_RANGE_OPTIONS', () => {
  it('has unique stat keys', () => {
    const keys = BASE_STATS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('offers every default date range', () => {
    expect(DATE_RANGE_OPTIONS.map((o) => o.id)).toEqual(['all', '30d', '60d', '90d', '180d', '365d', 'since']);
  });
});

describe('normalizeSettings', () => {
  it('gives the defaults for nothing or junk', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('settings')).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings(42)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  it('returns a new object, not the defaults themselves', () => {
    const s = normalizeSettings({});
    expect(s).not.toBe(DEFAULT_SETTINGS);
    s.customPool.push('Bind');
    expect(DEFAULT_SETTINGS.customPool).toEqual([]);
  });

  it('keeps every valid value', () => {
    const valid: UserSettings = {
      flair: 'lavender',
      best: 'ruby',
      hiddenStats: ['acs', 'killTradePct'],
      currentPoolOnly: true,
      poolSource: 'custom',
      customPool: ['Abyss', 'Bind'],
      excludeSubsByDefault: true,
      defaultSeriesFormat: 'BO5',
      defaultDateRange: 'since',
      defaultSince: '2026-09-01',
      compactTables: true,
      hideHelpTips: true,
      tableCrosshair: false,
      colorblind: true,
      savedViews: [{ id: 'v1', name: 'Haven, last 30 days', path: '/maps', search: '?map=Haven' }],
    };
    expect(normalizeSettings(valid)).toEqual(valid);
  });

  it('drops unknown keys', () => {
    const s = normalizeSettings({ flair: 'mint', theme: 'dark', __proto__x: 1 });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, flair: 'mint' });
    expect('theme' in s).toBe(false);
  });

  it('replaces unknown colors, formats and ranges with defaults', () => {
    const s = normalizeSettings({
      flair: 'chartreuse',
      best: 42,
      defaultSeriesFormat: 'BO7',
      defaultDateRange: '7d',
      poolSource: 'random',
    });
    expect(s.flair).toBe('red');
    expect(s.best).toBe('gold');
    expect(s.defaultSeriesFormat).toBe('BO3');
    expect(s.defaultDateRange).toBe('all');
    expect(s.poolSource).toBe('latest');
  });

  it('only accepts real booleans', () => {
    const s = normalizeSettings({ compactTables: 'true', hideHelpTips: 1, tableCrosshair: null, currentPoolOnly: false });
    expect(s.compactTables).toBe(false);
    expect(s.hideHelpTips).toBe(false);
    expect(s.tableCrosshair).toBe(true);
    expect(s.currentPoolOnly).toBe(false);
  });

  it('keeps only known stat keys in hiddenStats', () => {
    expect(normalizeSettings({ hiddenStats: ['acs', 'nope', 3, null, 'clutchPercent'] }).hiddenStats).toEqual([
      'acs',
      'clutchPercent',
    ]);
    expect(normalizeSettings({ hiddenStats: 'acs' }).hiddenStats).toEqual([]);
  });

  it('keeps only known maps in customPool, deduplicated, in map order, at most seven', () => {
    expect(normalizeSettings({ customPool: ['Haven', 'Atlantis', 'Bind', 'Bind', 7] }).customPool).toEqual([
      'Bind',
      'Haven',
    ]);
    const nine = [...MAPS].reverse().slice(0, 9);
    const pool = normalizeSettings({ customPool: nine }).customPool;
    expect(pool).toHaveLength(7);
    expect(pool).toEqual(MAPS.filter((m) => nine.includes(m)).slice(0, 7));
    expect(normalizeSettings({ customPool: 'Bind' }).customPool).toEqual([]);
  });

  it('accepts only an ISO date for defaultSince', () => {
    expect(normalizeSettings({ defaultSince: '2026-09-01' }).defaultSince).toBe('2026-09-01');
    expect(normalizeSettings({ defaultSince: '9/1/2026' }).defaultSince).toBeNull();
    expect(normalizeSettings({ defaultSince: '2026-09-01T00:00' }).defaultSince).toBeNull();
    expect(normalizeSettings({ defaultSince: 20260901 }).defaultSince).toBeNull();
  });
});

describe('defaultRangeStart', () => {
  const today = new Date(2026, 11, 14, 21, 30); // 9:30pm Dec 14, already Dec 15 in UTC
  const start = (defaultDateRange: DefaultDateRange, defaultSince: string | null = null) =>
    defaultRangeStart({ ...DEFAULT_SETTINGS, defaultDateRange, defaultSince }, today);

  it('counts back whole local days from today', () => {
    expect(start('30d')).toBe('2026-11-14');
    expect(start('60d')).toBe('2026-10-15');
    expect(start('90d')).toBe('2026-09-15');
    expect(start('180d')).toBe('2026-06-15'); // 182 days: six calendar months
    expect(start('365d')).toBe('2025-12-14');
  });

  it('is null for all time, and the chosen date for "since"', () => {
    expect(start('all')).toBeNull();
    expect(start('since', '2026-08-01')).toBe('2026-08-01');
    expect(start('since', null)).toBeNull();
  });

  it('is not thrown off by a daylight saving change', () => {
    // Mar 8 2026 is the US spring-forward day.
    const march = new Date(2026, 2, 9, 0, 30);
    expect(defaultRangeStart({ ...DEFAULT_SETTINGS, defaultDateRange: '30d' }, march)).toBe('2026-02-07');
  });

  it('defaults "today" to now', () => {
    const s = defaultRangeStart({ ...DEFAULT_SETTINGS, defaultDateRange: '30d' });
    expect(s).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('gamesInPool', () => {
  const games = [game({ map: 'Bind' }), game({ map: 'Haven' }), game({ map: 'Pearl' })];

  it('keeps games on pool maps', () => {
    const pool: ValorantMap[] = ['Bind', 'Pearl'];
    expect(gamesInPool(games, pool).map((g) => g.map)).toEqual(['Bind', 'Pearl']);
  });

  it('keeps every game when the pool is empty', () => {
    expect(gamesInPool(games, [])).toBe(games);
  });
});

describe('saved views and colorblind setting', () => {
  it('drops malformed saved views and keeps at most MAX_SAVED_VIEWS', () => {
    const good = (i: number) => ({ id: `v${i}`, name: `View ${i}`, path: '/', search: '' });
    const out = normalizeSettings({
      savedViews: [
        good(0),
        { id: 'x', name: '   ', path: '/', search: '' }, // blank name
        { id: 'y', name: 'Bad path', path: 'maps', search: '' },
        { id: 'z', name: 'Bad search', path: '/', search: 'map=Haven' },
        'nope',
        ...Array.from({ length: 30 }, (_, i) => good(i + 1)),
      ],
    });
    expect(out.savedViews).toHaveLength(MAX_SAVED_VIEWS);
    expect(out.savedViews[0]).toEqual(good(0));
    expect(out.savedViews.map((v) => v.id)).not.toContain('x');
  });

  it('drops a saved view whose query string is too long to store', () => {
    const long = { id: 'l', name: 'Long', path: '/', search: '?' + 'a'.repeat(MAX_VIEW_SEARCH_LENGTH) };
    const ok = { id: 'k', name: 'Ok', path: '/', search: '?' + 'a'.repeat(MAX_VIEW_SEARCH_LENGTH - 1) };
    expect(normalizeSettings({ savedViews: [long, ok] }).savedViews.map((v) => v.id)).toEqual(['k']);
  });

  it('defaults colorblind off and accepts only a boolean', () => {
    expect(normalizeSettings({}).colorblind).toBe(false);
    expect(normalizeSettings({ colorblind: 'yes' }).colorblind).toBe(false);
    expect(normalizeSettings({ colorblind: true }).colorblind).toBe(true);
  });
});
