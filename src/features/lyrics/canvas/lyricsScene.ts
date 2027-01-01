import type { Lyric } from "@braccato/parsers";
import { buildLines } from "./buildLines";
import {
  LYRICS_TYPOGRAPHY,
  idleTypography,
  loadLyricsFonts,
  resolveFamily,
} from "./fonts";
import { layoutLines, type LayoutFrame } from "./layoutLines";
import { resolvePalette } from "./palette";
import { createTextMeasure, type TextMeasure } from "./textMeasure";
import { maxScrollFor } from "./scrollPlan";
import type {
  LineLayout,
  LyricLineModel,
  LyricsPalette,
  LyricsTypography,
} from "./types";

const SIDE_INSET_PX = 24;
/** first line starts below the floating top pill (pill bottom sits at 54px) */
const TOP_INSET_PX = 96;
const FONT_LOAD_EVENT = "loadingdone";
const MIN_FRAME_WIDTH = 1;
const BLANK_WORD = "";
const LINE_BREAK = "\n";

/**
 * Canvas-side model for the lyric view: parsed lines, typography and measured
 * layouts, rebuilt whenever the width, fonts or lyrics change.
 */
export class LyricsScene {
  lines: LyricLineModel[] = [];
  shiftMs = 0;
  timed = true;
  layouts: LineLayout[] = [];
  width = 0;
  height = 0;
  typography: LyricsTypography = LYRICS_TYPOGRAPHY;
  idleTypography: LyricsTypography = idleTypography(LYRICS_TYPOGRAPHY);
  palette: LyricsPalette;
  measure: TextMeasure;
  version = 0;

  private readonly refreshMetrics = () => {
    this.measure = createTextMeasure(this.ctx);
    this.relayout();
    this.onFontsReady();
  };

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    host: Element,
    private readonly onFontsReady: () => void,
  ) {
    this.typography = { ...LYRICS_TYPOGRAPHY, family: resolveFamily(host) };
    this.idleTypography = idleTypography(this.typography);
    this.palette = resolvePalette(host);
    this.measure = createTextMeasure(ctx);
    document.fonts?.addEventListener(FONT_LOAD_EVENT, this.refreshMetrics);
    void loadLyricsFonts(
      this.typography,
      this.idleTypography,
    ).then(this.refreshMetrics);
  }

  dispose() {
    document.fonts?.removeEventListener(FONT_LOAD_EVENT, this.refreshMetrics);
  }

  /** the one frame every line is laid out in: side inset, text width and top inset below the pill */
  get frame(): LayoutFrame {
    const inset = SIDE_INSET_PX + this.typography.paddingX;
    const width = Math.max(MIN_FRAME_WIDTH, this.width - inset * 2);
    return { left: inset, width, top: TOP_INSET_PX };
  }

  setLyrics(lyrics: Lyric[], romanizationEnabled = true) {
    const built = buildLines(lyrics, romanizationEnabled);
    this.lines = built.lines;
    this.shiftMs = built.shiftMs;
    this.timed = built.timed;
    this.relayout();
    const joinedText = lyrics
      .map((entry) => entry.words ?? BLANK_WORD)
      .join(LINE_BREAK);
    void loadLyricsFonts(this.typography, this.idleTypography, joinedText);
  }

  setSize(width: number, height: number) {
    const resized = width !== this.width;
    this.width = width;
    this.height = height;
    if (resized) this.relayout();
  }

  relayout() {
    this.version += 1;
    const hasWidth = this.width > 0;
    this.layouts = hasWidth
      ? layoutLines(this.lines, this.measure, this.typography, this.frame)
      : [];
  }

  maxScroll(): number {
    return maxScrollFor(this.layouts, this.height);
  }

  contentBottom(): number {
    const lastLayout = this.layouts.at(-1);
    return lastLayout ? lastLayout.top + lastLayout.height : 0;
  }

  lineAt(y: number, scroll: number): number | null {
    const contentY = y + scroll;
    const hit = this.layouts.findIndex(
      (layout) =>
        contentY >= layout.top && contentY < layout.top + layout.height,
    );
    return hit === -1 ? null : hit;
  }
}
