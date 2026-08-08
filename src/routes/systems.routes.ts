import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { requireString } from "../lib/validate";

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
    try {
      const system = await prisma.system.create({
        data: { name: requireString(body.name, "שם המערכת") },
      });
      res.status(201).json(system);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(`מערכת בשם "${body.name}" כבר קיימת`, 400);
      }
      throw err;
    }
  })
);
