import { describe, expect, it } from 'vitest';
import { memberRosterIds, requireRosterAccess, requireSeriesAccess } from '../src/access';
import { HttpError } from '../src/util';
import {
  as,
  createGame,
  createPlayer,
  createReport,
  createRoster,
  createSeries,
  createTeam,
  createUser,
  statLine,
  type TestUser,
} from './helpers';

async function statusOf(promise: Promise<unknown>): Promise<number | 'ok'> {
  try {
    await promise;
    return 'ok';
  } catch (e) {
    if (e instanceof HttpError) return e.status;
    throw e;
  }
}

describe('requireRosterAccess', () => {
  it('ranks viewer < editor < owner', async () => {
    const { owner, editor, viewer, rosterId } = await createTeam();
    const cases: Array<[TestUser, 'viewer' | 'editor' | 'owner', number | 'ok']> = [
      [owner, 'owner', 'ok'],
      [owner, 'editor', 'ok'],
      [owner, 'viewer', 'ok'],
      [editor, 'owner', 403],
      [editor, 'editor', 'ok'],
      [editor, 'viewer', 'ok'],
      [viewer, 'owner', 403],
      [viewer, 'editor', 403],
      [viewer, 'viewer', 'ok'],
    ];
    for (const [user, min, expected] of cases) {
      expect(await statusOf(requireRosterAccess(user.id, rosterId, min))).toBe(expected);
    }
  });

  it("returns the caller's actual role", async () => {
    const { owner, editor, rosterId } = await createTeam();
    expect(await requireRosterAccess(owner.id, rosterId, 'viewer')).toBe('owner');
    expect(await requireRosterAccess(editor.id, rosterId, 'viewer')).toBe('editor');
  });

  it('404s non-members and unknown rosters alike, so existence never leaks', async () => {
    const { outsider, rosterId } = await createTeam();
    expect(await statusOf(requireRosterAccess(outsider.id, rosterId, 'viewer'))).toBe(404);
    expect(await statusOf(requireRosterAccess(outsider.id, 'missing', 'viewer'))).toBe(404);
  });
});

describe('requireSeriesAccess', () => {
  it("resolves the series' roster and applies the same rules", async () => {
    const { editor, viewer, outsider, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    expect(await requireSeriesAccess(editor.id, s.id, 'editor')).toEqual({ role: 'editor', rosterId });
    expect(await statusOf(requireSeriesAccess(viewer.id, s.id, 'editor'))).toBe(403);
    expect(await statusOf(requireSeriesAccess(outsider.id, s.id, 'viewer'))).toBe(404);
    expect(await statusOf(requireSeriesAccess(editor.id, 'missing', 'viewer'))).toBe(404);
  });
});

describe('memberRosterIds', () => {
  it('lists every roster the user belongs to, at any role', async () => {
    const { viewer, rosterId } = await createTeam();
    const own = await createRoster(viewer);
    expect((await memberRosterIds(viewer.id)).sort()).toEqual([rosterId, own].sort());
    expect(await memberRosterIds('nobody')).toEqual([]);
  });
});

/**
 * One table across every roster-scoped write: owner and editor succeed,
 * viewer is 403, a non-member is 404. Each row builds its own fixture so
 * deletes don't interfere with each other.
 */
describe('role matrix for roster-scoped writes', () => {
  type Team = Awaited<ReturnType<typeof createTeam>>;
  type Row = {
    name: string;
    run: (agent: ReturnType<typeof as>, team: Team) => Promise<{ status: number }>;
    ok: number;
  };

  const rows: Row[] = [
    {
      name: 'create player',
      ok: 201,
      run: (a, t) => a.post('/players', { rosterId: t.rosterId, name: 'P', isMainRoster: true }),
    },
    {
      name: 'update player',
      ok: 200,
      run: async (a, t) => a.patch(`/players/${(await createPlayer(t.rosterId)).id}`, { name: 'Q' }),
    },
    {
      name: 'delete player',
      ok: 204,
      run: async (a, t) => a.delete(`/players/${(await createPlayer(t.rosterId)).id}`),
    },
    {
      name: 'create series',
      ok: 201,
      run: (a, t) => a.post('/series', { rosterId: t.rosterId, opponent: 'O', date: '2026-10-01' }),
    },
    {
      name: 'update series',
      ok: 200,
      run: async (a, t) => a.patch(`/series/${(await createSeries(t.rosterId)).id}`, { opponent: 'X' }),
    },
    {
      name: 'delete series',
      ok: 204,
      run: async (a, t) => a.delete(`/series/${(await createSeries(t.rosterId)).id}`),
    },
    {
      name: 'create game',
      ok: 201,
      run: async (a, t) =>
        a.post('/games', {
          seriesId: (await createSeries(t.rosterId)).id,
          map: 'Bind',
          date: '2026-10-01',
          stats: [statLine('p1')],
        }),
    },
    {
      name: 'update game',
      ok: 200,
      run: async (a, t) =>
        a.patch(`/games/${(await createGame((await createSeries(t.rosterId)).id)).id}`, { map: 'Haven' }),
    },
    {
      name: 'delete game',
      ok: 204,
      run: async (a, t) => a.delete(`/games/${(await createGame((await createSeries(t.rosterId)).id)).id}`),
    },
    {
      name: 'create attached scouting report',
      ok: 201,
      run: (a, t) => a.post('/scouting-reports', { teamName: 'T', rosterId: t.rosterId }),
    },
    {
      name: 'update attached scouting report',
      ok: 200,
      run: async (a, t) =>
        a.patch(`/scouting-reports/${(await createReport(t.owner, { rosterId: t.rosterId })).id}`, {
          note: 'n',
        }),
    },
    {
      name: 'delete attached scouting report',
      ok: 204,
      run: async (a, t) =>
        a.delete(`/scouting-reports/${(await createReport(t.owner, { rosterId: t.rosterId })).id}`),
    },
    {
      name: 'rename roster',
      ok: 200,
      run: (a, t) => a.patch(`/rosters/${t.rosterId}`, { name: 'Renamed' }),
    },
    {
      name: 'create roster invite',
      ok: 201,
      run: (a, t) => a.post(`/rosters/${t.rosterId}/invites`, {}),
    },
    {
      name: 'list roster invites',
      ok: 200,
      run: (a, t) => a.get(`/rosters/${t.rosterId}/invites`),
    },
  ];

  for (const row of rows) {
    it(`${row.name}: owner ${row.ok}, editor ${row.ok}, viewer 403, non-member 404`, async () => {
      const team = await createTeam();
      expect((await row.run(as(team.viewer), team)).status).toBe(403);
      expect((await row.run(as(team.outsider), team)).status).toBe(404);
      expect((await row.run(as(team.editor), team)).status).toBe(row.ok);
      expect((await row.run(as(team.owner), team)).status).toBe(row.ok);
    });
  }

  it('owner-only actions: editors and viewers 403, non-members 404', async () => {
    const team = await createTeam();
    await createRoster(team.owner); // so the owner could delete this one
    const target = await createUser();
    await as(team.owner).post(`/rosters/${team.rosterId}/invites`, {});
    const ownerOnly = [
      (a: ReturnType<typeof as>) => a.get(`/rosters/${team.rosterId}/members`),
      (a: ReturnType<typeof as>) =>
        a.patch(`/rosters/${team.rosterId}/members/${team.viewer.id}`, { role: 'editor' }),
      (a: ReturnType<typeof as>) => a.delete(`/rosters/${team.rosterId}/members/${target.id}`),
      (a: ReturnType<typeof as>) => a.delete(`/rosters/${team.rosterId}`),
    ];
    for (const run of ownerOnly) {
      expect((await run(as(team.editor))).status).toBe(403);
      expect((await run(as(team.viewer))).status).toBe(403);
      expect((await run(as(team.outsider))).status).toBe(404);
    }
  });

  it('roles on one roster grant nothing on another', async () => {
    const a = await createTeam();
    const b = await createTeam();
    const p = await createPlayer(b.rosterId);
    expect((await as(a.owner).patch(`/players/${p.id}`, { name: 'X' })).status).toBe(404);
    expect((await as(a.editor).delete(`/players/${p.id}`)).status).toBe(404);
  });
});
