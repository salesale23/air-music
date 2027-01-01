import { api, isLocalOnlyBaseUrl } from "@/shared/api";
import type { PopularItem } from "./usePopularTracks";
import { freshFor, useCachedResource } from "@/shared/cache/useCachedResource";
import { fetchChartAlbums } from "@/shared/data/trendingBrowse";

const EMPTY_ITEMS: PopularItem[] = [];
const EXPLORE_FRESH_MS = 10 * 60_000;
const EXPLORE_POLICY = { isFresh: freshFor(EXPLORE_FRESH_MS) };
const HOME_CACHE_PREFIX = `home:`;
const POPULAR_ALBUMS_KEY = "popular-albums";
const MOST_SAVED_KEY = "most-saved";
const MIN_TOP_ALBUM_TRACKS = 5;
const TOP_ALBUMS_LIMIT = 20;
const TOP_ALBUMS_WINDOW = "7d";
const TOP_ALBUMS_FETCH_LIMIT = TOP_ALBUMS_LIMIT * 2;
const MOST_SAVED_WINDOW = "all";
const MOST_SAVED_LIMIT = 20;
const KIND_ALBUM = "album";
const KIND_PLAYLIST = "playlist";
const EMPTY_COVER_URL = "";
const ALBUM_TYPE = "album";

function useCachedItems(key: string, load: () => Promise<PopularItem[]>) {
  const { data, isLoading } = useCachedResource(
    `${HOME_CACHE_PREFIX}${key}`,
    load,
    EXPLORE_POLICY,
  );
  return { items: data ?? EMPTY_ITEMS, isLoading };
}

function toAlbumItem(album: {
  id: string;
  title: string;
  artist: string;
  coverUrl?: string | null;
  totalTracks: number;
}): PopularItem {
  return {
    type: KIND_ALBUM,
    item: {
      id: album.id,
      title: album.title,
      artist: album.artist,
      coverUrl: album.coverUrl ?? EMPTY_COVER_URL,
      totalTracks: album.totalTracks,
      albumType: ALBUM_TYPE,
    },
    playCount: 0,
  };
}

async function fallbackAlbums(): Promise<PopularItem[]> {
  const chartAlbums = await fetchChartAlbums().catch(() => []);
  return chartAlbums.map(toAlbumItem);
}

async function loadPopularAlbums(): Promise<PopularItem[]> {
  if (isLocalOnlyBaseUrl()) return fallbackAlbums();
  const reply = await api
    .getPopularAlbums(TOP_ALBUMS_WINDOW, TOP_ALBUMS_FETCH_LIMIT)
    .catch(() => null);
  if (!reply || reply.items.length === 0) return fallbackAlbums();
  const fullAlbums = reply.items
    .filter((album) => album.trackCount >= MIN_TOP_ALBUM_TRACKS)
    .slice(0, TOP_ALBUMS_LIMIT);
  return fullAlbums.map((album) => ({
    type: KIND_ALBUM,
    item: {
      id: album.id,
      title: album.title,
      artist: album.artist,
      ...(album.artists?.length ? { artistList: album.artists } : {}),
      coverUrl: album.coverUrl ?? EMPTY_COVER_URL,
      totalTracks: album.trackCount,
      albumType: ALBUM_TYPE,
    },
    playCount: album.playCount,
  }));
}

function toMostSavedItem(entry: {
  type: string;
  id: string;
  title: string;
  subtitle: string;
  artists?: { id?: string; name: string }[];
  coverUrl?: string | null;
  saves: number;
}): PopularItem {
  if (entry.type === KIND_ALBUM) {
    return {
      type: KIND_ALBUM,
      item: {
        id: entry.id,
        title: entry.title,
        artist: entry.subtitle,
        ...(entry.artists?.length ? { artistList: entry.artists } : {}),
        coverUrl: entry.coverUrl ?? EMPTY_COVER_URL,
        totalTracks: 0,
        albumType: ALBUM_TYPE,
      },
      playCount: entry.saves,
    };
  }
  return {
    type: KIND_PLAYLIST,
    item: {
      id: entry.id,
      title: entry.title,
      owner: entry.subtitle,
      coverUrl: entry.coverUrl ?? EMPTY_COVER_URL,
      totalTracks: 0,
    },
    playCount: entry.saves,
  };
}

async function loadMostSaved(): Promise<PopularItem[]> {
  if (isLocalOnlyBaseUrl()) return fallbackAlbums();
  const reply = await api
    .getMostSaved(MOST_SAVED_WINDOW, MOST_SAVED_LIMIT)
    .catch(() => null);
  if (!reply || reply.items.length === 0) return fallbackAlbums();
  return reply.items.map(toMostSavedItem);
}

export function usePopularAlbums() {
  return useCachedItems(POPULAR_ALBUMS_KEY, loadPopularAlbums);
}

export function useMostSaved() {
  return useCachedItems(MOST_SAVED_KEY, loadMostSaved);
}
