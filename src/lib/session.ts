import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE_NAME = "ma_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Read at module scope so a missing secret fails at import time, which surfaces in server.ts
// before app.listen(). The rejected alternatives: a random-per-boot fallback logs everyone out
// on every `tsx watch` reload, and generating-and-persisting-to-a-file is a whole
// key-management feature for something .env already does.
const secret = process.env.SESSION_SECRET;
if (!secret) {
  throw new Error("חסר משתנה הסביבה SESSION_SECRET — לא ניתן לחתום על עוגיות התחברות");
}
const SESSION_SECRET = secret;

export interface SessionPayload {
  userId: number;
  expiresAt: number;
}

function sign(payload: string): string {
  return createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
}

// The token carries userId only. Roles and section grants are never encoded here — they are
// re-read from the database on every request, which is what makes revoking a permission take
// effect immediately without a server-side session table to invalidate.
export function createSessionToken(userId: number, now = Date.now()): string {
  const payload = `${userId}.${now + SESSION_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function readSessionToken(token: string | undefined, now = Date.now()): SessionPayload | null {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [userIdRaw, expiresAtRaw, signature] = parts;
  const expected = Buffer.from(sign(`${userIdRaw}.${expiresAtRaw}`));
  const actual = Buffer.from(signature);
  // timingSafeEqual throws on a length mismatch, so short-circuit on length first.
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const userId = Number(userIdRaw);
  const expiresAt = Number(expiresAtRaw);
  if (!Number.isInteger(userId) || userId <= 0) return null;
  if (!Number.isInteger(expiresAt) || expiresAt <= now) return null;

  return { userId, expiresAt };
}

// No `Secure` flag: this app is served over plain http://localhost (directly, or through
// Vite's proxy in dev). With Secure the browser silently drops the cookie and login appears to
// work while never persisting. Add `; Secure` here — and only here — if this is ever put
// behind TLS.
//
// SameSite=Strict is the CSRF defence. The frontend is same-origin (Express static-serves
// web/dist, Vite proxies /api), so no CSRF token or double-submit cookie is needed.
function serialize(value: string, maxAgeSeconds: number): string {
  return `${COOKIE_NAME}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}`;
}

export function createSessionCookie(userId: number): string {
  return serialize(createSessionToken(userId), Math.floor(SESSION_TTL_MS / 1000));
}

// Must repeat Path and SameSite exactly — a browser will not clear a cookie whose attributes
// don't match the ones it was set with.
export function clearSessionCookie(): string {
  return serialize("", 0);
}

// Hand-rolled instead of pulling in cookie-parser for five lines. Safe without
// percent-decoding because the token alphabet is digits, "." and base64url only.
export function readSessionCookie(cookieHeader: string | undefined): SessionPayload | null {
  const raw = cookieHeader
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${COOKIE_NAME}=`))
    ?.slice(COOKIE_NAME.length + 1);

  return readSessionToken(raw);
}
