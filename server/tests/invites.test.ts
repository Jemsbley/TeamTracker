import { describe, expect, it } from 'vitest';
import {
  as,
  createPlayer,
  createRoster,
  createTeam,
  createUser,
  expectValidationError,
  prisma,
} from './helpers';

const membership = (rosterId: string, userId: string) =>
  prisma.rosterMembership.findUnique({ where: { rosterId_userId: { rosterId, userId } } });

describe('POST /rosters/:rosterId/invites', () => {
  it('lets an editor create a player invite (viewer role by default)', async () => {
    const { editor, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const res = await as(editor).post(`/rosters/${rosterId}/invites`, { playerId: player.id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      token: expect.any(String),
      rosterId,
      playerId: player.id,
      role: 'viewer',
      createdBy: editor.id,
      acceptedBy: null,
    });
  });

  it('lets the owner create a staff invite (no player) with an editor role', async () => {
    const { owner, rosterId } = await createTeam();
    const res = await as(owner).post(`/rosters/${rosterId}/invites`, { role: 'editor' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ playerId: null, role: 'editor' });
  });

  it('issues a fresh, unique token every time', async () => {
    const { owner, rosterId } = await createTeam();
    const a = await as(owner).post(`/rosters/${rosterId}/invites`, {});
    const b = await as(owner).post(`/rosters/${rosterId}/invites`, {});
    expect(a.body.token).not.toBe(b.body.token);
  });

  it('404s when the player is not on that roster', async () => {
    const { owner, rosterId } = await createTeam();
    const elsewhere = await createPlayer(await createRoster(owner));
    const res = await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: elsewhere.id });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Player not found on this roster');
    expect((await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: 'nope' })).status).toBe(404);
    expect(await prisma.rosterInvite.count()).toBe(0);
  });

  it('rejects an owner role or unknown role', async () => {
    const { owner, rosterId } = await createTeam();
    expectValidationError(await as(owner).post(`/rosters/${rosterId}/invites`, { role: 'owner' }));
    expectValidationError(await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: '' }));
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    expect((await as(viewer).post(`/rosters/${rosterId}/invites`, {})).status).toBe(403);
    expect((await as(outsider).post(`/rosters/${rosterId}/invites`, {})).status).toBe(404);
    expect(await prisma.rosterInvite.count()).toBe(0);
  });
});

describe('GET /rosters/:rosterId/invites', () => {
  it("lists that roster's invites for editors", async () => {
    const { owner, editor, rosterId } = await createTeam();
    const a = await as(owner).post(`/rosters/${rosterId}/invites`, {});
    const b = await as(editor).post(`/rosters/${rosterId}/invites`, { role: 'editor' });
    const otherRoster = await createRoster(owner);
    await as(owner).post(`/rosters/${otherRoster}/invites`, {});

    const res = await as(editor).get(`/rosters/${rosterId}/invites`);
    expect(res.status).toBe(200);
    expect(res.body.map((i: { id: string }) => i.id).sort()).toEqual([a.body.id, b.body.id].sort());
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    expect((await as(viewer).get(`/rosters/${rosterId}/invites`)).status).toBe(403);
    expect((await as(outsider).get(`/rosters/${rosterId}/invites`)).status).toBe(404);
  });
});

describe('GET /invites/:token', () => {
  it('describes a player invite to any signed-in user', async () => {
    const { owner, outsider, rosterId } = await createTeam({ name: 'Varsity' });
    const player = await createPlayer(rosterId, { name: 'Boaster' });
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: player.id });

    const res = await as(outsider).get(`/invites/${invite.body.token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      rosterName: 'Varsity',
      playerName: 'Boaster',
      role: 'viewer',
      accepted: false,
    });
  });

  it('reports a staff invite with no player name, and accepted once used', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { role: 'editor' });
    await as(outsider).post(`/invites/${invite.body.token}/accept`);
    const res = await as(outsider).get(`/invites/${invite.body.token}`);
    expect(res.body).toMatchObject({ playerName: null, role: 'editor', accepted: true });
  });

  it('falls back to "Unknown player" when the invited player was deleted', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: player.id });
    await prisma.player.delete({ where: { id: player.id } });
    const res = await as(outsider).get(`/invites/${invite.body.token}`);
    expect(res.body.playerName).toBe('Unknown player');
  });

  it('404s for an unknown token', async () => {
    const user = await createUser();
    expect((await as(user).get('/invites/does-not-exist')).status).toBe(404);
  });

  it('is gone once its roster is deleted', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    await createRoster(owner);
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, {});
    await as(owner).delete(`/rosters/${rosterId}`);
    expect((await as(outsider).get(`/invites/${invite.body.token}`)).status).toBe(404);
  });
});

describe('POST /invites/:token/accept', () => {
  it('grants membership at the invite role, links the player slot, and marks it accepted', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, {
      playerId: player.id,
      role: 'editor',
    });

    const res = await as(outsider).post(`/invites/${invite.body.token}/accept`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rosterId });
    expect(await membership(rosterId, outsider.id)).toMatchObject({ role: 'editor', isPrimary: false });
    expect((await prisma.player.findUniqueOrThrow({ where: { id: player.id } })).linkedUserId).toBe(
      outsider.id
    );
    expect(
      (await prisma.rosterInvite.findUniqueOrThrow({ where: { id: invite.body.id } })).acceptedBy
    ).toBe(outsider.id);

    // The new member now sees the roster.
    const rosters = await as(outsider).get('/rosters');
    expect(rosters.body).toEqual([expect.objectContaining({ id: rosterId, myRole: 'editor' })]);
  });

  it('a staff invite grants membership without linking any player', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, {});
    expect((await as(outsider).post(`/invites/${invite.body.token}/accept`)).status).toBe(200);
    expect((await membership(rosterId, outsider.id))?.role).toBe('viewer');
    expect((await prisma.player.findUniqueOrThrow({ where: { id: player.id } })).linkedUserId).toBeNull();
  });

  it("does not downgrade an existing member's higher role", async () => {
    const { owner, editor, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, {
      playerId: player.id,
      role: 'viewer',
    });
    expect((await as(editor).post(`/invites/${invite.body.token}/accept`)).status).toBe(200);
    expect((await membership(rosterId, editor.id))?.role).toBe('editor');
    expect((await prisma.player.findUniqueOrThrow({ where: { id: player.id } })).linkedUserId).toBe(
      editor.id
    );

    const ownerSlot = await createPlayer(rosterId);
    const ownInvite = await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: ownerSlot.id });
    await as(owner).post(`/invites/${ownInvite.body.token}/accept`);
    expect(await membership(rosterId, owner.id)).toMatchObject({ role: 'owner', isPrimary: true });
  });

  it('promotes an existing member when the invite role is higher', async () => {
    const { owner, viewer, rosterId } = await createTeam();
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { role: 'editor' });
    expect((await as(viewer).post(`/invites/${invite.body.token}/accept`)).status).toBe(200);
    expect((await membership(rosterId, viewer.id))?.role).toBe('editor');
  });

  it('never makes anyone owner through an invite', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { role: 'editor' });
    await as(editor).post(`/invites/${invite.body.token}/accept`);
    expect((await membership(rosterId, editor.id))?.role).toBe('editor');
    expect((await membership(rosterId, owner.id))?.role).toBe('owner');
  });

  it('lets the same user accept again without changes', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { role: 'editor' });
    await as(outsider).post(`/invites/${invite.body.token}/accept`);
    const again = await as(outsider).post(`/invites/${invite.body.token}/accept`);
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ rosterId });
    expect(await prisma.rosterMembership.count({ where: { rosterId, userId: outsider.id } })).toBe(1);
  });

  it('refuses a second user once the invite is used (400)', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: player.id });
    await as(outsider).post(`/invites/${invite.body.token}/accept`);

    const latecomer = await createUser();
    const res = await as(latecomer).post(`/invites/${invite.body.token}/accept`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('This invite has already been used');
    expect(await membership(rosterId, latecomer.id)).toBeNull();
    expect((await prisma.player.findUniqueOrThrow({ where: { id: player.id } })).linkedUserId).toBe(
      outsider.id
    );
  });

  it('404s for an unknown token', async () => {
    const user = await createUser();
    const res = await as(user).post('/invites/does-not-exist/accept');
    expect(res.status).toBe(404);
    expect(await prisma.rosterMembership.count()).toBe(0);
  });

  // Regression: a deleted player slot used to make accepting fail with a 500.
  it('still grants the membership when the invited player slot was deleted', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const invite = await as(owner).post(`/rosters/${rosterId}/invites`, { playerId: player.id });
    await prisma.player.delete({ where: { id: player.id } });
    const res = await as(outsider).post(`/invites/${invite.body.token}/accept`);
    expect(res.status).toBe(200);
    expect((await membership(rosterId, outsider.id))?.role).toBe('viewer');
    expect((await prisma.rosterInvite.findFirstOrThrow()).acceptedBy).toBe(outsider.id);
  });
});
