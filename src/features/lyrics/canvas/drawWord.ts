import type { TokenHighlight } from "./timing";
import type { PlacedToken } from "./types";
import { rgba } from "./palette";

export interface TokenPaint {
  ctx: CanvasRenderingContext2D;
  top: number;
  rtl: boolean;
  /** resting ink alpha of the token */
  base: number;
  /** "r, g, b" ink of the unsung words */
  baseColor: string;
  /** "r, g, b" ink of the sung words, their sweep and their glow */
  sweepColor: string;
  remPx: number;
  dpr: number;
}

/** breathing room kept on the scratch canvas so the glow is never clipped */
const SCRATCH_PAD_X = 16;
const SCRATCH_PAD_TOP = 48;
const SCRATCH_PAD_BOTTOM = 24;
const MIN_TOKEN_WIDTH = 1;
const MIN_SPAN = 1e-6;

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function clamp01(value: number): number {
  if (value <= 0) return 0;
  return value >= 1 ? 1 : value;
}

/** throwaway offscreen canvas for gradient text, enlarged whenever a token needs more room */
function acquireScratch(
  pixelWidth: number,
  pixelHeight: number,
): CanvasRenderingContext2D | null {
  if (typeof document === "undefined") return null;
  if (scratchCanvas === null) {
    scratchCanvas = document.createElement("canvas");
    scratchCtx = scratchCanvas.getContext("2d");
  }
  if (!scratchCtx) return null;
  if (scratchCanvas.width < pixelWidth) scratchCanvas.width = pixelWidth;
  if (scratchCanvas.height < pixelHeight) scratchCanvas.height = pixelHeight;
  return scratchCtx;
}

interface SweepGeometry {
  width: number;
  clear: number;
  solid: number;
  opacity: number;
}

function sweepGeometry(
  tokenWidth: number,
  highlight: TokenHighlight,
): SweepGeometry {
  const width = Math.max(MIN_TOKEN_WIDTH, tokenWidth);
  return {
    width,
    clear: highlight.clear + 1 / width,
    solid: highlight.solid,
    opacity: highlight.opacity,
  };
}

function sweepAlpha(geometry: SweepGeometry, offset: number): number {
  const span = Math.max(MIN_SPAN, geometry.clear - geometry.solid);
  return geometry.opacity * clamp01((geometry.clear - offset) / span);
}

function paintSweepStops(
  gradient: CanvasGradient,
  geometry: SweepGeometry,
  color: string,
): void {
  gradient.addColorStop(0, rgba(color, sweepAlpha(geometry, 0)));
  if (geometry.solid > 0 && geometry.solid < 1) {
    gradient.addColorStop(
      geometry.solid,
      rgba(color, sweepAlpha(geometry, geometry.solid)),
    );
  }
  if (geometry.clear > 0 && geometry.clear < 1) {
    gradient.addColorStop(geometry.clear, rgba(color, 0));
  }
  gradient.addColorStop(1, rgba(color, sweepAlpha(geometry, 1)));
}

/** solid ink once the sweep finished, otherwise a fade running left to right (mirrored for RTL) */
function highlightStyle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  tokenWidth: number,
  rtl: boolean,
  highlight: TokenHighlight,
  color: string,
): string | CanvasGradient {
  if (highlight.solid >= 1) return rgba(color, highlight.opacity);
  const geometry = sweepGeometry(tokenWidth, highlight);
  const startX = rtl ? x + geometry.width : x;
  const endX = rtl ? x : x + geometry.width;
  const gradient = ctx.createLinearGradient(startX, y, endX, y);
  paintSweepStops(gradient, geometry, color);
  return gradient;
}

interface ScratchPlacement {
  dx: number;
  dy: number;
  pixelWidth: number;
  pixelHeight: number;
}

function scratchPlacement(
  paint: TokenPaint,
  placed: PlacedToken,
  y: number,
): ScratchPlacement {
  const { dpr } = paint;
  const dx = Math.floor((placed.x - SCRATCH_PAD_X) * dpr) / dpr;
  const dy = Math.round((y - SCRATCH_PAD_TOP) * dpr) / dpr;
  const cssWidth =
    placed.x - dx + Math.max(MIN_TOKEN_WIDTH, placed.width) + SCRATCH_PAD_X;
  const cssHeight = y - dy + SCRATCH_PAD_BOTTOM;
  return {
    dx,
    dy,
    pixelWidth: Math.max(1, Math.ceil(cssWidth * dpr)),
    pixelHeight: Math.max(1, Math.ceil(cssHeight * dpr)),
  };
}

/**
 * Gradient-swept tokens go to an offscreen scratch canvas first and are then
 * blitted with shadowBlur. Filling text directly with a CanvasGradient and a
 * shadow makes Skia/Chromium clip the glow to the gradient alpha, which cuts
 * the shadow off vertically at the sweep edge.
 */
function drawGradientGlow(
  paint: TokenPaint,
  placed: PlacedToken,
  highlight: TokenHighlight,
  y: number,
  blur: number,
): boolean {
  const { ctx, dpr, rtl } = paint;
  const spot = scratchPlacement(paint, placed, y);
  const sctx = acquireScratch(spot.pixelWidth, spot.pixelHeight);
  if (!sctx || !scratchCanvas) return false;
  const localX = placed.x - spot.dx;
  const localY = y - spot.dy;

  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sctx.clearRect(0, 0, spot.pixelWidth / dpr, spot.pixelHeight / dpr);
  sctx.font = ctx.font;
  sctx.direction = ctx.direction;
  sctx.textAlign = "left";
  sctx.textBaseline = "alphabetic";
  sctx.fillStyle = highlightStyle(
    sctx,
    localX,
    localY,
    placed.width,
    rtl,
    highlight,
    paint.sweepColor,
  );
  sctx.fillText(placed.token.text, localX, localY);

  ctx.save();
  ctx.shadowColor = rgba(paint.sweepColor, 1);
  ctx.shadowBlur = blur;
  ctx.drawImage(
    scratchCanvas,
    0,
    0,
    spot.pixelWidth,
    spot.pixelHeight,
    spot.dx,
    spot.dy,
    spot.pixelWidth / dpr,
    spot.pixelHeight / dpr,
  );
  ctx.restore();
  return true;
}

function shadowedSweep(
  paint: TokenPaint,
  placed: PlacedToken,
  highlight: TokenHighlight,
  y: number,
  blur: number,
): void {
  const { ctx } = paint;
  ctx.save();
  ctx.fillStyle = highlightStyle(
    ctx,
    placed.x,
    y,
    placed.width,
    paint.rtl,
    highlight,
    paint.sweepColor,
  );
  ctx.shadowColor = rgba(paint.sweepColor, 1);
  ctx.shadowBlur = blur;
  ctx.fillText(placed.token.text, placed.x, y);
  ctx.restore();
}

/** paints the base token, then the highlight sweep (glow included) on top when it contributes */
export function drawToken(
  paint: TokenPaint,
  placed: PlacedToken,
  highlight: TokenHighlight | null,
) {
  const { ctx, dpr } = paint;
  const y = Math.round((paint.top + placed.baseline) * dpr) / dpr;
  const text = placed.token.text;

  ctx.fillStyle = rgba(paint.baseColor, paint.base);
  ctx.fillText(text, placed.x, y);
  if (!highlight || highlight.opacity <= 0 || highlight.clear <= 0) return;

  if (highlight.glowRem > 0) {
    const blur = highlight.glowRem * paint.remPx * dpr;
    if (
      highlight.solid < 1 &&
      drawGradientGlow(paint, placed, highlight, y, blur)
    ) {
      return;
    }
    shadowedSweep(paint, placed, highlight, y, blur);
    return;
  }

  ctx.fillStyle = highlightStyle(
    ctx,
    placed.x,
    y,
    placed.width,
    paint.rtl,
    highlight,
    paint.sweepColor,
  );
  ctx.fillText(text, placed.x, y);
}
