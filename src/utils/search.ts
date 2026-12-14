import { distance } from 'fastest-levenshtein';
import type { Player, Roster, SavedView, ScoutingReport, Series } from '../types';
import { isAnalyticsPath } from './sharedFilters';

/**
 * The quick switcher's index and ranking (Ctrl/Cmd+K). Pure: the palette
 * builds items from the store, then asks this module what matches a query.
 */

export type SearchKind = 'page' | 'view' | 'player' | 'series' | 'opponent' | 'report';

export type SearchItem = {
  /** Unique across every item. */
  id: string;
  kind: SearchKind;
  label: string;
  /** Secondary text shown beside the label (roster, page, date…). */
  detail?: string;
  /** Where choosing it goes: a path with its query string. */
  to: string;
  /** Extra text that matches, weighted below the label. */
  keywords?: string[];
};

export type SearchGroup = {
  kind: SearchKind;
  label: string;
  items: SearchItem[];
};

/** Group headings, in the order they show when nothing is typed (and to
 * break ties between equally good groups). */
export const SEARCH_GROUPS: { kind: SearchKind; label: string }[] = [
  { kind: 'page', label: 'Pages' },
  { kind: 'view', label: 'Saved views' },
  { kind: 'player', label: 'Players' },
  { kind: 'series', label: 'Series' },
  { kind: 'opponent', label: 'Opponents' },
  { kind: 'report', label: 'Scouting reports' },
];

/** Top-level pages, in top-bar order. */
export const PAGE_LINKS: { path: string; label: string; keywords: string[]; adminOnly?: boolean }[] = [
  { path: '/', label: 'Stats', keywords: ['overview', 'scoreboard', 'home'] },
  { path: '/maps', label: 'Maps', keywords: ['map stats', 'win rate'] },
  { path: '/heatmap', label: 'Heatmap', keywords: ['kills', 'deaths', 'positions'] },
  { path: '/agents', label: 'Agents', keywords: ['comps', 'compositions'] },
  { path: '/players', label: 'Players', keywords: ['player stats'] },
  { path: '/series', label: 'Series', keywords: ['matches', 'games', 'results'] },
  { path: '/scouting', label: 'Scouting', keywords: ['reports', 'opponents'] },
  { path: '/roster', label: 'Roster', keywords: ['team', 'rosters', 'staff'] },
  { path: '/settings', label: 'Settings', keywords: ['preferences', 'account', 'colors'] },
  { path: '/admin', label: 'Admin', keywords: ['users', 'accounts'], adminOnly: true },
];

/** The page a path belongs to, e.g. "Maps" for "/maps". */
export function pageLabel(path: string): string {
  return PAGE_LINKS.find((p) => p.path === path)?.label ?? path;
}

/* -------------------------------------------------------------- matching */

/** Lowercased, accents stripped, whitespace collapsed. */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const isWordChar = (c: string | undefined) => !!c && /[a-z0-9]/.test(c);

/** Index where `q` occurs starting a word of `t`, or -1. */
function wordStartIndex(t: string, q: string): number {
  let i = t.indexOf(q);
  while (i >= 0) {
    if (i === 0 || !isWordChar(t[i - 1])) return i;
    i = t.indexOf(q, i + 1);
  }
  return -1;
}

/**
 * Characters of `q` in order within `t` (not necessarily adjacent), scored
 * by how tight and word-aligned they are; 0 when they don't all appear.
 */
function subsequenceScore(q: string, t: string): number {
  let ti = 0;
  let first = -1;
  let last = -1;
  let prev = -2;
  let wordStarts = 0;
  let runs = 0;
  for (const ch of q) {
    if (ch === ' ') continue;
    while (ti < t.length && t[ti] !== ch) ti++;
    if (ti >= t.length) return 0;
    if (first < 0) first = ti;
    if (ti === 0 || !isWordChar(t[ti - 1])) wordStarts++;
    if (ti === prev + 1) runs++;
    prev = ti;
    last = ti;
    ti++;
  }
  const letters = q.replace(/ /g, '').length;
  const gaps = last - first + 1 - letters;
  // Mostly-scattered matches are noise ("ae" in every other word).
  if (letters < 2 || gaps > letters * 3 + 3) return 0;
  return Math.max(1, Math.min(399, 250 + wordStarts * 25 + runs * 10 - gaps * 4 - first));
}

/** A near-miss typo of a word's start ("hevan" for "haven"), or 0. */
function typoScore(q: string, t: string): number {
  if (q.length < 4 || q.includes(' ')) return 0;
  const allowed = q.length >= 7 ? 2 : 1;
  let best = Infinity;
  for (const word of t.split(/[^a-z0-9]+/)) {
    if (word.length < q.length - 1) continue;
    best = Math.min(best, distance(q, word.slice(0, q.length)));
  }
  return best <= allowed ? 50 - best * 10 : 0;
}

/**
 * How well `query` matches `text`: 0 for no match, higher is better.
 * Exact > prefix > a word's start > anywhere > every word somewhere >
 * letters in order (subsequence) > a one-letter typo. An empty query
 * matches everything equally (1).
 */
export function matchScore(query: string, text: string): number {
  const q = normalizeText(query);
  if (!q) return 1;
  const t = normalizeText(text);
  if (!t) return 0;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 900 - Math.min(t.length - q.length, 99);
  const word = wordStartIndex(t, q);
  if (word >= 0) return 800 - Math.min(word, 99);
  const at = t.indexOf(q);
  if (at >= 0) return 600 - Math.min(at, 99);
  const tokens = q.split(' ');
  if (tokens.length > 1) {
    const scores = tokens.map((tok) => matchScore(tok, t));
    if (scores.every((s) => s >= 400)) {
      const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
      return 400 + Math.round((avg - 400) / 6);
    }
  }
  return subsequenceScore(q, t) || typoScore(q, t);
}

/** Keywords count, but a label match always wins over an equal keyword one. */
const KEYWORD_WEIGHT = 0.85;

/** An item's best score for `query` across its label and keywords. */
export function itemScore(item: SearchItem, query: string): number {
  let best = matchScore(query, item.label);
  for (const k of item.keywords ?? []) {
    best = Math.max(best, Math.floor(matchScore(query, k) * KEYWORD_WEIGHT));
  }
  return best;
}

/** How many results each group shows when nothing is typed. */
const EMPTY_QUERY_LIMITS: Record<SearchKind, number> = {
  page: Infinity,
  view: Infinity,
  series: 5,
  player: 0,
  opponent: 0,
  report: 0,
};

/**
 * The items matching `query`, grouped by kind. Within a group, best match
 * first (ties keep the given order). Groups are ordered by their best match,
 * so the top result is always the first one. An empty query shows pages,
 * saved views and the latest series in the default order.
 */
export function searchItems(items: SearchItem[], query: string, perGroup = 6): SearchGroup[] {
  const empty = normalizeText(query) === '';
  const scored = new Map<SearchKind, { item: SearchItem; score: number; index: number }[]>();
  items.forEach((item, index) => {
    const score = empty ? 1 : itemScore(item, query);
    if (score <= 0) return;
    const list = scored.get(item.kind) ?? [];
    list.push({ item, score, index });
    scored.set(item.kind, list);
  });

  const groups: (SearchGroup & { best: number; order: number })[] = [];
  SEARCH_GROUPS.forEach(({ kind, label }, order) => {
    const list = scored.get(kind);
    if (!list) return;
    list.sort((a, b) => b.score - a.score || a.index - b.index);
    const limit = empty ? EMPTY_QUERY_LIMITS[kind] : perGroup;
    const kept = list.slice(0, limit);
    if (kept.length === 0) return;
    groups.push({ kind, label, items: kept.map((s) => s.item), best: kept[0].score, order });
  });
  groups.sort((a, b) => b.best - a.best || a.order - b.order);
  return groups.map(({ kind, label, items }) => ({ kind, label, items }));
}

/** Every result in display order, for arrow-key navigation. */
export function flattenGroups(groups: SearchGroup[]): SearchItem[] {
  return groups.flatMap((g) => g.items);
}

/* -------------------------------------------------------------- the index */

export type SearchData = {
  rosters: Roster[];
  players: Player[];
  series: Series[];
  scoutingReports: ScoutingReport[];
  savedViews: SavedView[];
};

export type SearchIndexOptions = {
  isAdmin?: boolean;
  /** Query string to carry onto analytics pages (the shared filters). */
  analyticsSearch?: string;
};

const byDateDesc = (a: Series, b: Series) => b.date.localeCompare(a.date);

/** Everything the quick switcher can jump to. */
export function buildSearchItems(data: SearchData, opts: SearchIndexOptions = {}): SearchItem[] {
  const rosterName = new Map(data.rosters.map((r) => [r.id, r.name]));
  const items: SearchItem[] = [];

  for (const p of PAGE_LINKS) {
    if (p.adminOnly && !opts.isAdmin) continue;
    items.push({
      id: `page:${p.path}`,
      kind: 'page',
      label: p.label,
      to: p.path + (isAnalyticsPath(p.path) ? opts.analyticsSearch ?? '' : ''),
      keywords: p.keywords,
    });
  }

  for (const v of data.savedViews) {
    items.push({
      id: `view:${v.id}`,
      kind: 'view',
      label: v.name,
      detail: pageLabel(v.path),
      to: v.path + v.search,
    });
  }

  // Rosters in their listed order, then by name within each.
  const rosterOrder = new Map(data.rosters.map((r, i) => [r.id, i]));
  const players = [...data.players].sort(
    (a, b) =>
      (rosterOrder.get(a.rosterId) ?? Infinity) - (rosterOrder.get(b.rosterId) ?? Infinity) ||
      a.name.localeCompare(b.name)
  );
  for (const p of players) {
    const roster = rosterName.get(p.rosterId) ?? '';
    items.push({
      id: `player:${p.id}`,
      kind: 'player',
      label: p.name,
      detail: [roster, p.isMainRoster ? '' : 'Sub'].filter(Boolean).join(' · '),
      to: `/players?roster=${encodeURIComponent(p.rosterId)}&player=${encodeURIComponent(p.id)}`,
      keywords: roster ? [roster] : [],
    });
  }

  const series = [...data.series].sort(byDateDesc);
  for (const s of series) {
    const roster = rosterName.get(s.rosterId) ?? '';
    items.push({
      id: `series:${s.id}`,
      kind: 'series',
      label: `vs. ${s.opponent} · ${s.date}`,
      detail: [roster, s.format].filter(Boolean).join(' · '),
      to: `/series/${encodeURIComponent(s.id)}`,
      keywords: [s.opponent, roster].filter(Boolean),
    });
  }

  // One entry per opponent (case-insensitive), opening the latest series.
  const opponents = new Map<string, Series[]>();
  for (const s of series) {
    const key = normalizeText(s.opponent);
    if (!key) continue;
    opponents.set(key, [...(opponents.get(key) ?? []), s]);
  }
  for (const [key, list] of opponents) {
    const latest = list[0];
    items.push({
      id: `opponent:${key}`,
      kind: 'opponent',
      label: latest.opponent.trim(),
      detail: `${list.length} series · last ${latest.date}`,
      to: `/series/${encodeURIComponent(latest.id)}`,
    });
  }

  const reports = [...data.scoutingReports].sort((a, b) =>
    (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
  );
  for (const r of reports) {
    const roster = r.rosterId ? rosterName.get(r.rosterId) ?? '' : '';
    items.push({
      id: `report:${r.id}`,
      kind: 'report',
      label: r.teamName,
      detail: [r.note, r.createdAt].filter(Boolean).join(' · '),
      to: `/scouting/${encodeURIComponent(r.id)}`,
      keywords: [r.note ?? '', roster].filter(Boolean),
    });
  }

  return items;
}
