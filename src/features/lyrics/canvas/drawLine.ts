import { drawToken } from "./drawWord";
import { backgroundFont, mainFont, subtitleFont } from "./fonts";
import { rgba } from "./palette";
import { tokenHighlight } from "./timing";
import type {
  LineContent,
  LineLayout,
  LyricsPalette,
  LyricsTypography,
} from "./types";

// Ink tiers: the active line rests brighter than the idle lines and sweeps to full
// on-surface; idle lines sit in on-surface-variant.
const ACTIVE_REST_ALPHA = 0.8;
const IDLE_ALPHA = 1;
const BACKGROUND_SHADE = 0.78;
const SUBTITLE_ALPHA_ACTIVE = 0.8;
const SUBTITLE_ALPHA_IDLE = 0.85;
const REM_PX = 16;
const DIRECTION_RTL = "rtl";
const DIRECTION_LTR = "ltr";
const NO_FONT = "";

export interface LinePaint {
  /** this line is painted in the active look (bright ink, karaoke sweep) */
  active: boolean;
  palette: LyricsPalette;
}

const lineDirection = (rtl: boolean) => (rtl ? DIRECTION_RTL : DIRECTION_LTR);

function drawSubtitles(
  ctx: CanvasRenderingContext2D,
  content: LineContent,
  top: number,
  type: LyricsTypography,
  dpr: number,
  paint: LinePaint,
) {
  if (content.subtitle.length === 0) return;
  const color = paint.active ? paint.palette.active : paint.palette.idle;
  const alpha = paint.active ? SUBTITLE_ALPHA_ACTIVE : SUBTITLE_ALPHA_IDLE;
  ctx.font = subtitleFont(type);
  ctx.fillStyle = rgba(color, alpha);
  for (const text of content.subtitle) {
    const pixelBaseline = Math.round((top + text.baseline) * dpr);
    ctx.fillText(text.text, text.x, pixelBaseline / dpr);
  }
}

export function drawLine(
  ctx: CanvasRenderingContext2D,
  layout: LineLayout,
  content: LineContent,
  top: number,
  timeMs: number,
  type: LyricsTypography,
  dpr: number,
  now: number,
  timed: boolean,
  paint: LinePaint,
) {
  const { line } = layout;
  const { active, palette } = paint;
  ctx.direction = lineDirection(line.rtl);
  const baseColor = active ? palette.active : palette.idle;
  const sweepColor = palette.active;
  const restAlpha = active ? ACTIVE_REST_ALPHA : IDLE_ALPHA;
  let activeFont = NO_FONT;
  for (const placed of content.tokens) {
    const { background } = placed.token;
    const font = background ? backgroundFont(type) : mainFont(type);
    if (font !== activeFont) {
      activeFont = font;
      ctx.font = font;
    }
    const highlight =
      timed && active ? tokenHighlight(placed.token, line, timeMs, now) : null;
    drawToken(
      {
        ctx,
        top,
        rtl: line.rtl,
        base: background ? restAlpha * BACKGROUND_SHADE : restAlpha,
        baseColor,
        sweepColor,
        remPx: REM_PX,
        dpr,
      },
      placed,
      highlight,
    );
  }
  drawSubtitles(ctx, content, top, type, dpr, paint);
}
