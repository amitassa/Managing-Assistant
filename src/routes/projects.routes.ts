import { Router } from "express";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { optionalString, requireDate, requireId, requireString } from "../lib/validate";
import { updateProjectDeadline } from "../services/deadline.service";
import { getProjectCapacityReport } from "../services/capacity.service";
import { ensureUpcomingOccurrences } from "../services/occurrence.service";

export const projectsRouter = Router();

projectsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const projects = await prisma.project.findMany({
      orderBy: { createdAt: "desc" },
      include: { system: true },
    });
    res.json(projects);
  })
);

projectsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה פרויקט");

    // Top up any Recurring item under this project to UPCOMING_OCCURRENCES_COUNT future
    // dates before reading — occurrences drift out of date as time passes otherwise.
    const recurringItemIds = await prisma.scheduleItem.findMany({
      where: { epic: { projectId: id }, scheduleType: "Recurring" },
      select: { id: true },
    });
    await Promise.all(recurringItemIds.map((item) => ensureUpcomingOccurrences(item.id)));

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        system: true,
        entities: true,
        epics: {
          include: {
            scheduleItems: { include: { occurrences: { orderBy: { occurrenceDate: "asc" } } } },
          },
        },
        deadlineHistory: { orderBy: { changedAt: "desc" } },
      },
    });

    if (!project) {
      throw new AppError(`פרויקט עם מזהה ${id} לא נמצא`, 404);
    }

    res.json(project);
  })
);

async function requireExistingSystem(systemId: number) {
  const system = await prisma.system.findUnique({ where: { id: systemId } });
  if (!system) {
    throw new AppError(`מערכת עם מזהה ${systemId} לא נמצאה`, 404);
  }
}

projectsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const systemId = requireId(body.systemId, "מערכת");
    await requireExistingSystem(systemId);

    const project = await prisma.project.create({
      data: {
        systemId,
        name: requireString(body.name, "שם הפרויקט"),
        purpose: requireString(body.purpose, "מטרה"),
        output: requireString(body.output, "תפוקה"),
        measurableKPIs: requireString(body.measurableKPIs, "יעדים מדידים"),
        managerName: requireString(body.managerName, "מנהל פרויקט"),
        seniorSponsorName: requireString(body.seniorSponsorName, "בכיר אחראי"),
        leadTeamLeaderName: requireString(body.leadTeamLeaderName, "ראש צוות מוביל"),
        confluenceUrl: optionalString(body.confluenceUrl),
      },
    });
    res.status(201).json(project);
  })
);

projectsRouter.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה פרויקט");
    const body = req.body ?? {};
    const systemId = requireId(body.systemId, "מערכת");

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new AppError(`פרויקט עם מזהה ${id} לא נמצא`, 404);
    }
    await requireExistingSystem(systemId);

    const updated = await prisma.project.update({
      where: { id },
      data: {
        systemId,
        name: requireString(body.name, "שם הפרויקט"),
        purpose: requireString(body.purpose, "מטרה"),
        output: requireString(body.output, "תפוקה"),
        measurableKPIs: requireString(body.measurableKPIs, "יעדים מדידים"),
        managerName: requireString(body.managerName, "מנהל פרויקט"),
        seniorSponsorName: requireString(body.seniorSponsorName, "בכיר אחראי"),
        leadTeamLeaderName: requireString(body.leadTeamLeaderName, "ראש צוות מוביל"),
        confluenceUrl: optionalString(body.confluenceUrl),
      },
    });
    res.json(updated);
  })
);

projectsRouter.post(
  "/:id/deadline",
  asyncHandler(async (req, res) => {
    const projectId = requireId(req.params.id, "מזהה פרויקט");
    const body = req.body ?? {};
    const updated = await updateProjectDeadline({
      projectId,
      newDeadline: requireDate(body.newDeadline, "דד-ליין חדש"),
      reason: requireString(body.reason, "סיבת השינוי"),
    });
    res.json(updated);
  })
);

projectsRouter.get(
  "/:id/capacity",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה פרויקט");
    const report = await getProjectCapacityReport(id);
    res.json(report);
  })
);
