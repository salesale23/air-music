import { create } from "zustand";

export type SleepTimerMode = "off" | "minutes" | "endOfSong";
export type SleepTimerPhase = "idle" | "counting" | "fading";

export type SleepTimerState = {
  readonly mode: SleepTimerMode;
  readonly phase: SleepTimerPhase;
  readonly deadlineMs: number | null;
  readonly trackId: string | null;
  readonly remainingMs: number | null;
};

type SleepTimerStore = SleepTimerState & {
  setTimer: (timer: SleepTimerState) => void;
  clearTimer: () => void;
};

function clearedTimer(): SleepTimerState {
  return {
    mode: "off",
    phase: "idle",
    deadlineMs: null,
    trackId: null,
    remainingMs: null,
  };
}

export const useSleepTimerStore = create<SleepTimerStore>()((set) => ({
  ...clearedTimer(),
  setTimer: (next) => set(next),
  clearTimer: () => set(clearedTimer()),
}));

const padTwo = (value: number): string => String(value).padStart(2, "0");

function readClock(totalSeconds: number): [number, number, number] {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds];
}

export function sleepRemainingLabel(remainingMs: number | null): string {
  if (remainingMs === null || !Number.isFinite(remainingMs)) return "";
  const wholeSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const [hours, minutes, seconds] = readClock(wholeSeconds);
  const minuteText = padTwo(minutes);
  const secondText = padTwo(seconds);
  if (hours > 0) return `${hours}:${minuteText}:${secondText}`;
  return `${minuteText}:${secondText}`;
}
