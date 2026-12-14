import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { parseAsArrayOf, parseAsString, parseAsStringEnum, useQueryState } from 'nuqs';
import MapIcon from '../../components/MapIcon';
import MultiMapPicker from '../../components/MultiMapPicker';
import MultiSelect from '../../components/MultiSelect';
import SubjectPicker from '../../components/SubjectPicker';
import { MAPS } from '../../constants';
import { useMapPool } from '../../settingsStore';
import { pct } from '../../utils/rounds';
import {
  PLANT_SITES,
  evaluateRoundPct,
  needsRoundDetail,
  type FirstEvent,
  type PlantMode,
  type PlantSite,
  type RoundPctFilters,
  type SideMode,
  type Tally,
  type TradedMode,
} from '../../utils/roundPct';
import type { Game, Player, Series, ValorantMap } from '../../types';

/** One side of an XvX pick: a player count, or X for any. */
const ALIVE_OPTIONS = ['X', '1', '2', '3', '4', '5'] as const;
type AliveOption = (typeof ALIVE_OPTIONS)[number];

const aliveCount = (o: AliveOption): number | null => (o === 'X' ? null : Number(o));

type Props = {
  scopedPlayers: Player[];
  scopedSeries: Series[];
  filteredGames: Game[];
};

/**
 * "Round%": pick a set of round-level circumstances, see what share of rounds
 * we win under them. Every filter narrows the round pool; the headline
 * compares that pool's win rate against every round in scope.
 */
export default function RoundPctTab({ scopedPlayers, scopedSeries, filteredGames }: Props) {
  const mapPool = useMapPool();
  const [side, setSide] = useQueryState(
    'rpSide',
    parseAsStringEnum<SideMode>(['both', 'Attack', 'Defense']).withDefault('both')
  );
  const [firstEvent, setFirstEvent] = useQueryState(
    'rpFirst',
    parseAsStringEnum<FirstEvent>(['any', 'fb', 'fd']).withDefault('any')
  );
  const [firstSubject, setFirstSubject] = useQueryState(
    'rpFirstWho',
    parseAsString.withDefault('')
  );
  const [firstTraded, setFirstTraded] = useQueryState(
    'rpTraded',
    parseAsStringEnum<TradedMode>(['any', 'yes', 'no']).withDefault('any')
  );
  const [maps, setMaps] = useQueryState(
    'rpMaps',
    parseAsArrayOf(parseAsStringEnum<ValorantMap>([...MAPS])).withDefault([])
  );
  const [plant, setPlant] = useQueryState(
    'rpPlant',
    parseAsStringEnum<PlantMode>(['any', 'yes', 'no']).withDefault('any')
  );
  const [plantSites, setPlantSites] = useQueryState(
    'rpSites',
    parseAsArrayOf(parseAsStringEnum<PlantSite>([...PLANT_SITES])).withDefault([])
  );
  const [multikill, setMultikill] = useQueryState('rpMk', parseAsString.withDefault(''));
  const [kills, setKills] = useQueryState(
    'rpKills',
    parseAsArrayOf(parseAsString).withDefault([])
  );
  const [deaths, setDeaths] = useQueryState(
    'rpDeaths',
    parseAsArrayOf(parseAsString).withDefault([])
  );
  const [assists, setAssists] = useQueryState(
    'rpAssists',
    parseAsArrayOf(parseAsString).withDefault([])
  );
  const [aliveUs, setAliveUs] = useQueryState(
    'rpUs',
    parseAsStringEnum<AliveOption>([...ALIVE_OPTIONS]).withDefault('X')
  );
  const [aliveThem, setAliveThem] = useQueryState(
    'rpThem',
    parseAsStringEnum<AliveOption>([...ALIVE_OPTIONS]).withDefault('X')
  );
  const [alivePlayers, setAlivePlayers] = useQueryState(
    'rpAlive',
    parseAsArrayOf(parseAsString).withDefault([])
  );

  const xvxSet = aliveUs !== 'X' || aliveThem !== 'X';
  // With a fixed count on our side, at most that many players can be alive.
  const alivePlayerCap = aliveCount(aliveUs) ?? 5;

  const changeAliveUs = (next: AliveOption) => {
    void setAliveUs(next === 'X' ? null : next);
    const cap = aliveCount(next) ?? 5;
    if (alivePlayers.length > cap) void setAlivePlayers(alivePlayers.slice(-cap));
  };

  const filters: RoundPctFilters = useMemo(
    () => ({
      side,
      firstEvent,
      // The subject is only meaningful alongside a first blood/death pick.
      firstSubject: firstEvent === 'any' ? '' : firstSubject,
      firstTraded: firstEvent === 'any' ? 'any' : firstTraded,
      maps,
      plant,
      // Sites only narrow a "planted" query; a stale pick left in the URL
      // after switching back to Any/No plant shouldn't filter anything.
      plantSites: plant === 'yes' ? plantSites : [],
      multikill,
      kills,
      deaths,
      assists,
      aliveUs: aliveCount(aliveUs),
      aliveThem: aliveCount(aliveThem),
      // Players only narrow an XvX pick; on their own (XvX) they'd match every
      // round those players played.
      alivePlayers: xvxSet ? alivePlayers.slice(-alivePlayerCap) : [],
    }),
    [
      side,
      firstEvent,
      firstSubject,
      firstTraded,
      maps,
      plant,
      plantSites,
      multikill,
      kills,
      deaths,
      assists,
      aliveUs,
      aliveThem,
      xvxSet,
      alivePlayers,
      alivePlayerCap,
    ]
  );

  const result = useMemo(
    () => evaluateRoundPct(filteredGames, filters),
    [filteredGames, filters]
  );

  // Checked against the raw URL state rather than the normalized filters, so
  // a value that's currently inert (sites picked, then plant set back to Any)
  // can still be cleared.
  const active =
    side !== 'both' ||
    firstEvent !== 'any' ||
    firstSubject !== '' ||
    firstTraded !== 'any' ||
    maps.length > 0 ||
    plant !== 'any' ||
    plantSites.length > 0 ||
    multikill !== '' ||
    kills.length > 0 ||
    deaths.length > 0 ||
    assists.length > 0 ||
    xvxSet ||
    alivePlayers.length > 0;

  const reset = () => {
    setSide(null);
    setFirstEvent(null);
    setFirstSubject(null);
    setFirstTraded(null);
    setMaps(null);
    setPlant(null);
    setPlantSites(null);
    setMultikill(null);
    setKills(null);
    setDeaths(null);
    setAssists(null);
    setAliveUs(null);
    setAliveThem(null);
    setAlivePlayers(null);
  };

  const sitesEnabled = plant === 'yes';

  const delta =
    result.overall.total > 0 && result.baseline.total > 0
      ? (result.overall.wins / result.overall.total) * 100 -
        (result.baseline.wins / result.baseline.total) * 100
      : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-stretch gap-4">
        <div className="card space-y-3 flex-1 min-w-[320px]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">Round circumstances</h3>
              <p className="text-xs text-valorant-muted">
                Each filter narrows the pool of rounds. Where several subjects are
                picked for one event, every one of them has to have done it in the
                same round.
              </p>
            </div>
            <button
              type="button"
              onClick={reset}
              disabled={!active}
              className="shrink-0 text-xs text-valorant-muted hover:text-white underline underline-offset-2 disabled:opacity-40 disabled:hover:text-valorant-muted disabled:no-underline disabled:cursor-default"
            >
              Reset
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <FilterTile
              label="Round"
              active={
                side !== 'both' ||
                maps.length > 0 ||
                plant !== 'any' ||
                plantSites.length > 0 ||
                xvxSet ||
                alivePlayers.length > 0
              }
              onClear={() => {
                setSide(null);
                setMaps(null);
                setPlant(null);
                setPlantSites(null);
                setAliveUs(null);
                setAliveThem(null);
                setAlivePlayers(null);
              }}
            >
              <FilterRow label="Side" active={side !== 'both'} onClear={() => setSide(null)}>
                <Segmented
                  value={side}
                  onChange={setSide}
                  options={[
                    { value: 'both', label: 'Both' },
                    { value: 'Attack', label: 'Attack' },
                    { value: 'Defense', label: 'Defense' },
                  ]}
                />
              </FilterRow>
              <FilterRow label="Maps" active={maps.length > 0} onClear={() => setMaps(null)}>
                <MultiMapPicker
                  className="w-full"
                  values={maps}
                  onChange={(next) => setMaps(next.length ? next : null)}
                  maps={mapPool}
                />
              </FilterRow>
              <FilterRow
                label="Spike"
                active={plant !== 'any' || plantSites.length > 0}
                onClear={() => {
                  setPlant(null);
                  setPlantSites(null);
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Segmented
                    value={plant}
                    onChange={setPlant}
                    options={[
                      { value: 'any', label: 'Any' },
                      { value: 'yes', label: 'Planted' },
                      { value: 'no', label: 'No plant' },
                    ]}
                  />
                  <div className="flex items-center gap-1">
                    {PLANT_SITES.map((s) => {
                      const on = sitesEnabled && plantSites.includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={!sitesEnabled}
                          title={
                            sitesEnabled
                              ? `Spike planted on ${s}`
                              : 'Pick "Planted" to filter by site'
                          }
                          onClick={() =>
                            setPlantSites(
                              on
                                ? plantSites.filter((x) => x !== s)
                                : [...plantSites, s].sort()
                            )
                          }
                          className={`w-7 py-1 rounded text-sm font-semibold border transition-colors ${
                            on
                              ? 'bg-valorant-red text-valorant-onflair border-valorant-red'
                              : 'bg-valorant-panel2/40 text-valorant-muted border-white/10'
                          } ${
                            sitesEnabled
                              ? 'hover:text-white'
                              : 'opacity-40 cursor-not-allowed'
                          }`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </FilterRow>
              <FilterRow
                label="XvX"
                active={xvxSet || alivePlayers.length > 0}
                onClear={() => {
                  setAliveUs(null);
                  setAliveThem(null);
                  setAlivePlayers(null);
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <AliveSelect
                    value={aliveUs}
                    onChange={changeAliveUs}
                    label="Our players alive"
                  />
                  <span className="text-sm font-semibold text-valorant-muted">v</span>
                  <AliveSelect
                    value={aliveThem}
                    onChange={(next) => setAliveThem(next === 'X' ? null : next)}
                    label="Their players alive"
                  />
                  <MultiSelect
                    className="min-w-[8rem] flex-1"
                    values={alivePlayers}
                    options={scopedPlayers.map((p) => ({ value: p.id, label: p.name }))}
                    onChange={(next) =>
                      setAlivePlayers(next.length ? next.slice(-alivePlayerCap) : null)
                    }
                    disabled={!xvxSet}
                    emptyLabel="Any players"
                    noun="players"
                  />
                </div>
              </FilterRow>
            </FilterTile>

            <FilterTile
              label="First blood / death"
              active={firstEvent !== 'any' || firstSubject !== '' || firstTraded !== 'any'}
              onClear={() => {
                setFirstEvent(null);
                setFirstSubject(null);
                setFirstTraded(null);
              }}
            >
              <FilterRow
                label="Event"
                active={firstEvent !== 'any'}
                onClear={() => setFirstEvent(null)}
              >
                <Segmented
                  value={firstEvent}
                  onChange={setFirstEvent}
                  options={[
                    { value: 'any', label: 'Any' },
                    { value: 'fb', label: 'First blood' },
                    { value: 'fd', label: 'First death' },
                  ]}
                />
              </FilterRow>
              <FilterRow
                label="By"
                active={firstSubject !== ''}
                onClear={() => setFirstSubject(null)}
              >
                <SubjectPicker
                  className="w-full"
                  values={firstSubject ? [firstSubject] : []}
                  onChange={(next) => setFirstSubject(next[0] ?? '')}
                  players={scopedPlayers}
                  disabled={firstEvent === 'any'}
                  emptyLabel="Anyone"
                />
              </FilterRow>
              <FilterRow
                label="Traded"
                active={firstTraded !== 'any'}
                onClear={() => setFirstTraded(null)}
              >
                <div
                  title={
                    firstEvent === 'any'
                      ? 'Pick First blood or First death to filter by trades'
                      : firstEvent === 'fb'
                        ? 'Whether they killed our first-blood player back within 5s'
                        : 'Whether a teammate traded our first death within 5s'
                  }
                >
                  <Segmented
                    value={firstTraded}
                    onChange={setFirstTraded}
                    disabled={firstEvent === 'any'}
                    options={[
                      { value: 'any', label: 'Any' },
                      { value: 'yes', label: 'Traded' },
                      { value: 'no', label: 'Not traded' },
                    ]}
                  />
                </div>
              </FilterRow>
            </FilterTile>

            <FilterTile
              label="Player actions"
              active={
                multikill !== '' || kills.length > 0 || deaths.length > 0 || assists.length > 0
              }
              onClear={() => {
                setMultikill(null);
                setKills(null);
                setDeaths(null);
                setAssists(null);
              }}
            >
              <FilterRow
                label="Multikill"
                active={multikill !== ''}
                onClear={() => setMultikill(null)}
              >
                <SubjectPicker
                  className="w-full"
                  values={multikill ? [multikill] : []}
                  onChange={(next) => setMultikill(next[0] ?? '')}
                  players={scopedPlayers}
                  emptyLabel="Anyone"
                />
              </FilterRow>
              <SubjectRow
                label="Got a kill"
                values={kills}
                onChange={(next) => setKills(next.length ? next : null)}
                players={scopedPlayers}
              />
              <SubjectRow
                label="Died"
                values={deaths}
                onChange={(next) => setDeaths(next.length ? next : null)}
                players={scopedPlayers}
              />
              <SubjectRow
                label="Assist"
                values={assists}
                onChange={(next) => setAssists(next.length ? next : null)}
                players={scopedPlayers}
              />
            </FilterTile>
          </div>
        </div>
      </div>

      <div className="card space-y-2">
        <h3 className="font-semibold">Round win rate</h3>
        <div className="stat-grid">
          <StatBox
            label="Round W%"
            tally={result.overall}
            tooltip="Share of matching rounds we won"
            big
          />
          <StatBox
            label="All rounds"
            tally={result.baseline}
            tooltip="Every played round in the current stats filters, ignoring this tab's filters"
          />
          <div className="stat-box" title="Matching round win rate minus the baseline">
            <div className="stat-box-label">Vs. baseline</div>
            <div
              className={`stat-box-value text-xl ${
                delta === null
                  ? ''
                  : delta > 0.05
                    ? 'text-green-300'
                    : delta < -0.05
                      ? 'text-red-300'
                      : ''
              }`}
            >
              {delta === null ? '–' : `${delta > 0 ? '+' : ''}${delta.toFixed(1)}`}
            </div>
            <div className="stat-box-sub">points</div>
          </div>
          <StatBox
            label="Attack"
            tally={result.bySide.Attack}
            tooltip="Matching rounds played on attack"
          />
          <StatBox
            label="Defense"
            tally={result.bySide.Defense}
            tooltip="Matching rounds played on defense"
          />
        </div>
        {needsRoundDetail(filters) && (
          <p className="text-xs text-valorant-muted">
            {result.gamesWithoutDetail > 0
              ? `${result.gamesWithoutDetail} of ${
                  result.gamesConsidered + result.gamesWithoutDetail
                } maps were skipped — traded, kill, death, assist, multikill, plant-site, and XvX filters need the round-by-round detail that only tracker.gg imports carry.`
              : 'Traded, kill, death, assist, multikill, plant-site, and XvX filters read the round-by-round detail from each map’s tracker.gg import.'}
          </p>
        )}
      </div>

      {result.byMap.length > 0 && (
        <div className="card space-y-2">
          <h3 className="font-semibold">By map</h3>
          <div className="space-y-1">
            {result.byMap.map(({ map, tally }) => (
              <div key={map} className="flex items-center gap-2 sm:gap-3">
                <MapIcon map={map} width={40} height={24} />
                <span className="w-16 sm:w-20 shrink-0 truncate text-sm font-medium">{map}</span>
                <div className="relative h-2 flex-1 min-w-[40px] sm:min-w-[60px] rounded bg-white/10 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-valorant-red/70"
                    style={{ width: `${(tally.wins / tally.total) * 100}%` }}
                  />
                </div>
                <span className="w-10 sm:w-12 shrink-0 text-right text-sm font-semibold tabular-nums">
                  {pct(tally.wins, tally.total)}
                </span>
                <span className="w-14 sm:w-16 shrink-0 text-right text-xs text-valorant-muted tabular-nums">
                  {tally.wins}/{tally.total}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <MatchedRounds matches={result.matches} series={scopedSeries} />
    </div>
  );
}

/** A group of related circumstances in one box. The border lights up while
 * any of them narrows the pool, with a × to clear the whole group. */
function FilterTile({
  label,
  active,
  onClear,
  children,
}: {
  label: string;
  active: boolean;
  onClear: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-lg border p-3 transition-colors ${
        active
          ? 'border-valorant-red/60 bg-valorant-red/5'
          : 'border-white/10 bg-valorant-panel2/30'
      }`}
    >
      <div className="mb-2.5 flex h-4 items-center justify-between gap-2">
        <span
          className={`text-xs font-semibold uppercase tracking-wider ${
            active ? 'text-white' : 'text-valorant-muted'
          }`}
        >
          {label}
        </span>
        {active && (
          <button
            type="button"
            onClick={onClear}
            title={`Clear ${label.toLowerCase()}`}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="text-xs text-valorant-muted hover:text-white"
          >
            Clear
          </button>
        )}
      </div>
      <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-x-3 items-center gap-y-2">
        {children}
      </div>
    </div>
  );
}

/** One circumstance inside a FilterTile: a short label on the left (white,
 * with a × to clear it, while it's set) and its control on the right. */
function FilterRow({
  label,
  active,
  onClear,
  children,
}: {
  label: string;
  active: boolean;
  onClear: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="flex items-center gap-1 min-w-0">
        <span className={`text-sm truncate ${active ? 'text-white' : 'text-valorant-muted'}`}>
          {label}
        </span>
        {active && (
          <button
            type="button"
            onClick={onClear}
            title={`Clear ${label.toLowerCase()}`}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="text-sm leading-none text-valorant-muted hover:text-white"
          >
            ×
          </button>
        )}
      </div>
      <div className="min-w-0">{children}</div>
    </>
  );
}

/** A multi-select subject row. Picks are named in the picker's own button,
 * so the row is always exactly one control tall. */
function SubjectRow({
  label,
  values,
  onChange,
  players,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  players: Player[];
}) {
  return (
    <FilterRow label={label} active={values.length > 0} onClear={() => onChange([])}>
      <SubjectPicker
        className="w-full"
        values={values}
        onChange={onChange}
        players={players}
        multi
        emptyLabel="Anyone"
      />
    </FilterRow>
  );
}

/** One side of the XvX filter: a player count 1–5, or X for any. */
function AliveSelect({
  value,
  onChange,
  label,
}: {
  value: AliveOption;
  onChange: (next: AliveOption) => void;
  label: string;
}) {
  return (
    <select
      className="input w-14 text-center"
      aria-label={label}
      title={label}
      value={value}
      onChange={(e) => onChange(e.target.value as AliveOption)}
    >
      {ALIVE_OPTIONS.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
  disabled,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  disabled?: boolean;
}) {
  return (
    <div
      className={`inline-flex flex-wrap max-w-full rounded overflow-hidden border border-white/10 ${
        disabled ? 'opacity-40' : ''
      }`}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`px-2 py-1 whitespace-nowrap text-sm disabled:cursor-not-allowed ${
            value === o.value && !disabled
              ? 'bg-valorant-red text-valorant-onflair'
              : 'bg-valorant-panel2/40 text-valorant-muted enabled:hover:text-white'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function StatBox({
  label,
  tally,
  tooltip,
  big,
}: {
  label: string;
  tally: Tally;
  tooltip: string;
  big?: boolean;
}) {
  return (
    <div className="stat-box" title={tooltip}>
      <div className="stat-box-label">{label}</div>
      <div className={`stat-box-value ${big ? 'text-2xl text-valorant-accent' : 'text-xl'}`}>
        {pct(tally.wins, tally.total)}
      </div>
      <div className="stat-box-sub">
        {tally.wins}/{tally.total} rounds
      </div>
    </div>
  );
}

function MatchedRounds({
  matches,
  series,
}: {
  matches: { game: Game; rounds: number[]; wins: number }[];
  series: Series[];
}) {
  const seriesById = useMemo(() => new Map(series.map((s) => [s.id, s])), [series]);
  const sorted = useMemo(
    () =>
      [...matches].sort((a, b) => {
        if (a.game.date !== b.game.date) return b.game.date.localeCompare(a.game.date);
        return (b.game.order ?? 0) - (a.game.order ?? 0);
      }),
    [matches]
  );

  if (sorted.length === 0) {
    return (
      <div className="card text-center text-valorant-muted text-sm">
        No rounds match these circumstances yet.
      </div>
    );
  }

  return (
    <div className="card space-y-2 p-0">
      <h3 className="font-semibold px-4 pt-4">Matching rounds</h3>
      <div className="divide-y divide-white/5">
        {sorted.map(({ game, rounds, wins }) => (
          <Link
            key={game.id}
            to={`/series/${game.seriesId}/games/${game.id}`}
            className="flex items-center gap-3 px-4 py-2 hover:bg-valorant-panel2/40"
          >
            <MapIcon map={game.map} width={56} height={32} />
            {/* Phones: map, opponent and rounds stack; sm+: one row. */}
            <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
              <div className="font-medium sm:w-24 sm:shrink-0 truncate">{game.map}</div>
              <div className="text-sm text-valorant-muted truncate sm:flex-1">
                vs. {seriesById.get(game.seriesId)?.opponent ?? '?'}
              </div>
              <div
                className="text-xs text-valorant-muted truncate sm:max-w-[40%]"
                title={`Rounds ${rounds.join(', ')}`}
              >
                R{rounds.join(', ')}
              </div>
            </div>
            <span className="shrink-0 whitespace-nowrap tabular-nums font-semibold w-14 text-right">
              {wins}/{rounds.length}
            </span>
            <span className="shrink-0 whitespace-nowrap text-xs text-valorant-muted w-20 sm:w-24 text-right">
              {game.date}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
