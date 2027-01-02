import { useMemo } from "react";
import {
  computeAiHidden,
  usePersonalizationStore,
  type AiHiddenTarget,
  type AiHiddenTrack,
  type AiHideState,
} from "../store/personalizationStore";
import { applyNotInterested, filterNotInterested } from "../lib/notInterested";
import type { NotInterestedEntry } from "../lib/accountData";

export interface VisibleTrackLike {
  id: string;
  title: string;
  artists: string;
  artistList?: { name: string }[];
  genre?: string;
  tags?: string[];
}

/**
 * Predicate version of the AI hiding rule. Subscribes to every slice that can change the
 * outcome (results, overrides, blocked uploaders, the switch) so lists update live.
 */
export function useAiHiddenChecker(): (track: AiHiddenTarget) => boolean {
  const aiDetection = usePersonalizationStore((state) => state.aiDetection);
  const aiResults = usePersonalizationStore((state) => state.aiResults);
  const aiOverrides = usePersonalizationStore((state) => state.aiOverrides);
  const aiUploaders = usePersonalizationStore((state) => state.aiUploaders);
  return useMemo(() => {
    const state: AiHideState = { aiDetection, aiResults, aiOverrides, aiUploaders };
    return (track: AiHiddenTarget) => computeAiHidden(track, state);
  }, [aiDetection, aiResults, aiOverrides, aiUploaders]);
}

/**
 * Tracks shown in lists where AI detection applies. Not Interested is not applied here:
 * search, likes and the listener's own playlists keep showing marked songs.
 */
export function useVisibleTracks<T extends AiHiddenTrack>(tracks: readonly T[]): T[] {
  const isHidden = useAiHiddenChecker();
  return useMemo(() => {
    if (!tracks.some((track) => isHidden(track))) return [...tracks];
    return tracks.filter((track) => !isHidden(track));
  }, [tracks, isHidden]);
}

/** Same as useVisibleTracks, plus the Not Interested filter, for recommendations and feeds. */
export function useRecommendedTracks<T extends VisibleTrackLike>(tracks: readonly T[]): T[] {
  const visible = useVisibleTracks(tracks);
  const notInterested = usePersonalizationStore((state) => state.notInterested);
  return useMemo(() => applyNotInterested(visible, notInterested), [visible, notInterested]);
}

/** Not Interested entries (subscribe for lists that only need the Not Interested marker). */
export function useNotInterestedEntries(): NotInterestedEntry[] {
  return usePersonalizationStore((state) => state.notInterested);
}

export { filterNotInterested, applyNotInterested };
