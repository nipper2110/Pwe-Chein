import type { Response } from "express";
import { COOKIE_NAME, cookieOptions, setRestoreCookie } from "../../middleware/auth.js";
import type { IUser } from "../../models/User.js";
import { deleteAccountNow } from "./deletion.js";

type Account = Pick<IUser, "deletionRequestedAt" | "purgeAt" | "sessionVersion"> & { _id: unknown };

/**
 * Call after someone has PROVED they own an account (password or Google), before logging them in.
 *  - "active":  carry on with the normal login.
 *  - "pending": deletion was requested. No login: they get the restore cookie and this function has answered.
 *  - "gone":    the recovery period is over; the account is deleted now and must be treated as not existing.
 */
export async function gateLogin(res: Response, user: Account, linkGoogleId?: string): Promise<"active" | "pending" | "gone"> {
  if (!user.deletionRequestedAt || !user.purgeAt) return "active";
  if (user.purgeAt.getTime() <= Date.now()) {
    await deleteAccountNow(String(user._id));
    return "gone";
  }
  res.clearCookie(COOKIE_NAME, cookieOptions);
  setRestoreCookie(res, user, linkGoogleId);
  res.json({ pendingDeletion: { requestedAt: user.deletionRequestedAt, purgeAt: user.purgeAt } });
  return "pending";
}
