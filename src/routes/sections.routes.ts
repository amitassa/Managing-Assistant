import { Router, type Request } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { requireId, requireOneOf, requireString } from "../lib/validate";
import { withNotFoundOn404 } from "../lib/prismaErrors";
import { SECTION_ROLES } from "../lib/constants";
import { getAuth, requireAdmin } from "../middleware/auth";
import { requireSectionEditById, visibleSectionIds } from "../services/authorization.service";

// mounted at /api/sections
export const sectionsRouter = Router();

sectionsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const auth = getAuth(req);
    const sectionIds = visibleSectionIds(auth);
    const sections = await prisma.section.findMany({
      where: sectionIds === null ? {} : { id: { in: sectionIds } },
      orderBy: { name: "asc" },
    });

    // Annotated with the caller's own role, so the frontend can decide what to render without
    // a second request. An admin has no membership row anywhere, hence the explicit null.
    res.json(
      sections.map((section) => ({
        ...section,
        role: auth.isAdmin ? null : (auth.roles.get(section.id) ?? null),
      }))
    );
  })
);

sectionsRouter.post(
  "/",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const name = requireString(req.body?.name, "שם המדור");
    try {
      res.status(201).json(await prisma.section.create({ data: { name } }));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(`מדור בשם "${name}" כבר קיים`, 400);
      }
      throw err;
    }
  })
);

// Renaming is the one section-level edit a manager may do inside their own section.
sectionsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה מדור");
    requireSectionEditById(req, id);

    const name = requireString(req.body?.name, "שם המדור");
    try {
      const section = await withNotFoundOn404(
        () => prisma.section.update({ where: { id }, data: { name } }),
        `מדור עם מזהה ${id} לא נמצא`
      );
      res.json(section);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(`מדור בשם "${name}" כבר קיים`, 400);
      }
      throw err;
    }
  })
);

sectionsRouter.delete(
  "/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה מדור");

    const section = await prisma.section.findUnique({
      where: { id },
      select: { _count: { select: { systems: true, teams: true } } },
    });
    if (!section) throw new AppError(`מדור עם מזהה ${id} לא נמצא`, 404);

    // Refused rather than cascaded: deleting a populated section would silently take every
    // project, epic and schedule item under it. Move or delete the contents first.
    if (section._count.systems > 0 || section._count.teams > 0) {
      throw new AppError("לא ניתן למחוק מדור שיש בו מערכות או צוותים", 400);
    }

    await prisma.section.delete({ where: { id } });
    res.status(204).send();
  })
);

// --- members ---------------------------------------------------------------

async function requireExistingSection(id: number) {
  const section = await prisma.section.findUnique({ where: { id }, select: { id: true } });
  if (!section) throw new AppError(`מדור עם מזהה ${id} לא נמצא`, 404);
}

// Only an admin may appoint another manager. A section manager can hand out viewing rights to
// their own section, but not deputise someone with their own level of access.
function requireMayGrant(req: Request, role: string) {
  if (role === "Manager" && !getAuth(req).isAdmin) {
    throw new AppError("רק מנהל מערכת יכול למנות מנהל מדור", 403);
  }
}

sectionsRouter.get(
  "/:id/members",
  asyncHandler(async (req, res) => {
    const sectionId = requireId(req.params.id, "מזהה מדור");
    requireSectionEditById(req, sectionId);
    await requireExistingSection(sectionId);

    const members = await prisma.sectionMembership.findMany({
      where: { sectionId },
      select: { role: true, user: { select: { id: true, username: true } } },
      orderBy: { user: { username: "asc" } },
    });
    res.json(members.map((m) => ({ userId: m.user.id, username: m.user.username, role: m.role })));
  })
);

// Who a grant can be handed to. GET /api/users is admin-only, so without this a section
// manager — who is explicitly allowed to grant Viewer on their own section — would have no way
// to find a user to grant it to. Deliberately the narrowest possible shape: id and username of
// users not already in this section, and only to someone who can already edit it. No isAdmin,
// no other sections' grants, nothing an admin-only list would have exposed.
sectionsRouter.get(
  "/:id/candidates",
  asyncHandler(async (req, res) => {
    const sectionId = requireId(req.params.id, "מזהה מדור");
    requireSectionEditById(req, sectionId);
    await requireExistingSection(sectionId);

    const users = await prisma.user.findMany({
      where: { memberships: { none: { sectionId } } },
      select: { id: true, username: true },
      orderBy: { username: "asc" },
    });
    res.json(users);
  })
);

sectionsRouter.post(
  "/:id/members",
  asyncHandler(async (req, res) => {
    const sectionId = requireId(req.params.id, "מזהה מדור");
    requireSectionEditById(req, sectionId);

    const body = req.body ?? {};
    const userId = requireId(body.userId, "משתמש");
    const role = requireOneOf(body.role, SECTION_ROLES, "תפקיד");
    requireMayGrant(req, role);

    await requireExistingSection(sectionId);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new AppError(`משתמש עם מזהה ${userId} לא נמצא`, 404);

    try {
      const membership = await prisma.sectionMembership.create({
        data: { sectionId, userId, role },
      });
      res.status(201).json(membership);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError("למשתמש כבר יש הרשאה למדור זה", 400);
      }
      throw err;
    }
  })
);

sectionsRouter.patch(
  "/:id/members/:userId",
  asyncHandler(async (req, res) => {
    const sectionId = requireId(req.params.id, "מזהה מדור");
    requireSectionEditById(req, sectionId);

    const userId = requireId(req.params.userId, "מזהה משתמש");
    const role = requireOneOf(req.body?.role, SECTION_ROLES, "תפקיד");
    requireMayGrant(req, role);

    const membership = await withNotFoundOn404(
      () =>
        prisma.sectionMembership.update({
          where: { userId_sectionId: { userId, sectionId } },
          data: { role },
        }),
      "למשתמש אין הרשאה למדור זה"
    );
    res.json(membership);
  })
);

sectionsRouter.delete(
  "/:id/members/:userId",
  asyncHandler(async (req, res) => {
    const sectionId = requireId(req.params.id, "מזהה מדור");
    requireSectionEditById(req, sectionId);

    const userId = requireId(req.params.userId, "מזהה משתמש");
    await withNotFoundOn404(
      () =>
        prisma.sectionMembership.delete({ where: { userId_sectionId: { userId, sectionId } } }),
      "למשתמש אין הרשאה למדור זה"
    );
    res.status(204).send();
  })
);
