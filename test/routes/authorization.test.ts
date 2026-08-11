import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { apiRequest, loginAs, startTestServer, type TestServer } from "../helpers/server";
import {
  createEpic,
  createProject,
  createSection,
  createUser,
  disconnectDb,
  migrateTestDb,
  resetAuthTables,
} from "../helpers/db";

let server: TestServer;

// Two sections with a full project tree each, and one user per role. Cookies are passed
// explicitly on every request here — the default-cookie mechanism is deliberately unused so
// each test states who it is acting as.
let sectionA: number;
let sectionB: number;
let adminCookie: string;
let managerACookie: string;
let viewerACookie: string;
let strangerCookie: string;

interface Tree {
  projectId: number;
  systemId: number;
  epicId: number;
  scheduleItemId: number;
  entityId: number;
  teamId: number;
}
let treeA: Tree;
let treeB: Tree;

async function buildTree(sectionId: number, label: string): Promise<Tree> {
  const project = await createProject({ sectionId, systemName: `מערכת ${label}` });
  const epic = await createEpic(project.id, `ציר ${label}`);
  const scheduleItem = await prisma.scheduleItem.create({
    data: {
      epicId: epic.id,
      title: `לו"ז ${label}`,
      purpose: "מטרה",
      ownerName: "בראשות",
      facilitatorName: "מוביל דיון",
      scheduleType: "Recurring",
      durationMinutes: 60,
      recurrenceRule: "WEEKLY",
    },
  });
  const team = await prisma.team.create({ data: { name: `צוות ${label}`, sectionId } });
  const entity = await prisma.projectEntity.create({
    data: { projectId: project.id, roleInProject: "פיתוח", entityType: "Team", teamId: team.id },
  });

  return {
    projectId: project.id,
    systemId: project.systemId,
    epicId: epic.id,
    scheduleItemId: scheduleItem.id,
    entityId: entity.id,
    teamId: team.id,
  };
}

before(async () => {
  migrateTestDb();
  server = await startTestServer();
});

beforeEach(async () => {
  await resetAuthTables();

  sectionA = (await createSection("מדור א")).id;
  sectionB = (await createSection("מדור ב")).id;
  treeA = await buildTree(sectionA, "א");
  treeB = await buildTree(sectionB, "ב");

  await createUser("admin", "password123", { isAdmin: true });
  await createUser("manager-a", "password123", {
    memberships: [{ sectionId: sectionA, role: "Manager" }],
  });
  await createUser("viewer-a", "password123", {
    memberships: [{ sectionId: sectionA, role: "Viewer" }],
  });
  // No grants at all — the default state of a brand-new account.
  await createUser("stranger", "password123");

  [adminCookie, managerACookie, viewerACookie, strangerCookie] = await Promise.all([
    loginAs(server, "admin", "password123"),
    loginAs(server, "manager-a", "password123"),
    loginAs(server, "viewer-a", "password123"),
    loginAs(server, "stranger", "password123"),
  ]);
});

after(async () => {
  await server.close();
  await disconnectDb();
});

function as<T = Record<string, unknown>>(cookie: string, path: string, init: RequestInit = {}) {
  return apiRequest<T>(server.url(path), { ...init, headers: { Cookie: cookie } });
}

describe("list endpoints filter by section rather than blocking outright", () => {
  test("an admin sees both sections", async () => {
    assert.equal((await as<unknown[]>(adminCookie, "/api/systems")).body.length, 2);
    assert.equal((await as<unknown[]>(adminCookie, "/api/teams")).body.length, 2);
    assert.equal((await as<unknown[]>(adminCookie, "/api/projects")).body.length, 2);
    assert.equal((await as<unknown[]>(adminCookie, "/api/projects/full")).body.length, 2);
  });

  test("a viewer of section A sees only section A", async () => {
    for (const path of ["/api/systems", "/api/teams", "/api/projects", "/api/projects/full"]) {
      const res = await as<{ id: number; sectionId?: number }[]>(viewerACookie, path);
      assert.equal(res.status, 200, path);
      assert.equal(res.body.length, 1, `${path} should return exactly section A's row`);
    }
  });

  // "By default has access to nothing" falls out of `{ in: [] }` — no special case needed.
  test("a user with no grants sees nothing at all", async () => {
    for (const path of ["/api/systems", "/api/teams", "/api/projects", "/api/projects/full"]) {
      const res = await as<unknown[]>(strangerCookie, path);
      assert.equal(res.status, 200, path);
      assert.deepEqual(res.body, [], path);
    }
  });
});

// The point of resolving authorization per route rather than from the HTTP verb: these two
// GETs write occurrence rows, and a viewer must still be able to call them.
describe("read-only callers can still use the reads that write occurrences", () => {
  test("GET /api/projects/:id succeeds for a viewer and tops up its occurrences", async () => {
    assert.equal(await prisma.scheduleOccurrence.count(), 0);

    const res = await as(viewerACookie, `/api/projects/${treeA.projectId}`);
    assert.equal(res.status, 200);

    const created = await prisma.scheduleOccurrence.count({
      where: { scheduleItemId: treeA.scheduleItemId },
    });
    assert.ok(created > 0, "the viewer's read should still have generated occurrences");
  });

  test("GET /api/projects/full succeeds for a viewer", async () => {
    assert.equal((await as(viewerACookie, "/api/projects/full")).status, 200);
  });

  // Scoped so a viewer's read never writes bookkeeping rows into a section they cannot see.
  test("GET /api/projects/full does not top up another section's occurrences", async () => {
    await as(viewerACookie, "/api/projects/full");

    assert.equal(
      await prisma.scheduleOccurrence.count({ where: { scheduleItemId: treeB.scheduleItemId } }),
      0
    );
    assert.ok(
      (await prisma.scheduleOccurrence.count({ where: { scheduleItemId: treeA.scheduleItemId } })) >
        0
    );
  });

  test("GET /api/projects/:id/capacity succeeds for a viewer", async () => {
    assert.equal((await as(viewerACookie, `/api/projects/${treeA.projectId}/capacity`)).status, 200);
  });
});

describe("viewers may read but not write, inside their own section", () => {
  function mutations(t: Tree): [string, string, unknown?][] {
    return [
      ["PUT", `/api/projects/${t.projectId}`, {}],
      ["POST", `/api/projects/${t.projectId}/deadline`, {}],
      ["POST", `/api/projects/${t.projectId}/epics`, {}],
      ["DELETE", `/api/epics/${t.epicId}`],
      ["POST", `/api/projects/${t.projectId}/entities`, {}],
      ["DELETE", `/api/entities/${t.entityId}`],
      ["POST", `/api/epics/${t.epicId}/schedule-items`, {}],
      ["PATCH", `/api/schedule-items/${t.scheduleItemId}`, {}],
      ["DELETE", `/api/schedule-items/${t.scheduleItemId}`],
      ["PATCH", `/api/systems/${t.systemId}`, {}],
      ["PATCH", `/api/teams/${t.teamId}/lead`, {}],
      ["DELETE", `/api/teams/${t.teamId}`],
      ["POST", `/api/teams/${t.teamId}/systems`, { systemId: t.systemId }],
      ["DELETE", `/api/teams/${t.teamId}/systems/${t.systemId}`],
    ];
  }

  test("every mutation in their own section is 403", async () => {
    for (const [method, path, body] of mutations(treeA)) {
      const res = await as<{ error: string }>(viewerACookie, path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      assert.equal(res.status, 403, `${method} ${path} should be forbidden for a viewer`);
      assert.match(res.body.error, /הרשאת עריכה/);
    }
  });

  test("a manager of section A may perform them in section A", async () => {
    const res = await as(managerACookie, `/api/projects/${treeA.projectId}/epics`, {
      method: "POST",
      body: JSON.stringify({ name: "ציר חדש" }),
    });
    assert.equal(res.status, 201);
  });
});

describe("cross-section access", () => {
  test("a manager of section A is refused everything in section B", async () => {
    const reads: [string, string][] = [
      ["GET", `/api/projects/${treeB.projectId}`],
      ["GET", `/api/projects/${treeB.projectId}/capacity`],
    ];
    for (const [method, path] of reads) {
      const res = await as<{ error: string }>(managerACookie, path, { method });
      assert.equal(res.status, 403, `${method} ${path}`);
      assert.match(res.body.error, /אין לך הרשאה/);
    }

    const write = await as(managerACookie, `/api/epics/${treeB.epicId}`, { method: "DELETE" });
    assert.equal(write.status, 403);
    // ...and nothing was actually deleted.
    assert.ok(await prisma.epic.findUnique({ where: { id: treeB.epicId } }));
  });

  test("an admin is refused nothing", async () => {
    assert.equal((await as(adminCookie, `/api/projects/${treeB.projectId}`)).status, 200);
    assert.equal(
      (await as(adminCookie, `/api/epics/${treeB.epicId}`, { method: "DELETE" })).status,
      204
    );
  });

  // A team and a system joined across sections would make each visible through the other.
  test("linking a team to a system in another section is a Hebrew 400", async () => {
    const res = await as<{ error: string }>(adminCookie, `/api/teams/${treeA.teamId}/systems`, {
      method: "POST",
      body: JSON.stringify({ systemId: treeB.systemId }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "לא ניתן לקשר צוות ומערכת ממדורים שונים");
  });

  test("linking a team to a system in the same section still works", async () => {
    const res = await as(adminCookie, `/api/teams/${treeA.teamId}/systems`, {
      method: "POST",
      body: JSON.stringify({ systemId: treeA.systemId }),
    });
    assert.equal(res.status, 201);
  });

  test("a project cannot be moved into a section the caller cannot edit", async () => {
    const res = await as<{ error: string }>(managerACookie, `/api/projects/${treeA.projectId}`, {
      method: "PUT",
      body: JSON.stringify({
        systemId: treeB.systemId,
        name: "פרויקט",
        purpose: "מטרה",
        output: "תפוקה",
        measurableKPIs: "יעדים",
        managerName: "מנהל",
        seniorSponsorName: "בכיר",
        leadTeamLeaderName: "ראש צוות",
      }),
    });
    assert.equal(res.status, 403);
  });
});

// Authorization must not turn the existing not-found contract into a 403.
describe("ids that do not exist", () => {
  test("still 404, for admins and for section managers alike", async () => {
    for (const cookie of [adminCookie, managerACookie]) {
      assert.equal((await as(cookie, "/api/epics/999999", { method: "DELETE" })).status, 404);
      assert.equal(
        (await as(cookie, "/api/schedule-items/999999", { method: "DELETE" })).status,
        404
      );
      assert.equal((await as(cookie, "/api/projects/999999")).status, 404);
    }
  });
});
