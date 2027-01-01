import { usePlayerStore as playerStore } from "../store/playerStore";
import {
  useSleepTimerStore as sleepStore,
  type SleepTimerState as SleepSnapshot,
} from "../store/sleepTimerStore";
import { clamp01 as clampUnit } from "@/shared/lib/utils";

export const SLEEP_FADE_MS: number = 10_000;
const SLEEP_PRESETS = [15, 30, 45, 60, 90] as const;
export const SLEEP_PRESETS_MIN = SLEEP_PRESETS;
export const SLEEP_CUSTOM_MAX_MIN: number = 720;
const POLL_INTERVAL_MS = 250;
const FADE_STEP_MS = 50;

type SleepTimerDeps = {
  getAudio: () => HTMLAudioElement | null;
  pause: () => void;
};

function cappedMinutes(minutes: number): number | null {
  const whole = Math.floor(minutes);
  if (!Number.isFinite(whole) || whole <= 0) return null;
  return Math.min(whole, SLEEP_CUSTOM_MAX_MIN);
}

const cosineEase = (progress: number): number =>
  0.5 - 0.5 * Math.cos(progress * Math.PI);

const timerState = () => sleepStore.getState();

export class SleepTimer {
  private hooks: SleepTimerDeps;
  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private fadeHandle: ReturnType<typeof setInterval> | null = null;
  private preFadeVolume: number | null = null;
  private fadeDeadline: number | null = null;
  private listening = false;

  constructor(deps: SleepTimerDeps) {
    this.hooks = deps;
  }

  private onWake = (): void => {
    this.poll();
  };

  isActive(): boolean {
    return timerState().mode !== "off";
  }

  start(durationMinutes: number): void {
    const whole = cappedMinutes(durationMinutes);
    if (whole === null) return;
    this.arm("minutes", null, Date.now() + whole * 60_000);
  }

  startEndOfSong(): void {
    const songId = playerStore.getState().currentTrack?.id;
    if (songId) this.arm("endOfSong", songId, null);
  }

  cancel(): void {
    this.stopFadeLoop();
    this.putVolumeBack();
    this.stopTicker();
    timerState().clearTimer();
  }

  destroy(): void {
    this.stopFadeLoop();
    this.stopTicker();
    timerState().clearTimer();
  }

  handleTrackEnded(): boolean {
    const timer = timerState();
    const playingId = playerStore.getState().currentTrack?.id;
    const endsWithThisTrack =
      timer.mode === "endOfSong" &&
      Boolean(timer.trackId) &&
      timer.trackId === playingId;
    if (!endsWithThisTrack) return false;
    this.startFade();
    return true;
  }

  handleTrackChanged(nextId: string | null): void {
    const timer = timerState();
    if (timer.mode === "endOfSong" && timer.trackId !== nextId) this.cancel();
  }

  startOnce(): void {
    if (this.listening) return;
    this.listening = true;
    this.ensureTicker();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onWake);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", this.onWake);
    }
  }

  private arm(
    mode: "minutes" | "endOfSong",
    trackId: string | null,
    deadlineMs: number | null,
  ): void {
    this.stopFadeLoop();
    this.putVolumeBack();
    this.preFadeVolume = playerStore.getState().volume;
    this.ensureTicker();
    const remaining = deadlineMs === null ? null : deadlineMs - Date.now();
    timerState().setTimer({
      mode,
      phase: "counting",
      deadlineMs,
      trackId,
      remainingMs: remaining,
    });
    this.poll();
  }

  private ensureTicker(): void {
    if (this.tickHandle !== null || typeof window === "undefined") return;
    this.tickHandle = setInterval(this.onWake, POLL_INTERVAL_MS);
  }

  private stopTicker(): void {
    if (this.tickHandle === null) return;
    clearInterval(this.tickHandle);
    this.tickHandle = null;
  }

  private applyRemaining(
    timer: SleepSnapshot,
    remainingMs: number | null,
  ): void {
    if (remainingMs !== null && remainingMs <= SLEEP_FADE_MS) {
      this.startFade();
      return;
    }
    timerState().setTimer({ ...timer, remainingMs });
  }

  private poll(): void {
    const timer = timerState();
    if (timer.mode === "off") return;
    if (timer.mode === "minutes") {
      const deadline = timer.deadlineMs;
      if (deadline === null) return;
      this.applyRemaining(timer, deadline - Date.now());
      return;
    }
    this.applyRemaining(timer, this.songRemainingMs());
  }

  private songRemainingMs(): number | null {
    const player = playerStore.getState();
    if (player.currentTrack?.id !== timerState().trackId) return null;

    const audio = this.hooks.getAudio();
    const duration = audio?.duration;
    const position = audio?.currentTime;
    const hasAudioClock =
      duration !== undefined &&
      position !== undefined &&
      Number.isFinite(duration) &&
      Number.isFinite(position) &&
      duration > 0;
    if (hasAudioClock) return (duration - position) * 1000;

    if (player.durationMs <= 0) return null;
    return Math.max(0, player.durationMs - player.positionMs);
  }

  private startFade(): void {
    const timer = timerState();
    if (timer.mode === "off" || timer.phase === "fading") return;

    const audio = this.hooks.getAudio();
    const saved = this.preFadeVolume ?? playerStore.getState().volume;
    this.preFadeVolume = saved;
    const startVolume = audio ? audio.volume : playerStore.getState().volume;
    timerState().setTimer({ ...timer, phase: "fading", remainingMs: 0 });

    const canFade = Boolean(audio) && startVolume > 0.001 && saved > 0.001;
    if (!canFade) {
      this.completeFade();
      return;
    }
    this.fadeDeadline = Date.now() + SLEEP_FADE_MS;
    this.fadeHandle = setInterval(
      () => this.stepFade(startVolume),
      FADE_STEP_MS,
    );
  }

  private stepFade(startVolume: number): void {
    const audio = this.hooks.getAudio();
    if (!audio) {
      this.completeFade();
      return;
    }
    const remaining = (this.fadeDeadline ?? 0) - Date.now();
    if (remaining <= 0) {
      audio.volume = 0;
      this.completeFade();
      return;
    }
    const progress = clampUnit(1 - remaining / SLEEP_FADE_MS);
    const eased = cosineEase(progress);
    audio.volume = clampUnit(startVolume * (1 - eased));
    const current = timerState();
    if (current.phase === "fading") {
      timerState().setTimer({ ...current, remainingMs: remaining });
    }
  }

  private completeFade(): void {
    this.stopFadeLoop();
    this.hooks.pause();
    this.putVolumeBack();
    this.preFadeVolume = null;
    timerState().clearTimer();
  }

  private stopFadeLoop(): void {
    if (this.fadeHandle !== null) {
      clearInterval(this.fadeHandle);
      this.fadeHandle = null;
    }
    this.fadeDeadline = null;
  }

  private putVolumeBack(): void {
    const saved = this.preFadeVolume;
    if (saved === null) return;
    const volume = clampUnit(saved);
    const audio = this.hooks.getAudio();
    if (audio) audio.volume = volume;
    const player = playerStore.getState();
    if (player.volume !== volume) player.setVolume(volume);
  }
}
