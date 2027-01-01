import { artistsMatch, parseArtistAndTitle } from "@/shared/media/matching";
import type { SoundCloudSearchHit } from "@/shared/media/soundcloud";
import { searchRelevance } from "./searchRelevance";

/** SoundCloud hit scoring: search relevance, a boost for the track's own uploader, a small popularity term, soft-capped. */

const SELF_UPLOAD_BOOST = 1.12;
const PLAY_WEIGHT = 0.01;
const CEILING = 0.97;
const ABOVE_CEILING_DAMPING = 0.1;

function claimedArtists(hit: SoundCloudSearchHit): string[] {
  return [
    hit.publisherArtist,
    parseArtistAndTitle(hit.track.title).artist,
  ].filter((name): name is string => Boolean(name));
}

export function isOriginalUpload(hit: SoundCloudSearchHit): boolean {
  const claimed = claimedArtists(hit);
  return (
    claimed.length > 0 &&
    claimed.every((name) => artistsMatch(name, hit.uploader))
  );
}

function softCap(score: number): number {
  if (score <= CEILING) return score;
  return CEILING + (score - CEILING) * ABOVE_CEILING_DAMPING;
}

export function soundCloudHitScore(
  query: string,
  hit: SoundCloudSearchHit,
  rank: number,
): number {
  const boosted =
    searchRelevance(query, hit.track, rank) *
    (isOriginalUpload(hit) ? SELF_UPLOAD_BOOST : 1);
  const popularity = PLAY_WEIGHT * Math.log10(hit.plays + 1);
  return softCap(boosted + popularity);
}
