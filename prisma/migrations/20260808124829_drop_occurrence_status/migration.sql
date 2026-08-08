/*
  Warnings:

  - You are about to drop the column `isInvited` on the `ScheduleOccurrence` table. All the data in the column will be lost.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ScheduleOccurrence" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "scheduleItemId" INTEGER NOT NULL,
    "occurrenceDate" DATETIME NOT NULL,
    CONSTRAINT "ScheduleOccurrence_scheduleItemId_fkey" FOREIGN KEY ("scheduleItemId") REFERENCES "ScheduleItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ScheduleOccurrence" ("id", "occurrenceDate", "scheduleItemId") SELECT "id", "occurrenceDate", "scheduleItemId" FROM "ScheduleOccurrence";
DROP TABLE "ScheduleOccurrence";
ALTER TABLE "new_ScheduleOccurrence" RENAME TO "ScheduleOccurrence";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
