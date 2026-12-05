/**
 * The leaderboard. Ranked by points, then number of exact scores, then who reached their total first.
 * "Reached" = the kick-off of the latest match that gave them points (so it does not depend on WHEN scoring
 * happened to run); still level: who saved that prediction first.
 */
import type { PipelineStage, Types } from "mongoose";
import { Prediction } from "../../models/Prediction.js";
import { User } from "../../models/User.js";
import { ensureNickname } from "../nickname/store.js";

export type Period = "all" | "month";
export const TOP = 50;
export const CACHE_MS = 60_000;

interface Standing {
  _id: Types.ObjectId; // user id: used on the server only, never sent
  points: number;
  exact: number;
}

export interface LeaderboardRow {
  rank: number;
  nickname: string;
  points: number;
  exact: number;
  isMe: boolean;
}

/** "This month" is the calendar month in UTC, by the match's kick-off. */
export function monthRange(now: Date): { from: Date; to: Date; label: string } {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from, to, label: from.toISOString().slice(0, 7) };
}

const cache = new Map<string, { at: number; standings: Promise<Standing[]> }>();

/** Call when points or the people on the board may have changed. */
export function invalidateLeaderboard(): void {
  cache.clear();
}

function rank(period: Period, now: Date): Promise<Standing[]> {
  const month = monthRange(now);
  const pipeline: PipelineStage[] = [
    // Everyone with at least one scored prediction (even with 0 points). Void and waiting ones do not count.
    { $match: { status: "scored", ...(period === "month" ? { kickoff: { $gte: month.from, $lt: month.to } } : {}) } },
    {
      $group: {
        _id: "$userId",
        points: { $sum: "$points" },
        exact: { $sum: { $cond: ["$exact", 1, 0] } },
        // The largest {kickoff, submittedAt} among predictions that earned points ($max skips the nulls).
        reached: { $max: { $cond: [{ $gt: ["$points", 0] }, { kickoff: "$kickoff", submittedAt: "$submittedAt" }, null] } },
      },
    },
    // Leave out accounts that have been deleted or are waiting to be.
    { $lookup: { from: User.collection.name, localField: "_id", foreignField: "_id", pipeline: [{ $match: { deletionRequestedAt: null } }, { $project: { _id: 1 } }], as: "user" } },
    { $match: { "user.0": { $exists: true } } },
    { $sort: { points: -1, exact: -1, "reached.kickoff": 1, "reached.submittedAt": 1, _id: 1 } },
    { $project: { points: 1, exact: 1 } },
  ];
  // .exec() matters: a Mongoose aggregate without it runs the query AGAIN each time it is awaited,
  // so caching it would cache nothing.
  return Prediction.aggregate<Standing>(pipeline).allowDiskUse(true).exec();
}

/** The full ranking, calculated at most once a minute (and shared by visitors who ask at the same time). */
function standings(period: Period, now: Date): Promise<Standing[]> {
  const key = period === "month" ? `month:${monthRange(now).label}` : "all";
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.standings;
  const result = rank(period, now);
  cache.set(key, { at: Date.now(), standings: result });
  result.catch(() => cache.delete(key)); // errors are never cached
  return result;
}

export async function leaderboard(
  period: Period,
  viewerId: string | undefined,
  now: Date = new Date(),
): Promise<{ total: number; entries: LeaderboardRow[]; me: LeaderboardRow | null }> {
  const all = await standings(period, now);
  const myIndex = viewerId ? all.findIndex((s) => String(s._id) === viewerId) : -1;
  const wanted = all.slice(0, TOP).map((s, i) => ({ s, i }));
  const mine = myIndex >= 0 ? { s: all[myIndex] as Standing, i: myIndex } : null;

  // Nicknames are read fresh (not cached), so a changed name shows at once.
  const ids = [...wanted, ...(mine ? [mine] : [])].map(({ s }) => s._id);
  const users = await User.find({ _id: { $in: ids } }, { nickname: 1 }).lean();
  const names = new Map(users.map((u) => [String(u._id), u.nickname]));

  const toRow = async ({ s, i }: { s: Standing; i: number }): Promise<LeaderboardRow | null> => {
    const id = String(s._id);
    const nickname = names.get(id) ?? (await ensureNickname(id))?.nickname;
    // Only these fields leave the server: never an email, real name or user id.
    return nickname ? { rank: i + 1, nickname, points: s.points, exact: s.exact, isMe: id === viewerId } : null;
  };

  const entries = (await Promise.all(wanted.map(toRow))).filter((row): row is LeaderboardRow => row !== null);
  return { total: all.length, entries, me: mine ? await toRow(mine) : null };
}
