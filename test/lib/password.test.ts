import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../../src/lib/password";

describe("hashPassword / verifyPassword", () => {
  test("verifies the password it hashed", async () => {
    const stored = await hashPassword("סיסמה-חזקה-123");
    assert.equal(await verifyPassword("סיסמה-חזקה-123", stored), true);
  });

  test("rejects the wrong password", async () => {
    const stored = await hashPassword("סיסמה-חזקה-123");
    assert.equal(await verifyPassword("סיסמה-אחרת-123", stored), false);
  });

  test("salts, so the same password hashes differently every time", async () => {
    const [a, b] = await Promise.all([hashPassword("אותה סיסמה"), hashPassword("אותה סיסמה")]);
    assert.notEqual(a, b);
    // ...and both still verify.
    assert.equal(await verifyPassword("אותה סיסמה", a), true);
    assert.equal(await verifyPassword("אותה סיסמה", b), true);
  });

  test("encodes the cost parameters so they can be raised without a migration", async () => {
    const stored = await hashPassword("סיסמה");
    const [scheme, n, r, p] = stored.split("$");
    assert.equal(scheme, "scrypt");
    assert.equal(n, "16384");
    assert.equal(r, "8");
    assert.equal(p, "1");
  });

  test("rejects a tampered hash", async () => {
    const stored = await hashPassword("סיסמה");
    const parts = stored.split("$");
    // Flip a byte and re-encode, rather than flipping a base64 character: the final character
    // of a padded base64 string carries redundant bits, so changing it decodes to the same
    // bytes often enough to make that version of this test flaky (~1 run in 6).
    const bytes = Buffer.from(parts[5], "base64");
    bytes[0] ^= 0xff;
    parts[5] = bytes.toString("base64");

    assert.notEqual(parts[5], stored.split("$")[5], "the tamper must actually change the hash");
    assert.equal(await verifyPassword("סיסמה", parts.join("$")), false);
  });

  // The one that is a real auth bypass rather than tidiness: scrypt derives a zero-length key
  // without complaint, and timingSafeEqual(<empty>, <empty>) is true. Drop the
  // `expected.length === 0` guard in password.ts and this test starts passing ANY password.
  test("never verifies against a stored value whose hash segment is empty", async () => {
    assert.equal(await verifyPassword("סיסמה", "scrypt$16384$8$1$c2FsdA==$"), false);
    assert.equal(await verifyPassword("סיסמה אחרת לגמרי", "scrypt$16384$8$1$c2FsdA==$"), false);
  });

  // Reaches scrypt and makes it throw (N must be a power of two above 1), which is what the
  // try/catch is for. A corrupt row is a failed login, not a 500.
  test("returns false rather than throwing when the stored cost parameters are invalid", async () => {
    assert.equal(await verifyPassword("סיסמה", "scrypt$3$8$1$c2FsdA==$aGFzaA=="), false);
    // Over Node's 32 MiB maxmem ceiling — also throws inside scrypt.
    assert.equal(await verifyPassword("סיסמה", "scrypt$1048576$8$1$c2FsdA==$aGFzaA=="), false);
  });

  // These never reach scrypt — the parse checks reject them first.
  for (const [label, stored] of [
    ["empty", ""],
    ["not a hash at all", "hunter2"],
    ["truncated", "scrypt$16384$8$1$c2FsdA=="],
    ["unknown scheme", "bcrypt$16384$8$1$c2FsdA==$aGFzaA=="],
    ["non-numeric cost", "scrypt$abc$8$1$c2FsdA==$aGFzaA=="],
    ["empty salt", "scrypt$16384$8$1$$aGFzaA=="],
  ] as const) {
    test(`rejects a ${label} stored value`, async () => {
      assert.equal(await verifyPassword("סיסמה", stored), false);
    });
  }
});
