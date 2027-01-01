import { create } from "zustand";

type TrackKey = string | null | undefined;

export type HoldingPatternRegion = {
  readonly startMs: number;
  readonly endMs: number;
  readonly active: boolean;
};

export type HoldingPatternMarks = {
  readonly startMs: number | null;
  readonly endMs: number | null;
  readonly active: boolean;
};

export type HoldingPatternState = {
  readonly trackId: string | null;
  readonly startMs: number | null;
  readonly endMs: number | null;
  readonly active: boolean;
};

type HoldingPatternStore = HoldingPatternState & {
  clearPattern(): void;
  setPattern(next: HoldingPatternState): void;
};

type FullSection = HoldingPatternState & {
  readonly startMs: number;
  readonly endMs: number;
};

function blankState(): HoldingPatternState {
  return {
    trackId: null,
    startMs: null,
    endMs: null,
    active: false,
  };
}

const onTrack = (pattern: HoldingPatternState, key: TrackKey): boolean =>
  Boolean(key) && pattern.trackId === key;

const hasFullSection = (pattern: HoldingPatternState): pattern is FullSection =>
  pattern.startMs !== null &&
  pattern.endMs !== null &&
  pattern.startMs < pattern.endMs;

export const useHoldingPatternStore = create<HoldingPatternStore>()((set) => ({
  ...blankState(),
  setPattern: (next) => set(next),
  clearPattern: () => set(blankState()),
}));

export const getHoldingRegion = (
  pattern: HoldingPatternState,
  key: TrackKey,
): HoldingPatternRegion | null => {
  if (!onTrack(pattern, key) || !hasFullSection(pattern)) return null;
  return {
    startMs: pattern.startMs,
    endMs: pattern.endMs,
    active: pattern.active,
  };
};

export const getHoldingMarks = (
  pattern: HoldingPatternState,
  key: TrackKey,
): HoldingPatternMarks | null => {
  if (pattern.startMs === null && pattern.endMs === null) return null;
  if (!onTrack(pattern, key)) return null;
  return {
    startMs: pattern.startMs,
    endMs: pattern.endMs,
    active: pattern.active,
  };
};

export const useHoldingRegion = (key: TrackKey): HoldingPatternRegion | null =>
  getHoldingRegion(useHoldingPatternStore(), key);

export const useHoldingMarks = (key: TrackKey): HoldingPatternMarks | null =>
  getHoldingMarks(useHoldingPatternStore(), key);
