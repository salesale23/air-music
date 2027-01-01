import type { Track } from "@/shared/contracts";
import {
  cleanSearchTitle,
  getVersionTags,
  parseArtistAndTitle,
} from "@/shared/media/matching";
import {
  getQueryTokens,
  isJunkVideo,
  matchesQueryWell,
  normalizeSearchText,
} from "@/shared/youtube";

/**
 * How well a catalog track answers a search query: query-word coverage of
 * title+artists, title precision, and catalog rank blended; junky videos and
 * unrequested versions are discounted. Scores compare across sources
 * (YouTube vs SoundCloud) in the merge step.
 */

const RANK_DECAY = 5;
const WEIGHTS = { coverage: 0.55, precision: 0.25, position: 0.2 } as const;
const PENALTY = { junk: 0.5, unrequestedVersion: 0.7 } as const;
const BRACKETED = /[([{][^)\]}]*[)\]}]/g;
const NON_WORD = /[^\p{L}\p{N}\s]/gu;

function artistText(track: Track): string {
  return track.artists.map((artist) => artist.name).join(" ");
}

/** Fraction of tokens contained in the haystack; an empty token list yields the fallback. */
function matchedFraction(
  tokens: string[],
  haystack: string,
  fallback: number,
): number {
  if (tokens.length === 0) return fallback;
  let hits = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) hits += 1;
  }
  return hits / tokens.length;
}

function titleWords(title: string): string[] {
  const plain = parseArtistAndTitle(title).title;
  const words = cleanSearchTitle(plain)
    .replace(BRACKETED, " ")
    .replace(NON_WORD, " ");
  return getQueryTokens(words).filter((word) => word.length > 1);
}

function bringsUnrequestedTags(query: string, title: string): boolean {
  const requested = getVersionTags(query);
  for (const tag of getVersionTags(title)) {
    if (!requested.has(tag)) return true;
  }
  return false;
}

export function searchRelevance(
  query: string,
  track: Track,
  rank: number,
): number {
  const searchable = normalizeSearchText(`${track.title} ${artistText(track)}`);
  const coverage = matchedFraction(getQueryTokens(query), searchable, 1);
  const precision = matchedFraction(
    titleWords(track.title),
    normalizeSearchText(query),
    0,
  );
  const position = 1 / (1 + rank / RANK_DECAY);
  let score =
    WEIGHTS.coverage * coverage +
    WEIGHTS.precision * precision +
    WEIGHTS.position * position;
  if (isJunkVideo(track.title, query)) score *= PENALTY.junk;
  if (bringsUnrequestedTags(query, track.title)) {
    score *= PENALTY.unrequestedVersion;
  }
  return score;
}

export function isRelevantSearchHit(query: string, track: Track): boolean {
  const artists = track.artists.map((artist) => artist.name);
  return (
    !isJunkVideo(track.title, query) &&
    matchesQueryWell(query, track.title, artists)
  );
}
