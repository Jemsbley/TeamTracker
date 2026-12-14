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

describe('GET /rosters/:rosterId/members', () => {
  it('lists every member with role, email and username', async () => {
    const { owner, editor, viewer, rosterId } = await createTeam();
    const res = await as(owner).get(`/rosters/${rosterId}/members`);
    expect(res.status).toBe(200);
    // Ordered by join time; these rows can share a millisecond, so compare as a set.
    expect(res.body).toHaveLength(3);
    expect(res.body).toEqual(expect.arrayContaining([
      { userId: owner.id, role: 'owner', email: owner.email, username: 'owner' },
      { userId: editor.id, role: 'editor', email: editor.email, username: 'editor' },
      { userId: viewer.id, role: 'viewer', email: viewer.email, username: 'viewer' },
    ]));
  });

  it('is owner-only: editors and viewers get 403, non-members 404', async () => {
    const { editor, viewer, outsider, rosterId } = await createTeam();
    expect((await as(editor).get(`/rosters/${rosterId}/members`)).status).toBe(403);
    expect((await as(viewer).get(`/rosters/${rosterId}/members`)).status).toBe(403);
    expect((await as(outsider).get(`/rosters/${rosterId}/members`)).status).toBe(404);
  });

  it('only lists members of that roster', async () => {
    const { owner, rosterId } = await createTeam();
    const stranger = await createUser();
    await createRoster(stranger);
    const res = await as(owner).get(`/rosters/${rosterId}/members`);
    expect(res.body.map((m: { userId: string }) => m.userId)).not.toContain(stranger.id);
  });
});

describe('PATCH /rosters/:rosterId/members/:userId', () => {
  it('lets the owner promote a viewer and demote an editor', async () => {
    const { owner, editor, viewer, rosterId } = await createTeam();
    const up = await as(owner).patch(`/rosters/${rosterId}/members/${viewer.id}`, { role: 'editor' });
    expect(up.status).toBe(200);
    expect(up.body).toEqual({ userId: viewer.id, role: 'editor' });
    const down = await as(owner).patch(`/rosters/${rosterId}/members/${editor.id}`, { role: 'viewer' });
    expect(down.body).toEqual({ userId: editor.id, role: 'viewer' });
    expect((await membership(rosterId, viewer.id))?.role).toBe('editor');
    expect((await membership(rosterId, editor.id))?.role).toBe('viewer');
  });

  it('the new role takes effect immediately', async () => {
    const { owner, viewer, rosterId } = await createTeam();
    expect((await as(viewer).patch(`/rosters/${rosterId}`, { name: 'X' })).status).toBe(403);
    await as(owner).patch(`/rosters/${rosterId}/members/${viewer.id}`, { role: 'editor' });
    expect((await as(viewer).patch(`/rosters/${rosterId}`, { name: 'X' })).status).toBe(200);
  });

  it("refuses to change the owner's role", async () => {
    const { owner, rosterId } = await createTeam();
    const res = await as(owner).patch(`/rosters/${rosterId}/members/${owner.id}`, { role: 'viewer' });
    expect(res.status).toBe(400);
    expect((await membership(rosterId, owner.id))?.role).toBe('owner');
  });

  it('rejects promoting anyone to owner or an unknown role', async () => {
    const { owner, viewer, rosterId } = await createTeam();
    for (const role of ['owner', 'admin', '', undefined]) {
      expectValidationError(
        await as(owner).patch(`/rosters/${rosterId}/members/${viewer.id}`, { role })
      );
    }
    expect((await membership(rosterId, viewer.id))?.role).toBe('viewer');
  });

  it('404s for a user who is not a member', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    const res = await as(owner).patch(`/rosters/${rosterId}/members/${outsider.id}`, { role: 'editor' });
    expect(res.status).toBe(404);
    expect(await membership(rosterId, outsider.id)).toBeNull();
  });

  it('is owner-only: an editor cannot promote themselves or others', async () => {
    const { editor, viewer, outsider, rosterId } = await createTeam();
    expect(
      (await as(editor).patch(`/rosters/${rosterId}/members/${viewer.id}`, { role: 'editor' })).status
    ).toBe(403);
    expect(
      (await as(viewer).patch(`/rosters/${rosterId}/members/${viewer.id}`, { role: 'editor' })).status
    ).toBe(403);
    expect(
      (await as(outsider).patch(`/rosters/${rosterId}/members/${viewer.id}`, { role: 'editor' })).status
    ).toBe(404);
    expect((await membership(rosterId, viewer.id))?.role).toBe('viewer');
  });
});

describe('DELETE /rosters/:rosterId/members/:userId', () => {
  it('removes a member and revokes their access', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const res = await as(owner).delete(`/rosters/${rosterId}/members/${editor.id}`);
    expect(res.status).toBe(204);
    expect(await membership(rosterId, editor.id)).toBeNull();
    expect((await as(editor).get('/rosters')).body).toEqual([]);
    expect((await as(editor).patch(`/rosters/${rosterId}`, { name: 'X' })).status).toBe(404);
  });

  it("unlinks the removed member's player slot on that roster only", async () => {
    const { owner, viewer, rosterId } = await createTeam();
    const slot = await createPlayer(rosterId, { linkedUserId: viewer.id });
    const elsewhere = await createRoster(owner);
    const otherSlot = await createPlayer(elsewhere, { linkedUserId: viewer.id });
    const unrelated = await createPlayer(rosterId, { linkedUserId: owner.id });

    await as(owner).delete(`/rosters/${rosterId}/members/${viewer.id}`);
    expect((await prisma.player.findUniqueOrThrow({ where: { id: slot.id } })).linkedUserId).toBeNull();
    expect(
      (await prisma.player.findUniqueOrThrow({ where: { id: otherSlot.id } })).linkedUserId
    ).toBe(viewer.id);
    expect(
      (await prisma.player.findUniqueOrThrow({ where: { id: unrelated.id } })).linkedUserId
    ).toBe(owner.id);
    // The player row itself stays on the roster.
    expect(await prisma.player.findUnique({ where: { id: slot.id } })).not.toBeNull();
  });

  it('refuses to remove the owner', async () => {
    const { owner, rosterId } = await createTeam();
    const res = await as(owner).delete(`/rosters/${rosterId}/members/${owner.id}`);
    expect(res.status).toBe(400);
    expect(await membership(rosterId, owner.id)).not.toBeNull();
  });

  it('404s for a user who is not a member', async () => {
    const { owner, outsider, rosterId } = await createTeam();
    expect((await as(owner).delete(`/rosters/${rosterId}/members/${outsider.id}`)).status).toBe(404);
  });

  it('is owner-only: editors/viewers 403 (even removing themselves), non-members 404', async () => {
    const { editor, viewer, outsider, rosterId } = await createTeam();
    expect((await as(editor).delete(`/rosters/${rosterId}/members/${viewer.id}`)).status).toBe(403);
    expect((await as(viewer).delete(`/rosters/${rosterId}/members/${viewer.id}`)).status).toBe(403);
    expect((await as(outsider).delete(`/rosters/${rosterId}/members/${viewer.id}`)).status).toBe(404);
    expect(await membership(rosterId, viewer.id)).not.toBeNull();
  });
});
