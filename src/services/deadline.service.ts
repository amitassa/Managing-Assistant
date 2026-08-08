import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";

interface UpdateDeadlineInput {
  projectId: number;
  newDeadline: Date;
  reason: string;
}

export async function updateProjectDeadline({
  projectId,
  newDeadline,
  reason,
}: UpdateDeadlineInput) {
  if (!reason || !reason.trim()) {
    throw new AppError("יש לספק סיבה לשינוי הדד-ליין", 400);
  }

  return prisma.$transaction(async (tx) => {
    const project = await tx.project.findUnique({ where: { id: projectId } });

    if (!project) {
      throw new AppError(`פרויקט עם מזהה ${projectId} לא נמצא`, 404);
    }

    const updatedProject = await tx.project.update({
      where: { id: projectId },
      data: { currentDeadline: newDeadline },
    });

    await tx.deadlineHistory.create({
      data: {
        projectId,
        oldDeadline: project.currentDeadline,
        newDeadline,
        reasonForChange: reason,
      },
    });

    return updatedProject;
  });
}
