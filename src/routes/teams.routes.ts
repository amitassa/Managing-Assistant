import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { requireId, requireString } from "../lib/validate";
import { withNotFoundOn404 } from "../lib/prismaErrors";

// mounted at /api/teams
export const teamsRouter = Router();

teamsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const teams = await prisma.team.findMany({ orderBy: { name: "asc" } });
    res.json(teams);
  })
);

teamsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    try {
      const team = await prisma.team.create({ data: { name: requireString(body.name, "שם הצוות") } });
      res.status(201).json(team);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        throw new AppError(`צוות בשם "${body.name}" כבר קיים`, 400);
      }
      throw err;
    }
  })
);

teamsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה צוות");
    // Cascades: also removes this team's ProjectEntity links from every project it was
    // attached to (see the relation's onDelete in schema.prisma), not just the Team row.
    await withNotFoundOn404(() => prisma.team.delete({ where: { id } }), `צוות עם מזהה ${id} לא נמצא`);
    res.status(204).send();
  })
);
