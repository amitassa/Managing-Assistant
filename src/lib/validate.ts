import { AppError } from "./errors";

export function requireString(value: unknown, fieldNameHebrew: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(`השדה "${fieldNameHebrew}" הוא שדה חובה`, 400);
  }
  return value;
}

export function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

export function requireOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fieldNameHebrew: string
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new AppError(
      `השדה "${fieldNameHebrew}" חייב להיות אחד מהערכים: ${allowed.join(", ")}`,
      400
    );
  }
  return value as T;
}

export function requirePositiveInt(value: unknown, fieldNameHebrew: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError(`השדה "${fieldNameHebrew}" חייב להיות מספר שלם חיובי`, 400);
  }
  return n;
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function requireDate(value: unknown, fieldNameHebrew: string): Date {
  if (typeof value !== "string") {
    throw new AppError(`השדה "${fieldNameHebrew}" אינו תאריך תקין`, 400);
  }
  // A bare "YYYY-MM-DD" (e.g. from <input type="date">) is parsed by `new Date()` as UTC
  // midnight, which renders as the previous calendar day in any timezone behind UTC.
  // Anchoring to UTC noon keeps the calendar day intact from UTC-12 through UTC+11, which
  // covers every timezone this tool realistically runs in. Clients should still format
  // date-only values with `timeZone: "UTC"` (see web/src/format.ts) — that makes the
  // displayed day exact everywhere, including UTC+12..+14, rather than merely close.
  const d = DATE_ONLY_PATTERN.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(`השדה "${fieldNameHebrew}" אינו תאריך תקין`, 400);
  }
  return d;
}

export function requireBoolean(value: unknown, fieldNameHebrew: string): boolean {
  if (typeof value !== "boolean") {
    throw new AppError(`השדה "${fieldNameHebrew}" חייב להיות ערך בוליאני (true/false)`, 400);
  }
  return value;
}

export function requireMinLength(value: unknown, min: number, fieldNameHebrew: string): string {
  const s = requireString(value, fieldNameHebrew);
  if (s.length < min) {
    throw new AppError(`השדה "${fieldNameHebrew}" חייב להכיל לפחות ${min} תווים`, 400);
  }
  return s;
}

export function requireId(value: unknown, fieldNameHebrew: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError(`מזהה לא תקין עבור "${fieldNameHebrew}"`, 400);
  }
  return n;
}
