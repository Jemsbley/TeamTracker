import request from 'supertest';
import { expect } from 'vitest';
import { app } from '../src/app';
import { signToken } from '../src/auth';
import { prisma } from '../src/prisma';
import { uid } from '../src/util';

export { app, prisma };

export type TestUser = { id: string; email: string; token: string };

let seq = 0;
const nextEmail = (prefix = 'user') => `${prefix}-${++seq}-${Date.now()}@example.com`;

/** A user created straight in the database (no default roster), with a token. */
export async function createUser(
  opts: { email?: string; username?: string | null; accountType?: 'user' | 'admin' | 'test' } = {}
): Promise<TestUser> {
  const user = await prisma.user.create({
    data: {
      email: opts.email ?? nextEmail(),
      username: opts.username === undefined ? 'tester' : opts.username,
      accountType: opts.accountType ?? 'user',
    },
  });
  return { id: user.id, email: user.email, token: signToken({ userId: user.id }) };
}

/** Sign in through POST /auth/google, like the frontend does on first login. */
export async function signInWithGoogle(email = nextEmail('google'), sub = `g-${uid()}`) {
  return request(app)
    .post('/auth/google')
    .send({ credential: JSON.stringify({ email, sub, email_verified: true }) });
}

/** A roster owned by `owner` (plus memberships for anyone in `members`). */
export async function createRoster(
  owner: TestUser,
  opts: { name?: string; members?: Array<{ user: TestUser; role: 'editor' | 'viewer' }> } = {}
) {
  const id = uid();
  await prisma.roster.create({ data: { id, userId: owner.id, name: opts.name ?? 'Roster' } });
  await prisma.rosterMembership.create({
    data: { rosterId: id, userId: owner.id, role: 'owner', isPrimary: true },
  });
  for (const m of opts.members ?? []) {
    await prisma.rosterMembership.create({ data: { rosterId: id, userId: m.user.id, role: m.role } });
  }
  return id;
}

/** A supertest agent whose requests carry `user`'s bearer token. */
export function as(user: TestUser) {
  const auth = { Authorization: `Bearer ${user.token}` };
  return {
    get: (url: string) => request(app).get(url).set(auth),
    post: (url: string, body?: object) => request(app).post(url).set(auth).send(body ?? {}),
    patch: (url: string, body?: object) => request(app).patch(url).set(auth).send(body ?? {}),
    delete: (url: string) => request(app).delete(url).set(auth),
  };
}

/** A minimal valid per-player stat line for POST /games. */
export function statLine(playerId: string, overrides: Record<string, unknown> = {}) {
  return {
    playerId,
    agent: 'Jett',
    acs: 250,
    hsPercent: 25,
    kills: 20,
    deaths: 15,
    assists: 5,
    damageDelta: 20,
    adr: 160,
    kastPercent: 72,
    firstKills: 3,
    firstDeaths: 2,
    multikills: 2,
    ...overrides,
  };
}

/** A roster with one user at every role, plus a signed-in outsider. */
export async function createTeam(opts: { name?: string } = {}) {
  const owner = await createUser({ username: 'owner' });
  const editor = await createUser({ username: 'editor' });
  const viewer = await createUser({ username: 'viewer' });
  const outsider = await createUser({ username: 'outsider' });
  const rosterId = await createRoster(owner, {
    name: opts.name,
    members: [
      { user: editor, role: 'editor' },
      { user: viewer, role: 'viewer' },
    ],
  });
  return { owner, editor, viewer, outsider, rosterId };
}

/** A player inserted straight into the database. */
export async function createPlayer(
  rosterId: string,
  opts: { name?: string; createdBy?: TestUser; linkedUserId?: string | null } = {}
) {
  return prisma.player.create({
    data: {
      id: uid(),
      rosterId,
      name: opts.name ?? 'Player',
      isMainRoster: true,
      userId: opts.createdBy?.id ?? null,
      linkedUserId: opts.linkedUserId ?? null,
    },
  });
}

/** A series inserted straight into the database. */
export async function createSeries(
  rosterId: string,
  opts: { opponent?: string; date?: string; createdBy?: TestUser } = {}
) {
  return prisma.series.create({
    data: {
      id: uid(),
      rosterId,
      opponent: opts.opponent ?? 'Opponent',
      date: opts.date ?? '2026-10-01',
      userId: opts.createdBy?.id ?? null,
    },
  });
}

/** A game inserted straight into the database (bypasses auto-ordering). */
export async function createGame(
  seriesId: string,
  opts: {
    id?: string;
    map?: string;
    date?: string;
    order?: number | null;
    stats?: object[];
    createdBy?: TestUser;
  } = {}
) {
  return prisma.game.create({
    data: {
      id: opts.id ?? uid(),
      seriesId,
      map: opts.map ?? 'Ascent',
      date: opts.date ?? '2026-10-01',
      order: opts.order === undefined ? null : opts.order,
      stats: opts.stats ?? [],
      userId: opts.createdBy?.id ?? null,
    },
  });
}

/** A scouting report inserted straight into the database. */
export async function createReport(
  creator: TestUser,
  opts: { rosterId?: string | null; teamName?: string } = {}
) {
  return prisma.scoutingReport.create({
    data: {
      id: uid(),
      userId: creator.id,
      rosterId: opts.rosterId ?? null,
      teamName: opts.teamName ?? 'Rivals',
    },
  });
}

/** Every object key anywhere inside `value`, for "never leaks X" checks. */
export function deepKeys(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(deepKeys);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => [k, ...deepKeys(v)]);
  }
  return [];
}

/** Assert a response is a zod validation failure. */
export function expectValidationError(res: { status: number; body: { error?: unknown } }) {
  expect({ status: res.status, error: res.body.error }).toEqual({
    status: 400,
    error: 'Validation failed',
  });
}
