/**
 * Which height of a fitted badge strip aligns with the adjacent name: the
 * capitals (`cap`) when the name contains anything that tall, otherwise the
 * lowercase x-height (`x`). Aligning to capitals next to an all-lowercase name
 * like "veyonn" would make the strip look lifted above the text.
 */
export type BadgeAlign = "cap" | "x";

// Lowercase letters whose ascenders reach roughly capital height.
const TALL_LOWERCASE = /[bdfhkltб]/;

// Capital, titlecase, digit or pictographic characters all count as tall.
const TALL_CHAR = /[\p{Lu}\p{Lt}\p{N}\p{Extended_Pictographic}]/u;
// A letter with no lowercase counterpart comes from a caseless script (CJK,
// arabic, ...) and stands as tall as a capital.
const ANY_LETTER = /\p{L}/u;
const LOWERCASE_LETTER = /\p{Ll}/u;

export function badgeAlignOf(text: string | null | undefined): BadgeAlign {
  if (!text) return "cap";
  for (const ch of text) {
    if (TALL_CHAR.test(ch)) return "cap";
    if (TALL_LOWERCASE.test(ch)) return "cap";
    if (ANY_LETTER.test(ch) && !LOWERCASE_LETTER.test(ch)) return "cap";
  }
  return "x";
}
