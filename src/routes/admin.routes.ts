import { Router } from "express";
import { AppError } from "../lib/errors";
import { asyncHandler } from "../lib/asyncHandler";
import { getAuth, requireAdmin } from "../middleware/auth";
import { resetDomainData } from "../services/reset.service";

// The exact word the caller has to type. A typed Hebrew word rather than a boolean on purpose:
// a stray `{"confirm": true}` from a copied curl or a mis-wired checkbox is one keystroke away
// from wiping the database, while this string only appears if a human meant it.
const RESET_CONFIRMATION = "אפס";

// mounted at /api/admin
export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.post(
  "/reset",
  asyncHandler(async (req, res) => {
    if (req.body?.confirm !== RESET_CONFIRMATION) {
      throw new AppError("אישור האיפוס אינו תקין", 400);
    }

    await resetDomainData();
    console.log(`בוצע איפוס נתוני העבודה על ידי ${getAuth(req).username}`);
    res.status(204).send();
  })
);
