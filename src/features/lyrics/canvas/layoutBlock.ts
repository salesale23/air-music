import { groupTokens, isGroup } from "./tokens";
import type { TextMeasure } from "./textMeasure";
import type { LyricLineModel, LyricToken, PlacedToken } from "./types";
import { alignOffset, rowExtents, wrapRuns, type Run } from "./wrapRuns";

const EMPTY_SPACE = "";
const SPACE_SAMPLE = " ";
const ALIGN_START = "start";
const ALIGN_END = "end";

export interface BlockFrame {
  left: number;
  width: number;
}

export interface PlacedBlock {
  tokens: PlacedToken[];
  rows: number;
}

interface BlockRun extends Run {
  tokens: LyricToken[];
}

// A break opportunity between word groups: zero ink, no tokens of its own.
function spacerRun(width: number): BlockRun {
  return { width, inkWidth: 0, breakAfter: true, tokens: [] };
}

function collectBlockRuns(
  tokens: LyricToken[],
  font: string,
  measure: TextMeasure,
): BlockRun[] {
  const runs: BlockRun[] = [];
  let pendingSpaces = EMPTY_SPACE;
  for (const item of groupTokens(tokens)) {
    if (!isGroup(item)) {
      pendingSpaces += item.text;
      continue;
    }
    if (runs.length > 0 && pendingSpaces) {
      runs.push(spacerRun(measure.width(font, SPACE_SAMPLE)));
    }
    pendingSpaces = EMPTY_SPACE;
    let width = 0;
    for (const token of item.tokens) {
      width += measure.width(font, token.text);
    }
    runs.push({
      width,
      inkWidth: width,
      breakAfter: false,
      tokens: item.tokens,
    });
  }
  return runs;
}

export function layoutBlock(
  line: LyricLineModel,
  tokens: LyricToken[],
  font: string,
  measure: TextMeasure,
  frame: BlockFrame,
  baselineAt: (row: number) => number,
): PlacedBlock {
  const runs = collectBlockRuns(tokens, font, measure);
  const placements = wrapRuns(runs, frame.width);
  const extents = rowExtents(runs, placements);
  const align = line.rtl && line.align === ALIGN_START ? ALIGN_END : line.align;
  const output: PlacedToken[] = [];
  for (const placement of placements) {
    const run = runs[placement.index];
    const rowWidth = extents[placement.row] ?? 0;
    const rowLeft = frame.left + alignOffset(align, rowWidth, frame.width);
    let cursor = placement.x;
    for (const token of run.tokens) {
      const tokenWidth = measure.width(font, token.text);
      const logical = line.rtl ? rowWidth - cursor - tokenWidth : cursor;
      output.push({
        token,
        x: rowLeft + logical,
        baseline: baselineAt(placement.row),
        width: tokenWidth,
      });
      cursor += tokenWidth;
    }
  }
  return { tokens: output, rows: extents.length };
}
