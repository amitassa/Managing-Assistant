/*
  HAND-EDITED — do not regenerate.

  Prisma's generated SQL for a new required FK omits the column from the RedefineTables
  backfill (`INSERT INTO "new_System" ("id","name") SELECT ...`), which fails with a NOT NULL
  violation on any non-empty table. The same bug is latent in
  20260808123546_add_systems/migration.sql; it only passed because that table was empty.

  Two edits below: a default Section is inserted before the backfill, and both backfill
  statements select it as a literal. `SELECT ..., 1 FROM "System"` is a harmless no-op on an
  empty table, so a fresh clone migrates identically.

  `runMigrations()` in src/lib/dbBootstrap.ts replays this file verbatim via
  `prisma migrate deploy` — the hand edit IS the production path, not a local convenience.
*/
-- CreateTable
CREATE TABLE "Section" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- Backfill target for the pre-existing systems and teams (see the header note). Conditional:
-- on a fresh database there is nothing to home, so no default section is created and
-- prisma/seed.ts is free to create its own without colliding on the unique name.
INSERT INTO "Section" ("id", "name")
SELECT 1, 'מדור ברירת מחדל'
WHERE EXISTS (SELECT 1 FROM "System") OR EXISTS (SELECT 1 FROM "Team");

-- CreateTable
CREATE TABLE "User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "SectionMembership" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "sectionId" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    CONSTRAINT "SectionMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SectionMembership_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_System" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "sectionId" INTEGER NOT NULL,
    CONSTRAINT "System_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_System" ("id", "name", "sectionId") SELECT "id", "name", 1 FROM "System";
DROP TABLE "System";
ALTER TABLE "new_System" RENAME TO "System";
CREATE UNIQUE INDEX "System_name_key" ON "System"("name");
CREATE TABLE "new_Team" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "leadName" TEXT,
    "sectionId" INTEGER NOT NULL,
    CONSTRAINT "Team_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Team" ("id", "leadName", "name", "sectionId") SELECT "id", "leadName", "name", 1 FROM "Team";
DROP TABLE "Team";
ALTER TABLE "new_Team" RENAME TO "Team";
CREATE UNIQUE INDEX "Team_name_key" ON "Team"("name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Section_name_key" ON "Section"("name");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "SectionMembership_userId_sectionId_key" ON "SectionMembership"("userId", "sectionId");
