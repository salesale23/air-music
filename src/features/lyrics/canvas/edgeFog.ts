import { clamp01, fogEasing } from "./easing";

// fog inset limits and fade duration in ms: a barely-there fade at the very
// edges so lines stay easy to read right up to the top and bottom of the list
const TOP_DEPTH = 0.05;
const BOTTOM_DEPTH = 0.07;
const FADE_MS = 450;
const MIN_VISIBLE_PX = 0.5;

// drawing tokens for the destination-out fades
const CLEAR_COMPOSITE = "destination-out";
const OPAQUE_BLACK = "rgba(0, 0, 0, 1)";
const CLEAR_BLACK = "rgba(0, 0, 0, 0)";
const EMPTY_EDGE_KEY = "";

interface FogTween {
  from: number;
  to: number;
  startedAt: number;
}

function tweezierValue(tween: FogTween, now: number): number {
  const progress = clamp01((now - tween.startedAt) / FADE_MS);
  return tween.from + (tween.to - tween.from) * fogEasing(progress);
}

function paintFadeBand(
  ctx: CanvasRenderingContext2D,
  x: number,
  width: number,
  bandTop: number,
  bandBottom: number,
  startColor: string,
  endColor: string,
) {
  const gradient = ctx.createLinearGradient(0, bandTop, 0, bandBottom);
  gradient.addColorStop(0, startColor);
  gradient.addColorStop(1, endColor);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, bandTop, width, bandBottom - bandTop);
}

export class EdgeFog {
  enabled = true;
  private topTween: FogTween = { from: 0, to: 0, startedAt: 0 };
  private bottomTween: FogTween = {
    from: BOTTOM_DEPTH,
    to: BOTTOM_DEPTH,
    startedAt: 0,
  };

  private edgeKey = EMPTY_EDGE_KEY;

  track(atTop: boolean, atBottom: boolean, now: number): boolean {
    this.update(atTop, atBottom, now);
    const edges = `${atTop}:${atBottom}`;
    if (edges === this.edgeKey) return false;
    this.edgeKey = edges;
    return true;
  }

  update(atTop: boolean, atBottom: boolean, now: number) {
    const topTarget = atTop ? 0 : TOP_DEPTH;
    const bottomTarget = atBottom ? 0 : BOTTOM_DEPTH;
    this.topTween = this.retargetTween(this.topTween, topTarget, now);
    this.bottomTween = this.retargetTween(this.bottomTween, bottomTarget, now);
  }

  insets(height: number, now: number) {
    if (!this.enabled) return { top: 0, bottom: 0 };
    return {
      top: tweezierValue(this.topTween, now) * height,
      bottom: tweezierValue(this.bottomTween, now) * height,
    };
  }

  isMoving(now: number): boolean {
    return (
      now - this.topTween.startedAt < FADE_MS ||
      now - this.bottomTween.startedAt < FADE_MS
    );
  }

  draw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    now: number,
  ) {
    if (!this.enabled) return;
    const topInset = tweezierValue(this.topTween, now) * height;
    const bottomInset = tweezierValue(this.bottomTween, now) * height;
    ctx.save();
    ctx.globalCompositeOperation = CLEAR_COMPOSITE;
    if (topInset > MIN_VISIBLE_PX) {
      paintFadeBand(ctx, 0, width, 0, topInset, OPAQUE_BLACK, CLEAR_BLACK);
    }
    if (bottomInset > MIN_VISIBLE_PX) {
      paintFadeBand(
        ctx,
        0,
        width,
        height - bottomInset,
        height,
        CLEAR_BLACK,
        OPAQUE_BLACK,
      );
    }
    ctx.restore();
  }

  private retargetTween(
    tween: FogTween,
    target: number,
    now: number,
  ): FogTween {
    if (tween.to === target) return tween;
    return { from: tweezierValue(tween, now), to: target, startedAt: now };
  }
}
