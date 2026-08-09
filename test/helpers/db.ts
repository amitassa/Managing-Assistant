import { execFileSync } from "node:child_process";
import { prisma } from "../../src/lib/prisma";
import { hashPassword } from "../../src/lib/password";

// Tests run against a real SQLite file, not a mock: several behaviours under test only
// exist at the DB layer (the ScheduleOccurrence unique constraint that dedupes concurrent
// top-ups, FK violations surfacing as P2003, orderBy on occurrences). The DATABASE_URL
// pointing at that file is set by the `npm test` script, before src/lib/prisma is imported.
export function migrateTestDb(): void {
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    cwd: process.cwd(),
    stdio: "ignore",
  });
}

// Wipes every table between tests EXCEPT User. Order matters: children before parents, since
// SQLite enforces the foreign keys.
//
// User survives on purpose. Once routes require a session, each test file logs in once in
// before() and reuses the cookie; wiping User here would break that cookie's userId lookup on
// every beforeEach, and re-seeding a user per test would pay scrypt's ~80ms roughly 120 times.
// Tests that genuinely need a clean user table call resetAuthTables() themselves.
export async function resetDb(): Promise<void> {
  await prisma.scheduleOccurrence.deleteMany();
  await prisma.scheduleItem.deleteMany();
  await prisma.epic.deleteMany();
  await prisma.projectEntity.deleteMany();
  await prisma.deadlineHistory.deleteMany();
  await prisma.project.deleteMany();
  await prisma.system.deleteMany();
  await prisma.team.deleteMany();
  await prisma.sectionMembership.deleteMany();
  await prisma.section.deleteMany();
}

// The full wipe, User included. Only for tests that assert on user management itself.
export async function resetAuthTables(): Promise<void> {
  await resetDb();
  await prisma.user.deleteMany();
}

export async function createSection(name = `מדור ${Math.random().toString(36).slice(2, 8)}`) {
  return prisma.section.create({ data: { name } });
}

interface SeedUserOptions {
  isAdmin?: boolean;
  memberships?: { sectionId: number; role: "Manager" | "Viewer" }[];
}

export async function createUser(
  username: string,
  password: string,
  options: SeedUserOptions = {}
) {
  return prisma.user.create({
    data: {
      username,
      passwordHash: await hashPassword(password),
      isAdmin: options.isAdmin ?? false,
      memberships: options.memberships ? { create: options.memberships } : undefined,
    },
  });
}

export const TEST_ADMIN = { username: "test-admin", password: "test-admin-password" };

// Created once per test file, in before(). resetDb() preserves User precisely so this survives
// every beforeEach — re-hashing a password ~120 times would add roughly ten seconds to the run.
export async function ensureTestAdmin() {
  const existing = await prisma.user.findUnique({ where: { username: TEST_ADMIN.username } });
  return existing ?? (await createUser(TEST_ADMIN.username, TEST_ADMIN.password, { isAdmin: true }));
}

export async function disconnectDb(): Promise<void> {
  await prisma.$disconnect();
}

interface SeedProjectOptions {
  systemName?: string;
  currentDeadline?: Date | null;
  sectionId?: number;
}

// Minimal valid Project + its required System and Section — most tests only care about one or
// two fields, so the rest are filled with fixed placeholder values.
export async function createProject(options: SeedProjectOptions = {}) {
  const sectionId = options.sectionId ?? (await createSection()).id;
  const system = await prisma.system.create({
    data: {
      name: options.systemName ?? `מערכת ${Math.random().toString(36).slice(2, 8)}`,
      sectionId,
    },
  });

  return prisma.project.create({
    data: {
      systemId: system.id,
      name: "פרויקט בדיקה",
      purpose: "מטרה",
      output: "תפוקה",
      measurableKPIs: "יעדים",
      managerName: "מנהל",
      seniorSponsorName: "בכיר",
      leadTeamLeaderName: "ראש צוות",
      currentDeadline: options.currentDeadline ?? null,
    },
  });
}

export async function createEpic(projectId: number, name = "ציר בדיקה") {
  return prisma.epic.create({ data: { projectId, name } });
}

interface ScheduleItemOptions {
  scheduleType?: "OneTime" | "Recurring";
  durationMinutes?: number;
  recurrenceRule?: string | null;
  isInvited?: boolean;
  isEnded?: boolean;
  occurrenceDates?: Date[];
}

export async function createScheduleItem(epicId: number, options: ScheduleItemOptions = {}) {
  return prisma.scheduleItem.create({
    data: {
      epicId,
      title: "לו\"ז בדיקה",
      purpose: "מטרה",
      ownerName: "בראשות",
      facilitatorName: "מוביל דיון",
      scheduleType: options.scheduleType ?? "Recurring",
      durationMinutes: options.durationMinutes ?? 30,
      recurrenceRule: options.recurrenceRule === undefined ? "WEEKLY" : options.recurrenceRule,
      isInvited: options.isInvited ?? false,
      isEnded: options.isEnded ?? false,
      occurrences: options.occurrenceDates
        ? { create: options.occurrenceDates.map((occurrenceDate) => ({ occurrenceDate })) }
        : undefined,
    },
    include: { occurrences: true },
  });
}

// Date helpers — occurrence logic is all relative to "today", so tests express dates as
// day offsets rather than hardcoded calendar dates that would rot.
export function daysFromToday(offset: number): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
}

export function startOfToday(): Date {
  return daysFromToday(0);
}
