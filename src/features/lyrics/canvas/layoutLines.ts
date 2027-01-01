import {
  backgroundFont,
  mainFont,
  SUBTITLE_GAP,
  SUBTITLE_SCALE,
  subtitleFont,
} from "./fonts";
import { layoutBlock, type BlockFrame } from "./layoutBlock";
import type { TextMeasure } from "./textMeasure";
import type {
  LineAlign,
  LineContent,
  LineLayout,
  LyricLineModel,
  LyricsTypography,
  PlacedText,
} from "./types";
import { alignOffset, rowExtents, wrapRuns, type Run } from "./wrapRuns";

export interface LayoutFrame extends BlockFrame {
  top: number;
}

interface SubtitleLayout {
  items: PlacedText[];
  rows: number;
}

/** one line painted at one size: its ink and the height it takes */
interface SizedLayout {
  content: LineContent;
  height: number;
}

/** the alignment a line actually uses: start-aligned RTL text is laid out from the end */
function effectiveAlign(line: LyricLineModel): LineAlign {
  return line.rtl && line.align === "start" ? "end" : line.align;
}

/** wraps the subtitle into single-word runs and places every word under the sung text */
function layoutSubtitle(
  line: LyricLineModel,
  measure: TextMeasure,
  type: LyricsTypography,
  frame: LayoutFrame,
  top: number,
): SubtitleLayout {
  if (!line.subtitle) return { items: [], rows: 0 };
  const font = subtitleFont(type);
  const chunks = line.subtitle.match(/\S+\s*/g) ?? [];
  const runs: Run[] = [];
  for (const chunk of chunks) {
    runs.push({
      width: measure.width(font, chunk),
      inkWidth: measure.width(font, chunk.trimEnd()),
      breakAfter: true,
    });
  }
  const placed = wrapRuns(runs, frame.width);
  const extents = rowExtents(runs, placed);
  const align = effectiveAlign(line);
  const rowHeight = type.size * SUBTITLE_SCALE * 1.3;
  const items: PlacedText[] = [];
  for (const item of placed) {
    const ink = runs[item.index].inkWidth;
    const rowWidth = extents[item.row];
    const logical = line.rtl ? rowWidth - item.x - ink : item.x;
    items.push({
      text: chunks[item.index].trimEnd(),
      x: frame.left + alignOffset(align, rowWidth, frame.width) + logical,
      baseline: top + item.row * rowHeight + rowHeight * 0.78,
    });
  }
  return { items, rows: extents.length };
}

function layoutSung(
  line: LyricLineModel,
  measure: TextMeasure,
  type: LyricsTypography,
  frame: LayoutFrame,
): SizedLayout {
  const font = mainFont(type);
  const ascent = Math.round(measure.ascent(font));
  const descent = Math.round(measure.descent(font));
  const baselineInRow =
    Math.floor((type.lineHeight - ascent - descent) / 2) + ascent;
  const rowTop = (row: number) => type.paddingY + row * type.lineHeight;
  const baselineAt = (row: number) => rowTop(row) + baselineInRow;

  const main = layoutBlock(
    line,
    line.tokens.filter((token) => token.space || !token.background),
    font,
    measure,
    frame,
    baselineAt,
  );
  const background = layoutBlock(
    line,
    line.tokens.filter((token) => token.space || token.background),
    backgroundFont(type),
    measure,
    frame,
    (row) => baselineAt(main.rows + row),
  );
  const rows = main.rows + background.rows;
  const textBottom = type.paddingY + rows * type.lineHeight;
  const subtitle = layoutSubtitle(
    line,
    measure,
    type,
    frame,
    textBottom + SUBTITLE_GAP,
  );
  const subtitleHeight =
    subtitle.rows > 0
      ? SUBTITLE_GAP + subtitle.rows * type.size * SUBTITLE_SCALE * 1.3
      : 0;
  return {
    content: {
      tokens: [...main.tokens, ...background.tokens],
      subtitle: subtitle.items,
      textTop: type.paddingY,
      textBottom,
    },
    height: textBottom + subtitleHeight + type.paddingY,
  };
}

function layoutInstrumental(type: LyricsTypography): SizedLayout {
  return {
    content: {
      tokens: [],
      subtitle: [],
      textTop: type.paddingY,
      textBottom: type.paddingY + type.size,
    },
    height: type.paddingY * 2 + type.size,
  };
}

/**
 * Lays every line out once, at the active size. Resting lines are painted from
 * the same layout scaled down (see sceneLines), so a line never re-wraps when
 * it gains or loses focus and the scroll runway is fixed for the whole list.
 */
export function layoutLines(
  lines: LyricLineModel[],
  measure: TextMeasure,
  type: LyricsTypography,
  frame: LayoutFrame,
): LineLayout[] {
  const layouts: LineLayout[] = [];
  let top = frame.top;
  for (const line of lines) {
    const sized = line.instrumental
      ? layoutInstrumental(type)
      : layoutSung(line, measure, type, frame);
    layouts.push({
      line,
      top,
      height: sized.height,
      content: sized.content,
    });
    top += sized.height;
  }
  return layouts;
}
