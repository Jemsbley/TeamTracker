import { create } from 'zustand';
import type {
  AppState,
  Game,
  GameStat,
  Player,
  Roster,
  ScoutingReport,
  Series,
} from './types';
import * as endpoints from './api/endpoints';
import { buildGuestSampleState } from './utils/guestSample';
import { reportWithCanonicalAgents, withCanonicalAgents } from './utils/agentName';
import { withTrackerDerived } from './utils/trackerDerived';
import { uid } from './utils/uid';
import { localISODate } from './utils/dates';
import { setKeepalive } from './api/client';
import { toast } from './toastStore';

export function sortSeriesGames(games: Game[]): Game[] {
  return [...games].sort((a, b) => {
    const ao = a.order ?? Infinity;
    const bo = b.order ?? Infinity;
    if (ao !== bo) return ao - bo;
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.id.localeCompare(b.id);
  });
}

type StoreActions = {
  /** Loaded via /me/state after auth. */
  hydrated: boolean;
  /** Pending background mutation count — used by the UI to show "Saving…". */
  pending: number;
  /** Last sync error surfaced to the user (e.g. server rejected an update). */
  syncError: string | null;

  /**
   * When an admin is viewing another user's data, this holds a label for the
   * banner. Null in normal (own-data) mode. In this mode the loaded rosters
   * have no `myRole`, so every edit control is gated off — the view is
   * read-only.
   */
  adminViewing: { userId: string; label: string } | null;

  /**
   * True while "window shopping" as a guest on locally-generated sample
   * data. No mutating action syncs to the server or changes state in this
   * mode — every one of them returns early when it's set.
   */
  guestMode: boolean;

  /** Hydrate from the server. Call once after authentication. */
  loadFromServer: () => Promise<void>;
  /** Load another user's data read-only (admin only). */
  loadUserStateAsAdmin: (userId: string, label: string) => Promise<void>;
  /** Leave admin-view mode and reload the admin's own data. */
  exitAdminView: () => Promise<void>;
  /** Populate local-only sample data for guest mode. No network calls. */
  loadGuestSample: () => void;
  /** Reset the in-memory state (used on logout). */
  clearLocal: () => void;

  // Rosters
  addRoster: (r: Omit<Roster, 'id'>) => Roster;
  updateRoster: (id: string, patch: Partial<Omit<Roster, 'id'>>) => void;
  /** Mark one roster primary and clear the flag on the rest. */
  setPrimaryRoster: (id: string) => void;
  removeRoster: (id: string) => void;

  // Players
  addPlayer: (p: Omit<Player, 'id'>) => Player;
  updatePlayer: (id: string, patch: Partial<Omit<Player, 'id'>>) => void;
  removePlayer: (id: string) => void;

  // Series
  addSeries: (s: Omit<Series, 'id'>) => Series;
  updateSeries: (id: string, patch: Partial<Omit<Series, 'id'>>) => void;
  removeSeries: (id: string) => void;

  // Games
  addGame: (g: Omit<Game, 'id'>) => Game;
  updateGame: (id: string, patch: Partial<Omit<Game, 'id'>>) => void;
  removeGame: (id: string) => void;

  // Scouting reports
  addScoutingReport: (r: Omit<ScoutingReport, 'id' | 'createdAt'>) => ScoutingReport;
  updateScoutingReport: (
    id: string,
    patch: Partial<Omit<ScoutingReport, 'id'>>
  ) => void;
  removeScoutingReport: (id: string) => void;

  clearAllData: () => void;
  /** Filter for a scoped data clear: unset fields mean "any". */
  clearFilteredData: (filter: {
    rosterId?: string;
    startDate?: string;
    endDate?: string;
  }) => { series: number; reports: number };
};

export type Store = AppState & StoreActions;

/** A game as the app reads it: agents under their canonical names (older
 * data may say "Kayo" for KAY/O), and stat lines filled in from the tracker
 * response (VLR rating, ability casts, repaired ADR). */
function normalizeGame(game: Game): Game {
  return withTrackerDerived(withCanonicalAgents(game));
}

/** Applied wherever state enters the store, so it covers data stored before
 * those fields were parsed or names changed. */
function withDerived(state: AppState): AppState {
  return {
    ...state,
    games: state.games.map(normalizeGame),
    scoutingReports: state.scoutingReports.map(reportWithCanonicalAgents),
  };
}

const empty: AppState = {
  rosters: [],
  players: [],
  series: [],
  games: [],
  scoutingReports: [],
};

/**
 * Wrap a background sync call with the pending/error machinery. All actions
 * are optimistic: local state is mutated synchronously before this fires.
 * On failure the change is rolled back (`onError`) and a toast says so, with
 * a Retry button when `retry` is given (it should redo the whole change).
 */
export function runSync(promise: Promise<unknown>, onError?: () => void, retry?: () => void) {
  useStore.setState((s) => ({ pending: s.pending + 1 }));
  promise
    .catch((e: Error) => {
      console.error('Sync error:', e);
      useStore.setState({ syncError: e.message });
      onError?.();
      toast({
        kind: 'error',
        message: `Couldn't save your change: ${e.message}`,
        ...(retry ? { action: { label: 'Retry', onClick: retry } } : {}),
      });
    })
    .finally(() => {
      useStore.setState((s) => ({ pending: Math.max(0, s.pending - 1) }));
    });
}

/* ------------------------------------------------------------ undoable deletes */

/** How long a delete can be undone before it's sent to the server. */
export const UNDO_WINDOW_MS = 6000;

const pendingDeletes = new Map<string, { timer: ReturnType<typeof setTimeout>; send: () => void }>();

/**
 * A delete that's already applied locally but waits UNDO_WINDOW_MS before
 * reaching the server, behind a toast with an Undo button. `restore` puts the
 * items back (used for Undo and for a failed request); `retry` redoes the
 * whole delete.
 */
function deferDelete(opts: {
  key: string;
  message: string;
  request: () => Promise<unknown>;
  restore: () => void;
  retry: () => void;
}) {
  const send = () => {
    pendingDeletes.delete(opts.key);
    runSync(opts.request(), opts.restore, opts.retry);
  };
  pendingDeletes.set(opts.key, { timer: setTimeout(send, UNDO_WINDOW_MS), send });
  toast({
    message: opts.message,
    duration: UNDO_WINDOW_MS,
    action: {
      label: 'Undo',
      onClick: () => {
        const pending = pendingDeletes.get(opts.key);
        if (!pending) return; // already sent
        clearTimeout(pending.timer);
        pendingDeletes.delete(opts.key);
        opts.restore();
      },
    },
  });
}

/** Send every delete still in its undo window now (page closing, logout). */
export function flushPendingDeletes() {
  for (const { timer, send } of [...pendingDeletes.values()]) {
    clearTimeout(timer);
    send();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (pendingDeletes.size === 0) return;
    setKeepalive(true);
    flushPendingDeletes();
    setKeepalive(false);
  });
}

/** Stat lines have no id of their own; key them by player + agent. */
const withLineId = (st: GameStat) => ({ ...st, id: `${st.playerId}|${st.agent}` });
const stripLineId = ({ id: _id, ...st }: GameStat & { id: string }): GameStat => st;

/** Put `removed` items back into `current`, at their places in `original`,
 * keeping anything added or changed since. */
function reinsert<T extends { id: string }>(current: T[], removed: T[], original: T[]): T[] {
  const currentById = new Map(current.map((x) => [x.id, x]));
  const removedIds = new Set(removed.map((x) => x.id));
  const out: T[] = [];
  for (const o of original) {
    const now = currentById.get(o.id);
    if (now) {
      out.push(now);
      currentById.delete(o.id);
    } else if (removedIds.has(o.id)) {
      out.push(o);
    }
  }
  return [...out, ...currentById.values()];
}

export const useStore = create<Store>()((set, get) => ({
  ...empty,
  hydrated: false,
  pending: 0,
  syncError: null,
  adminViewing: null,
  guestMode: false,

  loadFromServer: async () => {
    const state = withDerived(await endpoints.me.state());
    set({ ...state, hydrated: true, syncError: null, adminViewing: null, guestMode: false });
  },
  loadUserStateAsAdmin: async (userId, label) => {
    const state = withDerived((await endpoints.admin.userState(userId)).state);
    set({ ...state, hydrated: true, syncError: null, adminViewing: { userId, label } });
  },
  exitAdminView: async () => {
    const state = withDerived(await endpoints.me.state());
    set({ ...state, hydrated: true, syncError: null, adminViewing: null });
  },
  loadGuestSample: () => {
    const state = withDerived(buildGuestSampleState());
    set({ ...state, hydrated: true, syncError: null, adminViewing: null, guestMode: true });
  },
  clearLocal: () => {
    // Forget deletes still in their undo window: the data they'd remove is
    // being dropped too. (Logout sends them first; see authStore.)
    for (const { timer } of pendingDeletes.values()) clearTimeout(timer);
    pendingDeletes.clear();
    set({
      ...empty,
      hydrated: false,
      pending: 0,
      syncError: null,
      adminViewing: null,
      guestMode: false,
    });
  },

  addRoster: (r) => {
    if (get().guestMode) return { id: uid(), myRole: 'owner', ...r };
    // The creator is always the owner; reflect that locally so edit controls
    // are enabled before the create round-trip returns.
    const roster: Roster = { id: uid(), myRole: 'owner', ...r };
    const attempt = () => {
      set((s) => ({ rosters: [...s.rosters.filter((x) => x.id !== roster.id), roster] }));
      runSync(
        endpoints.rosters.create(roster),
        () => set((s) => ({ rosters: s.rosters.filter((x) => x.id !== roster.id) })),
        attempt
      );
    };
    attempt();
    return roster;
  },
  updateRoster: (id, patch) => {
    if (get().guestMode) return;
    const before = get().rosters.find((r) => r.id === id);
    set((s) => ({
      rosters: s.rosters.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
    runSync(
      endpoints.rosters.update(id, patch),
      () => {
        if (before) {
          set((s) => ({
            rosters: s.rosters.map((r) => (r.id === id ? before : r)),
          }));
        }
      },
      () => get().updateRoster(id, patch)
    );
  },
  setPrimaryRoster: (id) => {
    if (get().guestMode) return;
    const before = get().rosters;
    if (!before.some((r) => r.id === id)) return;
    // Optimistically mirror the server: exactly one roster is primary. The
    // server unsets the others when it receives isPrimary: true, so we only
    // need to sync this one PATCH.
    set((s) => ({
      rosters: s.rosters.map((r) => ({ ...r, isPrimary: r.id === id })),
    }));
    runSync(
      endpoints.rosters.update(id, { isPrimary: true }),
      () => set(() => ({ rosters: before })),
      () => get().setPrimaryRoster(id)
    );
  },
  removeRoster: (id) => {
    if (get().guestMode) return;
    const snapshot = get();
    // Mirror the server: don't let the user delete their last owned roster.
    const owned = snapshot.rosters.filter((r) => r.myRole === 'owner');
    if (owned.length <= 1 && owned.some((r) => r.id === id)) return;
    const roster = snapshot.rosters.find((r) => r.id === id);
    if (!roster) return;
    const removedPlayers = snapshot.players.filter((p) => p.rosterId === id);
    const removedSeries = snapshot.series.filter((x) => x.rosterId === id);
    const removedSeriesIds = new Set(removedSeries.map((x) => x.id));
    const removedGames = snapshot.games.filter((g) => removedSeriesIds.has(g.seriesId));
    set((s) => ({
      rosters: s.rosters.filter((r) => r.id !== id),
      players: s.players.filter((p) => p.rosterId !== id),
      series: s.series.filter((x) => x.rosterId !== id),
      games: s.games.filter((g) => !removedSeriesIds.has(g.seriesId)),
    }));
    deferDelete({
      key: `roster:${id}`,
      message: `Roster "${roster.name}" deleted`,
      request: () => endpoints.rosters.remove(id),
      restore: () =>
        set((s) => ({
          rosters: reinsert(s.rosters, [roster], snapshot.rosters),
          players: reinsert(s.players, removedPlayers, snapshot.players),
          series: reinsert(s.series, removedSeries, snapshot.series),
          games: reinsert(s.games, removedGames, snapshot.games),
        })),
      retry: () => get().removeRoster(id),
    });
  },

  addPlayer: (p) => {
    if (get().guestMode) return { id: uid(), ...p };
    const player: Player = { id: uid(), ...p };
    const attempt = () => {
      set((s) => ({ players: [...s.players.filter((x) => x.id !== player.id), player] }));
      runSync(
        endpoints.players.create(player),
        () => set((s) => ({ players: s.players.filter((x) => x.id !== player.id) })),
        attempt
      );
    };
    attempt();
    return player;
  },
  updatePlayer: (id, patch) => {
    if (get().guestMode) return;
    const before = get().players.find((p) => p.id === id);
    set((s) => ({
      players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
    runSync(
      endpoints.players.update(id, patch),
      () => {
        if (before) {
          set((s) => ({
            players: s.players.map((p) => (p.id === id ? before : p)),
          }));
        }
      },
      () => get().updatePlayer(id, patch)
    );
  },
  removePlayer: (id) => {
    if (get().guestMode) return;
    const snapshot = get();
    const player = snapshot.players.find((p) => p.id === id);
    if (!player) return;
    // Their stat lines, per game, to put back on undo.
    const removedLines = new Map<string, GameStat[]>();
    for (const g of snapshot.games) {
      const lines = g.stats.filter((st) => st.playerId === id);
      if (lines.length > 0) removedLines.set(g.id, lines);
    }
    set((s) => ({
      players: s.players.filter((p) => p.id !== id),
      games: s.games.map((g) =>
        removedLines.has(g.id) ? { ...g, stats: g.stats.filter((st) => st.playerId !== id) } : g
      ),
    }));
    deferDelete({
      key: `player:${id}`,
      message: `${player.name} removed`,
      request: () => endpoints.players.remove(id),
      restore: () =>
        set((s) => ({
          players: reinsert(s.players, [player], snapshot.players),
          games: s.games.map((g) => {
            const lines = removedLines.get(g.id);
            if (!lines) return g;
            const original = snapshot.games.find((x) => x.id === g.id)!;
            return { ...g, stats: reinsert(g.stats.map(withLineId), lines.map(withLineId), original.stats.map(withLineId)).map(stripLineId) };
          }),
        })),
      retry: () => get().removePlayer(id),
    });
  },

  addSeries: (sIn) => {
    if (get().guestMode) return { id: uid(), ...sIn };
    const series: Series = { id: uid(), ...sIn };
    const attempt = () => {
      set((s) => ({ series: [...s.series.filter((x) => x.id !== series.id), series] }));
      runSync(
        endpoints.series.create(series),
        () => set((s) => ({ series: s.series.filter((x) => x.id !== series.id) })),
        attempt
      );
    };
    attempt();
    return series;
  },
  updateSeries: (id, patch) => {
    if (get().guestMode) return;
    const before = get().series.find((x) => x.id === id);
    set((s) => ({
      series: s.series.map((x) => (x.id === id ? { ...x, ...patch } : x)),
    }));
    runSync(
      endpoints.series.update(id, patch),
      () => {
        if (before) {
          set((s) => ({
            series: s.series.map((x) => (x.id === id ? before : x)),
          }));
        }
      },
      () => get().updateSeries(id, patch)
    );
  },
  removeSeries: (id) => {
    if (get().guestMode) return;
    const snapshot = get();
    const series = snapshot.series.find((x) => x.id === id);
    if (!series) return;
    const removedGames = snapshot.games.filter((g) => g.seriesId === id);
    set((s) => ({
      series: s.series.filter((x) => x.id !== id),
      games: s.games.filter((g) => g.seriesId !== id),
    }));
    deferDelete({
      key: `series:${id}`,
      message: `Series vs. ${series.opponent} deleted`,
      request: () => endpoints.series.remove(id),
      restore: () =>
        set((s) => ({
          series: reinsert(s.series, [series], snapshot.series),
          games: reinsert(s.games, removedGames, snapshot.games),
        })),
      retry: () => get().removeSeries(id),
    });
  },

  addGame: (gIn) => {
    if (get().guestMode) return { id: uid(), ...gIn };
    let added: Game | null = null;
    set((s) => {
      const seriesGames = s.games.filter((g) => g.seriesId === gIn.seriesId);
      const sorted = sortSeriesGames(seriesGames);
      const idToOrder = new Map(sorted.map((g, i) => [g.id, i + 1]));
      const newGame: Game = normalizeGame({
        id: uid(),
        ...gIn,
        order: sorted.length + 1,
      });
      added = newGame;
      const normalized = s.games.map((g) =>
        idToOrder.has(g.id) ? { ...g, order: idToOrder.get(g.id)! } : g
      );
      return { games: [...normalized, newGame] };
    });
    const newGame = added!;
    const send = () =>
      runSync(
        endpoints.games.create(newGame),
        () => set((s) => ({ games: s.games.filter((g) => g.id !== newGame.id) })),
        () => {
          set((s) => ({ games: [...s.games.filter((g) => g.id !== newGame.id), newGame] }));
          send();
        }
      );
    send();
    return newGame;
  },
  updateGame: (id, patch) => {
    if (get().guestMode) return;
    const before = get().games.find((g) => g.id === id);
    set((s) => ({
      games: s.games.map((g) => (g.id === id ? normalizeGame({ ...g, ...patch }) : g)),
    }));
    runSync(
      endpoints.games.update(id, patch),
      () => {
        if (before) {
          set((s) => ({
            games: s.games.map((g) => (g.id === id ? before : g)),
          }));
        }
      },
      () => get().updateGame(id, patch)
    );
  },
  removeGame: (id) => {
    if (get().guestMode) return;
    const original = get().games;
    const before = original.find((g) => g.id === id);
    if (!before) return;
    set((s) => ({ games: s.games.filter((g) => g.id !== id) }));
    deferDelete({
      key: `game:${id}`,
      message: `${before.map} deleted`,
      request: () => endpoints.games.remove(id),
      restore: () => set((s) => ({ games: reinsert(s.games, [before], original) })),
      retry: () => get().removeGame(id),
    });
  },

  addScoutingReport: (rIn) => {
    if (get().guestMode) {
      return {
        id: uid(),
        createdAt: localISODate(),
        ...rIn,
      };
    }
    const report: ScoutingReport = {
      id: uid(),
      createdAt: localISODate(),
      ...rIn,
    };
    const attempt = () => {
      set((s) => ({
        scoutingReports: [...s.scoutingReports.filter((x) => x.id !== report.id), report],
      }));
      runSync(
        endpoints.scoutingReports.create(report),
        () =>
          set((s) => ({
            scoutingReports: s.scoutingReports.filter((x) => x.id !== report.id),
          })),
        attempt
      );
    };
    attempt();
    return report;
  },
  updateScoutingReport: (id, patch) => {
    if (get().guestMode) return;
    const before = get().scoutingReports.find((r) => r.id === id);
    set((s) => ({
      scoutingReports: s.scoutingReports.map((r) =>
        r.id === id ? { ...r, ...patch } : r
      ),
    }));
    runSync(
      endpoints.scoutingReports.update(id, patch),
      () => {
        if (before) {
          set((s) => ({
            scoutingReports: s.scoutingReports.map((r) =>
              r.id === id ? before : r
            ),
          }));
        }
      },
      () => get().updateScoutingReport(id, patch)
    );
  },
  removeScoutingReport: (id) => {
    if (get().guestMode) return;
    const original = get().scoutingReports;
    const before = original.find((r) => r.id === id);
    if (!before) return;
    set((s) => ({
      scoutingReports: s.scoutingReports.filter((r) => r.id !== id),
    }));
    deferDelete({
      key: `report:${id}`,
      message: `Scouting report for ${before.teamName} deleted`,
      request: () => endpoints.scoutingReports.remove(id),
      restore: () =>
        set((s) => ({ scoutingReports: reinsert(s.scoutingReports, [before], original) })),
      retry: () => get().removeScoutingReport(id),
    });
  },

  clearAllData: () => {
    if (get().guestMode) return;
    const snapshot = get();
    // Only rosters this user owns — never delete data belonging to a roster
    // they're just a member of. Deleting a roster cascades its players,
    // series, games, and scouting reports server-side. This intentionally
    // wipes down to zero rosters (unlike removeRoster), so it goes through a
    // dedicated endpoint rather than one DELETE /rosters/:id per roster.
    const ownedIds = new Set(
      snapshot.rosters.filter((r) => r.myRole === 'owner').map((r) => r.id)
    );
    set((s) => ({
      rosters: s.rosters.filter((r) => !ownedIds.has(r.id)),
      players: s.players.filter((p) => !ownedIds.has(p.rosterId)),
      series: s.series.filter((x) => !ownedIds.has(x.rosterId)),
      games: s.games.filter((g) => {
        const series = snapshot.series.find((x) => x.id === g.seriesId);
        return !series || !ownedIds.has(series.rosterId);
      }),
      // Unattached (personal) scouting reports are also wiped server-side;
      // roster-attached ones are cascaded by their roster's deletion.
      scoutingReports: s.scoutingReports.filter(
        (r) => r.rosterId && !ownedIds.has(r.rosterId)
      ),
    }));
    runSync(endpoints.me.clearData(), () =>
      set(() => ({
        rosters: snapshot.rosters,
        players: snapshot.players,
        series: snapshot.series,
        games: snapshot.games,
        scoutingReports: snapshot.scoutingReports,
      }))
    );
  },

  clearFilteredData: (filter) => {
    if (get().guestMode) return { series: 0, reports: 0 };
    const snapshot = get();
    const dateInRange = (date: string) =>
      (!filter.startDate || date >= filter.startDate) &&
      (!filter.endDate || date <= filter.endDate);
    const seriesToRemove = snapshot.series.filter(
      (x) =>
        (!filter.rosterId || x.rosterId === filter.rosterId) &&
        dateInRange(x.date)
    );
    const reportsToRemove = snapshot.scoutingReports.filter(
      (r) =>
        (!filter.rosterId || r.rosterId === filter.rosterId) &&
        (!filter.startDate && !filter.endDate
          ? true
          : !!r.createdAt && dateInRange(r.createdAt))
    );
    const removedSeriesIds = new Set(seriesToRemove.map((x) => x.id));
    const removedReportIds = new Set(reportsToRemove.map((r) => r.id));
    set((s) => ({
      series: s.series.filter((x) => !removedSeriesIds.has(x.id)),
      games: s.games.filter((g) => !removedSeriesIds.has(g.seriesId)),
      scoutingReports: s.scoutingReports.filter(
        (r) => !removedReportIds.has(r.id)
      ),
    }));
    runSync(
      Promise.all([
        ...seriesToRemove.map((x) => endpoints.series.remove(x.id)),
        ...reportsToRemove.map((r) => endpoints.scoutingReports.remove(r.id)),
      ]),
      () =>
        set(() => ({
          series: snapshot.series,
          games: snapshot.games,
          scoutingReports: snapshot.scoutingReports,
        }))
    );
    return { series: seriesToRemove.length, reports: reportsToRemove.length };
  },
}));

/** Minimal slice the permission selectors need; full Store satisfies it. */
export type GateState = Pick<Store, 'rosters' | 'series' | 'adminViewing' | 'guestMode'>;

/**
 * Whether the current user may edit data on the given roster. Owners and
 * editors can; viewers, admin read-only views, and guest mode (myRole
 * undefined in all three) cannot.
 */
export function canEditRoster(state: GateState, rosterId: string | undefined): boolean {
  if (state.adminViewing || state.guestMode) return false;
  const role = state.rosters.find((r) => r.id === rosterId)?.myRole;
  return role === 'owner' || role === 'editor';
}

/** Whether the current user owns the roster (for owner-only controls). */
export function isRosterOwner(state: GateState, rosterId: string | undefined): boolean {
  if (state.adminViewing || state.guestMode) return false;
  return state.rosters.find((r) => r.id === rosterId)?.myRole === 'owner';
}

/** Edit-permission for a series, resolved through its roster. */
export function canEditSeries(state: GateState, seriesId: string | undefined): boolean {
  const rosterId = state.series.find((s) => s.id === seriesId)?.rosterId;
  return canEditRoster(state, rosterId);
}

export function newBlankStat(playerId = '', agent = ''): GameStat {
  return {
    playerId,
    agent,
    acs: 0,
    hsPercent: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    damageDelta: 0,
    adr: 0,
    kastPercent: 0,
    firstKills: 0,
    firstDeaths: 0,
    multikills: 0,
  };
}
