import type { LyricsClock } from "@/features/lyrics";
import { usePlayerStore } from "../store/playerStore";

const MAX_CARRY_MS = 100;
const MAX_STALL_MS = 250;

interface ClockAnchor {
  mediaMs: number;
  frameMs: number;
  rate: number;
}

export function audioElement(): HTMLAudioElement | null {
  return document.getElementById("air-audio") as HTMLAudioElement | null;
}

function isRunning(audio: HTMLAudioElement): boolean {
  return !audio.paused && !audio.ended && audio.readyState > 2;
}

/** Smooth lyrics clock: anchors on the real media time, carries up to 100ms between frames, resets after a >250ms stall. */
export function createMediaClock(): LyricsClock {
  let anchor: ClockAnchor | null = null;
  let lastFrameMs = 0;
  return {
    timeMs: () => {
      const audio = audioElement();
      if (!audio || Number.isNaN(audio.currentTime)) {
        anchor = null;
        return usePlayerStore.getState().positionMs;
      }
      const mediaMs = audio.currentTime * 1000;
      const frameMs = performance.now();
      const stalled = lastFrameMs > 0 && frameMs - lastFrameMs > MAX_STALL_MS;
      lastFrameMs = frameMs;
      if (stalled) anchor = null;
      if (!isRunning(audio) || !anchor || anchor.mediaMs !== mediaMs) {
        anchor = { mediaMs, frameMs, rate: audio.playbackRate };
        return mediaMs;
      }
      const carried = Math.min(
        Math.max(frameMs - anchor.frameMs, 0),
        MAX_CARRY_MS,
      );
      return anchor.mediaMs + carried * anchor.rate;
    },
    playing: () => {
      const audio = audioElement();
      return Boolean(audio && !audio.paused);
    },
  };
}