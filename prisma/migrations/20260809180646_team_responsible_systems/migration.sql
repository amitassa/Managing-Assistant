-- CreateTable
CREATE TABLE "_SystemToTeam" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,
    CONSTRAINT "_SystemToTeam_A_fkey" FOREIGN KEY ("A") REFERENCES "System" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_SystemToTeam_B_fkey" FOREIGN KEY ("B") REFERENCES "Team" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "_SystemToTeam_AB_unique" ON "_SystemToTeam"("A", "B");

-- CreateIndex
CREATE INDEX "_SystemToTeam_B_index" ON "_SystemToTeam"("B");
