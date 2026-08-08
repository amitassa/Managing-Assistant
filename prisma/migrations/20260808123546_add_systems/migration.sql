/*
  Warnings:

  - Added the required column `systemId` to the `Project` table without a default value. This is not possible if the table is not empty.

*/
-- CreateTable
CREATE TABLE "System" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Project" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "systemId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "output" TEXT NOT NULL,
    "measurableKPIs" TEXT NOT NULL,
    "confluenceUrl" TEXT,
    "currentDeadline" DATETIME,
    "managerName" TEXT NOT NULL,
    "seniorSponsorName" TEXT NOT NULL,
    "leadTeamLeaderName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Project_systemId_fkey" FOREIGN KEY ("systemId") REFERENCES "System" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Project" ("confluenceUrl", "createdAt", "currentDeadline", "id", "leadTeamLeaderName", "managerName", "measurableKPIs", "name", "output", "purpose", "seniorSponsorName", "updatedAt") SELECT "confluenceUrl", "createdAt", "currentDeadline", "id", "leadTeamLeaderName", "managerName", "measurableKPIs", "name", "output", "purpose", "seniorSponsorName", "updatedAt" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "System_name_key" ON "System"("name");
