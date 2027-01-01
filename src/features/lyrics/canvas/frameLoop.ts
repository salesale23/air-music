import {
  isWindowVisible,
  onWindowVisibilityChange,
} from "@/shared/utils/windowVisibility";

export type FrameDemand = "animate" | "poll" | "idle";
export type FrameTick = (now: number, elapsedMs: number) => FrameDemand;

// Timing used while a frame demand keeps the loop alive.
const POLL_MS = 50;
const FIRST_FRAME_MS = 16;
const MAX_FRAME_DELTA_MS = 100;
const DEMAND_ANIMATE = "animate";
const DEMAND_POLL = "poll";

export class FrameLoop {
  private rafId: number | null = null;
  private pollId: number | null = null;
  private lastFrame = 0;
  private readonly stopWatchingVisibility: () => void;

  constructor(private readonly tick: FrameTick) {
    this.stopWatchingVisibility = onWindowVisibilityChange((visible) => {
      if (!visible) return;
      this.lastFrame = 0;
      this.poke();
    });
  }

  private cancelFrame() {
    if (this.rafId === null) return;
    cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  private cancelPoll() {
    if (this.pollId === null) return;
    window.clearTimeout(this.pollId);
    this.pollId = null;
  }

  private schedulePoll() {
    this.pollId = window.setTimeout(() => {
      this.pollId = null;
      this.poke();
    }, POLL_MS);
  }

  private frameElapsed(now: number): number {
    if (this.lastFrame === 0) return FIRST_FRAME_MS;
    return Math.min(MAX_FRAME_DELTA_MS, now - this.lastFrame);
  }

  poke() {
    this.cancelPoll();
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.onFrame);
  }

  dispose() {
    this.cancelFrame();
    this.cancelPoll();
    this.stopWatchingVisibility();
  }

  private readonly onFrame = (now: number) => {
    this.rafId = null;
    if (!isWindowVisible()) return;
    const elapsed = this.frameElapsed(now);
    this.lastFrame = now;
    const demand = this.tick(now, elapsed);
    switch (demand) {
      case DEMAND_ANIMATE:
        this.rafId = requestAnimationFrame(this.onFrame);
        break;
      case DEMAND_POLL:
        this.schedulePoll();
        break;
    }
  };
}
