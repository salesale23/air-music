/**
 * Pieces shared by the client-side lyrics providers (Genius, LRCLIB, Lyrica):
 * the request user agent, and the hint/title normalisation used when scoring
 * search hits.
 */

export const LYRICS_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** Lowercases, keeps only letters and digits, and collapses runs of spaces. */
export function normalizeLyricsText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Drops a trailing parenthesised version tag, e.g. "(Remastered 2011)". */
export function stripTitleVersion(title: string): string {
  return title.replace(/\s*\([^)]*\)\s*$/g, "").trim();
}
