/** What a public nickname may look like. Pure functions: no database. */

export const NICKNAME_MIN = 3;
export const NICKNAME_MAX = 30; // Burmese and Thai vowel and tone marks count too, so names need room
/** How long to wait between changes (the first change away from the generated name has no wait). */
export const NICKNAME_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export type NicknameProblem = "nickname_length" | "nickname_characters" | "nickname_reserved";

// Characters that show nothing on screen (zero-width space and joiners, byte-order mark, soft hyphen, text-direction
// marks...). Keyboards sometimes add them without the person knowing, so they are removed instead of refused.
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/gu;
// Control characters (new line, tab, NUL...) are never wanted: these are refused.
const CONTROL = /\p{Cc}/u;

// English letters and digits, Burmese and Thai letters, vowel/tone marks and digits, plus space, _ and -.
// Anything else is refused, which includes emoji and punctuation such as @ or ။
const ALLOWED = /^(?:[A-Za-z0-9 _-]|(?=[\p{L}\p{M}\p{Nd}])[\p{Script=Myanmar}\p{Script=Thai}])+$/u;
// A name starts with a letter or digit (never with a space, symbol or a floating vowel mark).
const STARTS_WELL = /^[\p{L}\p{Nd}]/u;
// Real Burmese and Thai syllables stack a few marks; long piles of marks only break the layout.
const TOO_MANY_MARKS = /\p{M}{7}/u;

/**
 * Two names with the same key count as the same name, so "John Doe", "john_doe" and "JOHNDOE" cannot all exist.
 */
export const nicknameKey = (nickname: string): string => nickname.normalize("NFKC").toLowerCase().replace(/[ _-]/g, "");

const RESERVED = new Set(["moderator", "mod", "support", "official", "staff", "system", "root", "owner", "anonymous", "null", "undefined"]);
const GENERATED_KEY = /^player[0-9a-z]{5}$/;

function isReserved(key: string): boolean {
  return (
    RESERVED.has(key) ||
    key.startsWith("admin") ||
    key.includes("pwechein") ||
    key.includes("ပွဲချိန်") ||
    GENERATED_KEY.test(key) // the form of our generated names
  );
}

/** Cleans up what was typed and says what is wrong with it, if anything. */
export function checkNickname(input: string): { ok: true; nickname: string } | { ok: false; problem: NicknameProblem } {
  // First remove what cannot be seen; all the rules below apply to this cleaned name, which is also what is saved.
  const visible = input.replace(INVISIBLE, "");
  // Checked before trimming, because trim() would silently drop a new line or tab at either end.
  if (CONTROL.test(visible)) return { ok: false, problem: "nickname_characters" };
  // NFC: the same letters always become the same code points. Outer spaces are dropped.
  const nickname = visible.normalize("NFC").trim();
  const length = [...nickname].length; // code points, not UTF-16 units
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) return { ok: false, problem: "nickname_length" };
  if (!ALLOWED.test(nickname) || !STARTS_WELL.test(nickname) || TOO_MANY_MARKS.test(nickname) || nickname.includes("  ")) {
    return { ok: false, problem: "nickname_characters" };
  }
  if (isReserved(nicknameKey(nickname))) return { ok: false, problem: "nickname_reserved" };
  return { ok: true, nickname };
}
