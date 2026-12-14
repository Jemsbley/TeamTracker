import { describe, expect, it } from 'vitest';
import {
  as,
  createGame,
  createPlayer,
  createRoster,
  createSeries,
  createTeam,
  createUser,
  expectValidationError,
  prisma,
  statLine,
} from './helpers';

const body = (rosterId: string, extra: object = {}) => ({
  rosterId,
  name: 'TenZ',
  isMainRoster: true,
  ...extra,
});

describe('GET /players', () => {
  it("lists players on every roster the caller belongs to, without anyone else's", async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const own = await createRoster(viewer);
    const a = await createPlayer(rosterId);
    const b = await createPlayer(own);
    await createPlayer(await createRoster(outsider));

    const res = await as(viewer).get('/players');
    expect(res.status).toBe(200);
    expect(res.body.map((p: { id: string }) => p.id).sort()).toEqual([a.id, b.id].sort());
    expect(res.body[0]).not.toHaveProperty('userId');
  });
});

describe('POST /players', () => {
  it('lets an owner or editor create a player', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const res = await as(editor).post('/players', body(rosterId, { lastSeenIgn: 'TenZ#000' }));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      rosterId,
      name: 'TenZ',
      isMainRoster: true,
      linkedUserId: null,
      lastSeenIgn: 'TenZ#000',
    });
    const stored = await prisma.player.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored.userId).toBe(editor.id);
    expect((await as(owner).post('/players', body(rosterId))).status).toBe(201);
  });

  it('accepts a client-supplied id', async () => {
    const { owner, rosterId } = await createTeam();
    const res = await as(owner).post('/players', body(rosterId, { id: 'p-client' }));
    expect(res.body.id).toBe('p-client');
  });

  it('cannot overwrite an existing player by reusing its id', async () => {
    const { outsider, rosterId } = await createTeam();
    const existing = await createPlayer(rosterId, { name: 'Original' });
    const attackerRoster = await createRoster(outsider);
    const res = await as(outsider).post('/players', body(attackerRoster, { id: existing.id, name: 'X' }));
    expect(res.status).not.toBe(201);
    const after = await prisma.player.findUniqueOrThrow({ where: { id: existing.id } });
    expect(after).toMatchObject({ rosterId, name: 'Original' });
  });

  // Regression: a reused client-supplied id used to surface as a 500.
  it('rejects a duplicate client-supplied id with 409', async () => {
    const { owner, rosterId } = await createTeam();
    const existing = await createPlayer(rosterId);
    const res = await as(owner).post('/players', body(rosterId, { id: existing.id }));
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('That record already exists');
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    expect((await as(viewer).post('/players', body(rosterId))).status).toBe(403);
    expect((await as(outsider).post('/players', body(rosterId))).status).toBe(404);
    expect(await prisma.player.count()).toBe(0);
  });

  it('404s for a roster that does not exist', async () => {
    const user = await createUser();
    expect((await as(user).post('/players', body('missing'))).status).toBe(404);
  });

  it('validates the body', async () => {
    const { owner, rosterId } = await createTeam();
    const bad = [
      {},
      { rosterId, isMainRoster: true },
      { rosterId, name: '', isMainRoster: true },
      { rosterId, name: 'x'.repeat(201), isMainRoster: true },
      { rosterId, name: 'A' },
      { rosterId, name: 'A', isMainRoster: 'yes' },
      { rosterId: '', name: 'A', isMainRoster: true },
      body(rosterId, { lastSeenIgn: 'x'.repeat(201) }),
      body(rosterId, { id: 'x'.repeat(65) }),
    ];
    for (const b of bad) expectValidationError(await as(owner).post('/players', b));
    expect(await prisma.player.count()).toBe(0);
  });

  it('does not let the client set linkedUserId', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const res = await as(owner).post('/players', body(rosterId, { linkedUserId: outsider.id }));
    expect(res.status).toBe(201);
    expect(res.body.linkedUserId).toBeNull();
  });
});

describe('PATCH /players/:id', () => {
  it('lets an editor update fields, including clearing lastSeenIgn', async () => {
    const { editor, rosterId } = await createTeam();
    const p = await createPlayer(rosterId);
    await prisma.player.update({ where: { id: p.id }, data: { lastSeenIgn: 'Old#1' } });
    const res = await as(editor).patch(`/players/${p.id}`, {
      name: 'Renamed',
      isMainRoster: false,
      lastSeenIgn: null,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: p.id, name: 'Renamed', isMainRoster: false, lastSeenIgn: null });
    expect(res.body).not.toHaveProperty('userId');
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const p = await createPlayer(rosterId, { name: 'Same' });
    expect((await as(viewer).patch(`/players/${p.id}`, { name: 'X' })).status).toBe(403);
    expect((await as(outsider).patch(`/players/${p.id}`, { name: 'X' })).status).toBe(404);
    expect((await prisma.player.findUniqueOrThrow({ where: { id: p.id } })).name).toBe('Same');
  });

  it('404s for an unknown player', async () => {
    const user = await createUser();
    const res = await as(user).patch('/players/missing', { name: 'X' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Player not found');
  });

  it('moves a player to another roster when the caller is an editor on both', async () => {
    const { owner, rosterId } = await createTeam();
    const target = await createRoster(owner);
    const p = await createPlayer(rosterId);
    const res = await as(owner).patch(`/players/${p.id}`, { rosterId: target });
    expect(res.status).toBe(200);
    expect(res.body.rosterId).toBe(target);
  });

  it('refuses a move to a roster where the caller is only a viewer (403) or not a member (404)', async () => {
    const { editor, rosterId } = await createTeam();
    const other = await createTeam();
    await prisma.rosterMembership.create({
      data: { rosterId: other.rosterId, userId: editor.id, role: 'viewer' },
    });
    const stranger = await createRoster(other.owner);
    const p = await createPlayer(rosterId);

    expect((await as(editor).patch(`/players/${p.id}`, { rosterId: other.rosterId })).status).toBe(403);
    expect((await as(editor).patch(`/players/${p.id}`, { rosterId: stranger })).status).toBe(404);
    expect((await prisma.player.findUniqueOrThrow({ where: { id: p.id } })).rosterId).toBe(rosterId);
  });

  it('refuses to pull a player from a roster the caller cannot edit into one they can', async () => {
    const { viewer, rosterId } = await createTeam();
    const mine = await createRoster(viewer);
    const p = await createPlayer(rosterId);
    expect((await as(viewer).patch(`/players/${p.id}`, { rosterId: mine })).status).toBe(403);
  });

  it('validates the patch', async () => {
    const { owner, rosterId } = await createTeam();
    const p = await createPlayer(rosterId);
    expectValidationError(await as(owner).patch(`/players/${p.id}`, { name: '' }));
    expectValidationError(await as(owner).patch(`/players/${p.id}`, { isMainRoster: 'no' }));
  });
});

describe('DELETE /players/:id', () => {
  it("deletes the player and strips their stat lines from that roster's games only", async () => {
    const { editor, owner, rosterId } = await createTeam();
    const gone = await createPlayer(rosterId);
    const stays = await createPlayer(rosterId);
    const s1 = await createSeries(rosterId);
    const s2 = await createSeries(rosterId);
    const g1 = await createGame(s1.id, { stats: [statLine(gone.id), statLine(stays.id)] });
    const g2 = await createGame(s2.id, { stats: [statLine(gone.id)] });
    const untouched = await createGame(s2.id, { stats: [statLine(stays.id)] });

    // Another roster whose game happens to reference the same player id.
    const otherRoster = await createRoster(owner);
    const otherSeries = await createSeries(otherRoster);
    const foreign = await createGame(otherSeries.id, { stats: [statLine(gone.id)] });

    const res = await as(editor).delete(`/players/${gone.id}`);
    expect(res.status).toBe(204);
    expect(await prisma.player.findUnique({ where: { id: gone.id } })).toBeNull();
    expect((await prisma.game.findUniqueOrThrow({ where: { id: g1.id } })).stats).toEqual([
      statLine(stays.id),
    ]);
    expect((await prisma.game.findUniqueOrThrow({ where: { id: g2.id } })).stats).toEqual([]);
    expect((await prisma.game.findUniqueOrThrow({ where: { id: untouched.id } })).stats).toEqual([
      statLine(stays.id),
    ]);
    expect((await prisma.game.findUniqueOrThrow({ where: { id: foreign.id } })).stats).toEqual([
      statLine(gone.id),
    ]);
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const p = await createPlayer(rosterId);
    const series = await createSeries(rosterId);
    const g = await createGame(series.id, { stats: [statLine(p.id)] });
    expect((await as(viewer).delete(`/players/${p.id}`)).status).toBe(403);
    expect((await as(outsider).delete(`/players/${p.id}`)).status).toBe(404);
    expect(await prisma.player.findUnique({ where: { id: p.id } })).not.toBeNull();
    expect((await prisma.game.findUniqueOrThrow({ where: { id: g.id } })).stats).toEqual([statLine(p.id)]);
  });

  it('404s for an unknown player', async () => {
    const user = await createUser();
    expect((await as(user).delete('/players/missing')).status).toBe(404);
  });
});
