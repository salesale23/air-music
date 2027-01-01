
import { useMemo } from "react";
import type { Track, TrackArtist } from "@/shared/types";
import { freshFor, useCachedResource } from "@/shared/cache/useCachedResource";
import { homeFeedCacheKey, loadHomeFeed, type HomeFeed } from "../homeFeedService";
import { listeningProfile } from "../listeningProfile";
import { searchSoundCloudTracks } from "@/shared/media/soundcloud";
import { toClientTrack } from "@/shared/api/track";
import {
  fetchChartTracks,
  GLOBAL_CHARTS_COUNTRY,
} from "@/shared/data/trendingBrowse";
import { arrangeChartForTaste } from "../chartTaste";
import { useChartCountry } from "../store/chartCountryStore";

export type PopularTrackItem = Track;

export interface PopularAlbumItem {
  id: string;
  title: string;
  artist: string;
  artistList?: TrackArtist[];
  coverUrl: string;
  totalTracks: number;
  albumType: string;
  explicit?: boolean;
}

export interface PopularPlaylistItem {
  id: string;
  title: string;
  owner: string;
  coverUrl: string;
  totalTracks: number;
}

export type PopularItem =
  | { type: "track"; item: PopularTrackItem; playCount: number }
  | { type: "album"; item: PopularAlbumItem; playCount: number }
  | { type: "playlist"; item: PopularPlaylistItem; playCount: number };

export const popularTracksKeys = { all: ["popular"] as const, onlyTracks: ["popularTracks"] as const };
export const popularTracksAllTimeKeys = { allTime: ["popularTracksAllTime"] as const };

const EMPTY_ITEMS: PopularItem[] = [];
const POPULAR_POLICY = { isFresh: freshFor(10 * 60_000) };

function feedPool(feed: HomeFeed | null | undefined): Track[] {
  return feed
    ? [...feed.sections.flatMap((s) => s.tracks), ...feed.trending]
    : [];
}

function uniqueTracks(
  pool: Track[],
  limit: number,
  requireId = false,
): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const track of pool) {
    if (requireId && !track.id) continue;
    if (seen.has(track.id)) continue;
    seen.add(track.id);
    out.push(track);
    if (out.length >= limit) break;
  }
  return out;
}

function asTrackItems(tracks: Track[]): PopularItem[] {
  return tracks.map((track) => ({
    type: "track",
    item: track,
    playCount: track.plays ?? 0,
  }));
}

async function loadFeedTracks(limit: number): Promise<PopularItem[]> {
  const feed = await loadHomeFeed().catch(() => null);
  const out = asTrackItems(uniqueTracks(feedPool(feed), limit));
  if (out.length > 0) return out;
  const hits = await searchSoundCloudTracks("trending").catch(() => []);
  return [...hits]
    .sort((a, b) => b.plays - a.plays)
    .slice(0, limit)
    .map((hit): PopularItem => ({ type: "track", item: toClientTrack(hit.track as never), playCount: hit.plays }));
}

function usePopularTracks(_range: "7d" | "all", limit: number) {
  // shares the ONE full-feed cache entry with useHomeFeed/useListeningNow:
  // no second fetch, and the projection below is memoized per feed object.
  const { data: feed, isLoading } = useCachedResource<HomeFeed>(
    homeFeedCacheKey(),
    () => loadHomeFeed(),
    POPULAR_POLICY,
  );
  const data = useMemo<PopularItem[]>(() => {
    if (!feed) return EMPTY_ITEMS;
    return asTrackItems(uniqueTracks(feedPool(feed), limit));
  }, [feed, limit]);
  return { data, isLoading };
}

export function usePopularTracksOnly(limit = 20) {
  return usePopularTracks("7d", limit);
}

export function usePopularTracksAllTime(limit = 20) {
  return usePopularTracks("all", limit);
}

export const currentlyTrendingKeys = { trending: ["currentlyTrending"] as const };

async function loadCurrentlyTrending(
  limit: number,
  country: string,
): Promise<PopularItem[]> {
  const chartLimit = limit * 2;
  const [countryChart, worldChart] = await Promise.all([
    fetchChartTracks(country, undefined, chartLimit).catch(() => [] as Track[]),
    country === GLOBAL_CHARTS_COUNTRY
      ? Promise.resolve([] as Track[])
      : fetchChartTracks(GLOBAL_CHARTS_COUNTRY, undefined, chartLimit).catch(
          () => [] as Track[],
        ),
  ]);
  const tracks = arrangeChartForTaste(
    countryChart,
    worldChart,
    listeningProfile.getSummary(),
    limit,
  );
  return asTrackItems(uniqueTracks(tracks, limit, true));
}

export function useCurrentlyTrending(limit = 20) {
  const country = useChartCountry();
  // refetch when the country or the listening profile changes
  const version = listeningProfile.getVersionSnapshot();
  const { data, isLoading } = useCachedResource<PopularItem[]>(
    "home:currentlyTrending:" + country + ":" + limit + ":" + version,
    () => loadCurrentlyTrending(limit, country),
    POPULAR_POLICY,
  );
  return { data: data ?? EMPTY_ITEMS, isLoading };
}
