import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import {
  UPCOMING_OCCURRENCES_COUNT,
  cancelFutureOccurrences,
  ensureUpcomingOccurrences,
  ensureUpcomingOccurrencesForAllProjects,
  ensureUpcomingOccurrencesForProject,
} from "../../src/services/occurrence.service";
import {
  createEpic,
  createProject,
  createScheduleItem,
  daysFromToday,
  disconnectDb,
  migrateTestDb,
  resetDb,
  startOfToday,
} from "../helpers/db";

before(migrateTestDb);
beforeEach(resetDb);
after(disconnectDb);

async function occurrenceDates(scheduleItemId: number): Promise<Date[]> {
  const rows = await prisma.scheduleOccurrence.findMany({
    where: { scheduleItemId },
    orderBy: { occurrenceDate: "asc" },
  });
  return rows.map((r) => r.occurrenceDate);
}

function futureCount(dates: Date[]): number {
  const today = startOfToday();
  return dates.filter((d) => d >= today).length;
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / (24 * 60 * 60 * 1000));
}

describe("ensureUpcomingOccurrences", () => {
  test("generates a full window for a brand-new recurring series", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, { recurrenceRule: "WEEKLY" });

    await ensureUpcomingOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    assert.equal(dates.length, UPCOMING_OCCURRENCES_COUNT);
    assert.equal(futureCount(dates), UPCOMING_OCCURRENCES_COUNT);
  });

  test("tops up only the shortfall, leaving existing future dates untouched", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const existing = [daysFromToday(7), daysFromToday(14)];
    const item = await createScheduleItem(epic.id, { occurrenceDates: existing });

    await ensureUpcomingOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    assert.equal(futureCount(dates), UPCOMING_OCCURRENCES_COUNT);
    for (const original of existing) {
      assert.ok(
        dates.some((d) => d.getTime() === original.getTime()),
        `pre-existing ${original.toISOString()} should be preserved`
      );
    }
  });

  test("is a no-op when the window is already full", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, {
      occurrenceDates: [daysFromToday(7), daysFromToday(14), daysFromToday(21), daysFromToday(28)],
    });

    await ensureUpcomingOccurrences(item.id);
    await ensureUpcomingOccurrences(item.id);

    assert.equal((await occurrenceDates(item.id)).length, UPCOMING_OCCURRENCES_COUNT);
  });

  test("keeps past occurrences as history while topping up the future", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const past = [daysFromToday(-14), daysFromToday(-7)];
    const item = await createScheduleItem(epic.id, { occurrenceDates: past });

    await ensureUpcomingOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    assert.equal(dates.length, past.length + UPCOMING_OCCURRENCES_COUNT);
    for (const original of past) {
      assert.ok(dates.some((d) => d.getTime() === original.getTime()), "past date was dropped");
    }
  });

  // Regression: the cursor used to start from the latest known occurrence unconditionally,
  // so a series stale by months generated "upcoming" dates that were still in the past —
  // and every later call piled on more, unboundedly.
  test("generates real future dates for a series whose last occurrence is long past", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, {
      occurrenceDates: [daysFromToday(-90), daysFromToday(-83)],
    });

    await ensureUpcomingOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    assert.equal(futureCount(dates), UPCOMING_OCCURRENCES_COUNT);
  });

  test("stays at a full window across repeated calls on a stale series", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, { occurrenceDates: [daysFromToday(-90)] });

    await ensureUpcomingOccurrences(item.id);
    const afterFirst = await occurrenceDates(item.id);
    await ensureUpcomingOccurrences(item.id);
    await ensureUpcomingOccurrences(item.id);
    const afterThird = await occurrenceDates(item.id);

    assert.equal(afterThird.length, afterFirst.length, "repeated calls kept inserting rows");
  });

  // Regression: concurrent top-ups both read the same shortfall before either wrote, so each
  // inserted its own copy of the same dates. The unique constraint now dedupes them.
  test("does not double-insert when called concurrently for the same item", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id);

    await Promise.all([
      ensureUpcomingOccurrences(item.id),
      ensureUpcomingOccurrences(item.id),
      ensureUpcomingOccurrences(item.id),
    ]);

    assert.equal((await occurrenceDates(item.id)).length, UPCOMING_OCCURRENCES_COUNT);
  });

  test("skips ended series", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, { isEnded: true });

    await ensureUpcomingOccurrences(item.id);

    assert.equal((await occurrenceDates(item.id)).length, 0);
  });

  test("skips one-time items", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, {
      scheduleType: "OneTime",
      recurrenceRule: null,
    });

    await ensureUpcomingOccurrences(item.id);

    assert.equal((await occurrenceDates(item.id)).length, 0);
  });

  test("ignores an unknown schedule item id", async () => {
    await ensureUpcomingOccurrences(999999);
    assert.equal(await prisma.scheduleOccurrence.count(), 0);
  });
});

describe("recurrence intervals", () => {
  const cases = [
    { rule: "DAILY", expectedGap: 1 },
    { rule: "WEEKLY", expectedGap: 7 },
    { rule: "BIWEEKLY", expectedGap: 14 },
  ];

  for (const { rule, expectedGap } of cases) {
    test(`${rule} spaces occurrences ${expectedGap} day(s) apart`, async () => {
      const project = await createProject();
      const epic = await createEpic(project.id);
      const item = await createScheduleItem(epic.id, { recurrenceRule: rule });

      await ensureUpcomingOccurrences(item.id);

      const dates = await occurrenceDates(item.id);
      for (let i = 1; i < dates.length; i++) {
        assert.equal(daysBetween(dates[i - 1], dates[i]), expectedGap, `gap #${i} for ${rule}`);
      }
    });
  }

  test("an unset recurrenceRule falls back to weekly spacing", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, { recurrenceRule: null });

    await ensureUpcomingOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    assert.equal(daysBetween(dates[0], dates[1]), 7);
  });

  test("MONTHLY advances one calendar month at a time", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, { recurrenceRule: "MONTHLY" });

    await ensureUpcomingOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    for (let i = 1; i < dates.length; i++) {
      const monthsApart =
        (dates[i].getFullYear() - dates[i - 1].getFullYear()) * 12 +
        (dates[i].getMonth() - dates[i - 1].getMonth());
      assert.equal(monthsApart, 1, `step #${i} should be one month`);
    }
  });

  // Regression: naive setMonth() on Jan 31 rolls over to Mar 2/3, skipping February
  // entirely, and the drift compounds on every later top-up.
  test("MONTHLY clamps to the last day when the target month is shorter", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    // Jan 31 of next year, so the seeded date is safely in the future.
    const jan31 = new Date(new Date().getFullYear() + 1, 0, 31);
    const item = await createScheduleItem(epic.id, {
      recurrenceRule: "MONTHLY",
      occurrenceDates: [jan31],
    });

    await ensureUpcomingOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    const february = dates.find((d) => d.getMonth() === 1);
    assert.ok(february, "expected an occurrence in February");
    assert.equal(february.getMonth(), 1, "must stay in February, not roll into March");
    assert.ok(february.getDate() >= 28, `expected end of February, got day ${february.getDate()}`);
  });
});

describe("cancelFutureOccurrences", () => {
  test("removes upcoming occurrences but keeps past ones", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const past = [daysFromToday(-14), daysFromToday(-7)];
    const item = await createScheduleItem(epic.id, {
      occurrenceDates: [...past, daysFromToday(7), daysFromToday(14)],
    });

    await cancelFutureOccurrences(item.id);

    const dates = await occurrenceDates(item.id);
    assert.equal(dates.length, past.length);
    assert.equal(futureCount(dates), 0);
  });

  test("treats an occurrence dated today as upcoming", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id, { occurrenceDates: [startOfToday()] });

    await cancelFutureOccurrences(item.id);

    assert.equal((await occurrenceDates(item.id)).length, 0);
  });
});

describe("ensureUpcomingOccurrencesForProject", () => {
  test("tops up every active recurring item across the project's epics", async () => {
    const project = await createProject();
    const epicA = await createEpic(project.id, "ציר א");
    const epicB = await createEpic(project.id, "ציר ב");
    const itemA = await createScheduleItem(epicA.id);
    const itemB = await createScheduleItem(epicB.id);

    await ensureUpcomingOccurrencesForProject(project.id);

    assert.equal((await occurrenceDates(itemA.id)).length, UPCOMING_OCCURRENCES_COUNT);
    assert.equal((await occurrenceDates(itemB.id)).length, UPCOMING_OCCURRENCES_COUNT);
  });

  test("leaves ended and one-time items alone", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const ended = await createScheduleItem(epic.id, { isEnded: true });
    const oneTime = await createScheduleItem(epic.id, {
      scheduleType: "OneTime",
      recurrenceRule: null,
    });
    const active = await createScheduleItem(epic.id);

    await ensureUpcomingOccurrencesForProject(project.id);

    assert.equal((await occurrenceDates(ended.id)).length, 0);
    assert.equal((await occurrenceDates(oneTime.id)).length, 0);
    assert.equal((await occurrenceDates(active.id)).length, UPCOMING_OCCURRENCES_COUNT);
  });

  test("does not touch items belonging to another project", async () => {
    const project = await createProject();
    const other = await createProject();
    const otherItem = await createScheduleItem((await createEpic(other.id)).id);

    await ensureUpcomingOccurrencesForProject(project.id);

    assert.equal((await occurrenceDates(otherItem.id)).length, 0);
  });

  test("is idempotent across repeated project fetches", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const item = await createScheduleItem(epic.id);

    await ensureUpcomingOccurrencesForProject(project.id);
    await ensureUpcomingOccurrencesForProject(project.id);

    assert.equal((await occurrenceDates(item.id)).length, UPCOMING_OCCURRENCES_COUNT);
  });
});

describe("ensureUpcomingOccurrencesForAllProjects", () => {
  test("tops up active recurring items across every project, not just one", async () => {
    const projectA = await createProject();
    const projectB = await createProject();
    const itemA = await createScheduleItem((await createEpic(projectA.id)).id);
    const itemB = await createScheduleItem((await createEpic(projectB.id)).id);

    await ensureUpcomingOccurrencesForAllProjects();

    assert.equal((await occurrenceDates(itemA.id)).length, UPCOMING_OCCURRENCES_COUNT);
    assert.equal((await occurrenceDates(itemB.id)).length, UPCOMING_OCCURRENCES_COUNT);
  });

  test("leaves ended and one-time items alone", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    const ended = await createScheduleItem(epic.id, { isEnded: true });
    const oneTime = await createScheduleItem(epic.id, {
      scheduleType: "OneTime",
      recurrenceRule: null,
    });

    await ensureUpcomingOccurrencesForAllProjects();

    assert.equal((await occurrenceDates(ended.id)).length, 0);
    assert.equal((await occurrenceDates(oneTime.id)).length, 0);
  });
});
