import type { CookieOptions, NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { User, type IUser } from "../models/User.js";
import { sendError } from "../utils/httpError.js";

export const COOKIE_NAME = "pwechein_token";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const isProd = config.NODE_ENV === "production";

// httpOnly: JavaScript in the browser can never read the token (protects against XSS theft).
// The browser only ever talks to ONE site: the Vercel domain, which rewrites /api/* to Render. So the cookie
// belongs to the Vercel domain (no "Domain" attribute = that exact host only) and is same-site:
//  - sameSite "lax": sent on normal visits and our own requests, NOT on requests from other websites
//    (this also protects against CSRF). It works in Safari and with "block third-party cookies".
//  - secure: HTTPS only, in production.
// (Do not use "none": that is only for a browser talking to a different site than the page, which we avoid.)
export const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax",
  path: "/",
};

/** The login token holds the user id and their session version: raising the version in the database ends it. */
export function signToken(userId: string, sessionVersion = 0): string {
  return jwt.sign({ v: sessionVersion }, config.JWT_SECRET, { subject: userId, expiresIn: "7d", algorithm: "HS256" });
}

type SessionUser = { _id: unknown } & Partial<Pick<IUser, "sessionVersion">>;

export function setAuthCookie(res: Response, user: SessionUser): void {
  res.cookie(COOKIE_NAME, signToken(String(user._id), user.sessionVersion ?? 0), { ...cookieOptions, maxAge: WEEK_MS });
}

// ---------- the restore cookie: only for an account that is pending deletion ----------

export const RESTORE_COOKIE = "pwechein_restore";
const RESTORE_MS = 15 * 60 * 1000;
// Sent to the restore routes only.
export const restoreCookieOptions: CookieOptions = { ...cookieOptions, path: "/api/auth/restore" };

/**
 * Proof that someone just signed in to a pending account. It is NOT a login: it is marked `use: "restore"`, which
 * requireAuth refuses. `linkGoogleId`: they proved it with Google (same verified email), to be linked on restore.
 */
export function setRestoreCookie(res: Response, user: SessionUser, linkGoogleId?: string): void {
  const token = jwt.sign(
    { use: "restore", v: user.sessionVersion ?? 0, ...(linkGoogleId ? { g: linkGoogleId } : {}) },
    config.JWT_SECRET,
    { subject: String(user._id), expiresIn: Math.floor(RESTORE_MS / 1000), algorithm: "HS256" },
  );
  res.cookie(RESTORE_COOKIE, token, { ...restoreCookieOptions, maxAge: RESTORE_MS });
}

declare global {
  // Adds our fields to Express's Request type.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      /** Set by requireRestore. */
      restore?: { pending: { requestedAt: Date; purgeAt: Date }; googleId?: string };
    }
  }
}

interface TokenData {
  userId: string;
  version: number;
  use: string | null;
  googleId?: string;
}

/** The contents of a token in the given cookie, or null if it is missing, forged or expired. */
function readToken(req: Request, cookie: string): TokenData | null {
  const token: unknown = req.cookies?.[cookie];
  if (typeof token !== "string") return null;
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof payload === "string" || typeof payload.sub !== "string") return null;
    return {
      userId: payload.sub,
      version: typeof payload.v === "number" ? payload.v : 0, // tokens from before versions existed count as 0
      use: typeof payload.use === "string" ? payload.use : null,
      googleId: typeof payload.g === "string" ? payload.g : undefined,
    };
  } catch {
    return null;
  }
}

const findSessionUser = (userId: string) =>
  /^[a-f0-9]{24}$/i.test(userId) ? User.findById(userId, { sessionVersion: 1, deletionRequestedAt: 1, purgeAt: 1 }).lean() : null;

/**
 * Is this login still good? The token alone is not enough any more: we ask the database whether the account still
 * exists, is not pending deletion, and has not ended its sessions since the token was made.
 */
async function checkSession(req: Request): Promise<{ userId: string } | "none" | "ended" | "no_user"> {
  if (typeof req.cookies?.[COOKIE_NAME] !== "string") return "none";
  const token = readToken(req, COOKIE_NAME);
  if (!token || token.use !== null) return "ended";
  const user = await findSessionUser(token.userId);
  if (!user) return "no_user";
  if ((user.sessionVersion ?? 0) !== token.version || user.deletionRequestedAt) return "ended";
  return { userId: token.userId };
}

/** Middleware: lets the request through only if it carries a valid login cookie. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const session = await checkSession(req);
    if (typeof session === "object") {
      req.userId = session.userId;
      next();
      return;
    }
    if (session !== "none") res.clearCookie(COOKIE_NAME, cookieOptions);
    if (session === "ended") sendError(res, 401, "SESSION_EXPIRED", "Session expired. Please log in again.");
    else sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
  } catch (err) {
    next(err);
  }
}

/**
 * Middleware for public routes that show a little more to logged-in users: sets `req.userId` if the login is
 * good, and otherwise just carries on as a visitor.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const session = await checkSession(req);
    if (typeof session === "object") req.userId = session.userId;
    next();
  } catch (err) {
    next(err);
  }
}

/** Middleware for the restore screen: a valid restore cookie of an account that is still pending. */
export async function requireRestore(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = readToken(req, RESTORE_COOKIE);
    const user = token?.use === "restore" ? await findSessionUser(token.userId) : null;
    if (!token || !user?.deletionRequestedAt || !user.purgeAt || user.purgeAt.getTime() <= Date.now() || (user.sessionVersion ?? 0) !== token.version) {
      res.clearCookie(RESTORE_COOKIE, restoreCookieOptions);
      sendError(res, 401, "RESTORE_EXPIRED", "Please log in again to restore the account");
      return;
    }
    req.userId = token.userId;
    req.restore = { pending: { requestedAt: user.deletionRequestedAt, purgeAt: user.purgeAt }, googleId: token.googleId };
    next();
  } catch (err) {
    next(err);
  }
}
