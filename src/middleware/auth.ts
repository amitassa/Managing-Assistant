import type { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { readSessionCookie } from "../lib/session";
import type { SectionRoleValue } from "../lib/constants";

export interface AuthContext {
  userId: number;
  username: string;
  isAdmin: boolean;
  // Every section this user has a grant in. Loaded wholesale with the user, so each
  // subsequent permission check in the request is an in-memory lookup and costs no query.
  roles: Map<number, SectionRoleValue>;
}

// Inline rather than a separate .d.ts — tsconfig.json's `include: ["src"]` already covers it.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

// One query per authenticated request, by primary key. Deliberately not cached between
// requests: re-reading the grants every time is what makes revoking one take effect
// immediately, and is why there is no server-side session table to invalidate.
async function loadAuthContext(req: Request): Promise<void> {
  const session = readSessionCookie(req.headers.cookie);
  if (!session) throw new AppError("נדרשת התחברות", 401);

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      username: true,
      isAdmin: true,
      memberships: { select: { sectionId: true, role: true } },
    },
  });
  // A cookie for a user who has since been deleted is simply not logged in.
  if (!user) throw new AppError("נדרשת התחברות", 401);

  req.auth = {
    userId: user.id,
    username: user.username,
    isAdmin: user.isAdmin,
    roles: new Map(user.memberships.map((m) => [m.sectionId, m.role as SectionRoleValue])),
  };
}

// Plain middleware, not asyncHandler — that helper's signature is (req, res) and never
// receives `next`, so it cannot be used for something that has to continue the chain.
export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  loadAuthContext(req)
    .then(() => next())
    .catch(next);
}

// Fails closed: a route accidentally registered above requireAuth 401s instead of silently
// running unauthenticated. Always reach for the auth context through this, never req.auth.
export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new AppError("נדרשת התחברות", 401);
  return req.auth;
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!getAuth(req).isAdmin) {
    throw new AppError("הפעולה מותרת למנהל מערכת בלבד", 403);
  }
  next();
}
