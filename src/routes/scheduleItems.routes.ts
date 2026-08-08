import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import {
  optionalString,
  requireBoolean,
  requireId,
  requireOneOf,
  requirePositiveInt,
  requireString,
} from "../lib/validate";
import { SCHEDULE_TYPES } from "../lib/constants";
import { cancelFutureOccurrences, ensureUpcomingOccurrences } from "../services/occurrence.service";

const occurrencesOrder = { occurrences: { orderBy: { occurrenceDate: "asc" as const } } };

// mounted at /api/epics/:epicId/schedule-items
export const epicScheduleItemsRouter = Router({ mergeParams: true });

epicScheduleItemsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const epicId = requireId(req.params.epicId, "מזהה ציר");
    const body = req.body ?? {};

    const item = await prisma.scheduleItem.create({
      data: {
        epicId,
        title: requireString(body.title, "כותרת"),
        purpose: requireString(body.purpose, "מטרה"),
        ownerName: requireString(body.ownerName, "בראשות"),
        facilitatorName: requireString(body.facilitatorName, "מוביל הדיון"),
        scheduleType: requireOneOf(body.scheduleType, SCHEDULE_TYPES, "סוג הלו\"ז"),
        durationMinutes: requirePositiveInt(body.durationMinutes, "משך בדקות"),
        recurrenceRule: optionalString(body.recurrenceRule),
        isInvited: body.isInvited === undefined ? false : requireBoolean(body.isInvited, "זומן"),
      },
    });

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
    const body = req.body ?? {};

    const data: { isInvited?: boolean; isEnded?: boolean } = {};
    if ("isInvited" in body) data.isInvited = requireBoolean(body.isInvited, "זומן");
    if ("isEnded" in body) data.isEnded = requireBoolean(body.isEnded, "הסתיים");

    try {
      await prisma.scheduleItem.update({ where: { id }, data });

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
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new AppError(`פריט לו"ז עם מזהה ${id} לא נמצא`, 404);
      }
      throw err;
    }
  })
);

scheduleItemsRouter.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    const id = requireId(req.params.id, "מזהה פריט לו\"ז");
    try {
      await prisma.scheduleItem.delete({ where: { id } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
        throw new AppError(`פריט לו"ז עם מזהה ${id} לא נמצא`, 404);
      }
      throw err;
    }
    res.status(204).send();
  })
);
