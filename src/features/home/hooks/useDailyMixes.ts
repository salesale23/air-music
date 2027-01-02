import { useEffect, useMemo } from "react";
import {
  isHiddenTrack,
  useHiddenStore,
} from "@/features/player/store/hiddenStore";
import type { HiddenItem } from "@/shared/api";
import { api, toClientTrack } from "@/shared/api";
import { queryCache } from "@/shared/cache/queryCache";
import type { Track } from "@/shared/types";
import type { CollectionPageData } from "@/features/collection/hooks/useCollection";
import { loadWithRetry, useSessionOwner } from "./sessionAwareLoad";
import { freshFor, useCachedResource } from "@/shared/cache/useCachedResource";
import { loadHomeFeed } from "../homeFeedService";
import {
  applyNotInterested,
  filterAiHidden,
  scheduleAiChecks,
  usePersonalizationStore,
} from "@/features/personalization";

// The api supplies each mix's artists and tracks. The cover comes from the
// first track that has one, while the subtitle is assembled from the artists.
export interface DailyMix {
  id: string;
  title: string;
  clusterArtists: string[];
  coverUrl?: string;
  trackCount: number;
  tracks: Track[];
}

export function getDailyMixArtists(
  clusterArtists?: string[],
  tracks?: Track[],
  targetCount: number = 4,
): string[] {
  const taken = new Set<string>();
  const names: string[] = [];

  const full = () => names.length >= targetCount;

  const pushName = (candidate?: string) => {
    if (!candidate) return;
    const label = candidate.trim();
    const key = label.toLowerCase();
    if (!label || key === "unknown" || taken.has(key)) return;
    taken.add(key);
    names.push(label);
  };

  const takeFrom = (raw: string) => {
    pushName(raw);
    return full();
  };

  if (Array.isArray(clusterArtists)) {
    for (const artist of clusterArtists) {
      if (takeFrom(artist)) return names;
    }
  }

  if (Array.isArray(tracks)) {
    for (const track of tracks) {
      if (track.artistList && track.artistList.length > 0) {
        for (const credited of track.artistList) {
          if (takeFrom(credited.name)) return names;
        }
      } else if (track.artists) {
        const split = track.artists
          .split(",")
          .map((piece) => piece.trim())
          .filter(Boolean);
        for (const piece of split) {
          if (takeFrom(piece)) return names;
        }
      }
    }
  }

  return names;
}

const NO_MIXES: DailyMix[] = [];

function withoutHidden(mixes: DailyMix[], hidden: HiddenItem[]): DailyMix[] {
  if (hidden.length === 0) return mixes;
  return mixes.flatMap((mix) => {
    const kept = mix.tracks.filter((track) => !isHiddenTrack(track, hidden));
    if (kept.length === mix.tracks.length) return [mix];
    if (kept.length === 0) return [];
    return [
      {
        ...mix,
        tracks: kept,
        trackCount: kept.length,
        coverUrl: kept.find((track) => track.coverUrl)?.coverUrl,
      },
    ];
  });
}

type DailyMixRows = Awaited<ReturnType<typeof api.getDailyMixes>>["items"];

function toDailyMixes(rows: DailyMixRows): DailyMix[] {
  return rows.map((mix) => {
    const tracks = mix.tracks.map((entry) => toClientTrack(entry));
    return {
      id: mix.id,
      title: mix.title,
      clusterArtists: getDailyMixArtists(mix.clusterArtists, tracks, 4),
      coverUrl: tracks.find((track) => track.coverUrl)?.coverUrl,
      trackCount: tracks.length,
      tracks,
    };
  });
}

async function fallbackMixes(): Promise<DailyMix[]> {
  const feed = await loadHomeFeed().catch(() => null);
  const recent = feed
    ? feed.sections.flatMap((section) => section.tracks).slice(0, 30)
    : [];
  const picked = recent.length ? recent : (feed?.trending ?? []);
  if (recent.length === 0) return [];
  return [
    {
      id: "air-trending",
      title: "Recommended",
      clusterArtists: getDailyMixArtists([], picked, 4),
      coverUrl: picked.find((track) => track.coverUrl)?.coverUrl,
      trackCount: picked.length,
      tracks: picked,
    },
  ];
}

export function primeMixCollection(mix: DailyMix): void {
  const subtitle =
    mix.clusterArtists.length > 0 ? mix.clusterArtists.join(", ") : "Daily Mix";
  const payload: CollectionPageData = {
    type: "playlist",
    title: mix.title,
    author: subtitle,
    coverUrl: mix.coverUrl || "",
    tracks: mix.tracks,
    isDailyMix: true,
  };
  queryCache.set(`collection:playlist:${mix.id}`, payload, 10 * 60_000);
}

function primeMixCollections(mixes: DailyMix[]): void {
  mixes.forEach((mix) => primeMixCollection(mix));
}

export function dailyMixesCacheKey(account: string): string {
  return `home:daily-mixes:${account}`;
}

const MIX_CACHE_POLICY = {
  isFresh: freshFor(10 * 60_000),
  revalidateOnFocus: true,
  sessionOnly: true,
};

export function useDailyMixes() {
  const owner = useSessionOwner();
  const cached = useCachedResource(
    dailyMixesCacheKey(owner),
    () =>
      loadWithRetry(
        () => api.getDailyMixes(),
        () => true,
      )
        .then((response) => {
          const mixes = toDailyMixes(response.items);
          return mixes.length > 0 ? mixes : fallbackMixes();
        })
        .catch(() => fallbackMixes()),
    MIX_CACHE_POLICY,
  );

  const hiddenItems = useHiddenStore((state) => state.items);
  const aiDetection = usePersonalizationStore((state) => state.aiDetection);
  const aiResults = usePersonalizationStore((state) => state.aiResults);
  const aiOverrides = usePersonalizationStore((state) => state.aiOverrides);
  const aiUploaders = usePersonalizationStore((state) => state.aiUploaders);
  const notInterested = usePersonalizationStore((state) => state.notInterested);
  // Mixes hide AI songs and Not Interested entries and show less similar music.
  const visibleMixes = useMemo(() => {
    const base = cached.data ? withoutHidden(cached.data, hiddenItems) : NO_MIXES;
    return base.flatMap((mix) => {
      const tracks = applyNotInterested(filterAiHidden(mix.tracks), notInterested);
      if (tracks.length === 0) return [];
      return [
        {
          ...mix,
          tracks,
          trackCount: tracks.length,
          coverUrl: tracks.find((track) => track.coverUrl)?.coverUrl ?? mix.coverUrl,
        },
      ];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cached.data, hiddenItems, aiDetection, aiResults, aiOverrides, aiUploaders, notInterested]);

  useEffect(() => {
    primeMixCollections(visibleMixes);
  }, [visibleMixes]);

  useEffect(() => {
    const tracks = visibleMixes.flatMap((mix) => mix.tracks);
    if (tracks.length > 0) scheduleAiChecks(tracks);
  }, [visibleMixes, aiDetection]);

  return { data: visibleMixes, isLoading: cached.isLoading };
}
