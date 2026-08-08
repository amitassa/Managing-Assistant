-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ScheduleItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "epicId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "ownerName" TEXT NOT NULL,
    "facilitatorName" TEXT NOT NULL,
    "scheduleType" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "recurrenceRule" TEXT,
    "isInvited" BOOLEAN NOT NULL DEFAULT false,
    "isEnded" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "ScheduleItem_epicId_fkey" FOREIGN KEY ("epicId") REFERENCES "Epic" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ScheduleItem" ("durationMinutes", "epicId", "facilitatorName", "id", "isInvited", "ownerName", "purpose", "recurrenceRule", "scheduleType", "title") SELECT "durationMinutes", "epicId", "facilitatorName", "id", "isInvited", "ownerName", "purpose", "recurrenceRule", "scheduleType", "title" FROM "ScheduleItem";
DROP TABLE "ScheduleItem";
ALTER TABLE "new_ScheduleItem" RENAME TO "ScheduleItem";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
