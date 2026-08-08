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

export function requireDate(value: unknown, fieldNameHebrew: string): Date {
  const d = new Date(value as string);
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

export function requireId(value: unknown, fieldNameHebrew: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError(`מזהה לא תקין עבור "${fieldNameHebrew}"`, 400);
  }
  return n;
}
