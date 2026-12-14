import { prisma } from './prisma.js';
import { stripUserId } from './util.js';

/**
 * Everything a user can see: the rosters they belong to (with their primary
 * flag, plus their role when `withRole`), those rosters' players, series and
 * games, and scouting reports on those rosters or unattached and their own.
 * Backs GET /me/state and the admin's read-only view of a user, which omits
 * the role because admin views are read-only on the frontend.
 */
export async function loadUserState(userId: string, withRole: boolean) {
  const memberships = await prisma.rosterMembership.findMany({
    where: { userId },
    select: { rosterId: true, role: true, isPrimary: true },
  });
  const rosterIds = memberships.map((m) => m.rosterId);
  const byId = new Map(memberships.map((m) => [m.rosterId, m]));

  const [rosters, players, series, games, scoutingReports] = await Promise.all([
    prisma.roster.findMany({ where: { id: { in: rosterIds } } }),
    prisma.player.findMany({ where: { rosterId: { in: rosterIds } } }),
    prisma.series.findMany({ where: { rosterId: { in: rosterIds } } }),
    prisma.game.findMany({ where: { series: { rosterId: { in: rosterIds } } } }),
    prisma.scoutingReport.findMany({
      where: { OR: [{ rosterId: { in: rosterIds } }, { rosterId: null, userId }] },
    }),
  ]);

  return {
    rosters: rosters.map((r) => {
      const m = byId.get(r.id);
      return {
        ...stripUserId(r),
        ...(withRole ? { myRole: m?.role } : {}),
        isPrimary: m?.isPrimary ?? false,
      };
    }),
    players: players.map(stripUserId),
    series: series.map(stripUserId),
    games: games.map(stripUserId),
    scoutingReports: scoutingReports.map(stripUserId),
  };
}

/**
 * Delete scouting reports nothing can reach any more: no roster and no
 * creator (both relations SetNull on delete). Run after deleting a roster or
 * an account, in the same transaction.
 */
export function deleteOrphanedReports() {
  return prisma.scoutingReport.deleteMany({ where: { rosterId: null, userId: null } });
}

/** Delete an account. Cascades the rosters it created, then clears any
 * scouting reports that leaves orphaned. */
export async function deleteUserAccount(userId: string) {
  await prisma.$transaction([
    // Unlink any player slots this user occupied on rosters they don't own
    // (no FK on linkedUserId, so this doesn't cascade on its own).
    prisma.player.updateMany({
      where: { linkedUserId: userId },
      data: { linkedUserId: null },
    }),
    prisma.user.delete({ where: { id: userId } }),
    deleteOrphanedReports(),
  ]);
}
