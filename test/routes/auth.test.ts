import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { hashPassword } from "../../src/lib/password";
import { apiRequest, startTestServer, type TestServer } from "../helpers/server";
import { createSection, disconnectDb, migrateTestDb, resetAuthTables } from "../helpers/db";

let server: TestServer;

before(async () => {
  migrateTestDb();
  server = await startTestServer();
});

beforeEach(resetAuthTables);

after(async () => {
  await server.close();
  await disconnectDb();
});

async function createUser(username: string, password: string, isAdmin = false) {
  return prisma.user.create({
    data: { username, passwordHash: await hashPassword(password), isAdmin },
  });
}

async function login(username: string, password: string) {
  return apiRequest<Record<string, unknown>>(server.url("/api/auth/login"), {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

// The Set-Cookie value, ready to send straight back as a Cookie header.
function sessionCookie(setCookie: string | null): string {
  assert.ok(setCookie, "expected a Set-Cookie header");
  return setCookie.split(";")[0];
}

describe("POST /api/auth/login", () => {
  test("returns the current user and sets an HttpOnly session cookie", async () => {
    await createUser("dana", "password123", true);

    const res = await login("dana", "password123");
    assert.equal(res.status, 200);
    assert.equal(res.body.username, "dana");
    assert.equal(res.body.isAdmin, true);
    assert.deepEqual(res.body.sections, []);
    assert.equal(res.body.passwordHash, undefined);

    const setCookie = res.headers.get("set-cookie");
    assert.match(setCookie ?? "", /^ma_session=/);
    assert.match(setCookie ?? "", /HttpOnly/);
  });

  test("lists the sections the user may see, with their role", async () => {
    const user = await createUser("noa", "password123");
    const section = await createSection("מדור תשתיות");
    await prisma.sectionMembership.create({
      data: { userId: user.id, sectionId: section.id, role: "Viewer" },
    });

    const res = await login("noa", "password123");
    assert.deepEqual(res.body.sections, [{ id: section.id, name: "מדור תשתיות", role: "Viewer" }]);
  });

  // Same message for both, so the endpoint can't be used to enumerate usernames.
  test("gives the same Hebrew 401 for a wrong password and an unknown user", async () => {
    await createUser("dana", "password123");

    const wrongPassword = await login("dana", "not-the-password");
    const unknownUser = await login("mystery", "password123");

    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownUser.status, 401);
    assert.equal(wrongPassword.body.error, unknownUser.body.error);
    assert.equal(wrongPassword.body.error, "שם משתמש או סיסמה שגויים");
  });

  test("400s with a Hebrew message when a field is missing", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/auth/login"), {
      method: "POST",
      body: JSON.stringify({ username: "dana" }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /סיסמה/);
  });
});

describe("GET /api/auth/me", () => {
  test("401s without a cookie", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/auth/me"));
    assert.equal(res.status, 401);
    assert.equal(res.body.error, "נדרשת התחברות");
  });

  test("401s for a garbage cookie rather than throwing", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/auth/me"), {
      headers: { Cookie: "ma_session=not-a-real-token" },
    });
    assert.equal(res.status, 401);
  });

  test("returns the logged-in user", async () => {
    await createUser("dana", "password123", true);
    const cookie = sessionCookie((await login("dana", "password123")).headers.get("set-cookie"));

    const res = await apiRequest<{ username: string }>(server.url("/api/auth/me"), {
      headers: { Cookie: cookie },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.username, "dana");
  });

  // The cookie is only a userId; nothing about the user is baked into it.
  test("401s once the user behind the cookie is deleted", async () => {
    const user = await createUser("dana", "password123");
    const cookie = sessionCookie((await login("dana", "password123")).headers.get("set-cookie"));
    await prisma.user.delete({ where: { id: user.id } });

    const res = await apiRequest(server.url("/api/auth/me"), { headers: { Cookie: cookie } });
    assert.equal(res.status, 401);
  });

  // Grants are re-read per request, so a revocation takes effect on the very next call
  // without any session to invalidate.
  test("reflects a grant revoked after the cookie was issued", async () => {
    const user = await createUser("noa", "password123");
    const section = await createSection("מדור א");
    const membership = await prisma.sectionMembership.create({
      data: { userId: user.id, sectionId: section.id, role: "Viewer" },
    });
    const cookie = sessionCookie((await login("noa", "password123")).headers.get("set-cookie"));

    await prisma.sectionMembership.delete({ where: { id: membership.id } });

    const res = await apiRequest<{ sections: unknown[] }>(server.url("/api/auth/me"), {
      headers: { Cookie: cookie },
    });
    assert.deepEqual(res.body.sections, []);
  });
});

describe("POST /api/auth/logout", () => {
  test("clears the cookie and works without a session", async () => {
    const res = await apiRequest(server.url("/api/auth/logout"), { method: "POST" });
    assert.equal(res.status, 204);
    assert.match(res.headers.get("set-cookie") ?? "", /ma_session=;/);
    assert.match(res.headers.get("set-cookie") ?? "", /Max-Age=0/);
  });
});

describe("POST /api/auth/password", () => {
  async function changePassword(cookie: string, body: unknown) {
    return apiRequest<{ error: string }>(server.url("/api/auth/password"), {
      method: "POST",
      headers: { Cookie: cookie },
      body: JSON.stringify(body),
    });
  }

  // Every role uses the same endpoint — a viewer must be able to change their own password.
  for (const [label, isAdmin] of [
    ["an admin", true],
    ["a non-admin", false],
  ] as const) {
    test(`lets ${label} change their own password`, async () => {
      await createUser("dana", "password123", isAdmin);
      const cookie = sessionCookie((await login("dana", "password123")).headers.get("set-cookie"));

      const res = await changePassword(cookie, {
        currentPassword: "password123",
        newPassword: "brand-new-password",
      });
      assert.equal(res.status, 204);

      assert.equal((await login("dana", "brand-new-password")).status, 200);
      assert.equal((await login("dana", "password123")).status, 401);
    });
  }

  test("401s when the current password is wrong, leaving the password untouched", async () => {
    await createUser("dana", "password123");
    const cookie = sessionCookie((await login("dana", "password123")).headers.get("set-cookie"));

    const res = await changePassword(cookie, {
      currentPassword: "wrong",
      newPassword: "brand-new-password",
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.error, "הסיסמה הנוכחית שגויה");
    assert.equal((await login("dana", "password123")).status, 200);
  });

  test("400s on a too-short new password", async () => {
    await createUser("dana", "password123");
    const cookie = sessionCookie((await login("dana", "password123")).headers.get("set-cookie"));

    const res = await changePassword(cookie, { currentPassword: "password123", newPassword: "short" });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /8 תווים/);
  });

  test("401s without a session", async () => {
    const res = await apiRequest(server.url("/api/auth/password"), {
      method: "POST",
      body: JSON.stringify({ currentPassword: "a", newPassword: "brand-new-password" }),
    });
    assert.equal(res.status, 401);
  });
});
