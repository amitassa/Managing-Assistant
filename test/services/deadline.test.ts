import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../../src/lib/prisma";
import { updateProjectDeadline } from "../../src/services/deadline.service";
import { AppError } from "../../src/lib/errors";
import { createProject, disconnectDb, migrateTestDb, resetDb } from "../helpers/db";

before(migrateTestDb);
beforeEach(resetDb);
after(disconnectDb);

describe("updateProjectDeadline", () => {
  test("sets the deadline and records history with oldDeadline null on a first-ever set", async () => {
    const project = await createProject({ currentDeadline: null });
    const newDeadline = new Date("2027-01-01T12:00:00.000Z");

    const updated = await updateProjectDeadline({
      projectId: project.id,
      newDeadline,
      reason: "תאריך יעד ראשוני",
    });

    assert.equal(updated.currentDeadline?.toISOString(), newDeadline.toISOString());

    const history = await prisma.deadlineHistory.findMany({ where: { projectId: project.id } });
    assert.equal(history.length, 1);
    assert.equal(history[0].oldDeadline, null);
    assert.equal(history[0].newDeadline.toISOString(), newDeadline.toISOString());
    assert.equal(history[0].reasonForChange, "תאריך יעד ראשוני");
  });

  test("records the prior deadline as oldDeadline on a subsequent change", async () => {
    const first = new Date("2027-01-01T12:00:00.000Z");
    const second = new Date("2027-03-15T12:00:00.000Z");
    const project = await createProject({ currentDeadline: first });

    await updateProjectDeadline({ projectId: project.id, newDeadline: second, reason: "עיכוב" });

    const history = await prisma.deadlineHistory.findMany({ where: { projectId: project.id } });
    assert.equal(history.length, 1);
    assert.equal(history[0].oldDeadline?.toISOString(), first.toISOString());
    assert.equal(history[0].newDeadline.toISOString(), second.toISOString());
  });

  test("chains history correctly across three successive changes", async () => {
    const project = await createProject({ currentDeadline: null });
    const dates = [
      new Date("2027-01-01T12:00:00.000Z"),
      new Date("2027-02-01T12:00:00.000Z"),
      new Date("2027-03-01T12:00:00.000Z"),
    ];

    for (const [i, d] of dates.entries()) {
      await updateProjectDeadline({ projectId: project.id, newDeadline: d, reason: `שינוי ${i}` });
    }

    // Ordered by id, not changedAt — see the tie-breaking note further down this file.
    const history = await prisma.deadlineHistory.findMany({
      where: { projectId: project.id },
      orderBy: { id: "asc" },
    });
    assert.equal(history.length, 3);
    assert.equal(history[0].oldDeadline, null);
    assert.equal(history[1].oldDeadline?.toISOString(), dates[0].toISOString());
    assert.equal(history[2].oldDeadline?.toISOString(), dates[1].toISOString());

    const finalProject = await prisma.project.findUniqueOrThrow({ where: { id: project.id } });
    assert.equal(finalProject.currentDeadline?.toISOString(), dates[2].toISOString());
  });

  test("rejects an empty or whitespace-only reason without touching the project", async () => {
    const project = await createProject({ currentDeadline: null });

    for (const reason of ["", "   "]) {
      await assert.rejects(
        () => updateProjectDeadline({ projectId: project.id, newDeadline: new Date(), reason }),
        (err: unknown) => err instanceof AppError && err.statusCode === 400
      );
    }

    const unchanged = await prisma.project.findUniqueOrThrow({ where: { id: project.id } });
    assert.equal(unchanged.currentDeadline, null);
    assert.equal(await prisma.deadlineHistory.count(), 0);
  });

  test("404s for a non-existent project and writes no history", async () => {
    await assert.rejects(
      () =>
        updateProjectDeadline({ projectId: 999999, newDeadline: new Date(), reason: "כלשהי" }),
      (err: unknown) => err instanceof AppError && err.statusCode === 404
    );

    assert.equal(await prisma.deadlineHistory.count(), 0);
  });

  // The project update and the history insert happen in one transaction — this doesn't force
  // a mid-transaction failure (that needs mocking Prisma internals), but it does verify the
  // two writes always land in the same consistent state relative to each other, which is
  // what the transaction guarantees in practice.
  test("project.currentDeadline always matches the latest history entry's newDeadline", async () => {
    const project = await createProject({ currentDeadline: null });
    const d1 = new Date("2027-01-01T12:00:00.000Z");
    const d2 = new Date("2027-06-01T12:00:00.000Z");

    await updateProjectDeadline({ projectId: project.id, newDeadline: d1, reason: "א" });
    await updateProjectDeadline({ projectId: project.id, newDeadline: d2, reason: "ב" });

    const finalProject = await prisma.project.findUniqueOrThrow({ where: { id: project.id } });
    // Ordered by id, not changedAt: two updates in the same test can land in the same
    // millisecond, and SQLite's DateTime resolution isn't fine enough to break that tie —
    // autoincrement id is.
    const latestHistory = await prisma.deadlineHistory.findFirstOrThrow({
      where: { projectId: project.id },
      orderBy: { id: "desc" },
    });

    assert.equal(finalProject.currentDeadline?.toISOString(), latestHistory.newDeadline.toISOString());
  });
});
