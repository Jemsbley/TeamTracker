import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app, createUser, prisma, signInWithGoogle } from './helpers';

const credential = (payload: object) => JSON.stringify(payload);

describe('POST /auth/google', () => {
  it('creates a user with a "Main" roster and an owner/primary membership on first sign-in', async () => {
    const res = await signInWithGoogle('new@example.com', 'g-new');
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: 'new@example.com',
      username: null,
      accountType: 'user',
      settings: null,
    });

    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'new@example.com' } });
    expect(user.googleId).toBe('g-new');
    const rosters = await prisma.roster.findMany({ where: { userId: user.id } });
    expect(rosters).toHaveLength(1);
    expect(rosters[0].name).toBe('Main');
    const memberships = await prisma.rosterMembership.findMany({ where: { userId: user.id } });
    expect(memberships).toEqual([
      expect.objectContaining({ rosterId: rosters[0].id, role: 'owner', isPrimary: true }),
    ]);
  });

  it('issues a token that authenticates as the new user', async () => {
    const res = await signInWithGoogle('token@example.com');
    const me = await request(app).get('/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.id).toBe(res.body.user.id);
  });

  it('reuses the existing account on a second sign-in without seeding another roster', async () => {
    const first = await signInWithGoogle('again@example.com', 'g-again');
    const second = await signInWithGoogle('again@example.com', 'g-again');
    expect(second.status).toBe(200);
    expect(second.body.user.id).toBe(first.body.user.id);
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.roster.count()).toBe(1);
    expect(await prisma.rosterMembership.count()).toBe(1);
  });

  it('matches accounts by email case-insensitively and stores it lowercased', async () => {
    const first = await signInWithGoogle('MiXeD@Example.com', 'g-mixed');
    expect(first.body.user.email).toBe('mixed@example.com');
    const second = await signInWithGoogle('mixed@EXAMPLE.com', 'g-mixed');
    expect(second.body.user.id).toBe(first.body.user.id);
  });

  it('records the Google id on an existing account that has none, without a new roster', async () => {
    const legacy = await createUser({ email: 'legacy@example.com', username: 'legacy' });
    const res = await signInWithGoogle('legacy@example.com', 'g-legacy');
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: legacy.id, username: 'legacy' });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(user.googleId).toBe('g-legacy');
    expect(await prisma.roster.count()).toBe(0);
  });

  it('returns the stored username and settings for an existing account', async () => {
    const first = await signInWithGoogle('prefs@example.com');
    await prisma.user.update({
      where: { id: first.body.user.id },
      data: { username: 'prefs', settings: { theme: 'dark' } },
    });
    const res = await signInWithGoogle('prefs@example.com');
    expect(res.body.user).toMatchObject({ username: 'prefs', settings: { theme: 'dark' } });
  });

  it('promotes the seed admin email to admin on first sign-in', async () => {
    const res = await signInWithGoogle('seed-admin@example.com');
    expect(res.status).toBe(200);
    expect(res.body.user.accountType).toBe('admin');
  });

  it('promotes the seed admin email regardless of case', async () => {
    const res = await signInWithGoogle('Seed-Admin@Example.com');
    expect(res.body.user.accountType).toBe('admin');
  });

  it('promotes an existing seed admin account that was demoted', async () => {
    const existing = await createUser({ email: 'seed-admin@example.com', accountType: 'user' });
    const res = await signInWithGoogle('seed-admin@example.com');
    expect(res.body.user).toMatchObject({ id: existing.id, accountType: 'admin' });
  });

  it('does not promote other emails, and keeps a test account type', async () => {
    const plain = await signInWithGoogle('someone@example.com');
    expect(plain.body.user.accountType).toBe('user');
    await createUser({ email: 'tester@example.com', accountType: 'test' });
    const tester = await signInWithGoogle('tester@example.com');
    expect(tester.body.user.accountType).toBe('test');
  });

  it('rejects an unverified Google email with 401 and creates nothing', async () => {
    const res = await request(app)
      .post('/auth/google')
      .send({ credential: credential({ email: 'unverified@example.com', sub: 'g-u', email_verified: false }) });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/could not be verified/);
    expect(await prisma.user.count()).toBe(0);
  });

  it('rejects a token payload without an email with 401', async () => {
    const res = await request(app)
      .post('/auth/google')
      .send({ credential: credential({ sub: 'g-x', email_verified: true }) });
    expect(res.status).toBe(401);
  });

  // Regression: a forged credential used to surface as a 500.
  it('rejects a forged credential with 401', async () => {
    const res = await request(app).post('/auth/google').send({ credential: 'not-a-real-jwt' });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/could not be verified/);
  });

  it('never creates an account for a forged credential', async () => {
    await request(app).post('/auth/google').send({ credential: 'not-a-real-jwt' });
    expect(await prisma.user.count()).toBe(0);
  });

  it('rejects a missing or empty credential with a validation error', async () => {
    for (const body of [{}, { credential: '' }, { credential: 42 }]) {
      const res = await request(app).post('/auth/google').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
    }
  });

  // Regression: matching by email only made a changed Google email collide
  // with the unique googleId and fail with a 500.
  it('signs a Google account whose email changed into the same account, and follows the new email', async () => {
    const first = await signInWithGoogle('old-address@example.com', 'g-same-sub');
    const res = await signInWithGoogle('new-address@example.com', 'g-same-sub');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(first.body.user.id);
    expect(res.body.user.email).toBe('new-address@example.com');
    expect(await prisma.user.count()).toBe(1);
    // No second "Main" roster either.
    expect(await prisma.roster.count()).toBe(1);
  });

  it("keeps the old email when another account already has the Google account's new one", async () => {
    const first = await signInWithGoogle('mine@example.com', 'g-mine');
    await signInWithGoogle('taken@example.com', 'g-other');
    const res = await signInWithGoogle('taken@example.com', 'g-mine');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(first.body.user.id);
    expect(res.body.user.email).toBe('mine@example.com');
  });
});

describe('Bearer token checks on protected routes', () => {
  const protectedRoutes: Array<[string, string]> = [
    ['get', '/me'],
    ['get', '/me/state'],
    ['get', '/rosters'],
    ['get', '/players'],
    ['get', '/series'],
    ['get', '/games'],
    ['get', '/scouting-reports'],
    ['get', '/invites/some-token'],
    ['get', '/account-invites/some-token'],
    ['get', '/admin/users'],
    ['get', '/rosters/r1/members'],
    ['post', '/rosters/r1/invites'],
  ];

  it.each(protectedRoutes)('%s %s without an Authorization header is 401', async (method, url) => {
    const res = await (request(app) as unknown as Record<string, (u: string) => request.Test>)[method](url);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Missing or malformed/);
  });

  it('rejects a non-Bearer scheme', async () => {
    const user = await createUser();
    const res = await request(app).get('/me').set('Authorization', `Basic ${user.token}`);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Missing or malformed/);
  });

  it('rejects a lowercase "bearer" scheme', async () => {
    const user = await createUser();
    const res = await request(app).get('/me').set('Authorization', `bearer ${user.token}`);
    expect(res.status).toBe(401);
  });

  it('rejects an empty Bearer token', async () => {
    const res = await request(app).get('/me').set('Authorization', 'Bearer ');
    expect(res.status).toBe(401);
  });

  it('rejects a garbage token', async () => {
    const res = await request(app).get('/me').set('Authorization', 'Bearer not.a.token');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Invalid or expired/);
  });

  it('rejects an expired token', async () => {
    const user = await createUser();
    const expired = jwt.sign(
      { userId: user.id, exp: Math.floor(Date.now() / 1000) - 60 },
      'test-jwt-secret'
    );
    const res = await request(app).get('/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/Invalid or expired/);
  });

  it('rejects a token signed with a different secret', async () => {
    const user = await createUser();
    const forged = jwt.sign({ userId: user.id }, 'some-other-secret');
    const res = await request(app).get('/me').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it('rejects an unsigned (alg: none) token', async () => {
    const user = await createUser();
    const unsigned = jwt.sign({ userId: user.id }, '', { algorithm: 'none' });
    const res = await request(app).get('/me').set('Authorization', `Bearer ${unsigned}`);
    expect(res.status).toBe(401);
  });

  it('accepts a valid token with surrounding whitespace', async () => {
    const user = await createUser();
    const res = await request(app).get('/me').set('Authorization', `Bearer   ${user.token}  `);
    expect(res.status).toBe(200);
  });

  it('leaves /health and /auth/google public', async () => {
    expect((await request(app).get('/health')).status).toBe(200);
    expect((await signInWithGoogle()).status).toBe(200);
  });
});
