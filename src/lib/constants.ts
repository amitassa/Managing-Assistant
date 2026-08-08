export const ENTITY_TYPES = ["Team", "Dept", "Client"] as const;
export type EntityTypeValue = (typeof ENTITY_TYPES)[number];

export const SCHEDULE_TYPES = ["OneTime", "Recurring"] as const;
export type ScheduleTypeValue = (typeof SCHEDULE_TYPES)[number];
