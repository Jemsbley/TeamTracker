import { describe, expect, it } from 'vitest';
import {
  buildSearchItems,
  flattenGroups,
  itemScore,
  matchScore,
  normalizeText,
  pageLabel,
  searchItems,
  type SearchItem,
} from '../../src/utils/search';
import type { SavedView } from '../../src/types';
import { fixtureState } from '../fixtures';

const item = (label: string, extra: Partial<SearchItem> = {}): SearchItem => ({
  id: label,
  kind: 'player',
  label,
  to: `/${label}`,
  ...extra,
});

describe('normalizeText', () => {
  it('lowercases, strips accents and collapses spaces', () => {
    expect(normalizeText('  Café   ÉLITE ')).toBe('cafe elite');
  });
});

describe('matchScore', () => {
  it('is 0 when nothing matches', () => {
    expect(matchScore('xyz', 'Ascent')).toBe(0);
    expect(matchScore('abc', '')).toBe(0);
  });

  it('matches everything equally when the query is blank', () => {
    expect(matchScore('', 'Ascent')).toBe(1);
    expect(matchScore('   ', 'Bind')).toBe(1);
  });

  it('is case- and accent-insensitive', () => {
    expect(matchScore('ASCENT', 'ascent')).toBe(matchScore('ascent', 'Ascent'));
    expect(matchScore('elite', 'Élite')).toBeGreaterThan(0);
  });

  it('ranks exact > prefix > word start > substring > subsequence', () => {
    const exact = matchScore('bind', 'Bind');
    const prefix = matchScore('bin', 'Bind');
    const wordStart = matchScore('mit', 'vs. MIT · 2026-10-01');
    const substring = matchScore('ind', 'Bind');
    const subsequence = matchScore('vrsty', 'Varsity');
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(wordStart);
    expect(wordStart).toBeGreaterThan(substring);
    expect(substring).toBeGreaterThan(subsequence);
    expect(subsequence).toBeGreaterThan(0);
  });

  it('prefers shorter labels for the same prefix', () => {
    expect(matchScore('al', 'Alpha')).toBeGreaterThan(matchScore('al', 'Alphabetical'));
  });

  it('prefers earlier word starts', () => {
    expect(matchScore('pistol', 'Pistol rounds')).toBeGreaterThan(
      matchScore('pistol', 'Attack pistol rounds')
    );
  });

  it('matches multi-word queries whose words appear in any order', () => {
    expect(matchScore('ascent varsity', 'Varsity on Ascent')).toBeGreaterThan(0);
    expect(matchScore('ascent junk', 'Varsity on Ascent')).toBe(0);
  });

  it('matches word initials as a subsequence', () => {
    expect(matchScore('sr', 'Scouting reports')).toBeGreaterThan(0);
  });

  it('rejects scattered subsequences', () => {
    expect(matchScore('az', 'a very long label without the zed until z')).toBe(0);
  });

  it('forgives a one-letter typo in longer words', () => {
    expect(matchScore('hevan', 'Haven')).toBe(0); // two edits: too far
    expect(matchScore('havem', 'Haven')).toBeGreaterThan(0);
    expect(matchScore('bnd', 'Bind')).toBeGreaterThan(0); // subsequence
    expect(matchScore('xyz', 'Bind')).toBe(0);
  });
});

describe('itemScore', () => {
  it('matches keywords, but below an equal label match', () => {
    const byLabel = item('Varsity');
    const byKeyword = item('Alpha', { keywords: ['Varsity'] });
    expect(itemScore(byKeyword, 'varsity')).toBeGreaterThan(0);
    expect(itemScore(byLabel, 'varsity')).toBeGreaterThan(itemScore(byKeyword, 'varsity'));
  });
});

describe('searchItems', () => {
  it('drops non-matches and sorts each group best first, ties in given order', () => {
    const items = [item('Bravo'), item('Alphabet'), item('Alpha'), item('Al One')];
    const groups = searchItems(items, 'al');
    expect(groups).toHaveLength(1);
    expect(groups[0].items.map((i) => i.label)).toEqual(['Alpha', 'Al One', 'Alphabet']);
  });

  it('orders groups by their best match so the top result is first', () => {
    const items: SearchItem[] = [
      item('Maps', { kind: 'page' }),
      item('vs. MIT · 2026-10-01', { kind: 'series' }),
      item('MIT', { kind: 'opponent' }),
    ];
    const groups = searchItems(items, 'mit');
    expect(groups.map((g) => g.kind)).toEqual(['opponent', 'series']);
    expect(flattenGroups(groups)[0].label).toBe('MIT');
  });

  it('breaks ties between groups in the default group order', () => {
    const items: SearchItem[] = [
      item('Delta', { kind: 'report' }),
      item('Delta', { kind: 'player', id: 'p' }),
    ];
    expect(searchItems(items, 'delta').map((g) => g.kind)).toEqual(['player', 'report']);
  });

  it('caps each group', () => {
    const items = Array.from({ length: 10 }, (_, i) => item(`Player ${i}`));
    expect(searchItems(items, 'player', 3)[0].items).toHaveLength(3);
  });

  it('with no query shows pages, saved views and the latest series only', () => {
    const items: SearchItem[] = [
      item('Stats', { kind: 'page' }),
      item('My view', { kind: 'view' }),
      item('Alpha', { kind: 'player' }),
      item('MIT', { kind: 'opponent' }),
      item('Opp', { kind: 'report' }),
      ...Array.from({ length: 8 }, (_, i) => item(`vs. T${i}`, { kind: 'series' })),
    ];
    const groups = searchItems(items, '');
    expect(groups.map((g) => g.kind)).toEqual(['page', 'view', 'series']);
    expect(groups[2].items).toHaveLength(5);
  });

  it('returns nothing when nothing matches', () => {
    expect(searchItems([item('Alpha')], 'zzz')).toEqual([]);
  });
});

describe('buildSearchItems', () => {
  const f = fixtureState();
  const views: SavedView[] = [{ id: 'v1', name: 'Ascent only', path: '/maps', search: '?map=Ascent' }];
  const data = { ...f, savedViews: views };
  const byKind = (kind: SearchItem['kind'], opts = {}) =>
    buildSearchItems(data, opts).filter((i) => i.kind === kind);

  it('lists every page, Admin only for admins, carrying filters onto analytics pages', () => {
    const pages = byKind('page', { analyticsSearch: '?roster=r1' });
    expect(pages.map((p) => p.label)).toEqual([
      'Stats',
      'Maps',
      'Heatmap',
      'Agents',
      'Players',
      'Series',
      'Scouting',
      'Roster',
      'Settings',
    ]);
    expect(pages.find((p) => p.label === 'Maps')!.to).toBe('/maps?roster=r1');
    expect(pages.find((p) => p.label === 'Series')!.to).toBe('/series');
    expect(byKind('page', { isAdmin: true }).slice(-1)[0]).toMatchObject({ label: 'Admin', to: '/admin' });
  });

  it('players open the Players page for that roster and player', () => {
    const players = byKind('player');
    expect(players.map((p) => p.label)).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
    expect(players[2]).toMatchObject({
      detail: 'Varsity · Sub',
      to: '/players?roster=r1&player=p3',
    });
  });

  it('series are labelled "vs. Opponent · date", newest first', () => {
    const series = byKind('series');
    expect(series.map((s) => s.label)).toEqual([
      'vs. Tufts · 2026-11-20',
      'vs. BU · 2026-11-15',
      'vs. WPI · 2026-11-01',
      'vs. MIT · 2026-10-01',
    ]);
    expect(series[0].to).toBe('/series/s3');
  });

  it('opponents merge case-insensitively and open the latest series', () => {
    const items = buildSearchItems({
      ...data,
      series: [
        ...f.series,
        { id: 's9', rosterId: 'r2', opponent: 'mit ', date: '2026-12-01' },
      ],
    }).filter((i) => i.kind === 'opponent');
    const mit = items.filter((i) => i.label.toLowerCase() === 'mit');
    expect(mit).toHaveLength(1);
    expect(mit[0]).toMatchObject({ to: '/series/s9', detail: '2 series · last 2026-12-01' });
  });

  it('scouting reports open their page', () => {
    const reports = byKind('report');
    expect(reports[0]).toMatchObject({ label: 'Opp Two', to: '/scouting/sr2' });
    expect(reports.map((r) => r.label)).toContain('Opp Four');
  });

  it('saved views open their page and filters', () => {
    expect(byKind('view')).toEqual([
      expect.objectContaining({ label: 'Ascent only', detail: 'Maps', to: '/maps?map=Ascent' }),
    ]);
  });

  it('finds a player by roster name', () => {
    const groups = searchItems(buildSearchItems(data), 'academy');
    expect(flattenGroups(groups).map((i) => i.label)).toContain('Delta');
  });
});

describe('pageLabel', () => {
  it('names known pages and falls back to the path', () => {
    expect(pageLabel('/')).toBe('Stats');
    expect(pageLabel('/heatmap')).toBe('Heatmap');
    expect(pageLabel('/nowhere')).toBe('/nowhere');
  });
});
