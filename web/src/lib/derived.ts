// Client-side selectors mirroring the design handoff's logic block (design_handoff_group_management/).
// Kept here rather than on the server for the same reason api.ts's computeCapacity is
// client-side: every input is already part of the ProjectDetail[]/System[] data the app
// fetches once, so re-deriving on the client avoids a second network round trip. The one
// thing intentionally NOT reproduced from the prototype is occurrence-date generation — real
// occurrence dates come from the already-fetched ScheduleOccurrence rows, never faked here.

import type {
  CurrentUser,
  DeadlineHistoryEntry,
  Epic,
  ProjectDetail,
  RecurrenceRule,
  Section,
  ScheduleItem,
  ScheduleOccurrence,
  Team,
} from "../api";

export const WEEKLY_CAPACITY_HOURS = 40;

// The authorization question the UI actually asks, and it is per-object rather than global:
// the same screen can list rows from a section this user manages next to rows from one they
// only view. The server enforces the same rule independently — this only decides what to
// render.
export function canEditSection(user: CurrentUser, sectionId: number): boolean {
  return user.isAdmin || user.sections.some((s) => s.id === sectionId && s.role === "Manager");
}

export function editableSections(user: CurrentUser, sections: Section[]): Section[] {
  return sections.filter((s) => canEditSection(user, s.id));
}

// A user's single headline role, for display only. Section managers who also view other
// sections are still just "מנהל מדור" — the per-section detail lives in AccountScreen.
export function roleLabel(user: CurrentUser): string {
  if (user.isAdmin) return "מנהל מערכת";
  return user.sections.some((s) => s.role === "Manager") ? "מנהל מדור" : "צופה";
}

export type RangeId = "week" | "two" | "month" | "quarter";

export interface RangeDef {
  id: RangeId;
  label: string;
  weeks: number;
}

export const RANGES: RangeDef[] = [
  { id: "week", label: "השבוע", weeks: 1 },
  { id: "two", label: "שבועיים", weeks: 2 },
  { id: "month", label: "חודש", weeks: 4.33 },
  { id: "quarter", label: "רבעון", weeks: 13 },
];

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  DAILY: "יומי",
  WEEKLY: "שבועי",
  BIWEEKLY: "דו-שבועי",
  MONTHLY: "חודשי",
};

// --- hours ------------------------------------------------------------------

// Recurring only; OneTime and ended series contribute nothing to an ongoing weekly load.
export function weeklyHours(item: ScheduleItem): number {
  if (item.scheduleType !== "Recurring" || item.isEnded) return 0;
  const h = item.durationMinutes / 60;
  switch (item.recurrenceRule) {
    case "BIWEEKLY":
      return h / 2;
    case "MONTHLY":
      return (h * 12) / 52;
    case "DAILY":
      return h * 5;
    default:
      return h; // WEEKLY, or unset
  }
}

export function epicHours(epic: Epic): number {
  return epic.scheduleItems.reduce((sum, item) => sum + weeklyHours(item), 0);
}

export function projectHours(project: ProjectDetail): number {
  return project.epics.reduce((sum, epic) => sum + epicHours(epic), 0);
}

export function roundHours(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatHours(n: number): string {
  return `${roundHours(n)} ש׳`;
}

// --- pending ------------------------------------------------------------------

export function projectPending(project: ProjectDetail): number {
  let n = 0;
  for (const epic of project.epics) {
    for (const item of epic.scheduleItems) {
      if (!item.isInvited && !item.isEnded) n++;
    }
  }
  return n;
}

export interface FlatItem {
  item: ScheduleItem;
  epic: Epic;
  project: ProjectDetail;
}

export function allScheduleItems(projects: ProjectDetail[]): FlatItem[] {
  const out: FlatItem[] = [];
  for (const project of projects) {
    for (const epic of project.epics) {
      for (const item of epic.scheduleItems) out.push({ item, epic, project });
    }
  }
  return out;
}

export function pendingItems(projects: ProjectDetail[]): FlatItem[] {
  return allScheduleItems(projects).filter(({ item }) => !item.isInvited && !item.isEnded);
}

// --- teams ------------------------------------------------------------------

// A project's team membership is expressed via its ProjectEntity rows (entityType "Team"),
// each pointing at a real Team — so a project can belong to more than one, unlike its single
// System. Every schedule item under the project automatically counts toward each of these
// teams; there's no separate per-item assignment.
export function teamsForProject(project: ProjectDetail): Team[] {
  const teams: Team[] = [];
  for (const entity of project.entities) {
    if (entity.entityType === "Team" && entity.team) teams.push(entity.team);
  }
  return teams;
}

export function projectsForTeam(projects: ProjectDetail[], teamId: number): ProjectDetail[] {
  return projects.filter((p) => teamsForProject(p).some((t) => t.id === teamId));
}

// --- deadlines ------------------------------------------------------------------

export type DeadlineKey = "late" | "pushed" | "soon" | "ok" | "none";

export interface DeadlineState {
  key: DeadlineKey;
  label: string;
  note: string;
  tagBg: string;
  tagFg: string;
  color: string;
}

const ACCENT = "var(--color-accent-700)";
const PROBLEM = { tagBg: "var(--color-accent-100)", tagFg: "var(--color-accent-800)", color: ACCENT };
const NEUTRAL_SOON = {
  tagBg: "var(--color-neutral-200)",
  tagFg: "var(--color-neutral-800)",
  color: "var(--color-text)",
};
const NEUTRAL_OK = {
  tagBg: "var(--color-neutral-200)",
  tagFg: "var(--color-neutral-700)",
  color: "var(--color-text)",
};

export function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

// currentDeadline isn't accompanied by a stored "cumulative slip" column, so it's summed
// here from the audit trail: every history entry's (newDeadline - oldDeadline), but only the
// positive moves (a deadline pulled *earlier* doesn't cancel out a prior slip) and only
// entries with a known oldDeadline (the first-ever deadline set has none to compare against).
export function pushedDays(history: DeadlineHistoryEntry[]): number {
  let total = 0;
  for (const entry of history) {
    if (!entry.oldDeadline) continue;
    const delta = daysBetween(new Date(entry.oldDeadline), new Date(entry.newDeadline));
    if (delta > 0) total += delta;
  }
  return total;
}

// Three problem-or-not states, matching the design's "red means a problem, nothing else"
// rule. Boundary is a strict >15 day cumulative slip, matching the handoff's actual logic
// (its README prose says >=15, but the runnable code it ships uses >15).
export function deadlineState(project: ProjectDetail): DeadlineState {
  if (!project.currentDeadline) {
    return { key: "none", label: "אין דד-ליין", note: "טרם נקבע דד-ליין", ...NEUTRAL_OK };
  }

  const daysToDeadline = daysBetween(startOfToday(), new Date(project.currentDeadline));
  const slip = pushedDays(project.deadlineHistory);

  if (daysToDeadline < 0) {
    return { key: "late", label: "עבר", note: `${Math.abs(daysToDeadline)} ימים באיחור`, ...PROBLEM };
  }
  if (slip > 15) {
    return { key: "pushed", label: `נדחה ${slip} ימים`, note: `נדחה ב-${slip} ימים`, ...PROBLEM };
  }
  if (daysToDeadline <= 30) {
    return {
      key: "soon",
      label: `בעוד ${daysToDeadline} ימים`,
      note: `בעוד ${daysToDeadline} ימים`,
      ...NEUTRAL_SOON,
    };
  }
  return { key: "ok", label: `בעוד ${daysToDeadline} ימים`, note: `בעוד ${daysToDeadline} ימים`, ...NEUTRAL_OK };
}

// --- occurrences ------------------------------------------------------------------

export function nextOccurrence(item: ScheduleItem): ScheduleOccurrence | undefined {
  const today = startOfToday();
  return item.occurrences.find((o) => new Date(o.occurrenceDate) >= today);
}

export function isPastOccurrence(occurrenceDate: string): boolean {
  return new Date(occurrenceDate) < startOfToday();
}

// --- formatting ------------------------------------------------------------------

// UTC-anchored per validate.ts's requireDate comment: date-only values are stored at UTC
// noon specifically so formatting with timeZone:"UTC" always renders the intended calendar
// day, regardless of the browser's local timezone.
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("he-IL", { timeZone: "UTC" });
}

export function initial(name: string): string {
  return (name || "").trim().charAt(0);
}

// --- ranked list colors (dashboard breakdown, system "who's loaded" bars) --------------

const RANK_SHADES = [
  "var(--color-neutral-900)",
  "var(--color-neutral-800)",
  "var(--color-neutral-700)",
  "var(--color-neutral-600)",
  "var(--color-neutral-500)",
];

export function rankColor(index: number): string {
  return RANK_SHADES[Math.min(index, RANK_SHADES.length - 1)];
}

export function rankAvatarColors(index: number): { bg: string; fg: string } {
  return index === 0
    ? { bg: "var(--color-neutral-900)", fg: "var(--color-neutral-100)" }
    : { bg: "var(--color-neutral-200)", fg: "var(--color-neutral-800)" };
}

// --- dashboard breakdown ------------------------------------------------------------------

export type BreakdownTab = "project" | "epic" | "person" | "system";

export interface BreakdownRow {
  name: string;
  meta: string;
  hours: number;
}

export function breakdownRows(projects: ProjectDetail[], tab: BreakdownTab, weeks: number): BreakdownRow[] {
  if (tab === "person") return personBreakdown(projects, weeks);

  const map = new Map<string, { name: string; sub: string; hours: number; count: number }>();
  for (const project of projects) {
    for (const epic of project.epics) {
      for (const item of epic.scheduleItems) {
        const h = weeklyHours(item);
        if (!h) continue;
        const name = tab === "epic" ? epic.name : tab === "system" ? project.system.name : project.name;
        const sub = tab === "epic" ? project.name : tab === "system" ? "" : project.system.name;
        const key = tab === "epic" ? `${project.id}|${epic.name}` : name;
        const cur = map.get(key) ?? { name, sub, hours: 0, count: 0 };
        cur.hours += h;
        cur.count += 1;
        map.set(key, cur);
      }
    }
  }
  return [...map.values()].map((v) => ({
    name: v.name,
    hours: v.hours * weeks,
    meta: v.sub ? `${v.sub} · ${v.count} לו״זים` : `${v.count} לו״זים`,
  }));
}

function personBreakdown(projects: ProjectDetail[], weeks: number): BreakdownRow[] {
  const map = new Map<string, { hours: number; count: number; projectNames: Set<string> }>();
  for (const project of projects) {
    for (const epic of project.epics) {
      for (const item of epic.scheduleItems) {
        const h = weeklyHours(item);
        if (!h) continue;
        for (const who of [item.ownerName, item.facilitatorName]) {
          const cur = map.get(who) ?? { hours: 0, count: 0, projectNames: new Set<string>() };
          cur.hours += h;
          cur.count += 1;
          cur.projectNames.add(project.name);
          map.set(who, cur);
        }
      }
    }
  }
  return [...map].map(([name, v]) => ({
    name,
    hours: v.hours * weeks,
    meta: `${v.count} ישיבות · ${v.projectNames.size} פרויקטים`,
  }));
}
