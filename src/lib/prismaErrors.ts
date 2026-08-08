import { Prisma } from "@prisma/client";
import { AppError } from "./errors";

// Wraps a Prisma call, turning "record not found" (P2025 — update/delete target missing)
// and "foreign key constraint failed" (P2003 — parent id in a nested create doesn't exist)
// into the same Hebrew 404 the rest of the app uses, instead of a generic 500.
export async function withNotFoundOn404<T>(fn: () => Promise<T>, message: string): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      (err.code === "P2025" || err.code === "P2003")
    ) {
      throw new AppError(message, 404);
    }
    throw err;
  }
}
