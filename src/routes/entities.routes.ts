import { Router } from "express";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";
import { requireId, requireOneOf, requireString } from "../lib/validate";
import { ENTITY_TYPES } from "../lib/constants";
import { withNotFoundOn404 } from "../lib/prismaErrors";

// mounted at /api/projects/:projectId/entities
export const projectEntitiesRouter = Router({ mergeParams: true });

projectEntitiesRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const projectId = requireId(req.params.projectId, "מזהה פרויקט");
    const body = req.body ?? {};

    const entity = await withNotFoundOn404(
      () =>
        prisma.projectEntity.create({
          data: {
            projectId,
            name: requireString(body.name, "שם הגורם"),
            roleInProject: requireString(body.roleInProject, "תפקיד בפרויקט"),
            entityType: requireOneOf(body.entityType, ENTITY_TYPES, "סוג הגורם"),
          },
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
    await withNotFoundOn404(() => prisma.projectEntity.delete({ where: { id } }), `גורם עם מזהה ${id} לא נמצא`);
    res.status(204).send();
  })
);
