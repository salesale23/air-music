import { api, isLocalOnlyBaseUrl, toClientTrack } from "@/shared/api";
import type { PopularItem } from "./usePopularTracks";
import { loadWithRetry, useSessionOwner } from "./sessionAwareLoad";
import { freshFor, useCachedResource } from "@/shared/cache/useCachedResource";

const HISTORY_CACHE_KEY = "recently_played";

export const recentlyPlayedKeys = {
  all: [HISTORY_CACHE_KEY] as const,
};

const EMPTY_ITEMS: PopularItem[] = [];
const RECENT_POLICY = { isFresh: freshFor(60_000), revalidateOnFocus: true };

// history page sizing: ask for a few times the display limit within these bounds
const MAX_FETCH_LIMIT = 100;
const MIN_FETCH_LIMIT = 60;
const FETCH_LIMIT_FACTOR = 3;
const DEFAULT_LIMIT = 20;

const ALBUM_TYPE = "album";
const TRACK_TYPE = "track";

async function loadRecentlyPlayed(limit: number): Promise<PopularItem[]> {
  if (isLocalOnlyBaseUrl()) return [];
  const fetchLimit = Math.min(
    MAX_FETCH_LIMIT,
    Math.max(limit * FETCH_LIMIT_FACTOR, MIN_FETCH_LIMIT),
  );
  const history = await loadWithRetry(
    () => api.getHistory(undefined, fetchLimit),
    () => true,
  );
  const seenKeys = new Set<string>();
  const collected: PopularItem[] = [];
  for (const entry of history.items) {
    const { context, track } = entry;
    const albumId =
      context?.type === ALBUM_TYPE ? context.id || track.album?.id : undefined;

    if (albumId) {
      const albumKey = `album:${albumId}`;
      if (seenKeys.has(albumKey)) continue;
      seenKeys.add(albumKey);
      seenKeys.add(`track:${track.id}`);

      const clientTrack = toClientTrack(track);
      collected.push({
        type: ALBUM_TYPE,
        item: {
          id: albumId,
          title: track.album?.title || clientTrack.title,
          artist: clientTrack.artists,
          coverUrl: clientTrack.coverUrl,
          totalTracks: 0,
          albumType: ALBUM_TYPE,
        },
        playCount: 1,
      });
    } else {
      const trackKey = `track:${track.id}`;
      if (seenKeys.has(trackKey)) continue;
      seenKeys.add(trackKey);

      collected.push({
        type: TRACK_TYPE,
        item: toClientTrack(track),
        playCount: 1,
      });
    }

    if (collected.length >= limit) break;
  }
  return collected;
}

export function useRecentlyPlayed(limit = DEFAULT_LIMIT) {
  const owner = useSessionOwner();
  const { data, isLoading } = useCachedResource(
    `home:recent:${owner}:${limit}`,
    () => loadRecentlyPlayed(limit),
    RECENT_POLICY,
  );
  return { data: data ?? EMPTY_ITEMS, isLoading };
}
