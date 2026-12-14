import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { asyncHandler, HttpError } from '../util.js';
import { deleteOrphanedReports, deleteUserAccount, loadUserState } from '../users.js';

export const meRouter = Router();

meRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.userId! },
      select: {
        id: true,
        email: true,
        username: true,
        accountType: true,
        settings: true,
        createdAt: true,
      },
    });
    if (!user) throw new HttpError(404, 'User not found');
    res.json(user);
  })
);

const patchSchema = z
  .object({
    username: z.string().trim().min(1).max(40).optional(),
    // Display preferences, stored whole. The client normalizes the shape, so
    // the server only checks it's a small JSON object.
    settings: z
      .record(z.string(), z.unknown())
      // Room for MAX_SAVED_VIEWS (20) saved views of up to 2,000 characters each.
      .refine((v) => JSON.stringify(v).length <= 64_000, 'Settings too large')
      .optional(),
  })
  .refine((b) => b.username !== undefined || b.settings !== undefined, 'Nothing to update');

/** Update the caller's own profile: username and/or display settings. */
meRouter.patch(
  '/',
  asyncHandler(async (req, res) => {
    const { username, settings } = patchSchema.parse(req.body);
    const user = await prisma.user.update({
      where: { id: req.userId! },
      data: {
        ...(username !== undefined ? { username } : {}),
        ...(settings !== undefined ? { settings: settings as object } : {}),
      },
      select: { id: true, email: true, username: true, accountType: true, settings: true },
    });
    res.json(user);
  })
);

/** Delete the caller's own account. Cascades rosters they created. */
meRouter.delete(
  '/',
  asyncHandler(async (req, res) => {
    await deleteUserAccount(req.userId!);
    res.status(204).end();
  })
);

/**
 * Full data wipe for the caller: deletes every roster they own — cascading
 * its players, series, games, and scouting reports — plus any unattached
 * (personal) scouting reports. Unlike DELETE /rosters/:id, this intentionally
 * allows wiping down to zero rosters; the app already supports that state
 * (the "getting started" flow).
 */
meRouter.delete(
  '/data',
  asyncHandler(async (req, res) => {
    const userId = req.userId!;
    const owned = await prisma.rosterMembership.findMany({
      where: { userId, role: 'owner' },
      select: { rosterId: true },
    });
    await prisma.$transaction([
      prisma.roster.deleteMany({
        where: { id: { in: owned.map((m) => m.rosterId) } },
      }),
      prisma.scoutingReport.deleteMany({ where: { userId, rosterId: null } }),
      deleteOrphanedReports(),
    ]);
    res.status(204).end();
  })
);

/**
 * One-shot bootstrap call used by the frontend right after login: returns the
 * full set of entities across every roster the caller is a member of. Rosters
 * carry the caller's per-roster role and primary flag from their membership.
 */
meRouter.get(
  '/state',
  asyncHandler(async (req, res) => {
    res.json(await loadUserState(req.userId!, true));
  })
);
