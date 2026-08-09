import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { optionalString, requireId, requireString } from "../lib/validate";
import { withNotFoundOn404 } from "../lib/prismaErrors";
import {
  requireSectionEdit,
  requireSectionEditById,
  visibleSectionIds,
} from "../services/authorization.service";
import { getAuth } from "../middleware/auth";

// mounted at /api/teams
export const teamsRouter = Router();

const withSystems = { systems: { orderBy: { name: "asc" as const } } };

teamsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const sectionIds = visibleSectionIds(getAuth(req));
    const teams = await prisma.team.findMany({
      where: sectionIds === null ? {} : { sectionId: { in: sectionIds } },
      orderBy: { name: "asc" },
      include: withSystems,
    });
    res.json(teams);
  })
);

teamsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const name = requireString(body.name, "שם הצוות");
    const sectionId = requireId(body.sectionId, "מדור");
    requireSectionEditById(req, sectionId);

    try {
      const team = await prisma.team.create({
        data: { name, sectionId },
        include: withSystems,
      });
      res.status(201).json(team);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
          throw new AppError(`צוות בשם "${name}" כבר קיים`, 400);
        }
        // sectionId is the only FK on this insert, so P2003 can only mean the section is gone.
        if (err.code === "P2003") {
          throw new AppError(`מדור עם מזהה ${sectionId} לא נמצא`, 404);
        }
      }
      throw err;
    }
  })
);

// Kept as its own single-purpose route (not folded into a general team PATCH) so that once
// this app has real user accounts, gating it to admins is a one-line middleware addition here
// rather than a change scattered across a multi-field handler.
teamsRouter.patch(
  "/:id/lead",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה צוות");
    await requireSectionEdit(req, { kind: "team", id }, `צוות עם מזהה ${id} לא נמצא`);

    const leadName = optionalString(req.body?.leadName) ?? null;
    const team = await withNotFoundOn404(
      () => prisma.team.update({ where: { id }, data: { leadName } }),
      `צוות עם מזהה ${id} לא נמצא`
    );
    res.json(team);
  })
);

teamsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה צוות");
    await requireSectionEdit(req, { kind: "team", id }, `צוות עם מזהה ${id} לא נמצא`);

    // Cascades: also removes this team's ProjectEntity links from every project it was
    // attached to (see the relation's onDelete in schema.prisma), not just the Team row.
    await withNotFoundOn404(() => prisma.team.delete({ where: { id } }), `צוות עם מזהה ${id} לא נמצא`);
    res.status(204).send();
  })
);

// Which systems a team is responsible for — purely informational (see schema.prisma), so
// this never touches Project/ScheduleItem data, just the plain Team<->System join table.
teamsRouter.post(
  "/:id/systems",
  asyncHandler(async (req, res) => {
    const teamId = requireId(req.params.id, "מזהה צוות");
    const systemId = requireId(req.body?.systemId, "מזהה מערכת");

    const [team, system] = await Promise.all([
      prisma.team.findUnique({ where: { id: teamId } }),
      prisma.system.findUnique({ where: { id: systemId } }),
    ]);
    if (!team) throw new AppError(`צוות עם מזהה ${teamId} לא נמצא`, 404);
    if (!system) throw new AppError(`מערכת עם מזהה ${systemId} לא נמצאה`, 404);

    // This relation is the one place a team and a system could be joined across sections,
    // which would make one visible through the other. SQLite can't express the constraint, so
    // it is enforced here — and both ends must be editable by the caller.
    requireSectionEditById(req, team.sectionId);
    requireSectionEditById(req, system.sectionId);
    if (team.sectionId !== system.sectionId) {
      throw new AppError("לא ניתן לקשר צוות ומערכת ממדורים שונים", 400);
    }

    // The join table has a compound unique index on (systemId, teamId), so connecting an
    // already-linked pair would 500 with a raw constraint error instead of a Hebrew 400 —
    // checked explicitly up front, same reasoning as the duplicate-name checks elsewhere.
    const alreadyLinked = await prisma.team.findFirst({
      where: { id: teamId, systems: { some: { id: systemId } } },
    });
    if (alreadyLinked) {
      throw new AppError(`הצוות "${team.name}" כבר אחראי על מערכת "${system.name}"`, 400);
    }

    const updated = await prisma.team.update({
      where: { id: teamId },
      data: { systems: { connect: { id: systemId } } },
      include: withSystems,
    });
    res.status(201).json(updated);
  })
);

teamsRouter.delete(
  "/:id/systems/:systemId",
  asyncHandler(async (req, res) => {
    const teamId = requireId(req.params.id, "מזהה צוות");
    const systemId = requireId(req.params.systemId, "מזהה מערכת");
    await requireSectionEdit(req, { kind: "team", id: teamId }, `צוות עם מזהה ${teamId} לא נמצא`);

    const updated = await withNotFoundOn404(
      () =>
        prisma.team.update({
          where: { id: teamId },
          data: { systems: { disconnect: { id: systemId } } },
          include: withSystems,
        }),
      `צוות עם מזהה ${teamId} לא נמצא`
    );
    res.json(updated);
  })
);
