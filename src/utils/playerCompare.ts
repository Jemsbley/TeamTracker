import type { Game, ValorantMap } from '../types';
import type { PlayerAggregate, PlayerStats } from './playerStats';

/** One stat the comparison can show: the same shape as the Players table's columns. */
export type CompareStatDef = {
  key: keyof PlayerAggregate;
  label: string;
  render: (v: number) => string;
  /** Lower values are better (first deaths, FB traded%…). */
  bestIsLow?: boolean;
  tooltip?: string;
};

/** Which side of a comparison is better; null when it can't be compared. */
export type Better = 'left' | 'right' | 'tie' | null;

export type CompareRow = {
  key: keyof PlayerAggregate;
  label: string;
  tooltip?: string;
  /** Raw values; NaN when a side has no value (no games, no trade data…). */
  left: number;
  right: number;
  leftText: string;
  rightText: string;
  better: Better;
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * The better of two values: the higher one, or the lower one when
 * `lowerIsBetter`. Null when either is missing or not a finite number.
 */
export function betterSide(
  left: number | null | undefined,
  right: number | null | undefined,
  lowerIsBetter = false
): Better {
  if (!isNum(left) || !isNum(right)) return null;
  if (left === right) return 'tie';
  return (lowerIsBetter ? left < right : left > right) ? 'left' : 'right';
}

/** A numeric stat from an aggregate; NaN when the side has no games. */
function valueOf(agg: PlayerAggregate | null | undefined, key: keyof PlayerAggregate): number {
  if (!agg || agg.selections === 0) return NaN;
  const v = agg[key];
  return isNum(v) ? v : NaN;
}

/**
 * One row per stat in `columns` (in that order), minus any in `hidden`, with
 * each side's value and which side is better. Values that read the same once
 * formatted count as a tie, so the highlight never picks between two equal
 * looking numbers. A side with no games has no values and wins nothing.
 */
export function buildCompareRows(
  columns: readonly CompareStatDef[],
  left: PlayerAggregate | null | undefined,
  right: PlayerAggregate | null | undefined,
  hidden: ReadonlySet<string> = new Set()
): CompareRow[] {
  return columns
    .filter((c) => !hidden.has(c.key))
    .map((c) => {
      const l = valueOf(left, c.key);
      const r = valueOf(right, c.key);
      const leftText = c.render(l);
      const rightText = c.render(r);
      let better = betterSide(l, r, c.bestIsLow);
      if ((better === 'left' || better === 'right') && leftText === rightText) better = 'tie';
      return {
        key: c.key,
        label: c.label,
        tooltip: c.tooltip,
        left: l,
        right: r,
        leftText,
        rightText,
        better,
      };
    });
}

/** How many compared stats each side wins, and how many are even. */
export function compareTally(rows: readonly CompareRow[]): { left: number; right: number; tie: number } {
  const out = { left: 0, right: 0, tie: 0 };
  for (const r of rows) if (r.better) out[r.better]++;
  return out;
}

/** A player's most-played agents (most maps first, then by name). */
export function mostPlayedAgents(
  stats: PlayerStats | null | undefined,
  limit = 3
): { agent: string; selections: number }[] {
  if (!stats) return [];
  return [...stats.byAgent]
    .sort((a, b) => b.selections - a.selections || a.agent.localeCompare(b.agent))
    .slice(0, limit)
    .map(({ agent, selections }) => ({ agent, selections }));
}

/** Distinct series in which `playerId` played at least one map (on `map`, if given). */
export function seriesPlayed(games: readonly Game[], playerId: string, map: ValorantMap | '' = ''): number {
  const ids = new Set<string>();
  for (const g of games) {
    if (map && g.map !== map) continue;
    if (g.stats.some((s) => s.playerId === playerId)) ids.add(g.seriesId);
  }
  return ids.size;
}

/**
 * The Players page's game scope: games in the given series (one series, when
 * `seriesFilter` is set) dated within [start, end]. Both sides of a
 * comparison go through this so they always agree on everything but the
 * piece being compared.
 */
export function scopeGames(
  games: readonly Game[],
  seriesIds: ReadonlySet<string>,
  seriesFilter: string,
  start: string | null,
  end: string | null
): Game[] {
  return games.filter((g) => {
    if (!seriesIds.has(g.seriesId)) return false;
    if (seriesFilter && g.seriesId !== seriesFilter) return false;
    if (start && g.date < start) return false;
    if (end && g.date > end) return false;
    return true;
  });
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTHS_SHORT[m - 1]} ${d}, ${y}`;
}

/** "Oct 1, 2026 – Nov 15, 2026", "From Oct 1, 2026", "Until …" or "All dates". */
export function periodLabel(start: string | null, end: string | null): string {
  if (start && end) return `${shortDate(start)} – ${shortDate(end)}`;
  if (start) return `From ${shortDate(start)}`;
  if (end) return `Until ${shortDate(end)}`;
  return 'All dates';
}
