import { Schema, model, type Types } from "mongoose";

export type PredictionStatus = "pending" | "scored" | "void";
export type VoidReason = "cancelled" | "awarded" | "postponed" | "no_score" | "unavailable" | "late";

/** Team and competition names saved with the prediction, so history needs no API request. */
export interface IMatchSnapshot {
  competition: { id: number; name: string; logo: string };
  home: { id: number; name: string; logo: string };
  away: { id: number; name: string; logo: string };
}

export interface IPrediction {
  userId: Types.ObjectId;
  /** Match ids differ between data providers. */
  provider: "footballdata" | "apifootball";
  matchId: number;
  home: number;
  away: number;
  /** The kick-off we last heard about from the provider. */
  kickoff: Date;
  /** When the prediction was last saved (server time). */
  submittedAt: Date;
  match: IMatchSnapshot;
  status: PredictionStatus;
  voidReason?: VoidReason;
  result?: { home: number; away: number };
  /** true when the 90-minute score was not available, so the result includes extra time. */
  includesExtraTime?: boolean;
  points?: number;
  exact?: boolean;
  scoredAt?: Date;
  /** Scoring does not look at this match again before this time. */
  nextCheckAt?: Date;
  /** Copied from the owner while their account is pending deletion, so MongoDB deletes these rows too. */
  purgeAt?: Date;
  /** How many checks in a row found a problem (used to wait longer each time). */
  checkCount: number;
}

const side = { id: { type: Number, required: true }, name: { type: String, required: true }, logo: { type: String, default: "" } };
const goals = { type: Number, required: true, min: 0, max: 20 };

const predictionSchema = new Schema<IPrediction>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  provider: { type: String, enum: ["footballdata", "apifootball"], required: true },
  matchId: { type: Number, required: true },
  home: goals,
  away: goals,
  kickoff: { type: Date, required: true },
  submittedAt: { type: Date, required: true },
  match: { competition: side, home: side, away: side },
  status: { type: String, enum: ["pending", "scored", "void"], default: "pending", required: true },
  voidReason: { type: String, enum: ["cancelled", "awarded", "postponed", "no_score", "unavailable", "late"] },
  result: { type: { home: Number, away: Number }, _id: false },
  includesExtraTime: { type: Boolean },
  points: { type: Number },
  exact: { type: Boolean },
  scoredAt: { type: Date },
  nextCheckAt: { type: Date },
  purgeAt: { type: Date },
  checkCount: { type: Number, default: 0 },
});

// One prediction per user per match. The database enforces it, even for two requests at the same moment.
predictionSchema.index({ userId: 1, provider: 1, matchId: 1 }, { unique: true });
predictionSchema.index({ provider: 1, status: 1, kickoff: 1 }); // what is waiting to be scored
predictionSchema.index({ userId: 1, kickoff: -1 }); // one user's history
predictionSchema.index({ status: 1, kickoff: 1 }); // the leaderboard (all time and this month)

predictionSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 }); // TTL: see models/User.ts

export const Prediction = model<IPrediction>("Prediction", predictionSchema);
