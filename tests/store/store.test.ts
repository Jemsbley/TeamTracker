import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  canEditRoster,
  canEditSeries,
  flushPendingDeletes,
  isRosterOwner,
  UNDO_WINDOW_MS,
  useStore,
  type GateState,
} from '../../src/store';
import { useToastStore } from '../../src/toastStore';
import type { AppState } from '../../src/types';
import { fixtureState, requestBody, requests } from '../fixtures';
import { flushPromises, loadState, mockApi, resetApp } from '../helpers';

const s = () => useStore.getState();
const ok = () => ({});
const fail = { status: 500, body: { error: 'Server said no' } };

/** The parts of the store that hold data, for before/after comparisons.
 * Sorted by id: a rolled-back delete re-appends the item, so array position
 * isn't part of what a rollback restores. */
function data(): AppState {
  const byId = <T extends { id: string }>(xs: T[]) =>
    [...xs].sort((a, b) => a.id.localeCompare(b.id));
  const { rosters, players, series, games, scoutingReports } = s();
  return {
    rosters: byId(rosters),
    players: byId(players),
    series: byId(series),
    games: byId(games),
    scoutingReports: byId(scoutingReports),
  };
}

beforeEach(() => {
  resetApp();
  loadState(fixtureState());
  // runSync logs every failed sync; the failures here are on purpose.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

type Case = {
  name: string;
  route: string;
  act: () => void;
  /** Holds right after the action, before the request settles. */
  applied: () => void;
  /** Deletes wait out an undo window before the request goes out. */
  deferred?: boolean;
};

const cases: Case[] = [
  {
    name: 'addRoster',
    route: 'POST /rosters',
    act: () => s().addRoster({ name: 'New team' }),
    applied: () => {
      const r = s().rosters.find((x) => x.name === 'New team');
      expect(r).toBeDefined();
      // The creator owns it, so edit controls work before the server answers.
      expect(r?.myRole).toBe('owner');
    },
  },
  {
    name: 'updateRoster',
    route: 'PATCH /rosters/r1',
    act: () => s().updateRoster('r1', { name: 'Renamed' }),
    applied: () => expect(s().rosters.find((r) => r.id === 'r1')?.name).toBe('Renamed'),
  },
  {
    name: 'setPrimaryRoster',
    route: 'PATCH /rosters/r2',
    act: () => s().setPrimaryRoster('r2'),
    applied: () =>
      expect(s().rosters.filter((r) => r.isPrimary).map((r) => r.id)).toEqual(['r2']),
  },
  {
    name: 'removeRoster',
    deferred: true,
    route: 'DELETE /rosters/r2',
    act: () => s().removeRoster('r2'),
    applied: () => {
      expect(s().rosters.map((r) => r.id)).not.toContain('r2');
      expect(s().players.map((p) => p.id)).not.toContain('p4');
      expect(s().series.map((x) => x.id)).not.toContain('s3');
      expect(s().games.map((g) => g.id)).not.toContain('g4');
    },
  },
  {
    name: 'addPlayer',
    route: 'POST /players',
    act: () => s().addPlayer({ rosterId: 'r1', name: 'Echo', isMainRoster: true }),
    applied: () => expect(s().players.map((p) => p.name)).toContain('Echo'),
  },
  {
    name: 'updatePlayer',
    route: 'PATCH /players/p1',
    act: () => s().updatePlayer('p1', { isMainRoster: false }),
    applied: () => expect(s().players.find((p) => p.id === 'p1')?.isMainRoster).toBe(false),
  },
  {
    name: 'removePlayer',
    deferred: true,
    route: 'DELETE /players/p1',
    act: () => s().removePlayer('p1'),
    applied: () => expect(s().players.map((p) => p.id)).not.toContain('p1'),
  },
  {
    name: 'addSeries',
    route: 'POST /series',
    act: () => s().addSeries({ rosterId: 'r1', opponent: 'Harvard', date: '2026-12-01' }),
    applied: () => expect(s().series.map((x) => x.opponent)).toContain('Harvard'),
  },
  {
    name: 'updateSeries',
    route: 'PATCH /series/s1',
    act: () => s().updateSeries('s1', { opponent: 'MIT Esports' }),
    applied: () => expect(s().series.find((x) => x.id === 's1')?.opponent).toBe('MIT Esports'),
  },
  {
    name: 'removeSeries',
    deferred: true,
    route: 'DELETE /series/s1',
    act: () => s().removeSeries('s1'),
    applied: () => {
      expect(s().series.map((x) => x.id)).not.toContain('s1');
      // Its games go with it.
      expect(s().games.map((g) => g.id)).not.toContain('g1');
      expect(s().games.map((g) => g.id)).not.toContain('g2');
    },
  },
  {
    name: 'addGame',
    route: 'POST /games',
    act: () => s().addGame({ seriesId: 's1', map: 'Lotus', date: '2026-10-01', stats: [] }),
    applied: () => {
      const added = s().games.find((g) => g.seriesId === 's1' && g.map === 'Lotus');
      // Appended after the series' existing two maps.
      expect(added?.order).toBe(3);
    },
  },
  {
    name: 'updateGame',
    route: 'PATCH /games/g1',
    act: () => s().updateGame('g1', { scoreFor: 9 }),
    applied: () => expect(s().games.find((g) => g.id === 'g1')?.scoreFor).toBe(9),
  },
  {
    name: 'removeGame',
    deferred: true,
    route: 'DELETE /games/g1',
    act: () => s().removeGame('g1'),
    applied: () => expect(s().games.map((g) => g.id)).not.toContain('g1'),
  },
  {
    name: 'addScoutingReport',
    route: 'POST /scouting-reports',
    act: () => s().addScoutingReport({ teamName: 'Brandeis', rosterId: 'r1', tags: [] }),
    applied: () => expect(s().scoutingReports.map((r) => r.teamName)).toContain('Brandeis'),
  },
  {
    name: 'updateScoutingReport',
    route: 'PATCH /scouting-reports/sr1',
    act: () => s().updateScoutingReport('sr1', { note: 'Week 4' }),
    applied: () => expect(s().scoutingReports.find((r) => r.id === 'sr1')?.note).toBe('Week 4'),
  },
  {
    name: 'removeScoutingReport',
    deferred: true,
    route: 'DELETE /scouting-reports/sr1',
    act: () => s().removeScoutingReport('sr1'),
    applied: () => expect(s().scoutingReports.map((r) => r.id)).not.toContain('sr1'),
  },
  {
    name: 'clearAllData',
    route: 'DELETE /me/data',
    act: () => s().clearAllData(),
    applied: () => {
      // Owned rosters go; the one we only view stays, with its data.
      expect(s().rosters.map((r) => r.id)).toEqual(['r3']);
      expect(s().series.map((x) => x.id)).toEqual(['s4']);
      expect(s().games.map((g) => g.id)).toEqual(['g5']);
      expect(s().players).toEqual([]);
      expect(s().scoutingReports).toEqual([]);
    },
  },
];

describe('store mutations', () => {
  describe.each(cases)('$name', ({ route, act, applied, deferred }) => {
    it('applies at once and calls the API', async () => {
      const api = mockApi({ [route]: ok });
      act();
      applied();
      if (deferred) {
        // Nothing is sent during the undo window.
        await flushPromises();
        expect(requests(api)).toEqual([]);
        expect(s().pending).toBe(0);
        flushPendingDeletes();
      }
      expect(s().pending).toBe(1);
      await flushPromises();
      expect(requests(api)).toEqual([route]);
      expect(s().pending).toBe(0);
      expect(s().syncError).toBeNull();
      applied();
    });

    it('rolls back and reports the error when the API fails', async () => {
      const before = data();
      mockApi({ [route]: fail });
      act();
      applied();
      if (deferred) flushPendingDeletes();
      await flushPromises();
      expect(s().syncError).toBe('Server said no');
      expect(s().pending).toBe(0);
      expect(data()).toEqual(before);
      // …and says so, with a Retry button.
      const t = useToastStore.getState().toasts.slice(-1)[0];
      // (A failed data wipe isn't retried from a toast: that stays deliberate.)
      expect(t).toMatchObject(
        route === 'DELETE /me/data' ? { kind: 'error' } : { kind: 'error', action: { label: 'Retry' } }
      );
      expect(t?.message).toContain('Server said no');
    });

    it('does nothing in guest mode', async () => {
      useStore.setState({ guestMode: true });
      const before = data();
      act();
      await flushPromises();
      expect(data()).toEqual(before);
      expect(fetch).not.toHaveBeenCalled();
      expect(s().pending).toBe(0);
    });
  });

  it('sends the patch as the request body', async () => {
    const api = mockApi({ 'PATCH /series/s1': ok });
    s().updateSeries('s1', { opponent: 'MIT Esports', notes: 'GG' });
    await flushPromises();
    expect(requestBody(api)).toEqual({ opponent: 'MIT Esports', notes: 'GG' });
  });

  it('creates with the same id the store holds', async () => {
    const api = mockApi({ 'POST /players': ok });
    const p = s().addPlayer({ rosterId: 'r1', name: 'Echo', isMainRoster: false });
    await flushPromises();
    expect(requestBody(api)).toMatchObject({ id: p.id, name: 'Echo', rosterId: 'r1' });
  });

  it('setPrimaryRoster only sends isPrimary: true for the chosen roster', async () => {
    const api = mockApi({ 'PATCH /rosters/r2': ok });
    s().setPrimaryRoster('r2');
    await flushPromises();
    expect(requestBody(api)).toEqual({ isPrimary: true });
  });

  it('removeRoster refuses to delete the last roster you own', () => {
    loadState({
      ...fixtureState(),
      rosters: fixtureState().rosters.filter((r) => r.id !== 'r2'),
    });
    s().removeRoster('r1');
    expect(s().rosters.map((r) => r.id)).toContain('r1');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('removePlayer strips their stat lines from every game', () => {
    mockApi({ 'DELETE /players/p1': ok });
    s().removePlayer('p1');
    for (const g of s().games) {
      expect(g.stats.map((x) => x.playerId)).not.toContain('p1');
    }
    // Teammates' lines stay.
    expect(s().games.find((g) => g.id === 'g1')?.stats.map((x) => x.playerId)).toEqual([
      'p2',
      'p3',
    ]);
  });

  it('removePlayer restores the stripped stats on failure', async () => {
    mockApi({ 'DELETE /players/p1': fail });
    const games = s().games;
    s().removePlayer('p1');
    flushPendingDeletes();
    await flushPromises();
    expect(s().games).toEqual(games);
  });

  it('a removed game comes back on failure', async () => {
    mockApi({ 'DELETE /games/g2': fail });
    const games = s().games;
    s().removeGame('g2');
    expect(s().games.find((g) => g.id === 'g2')).toBeUndefined();
    flushPendingDeletes();
    await flushPromises();
    // Back in its original place, not appended.
    expect(s().games).toEqual(games);
  });

  it('Retry on a failed save redoes the change', async () => {
    let calls = 0;
    mockApi({
      'PATCH /series/s1': () => {
        calls += 1;
        if (calls === 1) throw new Error('flaky');
        return {};
      },
    });
    // The first attempt fails (the stub throws, so fetch rejects).
    s().updateSeries('s1', { opponent: 'MIT Esports' });
    await flushPromises();
    expect(s().series.find((x) => x.id === 's1')?.opponent).not.toBe('MIT Esports');
    const retry = useToastStore.getState().toasts.slice(-1)[0]?.action;
    expect(retry?.label).toBe('Retry');
    retry!.onClick();
    expect(s().series.find((x) => x.id === 's1')?.opponent).toBe('MIT Esports');
    await flushPromises();
    expect(calls).toBe(2);
    expect(s().series.find((x) => x.id === 's1')?.opponent).toBe('MIT Esports');
  });

  it('addGame renumbers the series so orders stay 1..n', () => {
    loadState({
      ...fixtureState(),
      games: fixtureState().games.map((g) => (g.id === 'g2' ? { ...g, order: 7 } : g)),
    });
    mockApi({ 'POST /games': ok });
    const added = s().addGame({ seriesId: 's1', map: 'Lotus', date: '2026-10-01', stats: [] });
    const orders = s()
      .games.filter((g) => g.seriesId === 's1')
      .map((g) => [g.id === added.id ? 'new' : g.id, g.order]);
    expect(orders).toEqual([
      ['g1', 1],
      ['g2', 2],
      ['new', 3],
    ]);
  });

  it('guest-mode creates hand back an object without storing it', () => {
    useStore.setState({ guestMode: true });
    const r = s().addRoster({ name: 'Ghost' });
    expect(r.name).toBe('Ghost');
    expect(s().rosters.map((x) => x.name)).not.toContain('Ghost');
  });
});

describe('clearFilteredData', () => {
  it('deletes only the chosen roster’s series, games and reports', async () => {
    const api = mockApi({
      'DELETE /series/s1': ok,
      'DELETE /series/s2': ok,
      'DELETE /scouting-reports/sr1': ok,
      'DELETE /scouting-reports/sr4': ok,
    });
    const result = s().clearFilteredData({ rosterId: 'r1' });
    expect(result).toEqual({ series: 2, reports: 2 });
    expect(s().series.map((x) => x.id)).toEqual(['s3', 's4']);
    expect(s().games.map((g) => g.id)).toEqual(['g4', 'g5']);
    expect(s().scoutingReports.map((r) => r.id)).toEqual(['sr2', 'sr3']);
    // Rosters and players are kept.
    expect(s().rosters).toHaveLength(3);
    expect(s().players).toHaveLength(4);
    await flushPromises();
    expect(requests(api).sort()).toEqual([
      'DELETE /scouting-reports/sr1',
      'DELETE /scouting-reports/sr4',
      'DELETE /series/s1',
      'DELETE /series/s2',
    ]);
    expect(s().syncError).toBeNull();
  });

  it('filters by an inclusive date range, skipping reports without a date', () => {
    mockApi({
      'DELETE /series/s2': ok,
      'DELETE /series/s4': ok,
      'DELETE /scouting-reports/sr3': ok,
    });
    const result = s().clearFilteredData({ startDate: '2026-11-01', endDate: '2026-11-15' });
    expect(result).toEqual({ series: 2, reports: 1 });
    expect(s().series.map((x) => x.id)).toEqual(['s1', 's3']);
    // sr4 has no createdAt, so a date-scoped clear leaves it alone.
    expect(s().scoutingReports.map((r) => r.id)).toEqual(['sr1', 'sr2', 'sr4']);
  });

  it('combines roster and date', () => {
    mockApi({ 'DELETE /series/s2': ok });
    const result = s().clearFilteredData({ rosterId: 'r1', startDate: '2026-11-01' });
    expect(result).toEqual({ series: 1, reports: 0 });
    expect(s().series.map((x) => x.id)).toEqual(['s1', 's3', 's4']);
  });

  it('restores everything if any delete fails', async () => {
    const before = data();
    mockApi({ 'DELETE /series/s1': ok, 'DELETE /series/s2': fail });
    s().clearFilteredData({ rosterId: 'r1', startDate: '2026-09-01' });
    await flushPromises();
    expect(s().syncError).toBe('Server said no');
    expect(data()).toEqual(before);
  });

  it('is a no-op in guest mode', () => {
    useStore.setState({ guestMode: true });
    expect(s().clearFilteredData({ rosterId: 'r1' })).toEqual({ series: 0, reports: 0 });
    expect(s().series).toHaveLength(4);
  });
});

describe('loading data', () => {
  it('loadFromServer hydrates and leaves guest/admin mode', async () => {
    useStore.setState({ guestMode: true, hydrated: false });
    mockApi({ 'GET /me/state': () => ({ ...fixtureState(), rosters: [{ id: 'x', name: 'X' }] }) });
    await s().loadFromServer();
    expect(s().hydrated).toBe(true);
    expect(s().guestMode).toBe(false);
    expect(s().adminViewing).toBeNull();
    expect(s().rosters.map((r) => r.id)).toEqual(['x']);
  });

  it('loadUserStateAsAdmin marks the view as someone else’s', async () => {
    mockApi({
      'GET /admin/users/u9/state': () => ({ user: { id: 'u9' }, state: fixtureState() }),
    });
    await s().loadUserStateAsAdmin('u9', 'Coach');
    expect(s().adminViewing).toEqual({ userId: 'u9', label: 'Coach' });
  });

  it('exitAdminView reloads your own data', async () => {
    useStore.setState({ adminViewing: { userId: 'u9', label: 'Coach' } });
    mockApi({ 'GET /me/state': () => fixtureState() });
    await s().exitAdminView();
    expect(s().adminViewing).toBeNull();
  });

  it('clearLocal empties everything', () => {
    s().clearLocal();
    expect(data()).toEqual({ rosters: [], players: [], series: [], games: [], scoutingReports: [] });
    expect(s().hydrated).toBe(false);
  });

  it('loadGuestSample turns on guest mode without any request', () => {
    s().loadGuestSample();
    expect(s().guestMode).toBe(true);
    expect(s().rosters.length).toBeGreaterThan(0);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('permission helpers', () => {
  const gate = (over: Partial<GateState> = {}): GateState => {
    const f = fixtureState();
    return {
      rosters: [...f.rosters, { id: 'r4', name: 'Shared', myRole: 'editor' }, { id: 'r5', name: 'Bare' }],
      series: [...f.series, { id: 's5', rosterId: 'r4', opponent: 'X', date: '2026-01-01' }],
      adminViewing: null,
      guestMode: false,
      ...over,
    };
  };

  it.each([
    ['r1', 'owner', true, true],
    ['r4', 'editor', true, false],
    ['r3', 'viewer', false, false],
    ['r5', 'no role', false, false],
    ['nope', 'unknown roster', false, false],
  ])('%s (%s): edit=%s owner=%s', (rosterId, _role, edit, owner) => {
    expect(canEditRoster(gate(), rosterId)).toBe(edit);
    expect(isRosterOwner(gate(), rosterId)).toBe(owner);
  });

  it('nothing is editable while an admin views someone else’s data', () => {
    const g = gate({ adminViewing: { userId: 'u', label: 'U' } });
    expect(canEditRoster(g, 'r1')).toBe(false);
    expect(isRosterOwner(g, 'r1')).toBe(false);
    expect(canEditSeries(g, 's1')).toBe(false);
  });

  it('nothing is editable in guest mode', () => {
    const g = gate({ guestMode: true });
    expect(canEditRoster(g, 'r1')).toBe(false);
    expect(isRosterOwner(g, 'r1')).toBe(false);
    expect(canEditSeries(g, 's1')).toBe(false);
  });

  it('series permission follows its roster', () => {
    expect(canEditSeries(gate(), 's1')).toBe(true); // owner
    expect(canEditSeries(gate(), 's5')).toBe(true); // editor
    expect(canEditSeries(gate(), 's4')).toBe(false); // viewer
    expect(canEditSeries(gate(), 'missing')).toBe(false);
    expect(canEditSeries(gate(), undefined)).toBe(false);
  });
});

describe('undoable deletes', () => {
  const lastToast = () => useToastStore.getState().toasts.slice(-1)[0];

  it('shows an Undo toast and sends the delete after the undo window', async () => {
    vi.useFakeTimers();
    try {
      const api = mockApi({ 'DELETE /series/s1': ok });
      s().removeSeries('s1');
      expect(lastToast()).toMatchObject({ message: 'Series vs. MIT deleted', action: { label: 'Undo' } });
      vi.advanceTimersByTime(UNDO_WINDOW_MS - 1);
      expect(requests(api)).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(requests(api)).toEqual(['DELETE /series/s1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['removeSeries', () => s().removeSeries('s1')],
    ['removeGame', () => s().removeGame('g1')],
    ['removePlayer', () => s().removePlayer('p1')],
    ['removeRoster', () => s().removeRoster('r2')],
    ['removeScoutingReport', () => s().removeScoutingReport('sr1')],
  ])('%s: Undo puts everything back exactly and sends nothing', async (_name, act) => {
    const api = mockApi({});
    const before = useStore.getState();
    act();
    lastToast()!.action!.onClick();
    const after = useStore.getState();
    for (const key of ['rosters', 'players', 'series', 'games', 'scoutingReports'] as const) {
      expect(after[key]).toEqual(before[key]);
    }
    flushPendingDeletes();
    await flushPromises();
    expect(requests(api)).toEqual([]);
  });

  it('Undo keeps changes made since the delete', () => {
    mockApi({ 'PATCH /series/s2': ok });
    s().removeGame('g1');
    s().updateSeries('s2', { opponent: 'Changed meanwhile' });
    lastToast(); // the update doesn't toast; the delete's Undo is still there
    const undo = useToastStore.getState().toasts.find((t) => t.action?.label === 'Undo')!;
    undo.action!.onClick();
    expect(s().games.map((g) => g.id)).toContain('g1');
    expect(s().series.find((x) => x.id === 's2')?.opponent).toBe('Changed meanwhile');
  });

  it('flushPendingDeletes sends every waiting delete at once', async () => {
    const api = mockApi({ 'DELETE /games/g1': ok, 'DELETE /scouting-reports/sr1': ok });
    s().removeGame('g1');
    s().removeScoutingReport('sr1');
    flushPendingDeletes();
    await flushPromises();
    expect(requests(api).sort()).toEqual(['DELETE /games/g1', 'DELETE /scouting-reports/sr1']);
  });

  it('Undo after the delete was sent does nothing', async () => {
    mockApi({ 'DELETE /games/g1': ok });
    s().removeGame('g1');
    const undo = lastToast()!.action!;
    flushPendingDeletes();
    await flushPromises();
    undo.onClick();
    expect(s().games.map((g) => g.id)).not.toContain('g1');
  });

  it('clearLocal forgets deletes still in their undo window', async () => {
    const api = mockApi({ 'DELETE /games/g1': ok });
    s().removeGame('g1');
    s().clearLocal();
    flushPendingDeletes();
    await flushPromises();
    expect(requests(api)).toEqual([]);
  });

  it('logging out sends waiting deletes while the token is still valid', async () => {
    const { useAuth } = await import('../../src/authStore');
    const { setToken } = await import('../../src/api/client');
    setToken('tok');
    const seen: Array<string | null> = [];
    mockApi({
      'DELETE /games/g1': (_b, url) => {
        seen.push(url.pathname);
        return {};
      },
    });
    const fetchMock = vi.mocked(fetch);
    s().removeGame('g1');
    useAuth.getState().logout();
    await flushPromises();
    expect(seen).toEqual(['/games/g1']);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('removing a player puts their stat lines back in place on Undo', () => {
    mockApi({});
    const games = s().games;
    s().removePlayer('p1');
    lastToast()!.action!.onClick();
    expect(s().games).toEqual(games);
  });
});
