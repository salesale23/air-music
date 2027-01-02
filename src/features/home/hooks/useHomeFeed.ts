
import { useEffect, useMemo } from "react";
import { freshFor, useCachedResource } from "@/shared/cache/useCachedResource";
import { homeFeedCacheKey, loadHomeFeed, type FeedSection, type HomeFeed } from "../homeFeedService";
import { listeningProfile } from "../listeningProfile";
import { scheduleLocalCachePush } from "@/shared/api";
import {
  applyNotInterested,
  filterAiHidden,
  scheduleAiChecks,
  usePersonalizationStore,
} from "@/features/personalization";
import type { Track } from "@/shared/types";

const EMPTY_SECTIONS: FeedSection[] = [];
export const FEED_POLICY = {
  isFresh: freshFor(5 * 60_000),
  maxAgeMs: 24 * 60 * 60_000,
};

/** Reads the one shared home-feed cache entry and tracks the profile version. */
export function useHomeFeedResource() {
  const version = listeningProfile.getVersionSnapshot();
  const { data, isLoading } = useCachedResource<HomeFeed>(
    homeFeedCacheKey(),
    () => loadHomeFeed(),
    FEED_POLICY,
  );
  return { data, isLoading, version };
}

export function useHomeFeed() {
  const { data, isLoading, version } = useHomeFeedResource();
  const aiDetection = usePersonalizationStore((state) => state.aiDetection);
  const aiResults = usePersonalizationStore((state) => state.aiResults);
  const aiOverrides = usePersonalizationStore((state) => state.aiOverrides);
  const aiUploaders = usePersonalizationStore((state) => state.aiUploaders);
  const notInterested = usePersonalizationStore((state) => state.notInterested);
  // Recommendations hide AI songs and Not Interested entries, and push similar music down.
  const feed = useMemo<HomeFeed | undefined>(() => {
    if (!data) return data;
    const clean = (tracks: Track[]) =>
      applyNotInterested(filterAiHidden(tracks), notInterested);
    const sections = data.sections
      .map((section) => ({ ...section, tracks: clean(section.tracks) }))
      .filter((section) => section.tracks.length > 0);
    return { ...data, sections, trending: clean(data.trending) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, aiDetection, aiResults, aiOverrides, aiUploaders, notInterested]);
  const sections = useMemo<FeedSection[]>(() => feed?.sections ?? EMPTY_SECTIONS, [feed]);
  useEffect(() => { if (feed) scheduleLocalCachePush(); }, [feed]);
  useEffect(() => {
    if (!feed) return;
    const tracks = [
      ...feed.sections.flatMap((section) => section.tracks),
      ...feed.trending,
    ];
    if (tracks.length > 0) scheduleAiChecks(tracks);
  }, [feed, aiDetection]);
  return { feed, sections, isLoading, version };
}
