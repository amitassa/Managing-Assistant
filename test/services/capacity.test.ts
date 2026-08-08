import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { AppError } from "../../src/lib/errors";
import { getEpicWeeklyHours, getProjectCapacityReport } from "../../src/services/capacity.service";
import { createEpic, createProject, createScheduleItem, disconnectDb, migrateTestDb, resetDb } from "../helpers/db";

before(migrateTestDb);
beforeEach(resetDb);
after(disconnectDb);

describe("getProjectCapacityReport", () => {
  test("404s for a non-existent project", async () => {
    await assert.rejects(
      () => getProjectCapacityReport(999999),
      (err: unknown) => err instanceof AppError && err.statusCode === 404
    );
  });

  test("counts only active Recurring items, excluding OneTime and ended series", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    await createScheduleItem(epic.id, { scheduleType: "Recurring", durationMinutes: 30 });
    await createScheduleItem(epic.id, { scheduleType: "Recurring", durationMinutes: 999, isEnded: true });
    await createScheduleItem(epic.id, { scheduleType: "OneTime", recurrenceRule: null, durationMinutes: 999 });

    const report = await getProjectCapacityReport(project.id);

    assert.equal(report.epics[0].weeklyHours, 0.5);
    assert.equal(report.totalWeeklyHours, 0.5);
  });

  test("returns zero-hour epics rather than omitting them", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id, "ציר ריק");
    await createScheduleItem(epic.id, { scheduleType: "OneTime", recurrenceRule: null });

    const report = await getProjectCapacityReport(project.id);

    assert.equal(report.epics.length, 1);
    assert.equal(report.epics[0].weeklyHours, 0);
    assert.equal(report.totalWeeklyHours, 0);
  });

  test("sums minutes across multiple recurring items in the same epic", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    await createScheduleItem(epic.id, { durationMinutes: 30 });
    await createScheduleItem(epic.id, { durationMinutes: 45 });

    const report = await getProjectCapacityReport(project.id);

    assert.equal(report.epics[0].weeklyHours, 1.25);
  });

  // Regression: totalWeeklyHours used to be reconstructed from already-rounded per-epic
  // hours (sum of epic.weeklyHours * 60), which drifts from the true total. Three epics at
  // 10 raw minutes each: true total is 30/60=0.5h exactly, but round(10/60)=0.17 per epic,
  // and 0.17*3*60/60 rounds to 0.51 under the old (buggy) reconstruction — a visible,
  // reproducible mismatch this test pins down.
  test("totalWeeklyHours sums raw minutes rather than reconstructing from rounded per-epic hours", async () => {
    const project = await createProject();
    for (let i = 0; i < 3; i++) {
      const epic = await createEpic(project.id, `ציר ${i}`);
      await createScheduleItem(epic.id, { durationMinutes: 10 });
    }

    const report = await getProjectCapacityReport(project.id);

    for (const epic of report.epics) {
      assert.equal(epic.weeklyHours, 0.17, "each epic still rounds individually to 0.17");
    }
    assert.equal(report.totalWeeklyHours, 0.5, "total must match 30 raw minutes, not 3 * 0.17h");
  });

  test("a project with no epics reports zero total", async () => {
    const project = await createProject();
    const report = await getProjectCapacityReport(project.id);
    assert.equal(report.epics.length, 0);
    assert.equal(report.totalWeeklyHours, 0);
  });
});

describe("getEpicWeeklyHours", () => {
  test("matches the per-epic figure from getProjectCapacityReport", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    await createScheduleItem(epic.id, { durationMinutes: 90 });
    await createScheduleItem(epic.id, { durationMinutes: 30, isEnded: true });

    assert.equal(await getEpicWeeklyHours(epic.id), 1.5);
  });

  test("returns zero for an epic with no schedule items", async () => {
    const project = await createProject();
    const epic = await createEpic(project.id);
    assert.equal(await getEpicWeeklyHours(epic.id), 0);
  });
});
