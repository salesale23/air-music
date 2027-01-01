import { cleanBaseTitle } from "./junk";
import { toPhoneticLatin } from "./phonetic";
import { tokenSetRatio, tokenSortRatio } from "./similarity";
import type { SourceProfile } from "./sourceProfile";

const ratio = (a: string, b: string) => Math.max(tokenSortRatio(a, b), tokenSetRatio(a, b));

function nearSubstring(left: string, right: string): boolean {
  const shorter = Math.min(left.length, right.length);
  const longer = Math.max(left.length, right.length);
  return shorter >= 4 && shorter / longer >= 0.7 && (left.includes(right) || right.includes(left));
}

export function computeTitleRatio(profile: SourceProfile, candidateBaseTitle: string, candidateFullClean: string): number {
  let score = Math.max(
    ratio(profile.baseTitle, candidateBaseTitle),
    ratio(profile.fullClean, candidateFullClean),
    ratio(profile.baseTitle, candidateFullClean),
    ratio(profile.fullClean, candidateBaseTitle),
  );
  if (nearSubstring(profile.baseTitle, candidateBaseTitle) || nearSubstring(profile.fullClean, candidateFullClean)) {
    score = Math.max(score, 92);
  }
  return Math.max(score, ratio(toPhoneticLatin(profile.baseTitle), toPhoneticLatin(candidateBaseTitle)));
}

export interface InvertedMatch {
  titleRatio: number;
  artistRatio: number;
}

/** Handles "Title - Artist" uploads matched against an "Artist - Title" candidate. */
export function computeInvertedMatch(
  profile: SourceProfile,
  candidateBaseTitle: string,
  candidateArtists: string[],
): InvertedMatch | undefined {
  if (!profile.hasTwoParts) return undefined;
  const titleRatio = ratio(profile.part0Clean, candidateBaseTitle);
  const artistRatio = candidateArtists.reduce(
    (best, artist) => Math.max(best, ratio(profile.part1Clean, cleanBaseTitle(artist))),
    0,
  );
  return titleRatio >= 85 && artistRatio >= 85 ? { titleRatio, artistRatio } : undefined;
}