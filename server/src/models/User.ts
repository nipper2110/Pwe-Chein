import { Schema, model } from "mongoose";
import { LANGUAGES, type Language } from "../utils/languages.js";

export interface IFavoriteTeam {
  teamId: number;
  /** Team ids differ between data providers. Missing on follows saved before this field existed (API-Football). */
  provider?: "footballdata" | "apifootball";
  // A snapshot taken when the user follows the team, so the dashboard can show
  // the team without asking API-Football again.
  name: string;
  logo: string;
}

export interface IUser {
  name: string;
  email: string;
  /** A bcrypt hash, never the real password. Missing for accounts that were created with Google and never set one. */
  passwordHash?: string;
  /** Google's permanent id for this person (the "sub" in their ID token). Missing for password-only accounts. */
  googleId?: string;
  favorites: IFavoriteTeam[];
  /** The language the user picked. Missing for accounts made before translations existed. */
  language?: Language;
  /** The public name on the leaderboard (never the real name or email). Created the first time it is needed. */
  nickname?: string;
  /** The nickname lower-cased without spaces, _ and -: what must be unique. */
  nicknameKey?: string;
  /** When the user last chose a nickname. Missing while they still have the generated one. */
  nicknameChangedAt?: Date;
  /** When the owner asked for the account to be deleted. Set together with `purgeAt`. */
  deletionRequestedAt?: Date;
  /** When the account is permanently deleted: MongoDB does it by itself (TTL index below). */
  purgeAt?: Date;
  /** Written into every login token; raising it ends all sessions. */
  sessionVersion: number;
  createdAt: Date;
}

const favoriteSchema = new Schema<IFavoriteTeam>(
  { teamId: { type: Number, required: true }, provider: { type: String, enum: ["footballdata", "apifootball"] }, name: { type: String, required: true }, logo: { type: String, required: true } },
  { _id: false },
);

const userSchema = new Schema<IUser>({
  name: { type: String, required: true, trim: true, maxlength: 50 },
  // unique: no two accounts with the same email. lowercase: "A@x.com" and "a@x.com" are the same person.
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String },
  // unique + sparse: no two users share a Google account, but many users may have none at all.
  googleId: { type: String, unique: true, sparse: true },
  favorites: { type: [favoriteSchema], default: [] },
  language: { type: String, enum: LANGUAGES },
  nickname: { type: String },
  // unique + sparse: no two people share a name, but many accounts may have none yet.
  nicknameKey: { type: String, unique: true, sparse: true },
  nicknameChangedAt: { type: Date },
  deletionRequestedAt: { type: Date },
  purgeAt: { type: Date },
  sessionVersion: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
});

// TTL index: MongoDB removes the document once `purgeAt` has passed. Documents without the field are never touched.
userSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export const User = model<IUser>("User", userSchema);
