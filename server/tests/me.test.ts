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
  deepKeys,
  expectValidationError,
  prisma,
  statLine,
} from './helpers';

describe('GET /me', () => {
  it('returns the caller profile including settings', async () => {
    const user = await createUser({ username: 'jett', accountType: 'test' });
    await prisma.user.update({ where: { id: user.id }, data: { settings: { accent: '#5EA444' } } });
    const res = await as(user).get('/me');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user.id,
      email: user.email,
      username: 'jett',
      accountType: 'test',
      settings: { accent: '#5EA444' },
      createdAt: expect.any(String),
    });
  });

  it('returns settings as null when never set, and never exposes internal fields', async () => {
    const user = await createUser({ username: null });
    const res = await as(user).get('/me');
    expect(res.body.settings).toBeNull();
    expect(res.body.username).toBeNull();
    expect(res.body).not.toHaveProperty('passwordHash');
    expect(res.body).not.toHaveProperty('googleId');
  });

  it('404s when the token belongs to a deleted account', async () => {
    const user = await createUser();
    await prisma.user.delete({ where: { id: user.id } });
    const res = await as(user).get('/me');
    expect(res.status).toBe(404);
  });
});

describe('PATCH /me', () => {
  it('updates the username', async () => {
    const user = await createUser({ username: null });
    const res = await as(user).patch('/me', { username: 'sova' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: user.id,
      email: user.email,
      username: 'sova',
      accountType: 'user',
      settings: null,
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).username).toBe('sova');
  });

  it('trims the username', async () => {
    const user = await createUser();
    const res = await as(user).patch('/me', { username: '  omen  ' });
    expect(res.body.username).toBe('omen');
  });

  // Regression: whitespace-only usernames used to be saved as "".
  it('rejects a whitespace-only username and keeps the old one', async () => {
    const user = await createUser({ username: 'keep' });
    const res = await as(user).patch('/me', { username: '   ' });
    expect(res.status).toBe(400);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).username).toBe('keep');
  });

  it('rejects an empty, overlong, or non-string username', async () => {
    const user = await createUser();
    for (const username of ['', 'x'.repeat(41), 42, null]) {
      expectValidationError(await as(user).patch('/me', { username }));
    }
    expect((await as(user).patch('/me', { username: 'x'.repeat(40) })).status).toBe(200);
  });

  it('stores settings whole and replaces them on the next update', async () => {
    const user = await createUser();
    const first = await as(user).patch('/me', {
      settings: { colors: { win: '#5EA444' }, hiddenStats: ['adr'] },
    });
    expect(first.status).toBe(200);
    expect(first.body.settings).toEqual({ colors: { win: '#5EA444' }, hiddenStats: ['adr'] });

    const second = await as(user).patch('/me', { settings: { compact: true } });
    expect(second.body.settings).toEqual({ compact: true });
    const me = await as(user).get('/me');
    expect(me.body.settings).toEqual({ compact: true });
  });

  it('updates username and settings together', async () => {
    const user = await createUser();
    const res = await as(user).patch('/me', { username: 'kayo', settings: { a: 1 } });
    expect(res.body).toMatchObject({ username: 'kayo', settings: { a: 1 } });
  });

  it('leaves the username alone when only settings change', async () => {
    const user = await createUser({ username: 'stay' });
    const res = await as(user).patch('/me', { settings: { a: 1 } });
    expect(res.body.username).toBe('stay');
  });

  it('rejects settings that are not an object', async () => {
    const user = await createUser();
    for (const settings of ['dark', 5, true, null, ['a', 'b']]) {
      expectValidationError(await as(user).patch('/me', { settings }));
    }
  });

  it('rejects settings over 64,000 characters of JSON', async () => {
    const user = await createUser();
    const res = await as(user).patch('/me', { settings: { blob: 'x'.repeat(64_000) } });
    expectValidationError(res);
    expect(res.body.issues[0].message).toBe('Settings too large');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).settings).toBeNull();
  });

  it('accepts settings right at the size limit', async () => {
    const user = await createUser();
    // {"b":"..."} is 8 characters of overhead.
    const res = await as(user).patch('/me', { settings: { b: 'x'.repeat(64_000 - 8) } });
    expect(res.status).toBe(200);
  });

  it('rejects an empty body', async () => {
    const user = await createUser();
    const res = await as(user).patch('/me', {});
    expectValidationError(res);
    expect(res.body.issues[0].message).toBe('Nothing to update');
  });

  it('ignores fields it does not manage, like accountType or email', async () => {
    const user = await createUser({ username: 'u' });
    const res = await as(user).patch('/me', {
      username: 'v',
      accountType: 'admin',
      email: 'hijack@example.com',
    });
    expect(res.status).toBe(200);
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.accountType).toBe('user');
    expect(stored.email).toBe(user.email);
  });

  it('rejects a body with only unknown fields', async () => {
    const user = await createUser();
    expectValidationError(await as(user).patch('/me', { accountType: 'admin' }));
  });
});

describe('DELETE /me', () => {
  it('deletes the account and cascades the rosters it created', async () => {
    const user = await createUser();
    const rosterId = await createRoster(user);
    const player = await createPlayer(rosterId);
    const series = await createSeries(rosterId);
    const game = await createGame(series.id);

    const res = await as(user).delete('/me');
    expect(res.status).toBe(204);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await prisma.roster.findUnique({ where: { id: rosterId } })).toBeNull();
    expect(await prisma.player.findUnique({ where: { id: player.id } })).toBeNull();
    expect(await prisma.series.findUnique({ where: { id: series.id } })).toBeNull();
    expect(await prisma.game.findUnique({ where: { id: game.id } })).toBeNull();
    expect(await prisma.rosterMembership.count()).toBe(0);
  });

  it('unlinks player slots the user held on rosters they do not own', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const slot = await createPlayer(rosterId, { linkedUserId: editor.id });

    expect((await as(editor).delete('/me')).status).toBe(204);
    const after = await prisma.player.findUniqueOrThrow({ where: { id: slot.id } });
    expect(after.linkedUserId).toBeNull();
    // The teammate's roster and their membership survive.
    expect(await prisma.roster.findUnique({ where: { id: rosterId } })).not.toBeNull();
    expect(
      await prisma.rosterMembership.findUnique({
        where: { rosterId_userId: { rosterId, userId: owner.id } },
      })
    ).not.toBeNull();
  });

  it("keeps content the user created on a teammate's roster, just without a creator", async () => {
    const { editor, rosterId } = await createTeam();
    const player = await createPlayer(rosterId, { createdBy: editor });
    const series = await createSeries(rosterId, { createdBy: editor });
    const report = await createReport(editor, { rosterId });

    await as(editor).delete('/me');
    expect((await prisma.player.findUniqueOrThrow({ where: { id: player.id } })).userId).toBeNull();
    expect((await prisma.series.findUniqueOrThrow({ where: { id: series.id } })).userId).toBeNull();
    const kept = await prisma.scoutingReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(kept).toMatchObject({ userId: null, rosterId });
  });

  it('leaves the token unusable for /me afterwards', async () => {
    const user = await createUser();
    await as(user).delete('/me');
    expect((await as(user).get('/me')).status).toBe(404);
  });
});

describe('DELETE /me/data', () => {
  it('deletes every owned roster and personal scouting reports, keeping the account', async () => {
    const user = await createUser();
    const a = await createRoster(user);
    const b = await createRoster(user);
    const series = await createSeries(a);
    await createGame(series.id);
    await createPlayer(b);
    const personal = await createReport(user);
    const attached = await createReport(user, { rosterId: a });

    const res = await as(user).delete('/me/data');
    expect(res.status).toBe(204);
    expect(await prisma.user.findUnique({ where: { id: user.id } })).not.toBeNull();
    expect(await prisma.roster.count()).toBe(0);
    expect(await prisma.player.count()).toBe(0);
    expect(await prisma.series.count()).toBe(0);
    expect(await prisma.game.count()).toBe(0);
    expect(await prisma.scoutingReport.findUnique({ where: { id: personal.id } })).toBeNull();
    expect(await prisma.scoutingReport.findUnique({ where: { id: attached.id } })).toBeNull();

    const state = await as(user).get('/me/state');
    expect(state.body).toEqual({ rosters: [], players: [], series: [], games: [], scoutingReports: [] });
  });

  it('leaves rosters the user is only a member of, and other users\' data', async () => {
    const { editor, viewer, outsider, rosterId } = await createTeam();
    await createRoster(editor);
    const theirs = await createReport(outsider);
    const shared = await createReport(viewer, { rosterId });

    await as(editor).delete('/me/data');
    expect(await prisma.roster.findUnique({ where: { id: rosterId } })).not.toBeNull();
    expect(
      await prisma.rosterMembership.findUnique({
        where: { rosterId_userId: { rosterId, userId: editor.id } },
      })
    ).not.toBeNull();
    expect(await prisma.scoutingReport.findUnique({ where: { id: theirs.id } })).not.toBeNull();
    expect(await prisma.scoutingReport.findUnique({ where: { id: shared.id } })).not.toBeNull();
  });

  it('succeeds when there is nothing to delete', async () => {
    const user = await createUser();
    expect((await as(user).delete('/me/data')).status).toBe(204);
  });
});

describe('GET /me/state', () => {
  it('returns only rosters the user belongs to, with their role and primary flag', async () => {
    const { owner, editor, viewer, outsider, rosterId } = await createTeam({ name: 'Shared' });
    const own = await createRoster(viewer, { name: 'Viewer Own' });
    await createRoster(outsider, { name: 'Elsewhere' });

    const res = await as(viewer).get('/me/state');
    expect(res.status).toBe(200);
    const rosters = [...res.body.rosters].sort((x: { name: string }, y: { name: string }) =>
      x.name.localeCompare(y.name)
    );
    expect(rosters).toEqual([
      { id: rosterId, name: 'Shared', notes: null, myRole: 'viewer', isPrimary: false },
      { id: own, name: 'Viewer Own', notes: null, myRole: 'owner', isPrimary: true },
    ]);

    const ownerState = await as(owner).get('/me/state');
    expect(ownerState.body.rosters).toEqual([
      expect.objectContaining({ id: rosterId, myRole: 'owner', isPrimary: true }),
    ]);
    const editorState = await as(editor).get('/me/state');
    expect(editorState.body.rosters).toEqual([
      expect.objectContaining({ id: rosterId, myRole: 'editor', isPrimary: false }),
    ]);
  });

  it("includes the visible rosters' players, series and games and nothing else", async () => {
    const { viewer, outsider, rosterId } = await createTeam();
    const player = await createPlayer(rosterId);
    const series = await createSeries(rosterId);
    const game = await createGame(series.id, { stats: [statLine(player.id)] });

    const otherRoster = await createRoster(outsider);
    await createPlayer(otherRoster);
    const otherSeries = await createSeries(otherRoster);
    await createGame(otherSeries.id);

    const res = await as(viewer).get('/me/state');
    expect(res.body.players.map((p: { id: string }) => p.id)).toEqual([player.id]);
    expect(res.body.series.map((s: { id: string }) => s.id)).toEqual([series.id]);
    expect(res.body.games.map((g: { id: string }) => g.id)).toEqual([game.id]);
    expect(res.body.games[0].stats).toEqual([statLine(player.id)]);
  });

  it("includes roster-attached reports and the caller's own unattached ones, but not others' unattached", async () => {
    const { owner, viewer, outsider, rosterId } = await createTeam();
    const attachedByOwner = await createReport(owner, { rosterId });
    const mine = await createReport(viewer);
    await createReport(owner); // owner's personal report: private
    await createReport(outsider); // stranger's personal report
    const otherRoster = await createRoster(outsider);
    await createReport(outsider, { rosterId: otherRoster });

    const res = await as(viewer).get('/me/state');
    const ids = res.body.scoutingReports.map((r: { id: string }) => r.id).sort();
    expect(ids).toEqual([attachedByOwner.id, mine.id].sort());
  });

  it('never leaks a userId field on any entity', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const player = await createPlayer(rosterId, { createdBy: owner, linkedUserId: editor.id });
    const series = await createSeries(rosterId, { createdBy: owner });
    await createGame(series.id, { createdBy: owner, stats: [statLine(player.id)] });
    await createReport(owner, { rosterId });
    await createReport(owner);

    const res = await as(owner).get('/me/state');
    for (const key of ['rosters', 'players', 'series', 'games', 'scoutingReports']) {
      expect(res.body[key].length).toBeGreaterThan(0);
    }
    expect(deepKeys(res.body)).not.toContain('userId');
    // The linked account is still visible (that's how the UI shows "claimed").
    expect(res.body.players[0].linkedUserId).toBe(editor.id);
  });

  it('returns empty collections for a user with no rosters', async () => {
    const user = await createUser();
    const res = await as(user).get('/me/state');
    expect(res.body).toEqual({ rosters: [], players: [], series: [], games: [], scoutingReports: [] });
  });
});
