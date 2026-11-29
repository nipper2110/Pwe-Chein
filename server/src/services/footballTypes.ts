/**
 * The shapes OUR API sends to the browser. Every data provider must translate its own answers into these,
 * so the client does not care which provider is in use. (They started as trimmed API-Football shapes.)
 */

export interface Fixture {
  fixture: {
    id: number;
    date: string;
    status: { long: string; short: string; elapsed: number | null };
  };
  league: { id: number; name: string; country: string; logo: string };
  teams: {
    home: { id: number; name: string; logo: string };
    away: { id: number; name: string; logo: string };
  };
  goals: { home: number | null; away: number | null };
  /** The score the prediction game uses. Only set for finished matches where it can be worked out. */
  finalScore?: FinalScore | null;
}

export interface FinalScore {
  home: number;
  away: number;
  /** false = the score after 90 minutes. true = the 90-minute score was not available, so extra time is included. */
  includesExtraTime: boolean;
}

export interface StandingRow {
  rank: number;
  team: { id: number; name: string; logo: string };
  points: number;
  goalsDiff: number;
  group: string;
  form: string | null;
  description: string | null;
  all: { played: number; win: number; draw: number; lose: number; goals: { for: number; against: number } };
}

export interface TopScorer {
  player: { id: number; name: string; photo: string };
  statistics: {
    team: { id: number; name: string; logo: string };
    games: { appearences: number | null };
    goals: { total: number | null; assists: number | null };
  }[];
}

export interface MatchEvent {
  time: { elapsed: number; extra: number | null };
  team: { id: number; name: string; logo: string };
  player: { id: number | null; name: string | null };
  // For substitutions: `player` is the player going OFF and `assist` is the player coming ON.
  assist: { id: number | null; name: string | null };
  type: string; // "Goal" | "Card" | "subst" | "Var"
  detail: string;
}

export interface LineupPlayer {
  player: { id: number; name: string; number: number | null; pos: string | null };
}

export interface Lineup {
  team: { id: number; name: string; logo: string };
  coach: { id: number | null; name: string | null };
  formation: string | null;
  startXI: LineupPlayer[];
  substitutes: LineupPlayer[];
}

export interface TeamStatistics {
  team: { id: number; name: string; logo: string };
  statistics: { type: string; value: number | string | null }[];
}

export interface MatchDetail extends Fixture {
  score: { halftime: { home: number | null; away: number | null }; fulltime: { home: number | null; away: number | null } };
  fixture: Fixture["fixture"] & { venue: { name: string | null; city: string | null }; referee: string | null };
  league: Fixture["league"] & { round: string };
  events: MatchEvent[];
  lineups: Lineup[];
  statistics: TeamStatistics[];
}

export interface TeamInfo {
  team: { id: number; name: string; code: string | null; country: string | null; founded: number | null; logo: string };
  venue: { name: string | null; city: string | null; capacity: number | null; image: string | null };
}

export interface TeamSummary {
  league: { id: number; name: string; logo: string };
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  formation: string | null; // the most used formation
  formationPlayed: number;
}

export interface TeamPage extends TeamInfo {
  /** The season shown, when the provider is limited to one (API-Football free plan). null = current season. */
  season: number | null;
  summary: TeamSummary | null; // null if the team has no match in one of our 6 leagues
  recent: Fixture[]; // newest first
  upcoming: Fixture[]; // soonest first
}
