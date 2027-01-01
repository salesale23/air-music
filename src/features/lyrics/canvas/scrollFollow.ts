import { SCROLL_TIME_OFFSET_MS, scrollTarget } from "./scrollPlan";
import type { ScrollMotion } from "./scrollMotion";
import type { LineLayout } from "./types";

// A backwards or forwards seek larger than this counts as a time jump.
const TIME_JUMP_MS = 500;
const NO_ANCHOR = 0;

export interface ScrollDecision {
  scrollTop: number;
  anchor: number;
}

export class ScrollFollower {
  private committed: number[] = [];
  private pinned: number | null = null;
  private lastTimeMs = Number.NaN;
  private forced = true;

  reset() {
    this.committed = [];
    this.pinned = null;
    this.forced = true;
  }

  private isTimeJump(timeMs: number): boolean {
    const previous = this.lastTimeMs;
    if (Number.isNaN(previous)) return true;
    return Math.abs(timeMs - previous) > TIME_JUMP_MS;
  }

  private hasNewLine(
    layouts: LineLayout[],
    active: number[],
    scrollTime: number,
  ): boolean {
    return active.some(
      (index) =>
        !this.committed.includes(index) &&
        scrollTime >= layouts[index].line.startMs,
    );
  }

  private hasPinnedEnded(
    layouts: LineLayout[],
    active: number[],
    anchor: number,
    scrollTime: number,
  ): boolean {
    const pinned = this.pinned;
    if (pinned === null || pinned === anchor) return false;
    if (!active.includes(pinned)) return true;
    return scrollTime >= layouts[pinned].line.endMs;
  }

  decide(
    layouts: LineLayout[],
    timeMs: number,
    viewportHeight: number,
  ): ScrollDecision | null {
    if (layouts.length === 0) return null;
    const scrollTime = timeMs + SCROLL_TIME_OFFSET_MS;
    const jumped = this.isTimeJump(timeMs);
    this.lastTimeMs = timeMs;
    const target = scrollTarget(layouts, scrollTime, viewportHeight);
    const entered = this.hasNewLine(layouts, target.active, scrollTime);
    const pinnedEnded = this.hasPinnedEnded(
      layouts,
      target.active,
      target.anchor,
      scrollTime,
    );
    if (!this.forced && !jumped && !entered && !pinnedEnded) return null;
    this.forced = false;
    this.committed = target.active;
    this.pinned = target.overflows ? target.anchor : null;
    const lastActive = target.active[target.active.length - 1];
    return {
      scrollTop: target.scrollTop,
      anchor: lastActive ?? NO_ANCHOR,
    };
  }

  apply(
    motion: ScrollMotion,
    layouts: LineLayout[],
    timeMs: number,
    viewportHeight: number,
    pinnedTop: boolean,
    now: number | null,
  ) {
    const decision = this.decide(layouts, timeMs, viewportHeight);
    if (!decision) return;
    const targetTop = pinnedTop ? 0 : decision.scrollTop;
    if (now === null) {
      motion.jumpTo(targetTop);
    } else {
      motion.glideTo(targetTop, decision.anchor, now);
    }
  }
}
