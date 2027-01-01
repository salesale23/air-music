export const FRESH_TRACK_MS = 2_000;
export const TOP_PIN_MAX_MS = 8_000;

// Playback statuses that keep the lyrics pinned while a track is fresh.
const STATUS_LOADING = "loading";
const STATUS_IDLE = "idle";
const STATUS_PLAYING = "playing";

export function startsPinnedToTop(status: string, positionMs: number): boolean {
  if (status === STATUS_LOADING) return true;
  if (status === STATUS_IDLE) return true;
  return positionMs < FRESH_TRACK_MS;
}

export function shouldReleaseTopPin(state: {
  status: string;
  audioPaused: boolean;
  audioTimeMs: number;
  pinnedForMs: number;
}): boolean {
  const freshAudioPlaying =
    state.status === STATUS_PLAYING &&
    !state.audioPaused &&
    state.audioTimeMs < FRESH_TRACK_MS;
  if (freshAudioPlaying) return true;
  return state.pinnedForMs > TOP_PIN_MAX_MS;
}
