import { Router } from "express";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { requireId, requireOneOf, requireString } from "../lib/validate";
import { ENTITY_TYPES } from "../lib/constants";
import { withNotFoundOn404 } from "../lib/prismaErrors";
import { requireSectionEdit } from "../services/authorization.service";

async function requireExistingTeam(teamId: number) {
  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team) {
    throw new AppError(`צוות עם מזהה ${teamId} לא נמצא`, 404);
  }
}

// mounted at /api/projects/:projectId/entities
export const projectEntitiesRouter = Router({ mergeParams: true });

projectEntitiesRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const projectId = requireId(req.params.projectId, "מזהה פרויקט");
    await requireSectionEdit(req, { kind: "project", id: projectId }, `פרויקט עם מזהה ${projectId} לא נמצא`);

    const body = req.body ?? {};
    const entityType = requireOneOf(body.entityType, ENTITY_TYPES, "סוג הגורם");
    const roleInProject = requireString(body.roleInProject, "תפקיד בפרויקט");

    // Team rows point at a real Team object instead of storing the name as free text again
    // (so a team's name is never duplicated between here and the Team table) — Dept/Client
    // have no such shared object, so they keep the plain free-text name.
    let data: { name?: string; teamId?: number };
    if (entityType === "Team") {
      const teamId = requireId(body.teamId, "צוות");
      // Checked up front (rather than relying on withNotFoundOn404's P2003 handling below)
      // because both projectId and teamId are foreign keys on this insert — without this,
      // an invalid teamId would 404 with a misleading "project not found" message.
      await requireExistingTeam(teamId);
      data = { teamId };
    } else {
      data = { name: requireString(body.name, "שם הגורם") };
    }

    const entity = await withNotFoundOn404(
      () =>
        prisma.projectEntity.create({
          data: { projectId, roleInProject, entityType, ...data },
          include: { team: true },
        }),
      `פרויקט עם מזהה ${projectId} לא נמצא`
    );
    res.status(201).json(entity);
  })
);

// mounted at /api/entities
export const entitiesRouter = Router();

entitiesRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה גורם");
    await requireSectionEdit(req, { kind: "entity", id }, `גורם עם מזהה ${id} לא נמצא`);

    await withNotFoundOn404(() => prisma.projectEntity.delete({ where: { id } }), `גורם עם מזהה ${id} לא נמצא`);
    res.status(204).send();
  })
);
