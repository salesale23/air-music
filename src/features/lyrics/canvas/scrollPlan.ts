import type { LineLayout } from "./types";

export const SCROLL_TIME_OFFSET_MS = 500;
export const TARGET_RATIO = 0.37;
const EARLY_CONSIDER_MS = 540;
const ENDING_WINDOW_MS = 500;
const MIN_SCROLL = 0;
const ACTIVE_CANDIDATES: number[] = [0];

export interface ScrollTarget {
  active: number[];
  scrollTop: number;
  anchor: number;
  overflows: boolean;
}

export function activeLineIndices(layouts: LineLayout[], scrollTime: number) {
  const activeIndices: number[] = [];
  layouts.forEach(({ line }, index) => {
    const startsSoon = scrollTime >= line.startMs - EARLY_CONSIDER_MS;
    const notFinished =
      scrollTime < line.nextStartMs || scrollTime < line.endMs;
    if (startsSoon && notFinished) {
      activeIndices.push(index);
    }
  });
  const hasActive = activeIndices.length > 0;
  const hasLayouts = layouts.length > 0;
  return hasActive || !hasLayouts ? activeIndices : [...ACTIVE_CANDIDATES];
}

function pickAnchorIndex(
  layouts: LineLayout[],
  candidates: number[],
  scrollTime: number,
) {
  const currentlySung = candidates.filter((index) => {
    const { line } = layouts[index];
    return line.startMs <= scrollTime && scrollTime < line.endMs;
  });
  const alreadyStarted = candidates.filter(
    (index) => layouts[index].line.startMs <= scrollTime,
  );
  return currentlySung.at(-1) ?? alreadyStarted.at(-1) ?? candidates[0];
}

function clampScrollAroundLines(
  initialTop: number,
  viewportHeight: number,
  firstLine: LineLayout,
  lastLine: LineLayout,
  anchorLine: LineLayout,
) {
  let scrollTop = initialTop;
  scrollTop = Math.max(
    scrollTop,
    lastLine.top + lastLine.height - viewportHeight,
  );
  scrollTop = Math.min(scrollTop, lastLine.top);
  scrollTop = Math.min(scrollTop, firstLine.top);
  scrollTop = Math.max(
    scrollTop,
    anchorLine.top + anchorLine.height - viewportHeight,
  );
  scrollTop = Math.min(scrollTop, anchorLine.top);
  return scrollTop;
}

export function scrollTarget(
  layouts: LineLayout[],
  scrollTime: number,
  viewportHeight: number,
): ScrollTarget {
  const active = activeLineIndices(layouts, scrollTime);
  const stillSung = active.filter(
    (index, position) =>
      scrollTime < layouts[index].line.endMs - ENDING_WINDOW_MS ||
      position === active.length - 1,
  );
  const anchorIndex = pickAnchorIndex(layouts, stillSung, scrollTime);
  const firstLine = layouts[stillSung[0]];
  const lastLine = layouts[stillSung[stillSung.length - 1]];
  const anchorLine = layouts[anchorIndex];
  const centreY =
    stillSung.reduce(
      (total, index) => total + layouts[index].top + layouts[index].height / 2,
      0,
    ) / stillSung.length;
  const desiredTop = centreY - viewportHeight * TARGET_RATIO;
  const scrollTop = clampScrollAroundLines(
    desiredTop,
    viewportHeight,
    firstLine,
    lastLine,
    anchorLine,
  );
  const lastBottom = lastLine.top + lastLine.height;
  return {
    active,
    scrollTop,
    anchor: anchorIndex,
    overflows: lastBottom - firstLine.top > viewportHeight,
  };
}

export function maxScrollFor(layouts: LineLayout[], viewportHeight: number) {
  const lastLine = layouts[layouts.length - 1];
  if (!lastLine) return MIN_SCROLL;
  const contentBottom = lastLine.top + lastLine.height;
  const tailRatio = 1 - TARGET_RATIO;
  const lastHalf = lastLine.height / 2;
  const overscroll = Math.max(
    lastLine.top + lastHalf + viewportHeight * tailRatio - contentBottom,
    viewportHeight - contentBottom,
    viewportHeight * tailRatio - lastHalf,
    MIN_SCROLL,
  );
  return Math.max(
    MIN_SCROLL,
    contentBottom + Math.ceil(overscroll) - viewportHeight,
  );
}
