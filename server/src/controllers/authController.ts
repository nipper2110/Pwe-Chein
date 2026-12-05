import bcrypt from "bcrypt";
import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { COOKIE_NAME, cookieOptions, setAuthCookie } from "../middleware/auth.js";
import { User, type IUser } from "../models/User.js";
import { deleteAccountNow } from "../services/account/deletion.js";
import { gateLogin } from "../services/account/loginGate.js";
import { sendError } from "../utils/httpError.js";
import { LANGUAGES } from "../utils/languages.js";

const BCRYPT_COST = 12; // how slow hashing is on purpose; slow = hard to brute-force

// The messages below are CODES, not sentences: the browser translates them (see client validation.* texts).
const registerSchema = z.object({
  name: z.string().trim().min(1, "name_required").max(50, "name_too_long"),
  email: z.string().trim().toLowerCase().email("invalid_email").max(254, "invalid_email"),
  // bcrypt only uses the first 72 bytes, so longer passwords are not allowed.
  password: z.string().min(8, "password_too_short").max(72, "password_too_long"),
  language: z.enum(LANGUAGES).optional(), // the language the visitor was using when they signed up
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("invalid_email"),
  password: z.string().min(1, "password_required").max(72, "password_required"),
});

const languageSchema = z.object({ language: z.enum(LANGUAGES, { message: "invalid_language" }) });

// Used when the email does not exist, so a login attempt takes the same time either way
// (otherwise attackers could find out which emails are registered by timing the response).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_COST);

export const publicUser = (u: { _id: unknown } & Pick<IUser, "name" | "email" | "language" | "passwordHash" | "googleId">) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  language: u.language ?? null,
  /** How this person signs in (used to ask for the right confirmation before deleting the account). */
  signIn: { password: Boolean(u.passwordHash), google: Boolean(u.googleId) },
});

function sendValidationError(res: Response, error: z.ZodError): void {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  sendError(res, 400, "VALIDATION", Object.values(fields)[0] ?? "Invalid input", { fields });
}

const isDuplicateKeyError = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === 11000;

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { name, email, password, language } = parsed.data;

  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const create = () => User.create({ name, email, passwordHash, ...(language ? { language } : {}) });
    let user;
    try {
      user = await create();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      // The email is in use. A pending deletion keeps it blocked; an overdue one is finished now and frees it.
      const existing = await User.findOne({ email }, { purgeAt: 1 }).lean();
      if (existing?.purgeAt && existing.purgeAt.getTime() > Date.now()) {
        sendError(res, 409, "ACCOUNT_PENDING_DELETION", "This account is waiting to be deleted. Log in to restore it", {
          fields: { email: "email_pending_deletion" },
        });
        return;
      }
      if (!existing?.purgeAt) throw err;
      await deleteAccountNow(existing._id);
      user = await create();
    }
    setAuthCookie(res, user);
    res.status(201).json({ user: publicUser(user) });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      sendError(res, 409, "EMAIL_TAKEN", "An account with this email already exists", { fields: { email: "email_taken" } });
      return;
    }
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);
  const { email, password } = parsed.data;

  try {
    let user = await User.findOne({ email });
    // An account past its recovery period no longer exists, even if the database has not removed it yet.
    if (user?.purgeAt && user.purgeAt.getTime() <= Date.now()) {
      await deleteAccountNow(user._id);
      user = null;
    }
    // Still hash-compare when there is nothing to compare with, so every answer takes the same time.
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (user && !user.passwordHash) {
      // Created with Google and no password set yet. Saying so is kinder than "wrong password"
      // (the trade-off: it shows that this email has a Google account here).
      sendError(res, 401, "USE_GOOGLE_SIGN_IN", "This account uses Google sign-in");
      return;
    }
    if (!user || !ok) {
      // Same message for "no such email" and "wrong password" on purpose.
      sendError(res, 401, "INVALID_CREDENTIALS", "Invalid email or password");
      return;
    }
    // Correct password, but deletion was requested: offer to restore instead of logging in.
    if ((await gateLogin(res, user)) !== "active") return;
    setAuthCookie(res, user);
    res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
}

export function logout(_req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, cookieOptions);
  res.json({ ok: true });
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      // The account was deleted but the cookie is still valid: clean it up.
      res.clearCookie(COOKIE_NAME, cookieOptions);
      sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
      return;
    }
    res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
}

/** PUT /api/auth/language - remember the user's language so it follows them to other devices. */
export async function setLanguage(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = languageSchema.safeParse(req.body);
  if (!parsed.success) return sendValidationError(res, parsed.error);

  try {
    const user = await User.findByIdAndUpdate(req.userId, { language: parsed.data.language }, { returnDocument: "after" });
    if (!user) {
      res.clearCookie(COOKIE_NAME, cookieOptions);
      sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
      return;
    }
    res.json({ user: publicUser(user) });
  } catch (err) {
    next(err);
  }
}
