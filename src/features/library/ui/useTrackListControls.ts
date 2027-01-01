import { useCallback, useEffect, useMemo, type RefObject } from "react";
import { playerEngine } from "@/features/player";
import type { Track } from "@/shared/types";
import { useTrackSearch } from "./TrackSearch";
import { useTrackSort } from "./TrackSort";

/**
 * Sort, search and playback controls shared by the library track pages
 * (local files, cached songs and saved likes). Also resets the scroll
 * position whenever the search or sort changes.
 */
export function useTrackListControls<T extends Track>(
  tracks: T[],
  pageKey: string,
  context: string,
  scrollRef: RefObject<HTMLDivElement | null>,
) {
  const sort = useTrackSort(tracks, pageKey);
  const search = useTrackSearch(sort.sorted, pageKey);
  const entries = useMemo(
    () =>
      search.matches ?? sort.sorted.map((track, index) => ({ track, index })),
    [search.matches, sort.sorted],
  );

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [search.activeQuery, sort.option, scrollRef]);

  const playAll = useCallback(() => {
    if (!sort.sorted.length) return;
    playerEngine.clearQueue();
    void playerEngine.playTrack(sort.sorted[0], sort.sorted, context);
  }, [sort.sorted, context]);

  const shuffle = useCallback(() => {
    if (!sort.sorted.length) return;
    playerEngine.clearQueue();
    void playerEngine.playShuffled(sort.sorted, context);
  }, [sort.sorted, context]);

  const submitSearch = useCallback(() => {
    const first = search.matches?.[0];
    if (first) void playerEngine.playTrack(first.track, sort.sorted, context);
  }, [search.matches, sort.sorted, context]);

  return { sort, search, entries, playAll, shuffle, submitSearch };
}
