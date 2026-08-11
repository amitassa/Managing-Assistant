import { Router } from "express";
import { asyncHandler } from "../lib/asyncHandler";
import { requireMinLength, requireString } from "../lib/validate";
import { clearSessionCookie, createSessionCookie } from "../lib/session";
import { getAuth, requireAuth } from "../middleware/auth";
import { authenticate, changeOwnPassword, describeUser } from "../services/auth.service";

const MIN_PASSWORD_LENGTH = 8;

// mounted at /api/auth, ABOVE the router-wide requireAuth — login and logout have to be
// reachable without a session. /me and /password apply requireAuth themselves.
export const authRouter = Router();

authRouter.post(
  "/login",
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const username = requireString(body.username, "שם משתמש");
    const password = requireString(body.password, "סיסמה");

    const userId = await authenticate(username, password);
    res.setHeader("Set-Cookie", createSessionCookie(userId));
    res.json(await describeUser(userId));
  })
);

// Public on purpose: an expired or malformed cookie should still be clearable.
authRouter.post(
  "/logout",
  asyncHandler(async (_req, res) => {
    res.setHeader("Set-Cookie", clearSessionCookie());
    res.status(204).send();
  })
);

authRouter.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json(await describeUser(getAuth(req).userId));
  })
);

// Available to every authenticated user — admin, section manager and viewer alike. The target
// is always the caller's own id, so there is no way to aim it at another account.
authRouter.post(
  "/password",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = req.body ?? {};
    const currentPassword = requireString(body.currentPassword, "סיסמה נוכחית");
    const newPassword = requireMinLength(body.newPassword, MIN_PASSWORD_LENGTH, "סיסמה חדשה");

    await changeOwnPassword(getAuth(req).userId, currentPassword, newPassword);
    res.status(204).send();
  })
);
