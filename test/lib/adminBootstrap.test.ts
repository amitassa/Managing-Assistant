import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { ensureAdminUser } from "../../src/lib/adminBootstrap";
import { hashPassword, verifyPassword } from "../../src/lib/password";
import { disconnectDb, migrateTestDb, resetAuthTables } from "../helpers/db";

const ORIGINAL_ENV = { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD };

function setEnv(username: string | undefined, password: string | undefined): void {
  if (username === undefined) delete process.env.ADMIN_USERNAME;
  else process.env.ADMIN_USERNAME = username;
  if (password === undefined) delete process.env.ADMIN_PASSWORD;
  else process.env.ADMIN_PASSWORD = password;
}

before(migrateTestDb);

beforeEach(async () => {
  await resetAuthTables();
  setEnv("admin", "first-password");
});

after(async () => {
  setEnv(ORIGINAL_ENV.username, ORIGINAL_ENV.password);
  await disconnectDb();
});

describe("ensureAdminUser", () => {
  test("creates the first admin from the env", async () => {
    await ensureAdminUser();

    const user = await prisma.user.findUnique({ where: { username: "admin" } });
    assert.ok(user);
    assert.equal(user.isAdmin, true);
    assert.equal(await verifyPassword("first-password", user.passwordHash), true);
  });

  test("is idempotent — a second run creates no duplicate", async () => {
    await ensureAdminUser();
    await ensureAdminUser();

    assert.equal(await prisma.user.count({ where: { isAdmin: true } }), 1);
  });

  // The regression this exists for: otherwise a stale .env silently reverts the admin's
  // password on every restart, and becomes a permanent backdoor.
  test("never reverts a password that was changed in the app", async () => {
    await ensureAdminUser();
    await prisma.user.update({
      where: { username: "admin" },
      data: { passwordHash: await hashPassword("changed-in-app") },
    });

    setEnv("admin", "first-password");
    await ensureAdminUser();

    const user = await prisma.user.findUniqueOrThrow({ where: { username: "admin" } });
    assert.equal(await verifyPassword("changed-in-app", user.passwordHash), true);
    assert.equal(await verifyPassword("first-password", user.passwordHash), false);
  });

  // The point of checking the database before the env: after first boot the operator can
  // delete ADMIN_PASSWORD from .env and the server still starts.
  test("does not need the env vars once an admin exists", async () => {
    await ensureAdminUser();
    setEnv(undefined, undefined);

    await assert.doesNotReject(ensureAdminUser());
  });

  test("refuses to start when there is no admin and no env", async () => {
    setEnv(undefined, undefined);

    await assert.rejects(ensureAdminUser(), /ADMIN_USERNAME/);
    assert.equal(await prisma.user.count(), 0);
  });

  test("reports a clear error when the username is taken by a non-admin", async () => {
    await prisma.user.create({
      data: { username: "admin", passwordHash: await hashPassword("x"), isAdmin: false },
    });

    await assert.rejects(ensureAdminUser(), /ADMIN_USERNAME/);
  });
});
