import { useEffect, useMemo } from 'react';
import { Link, type To } from 'react-router-dom';
import { parseAsString, parseAsStringEnum, useQueryState } from 'nuqs';
import AbilityUsageStrip from '../components/AbilityUsageStrip';
import AgentIcon from '../components/AgentIcon';
import { useTableCrosshair } from '../components/useTableCrosshair';
import DateRangePicker from '../components/DateRangePicker';
import GettingStarted from '../components/GettingStarted';
import MapPicker from '../components/MapPicker';
import PlayerComparePanel from '../components/compare/PlayerComparePanel';
import Segmented from '../components/Segmented';
import { useHiddenStats, useMapPool, usePoolGames } from '../settingsStore';
import PageHeader from '../components/PageHeader';
import { MAPS, MAP_COLORS } from '../constants';
import { useStore } from '../store';
import { defaultRosterId } from '../utils/rosters';
import { computePlayerStats, type PlayerAggregate } from '../utils/playerStats';
import {
  buildCompareRows,
  mostPlayedAgents,
  periodLabel,
  scopeGames,
  seriesPlayed,
} from '../utils/playerCompare';
import { fmt, fmtPct, fmtSigned } from '../utils/stats';
import { TRADE_STAT_INFO } from '../utils/trades';
import type { ValorantMap } from '../types';

const STAT_COLUMNS: {
  key: keyof PlayerAggregate;
  label: string;
  render: (v: number) => string;
  bestIsLow?: boolean;
  tooltip?: string;
}[] = [
  { key: 'vlrRating', label: 'VLR', render: (v) => fmt(v, 2), tooltip: 'Average VLR rating (estimate of vlr.gg’s Rating 2.0) per map. Tracker.gg imports only' },
  { key: 'acs', label: 'ACS', render: (v) => fmt(v, 0), tooltip: 'Average combat score per map' },
  { key: 'kdr', label: 'KDR', render: (v) => fmt(v, 2), tooltip: 'Total kills ÷ total deaths' },
  { key: 'assists', label: 'A', render: (v) => fmt(v, 1), tooltip: 'Average assists per map' },
  { key: 'damageDelta', label: 'DDΔ', render: (v) => fmtSigned(v, 0), tooltip: 'Damage delta: damage dealt minus damage taken, per round' },
  { key: 'adr', label: 'ADR', render: (v) => fmt(v, 0), tooltip: 'Average damage per round' },
  { key: 'hsPercent', label: 'HS%', render: (v) => fmtPct(v, 1), tooltip: 'Headshot %: share of hits that landed on the head' },
  { key: 'kastPercent', label: 'KAST%', render: (v) => fmtPct(v, 1), tooltip: 'Rounds with a kill, assist, survival or trade ÷ rounds played' },
  { key: 'firstKills', label: 'FK', render: (v) => fmt(v, 1), tooltip: 'Average first kills (the round’s opening kill) per map' },
  { key: 'firstDeaths', label: 'FD', render: (v) => fmt(v, 1), bestIsLow: true, tooltip: 'Average first deaths (the round’s first player to die) per map' },
  { key: 'multikills', label: 'MK', render: (v) => fmt(v, 1), tooltip: 'Average multikills (rounds with 3+ kills) per map' },
  { key: 'firstBloodPercent', label: 'FB%', render: (v) => fmtPct(v, 1), tooltip: 'Rounds where this player got the first kill ÷ rounds played' },
  { key: 'firstDeathPercent', label: 'FD%', render: (v) => fmtPct(v, 1), bestIsLow: true, tooltip: 'Rounds where this player died first ÷ rounds played' },
  { key: 'clutchPercent', label: 'CL%', render: (v) => fmtPct(v, 1), tooltip: 'Clutch win %: clutches won ÷ clutches played (rounds marked as clutches)' },
  ...(
    [
      ['fdTradedPct', TRADE_STAT_INFO.fdTraded],
      ['fbTradedPct', TRADE_STAT_INFO.fbTraded],
      ['deathTradePct', TRADE_STAT_INFO.deathTrade],
      ['killTradePct', TRADE_STAT_INFO.killTrade],
    ] as const
  ).map(([key, info]) => ({
    key,
    label: info.short,
    render: (v: number) => fmtPct(v, 0),
    bestIsLow: info.lowerIsBetter,
    tooltip: `${info.label}: ${info.tooltip} (tracker.gg imports only)`,
  })),
];

type CompareMode = 'player' | 'period';
const COMPARE_OPTIONS: { key: CompareMode | 'off'; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'player', label: 'vs Player' },
  { key: 'period', label: 'vs Period' },
];

type SortKey = 'agent' | 'selections' | keyof PlayerAggregate | 'bestMap';
type SortDir = 'asc' | 'desc';

export default function PlayersPage() {
  const rosters = useStore((s) => s.rosters);
  const players = useStore((s) => s.players);
  const games = usePoolGames();
  const mapPool = useMapPool();
  const series = useStore((s) => s.series);

  const [rosterId, setRosterId] = useQueryState(
    'roster',
    parseAsString.withDefault('')
  );
  const [playerId, setPlayerId] = useQueryState(
    'player',
    parseAsString.withDefault('')
  );
  const [mapFilter, setMapFilter] = useQueryState(
    'map',
    parseAsStringEnum<ValorantMap>([...MAPS])
  );
  const [seriesFilter, setSeriesFilter] = useQueryState(
    'series',
    parseAsString.withDefault('')
  );
  const [startDate, setStartDate] = useQueryState('start', parseAsString);
  const [endDate, setEndDate] = useQueryState('end', parseAsString);
  // Compare mode: the left side is the page as filtered; the right side is
  // another player (same filters) or this player over another date range.
  const [compareMode, setCompareMode] = useQueryState(
    'cmp',
    parseAsStringEnum<CompareMode>(['player', 'period'])
  );
  const [comparePlayerId, setComparePlayerId] = useQueryState('cmpPlayer', parseAsString);
  const [compareStart, setCompareStart] = useQueryState('cmpStart', parseAsString);
  const [compareEnd, setCompareEnd] = useQueryState('cmpEnd', parseAsString);

  // Roster and player are what's being viewed, not filters, so they stay put.
  const hasActiveFilters =
    mapFilter !== null ||
    seriesFilter !== '' ||
    startDate !== null ||
    endDate !== null;

  const resetFilters = () => {
    setMapFilter(null);
    setSeriesFilter('');
    setStartDate(null);
    setEndDate(null);
  };

  // Keep roster valid, defaulting to the primary roster.
  useEffect(() => {
    if (!rosters.find((r) => r.id === rosterId)) {
      setRosterId(defaultRosterId(rosters));
    }
  }, [rosters, rosterId]);

  const rosterPlayers = useMemo(
    () => players.filter((p) => p.rosterId === rosterId),
    [players, rosterId]
  );

  // Keep player valid for current roster (prefer first main, then any)
  useEffect(() => {
    if (rosterPlayers.length === 0) {
      if (playerId) setPlayerId('');
      return;
    }
    if (!rosterPlayers.find((p) => p.id === playerId)) {
      const main = rosterPlayers.find((p) => p.isMainRoster);
      setPlayerId(main?.id ?? rosterPlayers[0].id);
    }
  }, [rosterPlayers, playerId]);

  // Series for the current roster, used both for the dropdown and for scoping.
  const rosterSeries = useMemo(
    () => series.filter((s) => s.rosterId === rosterId),
    [series, rosterId]
  );

  const rosterSeriesIds = useMemo(
    () => new Set(rosterSeries.map((s) => s.id)),
    [rosterSeries]
  );

  const rosterGames = useMemo(
    () => scopeGames(games, rosterSeriesIds, seriesFilter, startDate, endDate),
    [games, rosterSeriesIds, seriesFilter, startDate, endDate]
  );

  const stats = useMemo(() => {
    if (!playerId) return null;
    return computePlayerStats(rosterGames, playerId, mapFilter ?? '');
  }, [rosterGames, playerId, mapFilter]);

  const hiddenStats = useHiddenStats();
  const [sortKey, setSortKey] = useQueryState(
    'sort',
    parseAsString.withDefault('selections')
  );
  // A link sorted by a stat that's hidden in settings sorts by GP instead.
  const sortKeyTyped = (hiddenStats.has(sortKey) ? 'selections' : sortKey) as SortKey;
  const [sortDir, setSortDir] = useQueryState(
    'dir',
    parseAsStringEnum<SortDir>(['asc', 'desc']).withDefault('desc')
  );
  const handleSort = (k: SortKey) => {
    if (sortKeyTyped === k) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(k);
      setSortDir(k === 'agent' ? 'asc' : 'desc');
    }
  };

  const sortedAgents = useMemo(() => {
    if (!stats) return [];
    const arr = [...stats.byAgent];
    arr.sort((a, b) => {
      let cmp: number;
      if (sortKeyTyped === 'agent') {
        cmp = a.agent.localeCompare(b.agent);
      } else if (sortKeyTyped === 'bestMap') {
        const av = a.bestMap?.avgAcs;
        const bv = b.bestMap?.avgAcs;
        if (av === undefined && bv === undefined) cmp = 0;
        else if (av === undefined) cmp = 1;
        else if (bv === undefined) cmp = -1;
        else cmp = av - bv;
      } else {
        // Missing values (no VLR rating on hand-entered games) sort low.
        const num = (v: unknown) =>
          typeof v === 'number' && isFinite(v) ? v : -Infinity;
        const av = num(a[sortKeyTyped]);
        const bv = num(b[sortKeyTyped]);
        cmp = av === bv ? 0 : av < bv ? -1 : 1;
      }
      if (cmp === 0) cmp = a.agent.localeCompare(b.agent);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [stats, sortKeyTyped, sortDir]);

  // Best per stat column across the per-agent rows (for gold highlighting).
  const bestByCol = useMemo(() => {
    const out: Partial<Record<keyof PlayerAggregate, number>> = {};
    if (!stats) return out;
    for (const col of STAT_COLUMNS) {
      let best: number | undefined;
      for (const row of stats.byAgent) {
        const v = row[col.key];
        if (typeof v !== 'number' || !isFinite(v)) continue;
        if (best === undefined) best = v;
        else if (col.bestIsLow ? v < best : v > best) best = v;
      }
      if (best !== undefined) out[col.key] = best;
    }
    return out;
  }, [stats]);

  const crosshair = useTableCrosshair();
  // Which stats show is set in Settings → Appearance and Layout; GP, Best
  // Map and abilities always show.
  const show = (key: string) => !hiddenStats.has(key);
  const visibleStatColumns = STAT_COLUMNS.filter((c) => show(c.key as string));

  const selectedPlayer = rosterPlayers.find((p) => p.id === playerId);

  // The other player only counts while they're on this roster and aren't
  // the player already on the left.
  const comparePlayer =
    compareMode === 'player' && comparePlayerId !== playerId
      ? rosterPlayers.find((p) => p.id === comparePlayerId)
      : undefined;
  const compareOptions = rosterPlayers.filter((p) => p.id !== playerId);

  const changeCompareMode = (next: CompareMode | 'off') => {
    if (next === 'off') {
      setCompareMode(null);
      setComparePlayerId(null);
      setCompareStart(null);
      setCompareEnd(null);
    } else if (next === 'player') {
      setCompareMode('player');
      setCompareStart(null);
      setCompareEnd(null);
      // Start on someone, so the comparison shows right away.
      if (!comparePlayer) {
        const first = compareOptions.find((p) => p.isMainRoster) ?? compareOptions[0];
        setComparePlayerId(first?.id ?? null);
      }
    } else {
      setCompareMode('period');
      setComparePlayerId(null);
    }
  };

  const rightGames = useMemo(
    () =>
      compareMode === 'period'
        ? scopeGames(games, rosterSeriesIds, seriesFilter, compareStart, compareEnd)
        : rosterGames,
    [compareMode, games, rosterSeriesIds, seriesFilter, compareStart, compareEnd, rosterGames]
  );
  const rightPlayerId =
    compareMode === 'period' ? playerId : compareMode === 'player' ? comparePlayer?.id ?? '' : '';
  const rightStats = useMemo(() => {
    if (!rightPlayerId) return null;
    return computePlayerStats(rightGames, rightPlayerId, mapFilter ?? '');
  }, [rightGames, rightPlayerId, mapFilter]);

  // What picks the right side, shown in its place in the comparison: the
  // other player's name is a dropdown (vs player), or the period is a date
  // range picker (vs period).
  const comparePlayerSelect = (
    <span className="relative inline-flex max-w-full items-center justify-center">
      <select
        aria-label="Compare with"
        className="max-w-full cursor-pointer appearance-none truncate rounded-md border-2 border-valorant-red bg-transparent pl-2 pr-7 text-center text-xl sm:text-2xl font-bold text-white hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-valorant-red/50"
        value={comparePlayer?.id ?? ''}
        onChange={(e) => setComparePlayerId(e.target.value || null)}
        disabled={compareOptions.length === 0}
      >
        {!comparePlayer && (
          <option value="" className="bg-valorant-panel text-base">
            {compareOptions.length === 0 ? 'No other players' : 'Pick a player'}
          </option>
        )}
        {compareOptions.map((p) => (
          <option key={p.id} value={p.id} className="bg-valorant-panel text-base">
            {p.name}
            {p.isMainRoster ? '' : ' (sub)'}
          </option>
        ))}
      </select>
      <span aria-hidden="true" className="pointer-events-none absolute right-2 text-sm text-valorant-muted">
        ▾
      </span>
    </span>
  );
  const comparePeriodPicker = (
    <DateRangePicker
      start={compareStart}
      end={compareEnd}
      onChange={(s, e) => {
        setCompareStart(s);
        setCompareEnd(e);
      }}
      ariaLabel="Compare period"
      buttonClassName="mx-auto inline-flex max-w-full items-center gap-1 truncate rounded border-2 border-valorant-red px-1.5 text-xs text-valorant-accent hover:bg-white/5"
    />
  );

  const compareRows = useMemo(
    () =>
      stats && rightStats
        ? buildCompareRows(STAT_COLUMNS, stats.total, rightStats.total, hiddenStats)
        : [],
    [stats, rightStats, hiddenStats]
  );

  /** Stats page (Overall tab) for the maps this player played, optionally
   * narrowed to one agent and/or map. Carries this page's series and date
   * filters (and map filter, unless a map is given) so it shows the same games. */
  const statsLink = (opts: { agent?: string; map?: ValorantMap }) => ({
    pathname: '/',
    search: new URLSearchParams({
      tab: 'overall',
      roster: rosterId,
      player: playerId,
      ...(opts.agent && { agents: opts.agent }),
      ...((opts.map ?? mapFilter) && { map: (opts.map ?? mapFilter) as string }),
      ...(seriesFilter && { series: seriesFilter }),
      ...(startDate && { start: startDate }),
      ...(endDate && { end: endDate }),
    }).toString(),
  });

  if (rosters.length === 0 || series.length === 0) {
    return <GettingStarted hasRoster={rosters.length > 0} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Players"
        titleGrow={false}
        description="Per-player breakdown by agent"
      >
      <div data-grow className="flex flex-wrap gap-3 items-end">
        <div>
          <label className="label">Roster</label>
          <select
            className="input"
            value={rosterId}
            onChange={(e) => {
              setRosterId(e.target.value);
              setSeriesFilter('');
              setComparePlayerId(null);
            }}
          >
            {rosters.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Player</label>
          <select
            className="input"
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value)}
            disabled={rosterPlayers.length === 0}
          >
            {rosterPlayers.length === 0 ? (
              <option value="">No players in this roster</option>
            ) : (
              <>
                <optgroup label="Main">
                  {rosterPlayers
                    .filter((p) => p.isMainRoster)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Substitutes">
                  {rosterPlayers
                    .filter((p) => !p.isMainRoster)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
              </>
            )}
          </select>
        </div>
        <div>
          <label className="label">Map</label>
          <MapPicker
            value={mapFilter ?? ''}
            onChange={(v) => setMapFilter(v || null)}
            includeEmpty
            emptyLabel="All maps"
            maps={mapPool}
          />
        </div>
        <div>
          <label className="label">Date range</label>
          <DateRangePicker
            start={startDate}
            end={endDate}
            onChange={(s, e) => {
              setStartDate(s);
              setEndDate(e);
            }}
          />
        </div>
        <div>
          <label className="label">Series</label>
          <select
            className="input"
            value={seriesFilter}
            onChange={(e) => setSeriesFilter(e.target.value)}
          >
            <option value="">All series</option>
            {[...rosterSeries]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.date} · vs. {s.opponent}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className="label">Compare</label>
          <div className="h-[38px] flex items-center">
            <Segmented
              value={compareMode ?? 'off'}
              options={COMPARE_OPTIONS}
              onChange={changeCompareMode}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={resetFilters}
          disabled={!hasActiveFilters}
          className="ml-auto text-sm text-valorant-muted hover:text-white disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Reset filters
        </button>
      </div>
      </PageHeader>

      {compareMode && stats && selectedPlayer && (
        rightStats ? (
          <PlayerComparePanel
            left={{
              title: selectedPlayer.name,
              subtitle: periodLabel(startDate, endDate),
              maps: stats.total.selections,
              series: seriesPlayed(rosterGames, playerId, mapFilter ?? ''),
              agents: mostPlayedAgents(stats),
            }}
            right={{
              title: compareMode === 'player' ? comparePlayer?.name ?? '' : selectedPlayer.name,
              subtitle:
                compareMode === 'period'
                  ? periodLabel(compareStart, compareEnd)
                  : periodLabel(startDate, endDate),
              maps: rightStats.total.selections,
              series: seriesPlayed(rightGames, rightPlayerId, mapFilter ?? ''),
              agents: mostPlayedAgents(rightStats),
              titleControl: compareMode === 'player' ? comparePlayerSelect : undefined,
              subtitleControl: compareMode === 'period' ? comparePeriodPicker : undefined,
            }}
            rows={compareRows}
          />
        ) : (
          <div className="card space-y-2 text-center text-valorant-muted">
            <p>Pick a player to compare {selectedPlayer.name} with:</p>
            {comparePlayerSelect}
          </div>
        )
      )}

      {!stats || !selectedPlayer ? (
        <div className="card text-center text-valorant-muted space-y-3">
          <p>Pick a roster and a player to see their stats.</p>
          <Link className="btn-primary" to="/roster">
            Manage rosters
          </Link>
        </div>
      ) : stats.total.selections === 0 ? (
        <div className="card text-center text-valorant-muted">
          No stats yet for {selectedPlayer.name}
          {mapFilter ? ` on ${mapFilter}` : ''}.
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          {crosshair.style}
          <table
            onMouseOver={crosshair.tableProps.onMouseOver}
            onMouseLeave={crosshair.tableProps.onMouseLeave}
            className={`${crosshair.tableProps.className} w-full [&_td]:text-[13px] [&_th]:text-[11px] [&_td]:px-1 [&_th]:px-1 [&_th]:tracking-normal [&_td:first-child]:pl-3 [&_th:first-child]:pl-3 [&_td+td]:border-l [&_th+th]:border-l [&_td]:border-white/5 [&_th]:border-white/5`}
          >
            <thead className="bg-valorant-panel2/40">
              <tr>
                <SortHeader
                  label="Agent"
                  k="agent"
                  align="left"
                  active={sortKeyTyped}
                  dir={sortDir}
                  onClick={handleSort}
                />
                {show('selections') && (
                <SortHeader
                  label="GP"
                  title="Games played on this agent"
                  k="selections"
                  active={sortKeyTyped}
                  dir={sortDir}
                  onClick={handleSort}
                />
                )}
                {visibleStatColumns.map((c) => (
                  <SortHeader
                    key={c.key as string}
                    label={c.label}
                    title={c.tooltip}
                    k={c.key}
                    active={sortKeyTyped}
                    dir={sortDir}
                    onClick={handleSort}
                  />
                ))}
                {show('bestMap') && (
                <SortHeader
                  label="Best Map"
                  title="The map where this player has their highest average ACS on this agent"
                  k="bestMap"
                  align="left"
                  active={sortKeyTyped}
                  dir={sortDir}
                  onClick={handleSort}
                />
                )}
                {show('abilities') && (
                <th
                  className="table-head"
                  title="Ability usage: C / Q / E casts per round · X (ultimate) casts per map. Hover an icon for exact counts"
                >
                  Abil
                </th>
                )}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-white/10 bg-valorant-accent/10">
                <td className="table-cell font-semibold">All</td>
                {show('selections') && (
                <td className="table-cell text-right text-valorant-muted font-semibold">
                  —
                </td>
                )}
                {visibleStatColumns.map((c) => (
                  <td
                    key={c.key as string}
                    className="table-cell text-right tabular-nums font-semibold"
                  >
                    {c.render(stats.total[c.key] as number)}
                  </td>
                ))}
                {show('bestMap') && (
                <td className="table-cell">
                  <BestMapCell
                    bestMap={stats.total.bestMap}
                    to={stats.total.bestMap && statsLink({ map: stats.total.bestMap.map })}
                    linkTitle={
                      stats.total.bestMap &&
                      `Open team stats filtered to maps where ${selectedPlayer?.name} played ${stats.total.bestMap.map}`
                    }
                  />
                </td>
                )}
                {show('abilities') && <td className="table-cell text-valorant-muted text-xs">—</td>}
                <td className="!border-l-0" />
              </tr>
              {sortedAgents.map((row) => (
                <tr key={row.agent} className="border-t border-white/5">
                  <td className="table-cell">
                    <Link
                      to={statsLink({ agent: row.agent })}
                      className="flex items-center gap-2 hover:text-valorant-red"
                      title={`Open team stats filtered to maps where ${selectedPlayer?.name} played ${row.agent}`}
                    >
                      <AgentIcon agent={row.agent} size={20} />
                      <span className="font-medium">{row.agent}</span>
                    </Link>
                  </td>
                  {show('selections') && (
                  <td className="table-cell text-right tabular-nums">
                    {row.selections}
                  </td>
                  )}
                  {visibleStatColumns.map((c) => {
                    const v = row[c.key] as number;
                    const best = bestByCol[c.key];
                    const isBest =
                      best !== undefined &&
                      typeof v === 'number' &&
                      v === best;
                    return (
                      <td
                        key={c.key as string}
                        className={`table-cell text-right tabular-nums ${
                          isBest ? 'text-valorant-best' : ''
                        }`}
                      >
                        {c.render(v)}
                      </td>
                    );
                  })}
                  {show('bestMap') && (
                  <td className="table-cell">
                    <BestMapCell
                      bestMap={row.bestMap}
                      to={row.bestMap && statsLink({ agent: row.agent, map: row.bestMap.map })}
                      linkTitle={
                        row.bestMap &&
                        `Open team stats filtered to maps where ${selectedPlayer?.name} played ${row.agent} on ${row.bestMap.map}`
                      }
                    />
                  </td>
                  )}
                  {show('abilities') && (
                  <td className="table-cell">
                    {row.abilities ? (
                      <AbilityUsageStrip agent={row.agent} usage={row.abilities} size={14} grid />
                    ) : (
                      <span className="text-valorant-muted text-xs">—</span>
                    )}
                  </td>
                  )}
                  <td className="!border-l-0" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SortHeader({
  label,
  title,
  k,
  align,
  active,
  dir,
  onClick,
}: {
  label: string;
  title?: string;
  k: SortKey;
  align?: 'left' | 'right';
  active: SortKey;
  dir: SortDir;
  onClick: (k: SortKey) => void;
}) {
  const isActive = active === k;
  const arrow = isActive ? (dir === 'asc' ? '▲' : '▼') : '';
  const alignment = align === 'left' ? '' : 'text-right';
  return (
    <th className={`table-head ${alignment}`} title={title}>
      <button
        type="button"
        onClick={() => onClick(k)}
        className={`inline-flex items-center gap-1 ${
          align === 'left' ? '' : 'flex-row-reverse'
        } ${isActive ? 'text-valorant-accent' : 'hover:text-valorant-accent'}`}
      >
        <span>{label}</span>
        {arrow && <span className="text-xs">{arrow}</span>}
      </button>
    </th>
  );
}

function BestMapCell({
  bestMap,
  to,
  linkTitle,
}: {
  bestMap: PlayerAggregate['bestMap'];
  /** Stats page link for this map (see statsLink). */
  to: To | null;
  linkTitle: string | null;
}) {
  const hiddenStats = useHiddenStats();
  const showVlr = !hiddenStats.has('vlrRating');
  const showAcs = !hiddenStats.has('acs');
  if (!bestMap || !to) return <span className="text-valorant-muted text-xs">—</span>;
  return (
    <Link
      to={to}
      className="flex items-center gap-2 hover:brightness-125"
      title={`${linkTitle} · ${showVlr && isFinite(bestMap.avgVlr) ? `${bestMap.avgVlr.toFixed(2)} avg VLR · ` : ''}${showAcs ? `${bestMap.avgAcs.toFixed(0)} avg ACS ` : ''}over ${bestMap.games} ${bestMap.games === 1 ? 'game' : 'games'}`}
    >
      <div className="text-sm">
        <div className="font-medium" style={{ color: MAP_COLORS[bestMap.map] }}>
          {bestMap.map}
        </div>
        <div className="text-xs text-valorant-muted tabular-nums">
          {showVlr && isFinite(bestMap.avgVlr) && (
            <>
              {bestMap.avgVlr.toFixed(2)} VLR{showAcs && ' · '}
            </>
          )}
          {showAcs && <>{bestMap.avgAcs.toFixed(0)} ACS</>}
        </div>
      </div>
    </Link>
  );
}
