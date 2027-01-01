import { usePlayerStore } from "@/features/player/store/playerStore";
import type { Track } from "@/shared/types";
import { recordPlayedMs, resetStatsPlay } from "../store/statsStore";

export interface StatsAudioLike {
  paused: boolean;
  ended: boolean;
  readyState: number;
  currentTime: number;
  playbackRate: number;
  duration: number;
}

interface ActivePlay {
  track: Track;
  lastMediaSec: number | null;
  lastWallMs: number | null;
}

const TICK_INTERVAL_MS = 500;
const MAX_STEP_SEC = 1.5;
const MAX_WALL_GAP_MS = 2500;
const TRACK_END_MARGIN_SEC = 0.25;
const LOOP_RESTART_RATIO = 0.5;
const FALLBACK_END_STEP_SEC = 0.5;

function isReallyPlaying(audio: StatsAudioLike): boolean {
  const ready = audio.readyState >= 2;
  return (
    !audio.paused && !audio.ended && ready && Number.isFinite(audio.currentTime)
  );
}

function mediaDeltaMs(
  previousSec: number,
  currentSec: number,
  durationSec: number,
): number {
  if (!Number.isFinite(previousSec) || !Number.isFinite(currentSec)) return 0;
  let deltaSec = currentSec - previousSec;
  const wrapped =
    deltaSec < -0.001 && Number.isFinite(durationSec) && durationSec > 0;
  if (wrapped && currentSec < previousSec * LOOP_RESTART_RATIO) {
    deltaSec = durationSec - previousSec + currentSec;
  }
  if (!(deltaSec > 0)) return 0;
  if (deltaSec > MAX_STEP_SEC) return 0;
  return Math.round(deltaSec * 1000);
}

function newActivePlay(track: Track): ActivePlay {
  return { track, lastMediaSec: null, lastWallMs: null };
}

export class PlaybackStatsTracker {
  private currentPlay: ActivePlay | null = null;
  private media: StatsAudioLike | null = null;
  private listeners: Array<() => void> = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  private beginPlay(track: Track): ActivePlay {
    const play = newActivePlay(track);
    this.currentPlay = play;
    return play;
  }

  private syncCursor(audio: StatsAudioLike | null): void {
    const play = this.currentPlay;
    if (!play) return;
    const position =
      audio && Number.isFinite(audio.currentTime) ? audio.currentTime : null;
    play.lastMediaSec = position;
    play.lastWallMs = Date.now();
  }

  private getAudio(): StatsAudioLike | null {
    if (typeof document === "undefined") return null;
    const element = document.getElementById(
      "air-audio",
    ) as HTMLAudioElement | null;
    return element ?? this.media;
  }

  start(): void {
    if (this.running || typeof window === "undefined") return;
    this.running = true;

    const initial = usePlayerStore.getState();
    if (initial.currentTrack) this.beginPlay(initial.currentTrack);

    const unsubscribe = usePlayerStore.subscribe((state, prev) => {
      const nextId = state.currentTrack?.id ?? null;
      const previousId = prev.currentTrack?.id ?? null;
      if (nextId === previousId) return;
      const rate = this.getAudio()?.playbackRate ?? 1;
      this.flushCompleted(prev.currentTrack, rate);
      if (!state.currentTrack) {
        this.currentPlay = null;
        return;
      }
      this.beginPlay(state.currentTrack);
      if (state.status !== "playing") resetStatsPlay(state.currentTrack.id);
      this.media = this.getAudio();
      if (this.media && Number.isFinite(this.media.currentTime)) {
        this.syncCursor(this.media);
      }
    });
    this.listeners.push(unsubscribe);

    const onFocus = () => this.syncCursor(this.getAudio());
    window.addEventListener("focus", onFocus);
    this.listeners.push(() => window.removeEventListener("focus", onFocus));

    this.timer = setInterval(() => this.tick(), TICK_INTERVAL_MS);
    this.listeners.push(() => {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
    });
  }

  stop(): void {
    this.flushCompleted(usePlayerStore.getState().currentTrack, 1);
    for (const detach of this.listeners) detach();
    this.listeners = [];
    this.running = false;
    this.currentPlay = null;
  }

  private flushCompleted(track: Track | null, _rate: number): void {
    const play = this.currentPlay;
    if (!track?.id || !play || play.track.id !== track.id) return;
    const audio = this.getAudio();
    if (!audio) return;
    const duration = audio.duration;
    if (
      !Number.isFinite(audio.currentTime) ||
      !Number.isFinite(duration) ||
      !(duration > 0)
    ) {
      return;
    }
    if (audio.currentTime < duration - TRACK_END_MARGIN_SEC) return;
    const previous =
      play.lastMediaSec ??
      Math.max(0, audio.currentTime - FALLBACK_END_STEP_SEC);
    const delta = mediaDeltaMs(previous, audio.currentTime, duration);
    if (delta > 0 && isReallyPlaying(audio)) {
      recordPlayedMs(track, delta, true);
    }
  }

  private tick(): void {
    const state = usePlayerStore.getState();
    const track = state.currentTrack;
    if (!track?.id || !track.title) return;
    if (!this.currentPlay || this.currentPlay.track.id !== track.id) {
      this.beginPlay(track);
    }
    const active = this.currentPlay;
    if (!active) return;
    const audio = this.getAudio();
    if (audio) this.media = audio;
    if (state.status !== "playing" || !audio || !isReallyPlaying(audio)) {
      this.syncCursor(audio);
      return;
    }
    const now = Date.now();
    const currentSec = audio.currentTime;
    if (active.lastMediaSec === null || active.lastWallMs === null) {
      active.lastMediaSec = currentSec;
      active.lastWallMs = now;
      return;
    }
    const deltaMs = mediaDeltaMs(
      active.lastMediaSec,
      currentSec,
      audio.duration,
    );
    const wallDelta = now - active.lastWallMs;
    if (deltaMs > 0 && wallDelta <= MAX_WALL_GAP_MS) {
      if (state.status !== "playing" && state.status !== "loading") {
        active.lastMediaSec = currentSec;
        active.lastWallMs = now;
        return;
      }
      recordPlayedMs(track, deltaMs);
    }
    active.lastMediaSec = currentSec;
    active.lastWallMs = now;
  }

  sampleForTest(audio: StatsAudioLike, track: Track): number {
    const play = this.currentPlay;
    if (!play || play.track.id !== track.id) {
      const begun = this.beginPlay(track);
      begun.lastMediaSec = audio.currentTime;
      begun.lastWallMs = Date.now();
      return 0;
    }
    const previous = play.lastMediaSec ?? audio.currentTime;
    const delta = mediaDeltaMs(previous, audio.currentTime, audio.duration);
    play.lastMediaSec = audio.currentTime;
    play.lastWallMs = Date.now();
    return delta;
  }
}

export function createPlaybackStatsTracker(): PlaybackStatsTracker {
  return new PlaybackStatsTracker();
}
