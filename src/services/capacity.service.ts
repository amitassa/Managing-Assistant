import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";

// Only active (non-ended) Recurring items represent an ongoing weekly load; OneTime items
// don't repeat weekly, and ended series no longer meet, so both are excluded.
function minutesToHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

export async function getEpicWeeklyHours(epicId: number): Promise<number> {
  const items = await prisma.scheduleItem.findMany({
    where: { epicId, scheduleType: "Recurring", isEnded: false },
    select: { durationMinutes: true },
  });

  const totalMinutes = items.reduce((sum, item) => sum + item.durationMinutes, 0);
  return minutesToHours(totalMinutes);
}

export async function getProjectCapacityReport(projectId: number) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { epics: { include: { scheduleItems: true } } },
  });

  if (!project) {
    throw new AppError(`פרויקט עם מזהה ${projectId} לא נמצא`, 404);
  }

  let projectTotalMinutes = 0;
  const epics = project.epics.map((epic) => {
    const epicMinutes = epic.scheduleItems
      .filter((item) => item.scheduleType === "Recurring" && !item.isEnded)
      .reduce((sum, item) => sum + item.durationMinutes, 0);
    projectTotalMinutes += epicMinutes;

    return {
      epicId: epic.id,
      epicName: epic.name,
      weeklyHours: minutesToHours(epicMinutes),
    };
  });

  return {
    projectId,
    projectName: project.name,
    // Summed from raw minutes, not reconstructed from the already-rounded per-epic hours
    // above — otherwise the total can drift from what the underlying data actually sums to.
    totalWeeklyHours: minutesToHours(projectTotalMinutes),
    epics,
  };
}
