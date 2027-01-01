export const VOLUME_STEP_OPTIONS = [0.01, 0.02, 0.05, 0.1] as const;
export type VolumeStep = (typeof VOLUME_STEP_OPTIONS)[number];
export const DEFAULT_VOLUME_STEP: VolumeStep = 0.05;

export function isVolumeStep(candidate: unknown): candidate is VolumeStep {
  const allowed: readonly unknown[] = VOLUME_STEP_OPTIONS;
  return allowed.includes(candidate);
}

/** Moves the level one step in the given direction, clamped and kept at 2 decimals. */
export function stepVolumeLevel(
  level: number,
  direction: 1 | -1,
  step: number,
): number {
  const shifted = level + direction * step;
  const clamped = Math.max(0, Math.min(1, shifted));
  return Math.round(clamped * 100) / 100;
}
