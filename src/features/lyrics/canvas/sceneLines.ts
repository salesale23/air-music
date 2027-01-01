import { drawInstrumental } from "./drawInstrumental";
import { drawLine } from "./drawLine";
import type { EdgeFog } from "./edgeFog";
import type { LineFocus } from "./lineFocus";
import { BITMAP_PAD, type LineBitmaps } from "./lineBitmaps";
import type { LyricsScene } from "./lyricsScene";
import type { ScrollMotion } from "./scrollMotion";
import { isLineAnimating, lineExitMs } from "./timing";
import type { LineLayout } from "./types";

export interface SceneFrame {
  ctx: CanvasRenderingContext2D;
  scene: LyricsScene;
  motion: ScrollMotion;
  fog: EdgeFog;
  bitmaps: LineBitmaps;
  focus: LineFocus;
  dpr: number;
  now: number;
  timeMs: number;
}

export interface VisibleLine {
  index: number;
  layout: LineLayout;
  top: number;
  key: string;
  live: boolean;
  fading: boolean;
  moving: boolean;
  /** this line is the one being sung right now */
  active: boolean;
  /** 0 = resting look (idle size, idle ink, no sweep), 1 = look of the line being sung, in between while it eases in or out of focus */
  focus: number;
}

// lit-state labels for non-live bitmap cache keys
const STATE_STATIC = "static";
const STATE_DONE = "done";
const SIZE_ACTIVE = "a";
const SIZE_IDLE = "i";
// focus bounds and the alignment names
const FOCUS_NONE = 0;
const FOCUS_FULL = 1;
const ALIGN_CENTER = "center";
const ALIGN_END = "end";
const ALIGN_START = "start";
const HALF = 2;

/** the line being sung right now: the last one that has started and not yet ended */
export function activeLineIndex(
  layouts: LineLayout[],
  timeMs: number,
): number | null {
  let active: number | null = null;
  for (let at = 0; at < layouts.length; at++) {
    const { line } = layouts[at];
    if (line.startMs <= timeMs && timeMs < lineExitMs(line)) active = at;
  }
  return active;
}

/** size of a resting line relative to the layout, e.g. 26 / 33 */
function restScale(scene: LyricsScene): number {
  return scene.idleTypography.size / scene.typography.size;
}

/**
 * The point a line grows from while it changes focus: its text edge (left,
 * centre or right, following the line's effective alignment), vertically the
 * middle of its sung rows (or of the note glyph for an instrumental line).
 */
function focusAnchor(frame: SceneFrame, layout: LineLayout, top: number) {
  const { scene } = frame;
  const type = scene.typography;
  const { left, width } = scene.frame;
  const align =
    layout.line.rtl && layout.line.align === ALIGN_START
      ? ALIGN_END
      : layout.line.align;
  let x = left;
  if (align === ALIGN_CENTER) x = left + width / HALF;
  else if (align === ALIGN_END) x = left + width;
  const y = layout.line.instrumental
    ? top + type.paddingY + type.size / HALF
    : top + (layout.content.textTop + layout.content.textBottom) / HALF;
  return { x, y };
}

/** paints one look of the line: active (bright ink, karaoke sweep) or resting (idle ink, no sweep) */
function paintLook(
  frame: SceneFrame,
  layout: LineLayout,
  ctx: CanvasRenderingContext2D,
  top: number,
  active: boolean,
) {
  const { scene, timeMs, dpr, now } = frame;
  const type = scene.typography;
  if (layout.line.instrumental) {
    drawInstrumental(
      ctx,
      layout,
      top,
      timeMs,
      type,
      scene.frame,
      dpr,
      now,
      scene.palette,
      active,
    );
    return;
  }
  drawLine(
    ctx,
    layout,
    layout.content,
    top,
    timeMs,
    type,
    dpr,
    now,
    scene.timed,
    { active, palette: scene.palette },
  );
}

/** runs paint with the canvas scaled about the line's focus anchor */
function scaledAbout(
  frame: SceneFrame,
  layout: LineLayout,
  ctx: CanvasRenderingContext2D,
  top: number,
  scale: number,
  paint: () => void,
) {
  if (scale === 1) {
    paint();
    return;
  }
  const anchor = focusAnchor(frame, layout, top);
  ctx.save();
  ctx.translate(anchor.x, anchor.y);
  ctx.scale(scale, scale);
  ctx.translate(-anchor.x, -anchor.y);
  paint();
  ctx.restore();
}

/**
 * Paints one line into its bitmap. A settled line is drawn once, either in the
 * resting look (the layout scaled down to the idle size) or in the active look.
 * In between (focus 0..1) the same layout grows or shrinks about its focus
 * anchor while the resting ink stays underneath and the active look is laid
 * over it in proportion, so the line changes size and colour in one piece with
 * nothing drawn twice.
 */
export function paintLine(frame: SceneFrame, layout: LineLayout, focus: number) {
  return (targetCtx: CanvasRenderingContext2D, top: number) => {
    if (focus >= FOCUS_FULL) {
      paintLook(frame, layout, targetCtx, top, true);
      return;
    }
    const rest = restScale(frame.scene);
    if (focus <= FOCUS_NONE) {
      scaledAbout(frame, layout, targetCtx, top, rest, () => {
        paintLook(frame, layout, targetCtx, top, false);
      });
      return;
    }
    const scale = rest + (FOCUS_FULL - rest) * focus;
    scaledAbout(frame, layout, targetCtx, top, scale, () => {
      paintLook(frame, layout, targetCtx, top, false);
      targetCtx.globalAlpha = focus;
      paintLook(frame, layout, targetCtx, top, true);
    });
  };
}

function litState(layout: LineLayout, timeMs: number, timed: boolean) {
  if (!timed) return STATE_STATIC;
  if (timeMs >= lineExitMs(layout.line)) return STATE_DONE;
  const litTokens = layout.content.tokens.filter(
    (placed) => placed.token.startMs <= timeMs,
  );
  return String(litTokens.length);
}

function bitmapCacheKey(
  live: boolean,
  now: number,
  scene: LyricsScene,
  layout: LineLayout,
  timeMs: number,
  active: boolean,
) {
  if (live) return `live:${now}`;
  const lit = litState(layout, timeMs, scene.timed);
  const size = active ? SIZE_ACTIVE : SIZE_IDLE;
  return `still:${scene.version}:${lit}:${size}`;
}

export function visibleLines(
  frame: SceneFrame,
  activeAt: number | null,
): VisibleLine[] {
  const { scene, motion, now, timeMs, dpr } = frame;
  const visible: VisibleLine[] = [];
  scene.layouts.forEach((layout, index) => {
    const scrollOffset = motion.offsetFor(index, now);
    const exactTop = layout.top - motion.position + scrollOffset;
    const lineBottom = exactTop + layout.height + BITMAP_PAD;
    if (lineBottom < 0 || exactTop - BITMAP_PAD > scene.height) return;
    const active = index === activeAt;
    const focus = scene.timed ? frame.focus.value(index, now) : FOCUS_NONE;
    const focusing = focus > FOCUS_NONE && focus < FOCUS_FULL;
    const live =
      scene.timed && (isLineAnimating(layout.line, timeMs, now) || focusing);
    const moving = scrollOffset !== 0 || motion.isWheelMoving();
    visible.push({
      index,
      layout,
      top: moving ? exactTop : Math.round(exactTop * dpr) / dpr,
      key: bitmapCacheKey(live, now, scene, layout, timeMs, active),
      live,
      fading: live && timeMs >= lineExitMs(layout.line),
      moving,
      active,
      focus,
    });
  });
  return visible;
}

export function lineBitmap(frame: SceneFrame, line: VisibleLine) {
  return frame.bitmaps.get(
    line.index,
    line.key,
    frame.scene.width,
    line.layout.height,
    frame.dpr,
    paintLine(frame, line.layout, line.focus),
  );
}
