import { prisma } from "../lib/prisma";

// Wipes the working data — projects and everything under them, plus the systems and teams
// they hang off — and nothing else.
//
// Users, sections and section grants deliberately survive. Deleting users would invalidate the
// caller's own session mid-request, and ensureAdminUser() only runs at boot, so recovering
// would need a server restart. Sections survive because they are the permission structure, not
// working data: an admin who reset would otherwise silently revoke every grant in the system.
// "Reset" here means clearing the work, not a factory reset.
//
// Order is children before parents: SQLite enforces the foreign keys, so the reverse order
// fails with P2003. Same order as test/helpers/db.ts's resetDb(), which has been exercising it
// on every test run.
export async function resetDomainData(): Promise<void> {
  await prisma.$transaction([
    prisma.scheduleOccurrence.deleteMany(),
    prisma.scheduleItem.deleteMany(),
    prisma.epic.deleteMany(),
    prisma.projectEntity.deleteMany(),
    prisma.deadlineHistory.deleteMany(),
    prisma.project.deleteMany(),
    prisma.system.deleteMany(),
    prisma.team.deleteMany(),
  ]);
}
