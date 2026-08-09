export const ENTITY_TYPES = ["Team", "Dept", "Client"] as const;
export type EntityTypeValue = (typeof ENTITY_TYPES)[number];

export const SCHEDULE_TYPES = ["OneTime", "Recurring"] as const;
export type ScheduleTypeValue = (typeof SCHEDULE_TYPES)[number];

// Matches the cases handled by occurrence.service.ts's addInterval — anything else silently
// fell back to WEEKLY spacing there, so it's enforced here instead.
export const RECURRENCE_RULES = ["DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY"] as const;
export type RecurrenceRuleValue = (typeof RECURRENCE_RULES)[number];

// The per-section roles on SectionMembership. Global admin is not one of these — it's the
// isAdmin flag on User, since it isn't scoped to a section.
export const SECTION_ROLES = ["Manager", "Viewer"] as const;
export type SectionRoleValue = (typeof SECTION_ROLES)[number];
