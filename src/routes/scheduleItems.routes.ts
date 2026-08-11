import { Router } from "express";
import { prisma } from "../lib/prisma";
import { asyncHandler } from "../lib/asyncHandler";
import {
  requireBoolean,
  requireId,
  requireOneOf,
  requirePositiveInt,
  requireString,
} from "../lib/validate";
import { RECURRENCE_RULES, SCHEDULE_TYPES } from "../lib/constants";
import { cancelFutureOccurrences, ensureUpcomingOccurrences } from "../services/occurrence.service";
import { withNotFoundOn404 } from "../lib/prismaErrors";
import { requireSectionEdit } from "../services/authorization.service";

const occurrencesOrder = { occurrences: { orderBy: { occurrenceDate: "asc" as const } } };

// mounted at /api/epics/:epicId/schedule-items
export const epicScheduleItemsRouter = Router({ mergeParams: true });

epicScheduleItemsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const epicId = requireId(req.params.epicId, "מזהה ציר");
    await requireSectionEdit(req, { kind: "epic", id: epicId }, `ציר עם מזהה ${epicId} לא נמצא`);

    const body = req.body ?? {};
    const scheduleType = requireOneOf(body.scheduleType, SCHEDULE_TYPES, "סוג הלו\"ז");
    // Only Recurring items have a recurrence — required and validated for them, ignored
    // (never stored) for OneTime ones.
    const recurrenceRule =
      scheduleType === "Recurring" ? requireOneOf(body.recurrenceRule, RECURRENCE_RULES, "מחזוריות") : undefined;

    const item = await withNotFoundOn404(
      () =>
        prisma.scheduleItem.create({
          data: {
            epicId,
            title: requireString(body.title, "כותרת"),
            purpose: requireString(body.purpose, "מטרה"),
            ownerName: requireString(body.ownerName, "בראשות"),
            facilitatorName: requireString(body.facilitatorName, "מוביל הדיון"),
            scheduleType,
            durationMinutes: requirePositiveInt(body.durationMinutes, "משך בדקות"),
            recurrenceRule,
            isInvited: body.isInvited === undefined ? false : requireBoolean(body.isInvited, "זומן"),
          },
        }),
      `ציר עם מזהה ${epicId} לא נמצא`
    );

    // New Recurring items start with their first UPCOMING_OCCURRENCES_COUNT dates
    // auto-generated — there's no manual "add a date" step.
    await ensureUpcomingOccurrences(item.id);

    const withOccurrences = await prisma.scheduleItem.findUnique({
      where: { id: item.id },
      include: occurrencesOrder,
    });
    res.status(201).json(withOccurrences);
  })
);

// mounted at /api/schedule-items
export const scheduleItemsRouter = Router();

// Updates isInvited and/or isEnded. isInvited: used directly for OneTime items, and as the
// whole-series "scheduled" flag for Recurring ones. isEnded (Recurring only, in practice):
// stopping cancels its upcoming occurrences, resuming regenerates them.
scheduleItemsRouter.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה פריט לו\"ז");
    await requireSectionEdit(req, { kind: "scheduleItem", id }, `פריט לו"ז עם מזהה ${id} לא נמצא`);

    const body = req.body ?? {};

    const data: { isInvited?: boolean; isEnded?: boolean } = {};
    if ("isInvited" in body) data.isInvited = requireBoolean(body.isInvited, "זומן");
    if ("isEnded" in body) data.isEnded = requireBoolean(body.isEnded, "הסתיים");

    await withNotFoundOn404(
      () => prisma.scheduleItem.update({ where: { id }, data }),
      `פריט לו"ז עם מזהה ${id} לא נמצא`
    );

    if ("isEnded" in data) {
      if (data.isEnded) {
        await cancelFutureOccurrences(id);
      } else {
        await ensureUpcomingOccurrences(id);
      }
    }

    const withOccurrences = await prisma.scheduleItem.findUnique({
      where: { id },
      include: occurrencesOrder,
    });
    res.json(withOccurrences);
  })
);

scheduleItemsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה פריט לו\"ז");
    await requireSectionEdit(req, { kind: "scheduleItem", id }, `פריט לו"ז עם מזהה ${id} לא נמצא`);

    await withNotFoundOn404(
      () => prisma.scheduleItem.delete({ where: { id } }),
      `פריט לו"ז עם מזהה ${id} לא נמצא`
    );
    res.status(204).send();
  })
);
