import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { User, type IFavoriteTeam } from "../models/User.js";
import { sendError } from "../utils/httpError.js";
import { provider } from "../services/provider.js";

const MAX_FAVORITES = 20;
const paramsSchema = z.object({ teamId: z.coerce.number().int().positive() });

// Team ids only mean something for the provider they came from, so follows from the other provider are hidden
// (not deleted: they come back if you switch back).
const current = (favorites: IFavoriteTeam[]): IFavoriteTeam[] =>
  favorites.filter((f) => (f.provider ?? "apifootball") === provider.id);

const toJson = (favorites: IFavoriteTeam[]) => ({
  favorites: current(favorites).map((f) => ({ teamId: f.teamId, name: f.name, logo: f.logo })),
});

/** GET /api/favorites - the logged-in user's followed teams. */
export async function listFavorites(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
      return;
    }
    res.json(toJson(user.favorites));
  } catch (err) {
    next(err);
  }
}

/** PUT /api/favorites/:teamId - follow a team. Safe to repeat (following twice changes nothing). */
export async function followTeam(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    sendError(res, 400, "INVALID_TEAM_ID", "Invalid team id");
    return;
  }
  const { teamId } = parsed.data;

  try {
    const user = await User.findById(req.userId);
    if (!user) {
      sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
      return;
    }
    if (current(user.favorites).some((f) => f.teamId === teamId)) {
      res.json(toJson(user.favorites));
      return;
    }
    if (current(user.favorites).length >= MAX_FAVORITES) {
      sendError(res, 400, "FAVORITES_LIMIT", `You can follow up to ${MAX_FAVORITES} teams. Unfollow one first.`, { max: MAX_FAVORITES });
      return;
    }

    // The SERVER looks up the team's name and logo (usually from our cache), so the client cannot send fake data.
    const info = await provider.getTeamInfo(teamId);
    if (!info) {
      sendError(res, 404, "TEAM_NOT_FOUND", "Team not found");
      return;
    }
    user.favorites.push({ teamId, provider: provider.id, name: info.team.name, logo: info.team.logo });
    await user.save();
    res.json(toJson(user.favorites));
  } catch (err) {
    next(err);
  }
}

/** DELETE /api/favorites/:teamId - unfollow a team. Also safe to repeat. */
export async function unfollowTeam(req: Request, res: Response, next: NextFunction): Promise<void> {
  const parsed = paramsSchema.safeParse(req.params);
  if (!parsed.success) {
    sendError(res, 400, "INVALID_TEAM_ID", "Invalid team id");
    return;
  }
  try {
    // `null` also matches follows that have no provider field yet (they are API-Football ones).
    const providers = provider.id === "apifootball" ? [provider.id, null] : [provider.id];
    const user = await User.findByIdAndUpdate(
      req.userId,
      { $pull: { favorites: { teamId: parsed.data.teamId, provider: { $in: providers } } } },
      { returnDocument: "after" },
    );
    if (!user) {
      sendError(res, 401, "NOT_LOGGED_IN", "Not logged in");
      return;
    }
    res.json(toJson(user.favorites));
  } catch (err) {
    next(err);
  }
}
