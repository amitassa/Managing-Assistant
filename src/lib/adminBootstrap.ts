import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { hashPassword } from "./password";

// Seeds the very first admin. Deliberately NOT part of prisma/seed.ts: that only runs in
// DB_MODE=local when the SQLite file is missing entirely, so a managed deployment or an
// existing database would never get an admin and nobody could log in.
//
// The admin is an ordinary User row from here on — its password is changed in the app, it is
// listed by GET /api/users, and further admins can be appointed. The env vars are one-time
// seed material, not an identity.
export async function ensureAdminUser(): Promise<void> {
  // Checked BEFORE reading the env on purpose: once an admin exists, ADMIN_PASSWORD can be
  // deleted from .env and the server still boots. A stale .env never becomes a standing
  // backdoor, and an in-app password change is never reverted on restart.
  const existing = await prisma.user.findFirst({ where: { isAdmin: true }, select: { id: true } });
  if (existing) {
    console.log("קיים משתמש מנהל — מדלג על זריעה");
    return;
  }

  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) {
    throw new Error(
      "חסרים משתני הסביבה ADMIN_USERNAME ו-ADMIN_PASSWORD — לא ניתן ליצור משתמש מנהל ראשון"
    );
  }

  try {
    await prisma.user.create({
      data: { username, passwordHash: await hashPassword(password), isAdmin: true },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new Error(
        `קיים כבר משתמש בשם "${username}" שאינו מנהל — בחרו ערך אחר ל-ADMIN_USERNAME`
      );
    }
    throw err;
  }

  console.log(`נוצר משתמש מנהל ראשון: ${username}`);
}
