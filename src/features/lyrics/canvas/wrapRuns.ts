export interface Run {
  width: number;
  inkWidth: number;
  breakAfter: boolean;
}

export interface PlacedRun {
  index: number;
  row: number;
  x: number;
}

// Splits the run list at every break opportunity, keeping a trailing piece
// when the last runs did not end on a break.
function splitAtBreaks(runs: Run[]): number[][] {
  const pieces: number[][] = [];
  let open: number[] = [];
  for (let index = 0; index < runs.length; index++) {
    open.push(index);
    if (runs[index].breakAfter) {
      pieces.push(open);
      open = [];
    }
  }
  if (open.length > 0) pieces.push(open);
  return pieces;
}

// Width of a chunk where every run except the last contributes full width and
// the last one contributes only its ink.
function chunkInkWidth(runs: Run[], chunk: number[]): number {
  let width = 0;
  const lastPosition = chunk.length - 1;
  for (let position = 0; position < chunk.length; position++) {
    const run = runs[chunk[position]];
    width += position === lastPosition ? run.inkWidth : run.width;
  }
  return width;
}

export function wrapRuns(runs: Run[], maxWidth: number): PlacedRun[] {
  const placed: PlacedRun[] = [];
  let row = 0;
  let x = 0;
  const advanceRow = () => {
    row += 1;
    x = 0;
  };
  for (const chunk of splitAtBreaks(runs)) {
    if (x > 0 && x + chunkInkWidth(runs, chunk) > maxWidth) {
      advanceRow();
    }
    for (const index of chunk) {
      const run = runs[index];
      if (x > 0 && x + run.inkWidth > maxWidth) {
        advanceRow();
      }
      placed.push({ index, row, x });
      x += run.width;
    }
  }
  return placed;
}

export function rowExtents(runs: Run[], placed: PlacedRun[]): number[] {
  const extents: number[] = [];
  for (const item of placed) {
    const inkEnd = item.x + runs[item.index].inkWidth;
    const previous = extents[item.row] ?? 0;
    extents[item.row] = Math.max(previous, inkEnd);
  }
  return extents;
}

export function alignOffset(
  align: "start" | "end" | "center",
  rowWidth: number,
  maxWidth: number,
): number {
  if (align === "start") return 0;
  // A single word wider than the row would have its glow cut off at the canvas
  // edge under end or centre alignment, so spread the overflow across both
  // side margins instead.
  if (rowWidth > maxWidth) return (maxWidth - rowWidth) / 2;
  if (align === "end") return maxWidth - rowWidth;
  return (maxWidth - rowWidth) / 2;
}
