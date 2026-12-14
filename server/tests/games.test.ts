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

const body = (seriesId: string, extra: object = {}) => ({
  seriesId,
  map: 'Ascent',
  date: '2026-10-05',
  stats: [] as object[],
  ...extra,
});

const ordersIn = async (seriesId: string) =>
  Object.fromEntries(
    (await prisma.game.findMany({ where: { seriesId } })).map((g) => [g.id, g.order])
  );

describe('GET /games', () => {
  it("lists games in series on the caller's rosters only", async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const g = await createGame(s.id);
    const foreign = await createSeries(await createRoster(outsider));
    await createGame(foreign.id);

    const res = await as(viewer).get('/games');
    expect(res.status).toBe(200);
    expect(res.body.map((x: { id: string }) => x.id)).toEqual([g.id]);
    expect(res.body[0]).not.toHaveProperty('userId');
  });
});

describe('POST /games', () => {
  it('creates a game with stats, rounds and raw JSON stored as given', async () => {
    const { editor, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const p = await createPlayer(rosterId);
    const rounds = [
      { result: 'W', firstBlood: true, firstBloodPlayerId: p.id, planted: true, category: 'gun' },
      { result: 'L', clutch: true, clutchPlayerId: p.id, clutchWon: false, category: 'save' },
    ];
    const rawJson = { data: { metadata: { mapName: 'Ascent' } } };
    const res = await as(editor).post(
      '/games',
      body(s.id, {
        scoreFor: 13,
        scoreAgainst: 11,
        startingSide: 'Attack',
        rounds,
        stats: [statLine(p.id)],
        rawJson,
      })
    );
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      seriesId: s.id,
      map: 'Ascent',
      date: '2026-10-05',
      order: 1,
      scoreFor: 13,
      scoreAgainst: 11,
      startingSide: 'Attack',
      rounds,
      stats: [statLine(p.id)],
      rawJson,
    });
    const stored = await prisma.game.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored.userId).toBe(editor.id);
  });

  it('accepts a stat line without adr', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const line = statLine('p1');
    delete (line as Record<string, unknown>).adr;
    const res = await as(owner).post('/games', body(s.id, { stats: [line] }));
    expect(res.status).toBe(201);
  });

  it('appends new games in order 1..N', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const orders = [];
    for (let i = 0; i < 3; i++) {
      orders.push((await as(owner).post('/games', body(s.id))).body.order);
    }
    expect(orders).toEqual([1, 2, 3]);
  });

  it('normalizes sibling order to 1..N before appending', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const a = await createGame(s.id, { order: 7 });
    const b = await createGame(s.id, { order: 3 });
    const c = await createGame(s.id, { order: 12 });

    const res = await as(owner).post('/games', body(s.id));
    expect(res.body.order).toBe(4);
    expect(await ordersIn(s.id)).toEqual({ [b.id]: 1, [a.id]: 2, [c.id]: 3, [res.body.id]: 4 });
  });

  it('orders unordered siblings after ordered ones, then by date, then by id', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const late = await createGame(s.id, { id: 'g-a', order: null, date: '2026-10-09' });
    const early = await createGame(s.id, { id: 'g-b', order: null, date: '2026-10-01' });
    const tieZ = await createGame(s.id, { id: 'g-z', order: 2, date: '2026-10-05' });
    const tieY = await createGame(s.id, { id: 'g-y', order: 2, date: '2026-10-05' });

    await as(owner).post('/games', body(s.id));
    expect(await ordersIn(s.id)).toMatchObject({
      [tieY.id]: 1,
      [tieZ.id]: 2,
      [early.id]: 3,
      [late.id]: 4,
    });
  });

  it('respects an explicit order on the new game', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    await createGame(s.id, { order: 1 });
    const res = await as(owner).post('/games', body(s.id, { order: 5 }));
    expect(res.body.order).toBe(5);
  });

  it('does not reorder games in other series', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const other = await createSeries(rosterId);
    const g = await createGame(other.id, { order: 9 });
    await as(owner).post('/games', body(s.id));
    expect((await prisma.game.findUniqueOrThrow({ where: { id: g.id } })).order).toBe(9);
  });

  it("reorders a teammate's games in the same series", async () => {
    const { owner, editor, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const g = await createGame(s.id, { order: 4, createdBy: owner });
    await as(editor).post('/games', body(s.id));
    expect((await prisma.game.findUniqueOrThrow({ where: { id: g.id } })).order).toBe(1);
  });

  it('forbids viewers (403) and non-members (404), and 404s an unknown series', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    expect((await as(viewer).post('/games', body(s.id))).status).toBe(403);
    expect((await as(outsider).post('/games', body(s.id))).status).toBe(404);
    const res = await as(viewer).post('/games', body('missing'));
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Series not found');
    expect(await prisma.game.count()).toBe(0);
  });

  it('validates the body', async () => {
    const { owner, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const bad = [
      {},
      { seriesId: s.id, map: 'Ascent', date: '2026-10-05' }, // stats required
      body(s.id, { map: '' }),
      body(s.id, { map: 'x'.repeat(61) }),
      body(s.id, { date: '' }),
      body(s.id, { order: 0 }),
      body(s.id, { order: 1.5 }),
      body(s.id, { scoreFor: -1 }),
      body(s.id, { scoreAgainst: 2.5 }),
      body(s.id, { startingSide: 'Left' }),
      body(s.id, { rounds: [{ result: 'D' }] }),
      body(s.id, { rounds: [{ category: 'eco' }] }),
      body(s.id, { stats: [{ playerId: 'p1' }] }),
      body(s.id, { stats: [statLine('p1', { kills: '20' })] }),
      body(s.id, { stats: 'none' }),
    ];
    for (const b of bad) expectValidationError(await as(owner).post('/games', b));
    expect(await prisma.game.count()).toBe(0);
  });
});

describe('PATCH /games/:id', () => {
  it('lets an editor update score, rounds and stats', async () => {
    const { editor, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const g = await createGame(s.id, { order: 1 });
    const res = await as(editor).patch(`/games/${g.id}`, {
      scoreFor: 13,
      scoreAgainst: 5,
      rounds: [{ result: 'W' }],
      stats: [statLine('p1')],
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: g.id,
      map: 'Ascent',
      order: 1,
      scoreFor: 13,
      scoreAgainst: 5,
      rounds: [{ result: 'W' }],
      stats: [statLine('p1')],
    });
    expect(res.body).not.toHaveProperty('userId');
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const s = await createSeries(rosterId);
    const g = await createGame(s.id);
    expect((await as(viewer).patch(`/games/${g.id}`, { map: 'Bind' })).status).toBe(403);
    expect((await as(outsider).patch(`/games/${g.id}`, { map: 'Bind' })).status).toBe(404);
    expect((await prisma.game.findUniqueOrThrow({ where: { id: g.id } })).map).toBe('Ascent');
  });

  it('404s for an unknown game', async () => {
    const user = await createUser();
    const res = await as(user).patch('/games/missing', { map: 'Bind' });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Game not found');
  });

  it('moves a game to another series the caller can edit', async () => {
    const { owner, rosterId } = await createTeam();
    const s1 = await createSeries(rosterId);
    const s2 = await createSeries(await createRoster(owner));
    const g = await createGame(s1.id);
    const res = await as(owner).patch(`/games/${g.id}`, { seriesId: s2.id });
    expect(res.status).toBe(200);
    expect(res.body.seriesId).toBe(s2.id);
  });

  it("refuses a move into a series on a roster the caller can't edit", async () => {
    const { editor, rosterId } = await createTeam();
    const other = await createTeam();
    await prisma.rosterMembership.create({
      data: { rosterId: other.rosterId, userId: editor.id, role: 'viewer' },
    });
    const viewOnly = await createSeries(other.rosterId);
    const stranger = await createSeries(await createRoster(other.owner));
    const g = await createGame((await createSeries(rosterId)).id);

    expect((await as(editor).patch(`/games/${g.id}`, { seriesId: viewOnly.id })).status).toBe(403);
    expect((await as(editor).patch(`/games/${g.id}`, { seriesId: stranger.id })).status).toBe(404);
    expect((await as(editor).patch(`/games/${g.id}`, { seriesId: 'missing' })).status).toBe(404);
  });

  it('validates the patch', async () => {
    const { owner, rosterId } = await createTeam();
    const g = await createGame((await createSeries(rosterId)).id);
    expectValidationError(await as(owner).patch(`/games/${g.id}`, { scoreFor: -2 }));
    expectValidationError(await as(owner).patch(`/games/${g.id}`, { startingSide: 'Up' }));
  });
});

describe('DELETE /games/:id', () => {
  it('lets an editor delete a game', async () => {
    const { editor, rosterId } = await createTeam();
    const g = await createGame((await createSeries(rosterId)).id);
    expect((await as(editor).delete(`/games/${g.id}`)).status).toBe(204);
    expect(await prisma.game.findUnique({ where: { id: g.id } })).toBeNull();
  });

  it('forbids viewers (403) and non-members (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const g = await createGame((await createSeries(rosterId)).id);
    expect((await as(viewer).delete(`/games/${g.id}`)).status).toBe(403);
    expect((await as(outsider).delete(`/games/${g.id}`)).status).toBe(404);
    expect(await prisma.game.findUnique({ where: { id: g.id } })).not.toBeNull();
  });

  it('404s for an unknown game', async () => {
    const user = await createUser();
    expect((await as(user).delete('/games/missing')).status).toBe(404);
  });
});

describe('round sides', () => {
  it('stores the side recorded on each round (imported matches send it)', async () => {
    const { owner, rosterId } = await createTeam();
    const series = await createSeries(rosterId);
    const rounds = [{ result: 'W', side: 'Attack' }, { result: 'L', side: 'Defense' }, { result: 'W' }];
    const res = await as(owner).post('/games', {
      seriesId: series.id,
      map: 'Bind',
      date: '2026-10-01',
      stats: [statLine('p')],
      rounds,
    });
    expect(res.status).toBe(201);
    expect(res.body.rounds).toEqual(rounds);
    const stored = await prisma.game.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored.rounds).toEqual(rounds);
  });

  it('rejects a side that is not Attack or Defense', async () => {
    const { owner, rosterId } = await createTeam();
    const series = await createSeries(rosterId);
    const res = await as(owner).post('/games', {
      seriesId: series.id,
      map: 'Bind',
      date: '2026-10-01',
      stats: [statLine('p')],
      rounds: [{ result: 'W', side: 'Middle' }],
    });
    expectValidationError(res);
  });
});
