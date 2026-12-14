import { describe, expect, it } from 'vitest';
import { as, createReport, createRoster, createTeam, createUser, prisma } from './helpers';

const reportIds = async () =>
  (await prisma.scoutingReport.findMany({ select: { id: true } })).map((r) => r.id).sort();

/**
 * A scouting report with neither a roster nor a creator can't be reached by
 * anyone, so deleting a roster or an account deletes the reports it orphans.
 * Reports someone can still reach are kept.
 */
describe('orphaned scouting reports', () => {
  it('deleting an account removes the reports it orphans and keeps teammates’ ones', async () => {
    const { owner, editor, outsider, rosterId } = await createTeam();
    const ownOnRoster = await createReport(owner, { rosterId });
    const teammates = await createReport(editor, { rosterId });
    const ownPrivate = await createReport(owner);
    const strangers = await createReport(outsider);

    expect((await as(owner).delete('/me')).status).toBe(204);

    expect(await reportIds()).toEqual([teammates.id, strangers.id].sort());
    // The teammate's report lost its roster but is still theirs.
    expect(await prisma.scoutingReport.findUniqueOrThrow({ where: { id: teammates.id } })).toMatchObject({
      rosterId: null,
      userId: editor.id,
    });
    expect(ownOnRoster.id).not.toBe(ownPrivate.id);
  });

  it('an admin deleting a user cleans up the same way', async () => {
    const admin = await createUser({ accountType: 'admin' });
    const { owner, editor, rosterId } = await createTeam();
    await createReport(owner, { rosterId });
    const teammates = await createReport(editor, { rosterId });

    expect((await as(admin).delete(`/admin/users/${owner.id}`)).status).toBe(204);
    expect(await reportIds()).toEqual([teammates.id]);
  });

  it('deleting a roster removes reports whose creator is already gone', async () => {
    const owner = await createUser();
    const former = await createUser();
    await createRoster(owner, { name: 'Keep' });
    const rosterId = await createRoster(owner, { name: 'Delete me' });
    const formers = await createReport(former, { rosterId });
    const owners = await createReport(owner, { rosterId });
    await prisma.user.delete({ where: { id: former.id } }); // report now has no creator
    expect(await prisma.scoutingReport.findUniqueOrThrow({ where: { id: formers.id } })).toMatchObject({
      userId: null,
      rosterId,
    });

    expect((await as(owner).delete(`/rosters/${rosterId}`)).status).toBe(204);
    // The owner's own report becomes their personal one; the creatorless one goes.
    expect(await reportIds()).toEqual([owners.id]);
    expect(await prisma.scoutingReport.findUniqueOrThrow({ where: { id: owners.id } })).toMatchObject({
      userId: owner.id,
      rosterId: null,
    });
  });

  it('clearing your data removes reports it orphans', async () => {
    const { owner, editor, rosterId } = await createTeam();
    const former = await createUser();
    const formers = await createReport(former, { rosterId });
    await prisma.user.delete({ where: { id: former.id } });
    const teammates = await createReport(editor, { rosterId });

    expect((await as(owner).delete('/me/data')).status).toBe(204);
    expect(await reportIds()).toEqual([teammates.id]);
    expect(formers.id).not.toBe(teammates.id);
  });

  it('never touches reports that still have a roster or a creator', async () => {
    const owner = await createUser();
    await createRoster(owner, { name: 'Keep' });
    const rosterId = await createRoster(owner, { name: 'Other' });
    const onRoster = await createReport(owner, { rosterId });
    const personal = await createReport(owner);
    const other = await createUser();
    await createRoster(other);
    expect((await as(other).delete('/me')).status).toBe(204);
    expect(await reportIds()).toEqual([onRoster.id, personal.id].sort());
  });
});
