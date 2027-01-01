import { clamp01, focusEasing } from "./easing";

// Focus transition timings: the new line eases in, the old one eases out a bit faster.
const FOCUS_IN_MS = 520;
const FOCUS_OUT_MS = 420;
const FOCUS_IDLE = 0;
const FOCUS_ACTIVE = 1;

interface FocusTween {
  from: number;
  to: number;
  duration: number;
  startedAt: number;
}

/** eased focus of one tween at a wall-clock time */
function tweenValue(tween: FocusTween, now: number): number {
  if (tween.from === tween.to || tween.duration <= 0) return tween.to;
  const progress = clamp01((now - tween.startedAt) / tween.duration);
  return tween.from + (tween.to - tween.from) * focusEasing(progress);
}

/**
 * Tracks how strongly each lyric line is focused (1 = the line being sung,
 * 0 = a resting line). When the active line moves, the old line tweens down
 * and the new one tweens up over wall-clock time, so the paint can cross-fade
 * and scale the two lines into and out of focus. Reduced motion / low quality
 * (calm mode) and freshly loaded lyrics switch instantly.
 */
export class LineFocus {
  private tweens = new Map<number, FocusTween>();
  private shown: number | null = null;
  private fresh = true;
  private calm = false;

  /** forget every tween; the next active line appears focused without animating */
  reset() {
    this.tweens.clear();
    this.shown = null;
    this.fresh = true;
  }

  /** calm mode (reduced motion or low quality): no focus animation, lines switch at once */
  setCalm(calm: boolean) {
    if (calm === this.calm) return;
    this.calm = calm;
    if (calm) this.snapTo(this.shown);
  }

  /** tells the clock which line is being sung right now and starts the hand-over when it changes */
  setActive(active: number | null, now: number) {
    if (!this.fresh && active === this.shown) return;
    const instant = this.fresh || this.calm;
    const previous = this.shown;
    this.fresh = false;
    this.shown = active;
    if (instant || previous === null) {
      this.snapTo(active);
      return;
    }
    this.retarget(previous, FOCUS_IDLE, FOCUS_OUT_MS, now);
    if (active !== null) this.retarget(active, FOCUS_ACTIVE, FOCUS_IN_MS, now);
  }

  /** current focus of a line at a wall-clock time, 0..1 */
  value(index: number, now: number): number {
    const tween = this.tweens.get(index);
    return tween ? tweenValue(tween, now) : FOCUS_IDLE;
  }

  /** true while any line is still moving into or out of focus */
  isAnimating(now: number): boolean {
    for (const tween of this.tweens.values()) {
      if (tween.from === tween.to) continue;
      if (now - tween.startedAt < tween.duration) return true;
    }
    return false;
  }

  /** drop fade-outs that finished, so only the active line and running tweens stay tracked */
  settle(now: number) {
    for (const [index, tween] of this.tweens) {
      if (tween.to !== FOCUS_IDLE || tween.from === tween.to) continue;
      if (now - tween.startedAt >= tween.duration) this.tweens.delete(index);
    }
  }

  private snapTo(active: number | null) {
    this.tweens.clear();
    if (active === null) return;
    this.tweens.set(active, {
      from: FOCUS_ACTIVE,
      to: FOCUS_ACTIVE,
      duration: 0,
      startedAt: 0,
    });
  }

  private retarget(
    index: number,
    target: number,
    duration: number,
    now: number,
  ) {
    const current = this.value(index, now);
    if (current === target) {
      if (target === FOCUS_ACTIVE) {
        this.tweens.set(index, {
          from: target,
          to: target,
          duration: 0,
          startedAt: now,
        });
      } else {
        this.tweens.delete(index);
      }
      return;
    }
    this.tweens.set(index, { from: current, to: target, duration, startedAt: now });
  }
}
