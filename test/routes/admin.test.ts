import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { apiRequest, loginAs, startTestServer, type TestServer } from "../helpers/server";
import {
  createEpic,
  createProject,
  createScheduleItem,
  createSection,
  createUser,
  daysFromToday,
  disconnectDb,
  migrateTestDb,
  resetAuthTables,
} from "../helpers/db";

let server: TestServer;
let sectionId: number;
let adminCookie: string;
let managerCookie: string;

before(async () => {
  migrateTestDb();
  server = await startTestServer();
});

beforeEach(async () => {
  await resetAuthTables();

  sectionId = (await createSection("מדור א")).id;
  await createUser("admin", "password123", { isAdmin: true });
  await createUser("manager", "password123", {
    memberships: [{ sectionId, role: "Manager" }],
  });

  [adminCookie, managerCookie] = await Promise.all([
    loginAs(server, "admin", "password123"),
    loginAs(server, "manager", "password123"),
  ]);
});

after(async () => {
  await server.close();
  await disconnectDb();
});

function reset(cookie: string, body: unknown) {
  return apiRequest<{ error: string }>(server.url("/api/admin/reset"), {
    method: "POST",
    headers: { Cookie: cookie },
    body: JSON.stringify(body),
  });
}

// One row in every table the reset is supposed to clear, including the ones only reachable
// through a chain of foreign keys.
async function seedDomainData() {
  const project = await createProject({ sectionId });
  const epic = await createEpic(project.id);
  await createScheduleItem(epic.id, { occurrenceDates: [daysFromToday(7)] });
  await prisma.projectEntity.create({
    data: { projectId: project.id, entityType: "Client", name: "לקוח", roleInProject: "לקוח" },
  });
  await prisma.deadlineHistory.create({
    data: { projectId: project.id, newDeadline: daysFromToday(30), reasonForChange: "סיבה" },
  });
  await prisma.team.create({ data: { name: "צוות", leadName: "ראש צוות", sectionId } });
}

async function domainRowCounts() {
  return {
    occurrences: await prisma.scheduleOccurrence.count(),
    scheduleItems: await prisma.scheduleItem.count(),
    epics: await prisma.epic.count(),
    entities: await prisma.projectEntity.count(),
    deadlineHistory: await prisma.deadlineHistory.count(),
    projects: await prisma.project.count(),
    systems: await prisma.system.count(),
    teams: await prisma.team.count(),
  };
}

describe("POST /api/admin/reset", () => {
  test("clears every domain table", async () => {
    await seedDomainData();
    assert.ok(Object.values(await domainRowCounts()).every((n) => n > 0), "fixture is not seeded");

    const res = await reset(adminCookie, { confirm: "אפס" });
    assert.equal(res.status, 204);

    assert.deepEqual(await domainRowCounts(), {
      occurrences: 0,
      scheduleItems: 0,
      epics: 0,
      entities: 0,
      deadlineHistory: 0,
      projects: 0,
      systems: 0,
      teams: 0,
    });
  });

  // The guard that keeps a reset recoverable: wiping users would kill the caller's own session,
  // and ensureAdminUser() only runs at boot, so getting back in would need a server restart.
  test("preserves users, sections and grants — and the caller stays logged in", async () => {
    await seedDomainData();

    assert.equal((await reset(adminCookie, { confirm: "אפס" })).status, 204);

    assert.equal(await prisma.user.count(), 2);
    assert.equal(await prisma.section.count(), 1);
    assert.equal(await prisma.sectionMembership.count(), 1);

    // Same cookie, no re-login: the session survives because its user row does.
    const after = await apiRequest(server.url("/api/auth/me"), {
      headers: { Cookie: adminCookie },
    });
    assert.equal(after.status, 200);
  });

  test("rejects a wrong confirmation word", async () => {
    await seedDomainData();

    const res = await reset(adminCookie, { confirm: "כן" });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "אישור האיפוס אינו תקין");
    assert.equal(await prisma.project.count(), 1);
  });

  // The reason the confirmation is a typed word and not a boolean: a stray `true` from a copied
  // curl or a mis-wired checkbox must not be one keystroke away from wiping the database.
  test("rejects a boolean confirmation", async () => {
    await seedDomainData();

    assert.equal((await reset(adminCookie, { confirm: true })).status, 400);
    assert.equal((await reset(adminCookie, {})).status, 400);
    assert.equal(await prisma.project.count(), 1);
  });

  test("refuses a section manager", async () => {
    await seedDomainData();

    const res = await reset(managerCookie, { confirm: "אפס" });
    assert.equal(res.status, 403);
    assert.equal(res.body.error, "הפעולה מותרת למנהל מערכת בלבד");
    assert.equal(await prisma.project.count(), 1);
  });

  test("refuses an unauthenticated caller", async () => {
    await seedDomainData();

    const res = await apiRequest<{ error: string }>(server.url("/api/admin/reset"), {
      method: "POST",
      headers: { Cookie: "" },
      body: JSON.stringify({ confirm: "אפס" }),
    });
    assert.equal(res.status, 401);
    assert.equal(await prisma.project.count(), 1);
  });
});
