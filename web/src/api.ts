export type EntityType = "Team" | "Dept" | "Client";
export type ScheduleType = "OneTime" | "Recurring";
export type RecurrenceRule = "DAILY" | "WEEKLY" | "BIWEEKLY" | "MONTHLY";

export interface System {
  id: number;
  name: string;
}

export interface Team {
  id: number;
  name: string;
  leadName: string | null;
  // Systems this team is responsible for — purely informational, doesn't affect its
  // hours/pending/projects rollup (that's still driven only by ProjectEntity links).
  systems: System[];
}

export interface Project {
  id: number;
  systemId: number;
  system?: System;
  name: string;
  purpose: string;
  output: string;
  measurableKPIs: string;
  confluenceUrl: string | null;
  currentDeadline: string | null;
  managerName: string;
  seniorSponsorName: string;
  leadTeamLeaderName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectEntity {
  id: number;
  projectId: number;
  // Free text for Dept/Client. Null for Team rows — those get their identity from `team`
  // instead, so a team's name is never duplicated between here and the Team object.
  name: string | null;
  roleInProject: string;
  entityType: EntityType;
  teamId: number | null;
  team: Team | null;
}

export interface ScheduleOccurrence {
  id: number;
  scheduleItemId: number;
  occurrenceDate: string;
}

export interface ScheduleItem {
  id: number;
  epicId: number;
  title: string;
  purpose: string;
  ownerName: string;
  facilitatorName: string;
  scheduleType: ScheduleType;
  durationMinutes: number;
  recurrenceRule: RecurrenceRule | null;
  isInvited: boolean;
  isEnded: boolean;
  occurrences: ScheduleOccurrence[];
}

export interface Epic {
  id: number;
  projectId: number;
  name: string;
  description: string | null;
  scheduleItems: ScheduleItem[];
}

export interface DeadlineHistoryEntry {
  id: number;
  projectId: number;
  oldDeadline: string | null;
  newDeadline: string;
  reasonForChange: string;
  changedAt: string;
}

export interface ProjectDetail extends Project {
  system: System;
  entities: ProjectEntity[];
  epics: Epic[];
  deadlineHistory: DeadlineHistoryEntry[];
}

export interface CapacityReport {
  projectId: number;
  projectName: string;
  totalWeeklyHours: number;
  epics: { epicId: number; epicName: string; weeklyHours: number }[];
}

function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

// Mirrors capacity.service.ts's getProjectCapacityReport exactly, computed from a
// ProjectDetail response that's already been fetched — avoids a second network round trip
// for data that's a pure function of what GET /api/projects/:id already returned.
export function computeCapacity(project: ProjectDetail): CapacityReport {
  let totalMinutes = 0;
  const epics = project.epics.map((epic) => {
    const epicMinutes = epic.scheduleItems
      .filter((item) => item.scheduleType === "Recurring" && !item.isEnded)
      .reduce((sum, item) => sum + item.durationMinutes, 0);
    totalMinutes += epicMinutes;
    return { epicId: epic.id, epicName: epic.name, weeklyHours: minutesToHours(epicMinutes) };
  });

  return {
    projectId: project.id,
    projectName: project.name,
    totalWeeklyHours: minutesToHours(totalMinutes),
    epics,
  };
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options?.headers ?? {}) },
  });

  if (!res.ok) {
    let message = "שגיאה לא צפויה";
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      // response had no JSON body
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
}

export const api = {
  listSystems: () => request<System[]>("/api/systems"),
  createSystem: (name: string) =>
    request<System>("/api/systems", { method: "POST", body: JSON.stringify({ name }) }),
  renameSystem: (id: number, name: string) =>
    request<System>(`/api/systems/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }),

  listTeams: () => request<Team[]>("/api/teams"),
  createTeam: (name: string) =>
    request<Team>("/api/teams", { method: "POST", body: JSON.stringify({ name }) }),
  deleteTeam: (id: number) => request<void>(`/api/teams/${id}`, { method: "DELETE" }),
  updateTeamLead: (id: number, leadName: string) =>
    request<Team>(`/api/teams/${id}/lead`, { method: "PATCH", body: JSON.stringify({ leadName }) }),
  addTeamSystem: (teamId: number, systemId: number) =>
    request<Team>(`/api/teams/${teamId}/systems`, { method: "POST", body: JSON.stringify({ systemId }) }),
  removeTeamSystem: (teamId: number, systemId: number) =>
    request<Team>(`/api/teams/${teamId}/systems/${systemId}`, { method: "DELETE" }),

  listProjects: () => request<Project[]>("/api/projects"),
  // Every project with its full nested epics/scheduleItems/entities — used by screens that
  // aggregate across all projects at once (dashboard, systems, invite), as opposed to
  // getProject below which is scoped to one project.
  listProjectsFull: () => request<ProjectDetail[]>("/api/projects/full"),
  getProject: (id: number) => request<ProjectDetail>(`/api/projects/${id}`),
  createProject: (
    data: Omit<Project, "id" | "system" | "currentDeadline" | "createdAt" | "updatedAt">
  ) => request<Project>("/api/projects", { method: "POST", body: JSON.stringify(data) }),
  updateProject: (
    id: number,
    data: Omit<Project, "id" | "system" | "currentDeadline" | "createdAt" | "updatedAt">
  ) => request<Project>(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify(data) }),
  updateDeadline: (id: number, data: { newDeadline: string; reason: string }) =>
    request<Project>(`/api/projects/${id}/deadline`, { method: "POST", body: JSON.stringify(data) }),
  getCapacity: (id: number) => request<CapacityReport>(`/api/projects/${id}/capacity`),

  // Team rows are identified by teamId (an existing Team, picked from a list); Dept/Client
  // rows are identified by a free-text name — never both on the same request.
  addEntity: (
    projectId: number,
    data: { roleInProject: string; entityType: EntityType } & ({ name: string } | { teamId: number })
  ) =>
    request<ProjectEntity>(`/api/projects/${projectId}/entities`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteEntity: (id: number) => request<void>(`/api/entities/${id}`, { method: "DELETE" }),

  addEpic: (projectId: number, data: { name: string; description?: string }) =>
    request<Epic>(`/api/projects/${projectId}/epics`, { method: "POST", body: JSON.stringify(data) }),
  deleteEpic: (id: number) => request<void>(`/api/epics/${id}`, { method: "DELETE" }),

  addScheduleItem: (
    epicId: number,
    data: Omit<ScheduleItem, "id" | "epicId" | "occurrences" | "isEnded">
  ) =>
    request<ScheduleItem>(`/api/epics/${epicId}/schedule-items`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  setScheduleItemInvited: (id: number, isInvited: boolean) =>
    request<ScheduleItem>(`/api/schedule-items/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ isInvited }),
    }),
  setScheduleItemEnded: (id: number, isEnded: boolean) =>
    request<ScheduleItem>(`/api/schedule-items/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ isEnded }),
    }),
  deleteScheduleItem: (id: number) =>
    request<void>(`/api/schedule-items/${id}`, { method: "DELETE" }),
};
