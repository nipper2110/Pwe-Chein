import { randomInt } from "node:crypto";
import { User } from "../../models/User.js";
import { NICKNAME_COOLDOWN_MS, nicknameKey } from "./rules.js";

// No 0/O or 1/I, so a generated name is easy to read.
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** A random default such as "Player-7K3QF". Never built from the person's name or email. */
export const generateNickname = (): string =>
  `Player-${Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

export const isDuplicateKey = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "code" in err && (err as { code: unknown }).code === 11000;

export interface NicknameState {
  nickname: string;
  /** When it may be changed again; null = now. */
  canChangeAt: Date | null;
}

const state = (nickname: string, changedAt: Date | undefined, now: Date): NicknameState => {
  const next = changedAt ? new Date(changedAt.getTime() + NICKNAME_COOLDOWN_MS) : null;
  return { nickname, canChangeAt: next && next > now ? next : null };
};

/** The user's nickname, creating a generated one the first time it is needed. null = no such user. */
export async function ensureNickname(userId: string, now: Date = new Date(), generate = generateNickname): Promise<NicknameState | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const user = await User.findById(userId, { nickname: 1, nicknameChangedAt: 1 }).lean();
    if (!user) return null;
    if (user.nickname) return state(user.nickname, user.nicknameChangedAt, now);
    const nickname = generate();
    try {
      // Only fills an empty nickname, so two requests at the same moment cannot give two different names.
      await User.updateOne({ _id: userId, nickname: null }, { $set: { nickname, nicknameKey: nicknameKey(nickname) } });
    } catch (err) {
      if (!isDuplicateKey(err)) throw err; // someone already has this random name: try another
    }
  }
  throw new Error("could not create a unique nickname");
}

export type ChangeResult =
  | { ok: true; state: NicknameState; changed: boolean }
  | { ok: false; reason: "no_user" | "taken" }
  | { ok: false; reason: "cooldown"; canChangeAt: Date };

/** `nickname` must already have passed checkNickname(). */
export async function changeNickname(userId: string, nickname: string, now: Date = new Date()): Promise<ChangeResult> {
  const current = await ensureNickname(userId, now);
  if (!current) return { ok: false, reason: "no_user" };
  if (current.nickname === nickname) return { ok: true, state: current, changed: false };

  try {
    // The waiting period is part of the filter, so it holds even for two requests sent at the same moment.
    const result = await User.updateOne(
      { _id: userId, $or: [{ nicknameChangedAt: null }, { nicknameChangedAt: { $lte: new Date(now.getTime() - NICKNAME_COOLDOWN_MS) } }] },
      { $set: { nickname, nicknameKey: nicknameKey(nickname), nicknameChangedAt: now } },
    );
    if (result.matchedCount === 0) {
      const latest = await ensureNickname(userId, now);
      return { ok: false, reason: "cooldown", canChangeAt: latest?.canChangeAt ?? now };
    }
  } catch (err) {
    if (isDuplicateKey(err)) return { ok: false, reason: "taken" };
    throw err;
  }
  return { ok: true, state: state(nickname, now, now), changed: true };
}
