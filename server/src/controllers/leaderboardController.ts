import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { leaderboard, monthRange } from "../services/predictions/leaderboard.js";
import { settleWithin } from "../services/predictions/scoring.js";
import { sendError } from "../utils/httpError.js";

const querySchema = z.object({ period: z.enum(["all", "month"]).default("all") });

/** GET /api/leaderboard?period=all|month - public; adds `me` for a logged-in visitor. Triggers scoring. */
export async function getLeaderboard(req: Request, res: Response, next: NextFunction): Promise<void> {
  const query = querySchema.safeParse(req.query);
  if (!query.success) return sendError(res, 400, "VALIDATION", "period must be 'all' or 'month'");
  const { period } = query.data;

  try {
    await settleWithin();
    const now = new Date();
    const board = await leaderboard(period, req.userId, now);
    res.json({ period, month: period === "month" ? monthRange(now).label : null, ...board });
  } catch (err) {
    next(err);
  }
}
