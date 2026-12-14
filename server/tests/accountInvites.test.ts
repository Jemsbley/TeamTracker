import { describe, expect, it } from 'vitest';
import { as, createUser, prisma } from './helpers';

async function makeInvite() {
  const admin = await createUser({ accountType: 'admin' });
  const res = await as(admin).post('/admin/account-invites');
  return res.body as { id: string; token: string };
}

describe('GET /account-invites/:token', () => {
  it('reports an unused invite to any signed-in user', async () => {
    const invite = await makeInvite();
    const user = await createUser();
    const res = await as(user).get(`/account-invites/${invite.token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accepted: false });
  });

  it('reports a used invite as accepted', async () => {
    const invite = await makeInvite();
    const user = await createUser();
    await as(user).post(`/account-invites/${invite.token}/accept`);
    expect((await as(user).get(`/account-invites/${invite.token}`)).body).toEqual({ accepted: true });
  });

  it('404s for an unknown token', async () => {
    const user = await createUser();
    expect((await as(user).get('/account-invites/nope')).status).toBe(404);
  });
});

describe('POST /account-invites/:token/accept', () => {
  it('records who redeemed the link and touches no rosters', async () => {
    const invite = await makeInvite();
    const user = await createUser();
    const res = await as(user).post(`/account-invites/${invite.token}/accept`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const stored = await prisma.accountInvite.findUniqueOrThrow({ where: { id: invite.id } });
    expect(stored.acceptedBy).toBe(user.id);
    expect(await prisma.rosterMembership.count()).toBe(0);
    expect(await prisma.roster.count()).toBe(0);
  });

  it('lets the same user accept again', async () => {
    const invite = await makeInvite();
    const user = await createUser();
    await as(user).post(`/account-invites/${invite.token}/accept`);
    const again = await as(user).post(`/account-invites/${invite.token}/accept`);
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ ok: true });
  });

  it('refuses a different user once used (400) and keeps the first redeemer', async () => {
    const invite = await makeInvite();
    const first = await createUser();
    const second = await createUser();
    await as(first).post(`/account-invites/${invite.token}/accept`);
    const res = await as(second).post(`/account-invites/${invite.token}/accept`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('This invite has already been used');
    const stored = await prisma.accountInvite.findUniqueOrThrow({ where: { id: invite.id } });
    expect(stored.acceptedBy).toBe(first.id);
  });

  it('404s for an unknown token', async () => {
    const user = await createUser();
    expect((await as(user).post('/account-invites/nope/accept')).status).toBe(404);
  });

  it('is not interchangeable with roster invite tokens', async () => {
    const invite = await makeInvite();
    const user = await createUser();
    expect((await as(user).get(`/invites/${invite.token}`)).status).toBe(404);
  });
});
