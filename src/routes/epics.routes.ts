import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { optionalString, requireId, requireString } from "../lib/validate";

// mounted at /api/projects/:projectId/epics
export const projectEpicsRouter = Router({ mergeParams: true });

projectEpicsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const projectId = requireId(req.params.projectId, "מזהה פרויקט");
    const body = req.body ?? {};

    const epic = await prisma.epic.create({
      data: {
        projectId,
        name: requireString(body.name, "שם הציר"),
        description: optionalString(body.description),
      },
    });
    res.status(201).json(epic);
  })
);

// mounted at /api/epics
export const epicsRouter = Router();

epicsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה ציר");
    try {
      await prisma.epic.delete({ where: { id } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new AppError(`ציר עם מזהה ${id} לא נמצא`, 404);
      }
      throw err;
    }
    res.status(204).send();
  })
);
