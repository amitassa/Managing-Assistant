import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";

export const UPCOMING_OCCURRENCES_COUNT = 4;

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function addInterval(date: Date, rule: string | null): Date {
  const next = new Date(date);
  switch ((rule ?? "WEEKLY").toUpperCase()) {
    case "DAILY":
      next.setDate(next.getDate() + 1);
      break;
    case "BIWEEKLY":
      next.setDate(next.getDate() + 14);
      break;
    case "MONTHLY": {
      // Naive setMonth() overflows for day-of-month 29-31 (e.g. Jan 31 -> Mar 2/3,
      // skipping February entirely). Clamp to the target month's actual last day instead.
      const originalDay = next.getDate();
      next.setDate(1);
      next.setMonth(next.getMonth() + 1);
      const daysInTargetMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(originalDay, daysInTargetMonth));
      break;
    }
    case "WEEKLY":
    default:
      next.setDate(next.getDate() + 7);
      break;
  }
  return next;
}

interface RecurringItemWithOccurrences {
  id: number;
  recurrenceRule: string | null;
  occurrences: { occurrenceDate: Date }[];
}

function planMissingOccurrences(
  item: RecurringItemWithOccurrences,
  today: Date
): { scheduleItemId: number; occurrenceDate: Date }[] {
  const future = item.occurrences.filter((o) => o.occurrenceDate >= today);
  const missing = UPCOMING_OCCURRENCES_COUNT - future.length;
  if (missing <= 0) {
    return [];
  }

  const latestKnown =
    item.occurrences.length > 0
      ? item.occurrences.reduce((latest, o) => (o.occurrenceDate > latest ? o.occurrenceDate : latest), item.occurrences[0].occurrenceDate)
      : today;
  // A series that's been ended/stale for a while has its latest occurrence in the past —
  // resume generating from today, not from that stale date, or every top-up call would
  // keep inserting more past-dated rows without ever reaching a real future window.
  let cursor = latestKnown > today ? latestKnown : today;

  const planned: { scheduleItemId: number; occurrenceDate: Date }[] = [];
  for (let i = 0; i < missing; i++) {
    cursor = addInterval(cursor, item.recurrenceRule);
    planned.push({ scheduleItemId: item.id, occurrenceDate: cursor });
  }
  return planned;
}

// SQLite doesn't support createMany's skipDuplicates (Postgres/MySQL only), so concurrent
// top-up calls racing to insert the same date are reconciled by inserting one row at a time
// and swallowing the unique-constraint conflict when another call already won that insert.
async function insertOccurrences(planned: { scheduleItemId: number; occurrenceDate: Date }[]): Promise<void> {
  for (const occurrence of planned) {
    try {
      await prisma.scheduleOccurrence.create({ data: occurrence });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        continue;
      }
      throw err;
    }
  }
}

// Tops up a single Recurring item's future occurrences to UPCOMING_OCCURRENCES_COUNT.
// No-ops for ended series, OneTime items, or series with enough occurrences already ahead.
// Past occurrences are never touched — they're the item's history.
export async function ensureUpcomingOccurrences(scheduleItemId: number): Promise<void> {
  const item = await prisma.scheduleItem.findUnique({
    where: { id: scheduleItemId },
    include: { occurrences: true },
  });
  if (!item || item.scheduleType !== "Recurring" || item.isEnded) {
    return;
  }

  await insertOccurrences(planMissingOccurrences(item, startOfToday()));
}

// Same as ensureUpcomingOccurrences, but for every active Recurring item under a project in
// one read + one write instead of one round trip per item — used on every project fetch,
// where the per-item version would otherwise be an N+1 query pattern.
export async function ensureUpcomingOccurrencesForProject(projectId: number): Promise<void> {
  const items = await prisma.scheduleItem.findMany({
    where: { epic: { projectId }, scheduleType: "Recurring", isEnded: false },
    include: { occurrences: true },
  });

  const today = startOfToday();
  await insertOccurrences(items.flatMap((item) => planMissingOccurrences(item, today)));
}

// Same as ensureUpcomingOccurrencesForProject, but across every project in one read + one
// write — used by GET /api/projects/full, which (unlike GET /api/projects/:id) needs every
// project's occurrences current at once rather than just one.
//
// `sectionIds` narrows it to the caller's visible sections, so a viewer's read doesn't write
// bookkeeping rows into another section's data. Omitted or null means every section, which is
// what an admin gets.
export async function ensureUpcomingOccurrencesForAllProjects(
  sectionIds?: number[] | null
): Promise<void> {
  const items = await prisma.scheduleItem.findMany({
    where: {
      scheduleType: "Recurring",
      isEnded: false,
      ...(sectionIds ? { epic: { project: { system: { sectionId: { in: sectionIds } } } } } : {}),
    },
    include: { occurrences: true },
  });

  const today = startOfToday();
  await insertOccurrences(items.flatMap((item) => planMissingOccurrences(item, today)));
}

// Called when a series is marked as ended: upcoming occurrences no longer make sense, but
// past ones stay as history.
export async function cancelFutureOccurrences(scheduleItemId: number): Promise<void> {
  await prisma.scheduleOccurrence.deleteMany({
    where: { scheduleItemId, occurrenceDate: { gte: startOfToday() } },
  });
}
