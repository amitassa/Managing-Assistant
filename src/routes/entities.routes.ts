import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { requireId, requireOneOf, requireString } from "../lib/validate";
import { ENTITY_TYPES } from "../lib/constants";

// mounted at /api/projects/:projectId/entities
export const projectEntitiesRouter = Router({ mergeParams: true });

projectEntitiesRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const projectId = requireId(req.params.projectId, "מזהה פרויקט");
    const body = req.body ?? {};

    const entity = await prisma.projectEntity.create({
      data: {
        projectId,
        name: requireString(body.name, "שם הגורם"),
        roleInProject: requireString(body.roleInProject, "תפקיד בפרויקט"),
        entityType: requireOneOf(body.entityType, ENTITY_TYPES, "סוג הגורם"),
      },
    });
    res.status(201).json(entity);
  })
);

// mounted at /api/entities
export const entitiesRouter = Router();

entitiesRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה גורם");
    try {
      await prisma.projectEntity.delete({ where: { id } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new AppError(`גורם עם מזהה ${id} לא נמצא`, 404);
      }
      throw err;
    }
    res.status(204).send();
  })
);
