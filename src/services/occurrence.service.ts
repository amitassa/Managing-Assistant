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
    case "MONTHLY":
      next.setMonth(next.getMonth() + 1);
      break;
    case "WEEKLY":
    default:
      next.setDate(next.getDate() + 7);
      break;
  }
  return next;
}

// Tops up a Recurring item's future occurrences to UPCOMING_OCCURRENCES_COUNT, generating
// dates forward from its recurrenceRule. No-ops for ended series, OneTime items, or series
// that already have enough occurrences ahead. Past occurrences are never touched — they're
// the item's history.
export async function ensureUpcomingOccurrences(scheduleItemId: number): Promise<void> {
  const item = await prisma.scheduleItem.findUnique({
    where: { id: scheduleItemId },
    include: { occurrences: true },
  });
  if (!item || item.scheduleType !== "Recurring" || item.isEnded) {
    return;
  }

  const today = startOfToday();
  const future = item.occurrences.filter((o) => o.occurrenceDate >= today);
  const missing = UPCOMING_OCCURRENCES_COUNT - future.length;
  if (missing <= 0) {
    return;
  }

  let cursor =
    item.occurrences.length > 0
      ? item.occurrences.reduce((latest, o) => (o.occurrenceDate > latest ? o.occurrenceDate : latest), item.occurrences[0].occurrenceDate)
      : today;

  const newDates: Date[] = [];
  for (let i = 0; i < missing; i++) {
    cursor = addInterval(cursor, item.recurrenceRule);
    newDates.push(cursor);
  }

  await prisma.scheduleOccurrence.createMany({
    data: newDates.map((occurrenceDate) => ({ scheduleItemId, occurrenceDate })),
  });
}

// Called when a series is marked as ended: upcoming occurrences no longer make sense, but
// past ones stay as history.
export async function cancelFutureOccurrences(scheduleItemId: number): Promise<void> {
  await prisma.scheduleOccurrence.deleteMany({
    where: { scheduleItemId, occurrenceDate: { gte: startOfToday() } },
  });
}
