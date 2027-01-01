import { clamp01, scrollEasing } from "./easing";

const BASE_GLIDE_MS = 750;
const MAX_GLIDE_MS = 1900;
const WHEEL_EASE_MS = 70;
const GLIDE_EPSILON_PX = 2;
const WHEEL_EPSILON_PX = 0.5;
const EDGE_TOLERANCE_PX = 4;
const UPWARD_MAX_STEPS = 6;
const GLIDE_STEP_MS = 20;
const LOG_SCALE_MS = 80;

interface Glide {
  travel: number;
  startTime: number;
  anchorIndex: number;
}

export function glideDuration(
  relativeIndex: number,
  direction: number,
): number {
  const distance = Math.abs(relativeIndex);
  const movingBack =
    (relativeIndex < 0 && direction >= 0) ||
    (relativeIndex > 0 && direction < 0);
  if (movingBack) {
    return BASE_GLIDE_MS + Math.min(distance, UPWARD_MAX_STEPS) * GLIDE_STEP_MS;
  }
  return (
    BASE_GLIDE_MS +
    Math.log(distance + 2) * LOG_SCALE_MS +
    (distance + 1) * GLIDE_STEP_MS
  );
}

export class ScrollMotion {
  position = 0;
  private limit = 0;
  private glides: Glide[] = [];
  private wheelGoal: number | null = null;

  setMax(max: number) {
    this.limit = Math.max(0, max);
    this.position = this.clampPosition(this.position);
    if (this.wheelGoal !== null) {
      this.wheelGoal = this.clampPosition(this.wheelGoal);
    }
  }

  jumpTo(value: number) {
    this.position = this.clampPosition(value);
    this.glides = [];
    this.wheelGoal = null;
  }

  glideTo(value: number, anchor: number, now: number) {
    const target = this.clampPosition(value);
    this.wheelGoal = null;
    const travel = target - this.position;
    if (Math.abs(travel) <= GLIDE_EPSILON_PX) {
      this.position = target;
      return;
    }
    this.glides.push({ travel, startTime: now, anchorIndex: anchor });
    this.position = target;
  }

  wheel(delta: number) {
    this.wheelGoal = this.clampPosition(
      (this.wheelGoal ?? this.position) + delta,
    );
  }

  isWheelMoving(): boolean {
    return (
      this.wheelGoal !== null &&
      Math.abs(this.wheelGoal - this.position) >= WHEEL_EPSILON_PX
    );
  }

  step(now: number, elapsedMs: number) {
    this.glides = this.glides.filter(
      (glide) => now - glide.startTime < MAX_GLIDE_MS,
    );
    if (this.wheelGoal === null) return;
    const remaining = this.wheelGoal - this.position;
    if (Math.abs(remaining) < WHEEL_EPSILON_PX) {
      this.position = this.wheelGoal;
      return;
    }
    const factor = 1 - Math.exp(-elapsedMs / WHEEL_EASE_MS);
    this.position += remaining * factor;
  }

  offsetFor(index: number, now: number): number {
    let offset = 0;
    for (const glide of this.glides) {
      const progress = clamp01(
        (now - glide.startTime) /
          glideDuration(index - glide.anchorIndex, glide.travel),
      );
      offset += glide.travel * (1 - scrollEasing(progress));
    }
    return offset;
  }

  isMoving(): boolean {
    return this.glides.length > 0 || this.isWheelMoving();
  }

  atTop(): boolean {
    return this.position <= EDGE_TOLERANCE_PX;
  }

  atBottom(): boolean {
    return this.limit - this.position <= EDGE_TOLERANCE_PX;
  }

  private clampPosition(value: number): number {
    return Math.min(this.limit, Math.max(0, value));
  }
}
