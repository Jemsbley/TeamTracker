import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  app,
  as,
  createGame,
  createPlayer,
  createReport,
  createRoster,
  createSeries,
  createTeam,
  createUser,
  deepKeys,
  expectValidationError,
  prisma,
} from './helpers';

const adminRoutes: Array<[string, string]> = [
  ['get', '/admin/users'],
  ['patch', '/admin/users/some-id'],
  ['delete', '/admin/users/some-id'],
  ['get', '/admin/users/some-id/state'],
  ['get', '/admin/account-invites'],
  ['post', '/admin/account-invites'],
  ['get', '/admin/not-a-route'],
];

type Agent = ReturnType<typeof as>;
const call = (agent: Agent, method: string, url: string) =>
  method === 'patch'
    ? agent.patch(url, { accountType: 'admin' })
    : method === 'post'
      ? agent.post(url)
      : method === 'delete'
        ? agent.delete(url)
        : agent.get(url);

describe('admin gate', () => {
  it.each(adminRoutes)('%s %s is 403 for a regular user', async (method, url) => {
    const user = await createUser({ accountType: 'user' });
    const res = await call(as(user), method, url);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Admin access required');
  });

  it.each(adminRoutes)('%s %s is 403 for a test account', async (method, url) => {
    const user = await createUser({ accountType: 'test' });
    expect((await call(as(user), method, url)).status).toBe(403);
  });

  it('is 401 without a token', async () => {
    expect((await request(app).get('/admin/users')).status).toBe(401);
  });

  it('is 403 for a token whose account no longer exists', async () => {
    const admin = await createUser({ accountType: 'admin' });
    await prisma.user.delete({ where: { id: admin.id } });
    expect((await as(admin).get('/admin/users')).status).toBe(403);
  });

  it('applies a demotion immediately', async () => {
    const admin = await createUser({ accountType: 'admin' });
    expect((await as(admin).get('/admin/users')).status).toBe(200);
    await prisma.user.update({ where: { id: admin.id }, data: { accountType: 'user' } });
    expect((await as(admin).get('/admin/users')).status).toBe(403);
  });

  it('a regular user cannot promote themselves', async () => {
    const user = await createUser();
    expect((await as(user).patch(`/admin/users/${user.id}`, { accountType: 'admin' })).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).accountType).toBe('user');
  });
});

describe('GET /admin/users', () => {
  it('lists every user with roster and membership counts', async () => {
    const admin = await createUser({ accountType: 'admin', username: 'admin' });
    const { owner, editor, viewer, outsider } = await createTeam();
    await createRoster(owner);

    const res = await as(admin).get('/admin/users');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(5);
    const byId = Object.fromEntries(res.body.map((u: { id: string }) => [u.id, u]));
    expect(byId[admin.id]).toEqual({
      id: admin.id,
      email: admin.email,
      username: 'admin',
      accountType: 'admin',
      createdAt: expect.any(String),
      rosterCount: 0,
      membershipCount: 0,
    });
    expect(byId[owner.id]).toMatchObject({ rosterCount: 2, membershipCount: 2 });
    expect(byId[editor.id]).toMatchObject({ rosterCount: 0, membershipCount: 1 });
    expect(byId[viewer.id]).toMatchObject({ rosterCount: 0, membershipCount: 1 });
    expect(byId[outsider.id]).toMatchObject({ rosterCount: 0, membershipCount: 0 });
    for (const u of res.body) {
      expect(u).not.toHaveProperty('passwordHash');
      expect(u).not.toHaveProperty('googleId');
      expect(u).not.toHaveProperty('settings');
    }
  });
});

describe('PATCH /admin/users/:id', () => {
  it('changes another user’s account type', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const user = await createUser({ username: 'u' });
    for (const accountType of ['test', 'admin', 'user']) {
      const res = await as(admin).patch(`/admin/users/${user.id}`, { accountType });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: user.id, email: user.email, username: 'u', accountType });
    }
  });

  it('validates the account type', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const user = await createUser();
    for (const body of [{}, { accountType: 'superuser' }, { accountType: '' }, { accountType: 1 }]) {
      expectValidationError(await as(admin).patch(`/admin/users/${user.id}`, body));
    }
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).accountType).toBe('user');
  });

  it('404s for an unknown user', async () => {
    const admin = await createUser({ accountType: 'admin' });
    expect((await as(admin).patch('/admin/users/missing', { accountType: 'test' })).status).toBe(404);
  });
});

describe('DELETE /admin/users/:id', () => {
  it('deletes another user, cascading their rosters and unlinking their player slots', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const { editor, rosterId } = await createTeam();
    const slot = await createPlayer(rosterId, { linkedUserId: editor.id });
    const editorRoster = await createRoster(editor);

    const res = await as(admin).delete(`/admin/users/${editor.id}`);
    expect(res.status).toBe(204);
    expect(await prisma.user.findUnique({ where: { id: editor.id } })).toBeNull();
    expect(await prisma.roster.findUnique({ where: { id: editorRoster } })).toBeNull();
    expect((await prisma.player.findUniqueOrThrow({ where: { id: slot.id } })).linkedUserId).toBeNull();
    expect(await prisma.roster.findUnique({ where: { id: rosterId } })).not.toBeNull();
  });

  it('refuses to delete the admin’s own account (400)', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const res = await as(admin).delete(`/admin/users/${admin.id}`);
    expect(res.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { id: admin.id } })).not.toBeNull();
  });

  it('404s for an unknown user', async () => {
    const admin = await createUser({ accountType: 'admin' });
    expect((await as(admin).delete('/admin/users/missing')).status).toBe(404);
  });
});

describe('account invites (admin side)', () => {
  it('creates invites with a unique token, attributed to the admin', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const a = await as(admin).post('/admin/account-invites');
    const b = await as(admin).post('/admin/account-invites');
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ token: expect.any(String), createdBy: admin.id, acceptedBy: null });
    expect(a.body.token).not.toBe(b.body.token);
  });

  it('lists every invite with who accepted it', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const other = await createUser({ accountType: 'admin' });
    const a = await as(admin).post('/admin/account-invites');
    const b = await as(other).post('/admin/account-invites');
    const user = await createUser();
    await as(user).post(`/account-invites/${a.body.token}/accept`);

    const res = await as(admin).get('/admin/account-invites');
    expect(res.status).toBe(200);
    const byId = Object.fromEntries(res.body.map((i: { id: string }) => [i.id, i]));
    expect(Object.keys(byId).sort()).toEqual([a.body.id, b.body.id].sort());
    expect(byId[a.body.id].acceptedBy).toBe(user.id);
    expect(byId[b.body.id].acceptedBy).toBeNull();
  });
});

describe('GET /admin/users/:id/state', () => {
  it('mirrors /me/state for that user, without myRole', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const { owner, viewer, outsider, rosterId } = await createTeam();
    const p = await createPlayer(rosterId, { createdBy: owner });
    const s = await createSeries(rosterId, { createdBy: owner });
    await createGame(s.id, { createdBy: owner });
    await createReport(owner, { rosterId });
    await createReport(viewer);
    await createReport(owner); // owner's private report: not in the viewer's state
    await createPlayer(await createRoster(outsider));

    const res = await as(admin).get(`/admin/users/${viewer.id}/state`);
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: viewer.id,
      email: viewer.email,
      username: 'viewer',
      accountType: 'user',
    });

    const mine = await as(viewer).get('/me/state');
    const withoutRole = {
      ...mine.body,
      rosters: mine.body.rosters.map(({ myRole: _r, ...rest }: { myRole: string }) => rest),
    };
    expect(res.body.state).toEqual(withoutRole);
    expect(res.body.state.rosters).toEqual([
      { id: rosterId, name: 'Roster', notes: null, isPrimary: false },
    ]);
    expect(res.body.state.players.map((x: { id: string }) => x.id)).toEqual([p.id]);
    expect(res.body.state.scoutingReports).toHaveLength(2);
    expect(deepKeys(res.body.state)).not.toContain('myRole');
    expect(deepKeys(res.body.state)).not.toContain('userId');
  });

  it('works for a user with no rosters, and 404s for an unknown user', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const lonely = await createUser();
    const res = await as(admin).get(`/admin/users/${lonely.id}/state`);
    expect(res.body.state).toEqual({
      rosters: [],
      players: [],
      series: [],
      games: [],
      scoutingReports: [],
    });
    expect((await as(admin).get('/admin/users/missing/state')).status).toBe(404);
  });

  it('does not grant the admin any access to the user’s rosters', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const { owner, rosterId } = await createTeam();
    expect((await as(admin).get(`/admin/users/${owner.id}/state`)).status).toBe(200);
    expect((await as(admin).patch(`/rosters/${rosterId}`, { name: 'X' })).status).toBe(404);
  });
});
