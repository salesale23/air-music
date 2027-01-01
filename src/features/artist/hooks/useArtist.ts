import { queryCache } from "@/shared/cache/queryCache";
import { useCachedQuery } from "@/shared/cache/useCachedQuery";
import {
  api,
  mediaUrl,
  toMaxQualityAvatarUrl,
  toClientTrack,
} from "@/shared/api";
import type { Track } from "@/shared/types";

export interface ArtistAlbumViewModel {
  id: string;
  title: string;
  coverUrl: string;
  releaseDate?: string;
  totalTracks?: number;
  explicit?: boolean;
}

export interface ArtistReleaseViewModel extends ArtistAlbumViewModel {
  releaseType: "single" | "ep";
}

export interface ArtistPageData {
  title: string;
  description: string;
  coverUrl: string;
  monthlyListeners?: string;
  verified: boolean;
  followers?: number;
  totalListens?: number;
  totalTracks?: number;
  tracks: Track[];
  popularSongs: Track[];
  albums: ArtistAlbumViewModel[];
  reposts: Track[];
  singles: ArtistReleaseViewModel[];
}

/** the parts of an api release the artist page keeps */
interface ReleaseSource {
  id: string;
  title: string;
  cover?: { url: string } | null;
  year?: number | string;
  totalTracks?: number;
  trackCount?: number;
  explicit?: boolean;
}

function releaseFields(item: ReleaseSource) {
  const base = {
    id: item.id,
    title: item.title,
    coverUrl: item.cover ? mediaUrl(item.cover.url) : "",
    totalTracks: item.totalTracks ?? item.trackCount,
    explicit: item.explicit,
  };
  return item.year ? { ...base, releaseDate: String(item.year) } : base;
}

async function loadArtistPage(artistId: string): Promise<ArtistPageData> {
  const artist = await api.getArtist(artistId);
  const tracks = artist.tracks.map(toClientTrack);

  return {
    title: artist.name,
    description: artist.bio?.trim() || "",
    coverUrl: artist.cover
      ? toMaxQualityAvatarUrl(mediaUrl(artist.cover.url))
      : "",
    monthlyListeners: artist.monthlyListeners,
    verified: Boolean(artist.verified),
    followers: artist.followers,
    totalTracks: tracks.length,
    tracks,
    popularSongs: tracks.slice(0, 5),
    albums: artist.albums.map((album) => releaseFields(album)),
    reposts: [],
    singles: artist.singles.map((single) => ({
      ...releaseFields(single),
      releaseType: single.releaseType,
    })),
  };
}

const ARTIST_STALE_MS = 10 * 60 * 1000;
const ARTIST_KEY_PREFIX = "artist:";

function artistCacheKey(id: string): string {
  return `${ARTIST_KEY_PREFIX}${id}`;
}

export function prefetchArtist(id: string): void {
  const key = artistCacheKey(id);
  if (queryCache.get(key)) return;
  void queryCache
    .fetchWithSwr(key, () => loadArtistPage(id), {
      staleTimeMs: ARTIST_STALE_MS,
    })
    .catch(() => undefined);
}

export function useArtist(id: string | null) {
  const cacheKey = id ? artistCacheKey(id) : null;
  // without an id there is no cache key and the loader is never called
  return useCachedQuery<ArtistPageData>(
    cacheKey,
    () => loadArtistPage(id ?? ""),
    ARTIST_STALE_MS,
  );
}
