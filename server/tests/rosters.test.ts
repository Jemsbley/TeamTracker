import { describe, expect, it } from 'vitest';
import {
  as,
  createGame,
  createPlayer,
  createReport,
  createRoster,
  createSeries,
  createTeam,
  createUser,
  expectValidationError,
  prisma,
} from './helpers';

const primaryOf = async (userId: string) =>
  (await prisma.rosterMembership.findMany({ where: { userId, isPrimary: true } })).map(
    (m) => m.rosterId
  );

describe('GET /rosters', () => {
  it('lists only rosters the caller belongs to, with role and primary flag', async () => {
    const { owner, editor, outsider, rosterId } = await createTeam({ name: 'Team' });
    await createRoster(outsider, { name: 'Not yours' });

    const res = await as(editor).get('/rosters');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { id: rosterId, name: 'Team', notes: null, myRole: 'editor', isPrimary: false },
    ]);
    const ownerRes = await as(owner).get('/rosters');
    expect(ownerRes.body).toEqual([expect.objectContaining({ myRole: 'owner', isPrimary: true })]);
  });

  it('returns an empty list for a user with no memberships', async () => {
    const user = await createUser();
    expect((await as(user).get('/rosters')).body).toEqual([]);
  });

  it('does not expose the creator userId', async () => {
    const user = await createUser();
    await createRoster(user);
    const res = await as(user).get('/rosters');
    expect(res.body[0]).not.toHaveProperty('userId');
  });
});

describe('POST /rosters', () => {
  it('creates a roster with an owner membership for the caller', async () => {
    const user = await createUser();
    const res = await as(user).post('/rosters', { name: 'Academy', notes: 'second team' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      name: 'Academy',
      notes: 'second team',
      myRole: 'owner',
      isPrimary: false,
    });
    const roster = await prisma.roster.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(roster.userId).toBe(user.id);
    const m = await prisma.rosterMembership.findUniqueOrThrow({
      where: { rosterId_userId: { rosterId: res.body.id, userId: user.id } },
    });
    expect(m).toMatchObject({ role: 'owner', isPrimary: false });
  });

  it('accepts a client-supplied id', async () => {
    const user = await createUser();
    const res = await as(user).post('/rosters', { id: 'client-id-1', name: 'R' });
    expect(res.status).toBe(201);
    expect(res.body.id).toBe('client-id-1');
  });

  it('trims the name', async () => {
    const user = await createUser();
    const res = await as(user).post('/rosters', { name: '   Varsity  ' });
    expect(res.body.name).toBe('Varsity');
  });

  it('rejects whitespace-only, empty, missing, and overlong names', async () => {
    const user = await createUser();
    for (const body of [{ name: '   ' }, { name: '' }, {}, { name: 'x'.repeat(201) }, { name: 5 }]) {
      expectValidationError(await as(user).post('/rosters', body));
    }
    expect(await prisma.roster.count()).toBe(0);
  });

  it('rejects notes over 10,000 characters and bad id/isPrimary types', async () => {
    const user = await createUser();
    expectValidationError(await as(user).post('/rosters', { name: 'R', notes: 'x'.repeat(10_001) }));
    expectValidationError(await as(user).post('/rosters', { name: 'R', id: '' }));
    expectValidationError(await as(user).post('/rosters', { name: 'R', id: 'x'.repeat(65) }));
    expectValidationError(await as(user).post('/rosters', { name: 'R', isPrimary: 'yes' }));
  });

  it('makes the new roster the only primary when isPrimary is true', async () => {
    const user = await createUser();
    const first = await createRoster(user);
    const { rosterId: shared } = await createTeam();
    await prisma.rosterMembership.create({
      data: { rosterId: shared, userId: user.id, role: 'viewer', isPrimary: true },
    });

    const res = await as(user).post('/rosters', { name: 'New primary', isPrimary: true });
    expect(res.body.isPrimary).toBe(true);
    expect(await primaryOf(user.id)).toEqual([res.body.id]);
    expect(first).not.toBe(res.body.id);
  });

  it('leaves the existing primary alone when isPrimary is omitted', async () => {
    const user = await createUser();
    const first = await createRoster(user);
    await as(user).post('/rosters', { name: 'Second' });
    expect(await primaryOf(user.id)).toEqual([first]);
  });

  it("does not touch other users' primary flags", async () => {
    const { owner, rosterId } = await createTeam();
    const other = await createUser();
    await as(other).post('/rosters', { name: 'Mine', isPrimary: true });
    expect(await primaryOf(owner.id)).toEqual([rosterId]);
  });
});

describe('PATCH /rosters/:id', () => {
  it('lets the owner rename and edit notes', async () => {
    const { owner, rosterId } = await createTeam();
    const res = await as(owner).patch(`/rosters/${rosterId}`, { name: '  Renamed ', notes: 'n' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: rosterId,
      name: 'Renamed',
      notes: 'n',
      myRole: 'owner',
      isPrimary: true,
    });
  });

  it('lets an editor rename', async () => {
    const { editor, rosterId } = await createTeam();
    const res = await as(editor).patch(`/rosters/${rosterId}`, { name: 'By editor' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'By editor', myRole: 'editor' });
  });

  it('forbids a viewer from renaming (403) and changes nothing', async () => {
    const { viewer, rosterId } = await createTeam({ name: 'Original' });
    const res = await as(viewer).patch(`/rosters/${rosterId}`, { name: 'Hacked' });
    expect(res.status).toBe(403);
    expect((await prisma.roster.findUniqueOrThrow({ where: { id: rosterId } })).name).toBe('Original');
  });

  it('forbids a viewer from editing notes', async () => {
    const { viewer, rosterId } = await createTeam();
    expect((await as(viewer).patch(`/rosters/${rosterId}`, { notes: 'x' })).status).toBe(403);
  });

  it('lets a viewer toggle their own isPrimary, exclusively', async () => {
    const { viewer, rosterId } = await createTeam();
    const own = await createRoster(viewer);
    const res = await as(viewer).patch(`/rosters/${rosterId}`, { isPrimary: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: rosterId, myRole: 'viewer', isPrimary: true });
    expect(await primaryOf(viewer.id)).toEqual([rosterId]);

    const back = await as(viewer).patch(`/rosters/${own}`, { isPrimary: true });
    expect(back.body.isPrimary).toBe(true);
    expect(await primaryOf(viewer.id)).toEqual([own]);
  });

  it("only changes the caller's own primary flag, not other members'", async () => {
    const { owner, editor, rosterId } = await createTeam();
    await createRoster(editor);
    await as(editor).patch(`/rosters/${rosterId}`, { isPrimary: true });
    expect(await primaryOf(owner.id)).toEqual([rosterId]);
    await as(owner).patch(`/rosters/${rosterId}`, { isPrimary: false });
    expect(await primaryOf(owner.id)).toEqual([]);
    expect(await primaryOf(editor.id)).toEqual([rosterId]);
  });

  it('rejects a viewer sending both a rename and isPrimary, without applying either', async () => {
    const { viewer, rosterId } = await createTeam({ name: 'Original' });
    const res = await as(viewer).patch(`/rosters/${rosterId}`, { name: 'X', isPrimary: true });
    expect(res.status).toBe(403);
    expect(await primaryOf(viewer.id)).toEqual([]);
  });

  it('404s for non-members, even for isPrimary-only patches', async () => {
    const { outsider, rosterId } = await createTeam();
    expect((await as(outsider).patch(`/rosters/${rosterId}`, { name: 'X' })).status).toBe(404);
    expect((await as(outsider).patch(`/rosters/${rosterId}`, { isPrimary: true })).status).toBe(404);
  });

  it('404s for a roster that does not exist', async () => {
    const user = await createUser();
    expect((await as(user).patch('/rosters/nope', { name: 'X' })).status).toBe(404);
  });

  it('rejects a whitespace-only name on rename', async () => {
    const { owner, rosterId } = await createTeam({ name: 'Original' });
    expectValidationError(await as(owner).patch(`/rosters/${rosterId}`, { name: '   ' }));
    expect((await prisma.roster.findUniqueOrThrow({ where: { id: rosterId } })).name).toBe('Original');
  });

  it('returns the roster unchanged for an empty patch', async () => {
    const { viewer, rosterId } = await createTeam({ name: 'Same' });
    const res = await as(viewer).patch(`/rosters/${rosterId}`, {});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: rosterId, name: 'Same', myRole: 'viewer' });
  });
});

describe('DELETE /rosters/:id', () => {
  it('lets the owner delete a roster when they own another, cascading its contents', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const keep = await createRoster(owner);
    const player = await createPlayer(rosterId);
    const series = await createSeries(rosterId);
    const game = await createGame(series.id);
    await prisma.rosterInvite.create({
      data: { token: 't-1', rosterId, createdBy: owner.id },
    });

    const res = await as(owner).delete(`/rosters/${rosterId}`);
    expect(res.status).toBe(204);
    expect(await prisma.roster.findUnique({ where: { id: rosterId } })).toBeNull();
    expect(await prisma.player.findUnique({ where: { id: player.id } })).toBeNull();
    expect(await prisma.series.findUnique({ where: { id: series.id } })).toBeNull();
    expect(await prisma.game.findUnique({ where: { id: game.id } })).toBeNull();
    expect(await prisma.rosterInvite.count()).toBe(0);
    expect(await prisma.rosterMembership.count({ where: { rosterId } })).toBe(0);
    expect((await as(editor).get('/rosters')).body).toEqual([]);
    expect(await prisma.roster.findUnique({ where: { id: keep } })).not.toBeNull();
  });

  it('keeps attached scouting reports, unlinked from the deleted roster', async () => {
    const { owner, editor, rosterId } = await createTeam();
    await createRoster(owner);
    const report = await createReport(editor, { rosterId });
    await as(owner).delete(`/rosters/${rosterId}`);
    const kept = await prisma.scoutingReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(kept.rosterId).toBeNull();
  });

  it('refuses to delete the last roster the user owns', async () => {
    const user = await createUser();
    const rosterId = await createRoster(user);
    const res = await as(user).delete(`/rosters/${rosterId}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Cannot delete the last roster');
    expect(await prisma.roster.findUnique({ where: { id: rosterId } })).not.toBeNull();
  });

  it('counts only owned rosters toward the last-roster rule', async () => {
    const { owner } = await createTeam();
    const user = await createUser();
    const own = await createRoster(user);
    // Membership on someone else's roster doesn't count.
    const other = await createRoster(owner);
    await prisma.rosterMembership.create({ data: { rosterId: other, userId: user.id, role: 'editor' } });
    expect((await as(user).delete(`/rosters/${own}`)).status).toBe(400);
  });

  it('forbids editors and viewers (403) and hides the roster from non-members (404)', async () => {
    const { editor, viewer, outsider, rosterId } = await createTeam();
    expect((await as(editor).delete(`/rosters/${rosterId}`)).status).toBe(403);
    expect((await as(viewer).delete(`/rosters/${rosterId}`)).status).toBe(403);
    expect((await as(outsider).delete(`/rosters/${rosterId}`)).status).toBe(404);
    expect(await prisma.roster.findUnique({ where: { id: rosterId } })).not.toBeNull();
  });

  it('404s for a roster that does not exist', async () => {
    const user = await createUser();
    await createRoster(user);
    await createRoster(user);
    expect((await as(user).delete('/rosters/missing')).status).toBe(404);
  });
});
