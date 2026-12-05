import bcrypt from "bcrypt";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { COOKIE_NAME, RESTORE_COOKIE, cookieOptions, restoreCookieOptions, setAuthCookie } from "../middleware/auth.js";
import { User } from "../models/User.js";
import { deleteAccountNow, restoreAccount, scheduleDeletion } from "../services/account/deletion.js";
import { verifyGoogleIdToken, type GoogleProfile } from "../services/googleAuth.js";
import { sendError } from "../utils/httpError.js";
import { publicUser } from "./authController.js";

/** A Google token used as a confirmation must be this fresh: the person just signed in again. */
export const GOOGLE_CONFIRM_MAX_AGE_MS = 5 * 60 * 1000;

const deleteSchema = z
  .object({
    mode: z.enum(["recoverable", "permanent"]).default("recoverable"),
    /** The extra confirmation that permanent deletion needs. */
    confirmPermanent: z.literal(true).optional(),
    password: z.string().min(1).max(72).optional(),
    googleCredential: z.string().min(20).max(4096).optional(),
  })
  .strict()
  .refine((b) => (b.password === undefined) !== (b.googleCredential === undefined), "send a password or a Google credential")
  .refine((b) => b.mode !== "permanent" || b.confirmPermanent === true, "permanent deletion must be confirmed");

const confirmSchema = z.object({ confirmPermanent: z.literal(true) }).strict();

type Verifier = (idToken: string) => Promise<GoogleProfile>;

/**
 * POST /api/auth/account/delete  { mode?, confirmPermanent?, password | googleCredential }
 * Needs a login AND fresh proof that it really is the owner (someone at an unlocked computer must not be able to
 * delete the account). The verifier is passed in so tests can use a fake one.
 */
export function createDeleteAccount(verify: Verifier, now: () => Date = () => new Date()): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const body = deleteSchema.safeParse(req.body);
    if (!body.success) return sendError(res, 400, "VALIDATION", body.error.issues[0]?.message ?? "Invalid request");
    const { mode, password, googleCredential } = body.data;

    try {
      const user = await User.findById(req.userId);
      if (!user) return sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");

      let confirmed = false;
      if (password !== undefined) {
        confirmed = user.passwordHash !== undefined && (await bcrypt.compare(password, user.passwordHash));
      } else if (user.googleId) {
        try {
          const profile = await verify(googleCredential as string);
          const age = now().getTime() - profile.issuedAt.getTime();
          confirmed = profile.googleId === user.googleId && age <= GOOGLE_CONFIRM_MAX_AGE_MS;
        } catch (err) {
          console.error("[google] confirmation token rejected:", err instanceof Error ? err.message : err);
        }
      }
      // 403, not 401: the login itself is fine, only the confirmation failed.
      if (!confirmed) return sendError(res, 403, "CONFIRMATION_FAILED", "That did not confirm it is you");

      if (mode === "permanent") {
        await deleteAccountNow(user._id);
        res.clearCookie(COOKIE_NAME, cookieOptions);
        res.json({ deleted: true });
        return;
      }
      const pending = await scheduleDeletion(user._id, now());
      if (!pending) return sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
      res.clearCookie(COOKIE_NAME, cookieOptions);
      res.json({ deleted: false, pendingDeletion: pending });
    } catch (err) {
      next(err);
    }
  };
}

export const deleteAccount = createDeleteAccount(verifyGoogleIdToken);

// ---------- the restore screen (needs the short-lived restore cookie, see requireRestore) ----------

/** GET /api/auth/restore - when deletion was asked for and when it becomes final. */
export function restoreInfo(req: Request, res: Response): void {
  res.json({ pendingDeletion: req.restore?.pending });
}

/** POST /api/auth/restore - undo the deletion and log in. */
export async function restore(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ok = await restoreAccount(req.userId as string, new Date(), req.restore?.googleId);
    const user = ok ? await User.findById(req.userId) : null;
    res.clearCookie(RESTORE_COOKIE, restoreCookieOptions);
    if (!user) return sendError(res, 401, "RESTORE_EXPIRED", "This account can no longer be restored here");
    setAuthCookie(res, user);
    res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
}

/** POST /api/auth/restore/cancel - keep the deletion. Nothing changes; the date stays. */
export function keepDeletion(_req: Request, res: Response): void {
  res.clearCookie(RESTORE_COOKIE, restoreCookieOptions);
  res.json({ ok: true });
}

/** POST /api/auth/restore/delete  { confirmPermanent: true } - do not wait: delete everything now. */
export async function deleteFromRestore(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!confirmSchema.safeParse(req.body).success) return sendError(res, 400, "VALIDATION", "Permanent deletion must be confirmed");
  try {
    await deleteAccountNow(req.userId as string);
    res.clearCookie(RESTORE_COOKIE, restoreCookieOptions);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
}
