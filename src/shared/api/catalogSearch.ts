import type { SearchResponse, SearchType } from "@/shared/contracts";
import { searchSoundCloudTracks, type SoundCloudSearchHit } from "@/shared/media/soundcloud";
import { searchSpotifyTracks, mergeSpotifyTracks, type SpotifyTrackHit } from "@/shared/media/spotify/spotifySearch";
import { mergeSoundCloudTracks } from "@/shared/media/search";
import { isAbortError } from "@/shared/utils/abort";
import { log } from "@/shared/utils/logger";

const SOUNDCLOUD_SEARCH_TIMEOUT_MS = 2_500;
const SPOTIFY_SEARCH_TIMEOUT_MS = 3_500;
export const YOUTUBE_SEARCH_TIMEOUT_MS = 5_000;

export type SearchPartialCallback = (items: SearchResponse["items"]) => void;
export type PrimarySearch = (signal: AbortSignal) => Promise<SearchResponse>;

function includesTracks(type: SearchType): boolean {
  return type === "track" || type === "all";
}

async function timedTrackSearch<T>(
  label: string,
  timeoutMs: number,
  search: (signal: AbortSignal) => Promise<T[]>,
  onDone?: (hits: T[]) => void,
): Promise<T[]> {
  const startedAt = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const hits = await search(controller.signal);
    log("yellow", "catalog", `${label} search: ${hits.length} hits in ${Math.round(performance.now() - startedAt)} ms`);
    onDone?.(hits);
    return hits;
  } catch (error) {
    log("yellow", "catalog", `${label} search skipped after ${Math.round(performance.now() - startedAt)} ms`, error);
    onDone?.([]);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function soundCloudTracksOrEmpty(
  query: string,
  onDone?: (hits: SoundCloudSearchHit[]) => void,
): Promise<SoundCloudSearchHit[]> {
  return timedTrackSearch(
    "soundcloud",
    SOUNDCLOUD_SEARCH_TIMEOUT_MS,
    (signal) => searchSoundCloudTracks(query, signal),
    onDone,
  );
}

function spotifyOrEmpty(
  query: string,
  onDone?: (hits: SpotifyTrackHit[]) => void,
): Promise<SpotifyTrackHit[]> {
  return timedTrackSearch(
    "spotify",
    SPOTIFY_SEARCH_TIMEOUT_MS,
    (signal) => searchSpotifyTracks(query, signal),
    onDone,
  );
}

/**
 * Streamed catalog search: every source runs concurrently and `onPartial`
 * fires with the merged results so far as each source arrives, so a slow
 * (or failing) YouTube Music search never blocks SoundCloud/Spotify hits
 * from rendering. The YouTube Music search is bounded: when it does not
 * answer within `YOUTUBE_SEARCH_TIMEOUT_MS` its request is aborted and the
 * SoundCloud/Spotify results are the answer, so search never hangs on it.
 * Resolves with the final merged response.
 *
 * Rejects only when every source failed/empty and the primary errored, so
 * callers can still show their error state for a genuinely dead search.
 */
export async function searchCatalogStreamed(
  query: string,
  type: SearchType,
  primary: PrimarySearch,
  onPartial?: SearchPartialCallback,
): Promise<SearchResponse> {
  const startedAt = performance.now();
  const ytController = new AbortController();
  let ytTimedOut = false;
  let ytTimer: ReturnType<typeof setTimeout> | undefined;
  const ytDeadline = new Promise<never>((_, reject) => {
    ytTimer = setTimeout(() => {
      ytTimedOut = true;
      // settle the race with the timeout first, then abort the in-flight request
      reject(new Error(`YouTube Music search timed out after ${YOUTUBE_SEARCH_TIMEOUT_MS} ms`));
      ytController.abort();
    }, YOUTUBE_SEARCH_TIMEOUT_MS);
  });
  const ytWork = new Promise<SearchResponse>((resolve) => resolve(primary(ytController.signal)));
  const ytSearch = Promise.race([ytWork, ytDeadline]).finally(() => clearTimeout(ytTimer));

  if (!includesTracks(type)) return ytSearch;

  let ytItems: SearchResponse["items"] | null = null;
  let ytError: unknown = null;
  let scHits: SoundCloudSearchHit[] = [];
  let spotifyHits: SpotifyTrackHit[] = [];

  const emit = () => {
    if (!onPartial) return;
    const merged = mergeSpotifyTracks(
      query,
      mergeSoundCloudTracks(query, ytItems ?? [], scHits),
      spotifyHits,
    );
    if (merged.length > 0) onPartial(merged);
  };

  const scDone = soundCloudTracksOrEmpty(query, (hits) => {
    scHits = hits;
    emit();
  });
  const spotifyDone = spotifyOrEmpty(query, (hits) => {
    spotifyHits = hits;
    emit();
  });

  const primaryDone = ytSearch.then(
    (res) => {
      ytItems = res.items;
      log("green", "catalog", `youtube music search: ${res.items.length} items in ${Math.round(performance.now() - startedAt)} ms`);
      emit();
    },
    (error: unknown) => {
      ytError = error;
      const elapsed = Math.round(performance.now() - startedAt);
      if (ytTimedOut) log("red", "catalog", `youtube music search timed out after ${elapsed} ms; keeping soundcloud/spotify results`);
      else log("red", "catalog", `youtube music search failed after ${elapsed} ms`, error);
      emit();
    },
  );

  await Promise.allSettled([primaryDone, scDone, spotifyDone]);

  const merged = mergeSpotifyTracks(
    query,
    mergeSoundCloudTracks(query, ytItems ?? [], scHits),
    spotifyHits,
  );

  if (ytItems === null) {
    if (merged.length === 0) throw ytError ?? new Error("catalog search failed");
    if (isAbortError(ytError) && !ytTimedOut) throw ytError;
  }

  return { items: merged };
}

export async function withSoundCloudTracks(
  query: string,
  type: SearchType,
  primary: Promise<SearchResponse>,
): Promise<SearchResponse> {
  return searchCatalogStreamed(query, type, () => primary);
}