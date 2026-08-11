import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { requireBoolean, requireId, requireMinLength, requireString } from "../lib/validate";
import { withNotFoundOn404 } from "../lib/prismaErrors";
import { hashPassword } from "../lib/password";
import { getAuth, requireAdmin } from "../middleware/auth";

const MIN_PASSWORD_LENGTH = 8;

// mounted at /api/users — the entire router is admin-only. Users change their own password
// through POST /api/auth/password instead, which needs no special role.
export const usersRouter = Router();

usersRouter.use(requireAdmin);

// An explicit select, never `include`: passwordHash must not leak into a response.
const userShape = {
  id: true,
  username: true,
  isAdmin: true,
  createdAt: true,
  memberships: {
    select: { role: true, section: { select: { id: true, name: true } } },
    orderBy: { section: { name: "asc" as const } },
  },
};

usersRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({ select: userShape, orderBy: { username: "asc" } });
    res.json(users);
  })
);

usersRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const username = requireString(body.username, "שם משתמש");
    const password = requireMinLength(body.password, MIN_PASSWORD_LENGTH, "סיסמה");
    const isAdmin = body.isAdmin === undefined ? false : requireBoolean(body.isAdmin, "מנהל מערכת");

    try {
      const user = await prisma.user.create({
        data: { username, passwordHash: await hashPassword(password), isAdmin },
        select: userShape,
      });
      res.status(201).json(user);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(`משתמש בשם "${username}" כבר קיים`, 400);
      }
      throw err;
    }
  })
);

async function countOtherAdmins(excludingUserId: number): Promise<number> {
  return prisma.user.count({ where: { isAdmin: true, id: { not: excludingUserId } } });
}

// Admin toggle and password reset. Resetting someone else's password does not require knowing
// their current one — that is what makes it a reset rather than a change.
usersRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה משתמש");
    const body = req.body ?? {};

    const data: { isAdmin?: boolean; passwordHash?: string } = {};
    if ("isAdmin" in body) data.isAdmin = requireBoolean(body.isAdmin, "מנהל מערכת");
    if ("password" in body) {
      data.passwordHash = await hashPassword(
        requireMinLength(body.password, MIN_PASSWORD_LENGTH, "סיסמה")
      );
    }
    if (Object.keys(data).length === 0) {
      throw new AppError("לא נשלח דבר לעדכון", 400);
    }

    // Locking every admin out of the app is not recoverable from inside the app.
    if (data.isAdmin === false && (await countOtherAdmins(id)) === 0) {
      throw new AppError("לא ניתן להסיר את הרשאות מנהל המערכת האחרון", 400);
    }

    const user = await withNotFoundOn404(
      () => prisma.user.update({ where: { id }, data, select: userShape }),
      `משתמש עם מזהה ${id} לא נמצא`
    );
    res.json(user);
  })
);

usersRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה משתמש");

    // Deleting yourself would invalidate your own session mid-request, with no way back in.
    if (id === getAuth(req).userId) {
      throw new AppError("לא ניתן למחוק את המשתמש שאיתו אתה מחובר", 400);
    }

    // No "last admin" check here, deliberately. This router is admin-only, so the caller is
    // always an admin; if the target were the last admin, the caller would have to BE the
    // target — which the self-delete guard above already rejects. The condition is
    // unreachable, so a guard for it would be untestable dead code. The reachable version of
    // this risk is demoting yourself, which PATCH /:id does guard.
    const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
    if (!target) throw new AppError(`משתמש עם מזהה ${id} לא נמצא`, 404);

    // Section grants cascade away with the row (see schema.prisma).
    await prisma.user.delete({ where: { id } });
    res.status(204).send();
  })
);
