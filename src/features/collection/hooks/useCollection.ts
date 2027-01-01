import { api, mediaUrl, toClientTrack } from "@/shared/api";
import { queryCache } from "@/shared/cache/queryCache";
import { useCachedQuery } from "@/shared/cache/useCachedQuery";
import type { Track } from "@/shared/types";
import { YOUTUBE_THUMBNAIL_HOST } from "@/shared/youtube";
import { getDailyMixArtists } from "@/features/home/hooks/useDailyMixes";

export interface CollectionPageData {
  type?: "playlist" | "album";
  title: string;
  author?: string;
  artists?: { id: string | null; name: string }[];
  description?: string;
  year?: number;
  coverUrl: string;
  tracks: Track[];
  isDailyMix?: boolean;
}

type DailyMixItem = Awaited<
  ReturnType<typeof api.getDailyMixes>
>["items"][number];

type ReleaseLookup =
  | { kind: "playlist"; page: Awaited<ReturnType<typeof api.getPlaylist>> }
  | { kind: "album"; page: Awaited<ReturnType<typeof api.getAlbum>> };

const COLLECTION_STALE_MS = 5 * 60 * 1000;
const DAILY_MIX_PREFIX = "daily-mix-";
const MAX_MIX_ARTISTS = 4;

function collectionCacheKey(type: string, id: string): string {
  return ["collection", type, id].join(":");
}

function mixToPage(mix: DailyMixItem): CollectionPageData {
  const tracks = mix.tracks.map((raw) => toClientTrack(raw));
  const artists = getDailyMixArtists(
    mix.clusterArtists,
    tracks,
    MAX_MIX_ARTISTS,
  );
  return {
    type: "playlist",
    title: mix.title,
    author: artists.join(", ") || "Daily Mix",
    coverUrl: tracks.find((track) => track.coverUrl)?.coverUrl ?? "",
    tracks,
    isDailyMix: true,
  };
}

async function findDailyMix(id: string): Promise<CollectionPageData | null> {
  if (!id.startsWith(DAILY_MIX_PREFIX)) return null;
  const { items } = await api.getDailyMixes();
  const match = items.find((item) => item.id === id);
  return match ? mixToPage(match) : null;
}

function applyAlbumDetails(
  track: Track,
  album: { id: string; title: string },
  coverUrl: string,
): Track {
  const keepAlbum = Boolean(track.album?.id);
  const replaceCover =
    Boolean(coverUrl) &&
    (!track.coverUrl || track.coverUrl.includes(YOUTUBE_THUMBNAIL_HOST));
  if (keepAlbum && !replaceCover) return track;
  return {
    ...track,
    album: keepAlbum ? track.album : album,
    ...(replaceCover ? { coverUrl } : {}),
  };
}

async function fetchRelease(kind: string, id: string): Promise<ReleaseLookup> {
  return kind === "playlist"
    ? { kind: "playlist", page: await api.getPlaylist(id) }
    : { kind: "album", page: await api.getAlbum(id) };
}

function releaseToPage(
  lookup: ReleaseLookup,
  decodedId: string,
): CollectionPageData {
  const { page } = lookup;
  const coverUrl = page.cover ? mediaUrl(page.cover.url) : "";
  const album = { id: decodedId, title: page.title };
  const tracks =
    page.type === "album"
      ? page.tracks.map((raw) =>
          applyAlbumDetails(toClientTrack(raw), album, coverUrl),
        )
      : page.tracks.map((raw) => toClientTrack(raw));

  const shared = {
    type: page.type,
    title: page.title,
    year: page.year,
    coverUrl,
    tracks,
  };
  if (lookup.kind === "playlist") {
    return {
      ...shared,
      author: lookup.page.author,
      description: lookup.page.description,
    };
  }
  return { ...shared, artists: lookup.page.artists };
}

async function loadCollection(
  type: string,
  id: string,
): Promise<CollectionPageData> {
  if (type === "playlist") {
    const mix = await findDailyMix(id);
    if (mix) return mix;
  }
  const decodedId = id ? decodeURIComponent(id) : "";
  return releaseToPage(await fetchRelease(type, id), decodedId);
}

export async function fetchCollection(
  type: string,
  id: string,
): Promise<CollectionPageData> {
  const { data } = await queryCache.fetchWithSwr(
    collectionCacheKey(type, id),
    () => loadCollection(type, id),
    { staleTimeMs: COLLECTION_STALE_MS },
  );
  return data;
}

export function prefetchCollection(type: string, id: string): void {
  const key = collectionCacheKey(type, id);
  if (queryCache.get(key)) return;
  void queryCache
    .fetchWithSwr(key, () => loadCollection(type, id), {
      staleTimeMs: COLLECTION_STALE_MS,
    })
    .catch(() => undefined);
}

export function useCollection(type: string | null, id: string | null) {
  const cacheKey = type && id ? collectionCacheKey(type, id) : null;
  return useCachedQuery<CollectionPageData>(
    cacheKey,
    () => loadCollection(type ?? "", id ?? ""),
    COLLECTION_STALE_MS,
  );
}
