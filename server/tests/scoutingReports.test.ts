import { describe, expect, it } from 'vitest';
import {
  as,
  createReport,
  createRoster,
  createTeam,
  createUser,
  expectValidationError,
  prisma,
} from './helpers';

const ids = (body: Array<{ id: string }>) => body.map((r) => r.id).sort();

describe('GET /scouting-reports', () => {
  it("returns roster-attached reports plus the caller's own unattached ones", async () => {
    const { owner, viewer, outsider, rosterId } = await createTeam();
    const attached = await createReport(owner, { rosterId });
    const mine = await createReport(viewer);
    await createReport(owner); // owner's private report
    await createReport(outsider, { rosterId: await createRoster(outsider) });

    const res = await as(viewer).get('/scouting-reports');
    expect(res.status).toBe(200);
    expect(ids(res.body)).toEqual([attached.id, mine.id].sort());
    for (const r of res.body) expect(r).not.toHaveProperty('userId');
  });
});

describe('POST /scouting-reports', () => {
  it('creates an unattached report for any signed-in user', async () => {
    const user = await createUser();
    const res = await as(user).post('/scouting-reports', {
      teamName: 'Rivals',
      note: 'aggressive',
      createdAt: '2026-11-01',
      tags: ['a#1', 'b#2', 'c#3', 'd#4', 'e#5'],
      includeMR24: true,
      minPlayers: 3,
      since: '2026-09-01',
      matches: [{ id: 'm1', rounds: [] }],
      notes: '# Write-up',
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      teamName: 'Rivals',
      note: 'aggressive',
      createdAt: '2026-11-01',
      rosterId: null,
      maps: null,
      tags: ['a#1', 'b#2', 'c#3', 'd#4', 'e#5'],
      includeMR24: true,
      minPlayers: 3,
      since: '2026-09-01',
      matches: [{ id: 'm1', rounds: [] }],
      notes: '# Write-up',
    });
    const stored = await prisma.scoutingReport.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(stored.userId).toBe(user.id);
  });

  it('defaults includeMR24 to false and minPlayers to 5', async () => {
    const user = await createUser();
    const res = await as(user).post('/scouting-reports', { teamName: 'T', id: 'rep-1' });
    expect(res.body).toMatchObject({ id: 'rep-1', includeMR24: false, minPlayers: 5 });
  });

  it('stores legacy per-map data as opaque JSON', async () => {
    const user = await createUser();
    const maps = [{ map: 'Bind', wins: 2, losses: 1, comps: [['Jett', 'Sova']] }];
    const res = await as(user).post('/scouting-reports', { teamName: 'T', maps });
    expect(res.body.maps).toEqual(maps);
  });

  it('lets an editor attach a new report to their roster', async () => {
    const { editor, viewer, rosterId } = await createTeam();
    const res = await as(editor).post('/scouting-reports', { teamName: 'T', rosterId });
    expect(res.status).toBe(201);
    expect(res.body.rosterId).toBe(rosterId);
    // Teammates on the roster see it.
    expect(ids((await as(viewer).get('/scouting-reports')).body)).toEqual([res.body.id]);
  });

  it('forbids attaching to a roster as a viewer (403) or non-member (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    expect((await as(viewer).post('/scouting-reports', { teamName: 'T', rosterId })).status).toBe(403);
    expect((await as(outsider).post('/scouting-reports', { teamName: 'T', rosterId })).status).toBe(404);
    expect(await prisma.scoutingReport.count()).toBe(0);
  });

  it('enforces minPlayers between 3 and 5', async () => {
    const user = await createUser();
    for (const minPlayers of [2, 6, 4.5, '4']) {
      expectValidationError(await as(user).post('/scouting-reports', { teamName: 'T', minPlayers }));
    }
    for (const minPlayers of [3, 4, 5]) {
      expect((await as(user).post('/scouting-reports', { teamName: 'T', minPlayers })).status).toBe(201);
    }
  });

  it('allows at most 10 tags, each 1-100 characters', async () => {
    const user = await createUser();
    const ten = Array.from({ length: 10 }, (_, i) => `p${i}#tag`);
    expect((await as(user).post('/scouting-reports', { teamName: 'T', tags: ten })).status).toBe(201);
    for (const tags of [[...ten, 'eleven#1'], [''], ['x'.repeat(101)], 'p#1']) {
      expectValidationError(await as(user).post('/scouting-reports', { teamName: 'T', tags }));
    }
  });

  it('validates the rest of the body', async () => {
    const user = await createUser();
    const bad = [
      {},
      { teamName: '' },
      { teamName: 'x'.repeat(201) },
      { teamName: 'T', note: 'x'.repeat(2001) },
      { teamName: 'T', createdAt: 'x'.repeat(41) },
      { teamName: 'T', rosterId: 'x'.repeat(65) },
      { teamName: 'T', includeMR24: 'yes' },
      { teamName: 'T', since: 'x'.repeat(41) },
      { teamName: 'T', notes: 'x'.repeat(200_001) },
    ];
    for (const b of bad) expectValidationError(await as(user).post('/scouting-reports', b));
    expect(await prisma.scoutingReport.count()).toBe(0);
  });

  it('accepts a long markdown write-up', async () => {
    const user = await createUser();
    const res = await as(user).post('/scouting-reports', { teamName: 'T', notes: 'x'.repeat(200_000) });
    expect(res.status).toBe(201);
  });
});

describe('PATCH /scouting-reports/:id', () => {
  it('lets the creator edit their unattached report', async () => {
    const user = await createUser();
    const r = await createReport(user);
    const res = await as(user).patch(`/scouting-reports/${r.id}`, {
      teamName: 'Renamed',
      since: null,
      notes: null,
      minPlayers: 4,
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: r.id, teamName: 'Renamed', minPlayers: 4, since: null });
    expect(res.body).not.toHaveProperty('userId');
  });

  it('hides unattached reports from everyone but the creator (404)', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const r = await createReport(owner, { teamName: 'Private' });
    expect((await as(editor).patch(`/scouting-reports/${r.id}`, { teamName: 'X' })).status).toBe(404);
    // Not even by trying to claim it onto a roster the attacker edits.
    expect((await as(editor).patch(`/scouting-reports/${r.id}`, { rosterId })).status).toBe(404);
    const after = await prisma.scoutingReport.findUniqueOrThrow({ where: { id: r.id } });
    expect(after).toMatchObject({ teamName: 'Private', rosterId: null });
  });

  it('follows roster roles for attached reports: editor/owner ok, viewer 403, outsider 404', async () => {
    const { owner, editor, viewer, outsider, rosterId } = await createTeam();
    const r = await createReport(viewer, { rosterId });
    expect((await as(editor).patch(`/scouting-reports/${r.id}`, { note: 'e' })).status).toBe(200);
    expect((await as(owner).patch(`/scouting-reports/${r.id}`, { note: 'o' })).status).toBe(200);
    // The viewer created it, but roster roles decide once it's attached.
    expect((await as(viewer).patch(`/scouting-reports/${r.id}`, { note: 'v' })).status).toBe(403);
    expect((await as(outsider).patch(`/scouting-reports/${r.id}`, { note: 'x' })).status).toBe(404);
    expect((await prisma.scoutingReport.findUniqueOrThrow({ where: { id: r.id } })).note).toBe('o');
  });

  it('lets the creator attach a personal report to a roster they edit', async () => {
    const { editor, viewer, rosterId } = await createTeam();
    const r = await createReport(editor);
    const res = await as(editor).patch(`/scouting-reports/${r.id}`, { rosterId });
    expect(res.status).toBe(200);
    expect(res.body.rosterId).toBe(rosterId);
    expect(ids((await as(viewer).get('/scouting-reports')).body)).toEqual([r.id]);
  });

  it('refuses attaching to a roster where the caller is a viewer (403) or not a member (404)', async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const mine = await createReport(viewer);
    expect((await as(viewer).patch(`/scouting-reports/${mine.id}`, { rosterId })).status).toBe(403);
    const theirs = await createReport(outsider);
    expect((await as(outsider).patch(`/scouting-reports/${theirs.id}`, { rosterId })).status).toBe(404);
    expect(
      (await prisma.scoutingReport.findUniqueOrThrow({ where: { id: mine.id } })).rosterId
    ).toBeNull();
  });

  it('moves an attached report to another roster only with editor on both', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const ownerOther = await createRoster(owner);
    const r = await createReport(owner, { rosterId });
    expect((await as(editor).patch(`/scouting-reports/${r.id}`, { rosterId: ownerOther })).status).toBe(404);
    const res = await as(owner).patch(`/scouting-reports/${r.id}`, { rosterId: ownerOther });
    expect(res.status).toBe(200);
    expect(res.body.rosterId).toBe(ownerOther);
  });

  it('unlinks a report from its roster with rosterId null', async () => {
    const { editor, viewer, rosterId } = await createTeam();
    const r = await createReport(editor, { rosterId });
    const res = await as(editor).patch(`/scouting-reports/${r.id}`, { rosterId: null });
    expect(res.status).toBe(200);
    expect(res.body.rosterId).toBeNull();
    expect((await as(viewer).get('/scouting-reports')).body).toEqual([]);
    expect(ids((await as(editor).get('/scouting-reports')).body)).toEqual([r.id]);
  });

  it('404s for an unknown report and validates the patch', async () => {
    const user = await createUser();
    expect((await as(user).patch('/scouting-reports/missing', { note: 'x' })).status).toBe(404);
    const r = await createReport(user);
    expectValidationError(await as(user).patch(`/scouting-reports/${r.id}`, { minPlayers: 7 }));
    expectValidationError(
      await as(user).patch(`/scouting-reports/${r.id}`, { tags: Array(11).fill('a#1') })
    );
    expectValidationError(await as(user).patch(`/scouting-reports/${r.id}`, { teamName: '' }));
  });
});

describe('DELETE /scouting-reports/:id', () => {
  it('lets the creator delete their unattached report', async () => {
    const user = await createUser();
    const r = await createReport(user);
    expect((await as(user).delete(`/scouting-reports/${r.id}`)).status).toBe(204);
    expect(await prisma.scoutingReport.findUnique({ where: { id: r.id } })).toBeNull();
  });

  it("404s on someone else's unattached report", async () => {
    const owner = await createUser();
    const other = await createUser();
    const r = await createReport(owner);
    expect((await as(other).delete(`/scouting-reports/${r.id}`)).status).toBe(404);
    expect(await prisma.scoutingReport.findUnique({ where: { id: r.id } })).not.toBeNull();
  });

  it('follows roster roles for attached reports', async () => {
    const { editor, viewer, outsider, rosterId } = await createTeam();
    const r = await createReport(viewer, { rosterId });
    expect((await as(viewer).delete(`/scouting-reports/${r.id}`)).status).toBe(403);
    expect((await as(outsider).delete(`/scouting-reports/${r.id}`)).status).toBe(404);
    expect((await as(editor).delete(`/scouting-reports/${r.id}`)).status).toBe(204);
    expect(await prisma.scoutingReport.findUnique({ where: { id: r.id } })).toBeNull();
  });

  it('404s for an unknown report', async () => {
    const user = await createUser();
    expect((await as(user).delete('/scouting-reports/missing')).status).toBe(404);
  });
});
