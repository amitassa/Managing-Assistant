import { test, describe } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { sqliteFilePath } from "../../src/lib/dbBootstrap";

describe("sqliteFilePath", () => {
  test("resolves a relative file: URL against the prisma/ folder, not cwd", () => {
    assert.equal(sqliteFilePath("file:./dev.db"), path.join(process.cwd(), "prisma", "dev.db"));
  });

  test("resolves a bare filename the same way", () => {
    assert.equal(sqliteFilePath("file:test.db"), path.join(process.cwd(), "prisma", "test.db"));
  });

  test("strips query params", () => {
    assert.equal(
      sqliteFilePath("file:./dev.db?connection_limit=1"),
      path.join(process.cwd(), "prisma", "dev.db")
    );
  });

  test("returns null for a non-file: URL", () => {
    assert.equal(sqliteFilePath("postgresql://user:pass@host:5432/db"), null);
  });
});
