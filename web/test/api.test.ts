import { describe, test, expect } from "vitest";
import { computeCapacity } from "../src/api";
import { makeEpic, makeProjectDetail, makeScheduleItem } from "./fixtures";

describe("computeCapacity", () => {
  test("counts only active Recurring items, excluding OneTime and ended series", () => {
    const epic = makeEpic({
      scheduleItems: [
        makeScheduleItem({ scheduleType: "Recurring", durationMinutes: 30 }),
        makeScheduleItem({ scheduleType: "Recurring", durationMinutes: 999, isEnded: true }),
        makeScheduleItem({ scheduleType: "OneTime", recurrenceRule: null, durationMinutes: 999 }),
      ],
    });
    const project = makeProjectDetail({ epics: [epic] });

    const capacity = computeCapacity(project);

    expect(capacity.epics[0].weeklyHours).toBe(0.5);
    expect(capacity.totalWeeklyHours).toBe(0.5);
  });

  test("returns zero-hour epics rather than omitting them", () => {
    const epic = makeEpic({
      scheduleItems: [makeScheduleItem({ scheduleType: "OneTime", recurrenceRule: null })],
    });
    const project = makeProjectDetail({ epics: [epic] });

    const capacity = computeCapacity(project);

    expect(capacity.epics).toHaveLength(1);
    expect(capacity.epics[0].weeklyHours).toBe(0);
    expect(capacity.totalWeeklyHours).toBe(0);
  });

  // Mirrors the exact backend regression test (capacity.service.ts): summing raw minutes
  // must not drift from reconstructing the total out of already-rounded per-epic hours. If
  // this client-side copy of the logic ever diverges from the server's, this catches it.
  test("totalWeeklyHours sums raw minutes rather than reconstructing from rounded per-epic hours", () => {
    const epics = Array.from({ length: 3 }, () =>
      makeEpic({ scheduleItems: [makeScheduleItem({ durationMinutes: 10 })] })
    );
    const project = makeProjectDetail({ epics });

    const capacity = computeCapacity(project);

    for (const epic of capacity.epics) {
      expect(epic.weeklyHours).toBe(0.17);
    }
    expect(capacity.totalWeeklyHours).toBe(0.5);
  });

  test("a project with no epics reports zero total", () => {
    const capacity = computeCapacity(makeProjectDetail({ epics: [] }));
    expect(capacity.epics).toHaveLength(0);
    expect(capacity.totalWeeklyHours).toBe(0);
  });
});
