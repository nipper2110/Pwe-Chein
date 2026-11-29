import { config } from "../config.js";
import { ApiUnavailableError, UpstreamError } from "../utils/httpError.js";
import { todayIn, toApiTimeZone } from "../utils/timezone.js";
import { TTL, cached, recordRealCall } from "./cache.js";
import { breaker } from "./circuitBreaker.js";
import type {
  Fixture, MatchDetail, StandingRow, TeamInfo, TeamPage, TeamSummary, TopScorer,
} from "./footballTypes.js";
import type { FootballProvider, MatchBlock } from "./provider.js";

/** The API-Football adapter. The ONLY file that talks to API-Football. Used when DATA_PROVIDER=apifootball. */

const BASE_URL = "https://v3.football.api-sports.io";

interface ApiEnvelope<T> {
  errors: unknown;
  response: T;
}

// API-Football can return errors inside the body even with HTTP 200.
function hasApiErrors(errors: unknown): boolean {
  if (Array.isArray(errors)) return errors.length > 0;
  if (errors && typeof errors === "object") return Object.keys(errors).length > 0;
  return false;
}

/**
 * Which errors mean "stop calling for a while"? Only problems with the ACCOUNT, not with one request:
 *  - `access`: account suspended / no access (long cooldown)
 *  - `requests`, `rateLimit`, `token`: daily or per-minute limit reached, or a bad key (normal cooldown)
 * Other errors (e.g. `plan`: "the free plan does not include this season") only fail that one request,
 * so they must not switch off the whole site.
 */
export function breakerCooldownMinutes(errors: unknown): number | null {
  if (!errors || typeof errors !== "object" || Array.isArray(errors)) return null;
  const keys = Object.keys(errors);
  if (keys.includes("access")) return config.API_BREAKER_ACCESS_MINUTES;
  if (keys.some((k) => k === "requests" || k === "rateLimit" || k === "token")) return config.API_BREAKER_MINUTES;
  return null;
}

/**
 * The only place that talks to API-Football. It obeys the circuit breaker:
 * while the breaker is open this throws ApiUnavailableError WITHOUT sending anything.
 */
async function callApi<T>(endpoint: string, query: string, label: string, countsQuota: boolean): Promise<ApiEnvelope<T>> {
  if (!config.API_FOOTBALL_KEY) {
    throw new Error("API_FOOTBALL_KEY is missing in server/.env");
  }
  if (!breaker.acquire()) throw new ApiUnavailableError("circuit breaker is open", true);

  if (countsQuota) {
    recordRealCall("api-football", label);
  } else {
    console.log(`[api-football] GET ${label} (free, no quota)`);
  }

  try {
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${endpoint}${query}`, { headers: { "x-apisports-key": config.API_FOOTBALL_KEY } });
    } catch {
      throw new ApiUnavailableError(`API-Football ${endpoint} could not be reached`);
    }
    if (!res.ok) {
      if (res.status === 429) breaker.trip(config.API_BREAKER_MINUTES, "API-Football answered HTTP 429 (too many requests)");
      if (res.status === 401 || res.status === 403) {
        breaker.trip(config.API_BREAKER_ACCESS_MINUTES, `API-Football answered HTTP ${res.status} (access denied)`);
      }
      throw new ApiUnavailableError(`API-Football ${endpoint} responded with HTTP ${res.status}`);
    }

    let body: ApiEnvelope<T>;
    try {
      body = (await res.json()) as ApiEnvelope<T>;
    } catch {
      throw new ApiUnavailableError(`API-Football ${endpoint} sent an unreadable answer`);
    }
    if (hasApiErrors(body.errors)) {
      const detail = JSON.stringify(body.errors);
      const cooldown = breakerCooldownMinutes(body.errors);
      if (cooldown !== null) {
        breaker.trip(cooldown, `API-Football reported ${detail}`);
        throw new ApiUnavailableError(`API-Football error on ${endpoint}: ${detail}`);
      }
      breaker.onSuccess(); // the provider answered and the account is fine: only this request was wrong
      throw new UpstreamError(`API-Football error on ${endpoint}: ${detail}`);
    }
    breaker.onSuccess();
    return body;
  } catch (err) {
    breaker.onFailure(); // lets the next caller try again if this was the half-open test call
    throw err;
  }
}

/** Cache-first API-Football request. See `cached` in cache.ts for the caching rules. */
export async function cachedFetch<T>(
  endpoint: string,
  params: Record<string, string | number>,
  ttl: number | ((data: T) => number),
): Promise<T> {
  const query = new URLSearchParams(
    Object.entries(params)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  const key = `${endpoint}?${query}`;
  return cached<T>(key, ttl, async () => (await callApi<T>(endpoint, query ? `?${query}` : "", key, true)).response);
}

/** Calls /status. This endpoint does NOT use daily quota, so it is never cached. */
async function getApiStatus(): Promise<Record<string, unknown>> {
  const body = await callApi<{
    subscription?: { plan?: string };
    requests?: { current?: number; limit_day?: number };
  }>("/status", "", "/status", false);

  const data = Array.isArray(body.response) ? {} : body.response;
  const current = data.requests?.current ?? 0;
  const limit = data.requests?.limit_day ?? 0;
  return {
    plan: data.subscription?.plan ?? "unknown",
    requestsToday: current,
    requestsLimit: limit,
    requestsRemaining: Math.max(limit - current, 0),
  };
}

// ---------- Fixtures (Phase 3) ----------

export const SUPPORTED_LEAGUES: Record<number, string> = {
  39: "Premier League",
  140: "La Liga",
  135: "Serie A",
  78: "Bundesliga",
  61: "Ligue 1",
  2: "Champions League",
};

function onlySupported(fixtures: Fixture[]): Fixture[] {
  return fixtures.filter((f) => f.league.id in SUPPORTED_LEAGUES);
}

const LIVE_STATUSES = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT"]);

/**
 * How long to cache a day's fixtures, based on the date:
 * - past day: 7 days (finished, never changes)
 * - future day: 6 hours
 * - today: 5 minutes if one of our matches is live, otherwise 1 hour
 * "Today" is the current date in the user's time zone, because `date` is a date in that zone.
 */
export function fixturesTtl(date: string, fixtures: Fixture[], timezone: string, now: Date = new Date()): number {
  const today = todayIn(timezone, now);
  if (date < today) return TTL.FIXTURES_PAST;
  if (date > today) return TTL.FIXTURES_FUTURE;
  const anyLive = onlySupported(fixtures).some((f) => LIVE_STATUSES.has(f.fixture.status.short));
  return anyLive ? TTL.FIXTURES_TODAY_LIVE : TTL.FIXTURES;
}

/**
 * All fixtures on a date (YYYY-MM-DD) in the given time zone. Cache time depends on the date.
 * The time zone is part of the request params, so it is part of the cache key too:
 * "2026-11-24 in Asia/Yangon" and "2026-11-24 in UTC" are different lists of matches.
 */
export async function getFixturesByDate(date: string, timezone: string): Promise<Fixture[]> {
  // The API (and the cache key) get the spelling API-Football knows; our own "today" logic keeps the browser's name.
  const all = await cachedFetch<Fixture[]>("/fixtures", { date, timezone: toApiTimeZone(timezone) }, (data) => fixturesTtl(date, data, timezone));
  return onlySupported(all);
}

/** Matches being played right now in our 6 leagues, cached only 60 seconds. */
export async function getLiveFixtures(): Promise<Fixture[]> {
  const live = Object.keys(SUPPORTED_LEAGUES).join("-");
  return cachedFetch<Fixture[]>("/fixtures", { live }, TTL.LIVE);
}

// ---------- Standings & top scorers (Phase 4) ----------

export interface StandingsResult {
  league: { id: number; name: string; logo: string; season: number; standings: StandingRow[][] };
}

/** League table(s) for the configured SEASON, cached 6 hours. Some leagues have several groups. */
export async function getStandings(leagueId: number): Promise<StandingRow[][]> {
  const data = await cachedFetch<StandingsResult[]>(
    "/standings",
    { league: leagueId, season: config.SEASON },
    TTL.STANDINGS,
  );
  return data[0]?.league.standings ?? [];
}

/** Top 20 scorers for the configured SEASON, cached 6 hours. */
export function getTopScorers(leagueId: number): Promise<TopScorer[]> {
  return cachedFetch<TopScorer[]>("/players/topscorers", { league: leagueId, season: config.SEASON }, TTL.STANDINGS);
}

// ---------- Match details (Phase 5) ----------

const FINISHED_STATUSES = new Set(["FT", "AET", "PEN"]);

/** Finished matches never change (7 days). Live: 60s. Anything else (not started etc.): 1 hour. */
function matchTtl(data: MatchDetail[]): number {
  const status = data[0]?.fixture.status.short;
  if (!status) return 5 * 60; // unknown id: remember "not found" only briefly
  if (FINISHED_STATUSES.has(status)) return TTL.FINISHED_MATCH;
  if (LIVE_STATUSES.has(status)) return TTL.LIVE;
  return TTL.FIXTURES;
}

/**
 * One match with its events, lineups and statistics. A single API request returns all of them.
 * Returns null if the match does not exist or is not in one of our 6 leagues.
 */
export async function getMatch(fixtureId: number): Promise<MatchDetail | null> {
  const data = await cachedFetch<MatchDetail[]>("/fixtures", { id: fixtureId }, matchTtl);
  const match = data[0];
  if (!match || !(match.league.id in SUPPORTED_LEAGUES)) return null;
  return match;
}

// ---------- Team page (Phase 6) ----------

interface TeamStatsResponse {
  league: { id: number; name: string; logo: string };
  fixtures: { played: { total: number }; wins: { total: number }; draws: { total: number }; loses: { total: number } };
  goals: { for: { total: { total: number } }; against: { total: { total: number } } };
  clean_sheet: { total: number };
  lineups: { formation: string; played: number }[];
}

/**
 * The league whose stats we summarise: the team's most played league among our 6,
 * preferring the domestic league over the Champions League (id 2).
 */
function mainLeagueId(season: Fixture[]): number | null {
  const counts = new Map<number, number>();
  for (const f of season) {
    if (f.league.id in SUPPORTED_LEAGUES) counts.set(f.league.id, (counts.get(f.league.id) ?? 0) + 1);
  }
  const domestic = [...counts].filter(([id]) => id !== 2).sort((a, b) => b[1] - a[1])[0];
  if (domestic) return domestic[0];
  return counts.has(2) ? 2 : null;
}

/** Season totals for one team in one league (1 request, cached 24h). */
async function getTeamSummary(teamId: number, leagueId: number): Promise<TeamSummary> {
  const stats = await cachedFetch<TeamStatsResponse>(
    "/teams/statistics",
    { team: teamId, league: leagueId, season: config.SEASON },
    TTL.STATIC,
  );
  const top = [...stats.lineups].sort((a, b) => b.played - a.played)[0];
  return {
    league: { id: stats.league.id, name: stats.league.name, logo: stats.league.logo },
    played: stats.fixtures.played.total,
    wins: stats.fixtures.wins.total,
    draws: stats.fixtures.draws.total,
    losses: stats.fixtures.loses.total,
    goalsFor: stats.goals.for.total.total,
    goalsAgainst: stats.goals.against.total.total,
    cleanSheets: stats.clean_sheet.total,
    formation: top?.formation ?? null,
    formationPlayed: top?.played ?? 0,
  };
}

/** One team's basic info (name, logo, venue), cached 24h. Returns null if the team does not exist. */
export async function getTeamInfo(teamId: number): Promise<TeamInfo | null> {
  return (await cachedFetch<TeamInfo[]>("/teams", { id: teamId }, TTL.STATIC))[0] ?? null;
}

// Competitions that are not competitive matches. The API's fixture data has no "type" field,
// so we go by name. Real examples: "Friendlies Clubs", "Premier League - Summer Series".
// The Community Shield is a real trophy match, so it is NOT excluded.
const NON_COMPETITIVE = /friendl|summer series|pre-?season|testimonial/i;

export const isCompetitive = (f: Fixture): boolean => !NON_COMPETITIVE.test(f.league.name);

/**
 * Team info + recent results + next fixtures.
 * Free plan: "last" and "next" are blocked, and only seasons 2022-2024 are allowed.
 * So we fetch the team's whole season ONCE (cached 24h) and pick recent/upcoming ourselves.
 * Returns null if the team does not exist.
 */
export async function getTeam(teamId: number): Promise<TeamPage | null> {
  const info = await getTeamInfo(teamId);
  if (!info) return null;

  // Friendlies and pre-season tours are removed here, after the cache, so no extra API request is needed.
  const season = (await cachedFetch<Fixture[]>("/fixtures", { team: teamId, season: config.SEASON }, TTL.STATIC)).filter(
    isCompetitive,
  );
  const byDate = (a: Fixture, b: Fixture): number => a.fixture.date.localeCompare(b.fixture.date);

  // The summary is a bonus: if it fails, the rest of the page should still load.
  const leagueId = mainLeagueId(season);
  let summary: TeamSummary | null = null;
  if (leagueId !== null) {
    try {
      summary = await getTeamSummary(teamId, leagueId);
    } catch (err) {
      console.error("[team] summary failed:", err instanceof Error ? err.message : err);
    }
  }

  return {
    ...info,
    season: config.SEASON,
    summary,
    recent: season.filter((f) => FINISHED_STATUSES.has(f.fixture.status.short)).sort(byDate).reverse().slice(0, 5),
    upcoming: season.filter((f) => ["NS", "TBD"].includes(f.fixture.status.short)).sort(byDate).slice(0, 5),
  };
}

// ---------- match blocks for the prediction game ----------

type RawFixture = Fixture & { score?: { fulltime?: { home: number | null; away: number | null } } };

/**
 * The score a prediction is judged on. API-Football's `score.fulltime` is the 90-minute score and `goals`
 * includes extra time but never shootout kicks.
 */
export function withFinalScore<T extends RawFixture>(match: T): T {
  const status = match.fixture.status.short;
  if (!FINISHED_STATUSES.has(status)) return { ...match, finalScore: null };
  const ninety = match.score?.fulltime;
  if (ninety && ninety.home !== null && ninety.away !== null) {
    return { ...match, finalScore: { home: ninety.home, away: ninety.away, includesExtraTime: false } };
  }
  const { home, away } = match.goals;
  return { ...match, finalScore: home === null || away === null ? null : { home, away, includesExtraTime: status !== "FT" } };
}

/** One UTC day per block: this API lists matches one date at a time. */
function blockFor(kickoff: Date): MatchBlock {
  const date = kickoff.toISOString().slice(0, 10);
  return { key: date, load: async () => (await getFixturesByDate(date, "UTC")).map(withFinalScore) };
}

const upcomingBlocks = (now: Date = new Date()): MatchBlock[] =>
  Array.from({ length: 8 }, (_, i) => blockFor(new Date(now.getTime() + i * 24 * 60 * 60 * 1000)));

async function findMatch(matchId: number): Promise<Fixture | null> {
  const match = await getMatch(matchId);
  return match ? withFinalScore(match) : null;
}

const LEAGUE_ORDER = [39, 140, 135, 78, 61, 2];

export const apiFootballProvider: FootballProvider = {
  id: "apifootball",
  name: "API-Football",
  url: "https://www.api-football.com",
  leagues: LEAGUE_ORDER.map((id) => ({
    id,
    name: SUPPORTED_LEAGUES[id] as string,
    logo: `https://media.api-sports.io/football/leagues/${id}.png`,
  })),
  features: { events: true, lineups: true, statistics: true, delayedScores: false },
  season: config.SEASON,
  getFixturesByDate,
  getLiveFixtures,
  getStandings,
  getTopScorers,
  getMatch,
  getTeam,
  getTeamInfo,
  upcomingBlocks,
  blockFor,
  findMatch,
  getStatus: getApiStatus,
  breakerSnapshot: () => breaker.snapshot(),
};
