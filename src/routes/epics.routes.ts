import { Router } from "express";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";
import { optionalString, requireId, requireString } from "../lib/validate";
import { withNotFoundOn404 } from "../lib/prismaErrors";
import { requireSectionEdit } from "../services/authorization.service";

// mounted at /api/projects/:projectId/epics
export const projectEpicsRouter = Router({ mergeParams: true });

projectEpicsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const projectId = requireId(req.params.projectId, "מזהה פרויקט");
    await requireSectionEdit(req, { kind: "project", id: projectId }, `פרויקט עם מזהה ${projectId} לא נמצא`);

    const body = req.body ?? {};

    const epic = await withNotFoundOn404(
      () =>
        prisma.epic.create({
          data: {
            projectId,
            name: requireString(body.name, "שם הציר"),
            description: optionalString(body.description),
          },
        }),
      `פרויקט עם מזהה ${projectId} לא נמצא`
    );
    res.status(201).json(epic);
  })
);

// mounted at /api/epics
export const epicsRouter = Router();

epicsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה ציר");
    await requireSectionEdit(req, { kind: "epic", id }, `ציר עם מזהה ${id} לא נמצא`);

    await withNotFoundOn404(() => prisma.epic.delete({ where: { id } }), `ציר עם מזהה ${id} לא נמצא`);
    res.status(204).send();
  })
);
