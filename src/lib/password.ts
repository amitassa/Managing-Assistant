import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { promisify } from "node:util";

// promisify picks scrypt's 3-argument overload, which drops the cost options, so the
// 4-argument shape is spelled out here.
const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions
) => Promise<Buffer>;

// OWASP's recommended scrypt floor. N=16384 with r=8 needs exactly 128 * N * r = 16 MiB,
// which fits under Node's default 32 MiB `maxmem`. Raising N to 32768 does NOT fit and throws
// ERR_CRYPTO_INVALID_SCRYPT_PARAMS unless scrypt is also passed an explicit larger maxmem.
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 32;
const SALT_BYTES = 16;

// Self-describing, PHC-style: the salt and the cost parameters travel with the hash. Raising
// the cost later is a code change with no migration — verifyPassword reads N/r/p out of the
// stored string rather than from the constants above, so existing hashes keep verifying.
function format(salt: Buffer, hash: Buffer): string {
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await scryptAsync(plain, salt, KEY_LENGTH, { N, r: R, p: P });
  return format(salt, hash);
}

export async function verifyPassword(plain: string, stored: string): Promise<boolean> {
  // A corrupt or truncated row in the DB must be a failed login, never a 500 — so every parse
  // failure below falls through to `false` rather than throwing.
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const [, nRaw, rRaw, pRaw, saltB64, hashB64] = parts;
  const n = Number(nRaw);
  const r = Number(rRaw);
  const p = Number(pRaw);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return false;

  const salt = Buffer.from(saltB64, "base64");
  const expected = Buffer.from(hashB64, "base64");
  // Load-bearing, not defensive tidiness: scrypt happily derives a zero-length key, and
  // timingSafeEqual(<empty>, <empty>) is true — so without this, a row whose hash segment is
  // empty would verify EVERY password. (An empty salt needs no such guard: scrypt accepts it
  // and the comparison then fails normally.)
  if (expected.length === 0) return false;

  try {
    // Derived to the STORED hash's length, not KEY_LENGTH, so that a hash written under a
    // different key length still compares rather than throwing below.
    const actual = await scryptAsync(plain, salt, expected.length, { N: n, r, p });
    // timingSafeEqual throws on a length mismatch, so the lengths are matched by construction.
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

