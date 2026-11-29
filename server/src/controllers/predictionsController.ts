import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { Prediction, type IPrediction } from "../models/Prediction.js";
import { User } from "../models/User.js";
import { ensureNickname } from "../services/nickname/store.js";
import { savePrediction } from "../services/predictions/save.js";
import { settleWithin } from "../services/predictions/scoring.js";
import { provider } from "../services/provider.js";
import { sendError } from "../utils/httpError.js";

const PAGE_SIZE = 20;

const goals = z.number().int().min(0).max(20);
const bodySchema = z.object({ home: goals, away: goals }).strict(); // nothing else is accepted from the client
const paramsSchema = z.object({ matchId: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER) });
const openSchema = z.object({ matchId: z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional() });
const querySchema = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) });

/** What the browser gets. No user id. */
const toJson = (p: IPrediction) => ({
  matchId: p.matchId,
  provider: p.provider,
  home: p.home,
  away: p.away,
  kickoff: p.kickoff.toISOString(),
  match: {
    competition: { id: p.match.competition.id, name: p.match.competition.name, logo: p.match.competition.logo },
    home: { id: p.match.home.id, name: p.match.home.name, logo: p.match.home.logo },
    away: { id: p.match.away.id, name: p.match.away.name, logo: p.match.away.logo },
  },
  status: p.status,
  voidReason: p.voidReason ?? null,
  result: p.result ? { home: p.result.home, away: p.result.away } : null,
  includesExtraTime: p.includesExtraTime ?? false,
  points: p.points ?? null,
  exact: p.exact ?? false,
});

const REFUSALS = {
  not_open: [404, "MATCH_NOT_OPEN", "This match is not open for predictions"],
  locked: [409, "PREDICTION_LOCKED", "Predictions are locked for this match"],
  too_early: [409, "PREDICTION_TOO_EARLY", "Predictions open 7 days before kick-off"],
} as const;

/** PUT /api/predictions/:matchId  { home, away } - create or change a prediction before kick-off. */
export async function putPrediction(req: Request, res: Response, next: NextFunction): Promise<void> {
  const params = paramsSchema.safeParse(req.params);
  if (!params.success) return sendError(res, 400, "INVALID_MATCH_ID", "Invalid match id");
  const body = bodySchema.safeParse(req.body);
  if (!body.success) return sendError(res, 400, "INVALID_PREDICTION", "Scores must be whole numbers from 0 to 20");

  try {
    // A login cookie stays valid for a week, so check the account still exists.
    if (!(await User.exists({ _id: req.userId }))) return sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
    const result = await savePrediction(req.userId as string, params.data.matchId, body.data);
    if (!result.ok) {
      const [status, code, message] = REFUSALS[result.reason];
      return sendError(res, status, code, message);
    }
    await ensureNickname(req.userId as string); // players get their public name with their first prediction
    res.json({ prediction: toJson(result.prediction) });
  } catch (err) {
    next(err);
  }
}

/** Match cards show predictions this far back (with points), so recent results need no extra request. */
const CARD_HISTORY_MS = 8 * 24 * 60 * 60 * 1000;

/**
 * GET /api/predictions/open[?matchId=1] - what match cards need, in one request: all waiting predictions and the
 * recent finished ones. `matchId` adds that one match, however old (for its match page).
 */
export async function openPredictions(req: Request, res: Response, next: NextFunction): Promise<void> {
  const query = openSchema.safeParse(req.query);
  if (!query.success) return sendError(res, 400, "INVALID_MATCH_ID", "Invalid match id");
  const { matchId } = query.data;

  try {
    const rows = await Prediction.find({
      userId: req.userId,
      provider: provider.id, // match ids only mean something for the provider they came from
      $or: [
        { status: "pending" },
        { kickoff: { $gte: new Date(Date.now() - CARD_HISTORY_MS) } },
        ...(matchId ? [{ matchId }] : []),
      ],
    })
      .sort({ kickoff: -1 })
      .limit(500)
      .lean<IPrediction[]>();
    res.json({ predictions: rows.map(toJson) });
  } catch (err) {
    next(err);
  }
}

/** GET /api/predictions/mine?page=1 - history with points, newest match first. Triggers scoring. */
export async function myPredictions(req: Request, res: Response, next: NextFunction): Promise<void> {
  const query = querySchema.safeParse(req.query);
  if (!query.success) return sendError(res, 400, "VALIDATION", "Invalid page");
  const { page } = query.data;

  try {
    await settleWithin();

    const mine = { userId: req.userId };
    const [rows, total] = await Promise.all([
      Prediction.find(mine).sort({ kickoff: -1, _id: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean<IPrediction[]>(),
      Prediction.countDocuments(mine),
    ]);
    res.json({ predictions: rows.map(toJson), page, pageSize: PAGE_SIZE, total });
  } catch (err) {
    next(err);
  }
}
