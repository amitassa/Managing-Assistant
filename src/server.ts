import path from "node:path";
import fs from "node:fs";
import express, { NextFunction, Request, Response } from "express";
import { prisma } from "./lib/prisma";
import { AppError } from "./lib/errors";
import { apiRouter } from "./routes/api.router";

const app = express();
const port = process.env.PORT ? Number(process.env.PORT) : 3000;

app.use(express.json());

app.get("/health", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.json({ status: "ok" });
});

app.use(
  "/api",
  (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    next();
  },
  apiRouter
);

app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "הנתיב המבוקש לא נמצא" });
});

// In production the built React app (web/dist) is served straight from this
// server, so the browser only ever talks to one origin. In dev the frontend
// runs under Vite's own server instead (see web/vite.config.ts's proxy).
const webDist = path.join(__dirname, "../web/dist");
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get("*", (_req: Request, res: Response) => {
    res.sendFile(path.join(webDist, "index.html"));
  });
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "שגיאת שרת פנימית" });
});

app.listen(port, () => {
  console.log(`השרת פועל על פורט ${port}`);
});

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  process.exit(0);
});
