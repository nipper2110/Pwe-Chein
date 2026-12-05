/**
 * Account deletion. Two ways to ask for it:
 *  - with a 30-day recovery period (scheduleDeletion, can be undone with restoreAccount), or
 *  - permanently right now (deleteAccountNow).
 *
 * How the permanent deletion happens even if our server sleeps: the user and their predictions get a `purgeAt` date,
 * and MongoDB's TTL index deletes them by itself once it has passed. sweepDeletions() is a backup for the cases the
 * database cannot handle on its own.
 *
 * All personal data lives in two collections: `users` (profile, followed teams, nickname) and `predictions`.
 * A new collection with personal data must be added HERE.
 */
import mongoose, { type Types } from "mongoose";
import { Prediction } from "../../models/Prediction.js";
import { User } from "../../models/User.js";
import { invalidateLeaderboard } from "../predictions/leaderboard.js";

export const RECOVERY_DAYS = 30;
export const RECOVERY_MS = RECOVERY_DAYS * 24 * 60 * 60 * 1000;

export interface PendingDeletion {
  requestedAt: Date;
  purgeAt: Date;
}

/**
 * Marks the account for deletion and ends every session. Asking twice changes nothing: the first date stays.
 * Returns null if there is no such user.
 */
export async function scheduleDeletion(userId: string | Types.ObjectId, now: Date = new Date()): Promise<PendingDeletion | null> {
  const purgeAt = new Date(now.getTime() + RECOVERY_MS);
  // A transaction: both collections change together or not at all.
  await mongoose.connection.transaction(async (session) => {
    const result = await User.updateOne(
      { _id: userId, deletionRequestedAt: null },
      { $set: { deletionRequestedAt: now, purgeAt }, $inc: { sessionVersion: 1 } },
      { session },
    );
    if (result.matchedCount === 1) await Prediction.updateMany({ userId }, { $set: { purgeAt } }, { session });
  });
  invalidateLeaderboard();
  const user = await User.findById(userId, { deletionRequestedAt: 1, purgeAt: 1 }).lean();
  return user?.deletionRequestedAt && user.purgeAt ? { requestedAt: user.deletionRequestedAt, purgeAt: user.purgeAt } : null;
}

/**
 * Brings a pending account back exactly as it was (old sessions stay ended). False if it is not pending any more or
 * the recovery period is over. `googleId` links a Google account at the same time.
 */
export async function restoreAccount(userId: string | Types.ObjectId, now: Date = new Date(), googleId?: string): Promise<boolean> {
  let restored = false;
  await mongoose.connection.transaction(async (session) => {
    const result = await User.updateOne(
      // "purgeAt in the future" is part of the filter: the deadline counts, even if MongoDB has not deleted yet.
      { _id: userId, purgeAt: { $gt: now } },
      { $unset: { deletionRequestedAt: 1, purgeAt: 1 }, ...(googleId ? { $set: { googleId } } : {}) },
      { session },
    );
    restored = result.matchedCount === 1;
    if (restored) await Prediction.updateMany({ userId }, { $unset: { purgeAt: 1 } }, { session });
  });
  if (restored) invalidateLeaderboard();
  return restored;
}

/** Permanently deletes the user and everything that belongs to them. Cannot be undone. Safe to repeat. */
export async function deleteAccountNow(userId: string | Types.ObjectId): Promise<void> {
  await mongoose.connection.transaction(async (session) => {
    await Prediction.deleteMany({ userId }, { session });
    await User.deleteOne({ _id: userId }, { session });
  });
  invalidateLeaderboard();
}

/**
 * Call after writing a prediction. If the account was scheduled or deleted while that request was running, the new
 * row must not be left behind: it gets the same purge date, or is removed.
 */
export async function alignWithOwner(userId: string): Promise<void> {
  const owner = await User.findById(userId, { purgeAt: 1 }).lean();
  if (!owner) await Prediction.deleteMany({ userId });
  else if (owner.purgeAt) await Prediction.updateMany({ userId }, { $set: { purgeAt: owner.purgeAt } });
}

export interface SweepResult {
  accounts: number;
  orphanPredictions: number;
}

/** The backup for the TTL indexes: deletes whatever is overdue and repairs predictions that do not match their owner. */
export async function sweepDeletions(now: Date = new Date()): Promise<SweepResult> {
  const overdue = await User.find({ purgeAt: { $lte: now } }, { _id: 1 }).lean();
  for (const user of overdue) await deleteAccountNow(user._id);

  // Predictions whose owner no longer exists (the database deleted the user first, or something was removed by hand).
  const orphans = await Prediction.aggregate<{ _id: Types.ObjectId }>([
    { $group: { _id: "$userId" } },
    { $lookup: { from: User.collection.name, localField: "_id", foreignField: "_id", pipeline: [{ $project: { _id: 1 } }], as: "owner" } },
    { $match: { owner: { $size: 0 } } },
  ]);
  const removed = orphans.length ? (await Prediction.deleteMany({ userId: { $in: orphans.map((o) => o._id) } })).deletedCount : 0;

  // Predictions of a pending account that missed the purge date.
  const pending = await User.find({ purgeAt: { $gt: now } }, { purgeAt: 1 }).lean();
  for (const user of pending) await Prediction.updateMany({ userId: user._id, purgeAt: null }, { $set: { purgeAt: user.purgeAt } });

  return { accounts: overdue.length, orphanPredictions: removed };
}

const SWEEP_EVERY_MS = 60 * 60 * 1000;
let lastSweep = 0;

/** Runs the sweep at most once an hour. Never throws. (No cron job: it runs when the server starts or gets traffic.) */
export async function maybeSweep(now: Date = new Date()): Promise<void> {
  if (now.getTime() - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now.getTime();
  try {
    const result = await sweepDeletions(now);
    if (result.accounts || result.orphanPredictions) {
      console.log(`[deletion] sweep removed ${result.accounts} overdue account(s) and ${result.orphanPredictions} orphan prediction(s)`);
    }
  } catch (err) {
    console.error("[deletion] sweep failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * Without the TTL indexes accounts would silently never be deleted while the server sleeps, so check them at startup.
 * Returns the names of the collections where the index is missing.
 */
export async function missingTtlIndexes(): Promise<string[]> {
  const missing: string[] = [];
  for (const model of [User, Prediction]) {
    try {
      await model.init(); // waits until Mongoose has created the indexes
      const indexes = await model.collection.indexes();
      if (!indexes.some((i) => i.key.purgeAt === 1 && i.expireAfterSeconds === 0)) missing.push(model.collection.name);
    } catch (err) {
      console.error(`[deletion] could not check indexes of ${model.collection.name}:`, err instanceof Error ? err.message : err);
      missing.push(model.collection.name);
    }
  }
  return missing;
}
