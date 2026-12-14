import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  parseAsArrayOf,
  parseAsString,
  parseAsStringEnum,
  useQueryState,
} from 'nuqs';
import AgentIcon from '../components/AgentIcon';
import { useTableCrosshair } from '../components/useTableCrosshair';
import DateRangePicker from '../components/DateRangePicker';
import GettingStarted from '../components/GettingStarted';
import MapIcon from '../components/MapIcon';
import MultiAgentPicker from '../components/MultiAgentPicker';
import PageHeader from '../components/PageHeader';
import { useStore } from '../store';
import { ALL_ROSTERS, resolveRosterFilter } from '../utils/rosters';
import { useHiddenStats, useMapPool, usePoolGames } from '../settingsStore';
import { computeMapAggregates, type MapAggregate } from '../utils/mapStats';
import { pct } from '../utils/rounds';
import { TRADE_STAT_INFO } from '../utils/trades';

type SortKey =
  | 'map'
  | 'plays'
  | 'winrate'
  | 'pickRate'
  | 'banRate'
  | 'oppBanRate'
  | 'atkPistol'
  | 'defPistol'
  | 'atkRound'
  | 'defRound'
  | 'fbRate'
  | 'fdRate'
  | 'killTrade'
  | 'deathTrade'
  | 'topComp'
  | 'avgVlr'
  | 'avgAcs';
type SortDir = 'asc' | 'desc';

const SORT_KEYS: SortKey[] = [
  'map',
  'plays',
  'winrate',
  'pickRate',
  'banRate',
  'oppBanRate',
  'atkPistol',
  'defPistol',
  'atkRound',
  'defRound',
  'fbRate',
  'fdRate',
  'killTrade',
  'deathTrade',
  'topComp',
  'avgVlr',
  'avgAcs',
];

function rate(num: number, denom: number): number | undefined {
  if (denom === 0) return undefined;
  return num / denom;
}

function getSortValue(
  m: MapAggregate,
  key: SortKey,
  totals: { ourPick: number; ourBanSeries: number; enemyBanSeries: number }
): number | string | undefined {
  switch (key) {
    case 'map':
      return m.map;
    case 'plays':
      return m.plays;
    case 'winrate':
      return rate(m.wins, m.wins + m.losses);
    case 'pickRate':
      return rate(m.ourPickCount, totals.ourPick);
    case 'banRate':
      return rate(m.ourBanCount, totals.ourBanSeries);
    case 'oppBanRate':
      return rate(m.enemyBanCount, totals.enemyBanSeries);
    case 'atkPistol':
      return rate(m.attackPistol.wins, m.attackPistol.total);
    case 'defPistol':
      return rate(m.defensePistol.wins, m.defensePistol.total);
    case 'atkRound':
      return rate(m.attackRounds.wins, m.attackRounds.total);
    case 'defRound':
      return rate(m.defenseRounds.wins, m.defenseRounds.total);
    case 'fbRate':
      return rate(m.firstKills, m.openingRounds);
    case 'fdRate':
      return rate(m.firstDeaths, m.openingRounds);
    case 'killTrade':
      return rate(m.trades.killsTraded, m.trades.kills);
    case 'deathTrade':
      return rate(m.trades.deathsTraded, m.trades.deaths);
    case 'topComp':
      return m.topComp ? m.topComp.wins / m.topComp.total : undefined;
    case 'avgVlr':
      return m.vlrCount > 0 ? m.vlrSum / m.vlrCount : undefined;
    case 'avgAcs':
      return m.acsCount > 0 ? m.acsSum / m.acsCount : undefined;
  }
}

/** Columns that get the best map's value in gold, and which way is better.
 * Plays and pick/ban rates are preferences, not performance, so they're left out. */
const GOLD_COLUMNS: Partial<Record<SortKey, 'high' | 'low'>> = {
  winrate: 'high',
  avgVlr: 'high',
  avgAcs: 'high',
  atkRound: 'high',
  defRound: 'high',
  atkPistol: 'high',
  defPistol: 'high',
  fbRate: 'high',
  fdRate: 'low',
  killTrade: TRADE_STAT_INFO.killTrade.lowerIsBetter ? 'low' : 'high',
  deathTrade: TRADE_STAT_INFO.deathTrade.lowerIsBetter ? 'low' : 'high',
  topComp: 'high',
};

const GOLD = 'text-valorant-best';

export default function MapsPage() {
  const navigate = useNavigate();
  const hiddenStats = useHiddenStats();
  const games = usePoolGames();
  const mapPool = useMapPool();
  const series = useStore((s) => s.series);
  const rosters = useStore((s) => s.rosters);

  // Roster filters default to the primary roster rather than "all rosters".
  const [rosterParam, setRosterParam] = useQueryState('roster', parseAsString);
  const rosterFilter = resolveRosterFilter(rosterParam, rosters);
  const [agentFilters, setAgentFilters] = useQueryState(
    'agents',
    parseAsArrayOf(parseAsString).withDefault([])
  );
  const [seriesFilter, setSeriesFilter] = useQueryState(
    'series',
    parseAsString.withDefault('')
  );
  const [startDate, setStartDate] = useQueryState('start', parseAsString);
  const [endDate, setEndDate] = useQueryState('end', parseAsString);

  const hasActiveFilters =
    rosterParam !== null ||
    agentFilters.length > 0 ||
    seriesFilter !== '' ||
    startDate !== null ||
    endDate !== null;

  const resetFilters = () => {
    setRosterParam(null);
    setAgentFilters([]);
    setSeriesFilter('');
    setStartDate(null);
    setEndDate(null);
  };

  const goToMapInStats = (mapName: string) => {
    const params = new URLSearchParams();
    params.set('map', mapName);
    if (rosterFilter) params.set('roster', rosterFilter);
    if (seriesFilter) params.set('series', seriesFilter);
    if (startDate) params.set('start', startDate);
    if (endDate) params.set('end', endDate);
    if (agentFilters.length > 0) params.set('agents', agentFilters.join(','));
    navigate(`/?${params.toString()}`);
  };

  // Series available for the series dropdown (roster-scoped only).
  const rosterScopedSeries = useMemo(
    () =>
      rosterFilter === ALL_ROSTERS
        ? series
        : series.filter((s) => s.rosterId === rosterFilter),
    [series, rosterFilter]
  );

  // Series feeding pick/ban aggregation: roster + selected series + date range.
  const scopedSeries = useMemo(
    () =>
      rosterScopedSeries.filter((s) => {
        if (seriesFilter && s.id !== seriesFilter) return false;
        if (startDate && s.date < startDate) return false;
        if (endDate && s.date > endDate) return false;
        return true;
      }),
    [rosterScopedSeries, seriesFilter, startDate, endDate]
  );

  // Games feeding play/round stats: roster + selected series, the date range
  // checked against each game's own date (like the Stats and Players pages),
  // then narrowed by the selected agents (a game must include every one).
  const scopedGames = useMemo(() => {
    const ids = new Set(rosterScopedSeries.map((s) => s.id));
    return games.filter((g) => {
      if (!ids.has(g.seriesId)) return false;
      if (seriesFilter && g.seriesId !== seriesFilter) return false;
      if (startDate && g.date < startDate) return false;
      if (endDate && g.date > endDate) return false;
      if (agentFilters.length > 0) {
        const gameAgents = new Set(g.stats.map((s) => s.agent));
        if (!agentFilters.every((a) => gameAgents.has(a))) return false;
      }
      return true;
    });
  }, [games, rosterScopedSeries, seriesFilter, startDate, endDate, agentFilters]);

  const aggregates = useMemo(
    () => computeMapAggregates(scopedSeries, scopedGames),
    [scopedSeries, scopedGames]
  );

  // Rows to show: every map, or only the current pool when that setting is on.
  const mapRows = useMemo(() => {
    const all = Object.values(aggregates.byMap);
    return mapPool ? all.filter((m) => mapPool.includes(m.map)) : all;
  }, [aggregates, mapPool]);

  const [sortKey, setSortKey] = useQueryState(
    'sort',
    parseAsStringEnum<SortKey>(SORT_KEYS).withDefault('winrate')
  );
  const [sortDir, setSortDir] = useQueryState(
    'dir',
    parseAsStringEnum<SortDir>(['asc', 'desc']).withDefault('desc')
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'map' ? 'asc' : 'desc');
    }
  };

  const sorted = useMemo(() => {
    const arr = [...mapRows];
    const totals = {
      ourPick: aggregates.ourPickTotal,
      ourBanSeries: aggregates.ourBanSeriesTotal,
      enemyBanSeries: aggregates.enemyBanSeriesTotal,
    };
    arr.sort((a, b) => {
      const va = getSortValue(a, sortKey, totals);
      const vb = getSortValue(b, sortKey, totals);
      if (va === undefined && vb === undefined) return a.map.localeCompare(b.map);
      if (va === undefined) return 1;
      if (vb === undefined) return -1;
      let cmp: number;
      if (typeof va === 'string' && typeof vb === 'string') {
        cmp = va.localeCompare(vb);
      } else {
        cmp = (va as number) - (vb as number);
      }
      if (cmp === 0) cmp = a.map.localeCompare(b.map);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [aggregates, mapRows, sortKey, sortDir]);

  // Best value per gold column across the maps that were actually played.
  const best = useMemo(() => {
    const totals = {
      ourPick: aggregates.ourPickTotal,
      ourBanSeries: aggregates.ourBanSeriesTotal,
      enemyBanSeries: aggregates.enemyBanSeriesTotal,
    };
    const out: Partial<Record<SortKey, number>> = {};
    for (const [key, dir] of Object.entries(GOLD_COLUMNS) as [SortKey, 'high' | 'low'][]) {
      for (const m of mapRows) {
        if (m.plays === 0) continue;
        const v = getSortValue(m, key, totals);
        if (typeof v !== 'number' || !isFinite(v)) continue;
        const cur = out[key];
        if (cur === undefined || (dir === 'high' ? v > cur : v < cur)) out[key] = v;
      }
    }
    return out;
  }, [aggregates, mapRows]);

  const totalGames = scopedGames.length;
  const crosshair = useTableCrosshair();

  if (rosters.length === 0 || series.length === 0) {
    return <GettingStarted hasRoster={rosters.length > 0} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Maps"
        titleGrow={false}
        description={
          <>
            {totalGames} {totalGames === 1 ? 'map' : 'maps'} played ·{' '}
            {aggregates.ourPickTotal} our picks
          </>
        }
      >
      <div data-grow className="flex flex-wrap gap-3 items-end">
        <div>
          <label className="label">Roster</label>
          <select
            className="input"
            value={rosterFilter}
            onChange={(e) => {
              setRosterParam(e.target.value);
              setSeriesFilter('');
            }}
          >
            <option value={ALL_ROSTERS}>All rosters</option>
            {rosters.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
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
          <label className="label">Agents</label>
          <MultiAgentPicker values={agentFilters} onChange={setAgentFilters} />
        </div>
        <div>
          <label className="label">Series</label>
          <select
            className="input"
            value={seriesFilter}
            onChange={(e) => setSeriesFilter(e.target.value)}
          >
            <option value="">All series</option>
            {[...rosterScopedSeries]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.date} · vs. {s.opponent}
                </option>
              ))}
          </select>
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

      {totalGames === 0 ? (
        <div className="card text-center text-valorant-muted space-y-3">
          <p>No maps tracked yet.</p>
          <Link className="btn-primary" to="/series">
            Add your first series
          </Link>
        </div>
      ) : (
        <div className="card overflow-x-auto p-0">
          {crosshair.style}
          <table
            onMouseOver={crosshair.tableProps.onMouseOver}
            onMouseLeave={crosshair.tableProps.onMouseLeave}
            className={`${crosshair.tableProps.className} w-full min-w-[1150px] [&_td+td]:border-l [&_th+th]:border-l [&_td]:border-white/5 [&_th]:border-white/5`}>
            <thead className="bg-valorant-panel2/40">
              <tr>
                <SortHeader
                  label="Map"
                  k="map"
                  align="left"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Plays"
                  k="plays"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="W–L"
                  k="winrate"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Pick%"
                  k="pickRate"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Ban%"
                  k="banRate"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Opp Ban%"
                  k="oppBanRate"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                {!hiddenStats.has('vlrRating') && (
                  <SortHeader
                    label="Avg VLR"
                    k="avgVlr"
                    active={sortKey}
                    dir={sortDir}
                    onClick={handleSort}
                  />
                )}
                {!hiddenStats.has('acs') && (
                  <SortHeader
                    label="Avg ACS"
                    k="avgAcs"
                    active={sortKey}
                    dir={sortDir}
                    onClick={handleSort}
                  />
                )}
                <SortHeader
                  label="Atk Round"
                  k="atkRound"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Def Round"
                  k="defRound"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Atk Pistol"
                  k="atkPistol"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Def Pistol"
                  k="defPistol"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="FB%"
                  k="fbRate"
                  title="Rounds where we got the first kill"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="FD%"
                  k="fdRate"
                  title="Rounds where we died first"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label={TRADE_STAT_INFO.killTrade.short}
                  k="killTrade"
                  title={`${TRADE_STAT_INFO.killTrade.label}: ${TRADE_STAT_INFO.killTrade.tooltip} (tracker.gg imports only)`}
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label={TRADE_STAT_INFO.deathTrade.short}
                  k="deathTrade"
                  title={`${TRADE_STAT_INFO.deathTrade.label}: ${TRADE_STAT_INFO.deathTrade.tooltip} (tracker.gg imports only)`}
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
                <SortHeader
                  label="Top Comp"
                  k="topComp"
                  align="left"
                  active={sortKey}
                  dir={sortDir}
                  onClick={handleSort}
                />
              </tr>
            </thead>
            <tbody>
              {sorted.map((m) => (
                <MapRow
                  key={m.map}
                  m={m}
                  ourPickTotal={aggregates.ourPickTotal}
                  ourBanSeriesTotal={aggregates.ourBanSeriesTotal}
                  enemyBanSeriesTotal={aggregates.enemyBanSeriesTotal}
                  best={best}
                  onClick={() => goToMapInStats(m.map)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="text-xs text-valorant-muted">
        <p>
          Pick% = our picks of this map ÷ all our picks. Ban% = series where we banned this map ÷
          all series with recorded bans by us. Opp Ban% = series where the
          opponent banned this map ÷ all series with recorded opponent bans. FB% / FD% = rounds where we got the first kill / died first.
          K Tr% = our kills the enemy traded back within 5s; D Tr% = our deaths a teammate traded within 5s (tracker.gg imports only).
          Top Comp = the 5-agent composition with the highest win
          rate (ties broken by play count).
        </p>
      </div>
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
  const alignment = align === 'left' ? '' : 'text-right pr-4';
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

function MapRow({
  m,
  ourPickTotal,
  ourBanSeriesTotal,
  enemyBanSeriesTotal,
  best,
  onClick,
}: {
  m: MapAggregate;
  ourPickTotal: number;
  ourBanSeriesTotal: number;
  enemyBanSeriesTotal: number;
  best: Partial<Record<SortKey, number>>;
  onClick: () => void;
}) {
  const hiddenStats = useHiddenStats();
  const avgAcs = m.acsCount > 0 ? m.acsSum / m.acsCount : 0;
  const avgVlr = m.vlrCount > 0 ? m.vlrSum / m.vlrCount : undefined;
  const dim = m.plays === 0 ? 'text-valorant-muted' : '';
  const totals = {
    ourPick: ourPickTotal,
    ourBanSeries: ourBanSeriesTotal,
    enemyBanSeries: enemyBanSeriesTotal,
  };
  // Gold when this map holds the column's best value; otherwise the usual dimming.
  const tone = (key: SortKey) => {
    const b = best[key];
    return m.plays > 0 && b !== undefined && getSortValue(m, key, totals) === b ? GOLD : dim;
  };
  return (
    <tr
      onClick={onClick}
      className="border-t border-white/5 cursor-pointer"
      title="Click to view this map in Stats"
    >
      <td className="table-cell">
        <div className="flex items-center gap-2">
          <MapIcon map={m.map} width={48} height={28} />
          <span className="font-medium">{m.map}</span>
        </div>
      </td>
      <td className={`table-cell text-right pr-4 tabular-nums ${dim}`}>
        {m.plays}
      </td>
      <td className={`table-cell text-right pr-4 tabular-nums ${tone('winrate')}`}>
        {m.plays === 0 ? '—' : `${m.wins}-${m.losses}`}
      </td>
      <td className={`table-cell text-right pr-4 tabular-nums ${dim}`}>
        {pct(m.ourPickCount, ourPickTotal)}
      </td>
      <td className={`table-cell text-right pr-4 tabular-nums ${dim}`}>
        {pct(m.ourBanCount, ourBanSeriesTotal)}
      </td>
      <td className={`table-cell text-right pr-4 tabular-nums ${dim}`}>
        {pct(m.enemyBanCount, enemyBanSeriesTotal)}
      </td>
      {!hiddenStats.has('vlrRating') && (
        <td className={`table-cell text-right pr-4 tabular-nums ${tone('avgVlr')}`}>
          {avgVlr !== undefined ? avgVlr.toFixed(2) : '—'}
        </td>
      )}
      {!hiddenStats.has('acs') && (
        <td className={`table-cell text-right pr-4 tabular-nums ${tone('avgAcs')}`}>
          {avgAcs > 0 ? avgAcs.toFixed(0) : '—'}
        </td>
      )}
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('atkRound')}`}
        title={`${m.attackRounds.wins}/${m.attackRounds.total}`}
      >
        {pct(m.attackRounds.wins, m.attackRounds.total)}
      </td>
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('defRound')}`}
        title={`${m.defenseRounds.wins}/${m.defenseRounds.total}`}
      >
        {pct(m.defenseRounds.wins, m.defenseRounds.total)}
      </td>
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('atkPistol')}`}
        title={`${m.attackPistol.wins}/${m.attackPistol.total}`}
      >
        {pct(m.attackPistol.wins, m.attackPistol.total)}
      </td>
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('defPistol')}`}
        title={`${m.defensePistol.wins}/${m.defensePistol.total}`}
      >
        {pct(m.defensePistol.wins, m.defensePistol.total)}
      </td>
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('fbRate')}`}
        title={`${m.firstKills}/${m.openingRounds}`}
      >
        {pct(m.firstKills, m.openingRounds)}
      </td>
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('fdRate')}`}
        title={`${m.firstDeaths}/${m.openingRounds}`}
      >
        {pct(m.firstDeaths, m.openingRounds)}
      </td>
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('killTrade')}`}
        title={`${m.trades.killsTraded}/${m.trades.kills}`}
      >
        {pct(m.trades.killsTraded, m.trades.kills)}
      </td>
      <td
        className={`table-cell text-right pr-4 tabular-nums ${tone('deathTrade')}`}
        title={`${m.trades.deathsTraded}/${m.trades.deaths}`}
      >
        {pct(m.trades.deathsTraded, m.trades.deaths)}
      </td>
      <td className="table-cell">
        {m.topComp ? (
          <div
            className="flex items-center gap-1"
            title={`${m.topComp.agents.join(', ')} — ${m.topComp.wins}/${m.topComp.total} (${pct(m.topComp.wins, m.topComp.total, 0)})`}
          >
            {m.topComp.agents.map((a) => (
              <AgentIcon key={a} agent={a} size={20} />
            ))}
            <span
              className={`ml-1 text-xs tabular-nums ${
                tone('topComp') === GOLD ? GOLD : 'text-valorant-muted'
              }`}
            >
              {pct(m.topComp.wins, m.topComp.total)}
            </span>
          </div>
        ) : (
          <span className="text-valorant-muted text-xs">—</span>
        )}
      </td>
    </tr>
  );
}
