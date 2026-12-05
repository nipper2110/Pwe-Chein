import type { Response } from "express";

/**
 * Stable error codes. The browser turns these into messages in the user's language,
 * so the codes must never change. The English `error` text is only for logs and debugging.
 */
export type ErrorCode =
  | "NOT_LOGGED_IN"
  | "SESSION_EXPIRED"
  | "INVALID_CREDENTIALS"
  | "EMAIL_TAKEN"
  | "USE_GOOGLE_SIGN_IN"
  | "GOOGLE_NOT_CONFIGURED"
  | "INVALID_GOOGLE_TOKEN"
  | "GOOGLE_EMAIL_UNVERIFIED"
  | "GOOGLE_ACCOUNT_CONFLICT"
  | "VALIDATION"
  | "INVALID_MATCH_ID"
  | "INVALID_TEAM_ID"
  | "INVALID_DATE"
  | "INVALID_TIMEZONE"
  | "UNSUPPORTED_LEAGUE"
  | "MATCH_NOT_FOUND"
  | "TEAM_NOT_FOUND"
  | "FAVORITES_LIMIT"
  | "INVALID_BODY"
  | "RATE_LIMITED"
  | "UPSTREAM_ERROR"
  | "API_UNAVAILABLE"
  | "INVALID_PREDICTION"
  | "CONFIRMATION_FAILED"
  | "ACCOUNT_PENDING_DELETION"
  | "RESTORE_EXPIRED"
  | "INVALID_NICKNAME"
  | "NICKNAME_TAKEN"
  | "NICKNAME_COOLDOWN"
  | "MATCH_NOT_OPEN"
  | "PREDICTION_LOCKED"
  | "PREDICTION_TOO_EARLY"
  | "SERVER_ERROR";

/** Sends `{ error, code, ...extra }`. `extra` carries values the message needs, e.g. { max: 20 }. */
export function sendError(
  res: Response,
  status: number,
  code: ErrorCode,
  message: string,
  extra: Record<string, unknown> = {},
): void {
  res.status(status).json({ error: message, code, ...extra });
}

/** Thrown when the data provider fails or returns errors. Becomes a 502 instead of a generic 500. */
export class UpstreamError extends Error {}

/**
 * Thrown when the data provider cannot be used right now (circuit breaker open, account problem, network failure, HTTP 5xx)
 * and we have no saved data to show instead. Becomes a 503 with the code API_UNAVAILABLE.
 */
export class ApiUnavailableError extends Error {
  /** `quiet`: an expected block (breaker open, local rate limit) that does not need its own log line. */
  constructor(
    message: string,
    readonly quiet = false,
  ) {
    super(message);
  }
}
