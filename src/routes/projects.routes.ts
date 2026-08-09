import { Router } from "express";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { optionalString, requireDate, requireId, requireString } from "../lib/validate";
import { updateProjectDeadline } from "../services/deadline.service";
import { getProjectCapacityReport } from "../services/capacity.service";
import {
  ensureUpcomingOccurrencesForAllProjects,
  ensureUpcomingOccurrencesForProject,
} from "../services/occurrence.service";

export const projectsRouter = Router();

const fullProjectInclude = {
  system: true,
  entities: { include: { team: true } },
  epics: {
    include: {
      scheduleItems: { include: { occurrences: { orderBy: { occurrenceDate: "asc" as const } } } },
    },
  },
  deadlineHistory: { orderBy: { changedAt: "desc" as const } },
};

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

// Registered before "/:id" — otherwise Express would match "full" as an :id value. Returns
// every project with the same full nested shape as GET /:id below, for screens (dashboard,
// systems, invite) that aggregate across all projects at once instead of one at a time.
projectsRouter.get(
  "/full",
  asyncHandler(async (_req, res) => {
    await ensureUpcomingOccurrencesForAllProjects();
    const projects = await prisma.project.findMany({
      orderBy: { createdAt: "desc" },
      include: fullProjectInclude,
    });
    res.json(projects);
  })
);

projectsRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה פרויקט");

    // Top up every Recurring item under this project to UPCOMING_OCCURRENCES_COUNT future
    // dates before reading — occurrences drift out of date as time passes otherwise. Done
    // as one batched read+write for the whole project rather than per item.
    await ensureUpcomingOccurrencesForProject(id);

    const project = await prisma.project.findUnique({
      where: { id },
      include: fullProjectInclude,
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
        // PUT is a full replace, unlike POST where there's no prior value to clear — so an
        // empty confluenceUrl here must become an explicit null. optionalString's undefined
        // would make Prisma skip the field entirely, silently leaving the old link in place.
        confluenceUrl: optionalString(body.confluenceUrl) ?? null,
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
