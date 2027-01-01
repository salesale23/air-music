import { BITMAP_PAD } from "./lineBitmaps";
import type { LiveLayer, LivePiece } from "./liveLayer";
import {
  activeLineIndex,
  lineBitmap,
  visibleLines,
  type SceneFrame,
  type VisibleLine,
} from "./sceneLines";

export type { SceneFrame } from "./sceneLines";

export interface SceneResult {
  animating: boolean;
  fading: boolean;
  signature: string;
}

// signature tokens describing whether live lines were split from the base layer
const SPLIT_PREFIX = "split|";
const FULL_PREFIX = "full|";
const SIGNATURE_SEPARATOR = "|";
const TOP_FRACTION_DIGITS = 2;

function canUseLiveLayer(frame: SceneFrame, lines: VisibleLine[]): boolean {
  if (frame.fog.isMoving(frame.now)) return false;
  if (lines.some((line) => line.moving)) return false;
  const { top, bottom } = frame.fog.insets(frame.scene.height, frame.now);
  const contentBottom = frame.scene.height - bottom;
  return lines
    .filter((line) => line.live)
    .every(
      (line) =>
        line.top - BITMAP_PAD >= top &&
        line.top + line.layout.height + BITMAP_PAD <= contentBottom,
    );
}

function paintBaseLayer(frame: SceneFrame, lines: VisibleLine[]) {
  const { ctx, scene, dpr, now } = frame;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, scene.width, scene.height);
  ctx.imageSmoothingEnabled = true;
  for (const line of lines) {
    const bitmap = lineBitmap(frame, line);
    if (!bitmap) continue;
    ctx.drawImage(
      bitmap,
      0,
      line.top - BITMAP_PAD,
      bitmap.width / dpr,
      bitmap.height / dpr,
    );
  }
  frame.fog.draw(ctx, scene.width, scene.height, now);
}

function sceneSignature(split: boolean, baseLines: VisibleLine[]): string {
  const lineTokens = baseLines.map(
    (line) =>
      `${line.index}@${line.top.toFixed(TOP_FRACTION_DIGITS)}#${line.key}`,
  );
  const prefix = split ? SPLIT_PREFIX : FULL_PREFIX;
  return prefix + lineTokens.join(SIGNATURE_SEPARATOR);
}

function collectLivePieces(
  frame: SceneFrame,
  lines: VisibleLine[],
): LivePiece[] {
  const pieces: LivePiece[] = [];
  for (const line of lines.filter((entry) => entry.live)) {
    const bitmap = lineBitmap(frame, line);
    if (bitmap) {
      pieces.push({ bitmap, top: line.top, height: line.layout.height });
    }
  }
  return pieces;
}

export function drawScene(
  frame: SceneFrame,
  previous: string,
  live: LiveLayer,
): SceneResult {
  const { scene, timeMs, now } = frame;
  const activeAt = scene.timed ? activeLineIndex(scene.layouts, timeMs) : null;
  frame.focus.setActive(activeAt, now);
  frame.focus.settle(now);
  const lines = visibleLines(frame, activeAt);
  const hasLiveLines = lines.some((line) => line.live);
  const hasFadingLines = lines.some((line) => line.fading);
  const useSplit = canUseLiveLayer(frame, lines);
  const baseLines = useSplit ? lines.filter((line) => !line.live) : lines;
  const signature = sceneSignature(useSplit, baseLines);

  frame.bitmaps.begin();
  for (const line of lines) frame.bitmaps.keep(line.index);
  if (signature !== previous || frame.fog.isMoving(now)) {
    paintBaseLayer(frame, baseLines);
  }
  if (useSplit) {
    live.draw(collectLivePieces(frame, lines), scene.width, frame.dpr);
  } else {
    live.hide();
  }
  frame.bitmaps.end();
  return {
    animating: hasLiveLines || frame.focus.isAnimating(now),
    fading: hasFadingLines,
    signature,
  };
}
