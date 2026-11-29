/**
 * Pure functions that translate football-data.org v4 answers into OUR shapes (footballTypes.ts).
 * Docs: https://docs.football-data.org/general/v4/
 */
import type { FinalScore, Fixture, MatchDetail, StandingRow, TeamInfo, TopScorer } from "./footballTypes.js";

/** The 12 competitions of the free tier, in the order we show them. `id` and `code` are football-data.org's. */
export const COMPETITIONS = [
  { id: 2021, code: "PL", name: "Premier League" },
  { id: 2014, code: "PD", name: "La Liga" },
  { id: 2019, code: "SA", name: "Serie A" },
  { id: 2002, code: "BL1", name: "Bundesliga" },
  { id: 2015, code: "FL1", name: "Ligue 1" },
  { id: 2001, code: "CL", name: "Champions League" },
  { id: 2003, code: "DED", name: "Eredivisie" },
  { id: 2017, code: "PPL", name: "Primeira Liga" },
  { id: 2016, code: "ELC", name: "Championship" },
  { id: 2013, code: "BSA", name: "Brasileirão Série A" },
  { id: 2000, code: "WC", name: "World Cup" },
  { id: 2018, code: "EC", name: "European Championship" },
] as const;

export const competitionById = (id: number) => COMPETITIONS.find((c) => c.id === id);
export const emblemUrl = (code: string): string => `https://crests.football-data.org/${code}.png`;
/** Used when the provider has no crest for a team (a small file in client/public). */
export const NO_CREST = "/crest-placeholder.svg";

// ---------- the parts of their JSON that we read ----------

export interface FdTeam {
  id: number | null; // null for a knockout match whose teams are not decided yet
  name: string | null;
  shortName?: string | null;
  crest?: string | null;
}

interface FdScorePair {
  home?: number | null;
  away?: number | null;
  // An older docs page uses these names, so we accept both.
  homeTeam?: number | null;
  awayTeam?: number | null;
}

export interface FdScore {
  duration?: string | null; // REGULAR | EXTRA_TIME | PENALTY_SHOOTOUT
  fullTime?: FdScorePair | null;
  halfTime?: FdScorePair | null;
  regularTime?: FdScorePair | null;
  extraTime?: FdScorePair | null;
  penalties?: FdScorePair | null;
}

export interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  minute?: number | null;
  matchday?: number | null;
  stage?: string | null;
  venue?: string | null;
  area?: { name?: string | null } | null;
  competition: { id: number; name: string; emblem?: string | null };
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  score?: FdScore | null;
  referees?: { name?: string | null; type?: string | null }[] | null;
}

export interface FdStandings {
  standings?: {
    type: string; // TOTAL | HOME | AWAY
    group?: string | null;
    table: {
      position: number;
      team: FdTeam;
      playedGames: number;
      won: number;
      draw: number;
      lost: number;
      points: number;
      goalsFor: number;
      goalsAgainst: number;
      goalDifference: number;
    }[];
  }[];
}

export interface FdScorers {
  scorers?: {
    player: { id: number; name: string };
    team: FdTeam;
    playedMatches?: number | null;
    goals?: number | null;
    assists?: number | null;
  }[];
}

export interface FdTeamDetail {
  id: number;
  name: string;
  shortName?: string | null;
  tla?: string | null;
  crest?: string | null;
  founded?: number | null;
  venue?: string | null;
  area?: { name?: string | null } | null;
}

// ---------- mapping ----------

const pair = (p: FdScorePair | null | undefined): { home: number | null; away: number | null } => ({
  home: p?.home ?? p?.homeTeam ?? null,
  away: p?.away ?? p?.awayTeam ?? null,
});

const minus = (a: number | null, b: number | null): number | null => (a === null || b === null ? a : a - b);
const plus = (a: number | null, b: number | null): number | null => (a === null ? null : a + (b ?? 0));

/**
 * The goals scored during play. For a shootout, football-data.org's `fullTime` also counts the shootout kicks
 * (per the example in their "overtime" docs), but our UI shows the score without them (as API-Football did).
 */
export function matchGoals(score: FdScore | null | undefined): { home: number | null; away: number | null } {
  const fullTime = pair(score?.fullTime);
  if (score?.duration !== "PENALTY_SHOOTOUT") return fullTime;
  const regular = pair(score.regularTime);
  if (regular.home !== null && regular.away !== null) {
    const extra = pair(score.extraTime);
    return { home: plus(regular.home, extra.home), away: plus(regular.away, extra.away) };
  }
  const shootout = pair(score.penalties);
  return { home: minus(fullTime.home, shootout.home), away: minus(fullTime.away, shootout.away) };
}

const complete = (p: { home: number | null; away: number | null }, includesExtraTime: boolean): FinalScore | null =>
  p.home !== null && p.away !== null && p.home >= 0 && p.away >= 0 ? { home: p.home, away: p.away, includesExtraTime } : null;

/**
 * The score a prediction is judged on. Shootout kicks never count.
 *  1. Decided in 90 minutes: the full-time score.
 *  2. Extra time: the 90-minute score (`regularTime`, or the after-extra-time score minus the `extraTime` goals).
 *  3. If the provider gives neither: the score including extra time.
 * null = not finished, or no score we can trust (e.g. a shootout where the kicks cannot be taken out).
 */
export function finalScore(status: string, score: FdScore | null | undefined): FinalScore | null {
  if (status !== "FINISHED") return null;
  const duration = score?.duration;
  if (duration !== "EXTRA_TIME" && duration !== "PENALTY_SHOOTOUT") return complete(pair(score?.fullTime), false);

  const regular = complete(pair(score?.regularTime), false);
  if (regular) return regular;

  // The score at the end of extra time, without any shootout kicks.
  let afterExtraTime = pair(score?.fullTime);
  if (duration === "PENALTY_SHOOTOUT") {
    const shootout = complete(pair(score?.penalties), false);
    if (!shootout) return null; // `fullTime` includes the kicks and we cannot remove them
    afterExtraTime = { home: minus(afterExtraTime.home, shootout.home), away: minus(afterExtraTime.away, shootout.away) };
  }
  const after = complete(afterExtraTime, true);
  if (!after) return null;
  const extra = complete(pair(score?.extraTime), false); // the goals scored during extra time only
  if (!extra) return after;
  return complete({ home: after.home - extra.home, away: after.away - extra.away }, false) ?? after;
}

/** Their status -> our short code (the codes the client already understands and translates). */
export function mapStatus(match: Pick<FdMatch, "status" | "score" | "minute">): Fixture["fixture"]["status"] {
  const finished = (): [string, string] => {
    if (match.score?.duration === "PENALTY_SHOOTOUT") return ["PEN", "Finished after penalties"];
    if (match.score?.duration === "EXTRA_TIME") return ["AET", "Finished after extra time"];
    return ["FT", "Full time"];
  };
  const table: Record<string, () => [string, string]> = {
    SCHEDULED: () => ["TBD", "Time to be defined"],
    TIMED: () => ["NS", "Not started"],
    IN_PLAY: () => ["LIVE", "Live"], // they do not say which half it is
    PAUSED: () => ["HT", "Half time"],
    EXTRA_TIME: () => ["ET", "Extra time"],
    PENALTY_SHOOTOUT: () => ["P", "Penalty shootout"],
    FINISHED: finished,
    AWARDED: () => ["AWD", "Awarded"],
    SUSPENDED: () => ["SUSP", "Suspended"],
    POSTPONED: () => ["PST", "Postponed"],
    CANCELLED: () => ["CANC", "Cancelled"],
  };
  const [short, long] = table[match.status]?.() ?? [match.status, match.status];
  return { short, long, elapsed: typeof match.minute === "number" ? match.minute : null };
}

/** "REGULAR_SEASON" + 12 -> "Regular Season - 12" (the client translates this form). "LAST_16" -> "Last 16". */
export function mapRound(stage: string | null | undefined, matchday: number | null | undefined): string {
  if (!stage) return matchday ? `Regular Season - ${matchday}` : "";
  const title = stage
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  const numbered = ["REGULAR_SEASON", "LEAGUE_STAGE", "GROUP_STAGE"].includes(stage);
  return numbered && matchday ? `${title} - ${matchday}` : title;
}

const mapTeam = (t: FdTeam): { id: number; name: string; logo: string } => ({
  id: t.id as number,
  name: t.shortName || t.name || "?",
  logo: t.crest || NO_CREST,
});

/** null when we cannot show the match: not one of our competitions, or the teams are not known yet. */
export function mapFixture(m: FdMatch): Fixture | null {
  const competition = competitionById(m.competition.id);
  if (!competition || !m.homeTeam?.id || !m.awayTeam?.id) return null;
  return {
    fixture: { id: m.id, date: m.utcDate, status: mapStatus(m) },
    league: {
      id: competition.id,
      name: competition.name,
      country: m.area?.name ?? "",
      logo: m.competition.emblem || emblemUrl(competition.code),
    },
    teams: { home: mapTeam(m.homeTeam), away: mapTeam(m.awayTeam) },
    goals: matchGoals(m.score),
    finalScore: finalScore(m.status, m.score),
  };
}

export const mapFixtures = (matches: FdMatch[]): Fixture[] =>
  matches.map(mapFixture).filter((f): f is Fixture => f !== null);

/** The free tier has no goals, cards, substitutions, lineups or statistics, so those lists are empty. */
export function mapMatchDetail(m: FdMatch): MatchDetail | null {
  const base = mapFixture(m);
  if (!base) return null;
  const referee = m.referees?.find((r) => r.type === "REFEREE")?.name ?? null;
  return {
    ...base,
    fixture: { ...base.fixture, venue: { name: m.venue ?? null, city: null }, referee },
    league: { ...base.league, round: mapRound(m.stage, m.matchday) },
    score: { halftime: pair(m.score?.halfTime), fulltime: pair(m.score?.fullTime) },
    events: [],
    lineups: [],
    statistics: [],
  };
}

/**
 * The overall ("TOTAL") tables; a group competition has one per group.
 * `form` is left empty on purpose: their docs do not say whether it is listed newest-first or oldest-first,
 * and showing it backwards would be wrong information. `description` (zone colours) does not exist.
 */
export function mapStandings(data: FdStandings): StandingRow[][] {
  return (data.standings ?? [])
    .filter((s) => s.type === "TOTAL")
    .map((s) => {
      const group = s.group ? s.group.replace(/^GROUP_/i, "Group ").replace(/_/g, " ") : "";
      return s.table
        .filter((row) => row.team?.id)
        .map((row) => ({
          rank: row.position,
          team: mapTeam(row.team),
          points: row.points,
          goalsDiff: row.goalDifference,
          group,
          form: null,
          description: null,
          all: {
            played: row.playedGames,
            win: row.won,
            draw: row.draw,
            lose: row.lost,
            goals: { for: row.goalsFor, against: row.goalsAgainst },
          },
        }));
    })
    .filter((table) => table.length > 0);
}

export function mapScorers(data: FdScorers): TopScorer[] {
  return (data.scorers ?? []).map((s) => ({
    player: { id: s.player.id, name: s.player.name, photo: "" }, // no player photos
    statistics: [
      {
        team: mapTeam(s.team),
        games: { appearences: s.playedMatches ?? null },
        goals: { total: s.goals ?? null, assists: s.assists ?? null },
      },
    ],
  }));
}

export function mapTeamInfo(t: FdTeamDetail): TeamInfo {
  return {
    team: {
      id: t.id,
      name: t.shortName || t.name,
      code: t.tla ?? null,
      country: t.area?.name ?? null,
      founded: t.founded ?? null,
      logo: t.crest || NO_CREST,
    },
    venue: { name: t.venue ?? null, city: null, capacity: null, image: null },
  };
}
