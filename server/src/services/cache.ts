import { markStale } from "../middleware/staleTracking.js";
import { CacheEntry } from "../models/CacheEntry.js";
import { ApiUnavailableError } from "../utils/httpError.js";

/** The cache used by every data provider: MongoDB TTL cache, stale fallback and request de-duplication. */

// Cache lifetimes in seconds (from CLAUDE.md).
export const TTL = {
  STATIC: 24 * 60 * 60, // leagues, teams, players
  STANDINGS: 6 * 60 * 60, // standings, top scorers
  FIXTURES: 60 * 60, // today's fixtures when nothing is live
  FIXTURES_PAST: 7 * 24 * 60 * 60, // finished days never change
  FIXTURES_FUTURE: 6 * 60 * 60, // future days only change if a match is rescheduled
  FIXTURES_TODAY_LIVE: 5 * 60, // today while a match is being played
  LIVE: 60, // live matches
  FINISHED_MATCH: 7 * 24 * 60 * 60, // lineups, events, statistics of finished matches
} as const;

/** How long expired entries are kept (for the "saved data" fallback) before MongoDB deletes them. */
export const STALE_KEEP_SECONDS = 7 * 24 * 60 * 60;

export const usage = {
  realApiCalls: 0, // calls that used quota since the server started
  cacheHits: 0,
  staleServed: 0, // answers made from saved-but-expired data because the provider was unavailable
  calls: [] as { endpoint: string; at: string }[], // last 20 real calls
};

/** Count and log one real request to the data provider. */
export function recordRealCall(provider: string, label: string): void {
  usage.realApiCalls++;
  usage.calls = [{ endpoint: label, at: new Date().toISOString() }, ...usage.calls].slice(0, 20);
  console.log(`[${provider}] REAL CALL #${usage.realApiCalls} GET ${label} (uses 1 quota)`);
}

// If two users ask for the same data at once, share one request instead of wasting two.
const inFlight = new Map<string, Promise<{ data: unknown; stale: boolean }>>();

// The CacheEntry model requires `data`, so "nothing there" (null) is saved as this marker.
const NOT_AVAILABLE = "__not_available__";
const unwrap = <T>(data: unknown): T => (data === NOT_AVAILABLE ? null : data) as T;

/**
 * Cache-first load. Checks MongoDB; only runs `load` (the real API call) when there is no fresh entry.
 *  - Fresh entry: returned, no API call.
 *  - No fresh entry: ONE shared call (identical concurrent requests wait for the same one).
 *  - If the call is not possible (circuit breaker open, rate limit) or fails, and an expired entry still exists,
 *    that "stale" entry is returned (and the response gets the X-Data-Stale header).
 * Errors are never cached. (`null` returned by `load`, meaning "not available", IS cached.)
 */
export async function cached<T>(
  key: string,
  // A number, or a function that picks the TTL after looking at the fresh data.
  ttl: number | ((data: T) => number),
  load: () => Promise<T>,
): Promise<T> {
  const entry = await CacheEntry.findOne({ key }).lean();
  const freshUntil = entry ? (entry.freshUntil ?? entry.expiresAt) : null; // old entries have no freshUntil
  if (entry && freshUntil && freshUntil.getTime() > Date.now()) {
    usage.cacheHits++;
    console.log(`[cache] HIT  ${key}`);
    return unwrap<T>(entry.data);
  }

  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        const data = await load();
        const ttlSeconds = typeof ttl === "function" ? ttl(data) : ttl;
        const fresh = Date.now() + ttlSeconds * 1000;
        await CacheEntry.updateOne(
          { key },
          { key, data: data ?? NOT_AVAILABLE, freshUntil: new Date(fresh), expiresAt: new Date(fresh + STALE_KEEP_SECONDS * 1000) },
          { upsert: true },
        );
        return { data: data as unknown, stale: false };
      } catch (err) {
        if (!entry) throw err;
        // Real failures are logged here; a blocked call (breaker open) is silent because the breaker already said so.
        if (!(err instanceof ApiUnavailableError && err.quiet)) {
          console.error(`[cache] ${key} could not be refreshed, serving saved data:`, err instanceof Error ? err.message : err);
        }
        return { data: entry.data as unknown, stale: true };
      }
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }

  const result = await pending;
  if (result.stale) {
    usage.staleServed++;
    markStale();
  }
  return unwrap<T>(result.data);
}
