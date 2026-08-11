import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  clearSessionCookie,
  createSessionCookie,
  createSessionToken,
  readSessionCookie,
  readSessionToken,
} from "../../src/lib/session";

const DAY_MS = 24 * 60 * 60 * 1000;

describe("createSessionToken / readSessionToken", () => {
  test("round-trips the user id", () => {
    const payload = readSessionToken(createSessionToken(42));
    assert.equal(payload?.userId, 42);
  });

  test("rejects a token whose signature was tampered with", () => {
    const token = createSessionToken(42);
    const [userId, expiresAt, sig] = token.split(".");
    const flipped = sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A");
    assert.equal(readSessionToken(`${userId}.${expiresAt}.${flipped}`), null);
  });

  test("rejects a token whose user id was swapped for someone else's", () => {
    const token = createSessionToken(42);
    const [, expiresAt, sig] = token.split(".");
    assert.equal(readSessionToken(`99.${expiresAt}.${sig}`), null);
  });

  test("rejects a token whose expiry was pushed out", () => {
    const token = createSessionToken(42);
    const [userId, expiresAt, sig] = token.split(".");
    const later = Number(expiresAt) + DAY_MS;
    assert.equal(readSessionToken(`${userId}.${later}.${sig}`), null);
  });

  test("rejects an expired token", () => {
    // Issued 8 days ago, against a 7-day TTL.
    const token = createSessionToken(42, Date.now() - 8 * DAY_MS);
    assert.equal(readSessionToken(token), null);
  });

  test("rejects a token signed with a different secret", () => {
    const payload = `42.${Date.now() + DAY_MS}`;
    const foreign = createHmac("sha256", "not-the-real-secret").update(payload).digest("base64url");
    assert.equal(readSessionToken(`${payload}.${foreign}`), null);
  });

  for (const [label, token] of [
    ["undefined", undefined],
    ["empty", ""],
    ["garbage", "nonsense"],
    ["too few parts", "42.999"],
    ["too many parts", "42.999.sig.extra"],
  ] as const) {
    test(`returns null rather than throwing for a ${label} token`, () => {
      assert.equal(readSessionToken(token), null);
    });
  }
});

describe("the session cookie", () => {
  test("is HttpOnly and SameSite=Strict", () => {
    const cookie = createSessionCookie(7);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /Path=\//);
  });

  // Secure would make the browser silently drop the cookie over plain http://localhost, so
  // login would appear to work while never persisting. See the comment in src/lib/session.ts.
  test("is NOT Secure, because the app is served over http://localhost", () => {
    assert.doesNotMatch(createSessionCookie(7), /Secure/);
  });

  test("is read back out of a Cookie header, alongside other cookies", () => {
    const value = createSessionCookie(7).split(";")[0].split("=")[1];
    const payload = readSessionCookie(`ma-theme=dark; ma_session=${value}; other=1`);
    assert.equal(payload?.userId, 7);
  });

  test("returns null when the header carries no session cookie", () => {
    assert.equal(readSessionCookie("ma-theme=dark"), null);
    assert.equal(readSessionCookie(undefined), null);
  });

  // A browser will not clear a cookie whose attributes don't match the ones it was set with.
  test("is cleared with matching attributes and Max-Age=0", () => {
    const cleared = clearSessionCookie();
    assert.match(cleared, /^ma_session=;/);
    assert.match(cleared, /Max-Age=0/);
    assert.match(cleared, /Path=\//);
    assert.match(cleared, /SameSite=Strict/);
  });
});
