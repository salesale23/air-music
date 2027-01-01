import { cubicBezier } from "./easing";
import type { InstrumentalState } from "./instrumentalTiming";

// Music note glyph outline used for the instrumental marker between lines.
const NOTE_ICON =
  "M10 21q-1.65 0-2.825-1.175T6 17t1.175-2.825T10 13q.575 0 1.063.138t.937.412V4q0-.425.288-.712T13 3h4q.425 0 .713.288T18 4v2q0 .425-.288.713T17 7h-3v10q0 1.65-1.175 2.825T10 21";

export const NOTE_PATH = NOTE_ICON;
export const NOTE_VIEWBOX = 24;

// Wave geometry, clip bounds and timing for the moving instrumental shape.
const WAVE_FLOOR = 4;
const WAVE_MID = 3;
const OSCILLATION_MS = 1250;
const WAVE_START_X = -4;
const WAVE_END_X = 30;
const WAVE_LOW_Y = 30;
const CLIP_RECT_TOP = 3.9;
const CLIP_RECT_WIDTH = 34;
const CLIP_RECT_HEIGHT = 30;
const HALF_EASED = 0.5;
const FLATTEN_CURVE = cubicBezier(0.42, 0, 1, 1);
const OSCILLATION_CURVE = cubicBezier(0.42, 0, 0.58, 1);
const WAVE_POINTS: [number, number, number][] = [
  [1, 5, -1],
  [10, 14, 1],
  [18, 22, -1],
  [26, 30, 1],
];

export const waveFlattenEasing = FLATTEN_CURVE;

let notePath: Path2D | null = null;

export function note(): Path2D {
  notePath ??= new Path2D(NOTE_ICON);
  return notePath;
}

function amplitude(phaseMs: number): number {
  const rawCycle = phaseMs % OSCILLATION_MS;
  const cycle = ((rawCycle + OSCILLATION_MS) % OSCILLATION_MS) / OSCILLATION_MS;
  const eased = OSCILLATION_CURVE(cycle);
  // Fold the eased value so it travels down and back up within each cycle.
  const towardLow = eased < HALF_EASED ? eased * 2 : 2 - eased * 2;
  return 1 - 2 * towardLow;
}

export function waveClip(state: InstrumentalState): Path2D {
  const shift = state.shift * NOTE_VIEWBOX;
  const wave = amplitude(state.phaseMs);
  const toY = (value: number) =>
    WAVE_FLOOR + (value - WAVE_FLOOR) * state.height + shift;
  const path = new Path2D();
  path.moveTo(WAVE_START_X, toY(WAVE_MID));
  for (const [controlX, endX, direction] of WAVE_POINTS) {
    const endY = toY(WAVE_MID + direction * wave);
    path.quadraticCurveTo(controlX, endY, endX, toY(WAVE_MID));
  }
  path.lineTo(WAVE_END_X, WAVE_LOW_Y + shift);
  path.lineTo(WAVE_START_X, WAVE_LOW_Y + shift);
  path.closePath();
  path.rect(
    WAVE_START_X,
    CLIP_RECT_TOP + shift,
    CLIP_RECT_WIDTH,
    CLIP_RECT_HEIGHT,
  );
  return path;
}
