import {
  NOTE_VIEWBOX,
  note,
  waveClip,
  waveFlattenEasing,
} from "./instrumentalNote";
import { instrumentalState } from "./instrumentalTiming";
import { rgba } from "./palette";
import type { LineLayout, LyricsPalette, LyricsTypography } from "./types";

// glow and resting opacity settings for the instrumental note glyph
const RESTING_ALPHA_ACTIVE = 0.78;
const RESTING_ALPHA_IDLE = 0.9;
const GLOW_SIGMA_PX = 5;
const GLOW_ALPHA = 0.6;
const GLOW_PADDING = 3;
const ACTIVE_ALPHA = 1;
const SCRATCH_TAG = "canvas";
const CONTEXT_2D = "2d";
const ALIGN_END = "end";
const ALIGN_CENTER = "center";
const NOTE_ASPECT = 4 / 3;
const CENTER_DIVISOR = 3;
const HALF = 2;

export interface InstrumentalFrame {
  left: number;
  width: number;
}

// single reusable offscreen canvas for the clipped wave mask
let scratchSurface: HTMLCanvasElement | null = null;

function prepareScratch(pixelSize: number): CanvasRenderingContext2D | null {
  scratchSurface ??= document.createElement(SCRATCH_TAG);
  if (
    scratchSurface.width !== pixelSize ||
    scratchSurface.height !== pixelSize
  ) {
    scratchSurface.width = pixelSize;
    scratchSurface.height = pixelSize;
  }
  const scratchContext = scratchSurface.getContext(CONTEXT_2D);
  scratchContext?.setTransform(1, 0, 0, 1, 0, 0);
  scratchContext?.clearRect(0, 0, pixelSize, pixelSize);
  return scratchContext;
}

function resolveNoteLeft(
  layout: LineLayout,
  glyphSize: number,
  frame: InstrumentalFrame,
) {
  const boxSize = glyphSize * NOTE_ASPECT;
  const inset = (boxSize - glyphSize) / HALF;
  const align = layout.line.align;
  if (align === ALIGN_END) {
    return (
      frame.left + frame.width + glyphSize / CENTER_DIVISOR - boxSize + inset
    );
  }
  if (align === ALIGN_CENTER) {
    return frame.left + (frame.width - boxSize) / HALF + inset;
  }
  return frame.left - glyphSize / CENTER_DIVISOR + inset;
}

export function drawInstrumental(
  ctx: CanvasRenderingContext2D,
  layout: LineLayout,
  top: number,
  timeMs: number,
  type: LyricsTypography,
  frame: InstrumentalFrame,
  dpr: number,
  now: number,
  palette: LyricsPalette,
  active: boolean,
) {
  const glyphSize = type.size;
  const scale = glyphSize / NOTE_VIEWBOX;
  const left = resolveNoteLeft(layout, glyphSize, frame);
  const noteTop = top + type.paddingY;
  const ink = active ? palette.active : palette.idle;
  const restAlpha = active ? RESTING_ALPHA_ACTIVE : RESTING_ALPHA_IDLE;

  // resting copy of the note, always drawn underneath
  ctx.save();
  ctx.translate(left, noteTop);
  ctx.scale(scale, scale);
  ctx.fillStyle = rgba(ink, restAlpha);
  ctx.fill(note());
  ctx.restore();

  const activeState = instrumentalState(
    layout.line,
    timeMs,
    waveFlattenEasing,
    now,
  );
  if (!activeState || !active) return;
  const pad = GLOW_PADDING * GLOW_SIGMA_PX * scale;
  const scratchPixels = Math.ceil((glyphSize + pad * HALF) * dpr);
  const scratchContext = prepareScratch(scratchPixels);
  if (!scratchContext || !scratchSurface) return;

  scratchContext.save();
  scratchContext.scale(dpr, dpr);
  scratchContext.translate(pad, pad);
  scratchContext.scale(scale, scale);
  scratchContext.clip(waveClip(activeState));
  scratchContext.fillStyle = rgba(palette.active, ACTIVE_ALPHA);
  scratchContext.fill(note());
  scratchContext.restore();

  const drawnSize = glyphSize + pad * HALF;
  ctx.save();
  // multiply so a line fading in or out keeps its outer alpha on the glow too
  ctx.globalAlpha *= activeState.opacity;
  ctx.shadowColor = rgba(palette.active, GLOW_ALPHA);
  ctx.shadowBlur = GLOW_SIGMA_PX * scale * HALF * dpr;
  ctx.drawImage(
    scratchSurface,
    left - pad,
    noteTop - pad,
    drawnSize,
    drawnSize,
  );
  ctx.restore();
}
