import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { apiRequest, loginAs, startTestServer, type TestServer } from "../helpers/server";
import {
  createSection,
  createUser,
  disconnectDb,
  migrateTestDb,
  resetAuthTables,
} from "../helpers/db";

let server: TestServer;
let sectionA: number;
let sectionB: number;
let adminCookie: string;
let managerACookie: string;
let viewerACookie: string;
let outsiderId: number;

before(async () => {
  migrateTestDb();
  server = await startTestServer();
});

beforeEach(async () => {
  await resetAuthTables();

  sectionA = (await createSection("מדור א")).id;
  sectionB = (await createSection("מדור ב")).id;

  await createUser("admin", "password123", { isAdmin: true });
  await createUser("manager-a", "password123", {
    memberships: [{ sectionId: sectionA, role: "Manager" }],
  });
  await createUser("viewer-a", "password123", {
    memberships: [{ sectionId: sectionA, role: "Viewer" }],
  });
  outsiderId = (await createUser("outsider", "password123")).id;

  [adminCookie, managerACookie, viewerACookie] = await Promise.all([
    loginAs(server, "admin", "password123"),
    loginAs(server, "manager-a", "password123"),
    loginAs(server, "viewer-a", "password123"),
  ]);
});

after(async () => {
  await server.close();
  await disconnectDb();
});

function as<T = Record<string, unknown>>(cookie: string, path: string, init: RequestInit = {}) {
  return apiRequest<T>(server.url(path), { ...init, headers: { Cookie: cookie } });
}

describe("GET /api/sections", () => {
  test("an admin sees every section, with a null role", async () => {
    const res = await as<{ name: string; role: string | null }[]>(adminCookie, "/api/sections");
    assert.equal(res.body.length, 2);
    assert.deepEqual(
      res.body.map((s) => s.role),
      [null, null]
    );
  });

  test("others see only their own sections, annotated with their role", async () => {
    const res = await as<{ id: number; role: string }[]>(viewerACookie, "/api/sections");
    assert.deepEqual(res.body.map((s) => ({ id: s.id, role: s.role })), [
      { id: sectionA, role: "Viewer" },
    ]);
  });
});

describe("section CRUD", () => {
  test("only an admin may create one", async () => {
    const denied = await as<{ error: string }>(managerACookie, "/api/sections", {
      method: "POST",
      body: JSON.stringify({ name: "מדור ג" }),
    });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error, "הפעולה מותרת למנהל מערכת בלבד");

    const allowed = await as(adminCookie, "/api/sections", {
      method: "POST",
      body: JSON.stringify({ name: "מדור ג" }),
    });
    assert.equal(allowed.status, 201);
  });

  test("rejects a duplicate name with a Hebrew 400", async () => {
    const res = await as<{ error: string }>(adminCookie, "/api/sections", {
      method: "POST",
      body: JSON.stringify({ name: "מדור א" }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'מדור בשם "מדור א" כבר קיים');
  });

  test("a manager may rename their own section but not another", async () => {
    const own = await as(managerACookie, `/api/sections/${sectionA}`, {
      method: "PATCH",
      body: JSON.stringify({ name: "מדור א מעודכן" }),
    });
    assert.equal(own.status, 200);

    const other = await as(managerACookie, `/api/sections/${sectionB}`, {
      method: "PATCH",
      body: JSON.stringify({ name: "לא אמור לעבוד" }),
    });
    assert.equal(other.status, 403);
  });

  test("a viewer may not rename even their own section", async () => {
    const res = await as(viewerACookie, `/api/sections/${sectionA}`, {
      method: "PATCH",
      body: JSON.stringify({ name: "לא אמור לעבוד" }),
    });
    assert.equal(res.status, 403);
  });

  test("deletes an empty section", async () => {
    assert.equal((await as(adminCookie, `/api/sections/${sectionB}`, { method: "DELETE" })).status, 204);
    assert.equal(await prisma.section.count({ where: { id: sectionB } }), 0);
  });

  // Without this the delete would cascade away every project, epic and schedule item.
  test("refuses to delete a section that still has systems or teams", async () => {
    await prisma.system.create({ data: { name: "מערכת", sectionId: sectionB } });

    const res = await as<{ error: string }>(adminCookie, `/api/sections/${sectionB}`, {
      method: "DELETE",
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "לא ניתן למחוק מדור שיש בו מערכות או צוותים");
    assert.equal(await prisma.section.count({ where: { id: sectionB } }), 1);
  });

  test("404s for a section that does not exist", async () => {
    assert.equal((await as(adminCookie, "/api/sections/999999", { method: "DELETE" })).status, 404);
  });
});

describe("membership management", () => {
  function grant(cookie: string, sectionId: number, userId: number, role: string) {
    return apiRequest<{ error: string }>(server.url(`/api/sections/${sectionId}/members`), {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify({ userId, role }),
    });
  }

  test("a manager may grant Viewer on their own section", async () => {
    assert.equal((await grant(managerACookie, sectionA, outsiderId, "Viewer")).status, 201);
  });

  // The whole point of the split: a manager can share their section, but cannot create
  // someone with their own level of access.
  test("a manager may NOT appoint another manager", async () => {
    const res = await grant(managerACookie, sectionA, outsiderId, "Manager");
    assert.equal(res.status, 403);
    assert.equal(res.body.error, "רק מנהל מערכת יכול למנות מנהל מדור");
    assert.equal(await prisma.sectionMembership.count({ where: { userId: outsiderId } }), 0);
  });

  test("an admin may appoint a manager", async () => {
    assert.equal((await grant(adminCookie, sectionA, outsiderId, "Manager")).status, 201);
  });

  test("a manager may not touch another section's members", async () => {
    assert.equal((await grant(managerACookie, sectionB, outsiderId, "Viewer")).status, 403);
  });

  test("a viewer may not grant anything", async () => {
    assert.equal((await grant(viewerACookie, sectionA, outsiderId, "Viewer")).status, 403);
  });

  test("rejects a duplicate grant with a Hebrew 400", async () => {
    await grant(adminCookie, sectionA, outsiderId, "Viewer");
    const res = await grant(adminCookie, sectionA, outsiderId, "Viewer");
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "למשתמש כבר יש הרשאה למדור זה");
  });

  test("404s for an unknown user", async () => {
    const res = await grant(adminCookie, sectionA, 999999, "Viewer");
    assert.equal(res.status, 404);
  });

  test("rejects an unknown role", async () => {
    assert.equal((await grant(adminCookie, sectionA, outsiderId, "Owner")).status, 400);
  });

  test("lists the members of a section", async () => {
    const res = await as<{ username: string; role: string }[]>(
      managerACookie,
      `/api/sections/${sectionA}/members`
    );
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, [
      { userId: (await prisma.user.findUniqueOrThrow({ where: { username: "manager-a" } })).id, username: "manager-a", role: "Manager" },
      { userId: (await prisma.user.findUniqueOrThrow({ where: { username: "viewer-a" } })).id, username: "viewer-a", role: "Viewer" },
    ]);
  });

  test("changes and revokes a role, and takes effect on the very next request", async () => {
    await grant(adminCookie, sectionA, outsiderId, "Viewer");
    const outsiderCookie = await loginAs(server, "outsider", "password123");
    assert.equal((await as<unknown[]>(outsiderCookie, "/api/sections")).body.length, 1);

    const revoked = await as(adminCookie, `/api/sections/${sectionA}/members/${outsiderId}`, {
      method: "DELETE",
    });
    assert.equal(revoked.status, 204);

    // Same cookie, no re-login: grants are read fresh on every request.
    assert.deepEqual((await as<unknown[]>(outsiderCookie, "/api/sections")).body, []);
  });

  test("a manager may not promote an existing viewer to manager", async () => {
    const viewerAId = (await prisma.user.findUniqueOrThrow({ where: { username: "viewer-a" } })).id;
    const res = await as<{ error: string }>(
      managerACookie,
      `/api/sections/${sectionA}/members/${viewerAId}`,
      { method: "PATCH", body: JSON.stringify({ role: "Manager" }) }
    );
    assert.equal(res.status, 403);
  });

  // GET /api/users is admin-only, so this is the only way a section manager can find someone
  // to grant Viewer to — the operation the whole Manager role exists for.
  describe("GET /api/sections/:id/candidates", () => {
    test("lets a manager list users who are not yet in their section", async () => {
      const res = await as<{ id: number; username: string }[]>(
        managerACookie,
        `/api/sections/${sectionA}/candidates`
      );
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.map((u) => u.username), ["admin", "outsider"]);
    });

    test("excludes users who already have a grant, so a duplicate cannot be offered", async () => {
      await grant(adminCookie, sectionA, outsiderId, "Viewer");

      const res = await as<{ username: string }[]>(managerACookie, `/api/sections/${sectionA}/candidates`);
      assert.equal(res.body.some((u) => u.username === "outsider"), false);
    });

    // The narrow shape is the point: it exists to name users, not to expose the user table.
    test("returns only id and username", async () => {
      const res = await as<Record<string, unknown>[]>(adminCookie, `/api/sections/${sectionA}/candidates`);
      assert.deepEqual(Object.keys(res.body[0]).sort(), ["id", "username"]);
      assert.doesNotMatch(JSON.stringify(res.body), /passwordHash|isAdmin|scrypt\$/);
    });

    test("a manager may not list another section's candidates", async () => {
      assert.equal((await as(managerACookie, `/api/sections/${sectionB}/candidates`)).status, 403);
    });

    test("a viewer may not list candidates at all", async () => {
      assert.equal((await as(viewerACookie, `/api/sections/${sectionA}/candidates`)).status, 403);
    });
  });

  test("404s when revoking a grant that does not exist", async () => {
    const res = await as<{ error: string }>(
      adminCookie,
      `/api/sections/${sectionA}/members/${outsiderId}`,
      { method: "DELETE" }
    );
    assert.equal(res.status, 404);
    assert.equal(res.body.error, "למשתמש אין הרשאה למדור זה");
  });
});
