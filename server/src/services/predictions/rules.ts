/** The rules of the prediction game as pure functions: no database, no network, easy to test. */
import type { VoidReason } from "../../models/Prediction.js";
import type { FinalScore, Fixture } from "../footballTypes.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** People can predict matches kicking off within this time. */
export const PREDICTION_HORIZON_MS = 7 * DAY;
/** A match cannot be over sooner than this after kick-off, so we do not look before. */
export const SCORE_AFTER_MS = 105 * MINUTE;
/** A postponed, suspended or lost match with no new date is cancelled for the game after this. */
export const POSTPONED_LIMIT_MS = 14 * DAY;
/** A finished match that still has no usable score is cancelled for the game after this. */
export const NO_SCORE_LIMIT_MS = 7 * DAY;

const NOT_STARTED = new Set(["NS", "TBD"]);
const FINISHED = new Set(["FT", "AET", "PEN"]);
const IN_PLAY = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE"]);

interface Score {
  home: number;
  away: number;
}

/** Exact score 3, right result and goal difference 2, right result only 1, otherwise 0. */
export function pointsFor(prediction: Score, result: Score): 0 | 1 | 2 | 3 {
  if (prediction.home === result.home && prediction.away === result.away) return 3;
  const predicted = prediction.home - prediction.away;
  const actual = result.home - result.away;
  if (Math.sign(predicted) !== Math.sign(actual)) return 0;
  return predicted === actual ? 2 : 1;
}

/** Why a prediction cannot be saved right now, or null if it can. `now` is the SERVER's time. */
export function lockReason(match: Fixture, now: Date): "locked" | "too_early" | null {
  const untilKickoff = Date.parse(match.fixture.date) - now.getTime();
  if (!NOT_STARTED.has(match.fixture.status.short) || !(untilKickoff > 0)) return "locked";
  return untilKickoff > PREDICTION_HORIZON_MS ? "too_early" : null;
}

export type Decision =
  | { type: "score"; score: FinalScore; kickoff: Date }
  | { type: "void"; reason: VoidReason }
  /** Try again later. `problem` waits longer each time. `kickoff` is a new kick-off time to remember. */
  | { type: "wait"; problem: boolean; kickoff?: Date };

/**
 * What to do with the waiting predictions of one match.
 * @param match     the provider's current data, or null if it does not know the match
 * @param kickoff   the kick-off time we have stored
 * @param stale     the data is an old saved copy: only a finished result may be trusted
 */
export function decide(match: Fixture | null, kickoff: Date, now: Date, stale: boolean): Decision {
  if (!match) {
    if (!stale && now.getTime() - kickoff.getTime() > POSTPONED_LIMIT_MS) return { type: "void", reason: "unavailable" };
    return { type: "wait", problem: true };
  }
  const status = match.fixture.status.short;
  const latest = new Date(match.fixture.date);
  const since = now.getTime() - latest.getTime();

  if (FINISHED.has(status)) {
    if (match.finalScore) return { type: "score", score: match.finalScore, kickoff: latest };
    if (!stale && since > NO_SCORE_LIMIT_MS) return { type: "void", reason: "no_score" };
    return { type: "wait", problem: true };
  }
  if (stale) return { type: "wait", problem: true };
  if (status === "CANC" || status === "ABD") return { type: "void", reason: "cancelled" };
  if (status === "AWD" || status === "WO") return { type: "void", reason: "awarded" }; // not decided by play
  // A confirmed new date: keep waiting (and people may change their prediction until then).
  if (NOT_STARTED.has(status) && since < 0) return { type: "wait", problem: false, kickoff: latest };
  // Postponed, suspended, or never updated. `latest` is the original date unless a new one was announced.
  if (since > POSTPONED_LIMIT_MS) return { type: "void", reason: "postponed" };
  return { type: "wait", problem: !IN_PLAY.has(status), kickoff: latest };
}

/** 10 minutes normally; for problems 10, 20, 40 ... minutes, at most one day. */
export function retryDelayMs(problem: boolean, previousProblems: number): number {
  return problem ? Math.min(10 * MINUTE * 2 ** Math.min(previousProblems, 10), DAY) : 10 * MINUTE;
}
