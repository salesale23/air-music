
import { useEffect, useMemo } from "react";
import { freshFor, useCachedResource } from "@/shared/cache/useCachedResource";
import { homeFeedCacheKey, loadHomeFeed, type FeedSection, type HomeFeed } from "../homeFeedService";
import { listeningProfile } from "../listeningProfile";
import { scheduleLocalCachePush } from "@/shared/api";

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
  const sections = useMemo<FeedSection[]>(() => data?.sections ?? EMPTY_SECTIONS, [data]);
  useEffect(() => { if (data) scheduleLocalCachePush(); }, [data]);
  return { feed: data, sections, isLoading, version };
}
