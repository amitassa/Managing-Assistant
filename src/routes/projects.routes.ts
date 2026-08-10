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
import {
  requireSectionEdit,
  requireSectionEditById,
  requireSectionView,
  visibleSectionIds,
} from "../services/authorization.service";
import { getAuth } from "../middleware/auth";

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
  asyncHandler(async (req, res) => {
    const sectionIds = visibleSectionIds(getAuth(req));
    const projects = await prisma.project.findMany({
      where: sectionIds === null ? {} : { system: { sectionId: { in: sectionIds } } },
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
  asyncHandler(async (req, res) => {
    const sectionIds = visibleSectionIds(getAuth(req));
    // Scoped, so a viewer's read never writes occurrences into another section's data.
    await ensureUpcomingOccurrencesForAllProjects(sectionIds);
    const projects = await prisma.project.findMany({
      where: sectionIds === null ? {} : { system: { sectionId: { in: sectionIds } } },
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
    // View, not edit: this route writes occurrences, but that is system-managed bookkeeping
    // and a viewer must still be able to open a project. Never derive this from the verb.
    await requireSectionView(req, { kind: "project", id }, `פרויקט עם מזהה ${id} לא נמצא`);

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
    await requireSectionEdit(req, { kind: "system", id: systemId }, `מערכת עם מזהה ${systemId} לא נמצאה`);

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
    // Before the body is validated, so a caller without edit rights gets a flat 403 instead of
    // validation feedback about a project they may not touch.
    await requireSectionEdit(req, { kind: "project", id }, `פרויקט עם מזהה ${id} לא נמצא`);

    const body = req.body ?? {};
    const systemId = requireId(body.systemId, "מערכת");

    const project = await prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw new AppError(`פרויקט עם מזהה ${id} לא נמצא`, 404);
    }
    await requireExistingSystem(systemId);
    // Checked separately: a project may only be moved into a system the caller can also edit,
    // otherwise this would be a way to push a project out of your own section.
    await requireSectionEdit(req, { kind: "system", id: systemId }, `מערכת עם מזהה ${systemId} לא נמצאה`);

    const updated = await prisma.project.update({
      where: { id },
      data: {
        systemId,
        name: requireString(body.name, "שם הפרויקט"),
        // Optional, unlike creation: purpose/output/KPIs may start blank and get filled in
        // later. PUT is a full replace, so a cleared field must become an explicit "" (like
        // confluenceUrl below) rather than optionalString's undefined, which Prisma treats as
        // "leave the old value alone".
        purpose: optionalString(body.purpose) ?? "",
        output: optionalString(body.output) ?? "",
        measurableKPIs: optionalString(body.measurableKPIs) ?? "",
        managerName: requireString(body.managerName, "מנהל פרויקט"),
        seniorSponsorName: requireString(body.seniorSponsorName, "בכיר אחראי"),
        leadTeamLeaderName: requireString(body.leadTeamLeaderName, "ראש צוות מוביל"),
        // Empty confluenceUrl here must become an explicit null for the same reason as above.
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
    await requireSectionEdit(req, { kind: "project", id: projectId }, `פרויקט עם מזהה ${projectId} לא נמצא`);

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
    await requireSectionView(req, { kind: "project", id }, `פרויקט עם מזהה ${id} לא נמצא`);

    const report = await getProjectCapacityReport(id);
    res.json(report);
  })
);
