-- CreateIndex
CREATE UNIQUE INDEX "ScheduleOccurrence_scheduleItemId_occurrenceDate_key" ON "ScheduleOccurrence"("scheduleItemId", "occurrenceDate");
