import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { sendError } from "../utils/httpError.js";

// Counters live in this server's memory: they reset when the server restarts or Render's free
// instance goes to sleep. That is fine for one instance. With several instances we would need a shared store.
const MINUTE = 60 * 1000;

interface LimiterOptions {
  /** Which limiter fired. The browser picks its translated message by this name. */
  scope: "api" | "quota" | "strict" | "loginAccount" | "loginIp" | "register" | "prediction" | "nickname" | "deleteAccount" | "restore";
  windowMs: number;
  limit: number;
  /** Shown to the user, followed by how long to wait. */
  message: string;
  /** Count only failed requests (status 400+), so normal successful use is never limited. */
  onlyFailures?: boolean;
  /** With `onlyFailures`: count just this status instead of every error. */
  onlyStatus?: number;
  /** Group requests by something other than the visitor's IP. */
  key?: (req: Request) => string;
}

function limiter({ scope, windowMs, limit, message, onlyFailures = false, onlyStatus, key }: LimiterOptions) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7", // sends RateLimit-* and Retry-After headers
    legacyHeaders: false,
    skipSuccessfulRequests: onlyFailures,
    ...(onlyStatus ? { requestWasSuccessful: (_req: Request, res: { statusCode: number }) => res.statusCode !== onlyStatus } : {}),
    keyGenerator: key ?? ((req) => ipKeyGenerator(req.ip ?? "unknown")),
    handler: (_req, res) => {
      const seconds = Number(res.getHeader("Retry-After") ?? Math.ceil(windowMs / 1000));
      const minutes = Math.max(1, Math.ceil(seconds / 60));
      sendError(res, 429, "RATE_LIMITED", `${message} Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, { scope, retryAfterMinutes: minutes });
    },
  });
}

// "visitor + email" key for login: someone trying many passwords on ONE account is stopped quickly,
// even if they switch IP addresses slowly, and one person's typos never lock out anyone else.
const ipAndEmail = (req: Request): string => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "";
  return `${ipKeyGenerator(req.ip ?? "unknown")}|${email}`;
};

/** Every /api route: a generous ceiling that normal browsing never reaches. */
export const apiLimiter = limiter({
  scope: "api",
  windowMs: 15 * MINUTE,
  limit: 300,
  message: "Too many requests.",
});

/** Routes that can spend our 100 daily API-Football requests on data we have not cached yet. */
export const quotaLimiter = limiter({
  scope: "quota",
  windowMs: 15 * MINUTE,
  limit: 60,
  message: "You are loading data too fast.",
});

/** The costliest ones: any match id, team id or followed team can be a brand-new API request. */
export const strictLimiter = limiter({
  scope: "strict",
  windowMs: 15 * MINUTE,
  limit: 40,
  message: "You are opening too many matches and teams.",
});

/** Login: 5 wrong passwords per account per 15 minutes... */
export const loginAccountLimiter = limiter({
  scope: "loginAccount",
  windowMs: 15 * MINUTE,
  limit: 5,
  message: "Too many failed logins for this account.",
  onlyFailures: true,
  key: ipAndEmail,
});

/**
 * ...and 15 failed logins per ACCOUNT per hour, no matter where they come from. The two limits above include the
 * visitor's IP, so someone who can fake their IP (for example by calling the Render URL directly) would get a fresh
 * allowance for every fake address. This one ignores the IP completely, so it cannot be dodged that way.
 * Trade-off: someone can lock a stranger's account for an hour by failing 15 times. We accept that.
 */
export const loginEmailLimiter = limiter({
  scope: "loginAccount",
  windowMs: 60 * MINUTE,
  limit: 15,
  message: "Too many failed logins for this account.",
  onlyFailures: true,
  key: (req) => (typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "no-email"),
});

/** ...and 20 failed logins per visitor in total, so trying many different emails does not help either. */
export const loginIpLimiter = limiter({
  scope: "loginIp",
  windowMs: 15 * MINUTE,
  limit: 20,
  message: "Too many failed logins.",
  onlyFailures: true,
});

/** Sign-up: accounts cost CPU (bcrypt) and database space. */
export const registerLimiter = limiter({
  scope: "register",
  windowMs: 60 * MINUTE,
  limit: 5,
  message: "Too many accounts created from this connection.",
});

/**
 * Saving predictions: counted per logged-in USER (so it must run after requireAuth), not per IP address.
 */
export const predictionLimiter = limiter({
  scope: "prediction",
  windowMs: 15 * MINUTE,
  limit: 60,
  message: "You are saving predictions too fast.",
  key: (req) => `user:${req.userId}`,
});

/** Nickname changes, per logged-in user. Stops someone from trying many names to find out which are taken. */
export const nicknameLimiter = limiter({
  scope: "nickname",
  windowMs: 15 * MINUTE,
  limit: 10,
  message: "Too many nickname changes.",
  key: (req) => `user:${req.userId}`,
});

/**
 * Confirming account deletion, per user: only FAILED CONFIRMATIONS count (403: wrong password or Google account),
 * not other errors. Stops password guessing through this route.
 */
export const deleteAccountLimiter = limiter({
  scope: "deleteAccount",
  windowMs: 15 * MINUTE,
  limit: 5,
  message: "Too many failed confirmations.",
  onlyFailures: true,
  onlyStatus: 403,
  key: (req) => `user:${req.userId}`,
});

/** The restore screen, per visitor. */
export const restoreLimiter = limiter({
  scope: "restore",
  windowMs: 15 * MINUTE,
  limit: 30,
  message: "Too many requests on the restore page.",
});
