import type { Request } from "express";
import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { getAuth, type AuthContext } from "../middleware/auth";

export type ResourceKind = "system" | "team" | "project" | "epic" | "scheduleItem" | "entity";
export interface ResourceRef {
  kind: ResourceKind;
  id: number;
}

// Which sections the caller may read. `null` means "no filter" (admin) rather than "none" —
// callers must distinguish it from `[]`, which is a viewer with no grants yet and correctly
// sees nothing.
export function visibleSectionIds(auth: AuthContext): number[] | null {
  return auth.isAdmin ? null : [...auth.roles.keys()];
}

// Resolvers. Each is a single SELECT with an EXISTS subquery rather than a downward nested
// `select`: on Prisma 5 the default relationLoadStrategy is "query", so walking
// ScheduleItem -> Epic -> Project -> System as nested to-one selects costs four sequential
// round trips, while filtering System by a nested `some` compiles to one statement.
//
// Everything below System reaches its section through Project.systemId, which is required —
// so no section id has to be denormalised onto Project, Epic or ScheduleItem (and must not be:
// PUT /api/projects/:id can change systemId, so copies would drift).
async function resolveSectionId(ref: ResourceRef): Promise<number | null> {
  const bySystemFilter = async (where: object): Promise<number | null> => {
    const system = await prisma.system.findFirst({ where, select: { sectionId: true } });
    return system?.sectionId ?? null;
  };

  switch (ref.kind) {
    case "system": {
      const row = await prisma.system.findUnique({
        where: { id: ref.id },
        select: { sectionId: true },
      });
      return row?.sectionId ?? null;
    }
    case "team": {
      const row = await prisma.team.findUnique({
        where: { id: ref.id },
        select: { sectionId: true },
      });
      return row?.sectionId ?? null;
    }
    case "project":
      return bySystemFilter({ projects: { some: { id: ref.id } } });
    case "epic":
      return bySystemFilter({ projects: { some: { epics: { some: { id: ref.id } } } } });
    case "scheduleItem":
      return bySystemFilter({
        projects: { some: { epics: { some: { scheduleItems: { some: { id: ref.id } } } } } },
      });
    case "entity":
      return bySystemFilter({ projects: { some: { entities: { some: { id: ref.id } } } } });
  }
}

async function check(
  req: Request,
  ref: ResourceRef,
  notFoundMessage: string,
  needEdit: boolean
): Promise<void> {
  const auth = getAuth(req);
  if (auth.isAdmin) return;

  const sectionId = await resolveSectionId(ref);
  // A resource that doesn't exist is a 404 carrying the route's own Hebrew message — not a
  // 403 — so the existing not-found contract is unchanged for authorized callers.
  if (sectionId === null) throw new AppError(notFoundMessage, 404);

  const role = auth.roles.get(sectionId);
  // A resource in someone else's section answers 403, not a masked 404. That does confirm the
  // id exists, which is an accepted trade: on an internal tool where every section belongs to
  // a named colleague, "you don't have permission" beats a "not found" that is a lie.
  if (!role) throw new AppError("אין לך הרשאה לצפות בנתונים של מדור זה", 403);
  if (needEdit && role !== "Manager") throw new AppError("אין לך הרשאת עריכה במדור זה", 403);
}

export function requireSectionView(
  req: Request,
  ref: ResourceRef,
  notFoundMessage: string
): Promise<void> {
  return check(req, ref, notFoundMessage, false);
}

export function requireSectionEdit(
  req: Request,
  ref: ResourceRef,
  notFoundMessage: string
): Promise<void> {
  return check(req, ref, notFoundMessage, true);
}

// For routes that already hold a section id and need no resolution — creating a system or a
// team in a section, or managing its members. Synchronous: a Map lookup, no query.
export function requireSectionEditById(req: Request, sectionId: number): void {
  const auth = getAuth(req);
  if (auth.isAdmin) return;

  const role = auth.roles.get(sectionId);
  if (!role) throw new AppError("אין לך הרשאה לצפות בנתונים של מדור זה", 403);
  if (role !== "Manager") throw new AppError("אין לך הרשאת עריכה במדור זה", 403);
}
