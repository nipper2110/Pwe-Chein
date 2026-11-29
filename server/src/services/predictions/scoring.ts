/**
 * Lazy scoring. There is no background job (Render's free server sleeps): when someone opens the history or the
 * leaderboard, waiting predictions are scored in batches. One match list scores every prediction of every match in it,
 * so there is never one API call per prediction.
 */
import { captureStale } from "../../middleware/staleTracking.js";
import { Prediction } from "../../models/Prediction.js";
import type { Fixture } from "../footballTypes.js";
import { provider } from "../provider.js";
import { invalidateLeaderboard } from "./leaderboard.js";
import { SCORE_AFTER_MS, decide, pointsFor, retryDelayMs, type Decision } from "./rules.js";

/** At most one scoring run per this time. */
export const RUN_EVERY_MS = 5 * 60_000;
/** Match lists and lookups per run. Cached lists count too, so we never use more of the 10 per minute than this. */
export const MAX_REQUESTS_PER_RUN = 2;
/** Of those, lookups of a single match (only for matches that moved out of their list). */
export const MAX_LOOKUPS_PER_RUN = 1;

interface DueMatch {
  _id: number; // the match id
  kickoff: Date;
  checkCount: number;
}

let lastRun = 0;
let running: Promise<void> | null = null;

/** Score what can be scored. Never throws: if the provider is unavailable, predictions simply stay waiting. */
export function settlePredictions(now: Date = new Date()): Promise<void> {
  if (running) return running; // several visitors at once share one run
  if (now.getTime() - lastRun < RUN_EVERY_MS) return Promise.resolve();
  lastRun = now.getTime();
  running = run(now)
    .catch((err: unknown) => console.error("[predictions] scoring failed:", err instanceof Error ? err.message : err))
    .finally(() => {
      running = null;
    });
  return running;
}

/** Waits a short while for scoring, then lets the page answer with what there is (scoring carries on). */
export async function settleWithin(waitMs = 4_000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([settlePredictions(), new Promise<void>((done) => (timer = setTimeout(done, waitMs)))]);
  clearTimeout(timer);
}

/** For tests: forget when the last run happened. */
export function resetScoringThrottle(): void {
  lastRun = 0;
}

async function run(now: Date): Promise<void> {
  const due = await Prediction.aggregate<DueMatch>([
    {
      $match: {
        provider: provider.id,
        status: "pending",
        kickoff: { $lte: new Date(now.getTime() - SCORE_AFTER_MS) },
        $or: [{ nextCheckAt: null }, { nextCheckAt: { $lte: now } }],
      },
    },
    { $group: { _id: "$matchId", kickoff: { $min: "$kickoff" }, checkCount: { $max: "$checkCount" } } },
    { $sort: { kickoff: 1, _id: 1 } },
    { $limit: 200 },
  ]);

  const blocks = new Map<string, { matches: Map<number, Fixture>; stale: boolean } | null>();
  let requests = 0;
  let lookups = 0;

  for (const item of due) {
    const block = provider.blockFor(item.kickoff, now);
    if (!blocks.has(block.key)) {
      if (requests >= MAX_REQUESTS_PER_RUN) continue;
      requests++;
      try {
        const { value, stale } = await captureStale(() => block.load());
        blocks.set(block.key, { matches: new Map(value.map((m) => [m.fixture.id, m])), stale });
      } catch (err) {
        blocks.set(block.key, null);
        console.error("[predictions] match list unavailable:", err instanceof Error ? err.message : err);
      }
    }
    const loaded = blocks.get(block.key);
    if (!loaded) continue;

    let match: Fixture | null = loaded.matches.get(item._id) ?? null;
    let stale = loaded.stale;
    if (!match) {
      // Not in its week any more (moved to another date). Ask for this one match, if the budget allows.
      if (lookups >= MAX_LOOKUPS_PER_RUN || requests >= MAX_REQUESTS_PER_RUN) continue;
      lookups++;
      requests++;
      try {
        ({ value: match, stale } = await captureStale(() => provider.findMatch(item._id)));
      } catch (err) {
        console.error("[predictions] match lookup unavailable:", err instanceof Error ? err.message : err);
        continue;
      }
    }
    const decision = decide(match, item.kickoff, now, stale);
    await apply(item, decision, now);
    if (decision.type !== "wait") invalidateLeaderboard();
  }
}

/** Writes one decision to every waiting prediction of a match. Only "pending" rows change, so repeating is safe. */
async function apply(item: DueMatch, decision: Decision, now: Date): Promise<void> {
  const pending = { provider: provider.id, matchId: item._id, status: "pending" as const };

  if (decision.type === "void") {
    await Prediction.updateMany(pending, { $set: { status: "void", voidReason: decision.reason, scoredAt: now }, $unset: { nextCheckAt: 1 } });
    return;
  }

  if (decision.type === "wait") {
    const moved = decision.kickoff && decision.kickoff.getTime() !== item.kickoff.getTime();
    await Prediction.updateMany(pending, {
      $set: {
        nextCheckAt: new Date(now.getTime() + retryDelayMs(decision.problem, item.checkCount)),
        checkCount: decision.problem ? item.checkCount + 1 : 0,
        ...(moved ? { kickoff: decision.kickoff } : {}),
      },
    });
    return;
  }

  const { score, kickoff } = decision;
  // Fair play, checked again with the FINAL kick-off time: a match may have been moved earlier than we knew when
  // the prediction was saved. Anything saved at or after the real kick-off does not count.
  await Prediction.updateMany(
    { ...pending, submittedAt: { $gte: kickoff } },
    { $set: { status: "void", voidReason: "late", kickoff, scoredAt: now }, $unset: { nextCheckAt: 1 } },
  );

  // Everyone with the same guess gets the same points: one update per different guess, not one per user.
  const guesses = await Prediction.aggregate<{ _id: { home: number; away: number } }>([
    { $match: { ...pending, submittedAt: { $lt: kickoff } } },
    { $group: { _id: { home: "$home", away: "$away" } } },
  ]);
  if (guesses.length === 0) return;

  await Prediction.bulkWrite(
    guesses.map(({ _id: guess }) => {
      const points = pointsFor(guess, score);
      return {
        updateMany: {
          filter: { ...pending, home: guess.home, away: guess.away, submittedAt: { $lt: kickoff } },
          update: {
            $set: {
              status: "scored" as const,
              result: { home: score.home, away: score.away },
              includesExtraTime: score.includesExtraTime,
              points,
              exact: points === 3,
              kickoff,
              scoredAt: now,
            },
            $unset: { nextCheckAt: 1 },
          },
        },
      };
    }),
  );
}
