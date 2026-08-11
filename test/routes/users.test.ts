import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { verifyPassword } from "../../src/lib/password";
import { apiRequest, loginAs, startTestServer, type TestServer } from "../helpers/server";
import {
  createSection,
  createUser,
  disconnectDb,
  migrateTestDb,
  resetAuthTables,
} from "../helpers/db";

let server: TestServer;
let adminId: number;
let adminCookie: string;
let managerCookie: string;
let plainUserId: number;

before(async () => {
  migrateTestDb();
  server = await startTestServer();
});

beforeEach(async () => {
  await resetAuthTables();

  const sectionId = (await createSection("מדור א")).id;
  adminId = (await createUser("admin", "password123", { isAdmin: true })).id;
  await createUser("manager", "password123", {
    memberships: [{ sectionId, role: "Manager" }],
  });
  plainUserId = (await createUser("dana", "password123")).id;

  [adminCookie, managerCookie] = await Promise.all([
    loginAs(server, "admin", "password123"),
    loginAs(server, "manager", "password123"),
  ]);
});

after(async () => {
  await server.close();
  await disconnectDb();
});

function as<T = Record<string, unknown>>(cookie: string, path: string, init: RequestInit = {}) {
  return apiRequest<T>(server.url(path), { ...init, headers: { Cookie: cookie } });
}

describe("the router is admin-only", () => {
  const CALLS: [string, string, unknown?][] = [
    ["GET", "/api/users"],
    ["POST", "/api/users", { username: "x", password: "password123" }],
    ["PATCH", "/api/users/1", { isAdmin: true }],
    ["DELETE", "/api/users/1"],
  ];

  test("a section manager is refused every call", async () => {
    for (const [method, path, body] of CALLS) {
      const res = await as<{ error: string }>(managerCookie, path, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      assert.equal(res.status, 403, `${method} ${path}`);
      assert.equal(res.body.error, "הפעולה מותרת למנהל מערכת בלבד");
    }
  });
});

describe("GET /api/users", () => {
  test("lists users with their section grants", async () => {
    const res = await as<{ username: string; memberships: unknown[] }[]>(adminCookie, "/api/users");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.map((u) => u.username), ["admin", "dana", "manager"]);
    assert.equal(res.body.find((u) => u.username === "manager")?.memberships.length, 1);
  });

  // The single most damaging thing this endpoint could get wrong.
  test("never exposes passwordHash", async () => {
    const res = await as(adminCookie, "/api/users");
    assert.doesNotMatch(JSON.stringify(res.body), /passwordHash|scrypt\$/);
  });
});

describe("POST /api/users", () => {
  test("creates a user who can then log in", async () => {
    const res = await as<{ username: string }>(adminCookie, "/api/users", {
      method: "POST",
      body: JSON.stringify({ username: "noa", password: "password123" }),
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.username, "noa");
    assert.doesNotMatch(JSON.stringify(res.body), /passwordHash|scrypt\$/);

    await assert.doesNotReject(loginAs(server, "noa", "password123"));
  });

  test("rejects a duplicate username with a Hebrew 400", async () => {
    const res = await as<{ error: string }>(adminCookie, "/api/users", {
      method: "POST",
      body: JSON.stringify({ username: "dana", password: "password123" }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'משתמש בשם "dana" כבר קיים');
  });

  test("rejects a too-short password", async () => {
    const res = await as<{ error: string }>(adminCookie, "/api/users", {
      method: "POST",
      body: JSON.stringify({ username: "noa", password: "short" }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /8 תווים/);
  });
});

describe("PATCH /api/users/:id", () => {
  test("resets another user's password without knowing the old one", async () => {
    const res = await as(adminCookie, `/api/users/${plainUserId}`, {
      method: "PATCH",
      body: JSON.stringify({ password: "reset-by-admin" }),
    });
    assert.equal(res.status, 200);

    const user = await prisma.user.findUniqueOrThrow({ where: { id: plainUserId } });
    assert.equal(await verifyPassword("reset-by-admin", user.passwordHash), true);
  });

  test("promotes and demotes", async () => {
    await as(adminCookie, `/api/users/${plainUserId}`, {
      method: "PATCH",
      body: JSON.stringify({ isAdmin: true }),
    });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: plainUserId } })).isAdmin, true);

    await as(adminCookie, `/api/users/${plainUserId}`, {
      method: "PATCH",
      body: JSON.stringify({ isAdmin: false }),
    });
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: plainUserId } })).isAdmin, false);
  });

  // Not recoverable from inside the app if it were allowed through.
  test("refuses to demote the last admin", async () => {
    const res = await as<{ error: string }>(adminCookie, `/api/users/${adminId}`, {
      method: "PATCH",
      body: JSON.stringify({ isAdmin: false }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "לא ניתן להסיר את הרשאות מנהל המערכת האחרון");
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: adminId } })).isAdmin, true);
  });

  test("allows demoting an admin once a second one exists", async () => {
    await as(adminCookie, `/api/users/${plainUserId}`, {
      method: "PATCH",
      body: JSON.stringify({ isAdmin: true }),
    });

    const res = await as(adminCookie, `/api/users/${adminId}`, {
      method: "PATCH",
      body: JSON.stringify({ isAdmin: false }),
    });
    assert.equal(res.status, 200);
  });

  test("400s when there is nothing to update", async () => {
    const res = await as(adminCookie, `/api/users/${plainUserId}`, {
      method: "PATCH",
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
  });

  test("404s for a user that does not exist", async () => {
    const res = await as(adminCookie, "/api/users/999999", {
      method: "PATCH",
      body: JSON.stringify({ isAdmin: true }),
    });
    assert.equal(res.status, 404);
  });
});

describe("DELETE /api/users/:id", () => {
  test("deletes a user and cascades their section grants", async () => {
    const sectionId = (await createSection("מדור ב")).id;
    await prisma.sectionMembership.create({
      data: { userId: plainUserId, sectionId, role: "Viewer" },
    });

    assert.equal((await as(adminCookie, `/api/users/${plainUserId}`, { method: "DELETE" })).status, 204);
    assert.equal(await prisma.user.count({ where: { id: plainUserId } }), 0);
    assert.equal(await prisma.sectionMembership.count({ where: { userId: plainUserId } }), 0);
  });

  // Would invalidate the caller's own session mid-request, with no way back in.
  test("refuses to delete the account you are logged in as", async () => {
    const res = await as<{ error: string }>(adminCookie, `/api/users/${adminId}`, {
      method: "DELETE",
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error, "לא ניתן למחוק את המשתמש שאיתו אתה מחובר");
    assert.equal(await prisma.user.count({ where: { id: adminId } }), 1);
  });

  // There is no separate "last admin" guard on DELETE: the router is admin-only, so deleting
  // the last admin necessarily means deleting yourself, which the guard above already covers.
  // This pins that reasoning down — one admin may still delete another.
  test("lets one admin delete another while both exist", async () => {
    const otherAdmin = await createUser("admin2", "password123", { isAdmin: true });

    const res = await as(adminCookie, `/api/users/${otherAdmin.id}`, { method: "DELETE" });
    assert.equal(res.status, 204);
    assert.equal(await prisma.user.count({ where: { isAdmin: true } }), 1);
  });

  test("404s for a user that does not exist", async () => {
    assert.equal((await as(adminCookie, "/api/users/999999", { method: "DELETE" })).status, 404);
  });
});
