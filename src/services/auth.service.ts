import { prisma } from "../lib/prisma";
import { AppError } from "../lib/errors";
import { hashPassword, verifyPassword } from "../lib/password";
import type { SectionRoleValue } from "../lib/constants";

export interface CurrentUser {
  id: number;
  username: string;
  isAdmin: boolean;
  sections: { id: number; name: string; role: SectionRoleValue }[];
}

// The one shape the frontend needs to decide what to render: who am I, am I an admin, and
// which sections may I see or edit. Never includes passwordHash.
export async function describeUser(userId: number): Promise<CurrentUser> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      isAdmin: true,
      memberships: {
        select: { role: true, section: { select: { id: true, name: true } } },
        orderBy: { section: { name: "asc" } },
      },
    },
  });

  return {
    id: user.id,
    username: user.username,
    isAdmin: user.isAdmin,
    sections: user.memberships.map((m) => ({
      id: m.section.id,
      name: m.section.name,
      role: m.role as SectionRoleValue,
    })),
  };
}

export async function authenticate(username: string, password: string): Promise<number> {
  const user = await prisma.user.findUnique({
    where: { username },
    select: { id: true, passwordHash: true },
  });

  // One message for both "no such user" and "wrong password", so the response can't be used
  // to enumerate usernames.
  const failure = new AppError("שם משתמש או סיסמה שגויים", 401);
  if (!user) throw failure;
  if (!(await verifyPassword(password, user.passwordHash))) throw failure;

  return user.id;
}

// Always acts on the caller's own id — never one taken from the body or the URL — so it can be
// exposed to every authenticated user regardless of role without becoming a way to change
// someone else's password. An admin resetting another user's password is a different
// operation (PATCH /api/users/:id) and does not require knowing the current one.
export async function changeOwnPassword(
  userId: number,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { passwordHash: true },
  });

  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new AppError("הסיסמה הנוכחית שגויה", 401);
  }

  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(newPassword) },
  });
}
