import type { HeatmapEvent, MapDetails } from './utils/heatmapData';

export type AgentClass = 'controller' | 'duelist' | 'initiator' | 'sentinel';

export type ValorantMap =
  | 'Abyss'
  | 'Ascent'
  | 'Bind'
  | 'Breeze'
  | 'Lotus'
  | 'Haven'
  | 'Icebox'
  | 'Fracture'
  | 'Split'
  | 'Sunset'
  | 'Corrode'
  | 'Pearl'
  | 'Summit';

export type Side = 'Attack' | 'Defense';

export type RoundResult = 'W' | 'L';

export type RoundCategoryUser = 'gun' | 'save' | 'force';

export type Round = {
  /** undefined = round not played / not entered yet */
  result?: RoundResult;
  firstBlood?: boolean;
  /** Which of our players got the first kill this round. Only meaningful when firstBlood is true. */
  firstBloodPlayerId?: string;
  /** Which of our players died first this round. Only meaningful when firstBlood is false. */
  firstDeathPlayerId?: string;
  /** Did one of our players end up in a marked 1vX clutch this round? */
  clutch?: boolean;
  /** Which of our players had the clutch. Only meaningful when clutch is true. */
  clutchPlayerId?: string;
  /** Did they win it? Only meaningful when clutch is true. */
  clutchWon?: boolean;
  /** Was the spike planted this round? (regardless of which side we were on) */
  planted?: boolean;
  /** Only meaningful for rounds 4-12 of each half and OT. Auto-derived otherwise. */
  category?: RoundCategoryUser;
  /** The side we played, when the match data shows it (tracker.gg imports;
   * see detectRoundSides). Unset = worked out from the starting side. */
  side?: Side;
};

/** Per-roster access level for the current user. */
export type Role = 'owner' | 'editor' | 'viewer';

export type Roster = {
  id: string;
  name: string;
  notes?: string;
  /** At most one roster is primary; it's preselected wherever a roster is chosen. */
  isPrimary?: boolean;
  /**
   * The current user's role on this roster (from /me/state). Undefined in
   * admin read-only views, where all editing is disabled.
   */
  myRole?: Role;
};

export type Player = {
  id: string;
  rosterId: string;
  name: string;
  /** True = part of the starting 5 within this roster. */
  isMainRoster: boolean;
  /** Real user account linked to this player slot via an accepted invite. */
  linkedUserId?: string | null;
  /**
   * Tracker.gg identifier (e.g. "Generator#9393") this player was most
   * recently matched to during a match import. Backend-only bookkeeping for
   * preselecting future imports — never render this in the UI.
   */
  lastSeenIgn?: string | null;
};

export type SeriesFormat = 'BO1' | 'BO3' | 'BO5';

export const SERIES_FORMATS: SeriesFormat[] = ['BO1', 'BO3', 'BO5'];

/** Maps required to clinch the series. */
export const FORMAT_TO_WIN: Record<SeriesFormat, number> = {
  BO1: 1,
  BO3: 2,
  BO5: 3,
};

/** How the analytics pages' date filter starts when the URL has none. */
export type DefaultDateRange = 'all' | '30d' | '60d' | '90d' | '180d' | '365d' | 'since';

/**
 * Personal display preferences, saved per account (User.settings, a JSON
 * column). Stored values may be partial or stale: read them through
 * normalizeSettings in utils/settings.ts.
 */
export type UserSettings = {
  /** Accent color id (FLAIR_COLORS). */
  flair: string;
  /** Best-stat highlight color id (BEST_COLORS). */
  best: string;
  /** Base stat keys (BASE_STATS) hidden everywhere stats are shown. */
  hiddenStats: string[];
  /** Drop maps outside the map pool from analytics pages. */
  currentPoolOnly: boolean;
  /** Where that pool comes from: the latest series' pick/ban pool, or
   * `customPool` chosen in settings. */
  poolSource: 'latest' | 'custom';
  /** Up to 7 maps, used when poolSource is 'custom'. */
  customPool: ValorantMap[];
  /** Stats page starts with "Include substitutes" unchecked. */
  excludeSubsByDefault: boolean;
  defaultSeriesFormat: SeriesFormat;
  defaultDateRange: DefaultDateRange;
  /** ISO yyyy-mm-dd, used when defaultDateRange is 'since'. */
  defaultSince: string | null;
  compactTables: boolean;
  hideHelpTips: boolean;
  tableCrosshair: boolean;
  /** Swap red/green for a colorblind-safe orange/blue everywhere. */
  colorblind: boolean;
  /** Named filter sets for the analytics pages (see SavedView). */
  savedViews: SavedView[];
};

/** A saved analytics view: a page plus its query string (every filter lives
 * in the URL), reopened from the Views menu. */
export type SavedView = {
  id: string;
  name: string;
  /** Route path, e.g. "/" or "/maps". */
  path: string;
  /** Query string including the leading "?", or "". */
  search: string;
};

export type SeriesPickBan = {
  /** Up to 7 maps. The pick/ban sequence runs once 7 are chosen. */
  pool: ValorantMap[];
  /** Which side we are. Defaults set on first edit. */
  team1: 'us' | 'opp';
  /** One entry per step in the format. Length matches the format's step list. */
  moves: { map?: ValorantMap; side?: Side }[];
  /** Side chosen for the leftover map by the team designated by the format. */
  deciderSide?: Side;
};

export type VodReview = {
  id: string;
  name: string;
  url: string;
  /** Game IDs from the same series this review covers (must be ≥1). */
  gameIds: string[];
  takeaways: string[];
};

export type MatchVideo = {
  id: string;
  name: string;
  url: string;
  /** Game IDs the video covers (any subset of this series). */
  gameIds: string[];
};

export type Series = {
  id: string;
  rosterId: string;
  opponent: string;
  date: string; // ISO yyyy-mm-dd
  format?: SeriesFormat;
  pickBan?: SeriesPickBan;
  videos?: MatchVideo[];
  vodReviews?: VodReview[];
  notes?: string;
  /** Optional link to a ScoutingReport. null/undefined = not linked. */
  scoutingReportId?: string | null;
};

export type GameStat = {
  playerId: string;
  agent: string;
  acs: number;
  hsPercent: number;
  kills: number;
  deaths: number;
  assists: number;
  damageDelta: number;
  /** Average damage per round. Optional for backwards compatibility with games entered before this field existed. */
  adr?: number;
  kastPercent: number;
  firstKills: number;
  firstDeaths: number;
  multikills: number;
  /**
   * VLR Rating 2.0 estimate for this map. Derived from the game's tracker.gg
   * rawJson when games load (see utils/trackerDerived.ts) — never stored, so
   * games without a tracker import have none.
   */
  vlrRating?: number;
  /** Ability casts on this map. Derived from rawJson like vlrRating; never stored. */
  abilities?: AbilityCasts;
  /** Trade counts from the kill timeline (see utils/trades.ts). Derived from
   * rawJson like vlrRating; never stored. */
  trades?: TradeCounts;
};

/** One player's kills/deaths on a map and how many were traded within 5s.
 * `killsTraded` = our kills the enemy traded back; `deathsTraded` = our
 * deaths a teammate traded. First kills/deaths are each round's opener. */
export type TradeCounts = {
  kills: number;
  killsTraded: number;
  deaths: number;
  deathsTraded: number;
  firstKills: number;
  firstKillsTraded: number;
  firstDeaths: number;
  firstDeathsTraded: number;
};

/** Total casts per ability slot on one map (C/Q/E/X keybinds), plus the
 * rounds the player played so they can be put per round. */
export type AbilityCasts = {
  c: number;
  q: number;
  e: number;
  x: number;
  rounds: number;
};

export type Game = {
  id: string;
  seriesId: string;
  map: ValorantMap;
  date: string; // ISO yyyy-mm-dd
  /** 1-based position within its series; controls display order. */
  order?: number;
  /** Manual override; if rounds[] is filled, the score is derived from rounds. */
  scoreFor?: number;
  scoreAgainst?: number;
  startingSide?: Side;
  rounds?: Round[];
  stats: GameStat[];
  /** Verbatim JSON the game was imported from (e.g. tracker.gg's match response), kept so unparsed fields can be extracted retroactively later. */
  rawJson?: unknown;
};

/** A single agent composition: up to 5 agent names (slots may be ''). */
export type ScoutComp = string[];

/** A scouted opponent's profile for one map — the original, hand-entered
 * scouting format. Only reports made before the tracker.gg rework have these. */
export type ScoutMap = {
  map: ValorantMap;
  /** Opponent's wins/losses on this map, as recorded by the user. */
  wins: number;
  losses: number;
  /** Free-text note about the record, e.g. "3 wins are against golds". */
  note?: string;
  /** Up to 3 compositions the opponent runs on this map. */
  comps: ScoutComp[];
  /** Notes on the opponent's attack-side playstyle on this map. */
  attackNotes?: string;
  /** Notes on the opponent's defense-side playstyle on this map. */
  defenseNotes?: string;
};

/**
 * One opponent match, parsed from a tracker.gg match response when the user
 * uploads it to a scouting report. Shaped like a Game from the scouted team's
 * point of view, so the same stat and round helpers work on it. The raw
 * tracker JSON (~1 MB per match) is not kept.
 */
export type ScoutMatch = {
  /** tracker.gg match id — used to skip duplicates across uploaded files. */
  id: string;
  map: ValorantMap;
  date: string; // ISO yyyy-mm-dd
  startingSide?: Side;
  /** Every round, from the scouted team's side. */
  rounds: Round[];
  /**
   * The scouted team's five stat lines. `playerId` is the lowercased Riot ID.
   * Unlike Game stats, vlrRating, abilities and trades are stored here, since
   * there is no rawJson to derive them from later. (Older uploads without
   * trades get them from the heatmap points instead; see scoutGames.)
   */
  stats: GameStat[];
  /** Riot ID as tracker.gg displays it, keyed by playerId. */
  names: Record<string, string>;
  /** Kills by and deaths of the scouted team, for the per-map heatmap.
   * Missing on matches uploaded before scouting heatmaps existed. */
  heatmap?: {
    mapDetails: MapDetails;
    events: ScoutHeatEvent[];
  };
};

/** A heatmap point as stored on a ScoutMatch: the gameId is the match's own
 * id and the team is always the scouted one, so neither is repeated. */
export type ScoutHeatEvent = Omit<HeatmapEvent, 'gameId' | 'team'>;

export type ScoutingReport = {
  id: string;
  /** Opponent team name (required). */
  teamName: string;
  /** Optional label, e.g. "NECC week 4". */
  note?: string;
  /** ISO yyyy-mm-dd the report was created. Optional since reports made
   * before this field existed have none. */
  createdAt?: string;
  /** Optional owning roster; null/undefined means unassigned. */
  rosterId?: string | null;
  /**
   * Original-format reports only: hand-entered per-map records, comps and
   * notes. A report without `tags` is in that format (see isLegacyReport).
   */
  maps?: ScoutMap[] | null;
  /** The opponent's Riot IDs (name#tag), 5–10 of them. Always set (possibly
   * empty) on reports created since the tracker.gg rework. */
  tags?: string[] | null;
  /** Count matches played out to all 24 rounds (likely scrims). */
  includeMR24?: boolean;
  /** Fewest of `tags` on one team for a match to count (3–5). */
  minPlayers?: number;
  /** ISO yyyy-mm-dd: ignore matches before this. Unset = defaultScoutSince(). */
  since?: string | null;
  /** Uploaded opponent matches, deduplicated by tracker match id. */
  matches?: ScoutMatch[] | null;
  /** Free-form markdown at the bottom of the report: the user's own notes or
   * a pasted write-up. */
  notes?: string | null;
};

export type AppState = {
  rosters: Roster[];
  players: Player[];
  series: Series[];
  games: Game[];
  scoutingReports: ScoutingReport[];
};
