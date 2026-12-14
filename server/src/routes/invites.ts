import { Router } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { prisma } from '../prisma.js';
import { asyncHandler, HttpError } from '../util.js';
import { RANK, requireRosterAccess, type Role } from '../access.js';

/**
 * Roster-scoped invite management. Mounted at /rosters/:rosterId/invites.
 * Any editor (or owner) can create/list per-player invite links.
 */
export const rosterInvitesRouter = Router({ mergeParams: true });

const createSchema = z.object({
  // Omitted/undefined = a "staff" invite: grants a RosterMembership only,
  // with no player slot attached.
  playerId: z.string().min(1).optional(),
  role: z.enum(['editor', 'viewer']).optional(),
});

rosterInvitesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rosterId } = req.params as { rosterId: string };
    await requireRosterAccess(req.userId!, rosterId, 'editor');
    const invites = await prisma.rosterInvite.findMany({
      where: { rosterId },
      orderBy: { createdAt: 'desc' },
    });
    res.json(invites);
  })
);

rosterInvitesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const { rosterId } = req.params as { rosterId: string };
    await requireRosterAccess(req.userId!, rosterId, 'editor');
    const { playerId, role } = createSchema.parse(req.body);

    if (playerId) {
      const player = await prisma.player.findFirst({ where: { id: playerId, rosterId } });
      if (!player) throw new HttpError(404, 'Player not found on this roster');
    }

    const invite = await prisma.rosterInvite.create({
      data: {
        token: randomUUID(),
        rosterId,
        playerId: playerId ?? null,
        role: role ?? 'viewer',
        createdBy: req.userId!,
      },
    });
    res.status(201).json(invite);
  })
);

/**
 * Token-based invite acceptance. Mounted at /invites (requires auth, but any
 * signed-in user may view/accept a link they were sent).
 */
export const invitesRouter = Router();

invitesRouter.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const invite = await prisma.rosterInvite.findUnique({
      where: { token: req.params.token },
    });
    if (!invite) throw new HttpError(404, 'Invite not found or expired');
    const [roster, player] = await Promise.all([
      prisma.roster.findUnique({ where: { id: invite.rosterId }, select: { name: true } }),
      invite.playerId
        ? prisma.player.findUnique({ where: { id: invite.playerId }, select: { name: true } })
        : Promise.resolve(null),
    ]);
    res.json({
      rosterName: roster?.name ?? 'Unknown roster',
      playerName: invite.playerId ? (player?.name ?? 'Unknown player') : null,
      role: invite.role,
      accepted: invite.acceptedBy !== null,
    });
  })
);

invitesRouter.post(
  '/:token/accept',
  asyncHandler(async (req, res) => {
    const userId = req.userId!;
    const invite = await prisma.rosterInvite.findUnique({
      where: { token: req.params.token },
    });
    if (!invite) throw new HttpError(404, 'Invite not found or expired');
    if (invite.acceptedBy && invite.acceptedBy !== userId) {
      throw new HttpError(400, 'This invite has already been used');
    }

    await prisma.$transaction(async (tx) => {
      // Grant membership at the invite's role. An existing member is promoted
      // if the invite's role is higher, and never demoted.
      const existing = await tx.rosterMembership.findUnique({
        where: { rosterId_userId: { rosterId: invite.rosterId, userId } },
      });
      if (!existing) {
        await tx.rosterMembership.create({
          data: { rosterId: invite.rosterId, userId, role: invite.role },
        });
      } else if (RANK[invite.role as Role] > RANK[existing.role as Role]) {
        await tx.rosterMembership.update({
          where: { rosterId_userId: { rosterId: invite.rosterId, userId } },
          data: { role: invite.role },
        });
      }
      // Link this user to the player slot the invite was for, if any — staff
      // invites (playerId null) skip this and only grant the membership.
      // (updateMany: the slot may have been deleted since the invite was made;
      // the membership still stands.)
      if (invite.playerId) {
        await tx.player.updateMany({
          where: { id: invite.playerId, rosterId: invite.rosterId },
          data: { linkedUserId: userId },
        });
      }
      await tx.rosterInvite.update({
        where: { id: invite.id },
        data: { acceptedBy: userId },
      });
    });

    res.json({ rosterId: invite.rosterId });
  })
);
