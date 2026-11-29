import { config } from "../config.js";
import { ApiUnavailableError, UpstreamError } from "../utils/httpError.js";
import { todayIn } from "../utils/timezone.js";
import { TTL, cached, recordRealCall } from "./cache.js";
import { CircuitBreaker } from "./circuitBreaker.js";
import {
  COMPETITIONS, competitionById, emblemUrl, mapFixtures, mapMatchDetail, mapScorers, mapStandings, mapTeamInfo,
  type FdMatch, type FdScorers, type FdStandings, type FdTeamDetail,
} from "./footballDataMap.js";
import type { Fixture, MatchDetail, StandingRow, TeamInfo, TeamPage, TopScorer } from "./footballTypes.js";
import type { FootballProvider, MatchBlock } from "./provider.js";
import { RateLimiter } from "./rateLimiter.js";

/** The football-data.org (v4, free tier) adapter. The ONLY file that talks to football-data.org. */

const BASE_URL = "https://api.football-data.org/v4";
const NAME = "football-data.org";

/** Free tier: 10 requests per minute. The extra second is a safety margin for clock differences. */
export const REQUESTS_PER_MINUTE = 10;
export const limiter = new RateLimiter(REQUESTS_PER_MINUTE, 61_000, 15_000);
export const breaker = new CircuitBreaker(Date.now, (line) => console.log(line), NAME);

/**
 * One real request, protected by the circuit breaker and our rate limiter.
 * Returns null for "not found" (404) and "not in your plan" (403): that is an answer, not an outage.
 */
async function call<T>(path: string): Promise<T | null> {
  if (!config.FOOTBALL_DATA_KEY) throw new Error("FOOTBALL_DATA_KEY is missing in server/.env");
  if (!breaker.acquire()) throw new ApiUnavailableError("circuit breaker is open", true);

  try {
    await limiter.acquire();
    // The breaker may have opened while we were waiting for a free slot.
    const state = breaker.snapshot();
    if (state.open && state.until && Date.parse(state.until) > Date.now()) {
      throw new ApiUnavailableError("circuit breaker is open", true);
    }
    recordRealCall("football-data", path);

    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        headers: { "X-Auth-Token": config.FOOTBALL_DATA_KEY },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ApiUnavailableError(`${NAME} could not be reached (${path})`);
    }

    const remaining = res.headers.get("x-requests-available-minute") ?? res.headers.get("x-requestsavailable");
    const reset = Number(res.headers.get("x-requestcounter-reset") ?? 0);
    if (remaining !== null) limiter.report(Number(remaining), reset);

    if (res.status === 429) {
      const minutes = Math.max(1, Math.ceil(reset / 60));
      breaker.trip(minutes, `${NAME} answered HTTP 429 (too many requests)`);
      throw new ApiUnavailableError(`${NAME} rate limit reached (${path})`);
    }
    if (res.status === 403 || res.status === 404) {
      console.log(`[football-data] ${res.status} for ${path}: not available`);
      breaker.onSuccess();
      return null;
    }

    const body = (await res.json().catch(() => null)) as (T & { error?: unknown; message?: string }) | null;
    if (!res.ok) {
      const message = String(body?.message ?? body?.error ?? "");
      // A bad or blocked key: no request can work, so stop asking for a while.
      if (res.status === 401 || (res.status === 400 && /token/i.test(message))) {
        breaker.trip(config.API_BREAKER_ACCESS_MINUTES, `${NAME} rejected the API key (HTTP ${res.status}). Check FOOTBALL_DATA_KEY`);
        throw new ApiUnavailableError(`${NAME} rejected the API key`);
      }
      if (res.status === 400) {
        breaker.onSuccess();
        throw new UpstreamError(`${NAME} refused ${path}: ${message}`);
      }
      throw new ApiUnavailableError(`${NAME} responded with HTTP ${res.status} (${path})`);
    }
    if (!body) throw new ApiUnavailableError(`${NAME} sent an unreadable answer (${path})`);
    breaker.onSuccess();
    return body;
  } catch (err) {
    breaker.onFailure(); // lets the next caller try again if this was the half-open test call
    throw err;
  }
}

/** Cache keys start with "fd:" so they never collide with the other provider's entries. */
const load = <T>(key: string, ttl: number | ((data: T) => number), fetcher: () => Promise<T>): Promise<T> =>
  cached<T>(`fd:${key}`, ttl, fetcher);

// ---------- fixtures ----------

const LIVE = new Set(["LIVE", "HT", "ET", "P"]);
const FINISHED = new Set(["FT", "AET", "PEN", "AWD"]);
const WAITING = new Set(["NS", "TBD"]);

const DAY_MS = 86_400_000;
export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * Which UTC days to ask for, to cover the visitor's `date` in ANY time zone (UTC-12 to UTC+14).
 * Everything near today comes from ONE shared week-long request: yesterday, today, tomorrow and the live list,
 * for every time zone. With only 10 requests per minute that matters a lot.
 * (`to` is excluded, as in their API.)
 */
export function matchWindow(date: string, now: Date = new Date()): { from: string; to: string } {
  const today = now.toISOString().slice(0, 10);
  const near = date >= addDays(today, -2) && date <= addDays(today, 2);
  return near ? { from: addDays(today, -3), to: addDays(today, 4) } : { from: addDays(date, -1), to: addDays(date, 2) };
}

/**
 * How long a list of matches stays fresh:
 *  - a match is live: 60 seconds
 *  - kick-off time has passed but they still say "not started" (their free data is delayed): 2 minutes
 *  - otherwise 1 hour, but never past the next kick-off
 */
export function liveAwareTtl(fixtures: Fixture[], now: number = Date.now()): number {
  if (fixtures.some((f) => LIVE.has(f.fixture.status.short))) return TTL.LIVE;
  let ttl: number = TTL.FIXTURES;
  for (const f of fixtures) {
    if (!WAITING.has(f.fixture.status.short)) continue;
    const untilKickoff = (Date.parse(f.fixture.date) - now) / 1000;
    if (untilKickoff > 0) ttl = Math.min(ttl, Math.max(TTL.LIVE, Math.ceil(untilKickoff)));
    else if (untilKickoff > -3 * 60 * 60 && f.fixture.status.short === "NS") ttl = Math.min(ttl, 2 * 60);
  }
  return ttl;
}

export function windowTtl(window: { from: string; to: string }, fixtures: Fixture[], now: Date = new Date()): number {
  const today = now.toISOString().slice(0, 10);
  if (window.from > addDays(today, 1)) return TTL.FIXTURES_FUTURE;
  if (window.to <= addDays(today, -1) && fixtures.every((f) => FINISHED.has(f.fixture.status.short))) return TTL.FIXTURES_PAST;
  return liveAwareTtl(fixtures, now.getTime());
}

const codes = COMPETITIONS.map((c) => c.code).join(",");

function loadWindow(window: { from: string; to: string }): Promise<Fixture[]> {
  const path = `/matches?competitions=${codes}&dateFrom=${window.from}&dateTo=${window.to}`;
  return load<Fixture[]>(path, (data) => windowTtl(window, data), async () => {
    const body = await call<{ matches?: FdMatch[] }>(path);
    if (!body) throw new UpstreamError(`${NAME} did not allow the match list`);
    return mapFixtures(body.matches ?? []);
  });
}

async function getFixturesByDate(date: string, timezone: string): Promise<Fixture[]> {
  const all = await loadWindow(matchWindow(date));
  return all.filter((f) => todayIn(timezone, new Date(f.fixture.date)) === date);
}

/** Live matches come from the same cached week, so they cost no extra request. */
async function getLiveFixtures(): Promise<Fixture[]> {
  const all = await loadWindow(matchWindow(new Date().toISOString().slice(0, 10)));
  return all.filter((f) => LIVE.has(f.fixture.status.short));
}

// ---------- match blocks for the prediction game ----------

const utcDay = (date: Date): string => date.toISOString().slice(0, 10);

function block(window: { from: string; to: string }): MatchBlock {
  return { key: `${window.from}:${window.to}`, load: () => loadWindow(window) };
}

/** The week after the "near" window. Together they hold every match of the next 7 days. */
const laterWindow = (today: string) => ({ from: addDays(today, 4), to: addDays(today, 11) });

function upcomingBlocks(now: Date = new Date()): MatchBlock[] {
  const today = utcDay(now);
  return [block(matchWindow(today, now)), block(laterWindow(today))];
}

/** The block holding a kick-off. Recent dates reuse the week the home page already caches. */
export function blockFor(kickoff: Date, now: Date = new Date()): MatchBlock {
  const day = utcDay(kickoff);
  const today = utcDay(now);
  for (const window of [matchWindow(today, now), laterWindow(today)]) {
    if (day >= window.from && day < window.to) return block(window);
  }
  // Older dates use fixed 7-day blocks, so every match of the same week shares one cached request.
  const first = Math.floor(kickoff.getTime() / DAY_MS / 7) * 7;
  const from = utcDay(new Date(first * DAY_MS));
  return block({ from, to: addDays(from, 7) });
}

// ---------- standings & top scorers ----------

async function getStandings(leagueId: number): Promise<StandingRow[][]> {
  const code = competitionById(leagueId)?.code;
  if (!code) return [];
  const path = `/competitions/${code}/standings`;
  const data = await load<StandingRow[][] | null>(path, (d) => (d ? TTL.STANDINGS : TTL.FIXTURES), async () => {
    const body = await call<FdStandings>(path);
    return body ? mapStandings(body) : null; // 404: a cup without a table
  });
  return data ?? [];
}

/** An empty list when the plan does not include scorers; the page then hides that section. */
async function getTopScorers(leagueId: number): Promise<TopScorer[]> {
  const code = competitionById(leagueId)?.code;
  if (!code) return [];
  const path = `/competitions/${code}/scorers?limit=20`;
  const data = await load<TopScorer[] | null>(path, TTL.STANDINGS, async () => {
    const body = await call<FdScorers>(path);
    return body ? mapScorers(body) : null;
  });
  return data ?? [];
}

// ---------- match & team ----------

async function getMatch(matchId: number): Promise<MatchDetail | null> {
  const path = `/matches/${matchId}`;
  return load<MatchDetail | null>(
    path,
    (match) => {
      if (!match) return 5 * 60; // remember "not found" only briefly
      return FINISHED.has(match.fixture.status.short) ? TTL.FINISHED_MATCH : liveAwareTtl([match]);
    },
    async () => {
      const body = await call<FdMatch>(path);
      return body ? mapMatchDetail(body) : null;
    },
  );
}

async function getTeamInfo(teamId: number): Promise<TeamInfo | null> {
  const path = `/teams/${teamId}`;
  return load<TeamInfo | null>(path, (info) => (info ? TTL.STATIC : TTL.FIXTURES), async () => {
    const body = await call<FdTeamDetail>(path);
    return body ? mapTeamInfo(body) : null;
  });
}

/** Team info + the current season's matches (recent results and next fixtures). No season statistics. */
async function getTeam(teamId: number): Promise<TeamPage | null> {
  const info = await getTeamInfo(teamId);
  if (!info) return null;

  const path = `/teams/${teamId}/matches`;
  const matches = await load<Fixture[]>(path, (data) => liveAwareTtl(data), async () => {
    const body = await call<{ matches?: FdMatch[] }>(path);
    return mapFixtures(body?.matches ?? []);
  });
  const byDate = (a: Fixture, b: Fixture): number => a.fixture.date.localeCompare(b.fixture.date);
  return {
    ...info,
    season: null, // always the current season
    summary: null,
    recent: matches.filter((f) => FINISHED.has(f.fixture.status.short)).sort(byDate).reverse().slice(0, 5),
    upcoming: matches.filter((f) => WAITING.has(f.fixture.status.short)).sort(byDate).slice(0, 5),
  };
}

export const footballDataProvider: FootballProvider = {
  id: "footballdata",
  name: NAME,
  url: "https://www.football-data.org",
  leagues: COMPETITIONS.map((c) => ({ id: c.id, name: c.name, logo: emblemUrl(c.code) })),
  features: { events: false, lineups: false, statistics: false, delayedScores: true },
  season: null,
  getFixturesByDate,
  getLiveFixtures,
  getStandings,
  getTopScorers,
  getMatch,
  getTeam,
  getTeamInfo,
  upcomingBlocks,
  blockFor,
  findMatch: getMatch,
  // Their API has no free "status" call, so this reports our own counter and sends nothing.
  getStatus: async () => ({ plan: "free", requestsPerMinute: REQUESTS_PER_MINUTE, requestsAvailableNow: limiter.available() }),
  breakerSnapshot: () => breaker.snapshot(),
};
