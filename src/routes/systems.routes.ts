import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { requireId, requireString } from "../lib/validate";
import { withNotFoundOn404 } from "../lib/prismaErrors";

// mounted at /api/systems
export const systemsRouter = Router();

systemsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const systems = await prisma.system.findMany({ orderBy: { name: "asc" } });
    res.json(systems);
  })
);

systemsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const name = requireString(body.name, "שם המערכת");
    const sectionId = requireId(body.sectionId, "מדור");

    try {
      const system = await prisma.system.create({ data: { name, sectionId } });
      res.status(201).json(system);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === "P2002") {
          throw new AppError(`מערכת בשם "${name}" כבר קיימת`, 400);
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

systemsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה מערכת");
    const body = req.body ?? {};
    const name = requireString(body.name, "שם המערכת");

    try {
      const system = await withNotFoundOn404(
        () => prisma.system.update({ where: { id }, data: { name } }),
        `מערכת עם מזהה ${id} לא נמצאה`
      );
      res.json(system);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(`מערכת בשם "${name}" כבר קיימת`, 400);
      }
      throw err;
    }
  })
);
