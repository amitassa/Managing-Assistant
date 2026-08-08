import type {
  Epic,
  EntityType,
  ProjectDetail,
  ProjectEntity,
  ScheduleItem,
  ScheduleType,
} from "../src/api";

let nextId = 1;
function id(): number {
  return nextId++;
}

export function makeScheduleItem(overrides: Partial<ScheduleItem> = {}): ScheduleItem {
  return {
    id: id(),
    epicId: 0,
    title: "לו\"ז בדיקה",
    purpose: "מטרה",
    ownerName: "בראשות",
    facilitatorName: "מוביל דיון",
    scheduleType: "Recurring" as ScheduleType,
    durationMinutes: 30,
    recurrenceRule: "WEEKLY",
    isInvited: false,
    isEnded: false,
    occurrences: [],
    ...overrides,
  };
}

export function makeEpic(overrides: Partial<Epic> = {}): Epic {
  return {
    id: id(),
    projectId: 0,
    name: "ציר בדיקה",
    description: null,
    scheduleItems: [],
    ...overrides,
  };
}

export function makeEntity(overrides: Partial<ProjectEntity> = {}): ProjectEntity {
  return {
    id: id(),
    projectId: 0,
    name: "גורם בדיקה",
    roleInProject: "תפקיד",
    entityType: "Team" as EntityType,
    ...overrides,
  };
}

export function makeProjectDetail(overrides: Partial<ProjectDetail> = {}): ProjectDetail {
  return {
    id: id(),
    systemId: 1,
    system: { id: 1, name: "מערכת בדיקה" },
    name: "פרויקט בדיקה",
    purpose: "מטרה",
    output: "תפוקה",
    measurableKPIs: "יעדים",
    confluenceUrl: null,
    currentDeadline: null,
    managerName: "מנהל",
    seniorSponsorName: "בכיר",
    leadTeamLeaderName: "ראש צוות",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    entities: [],
    epics: [],
    deadlineHistory: [],
    ...overrides,
  };
}
