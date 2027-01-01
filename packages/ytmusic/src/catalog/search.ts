import type { SearchResult, SearchType } from "../types";
import type { InnertubeRequest } from "../client";
import { mapSearchResponse } from "../mappers/search";
import { isJunkVideo, matchesQueryWell } from "./ranking";

export type InnertubeSearchFilter = SearchType | "video";

type TrackHit = Extract<SearchResult, { type: "track" }>;

const FILTER_PARAMS: Partial<Record<InnertubeSearchFilter, string>> = {
  track: "EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D",
  video: "EgWKAQIQAWoKEAkQBRAKEAMQBA%3D%3D",
  artist: "EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D",
  album: "EgWKAQIYAWoKEAkQBRAKEAMQBA%3D%3D",
  playlist: "EgWKAQIoAWoKEAkQBRAKEAMQBA%3D%3D",
};

export async function searchRaw(
  request: InnertubeRequest,
  query: string,
  filter?: InnertubeSearchFilter,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const params = filter ? FILTER_PARAMS[filter] : undefined;
  const body = await request("search", { query, ...(params ? { params } : {}) }, { signal });
  return mapSearchResponse(body);
}

function trackHits(results: SearchResult[]): TrackHit[] {
  const hits: TrackHit[] = [];
  for (const item of results) if (item.type === "track") hits.push(item);
  return hits;
}

function fulfilledValue(result: PromiseSettledResult<SearchResult[]>): SearchResult[] {
  return result.status === "fulfilled" ? result.value : [];
}

function rethrowIfAllRejected(results: PromiseSettledResult<SearchResult[]>[]): void {
  const firstRejection = results.find((result) => result.status === "rejected");
  if (firstRejection && results.every((result) => result.status === "rejected")) {
    throw firstRejection.reason;
  }
}

function trackMatches(query: string, track: TrackHit): boolean {
  return matchesQueryWell(query, track.title, track.artists.map((artist) => artist.name));
}

/** Dedupes by type:id, enriching track rows from the detailed searches when they lack a duration. */
function createResultCollector(enrichment: Map<string, TrackHit>) {
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  const add = (item: SearchResult) => {
    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (item.type !== "track") {
      results.push(item);
      return;
    }
    const detailed = enrichment.get(item.id);
    results.push(detailed?.durationMs && !item.durationMs ? { ...item, ...detailed } : item);
  };
  return { results, add };
}

async function searchSongsAndMixed(
  request: InnertubeRequest,
  query: string,
  includeMixed: boolean,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const settled = await Promise.allSettled([
    searchRaw(request, query, undefined, signal),
    searchRaw(request, query, "track", signal),
    searchRaw(request, query, "video", signal),
  ]);
  rethrowIfAllRejected(settled);
  const mixed = fulfilledValue(settled[0]!);
  const songHits = trackHits(fulfilledValue(settled[1]!));
  const videoHits = trackHits(fulfilledValue(settled[2]!));
  const enrichment = new Map<string, TrackHit>();
  for (const track of [...songHits, ...videoHits]) enrichment.set(track.id, track);
  const qualifiedVideos = videoHits.filter((video) => !isJunkVideo(video.title, query) && trackMatches(query, video));

  const { results, add } = createResultCollector(enrichment);
  const topResult = mixed[0];
  if (includeMixed && topResult && topResult.type !== "track") add(topResult);
  songHits.filter((track) => trackMatches(query, track)).forEach(add);
  if (includeMixed) {
    mixed.forEach(add);
  } else if (topResult?.type === "track" && trackMatches(query, topResult) && !isJunkVideo(topResult.title, query)) {
    add(topResult);
  }
  qualifiedVideos.forEach(add);
  songHits.filter((track) => !trackMatches(query, track)).forEach(add);
  return results;
}

async function searchTyped(
  request: InnertubeRequest,
  query: string,
  type: Exclude<SearchType, "all" | "track">,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const settled = await Promise.allSettled([
    searchRaw(request, query, undefined, signal),
    searchRaw(request, query, type, signal),
  ]);
  rethrowIfAllRejected(settled);
  const mixed = fulfilledValue(settled[0]!);
  const typed = fulfilledValue(settled[1]!).filter((item) => item.type === type);
  const { results, add } = createResultCollector(new Map());
  if (mixed[0]?.type === type) add(mixed[0]);
  typed.forEach(add);
  return results;
}

/**
 * App-facing search: "all"/"track" merge the mixed, songs and videos searches
 * (matching videos qualify, durations are backfilled from the songs);
 * other types keep the typed results with a matching top result first.
 */
export function searchCatalog(
  request: InnertubeRequest,
  query: string,
  type: SearchType = "all",
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  if (type === "all") return searchSongsAndMixed(request, query, true, signal);
  if (type === "track") return searchSongsAndMixed(request, query, false, signal);
  return searchTyped(request, query, type, signal);
}