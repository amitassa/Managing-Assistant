import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export type DbMode = "local" | "managed";

export function getDbMode(): DbMode {
  return process.env.DB_MODE === "managed" ? "managed" : "local";
}

// Prisma resolves a "file:" datasource URL relative to the folder containing schema.prisma
// (prisma/), not the process cwd — mirrored here so this lines up with where Prisma itself
// actually creates the file. Returns null for non-file: URLs (e.g. a future managed
// postgresql:// connection string), which have no local file to check.
export function sqliteFilePath(databaseUrl: string): string | null {
  if (!databaseUrl.startsWith("file:")) return null;
  const relative = databaseUrl.slice("file:".length).split("?")[0];
  return path.join(process.cwd(), "prisma", relative);
}

function runMigrations(): void {
  execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: process.cwd(), stdio: "inherit" });
}

function runSeed(): void {
  execFileSync("npx", ["prisma", "db", "seed"], { cwd: process.cwd(), stdio: "inherit" });
}

// Ensures the database this process is about to connect to actually exists before the server
// starts accepting requests. Scope is deliberately narrow: only acts when the DB is entirely
// missing — an existing DB that's merely behind on migrations is left alone (still a manual
// `npx prisma migrate dev`, same as today's workflow).
//
// DB_MODE=managed never seeds and never creates the database itself, only applies migrations
// to a database assumed to already be provisioned externally (Terraform/operator, etc).
//
// Note: prisma/schema.prisma's datasource `provider` must be a literal string, not env-driven
// — so DB_MODE=managed still runs against the same SQLite datasource today. This is
// groundwork for the (currently manual, one-time) cutover to a managed Postgres provider
// described in CLAUDE.md, not a live toggle between the two.
export async function ensureDatabaseReady(): Promise<void> {
  const mode = getDbMode();

  if (mode === "managed") {
    console.log("DB_MODE=managed: מריץ מיגרציות מול מסד נתונים מסופק חיצונית...");
    runMigrations();
    return;
  }

  const filePath = sqliteFilePath(process.env.DATABASE_URL ?? "");
  if (!filePath) {
    console.log("DATABASE_URL אינו מצביע על קובץ SQLite מקומי — מדלג על יצירה אוטומטית.");
    return;
  }

  if (fs.existsSync(filePath)) {
    return;
  }

  console.log(`לא נמצא מסד נתונים מקומי (${filePath}) — יוצר חדש...`);
  runMigrations();
  runSeed();
  console.log("מסד הנתונים המקומי נוצר ואוכלס בהצלחה.");
}
