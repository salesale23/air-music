import { stepVolumeLevel as moveLevel } from "@/features/shortcuts/utils/volumeStep";

const CURVE_EXPONENT = 2;

const withinUnitRange = (raw: number): number => {
  const lowered = Math.max(raw, 0);
  return Math.min(lowered, 1);
};

export const toVolumeLevel = (gain: number): number =>
  withinUnitRange(gain) ** (1 / CURVE_EXPONENT);

export const toVolumeGain = (level: number): number =>
  withinUnitRange(level) ** CURVE_EXPONENT;

export function stepVolumeGain(
  currentGain: number,
  delta: 1 | -1,
  increment: number,
): number {
  const currentLevel = toVolumeLevel(currentGain);
  const movedLevel = moveLevel(currentLevel, delta, increment);
  return toVolumeGain(movedLevel);
}
