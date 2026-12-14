import { describe, expect, it } from 'vitest';
import {
  as,
  createGame,
  createRoster,
  createSeries,
  createTeam,
  createUser,
  expectValidationError,
  prisma,
} from './helpers';

const body = (rosterId: string, extra: object = {}) => ({
  rosterId,
  opponent: 'Sentinels',
  date: '2026-10-05',
  ...extra,
});

const pickBan = {
  pool: ['Ascent', 'Bind'],
  moves: [{ team: 'us', action: 'ban', map: 'Bind' }],
};

describe('GET /series', () => {
  it('lists series on rosters the caller belongs to only', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const mine = await createSeries(rosterId);
    await createSeries(await createRoster(outsider));
    const res = await as(viewer).get('/series');
    expect(res.status).toBe(200);
    expect(res.body.map((s: { id: string }) => s.id)).toEqual([mine.id]);
    expect(res.body[0]).not.toHaveProperty('userId');
  });
});

describe('POST /series', () => {
  it('creates a series with opaque JSON fields round-tripped', async () => {
    const { editor, rosterId } = await createTeam();
    const videos = [{ url: 'https://youtu.be/x', label: 'POV' }];
    const vodReviews = [{ t: 12, note: 'late rotate' }];
    const res = await as(editor).post(
      '/series',
      body(rosterId, { format: 'BO3', pickBan, videos, vodReviews, notes: 'scrim', scoutingReportId: 'r1' })
    );
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      rosterId,
      opponent: 'Sentinels',
      date: '2026-10-05',
      format: 'BO3',
      pickBan,
      videos,
      vodReviews,
      notes: 'scrim',
      scoutingReportId: 'r1',
    });
    const stored = await prisma.series.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored.userId).toBe(editor.id);
  });

  it('fills optional fields with null when omitted, and accepts a client id', async () => {
    const { owner, rosterId } = await createTeam();
    const res = await as(owner).post('/series', body(rosterId, { id: 's-client' }));
    expect(res.body).toMatchObject({
      id: 's-client',
      format: null,
      pickBan: null,
      videos: null,
      vodReviews: null,
      notes: null,
      scoutingReportId: null,
    });
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    expect((await as(viewer).post('/series', body(rosterId))).status).toBe(403);
    expect((await as(outsider).post('/series', body(rosterId))).status).toBe(404);
    expect(await prisma.series.count()).toBe(0);
  });

  it('validates the body', async () => {
    const { owner, rosterId } = await createTeam();
    const bad = [
      {},
      { rosterId, date: '2026-10-05' },
      { rosterId, opponent: 'X' },
      body(rosterId, { date: '' }),
      body(rosterId, { date: 'x'.repeat(41) }),
      body(rosterId, { opponent: 'x'.repeat(201) }),
      body(rosterId, { format: 'BO7' }),
      body(rosterId, { notes: 'x'.repeat(20_001) }),
      body(rosterId, { scoutingReportId: 'x'.repeat(65) }),
    ];
    for (const b of bad) expectValidationError(await as(owner).post('/series', b));
    expect(await prisma.series.count()).toBe(0);
  });
});

describe('PATCH /series/:id', () => {
  it('lets an editor update fields and clear the scouting report link with null', async () => {
    const { editor, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    await prisma.series.update({ where: { id: s.id }, data: { scoutingReportId: 'r1' } });

    const res = await as(editor).patch(`/series/${s.id}`, {
      opponent: 'Cloud9',
      format: 'BO5',
      pickBan,
      scoutingReportId: null,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      opponent: 'Cloud9',
      format: 'BO5',
      pickBan,
      scoutingReportId: null,
      date: s.date,
    });
  });

  it('leaves the scouting report link alone when omitted', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    await prisma.series.update({ where: { id: s.id }, data: { scoutingReportId: 'r1' } });
    const res = await as(owner).patch(`/series/${s.id}`, { notes: 'n' });
    expect(res.body.scoutingReportId).toBe('r1');
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const s = await createSeries(rosterId, { opponent: 'Same' });
    expect((await as(viewer).patch(`/series/${s.id}`, { opponent: 'X' })).status).toBe(403);
    expect((await as(outsider).patch(`/series/${s.id}`, { opponent: 'X' })).status).toBe(404);
    expect((await prisma.series.findUniqueOrThrow({ where: { id: s.id } })).opponent).toBe('Same');
  });

  it('404s for an unknown series', async () => {
    const user = await createUser();
    expect((await as(user).patch('/series/missing', { opponent: 'X' })).status).toBe(404);
  });

  it('moves a series (with its games) to another roster the caller can edit', async () => {
    const { owner, rosterId } = await createTeam();
    const target = await createRoster(owner);
    const s = await createSeries(rosterId);
    const g = await createGame(s.id);
    const res = await as(owner).patch(`/series/${s.id}`, { rosterId: target });
    expect(res.status).toBe(200);
    expect(res.body.rosterId).toBe(target);
    expect((await prisma.game.findUniqueOrThrow({ where: { id: g.id } })).seriesId).toBe(s.id);
  });

  it('refuses a move to a roster where the caller is a viewer (403) or not a member (404)', async () => {
    const { editor, rosterId } = await createTeam();
    const other = await createTeam();
    await prisma.rosterMembership.create({
      data: { rosterId: other.rosterId, userId: editor.id, role: 'viewer' },
    });
    const s = await createSeries(rosterId);
    expect((await as(editor).patch(`/series/${s.id}`, { rosterId: other.rosterId })).status).toBe(403);
    expect((await as(editor).patch(`/series/${s.id}`, { rosterId: 'missing' })).status).toBe(404);
    expect((await prisma.series.findUniqueOrThrow({ where: { id: s.id } })).rosterId).toBe(rosterId);
  });

  it('validates the patch', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    expectValidationError(await as(owner).patch(`/series/${s.id}`, { format: 'BO2' }));
    expectValidationError(await as(owner).patch(`/series/${s.id}`, { date: '' }));
  });
});

describe('DELETE /series/:id', () => {
  it('deletes the series and cascades its games', async () => {
    const { editor, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const other = await createSeries(rosterId);
    await createGame(s.id);
    await createGame(s.id);
    const keep = await createGame(other.id);

    expect((await as(editor).delete(`/series/${s.id}`)).status).toBe(204);
    expect(await prisma.series.findUnique({ where: { id: s.id } })).toBeNull();
    expect(await prisma.game.findMany({ where: { seriesId: s.id } })).toEqual([]);
    expect(await prisma.game.findUnique({ where: { id: keep.id } })).not.toBeNull();
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    expect((await as(viewer).delete(`/series/${s.id}`)).status).toBe(403);
    expect((await as(outsider).delete(`/series/${s.id}`)).status).toBe(404);
    expect(await prisma.series.findUnique({ where: { id: s.id } })).not.toBeNull();
  });

  it('404s for an unknown series', async () => {
    const user = await createUser();
    expect((await as(user).delete('/series/missing')).status).toBe(404);
  });
});
