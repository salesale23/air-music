import type { SearchResult } from "@/shared/contracts";
import { isSameRecording, recordingProfile } from "@/shared/media/matching";
import type { SoundCloudSearchHit } from "@/shared/media/soundcloud";
import { isRelevantSearchHit, searchRelevance } from "./searchRelevance";
import { soundCloudHitScore } from "./soundCloudHitScore";

/**
 * Merges SoundCloud search hits into YouTube-led results: relevant,
 * de-duplicated (same-recording) hits are scored and interleaved with the
 * YouTube tracks by score; a SoundCloud twin of a YouTube track boosts that
 * track instead of duplicating it.
 */

type TrackResult = Extract<SearchResult, { type: "track" }>;

interface RankedTrack {
  track: TrackResult;
  score: number;
}

interface SoundCloudCandidate extends RankedTrack {
  publisher?: string;
}

const CROSS_PLATFORM_BONUS = 0.1;

function isTrack(item: SearchResult): item is TrackResult {
  return item.type === "track";
}

function scoreSoundCloudHits(
  query: string,
  hits: SoundCloudSearchHit[],
): SoundCloudCandidate[] {
  const candidates: SoundCloudCandidate[] = [];
  hits.forEach((hit, rank) => {
    if (!isRelevantSearchHit(query, hit.track)) return;
    candidates.push({
      track: hit.track,
      score: soundCloudHitScore(query, hit, rank),
      publisher: hit.publisherArtist || undefined,
    });
  });
  return candidates.sort((left, right) => right.score - left.score);
}

/**
 * Keeps the best SoundCloud hits that are not already on YouTube. Every hit that
 * matches a YouTube track lifts that track's score instead.
 */
function distinctSoundCloudHits(
  query: string,
  youtube: RankedTrack[],
  hits: SoundCloudSearchHit[],
): RankedTrack[] {
  const kept: RankedTrack[] = [];
  for (const { track, score, publisher } of scoreSoundCloudHits(query, hits)) {
    const profile = recordingProfile(track, publisher ? [publisher] : []);
    const twin = youtube.find((entry) => isSameRecording(profile, entry.track));
    if (twin) {
      twin.score += CROSS_PLATFORM_BONUS;
      continue;
    }
    const alreadyKept = kept.some((entry) =>
      isSameRecording(profile, entry.track),
    );
    if (!alreadyKept) kept.push({ track, score });
  }
  return kept;
}

/** Places a newcomer just ahead of the first ranked entry with a lower score; ties keep the earlier entry first. */
function insertByScore(ranked: RankedTrack[], newcomer: RankedTrack): void {
  const position = ranked.findIndex((entry) => entry.score < newcomer.score);
  if (position === -1) ranked.push(newcomer);
  else ranked.splice(position, 0, newcomer);
}

/** Fills the primary list's track slots with the scored tracks in order, leaving non-track rows where they are. */
export function placeTracks(
  primary: SearchResult[],
  tracks: TrackResult[],
): SearchResult[] {
  const slots = primary.reduce(
    (count, item) => count + (isTrack(item) ? 1 : 0),
    0,
  );
  if (slots === 0) {
    const cut = Math.min(1, primary.length);
    return [...primary.slice(0, cut), ...tracks, ...primary.slice(cut)];
  }

  const placed: SearchResult[] = [];
  let nextTrack = 0;
  let slot = 0;
  for (const item of primary) {
    if (!isTrack(item)) {
      placed.push(item);
      continue;
    }
    slot += 1;
    placed.push(nextTrack < tracks.length ? tracks[nextTrack++]! : item);
    if (slot === slots && nextTrack < tracks.length) {
      placed.push(...tracks.slice(nextTrack));
      nextTrack = tracks.length;
    }
  }
  return placed;
}

export function mergeSoundCloudTracks(
  query: string,
  primary: SearchResult[],
  soundcloud: SoundCloudSearchHit[],
): SearchResult[] {
  if (soundcloud.length === 0) return primary;

  const youtube: RankedTrack[] = primary
    .filter(isTrack)
    .map((track, rank) => ({
      track,
      score: searchRelevance(query, track, rank),
    }));
  const extras = distinctSoundCloudHits(query, youtube, soundcloud);
  if (extras.length === 0) return primary;

  const ranked = [...youtube];
  for (const extra of extras) insertByScore(ranked, extra);
  return placeTracks(
    primary,
    ranked.map((entry) => entry.track),
  );
}
