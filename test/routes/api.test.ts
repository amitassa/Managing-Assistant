import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { apiRequest, loginAs, setDefaultCookie, startTestServer, type TestServer } from "../helpers/server";
import {
  createEpic,
  createProject,
  createSection,
  disconnectDb,
  ensureTestAdmin,
  migrateTestDb,
  resetDb,
  TEST_ADMIN,
} from "../helpers/db";

let server: TestServer;
// Every system and team belongs to a section, and resetDb wipes sections, so each test gets a
// fresh one. Shared by all the fixtures below so systems and teams land in the same section —
// which is what the cross-section link rules expect.
let sectionId: number;

before(async () => {
  migrateTestDb();
  server = await startTestServer();
  // These tests are about the resource routes, not about who may call them — so they all run
  // as an admin. Authorization itself is covered in test/routes/authorization.test.ts.
  await ensureTestAdmin();
  setDefaultCookie(await loginAs(server, TEST_ADMIN.username, TEST_ADMIN.password));
});

beforeEach(async () => {
  await resetDb();
  sectionId = (await createSection()).id;
});

after(async () => {
  await server.close();
  await disconnectDb();
});

function assertHebrewJson(contentType: string | null) {
  assert.ok(contentType?.includes("application/json"), `expected JSON, got ${contentType}`);
  assert.ok(contentType?.includes("charset=utf-8"), `expected utf-8 charset, got ${contentType}`);
}

describe("GET /health", () => {
  test("returns 200 with a UTF-8 JSON body", async () => {
    const res = await apiRequest<{ status: string }>(server.url("/health"));
    assert.equal(res.status, 200);
    assertHebrewJson(res.contentType);
    assert.equal(res.body.status, "ok");
  });
});

// Guards the single apiRouter.use(requireAuth) line. Enumerated rather than derived, so a
// route added later without thinking about auth shows up as a gap here.
describe("the session requirement", () => {
  const PROTECTED: [string, string][] = [
    ["GET", "/api/projects"],
    ["GET", "/api/projects/full"],
    ["GET", "/api/projects/1"],
    ["GET", "/api/projects/1/capacity"],
    ["POST", "/api/projects"],
    ["PUT", "/api/projects/1"],
    ["POST", "/api/projects/1/deadline"],
    ["POST", "/api/projects/1/epics"],
    ["DELETE", "/api/epics/1"],
    ["POST", "/api/projects/1/entities"],
    ["DELETE", "/api/entities/1"],
    ["POST", "/api/epics/1/schedule-items"],
    ["PATCH", "/api/schedule-items/1"],
    ["DELETE", "/api/schedule-items/1"],
    ["GET", "/api/systems"],
    ["POST", "/api/systems"],
    ["PATCH", "/api/systems/1"],
    ["GET", "/api/teams"],
    ["POST", "/api/teams"],
    ["PATCH", "/api/teams/1/lead"],
    ["DELETE", "/api/teams/1"],
    ["POST", "/api/teams/1/systems"],
    ["DELETE", "/api/teams/1/systems/1"],
  ];

  for (const [method, path] of PROTECTED) {
    test(`401s on ${method} ${path} without a session`, async () => {
      const res = await apiRequest<{ error: string }>(server.url(path), {
        method,
        // Empty string beats the default admin cookie without supplying a real one.
        headers: { Cookie: "" },
        ...(method === "GET" || method === "DELETE" ? {} : { body: "{}" }),
      });
      assert.equal(res.status, 401, `${method} ${path} should require a session`);
      assert.equal(res.body.error, "נדרשת התחברות");
    });
  }

  test("leaves /health open — it must answer before anyone can log in", async () => {
    const res = await apiRequest<{ status: string }>(server.url("/health"), {
      headers: { Cookie: "" },
    });
    assert.equal(res.status, 200);
  });
});

describe("unmatched /api routes", () => {
  test("404s with a Hebrew error, not Express's default HTML page", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/does-not-exist"));
    assert.equal(res.status, 404);
    assertHebrewJson(res.contentType);
    assert.ok(res.body.error.length > 0);
  });
});

describe("POST /api/projects", () => {
  test("400s when a required field is missing, with a Hebrew message", async () => {
    const system = await createSystem();
    const res = await apiRequest<{ error: string }>(server.url("/api/projects"), {
      method: "POST",
      body: JSON.stringify({ systemId: system.id, name: "פרויקט" /* missing purpose etc. */ }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /[֐-׿]/, "error message should be in Hebrew");
  });

  test("404s for a non-existent systemId rather than a raw FK error", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/projects"), {
      method: "POST",
      body: JSON.stringify(validProjectBody(999999)),
    });
    assert.equal(res.status, 404);
  });

  test("201s and the project is retrievable afterwards", async () => {
    const system = await createSystem();
    const created = await apiRequest<{ id: number }>(server.url("/api/projects"), {
      method: "POST",
      body: JSON.stringify(validProjectBody(system.id)),
    });
    assert.equal(created.status, 201);

    const fetched = await apiRequest(server.url(`/api/projects/${created.body.id}`));
    assert.equal(fetched.status, 200);
  });
});

describe("GET /api/projects", () => {
  test("lists projects newest first, with their system attached", async () => {
    const system = await createSystem();
    const first = await apiRequest<{ id: number }>(server.url("/api/projects"), {
      method: "POST",
      body: JSON.stringify(validProjectBody(system.id)),
    });
    const second = await apiRequest<{ id: number }>(server.url("/api/projects"), {
      method: "POST",
      body: JSON.stringify(validProjectBody(system.id)),
    });

    const res = await apiRequest<{ id: number; system: { name: string } }[]>(
      server.url("/api/projects")
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 2);
    assert.equal(res.body[0].id, second.body.id, "newest project should come first");
    assert.equal(res.body[0].system.name, system.name);
  });

  test("returns an empty array, not an error, when there are no projects", async () => {
    const res = await apiRequest<unknown[]>(server.url("/api/projects"));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });
});

describe("GET /api/projects/:id", () => {
  test("404s for a non-existent project", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/projects/999999"));
    assert.equal(res.status, 404);
    assert.match(res.body.error, /[֐-׿]/);
  });
});

describe("GET /api/projects/full", () => {
  test("returns every project with epics, schedule items, and entities nested", async () => {
    const { project, epic } = await createProjectWithEpic();
    await apiRequest(server.url(`/api/epics/${epic.id}/schedule-items`), {
      method: "POST",
      body: JSON.stringify(validScheduleItemBody("Recurring")),
    });
    await apiRequest(server.url(`/api/projects/${project.id}/entities`), {
      method: "POST",
      body: JSON.stringify({ name: "מחלקה א", roleInProject: "פיתוח", entityType: "Dept" }),
    });

    const res = await apiRequest<
      { id: number; entities: unknown[]; epics: { scheduleItems: { occurrences: unknown[] }[] }[] }[]
    >(server.url("/api/projects/full"));

    assert.equal(res.status, 200);
    const found = res.body.find((p) => p.id === project.id);
    assert.ok(found, "created project missing from /full response");
    assert.equal(found!.entities.length, 1);
    assert.equal(found!.epics[0].scheduleItems.length, 1);
    // Occurrence top-up ran even though this Recurring item was never read through GET /:id.
    assert.equal(found!.epics[0].scheduleItems[0].occurrences.length, 4);
  });

  test("returns an empty array when no projects exist", async () => {
    const res = await apiRequest<unknown[]>(server.url("/api/projects/full"));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });
});

describe("PUT /api/projects/:id", () => {
  test("updates the project's fields", async () => {
    const { project } = await createProjectWithEpic();
    const system = await createSystem();

    const res = await apiRequest<{ name: string; systemId: number }>(
      server.url(`/api/projects/${project.id}`),
      { method: "PUT", body: JSON.stringify({ ...validProjectBody(system.id), name: "שם חדש" }) }
    );

    assert.equal(res.status, 200);
    assert.equal(res.body.name, "שם חדש");
    assert.equal(res.body.systemId, system.id);
  });

  test("404s for a non-existent project", async () => {
    const system = await createSystem();
    const res = await apiRequest(server.url("/api/projects/999999"), {
      method: "PUT",
      body: JSON.stringify(validProjectBody(system.id)),
    });
    assert.equal(res.status, 404);
  });

  test("404s for a non-existent systemId, leaving the project untouched", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest(server.url(`/api/projects/${project.id}`), {
      method: "PUT",
      body: JSON.stringify(validProjectBody(999999)),
    });
    assert.equal(res.status, 404);

    const unchanged = await apiRequest<{ systemId: number }>(server.url(`/api/projects/${project.id}`));
    assert.equal(unchanged.body.systemId, project.systemId);
  });

  test("400s when a required field is missing", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest(server.url(`/api/projects/${project.id}`), {
      method: "PUT",
      body: JSON.stringify({ systemId: project.systemId, name: "רק שם" }),
    });
    assert.equal(res.status, 400);
  });

  // Regression: optionalString maps an empty confluenceUrl to undefined, which Prisma's
  // update silently skips instead of clearing — the link editor's "save empty to remove it"
  // behavior would otherwise leave the old link in place forever.
  test("an empty confluenceUrl clears a previously-set link, not just leaves it untouched", async () => {
    const system = await createSystem();
    const created = await apiRequest<{ id: number }>(server.url("/api/projects"), {
      method: "POST",
      body: JSON.stringify({ ...validProjectBody(system.id), confluenceUrl: "https://example.com/x" }),
    });

    const res = await apiRequest<{ confluenceUrl: string | null }>(server.url(`/api/projects/${created.body.id}`), {
      method: "PUT",
      body: JSON.stringify({ ...validProjectBody(system.id), confluenceUrl: "" }),
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.confluenceUrl, null);
  });
});

describe("nested creates with a missing parent (P2003 -> 404, not 500)", () => {
  test("POST entity under a non-existent project", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/projects/999999/entities"), {
      method: "POST",
      body: JSON.stringify({ name: "x", roleInProject: "y", entityType: "Dept" }),
    });
    assert.equal(res.status, 404);
  });

  test("POST epic under a non-existent project", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/projects/999999/epics"), {
      method: "POST",
      body: JSON.stringify({ name: "ציר" }),
    });
    assert.equal(res.status, 404);
  });

  test("POST schedule item under a non-existent epic", async () => {
    const res = await apiRequest<{ error: string }>(server.url("/api/epics/999999/schedule-items"), {
      method: "POST",
      body: JSON.stringify(validScheduleItemBody("OneTime")),
    });
    assert.equal(res.status, 404);
  });
});

describe("POST /api/projects/:id/entities", () => {
  test("creates a free-text Dept entity attached to the project", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest<{ id: number; projectId: number; entityType: string }>(
      server.url(`/api/projects/${project.id}/entities`),
      { method: "POST", body: JSON.stringify({ name: "מחלקה א", roleInProject: "פיתוח", entityType: "Dept" }) }
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.projectId, project.id);
    assert.equal(res.body.entityType, "Dept");

    const detail = await apiRequest<{ entities: { id: number }[] }>(
      server.url(`/api/projects/${project.id}`)
    );
    assert.ok(detail.body.entities.some((e) => e.id === res.body.id));
  });

  test("rejects an entityType outside Team/Dept/Client", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest(server.url(`/api/projects/${project.id}/entities`), {
      method: "POST",
      body: JSON.stringify({ name: "x", roleInProject: "y", entityType: "Vendor" }),
    });
    assert.equal(res.status, 400);
  });

  test("links a Team entity to a real Team object, not a free-text name", async () => {
    const { project } = await createProjectWithEpic();
    const team = await createTeam("צוות בדיקה");

    const res = await apiRequest<{ entityType: string; teamId: number; team: { name: string } }>(
      server.url(`/api/projects/${project.id}/entities`),
      { method: "POST", body: JSON.stringify({ teamId: team.id, roleInProject: "אחראי", entityType: "Team" }) }
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.teamId, team.id);
    assert.equal(res.body.team.name, "צוות בדיקה");
  });

  test("rejects a Team entity with no teamId", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest(server.url(`/api/projects/${project.id}/entities`), {
      method: "POST",
      body: JSON.stringify({ roleInProject: "אחראי", entityType: "Team" }),
    });
    assert.equal(res.status, 400);
  });

  test("404s with a Hebrew 'team not found' for a non-existent teamId, not a generic project 404", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest<{ error: string }>(server.url(`/api/projects/${project.id}/entities`), {
      method: "POST",
      body: JSON.stringify({ teamId: 999999, roleInProject: "אחראי", entityType: "Team" }),
    });
    assert.equal(res.status, 404);
    assert.match(res.body.error, /צוות/);
  });
});

describe("POST /api/projects/:id/epics", () => {
  test("creates an epic attached to the project", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest<{ id: number; projectId: number }>(
      server.url(`/api/projects/${project.id}/epics`),
      { method: "POST", body: JSON.stringify({ name: "ציר חדש" }) }
    );

    assert.equal(res.status, 201);
    assert.equal(res.body.projectId, project.id);

    const detail = await apiRequest<{ epics: { id: number }[] }>(
      server.url(`/api/projects/${project.id}`)
    );
    assert.ok(detail.body.epics.some((e) => e.id === res.body.id));
  });
});

describe("GET /api/systems", () => {
  test("lists systems alphabetically", async () => {
    await createSystem("מערכת ג");
    await createSystem("מערכת א");
    await createSystem("מערכת ב");

    const res = await apiRequest<{ name: string }[]>(server.url("/api/systems"));
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.map((s) => s.name),
      ["מערכת א", "מערכת ב", "מערכת ג"]
    );
  });

  test("returns an empty array when none exist", async () => {
    const res = await apiRequest<unknown[]>(server.url("/api/systems"));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });
});

describe("DELETE routes on a missing id", () => {
  for (const path of ["/api/entities/999999", "/api/epics/999999", "/api/schedule-items/999999"]) {
    test(`${path} 404s instead of 500ing`, async () => {
      const res = await apiRequest(server.url(path), { method: "DELETE" });
      assert.equal(res.status, 404);
    });
  }
});

describe("POST /api/epics/:id/schedule-items", () => {
  test("rejects an unrecognized recurrenceRule", async () => {
    const { epic } = await createProjectWithEpic();
    const res = await apiRequest<{ error: string }>(server.url(`/api/epics/${epic.id}/schedule-items`), {
      method: "POST",
      body: JSON.stringify({ ...validScheduleItemBody("Recurring"), recurrenceRule: "bogus" }),
    });
    assert.equal(res.status, 400);
  });

  test("accepts a valid recurrenceRule and auto-generates occurrences", async () => {
    const { epic } = await createProjectWithEpic();
    const res = await apiRequest<{ occurrences: unknown[] }>(
      server.url(`/api/epics/${epic.id}/schedule-items`),
      { method: "POST", body: JSON.stringify(validScheduleItemBody("Recurring")) }
    );
    assert.equal(res.status, 201);
    assert.equal(res.body.occurrences.length, 4);
  });

  test("a OneTime item needs no recurrenceRule and gets no occurrences", async () => {
    const { epic } = await createProjectWithEpic();
    const res = await apiRequest<{ occurrences: unknown[] }>(
      server.url(`/api/epics/${epic.id}/schedule-items`),
      { method: "POST", body: JSON.stringify(validScheduleItemBody("OneTime")) }
    );
    assert.equal(res.status, 201);
    assert.equal(res.body.occurrences.length, 0);
  });
});

describe("PATCH /api/schedule-items/:id", () => {
  test('rejects the string "false" instead of coercing it to true', async () => {
    const { epic } = await createProjectWithEpic();
    const created = await apiRequest<{ id: number }>(server.url(`/api/epics/${epic.id}/schedule-items`), {
      method: "POST",
      body: JSON.stringify(validScheduleItemBody("Recurring")),
    });

    const res = await apiRequest<{ error: string }>(server.url(`/api/schedule-items/${created.body.id}`), {
      method: "PATCH",
      body: JSON.stringify({ isEnded: "false" }),
    });
    assert.equal(res.status, 400);
  });

  test("ending a series cancels its upcoming occurrences but keeps it visible", async () => {
    const { epic } = await createProjectWithEpic();
    const created = await apiRequest<{ id: number; occurrences: unknown[] }>(
      server.url(`/api/epics/${epic.id}/schedule-items`),
      { method: "POST", body: JSON.stringify(validScheduleItemBody("Recurring")) }
    );
    assert.equal(created.body.occurrences.length, 4);

    const ended = await apiRequest<{ isEnded: boolean; occurrences: unknown[] }>(
      server.url(`/api/schedule-items/${created.body.id}`),
      { method: "PATCH", body: JSON.stringify({ isEnded: true }) }
    );
    assert.equal(ended.status, 200);
    assert.equal(ended.body.isEnded, true);
    assert.equal(ended.body.occurrences.length, 0);
  });

  test("404s for a non-existent schedule item", async () => {
    const res = await apiRequest(server.url("/api/schedule-items/999999"), {
      method: "PATCH",
      body: JSON.stringify({ isInvited: true }),
    });
    assert.equal(res.status, 404);
  });
});

describe("POST /api/projects/:id/deadline", () => {
  test("rejects an empty reason", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest<{ error: string }>(server.url(`/api/projects/${project.id}/deadline`), {
      method: "POST",
      body: JSON.stringify({ newDeadline: "2027-01-01", reason: "" }),
    });
    assert.equal(res.status, 400);
  });

  test("updates the deadline and is reflected in the project's history", async () => {
    const { project } = await createProjectWithEpic();
    const res = await apiRequest<{ currentDeadline: string }>(
      server.url(`/api/projects/${project.id}/deadline`),
      { method: "POST", body: JSON.stringify({ newDeadline: "2027-06-15", reason: "עדכון תכנון" }) }
    );
    assert.equal(res.status, 200);

    const detail = await apiRequest<{ deadlineHistory: { reasonForChange: string }[] }>(
      server.url(`/api/projects/${project.id}`)
    );
    assert.equal(detail.body.deadlineHistory.length, 1);
    assert.equal(detail.body.deadlineHistory[0].reasonForChange, "עדכון תכנון");
  });
});

describe("POST /api/systems", () => {
  test("rejects a duplicate name with a Hebrew 400, not a raw constraint error", async () => {
    await createSystem("מערכת כפולה");
    const res = await apiRequest<{ error: string }>(server.url("/api/systems"), {
      method: "POST",
      body: JSON.stringify({ name: "מערכת כפולה" }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /[֐-׿]/);
  });
});

describe("PATCH /api/systems/:id", () => {
  test("renames the system", async () => {
    const system = await createSystem("שם ישן");
    const res = await apiRequest<{ id: number; name: string }>(server.url(`/api/systems/${system.id}`), {
      method: "PATCH",
      body: JSON.stringify({ name: "שם חדש" }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.name, "שם חדש");

    const list = await apiRequest<{ name: string }[]>(server.url("/api/systems"));
    assert.ok(list.body.some((s) => s.name === "שם חדש"));
  });

  test("404s for a non-existent system", async () => {
    const res = await apiRequest(server.url("/api/systems/999999"), {
      method: "PATCH",
      body: JSON.stringify({ name: "שם כלשהו" }),
    });
    assert.equal(res.status, 404);
  });

  test("rejects a rename to a name already used by another system", async () => {
    await createSystem("קיימת כבר");
    const system = await createSystem("להחליף");
    const res = await apiRequest<{ error: string }>(server.url(`/api/systems/${system.id}`), {
      method: "PATCH",
      body: JSON.stringify({ name: "קיימת כבר" }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /[֐-׿]/);
  });
});

describe("GET /api/teams", () => {
  test("lists teams alphabetically", async () => {
    await createTeam("צוות ג");
    await createTeam("צוות א");
    await createTeam("צוות ב");

    const res = await apiRequest<{ name: string }[]>(server.url("/api/teams"));
    assert.equal(res.status, 200);
    assert.deepEqual(
      res.body.map((t) => t.name),
      ["צוות א", "צוות ב", "צוות ג"]
    );
  });

  test("returns an empty array when none exist", async () => {
    const res = await apiRequest<unknown[]>(server.url("/api/teams"));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, []);
  });
});

describe("POST /api/teams", () => {
  test("rejects a duplicate name with a Hebrew 400, not a raw constraint error", async () => {
    await createTeam("צוות כפול");
    const res = await apiRequest<{ error: string }>(server.url("/api/teams"), {
      method: "POST",
      body: JSON.stringify({ name: "צוות כפול" }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /[֐-׿]/);
  });
});

describe("PATCH /api/teams/:id/lead", () => {
  test("sets the team lead", async () => {
    const team = await createTeam();
    const res = await apiRequest<{ leadName: string | null }>(server.url(`/api/teams/${team.id}/lead`), {
      method: "PATCH",
      body: JSON.stringify({ leadName: "דנה כהן" }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.leadName, "דנה כהן");
  });

  test("clears the team lead when given an empty string", async () => {
    const team = await createTeam();
    await apiRequest(server.url(`/api/teams/${team.id}/lead`), {
      method: "PATCH",
      body: JSON.stringify({ leadName: "דנה כהן" }),
    });

    const res = await apiRequest<{ leadName: string | null }>(server.url(`/api/teams/${team.id}/lead`), {
      method: "PATCH",
      body: JSON.stringify({ leadName: "" }),
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.leadName, null);
  });

  test("404s for a non-existent team", async () => {
    const res = await apiRequest(server.url("/api/teams/999999/lead"), {
      method: "PATCH",
      body: JSON.stringify({ leadName: "דנה כהן" }),
    });
    assert.equal(res.status, 404);
  });
});

describe("DELETE /api/teams/:id", () => {
  test("404s for a non-existent team", async () => {
    const res = await apiRequest(server.url("/api/teams/999999"), { method: "DELETE" });
    assert.equal(res.status, 404);
  });

  test("removes the team and cascades to its ProjectEntity links", async () => {
    const { project } = await createProjectWithEpic();
    const team = await createTeam();
    const entity = await apiRequest<{ id: number }>(server.url(`/api/projects/${project.id}/entities`), {
      method: "POST",
      body: JSON.stringify({ teamId: team.id, roleInProject: "אחראי", entityType: "Team" }),
    });

    const res = await apiRequest(server.url(`/api/teams/${team.id}`), { method: "DELETE" });
    assert.equal(res.status, 204);

    const detail = await apiRequest<{ entities: { id: number }[] }>(server.url(`/api/projects/${project.id}`));
    assert.ok(
      !detail.body.entities.some((e) => e.id === entity.body.id),
      "deleting the team should also remove its ProjectEntity link, not just the Team row"
    );
  });
});

describe("POST /api/teams/:id/systems", () => {
  test("links a team to a system it's responsible for", async () => {
    const team = await createTeam();
    const system = await createSystem();

    const res = await apiRequest<{ systems: { id: number; name: string }[] }>(
      server.url(`/api/teams/${team.id}/systems`),
      { method: "POST", body: JSON.stringify({ systemId: system.id }) }
    );

    assert.equal(res.status, 201);
    assert.ok(res.body.systems.some((s) => s.id === system.id));

    const list = await apiRequest<{ id: number; systems: { id: number }[] }[]>(server.url("/api/teams"));
    const found = list.body.find((t) => t.id === team.id);
    assert.ok(found!.systems.some((s) => s.id === system.id), "GET /api/teams should include linked systems");
  });

  test("404s for a non-existent team", async () => {
    const system = await createSystem();
    const res = await apiRequest(server.url("/api/teams/999999/systems"), {
      method: "POST",
      body: JSON.stringify({ systemId: system.id }),
    });
    assert.equal(res.status, 404);
  });

  test("404s for a non-existent system", async () => {
    const team = await createTeam();
    const res = await apiRequest(server.url(`/api/teams/${team.id}/systems`), {
      method: "POST",
      body: JSON.stringify({ systemId: 999999 }),
    });
    assert.equal(res.status, 404);
  });

  test("rejects linking the same system twice, not a raw constraint error", async () => {
    const team = await createTeam();
    const system = await createSystem();
    await apiRequest(server.url(`/api/teams/${team.id}/systems`), {
      method: "POST",
      body: JSON.stringify({ systemId: system.id }),
    });

    const res = await apiRequest<{ error: string }>(server.url(`/api/teams/${team.id}/systems`), {
      method: "POST",
      body: JSON.stringify({ systemId: system.id }),
    });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /[֐-׿]/);
  });
});

describe("DELETE /api/teams/:id/systems/:systemId", () => {
  test("unlinks a system from a team", async () => {
    const team = await createTeam();
    const system = await createSystem();
    await apiRequest(server.url(`/api/teams/${team.id}/systems`), {
      method: "POST",
      body: JSON.stringify({ systemId: system.id }),
    });

    const res = await apiRequest<{ systems: { id: number }[] }>(
      server.url(`/api/teams/${team.id}/systems/${system.id}`),
      { method: "DELETE" }
    );

    assert.equal(res.status, 200);
    assert.ok(!res.body.systems.some((s) => s.id === system.id));
  });

  test("404s for a non-existent team", async () => {
    const res = await apiRequest(server.url("/api/teams/999999/systems/1"), { method: "DELETE" });
    assert.equal(res.status, 404);
  });

  test("is a no-op (not an error) when the system wasn't linked in the first place", async () => {
    const team = await createTeam();
    const res = await apiRequest(server.url(`/api/teams/${team.id}/systems/999999`), { method: "DELETE" });
    assert.equal(res.status, 200);
  });
});

describe("GET /api/projects/:id/capacity", () => {
  test("reflects durations from the project's active recurring items", async () => {
    const { epic } = await createProjectWithEpic();
    await apiRequest(server.url(`/api/epics/${epic.id}/schedule-items`), {
      method: "POST",
      body: JSON.stringify({ ...validScheduleItemBody("Recurring"), durationMinutes: 30 }),
    });

    const res = await apiRequest<{ totalWeeklyHours: number }>(
      server.url(`/api/projects/${epic.projectId}/capacity`)
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.totalWeeklyHours, 0.5);
  });
});

// --- fixtures -------------------------------------------------------------

async function createSystem(name = `מערכת ${Math.random().toString(36).slice(2, 8)}`) {
  const res = await apiRequest<{ id: number; name: string }>(server.url("/api/systems"), {
    method: "POST",
    body: JSON.stringify({ name, sectionId }),
  });
  assert.equal(res.status, 201, `fixture setup failed: ${JSON.stringify(res.body)}`);
  return res.body;
}

async function createTeam(name = `צוות ${Math.random().toString(36).slice(2, 8)}`) {
  const res = await apiRequest<{ id: number; name: string }>(server.url("/api/teams"), {
    method: "POST",
    body: JSON.stringify({ name, sectionId }),
  });
  assert.equal(res.status, 201, `fixture setup failed: ${JSON.stringify(res.body)}`);
  return res.body;
}

function validProjectBody(systemId: number) {
  return {
    systemId,
    name: "פרויקט בדיקה",
    purpose: "מטרה",
    output: "תפוקה",
    measurableKPIs: "יעדים",
    managerName: "מנהל",
    seniorSponsorName: "בכיר",
    leadTeamLeaderName: "ראש צוות",
  };
}

function validScheduleItemBody(scheduleType: "OneTime" | "Recurring") {
  return {
    title: "כותרת",
    purpose: "מטרה",
    ownerName: "בראשות",
    facilitatorName: "מוביל דיון",
    scheduleType,
    durationMinutes: 30,
    ...(scheduleType === "Recurring" ? { recurrenceRule: "WEEKLY" } : {}),
  };
}

// Goes through the DB helpers directly (not the API) purely for setup speed/brevity — the
// routes under test are the ones exercised in each `test()` body, not these fixtures.
async function createProjectWithEpic() {
  const project = await createProject({ sectionId });
  const epic = await createEpic(project.id);
  return { project, epic };
}
