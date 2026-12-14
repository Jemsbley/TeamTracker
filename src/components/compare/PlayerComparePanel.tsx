import type { ReactNode } from 'react';
import AgentIcon from '../AgentIcon';
import { compareTally, type CompareRow } from '../../utils/playerCompare';

export type CompareSideInfo = {
  /** Player name. */
  title: string;
  /** The period this side covers, e.g. "All dates". */
  subtitle: string;
  maps: number;
  series: number;
  agents: { agent: string; selections: number }[];
  /** Shown in place of the name, e.g. a dropdown to swap who's compared. */
  titleControl?: ReactNode;
  /** Shown in place of the period, e.g. a date range picker. */
  subtitleControl?: ReactNode;
};

/**
 * Two sides of a player comparison: who/when each side is, how much they
 * played, their most-played agents, then one row per stat with the better
 * value highlighted. Three narrow columns (value · stat · value), so it fits
 * a phone without scrolling.
 */
export default function PlayerComparePanel({
  left,
  right,
  rows,
}: {
  left: CompareSideInfo;
  right: CompareSideInfo;
  rows: CompareRow[];
}) {
  const tally = compareTally(rows);
  const leftName = `${left.title} · ${left.subtitle}`;
  const rightName = `${right.title} · ${right.subtitle}`;
  return (
    <section className="card space-y-4" aria-label="Player comparison">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 sm:gap-4">
        <SideHeader side={left} />
        <div className="self-center text-xs font-bold uppercase tracking-wider text-valorant-muted">
          vs
        </div>
        <SideHeader side={right} />
      </div>

      <table className="w-full table-fixed text-sm">
        <colgroup>
          <col />
          <col className="w-20 sm:w-28" />
          <col />
        </colgroup>
        <thead className="sr-only">
          <tr>
            <th scope="col">{leftName}</th>
            <th scope="col">Stat</th>
            <th scope="col">{rightName}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-white/5">
              <ValueCell text={r.leftText} best={r.better === 'left'} align="right" />
              <th
                scope="row"
                title={r.tooltip}
                className="px-1 py-1.5 text-center text-[11px] font-bold uppercase tracking-wider text-white whitespace-nowrap"
              >
                {r.label}
              </th>
              <ValueCell text={r.rightText} best={r.better === 'right'} align="left" />
            </tr>
          ))}
        </tbody>
        {rows.length > 0 && (
          <tfoot className="border-t border-white/10 text-xs text-valorant-muted">
            <tr>
              <td className="px-2 pt-2 text-right">{tally.left} better</td>
              <td className="px-1 pt-2 text-center">{tally.tie} even</td>
              <td className="px-2 pt-2 text-left">{tally.right} better</td>
            </tr>
          </tfoot>
        )}
      </table>
    </section>
  );
}

function SideHeader({ side }: { side: CompareSideInfo }) {
  return (
    <div className="min-w-0 space-y-2 text-center">
      <div className="min-w-0">
        {side.titleControl ?? (
          <div className="truncate text-xl sm:text-2xl font-bold text-white" title={side.title}>
            {side.title}
          </div>
        )}
        {side.subtitleControl ?? (
          <div className="truncate text-xs text-valorant-muted" title={side.subtitle}>
            {side.subtitle}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
        <div className="stat-box !px-1.5 !py-1.5">
          <div className="stat-box-label">Maps</div>
          <div className="stat-box-value !text-base">{side.maps}</div>
        </div>
        <div className="stat-box !px-1.5 !py-1.5">
          <div className="stat-box-label">Series</div>
          <div className="stat-box-value !text-base">{side.series}</div>
        </div>
      </div>
      {side.agents.length > 0 ? (
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          {side.agents.map((a) => (
            <span
              key={a.agent}
              className="inline-flex items-center gap-1 text-xs tabular-nums text-valorant-muted"
              title={`${a.agent} · ${a.selections} ${a.selections === 1 ? 'map' : 'maps'}`}
            >
              <AgentIcon agent={a.agent} size={18} />
              {a.selections}
            </span>
          ))}
        </div>
      ) : (
        <div className="text-xs text-valorant-muted">No games</div>
      )}
    </div>
  );
}

function ValueCell({ text, best, align }: { text: string; best: boolean; align: 'left' | 'right' }) {
  return (
    <td
      className={`px-2 py-1.5 tabular-nums whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'} ${
        best ? 'text-valorant-best font-semibold' : 'text-valorant-accent/80'
      }`}
    >
      {text}
    </td>
  );
}
