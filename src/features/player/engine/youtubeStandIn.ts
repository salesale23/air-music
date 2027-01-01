import { toVideoId as extractVideoId } from "@/shared/youtube";
import { findCatalogMatch as lookupCatalogMatch } from "@/shared/media/matching";
import type { PlayableTrack as StreamTrack } from "./playbackStream";

export const YOUTUBE_DURATION_TOLERANCE_MS: number = 2_000;

const videoIdByTrack = new Map<string, string>();

export const clearYoutubeStandInCache = (): void => {
  videoIdByTrack.clear();
};

export const durationWithinTolerance = (
  wantedMs: number,
  candidateMs: number | null | undefined,
): boolean =>
  !wantedMs ||
  !candidateMs ||
  Math.abs(candidateMs - wantedMs) <= YOUTUBE_DURATION_TOLERANCE_MS;

/** Catalog-approved full-length video for a track that has no video id of its own. */
export async function findYoutubeStandIn(
  track: StreamTrack,
  signal?: AbortSignal,
): Promise<string | null> {
  const known = videoIdByTrack.get(track.id);
  if (known) return known;
  if (!track.title.trim()) return null;

  const performer = track.artists.trim();
  const request = {
    sourceId: track.id,
    title: track.title,
    artists: performer ? [performer] : [],
    ...(track.durationMs > 0 ? { durationMs: track.durationMs } : {}),
  };
  const verdict = await lookupCatalogMatch(request, signal);
  if (verdict.status !== "approved") return null;

  const wanted = track.durationMs ?? 0;
  const offered = verdict.track.durationMs;
  if (!durationWithinTolerance(wanted, offered)) return null;

  const videoId = extractVideoId(verdict.track.id);
  if (videoId) videoIdByTrack.set(track.id, videoId);
  return videoId;
}
