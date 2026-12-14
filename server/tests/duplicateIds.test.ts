import { describe, expect, it } from 'vitest';
import { as, createGame, createReport, createSeries, createTeam, prisma, statLine } from './helpers';

/** Every create route accepts a client-chosen id; reusing one is a 409. */
describe('duplicate client-supplied ids', () => {
  it('409s on rosters, series, games and scouting reports, and changes nothing', async () => {
    const { owner, rosterId } = await createTeam();
    const series = await createSeries(rosterId);
    const game = await createGame(series.id);
    const report = await createReport(owner, { rosterId });

    const cases: Array<[string, object]> = [
      ['/rosters', { id: rosterId, name: 'Copy' }],
      ['/series', { id: series.id, rosterId, opponent: 'Copy', date: '2026-10-02' }],
      ['/games', { id: game.id, seriesId: series.id, map: 'Bind', date: '2026-10-02', stats: [statLine('p')] }],
      ['/scouting-reports', { id: report.id, teamName: 'Copy' }],
    ];
    for (const [path, body] of cases) {
      const res = await as(owner).post(path, body);
      expect({ path, status: res.status, error: res.body.error }).toEqual({
        path,
        status: 409,
        error: 'That record already exists',
      });
    }
    expect((await prisma.roster.findUniqueOrThrow({ where: { id: rosterId } })).name).not.toBe('Copy');
    expect((await prisma.series.findUniqueOrThrow({ where: { id: series.id } })).opponent).toBe('Opponent');
    expect((await prisma.game.findUniqueOrThrow({ where: { id: game.id } })).map).toBe('Ascent');
    expect((await prisma.scoutingReport.findUniqueOrThrow({ where: { id: report.id } })).teamName).toBe('Rivals');
  });
});
