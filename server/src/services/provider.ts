import { config } from "../config.js";
import { apiFootballProvider } from "./apiFootball.js";
import { usage } from "./cache.js";
import { footballDataProvider } from "./footballData.js";
import type { Fixture, MatchDetail, StandingRow, TeamInfo, TeamPage, TopScorer } from "./footballTypes.js";

export type ProviderId = "footballdata" | "apifootball";

/** A group of matches that costs at most one provider request, and is cached. */
export interface MatchBlock {
  key: string;
  load(): Promise<Fixture[]>;
}

/** What every football data source must offer. The rest of the app only knows this interface. */
export interface FootballProvider {
  id: ProviderId;
  /** Shown to visitors (privacy policy, terms). */
  name: string;
  /** The provider's website, for the data credit in the footer. */
  url: string;
  /** The competitions we offer, in display order. IDs belong to this provider. */
  leagues: { id: number; name: string; logo: string }[];
  /** What the data source can deliver; the UI hides the rest. */
  features: { events: boolean; lineups: boolean; statistics: boolean; delayedScores: boolean };
  /** A fixed season year when the plan is limited to old seasons; null = the current season. */
  season: number | null;

  /** All matches on a date (YYYY-MM-DD) as seen in the given time zone. */
  getFixturesByDate(date: string, timezone: string): Promise<Fixture[]>;
  getLiveFixtures(): Promise<Fixture[]>;
  getStandings(leagueId: number): Promise<StandingRow[][]>;
  getTopScorers(leagueId: number): Promise<TopScorer[]>;
  getMatch(matchId: number): Promise<MatchDetail | null>;
  getTeam(teamId: number): Promise<TeamPage | null>;
  getTeamInfo(teamId: number): Promise<TeamInfo | null>;

  /** The blocks that together contain every match of the next 7 days (to check a prediction's kick-off). */
  upcomingBlocks(now?: Date): MatchBlock[];
  /** The block that contains matches kicking off at this time (to score predictions in batches). */
  blockFor(kickoff: Date, now?: Date): MatchBlock;
  /** One match by id: only for a match that moved out of its block, because it costs a request of its own. */
  findMatch(matchId: number): Promise<Fixture | null>;

  /** For GET /api/status. Must not use up quota. */
  getStatus(): Promise<Record<string, unknown>>;
  breakerSnapshot(): { open: boolean; until: string | null; reason: string | null };
}

/** Chosen once at startup by DATA_PROVIDER in server/.env. */
export const provider: FootballProvider = config.DATA_PROVIDER === "apifootball" ? apiFootballProvider : footballDataProvider;

export const getUsageStats = () => ({ ...usage, breaker: provider.breakerSnapshot() });
