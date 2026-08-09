import { Router } from "express";
import { authRouter } from "./auth.routes";
import { projectsRouter } from "./projects.routes";
import { projectEntitiesRouter, entitiesRouter } from "./entities.routes";
import { projectEpicsRouter, epicsRouter } from "./epics.routes";
import { epicScheduleItemsRouter, scheduleItemsRouter } from "./scheduleItems.routes";
import { systemsRouter } from "./systems.routes";
import { teamsRouter } from "./teams.routes";

export const apiRouter = Router();

// Public: login and logout must be reachable without a session. Everything mounted after this
// will sit behind a router-wide requireAuth.
apiRouter.use("/auth", authRouter);

apiRouter.use("/projects/:projectId/entities", projectEntitiesRouter);
apiRouter.use("/projects/:projectId/epics", projectEpicsRouter);
apiRouter.use("/epics/:epicId/schedule-items", epicScheduleItemsRouter);

apiRouter.use("/projects", projectsRouter);
apiRouter.use("/epics", epicsRouter);
apiRouter.use("/entities", entitiesRouter);
apiRouter.use("/schedule-items", scheduleItemsRouter);
apiRouter.use("/systems", systemsRouter);
apiRouter.use("/teams", teamsRouter);
