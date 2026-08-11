import { app } from "./app";
import { prisma } from "./lib/prisma";
import { ensureDatabaseReady } from "./lib/dbBootstrap";
import { ensureAdminUser } from "./lib/adminBootstrap";

const port = process.env.PORT ? Number(process.env.PORT) : 3000;

async function main() {
  // Relies on `prisma` having been imported above, which triggers PrismaClient's own .env
  // loading (populating process.env.DATABASE_URL) before this reads it.
  try {
    await ensureDatabaseReady();
    // After the schema exists, before accepting requests: a server nobody can log into is
    // worse than a server that refuses to start, so a failure here is fatal too.
    await ensureAdminUser();
  } catch (err) {
    console.error("איתחול מסד הנתונים נכשל, השרת לא יעלה:", err);
    process.exit(1);
  }

  app.listen(port, () => {
    console.log(`השרת פועל על פורט ${port}`);
  });
}

main();

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  process.exit(0);
});
