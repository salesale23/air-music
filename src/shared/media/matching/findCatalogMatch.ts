import type { ImportedTrack, ImportReviewReason, SearchResult, Track } from "@/shared/contracts";
import { searchRaw, videoThumbnailCover } from "@/shared/youtube";
import { cleanSoundCloudMetadata } from "./artistTitle";
import { evaluateImportedTrack, type MatchDecision } from "./evaluate";

export type TrackMatchOutcome =
  | { status: "approved"; track: Track; score: number }
  | { status: "pending"; reason: ImportReviewReason; score?: number; proposedTrack?: Track };

type SearchFilter = "track" | "all" | "video";

const GOOD_ENOUGH_SCORE = 75;

type TrackSearchResult = Extract<SearchResult, { type: "track" }>;

function asTrack(item: TrackSearchResult): Track {
  const { type: _type, ...track } = item;
  return track;
}

function extractTracks(results: SearchResult[]): Track[] {
  return results.flatMap((item) => (item.type === "track" ? [asTrack(item)] : []));
}

function isMatch(decision: MatchDecision | undefined): decision is Extract<MatchDecision, { track: Track }> {
  return Boolean(decision && "track" in decision);
}

function mergeById(left: Track[], right: Track[]): Track[] {
  return [...new Map([...left, ...right].map((track) => [track.id, track] as const)).values()];
}

/** Searches the catalog in widening passes (track → all → bare title → video) until a match clears the bar, or reports the closest miss for review. */
export async function findCatalogMatch(source: ImportedTrack, signal?: AbortSignal): Promise<TrackMatchOutcome> {
  let searchFailed = false;
  const runSearch = async (query: string, filter: SearchFilter): Promise<Track[]> => {
    try {
      return extractTracks(await searchRaw(query, filter === "all" ? undefined : filter, signal));
    } catch (error) {
      if (signal?.aborted) throw error;
      searchFailed = true;
      console.warn("[import] catalog search failed", { query, filter, error });
      return [];
    }
  };

  const meta = cleanSoundCloudMetadata(source.title, source.artists[0]);
  let candidates = await runSearch(meta.searchQuery, "track");
  let decision = candidates.length > 0 ? evaluateImportedTrack(source, candidates) : undefined;

  const widen = async (query: string, filter: SearchFilter) => {
    const extra = await runSearch(query, filter);
    if (!extra.length) return;
    const combined = mergeById(candidates, extra);
    const next = evaluateImportedTrack(source, combined);
    if (isMatch(next) || !decision) {
      candidates = combined;
      decision = next;
    }
  };

  if (!isMatch(decision) || decision.score < GOOD_ENOUGH_SCORE) await widen(meta.searchQuery, "all");
  if (!isMatch(decision) && meta.title && meta.title !== meta.searchQuery) await widen(meta.title, "track");
  if (!isMatch(decision)) await widen(meta.searchQuery, "video");

  if (isMatch(decision)) {
    return {
      status: "approved",
      track: { ...decision.track, cover: decision.track.cover ?? videoThumbnailCover(decision.track.id) },
      score: decision.score,
    };
  }
  if (decision) {
    return {
      status: "pending",
      reason: decision.reason,
      ...(decision.score !== undefined ? { score: decision.score } : {}),
      ...(decision.proposedTrack ? { proposedTrack: decision.proposedTrack } : {}),
    };
  }
  return { status: "pending", reason: searchFailed ? "catalog_lookup_failed" : "no_catalog_candidates" };
}