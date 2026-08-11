import { Router } from "express";
import { authRouter } from "./auth.routes";
import { requireAuth } from "../middleware/auth";
import { projectsRouter } from "./projects.routes";
import { projectEntitiesRouter, entitiesRouter } from "./entities.routes";
import { projectEpicsRouter, epicsRouter } from "./epics.routes";
import { epicScheduleItemsRouter, scheduleItemsRouter } from "./scheduleItems.routes";
import { systemsRouter } from "./systems.routes";
import { teamsRouter } from "./teams.routes";
import { sectionsRouter } from "./sections.routes";
import { usersRouter } from "./users.routes";
import { adminRouter } from "./admin.routes";

export const apiRouter = Router();

// Public: login and logout must be reachable without a session. Everything mounted after this
// will sit behind a router-wide requireAuth.
apiRouter.use("/auth", authRouter);

// Everything below this line requires a valid session. One line is the whole "is the API
// authenticated" policy, and it lives here rather than in app.ts because this file already
// owns mount order. What each authenticated caller may then see or change is a separate
// per-route decision — deliberately never derived from the HTTP method, since
// GET /api/projects/full and GET /api/projects/:id both write.
apiRouter.use(requireAuth);

apiRouter.use("/projects/:projectId/entities", projectEntitiesRouter);
apiRouter.use("/projects/:projectId/epics", projectEpicsRouter);
apiRouter.use("/epics/:epicId/schedule-items", epicScheduleItemsRouter);

apiRouter.use("/projects", projectsRouter);
apiRouter.use("/epics", epicsRouter);
apiRouter.use("/entities", entitiesRouter);
apiRouter.use("/schedule-items", scheduleItemsRouter);
apiRouter.use("/systems", systemsRouter);
apiRouter.use("/teams", teamsRouter);
apiRouter.use("/sections", sectionsRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/admin", adminRouter);
