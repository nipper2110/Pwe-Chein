import { captureStale } from "../../middleware/staleTracking.js";
import { Prediction, type IPrediction } from "../../models/Prediction.js";
import type { Fixture } from "../footballTypes.js";
import { provider } from "../provider.js";
import { lockReason } from "./rules.js";

export type SaveResult =
  | { ok: true; prediction: IPrediction }
  | { ok: false; reason: "not_open" | "locked" | "too_early" };

/**
 * The match as the PROVIDER describes it (through the cache). The browser only sends a match id and a score:
 * kick-off time, teams and status never come from the client. Looks only in shared match lists, so asking for
 * made-up ids costs no extra requests.
 */
async function findUpcomingMatch(matchId: number, now: Date): Promise<Fixture | null> {
  let failure: unknown = null;
  for (const block of provider.upcomingBlocks(now)) {
    try {
      const { value } = await captureStale(() => block.load());
      const match = value.find((m) => m.fixture.id === matchId);
      if (match) return match;
    } catch (err) {
      failure = err;
    }
  }
  // "We could not look" is not the same as "there is no such match".
  if (failure) throw failure;
  return null;
}

const isDuplicateKey = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === 11000;

/** Create or change one user's prediction, if the match is still open. */
export async function savePrediction(
  userId: string,
  matchId: number,
  guess: { home: number; away: number },
  clock: () => Date = () => new Date(),
): Promise<SaveResult> {
  const match = await findUpcomingMatch(matchId, clock());
  if (!match) return { ok: false, reason: "not_open" };

  // Read the time AFTER loading the match: loading can take a few seconds, and kick-off may pass meanwhile.
  const now = clock();
  const locked = lockReason(match, now);
  if (locked) return { ok: false, reason: locked };

  const { league, teams } = match;
  const write = () =>
    Prediction.findOneAndUpdate(
      // "pending" is part of the filter: a scored or cancelled prediction can never be changed.
      { userId, provider: provider.id, matchId, status: "pending" },
      {
        $set: {
          home: guess.home,
          away: guess.away,
          kickoff: new Date(match.fixture.date),
          submittedAt: now,
          match: {
            competition: { id: league.id, name: league.name, logo: league.logo },
            home: teams.home,
            away: teams.away,
          },
          checkCount: 0,
        },
        $unset: { nextCheckAt: 1 },
      },
      { upsert: true, returnDocument: "after", runValidators: true },
    ).lean<IPrediction>();

  // A "duplicate key" means a row already exists that our filter did not match: either another request created it a
  // moment ago (trying again updates it) or it is already scored/void (it stays locked).
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const prediction = await write();
      if (prediction) return { ok: true, prediction };
    } catch (err) {
      if (!isDuplicateKey(err)) throw err;
    }
  }
  return { ok: false, reason: "locked" };
}
