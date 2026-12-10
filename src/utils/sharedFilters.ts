/**
 * Filters the analytics pages (Stats, Maps, Heatmap, Agents, Players) share,
 * so a view filtered on one carries to the next through the top bar. Only
 * keys that mean the same thing everywhere are listed: `player` is left out
 * because it's a filter on Stats, the player being viewed on Players, and a
 * tracker.gg name on Heatmap.
 */
export const SHARED_FILTER_KEYS = ['roster', 'map', 'series', 'start', 'end', 'agents'] as const;
export type SharedFilterKey = (typeof SHARED_FILTER_KEYS)[number];

export const ANALYTICS_PATHS = ['/', '/maps', '/heatmap', '/agents', '/players'] as const;

export function isAnalyticsPath(pathname: string): boolean {
  return (ANALYTICS_PATHS as readonly string[]).includes(pathname);
}

/** The shared filters' raw URL values as a query string ('' if none). */
export function sharedFiltersQuery(values: Record<SharedFilterKey, string | null>): string {
  const out = new URLSearchParams();
  for (const key of SHARED_FILTER_KEYS) {
    const v = values[key];
    if (v !== null && v !== '') out.set(key, v);
  }
  const s = out.toString();
  return s ? `?${s}` : '';
}
