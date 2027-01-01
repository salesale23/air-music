import { usePlayerStore as playerStore } from "../store/playerStore";
import {
  useHoldingPatternStore as patternStore,
  type HoldingPatternState as PatternSnapshot,
} from "../store/holdingPatternStore";

export const HOLDING_MIN_LOOP_MS = 1_000;
export const HOLDING_END_MARGIN_MS: number = 400;
const POLL_MS = 25;
const OK: HoldingPickResult = "ok";
const SEEK_GUARD_MS = 200;

export type HoldingPickResult =
  "ok" | "no-track" | "track-too-short" | "no-start" | "end-too-early";

type PatternIO = {
  getAudio: () => HTMLAudioElement | null;
  seek: (positionMs: number) => void;
};

type CompletePattern = PatternSnapshot & {
  readonly trackId: string;
  readonly startMs: number;
  readonly endMs: number;
};

const patternSnapshot = () => patternStore.getState();
const playerSnapshot = () => playerStore.getState();

function currentDurationMs(): number {
  const { durationMs, currentTrack } = playerSnapshot();
  return durationMs > 0 ? durationMs : (currentTrack?.durationMs ?? 0);
}

const clampPosition = (positionMs: number, durationMs: number): number =>
  Math.max(0, Math.min(Math.round(positionMs), durationMs));

const hasAllPoints = (pattern: PatternSnapshot): pattern is CompletePattern =>
  pattern.trackId !== null &&
  pattern.startMs !== null &&
  pattern.endMs !== null;

function identicalPattern(
  left: PatternSnapshot,
  right: PatternSnapshot,
): boolean {
  const keys = [left.trackId, left.startMs, left.endMs, left.active];
  const mirror = [right.trackId, right.startMs, right.endMs, right.active];
  return keys.every((entry, index) => entry === mirror[index]);
}

export class HoldingPattern {
  private readonly io: PatternIO;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private lastSeekAt = 0;

  constructor(io: PatternIO) {
    this.io = io;
  }

  pickStart(requestedMs?: number): HoldingPickResult {
    const player = playerSnapshot();
    const song = player.currentTrack;
    if (!song) return "no-track";

    const duration = currentDurationMs();
    const maxStart = duration - HOLDING_END_MARGIN_MS - HOLDING_MIN_LOOP_MS;
    if (maxStart < 0) return "track-too-short";

    const requested = requestedMs ?? player.positionMs;
    const startMs = Math.min(clampPosition(requested, duration), maxStart);
    const prior = patternSnapshot();
    const priorEnd = prior.endMs;
    const keepsPriorEnd =
      prior.trackId === song.id &&
      priorEnd !== null &&
      priorEnd >= startMs + HOLDING_MIN_LOOP_MS;
    const endMs = keepsPriorEnd ? priorEnd : null;

    this.applyPattern({
      trackId: song.id,
      startMs,
      endMs,
      active: endMs !== null,
    });
    return OK;
  }

  pickEnd(requestedMs?: number): HoldingPickResult {
    const player = playerSnapshot();
    const song = player.currentTrack;
    if (!song) return "no-track";

    const prior = patternSnapshot();
    const startMs = prior.startMs;
    if (prior.trackId !== song.id || startMs === null) return "no-start";

    const duration = currentDurationMs();
    const maxEnd = duration - HOLDING_END_MARGIN_MS;
    if (maxEnd - startMs < HOLDING_MIN_LOOP_MS) return "track-too-short";

    const requested = requestedMs ?? player.positionMs;
    const endMs = Math.min(clampPosition(requested, duration), maxEnd);
    if (startMs + HOLDING_MIN_LOOP_MS > endMs) return "end-too-early";

    this.applyPattern({ trackId: song.id, startMs, endMs, active: true });
    return OK;
  }

  setActive(active: boolean): void {
    const pattern = patternSnapshot();
    if (!hasAllPoints(pattern) || pattern.endMs <= pattern.startMs) return;
    if (active === pattern.active) {
      if (active) this.checkBoundary();
      return;
    }
    const { startMs, endMs, trackId } = pattern;
    this.applyPattern({ trackId, startMs, endMs, active });
  }

  clear(): void {
    this.stopLoop();
    patternSnapshot().clearPattern();
  }

  handleTrackChanged(trackId: string | null): void {
    const owner = patternSnapshot().trackId;
    if (owner !== null && owner !== trackId) this.clear();
  }

  destroy(): void {
    this.stopLoop();
  }

  private applyPattern(next: PatternSnapshot): void {
    const current = patternSnapshot();
    if (!identicalPattern(current, next)) current.setPattern(next);
    if (!next.active) {
      this.stopLoop();
      return;
    }
    this.startLoop();
    this.checkBoundary();
  }

  private checkBoundary(): void {
    const pattern = patternSnapshot();
    if (!pattern.active || !hasAllPoints(pattern)) return;
    const player = playerSnapshot();
    if (player.currentTrack?.id !== pattern.trackId) {
      this.clear();
      return;
    }
    const positionMs = this.positionFromClock(player.positionMs);
    if (positionMs >= pattern.endMs) this.rewind(pattern.startMs);
  }

  private positionFromClock(storedMs: number): number {
    const audio = this.io.getAudio();
    if (!audio) return storedMs;
    if (audio.paused) return storedMs;
    if (!Number.isFinite(audio.currentTime)) return storedMs;
    return audio.currentTime * 1_000;
  }

  private onInterval(): void {
    const pattern = patternSnapshot();
    if (!pattern.active || !hasAllPoints(pattern)) {
      this.stopLoop();
      return;
    }
    if (playerSnapshot().currentTrack?.id !== pattern.trackId) {
      this.clear();
      return;
    }
    const audio = this.io.getAudio();
    if (!audio) return;
    if (audio.paused) return;
    if (!Number.isFinite(audio.currentTime)) return;
    if (audio.currentTime * 1_000 < pattern.endMs) return;
    if (Date.now() - this.lastSeekAt < SEEK_GUARD_MS) return;
    this.rewind(pattern.startMs);
  }

  private rewind(startMs: number): void {
    this.lastSeekAt = Date.now();
    this.io.seek(startMs);
  }

  private startLoop(): void {
    if (this.intervalId !== null || typeof window === "undefined") return;
    this.intervalId = setInterval(() => this.onInterval(), POLL_MS);
  }

  private stopLoop(): void {
    if (this.intervalId === null) return;
    clearInterval(this.intervalId);
    this.intervalId = null;
  }
}
