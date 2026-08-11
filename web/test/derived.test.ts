import { describe, test, expect } from "vitest";
import { canEditSection, deadlineState, projectsForTeam, teamsForProject, weeklyHours } from "../src/lib/derived";
import type { CurrentUser } from "../src/api";
import { makeEntity, makeProjectDetail, makeScheduleItem, makeTeam } from "./fixtures";

// Anchored at local midnight to match derived.ts's startOfToday() exactly — anchoring at
// noon instead would land half a day off from that reference point and throw off the
// exact day-count assertions below.
function daysFromToday(n: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d.toISOString();
}

describe("weeklyHours", () => {
  test("WEEKLY is the duration as-is", () => {
    expect(weeklyHours(makeScheduleItem({ recurrenceRule: "WEEKLY", durationMinutes: 60 }))).toBe(1);
  });

  test("BIWEEKLY halves the weekly average", () => {
    expect(weeklyHours(makeScheduleItem({ recurrenceRule: "BIWEEKLY", durationMinutes: 60 }))).toBe(0.5);
  });

  test("MONTHLY spreads 12 occurrences across 52 weeks", () => {
    const hours = weeklyHours(makeScheduleItem({ recurrenceRule: "MONTHLY", durationMinutes: 60 }));
    expect(hours).toBeCloseTo((1 * 12) / 52, 5);
  });

  test("DAILY counts as five weekday occurrences", () => {
    expect(weeklyHours(makeScheduleItem({ recurrenceRule: "DAILY", durationMinutes: 60 }))).toBe(5);
  });

  test("OneTime items contribute nothing regardless of duration", () => {
    const item = makeScheduleItem({ scheduleType: "OneTime", recurrenceRule: null, durationMinutes: 999 });
    expect(weeklyHours(item)).toBe(0);
  });

  test("an ended Recurring series contributes nothing", () => {
    const item = makeScheduleItem({ recurrenceRule: "WEEKLY", durationMinutes: 60, isEnded: true });
    expect(weeklyHours(item)).toBe(0);
  });
});

describe("deadlineState", () => {
  test("no deadline set is neutral, not a problem", () => {
    const state = deadlineState(makeProjectDetail({ currentDeadline: null }));
    expect(state.key).toBe("none");
  });

  test("a deadline in the past is late regardless of history", () => {
    const state = deadlineState(makeProjectDetail({ currentDeadline: daysFromToday(-3) }));
    expect(state.key).toBe("late");
    expect(state.note).toContain("3");
  });

  test("cumulative slip over 15 days is flagged even with a far-off deadline", () => {
    const state = deadlineState(
      makeProjectDetail({
        currentDeadline: daysFromToday(90),
        deadlineHistory: [
          { id: 1, projectId: 1, oldDeadline: daysFromToday(60), newDeadline: daysFromToday(80), reasonForChange: "x", changedAt: daysFromToday(0) },
          { id: 2, projectId: 1, oldDeadline: daysFromToday(80), newDeadline: daysFromToday(90), reasonForChange: "y", changedAt: daysFromToday(0) },
        ],
      })
    );
    expect(state.key).toBe("pushed");
  });

  test("a slip of exactly 15 days does not cross the threshold", () => {
    const state = deadlineState(
      makeProjectDetail({
        currentDeadline: daysFromToday(90),
        deadlineHistory: [
          { id: 1, projectId: 1, oldDeadline: daysFromToday(75), newDeadline: daysFromToday(90), reasonForChange: "x", changedAt: daysFromToday(0) },
        ],
      })
    );
    expect(state.key).not.toBe("pushed");
  });

  test("a deadline pulled earlier does not offset a later slip", () => {
    const state = deadlineState(
      makeProjectDetail({
        currentDeadline: daysFromToday(90),
        deadlineHistory: [
          // -20 days (pulled earlier, ignored) then +20 days (a real slip, counted)
          { id: 1, projectId: 1, oldDeadline: daysFromToday(90), newDeadline: daysFromToday(70), reasonForChange: "x", changedAt: daysFromToday(0) },
          { id: 2, projectId: 1, oldDeadline: daysFromToday(70), newDeadline: daysFromToday(90), reasonForChange: "y", changedAt: daysFromToday(0) },
        ],
      })
    );
    // Only the +20 move counts, so total slip is 20, not 0 or -20.
    expect(state.key).toBe("pushed");
  });

  test("history entries with no prior deadline (the initial set) don't count as a slip", () => {
    const state = deadlineState(
      makeProjectDetail({
        currentDeadline: daysFromToday(90),
        deadlineHistory: [
          { id: 1, projectId: 1, oldDeadline: null, newDeadline: daysFromToday(90), reasonForChange: "x", changedAt: daysFromToday(0) },
        ],
      })
    );
    expect(state.key).not.toBe("pushed");
  });

  test("a comfortably future deadline with no slip is ok", () => {
    const state = deadlineState(makeProjectDetail({ currentDeadline: daysFromToday(60) }));
    expect(state.key).toBe("ok");
  });

  test("a deadline within 30 days is soon but not a problem", () => {
    const state = deadlineState(makeProjectDetail({ currentDeadline: daysFromToday(10) }));
    expect(state.key).toBe("soon");
  });
});

describe("teamsForProject / projectsForTeam", () => {
  test("a project can belong to more than one team", () => {
    const teamA = makeTeam({ name: "צוות א" });
    const teamB = makeTeam({ name: "צוות ב" });
    const project = makeProjectDetail({
      entities: [
        makeEntity({ entityType: "Team", teamId: teamA.id, team: teamA }),
        makeEntity({ entityType: "Team", teamId: teamB.id, team: teamB }),
      ],
    });

    expect(teamsForProject(project).map((t) => t.name)).toEqual(["צוות א", "צוות ב"]);
    expect(projectsForTeam([project], teamA.id)).toEqual([project]);
    expect(projectsForTeam([project], teamB.id)).toEqual([project]);
  });

  test("Dept/Client entities are not counted as team membership", () => {
    const project = makeProjectDetail({
      entities: [makeEntity({ entityType: "Dept", name: "מחלקה" }), makeEntity({ entityType: "Client", name: "לקוח" })],
    });

    expect(teamsForProject(project)).toEqual([]);
  });

  test("a team with no linked projects returns an empty list, not every project", () => {
    const project = makeProjectDetail({ entities: [] });
    expect(projectsForTeam([project], 999)).toEqual([]);
  });
});

describe("canEditSection", () => {
  const manager: CurrentUser = {
    id: 1,
    username: "manager",
    isAdmin: false,
    sections: [
      { id: 10, name: "מדור א", role: "Manager" },
      { id: 20, name: "מדור ב", role: "Viewer" },
    ],
  };

  test("an admin may edit any section, including one they have no membership in", () => {
    const admin: CurrentUser = { id: 2, username: "admin", isAdmin: true, sections: [] };
    expect(canEditSection(admin, 999)).toBe(true);
  });

  test("a manager may edit the section they manage", () => {
    expect(canEditSection(manager, 10)).toBe(true);
  });

  // The whole point of the split: viewing a section is not editing it.
  test("a viewer role does not grant editing, even in a section they can see", () => {
    expect(canEditSection(manager, 20)).toBe(false);
  });

  test("a section with no grant at all is not editable", () => {
    expect(canEditSection(manager, 30)).toBe(false);
  });
});
