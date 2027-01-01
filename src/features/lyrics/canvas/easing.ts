export type Easing = (progress: number) => number;

// Solver tuning for the cubic-bezier evaluation.
const NEWTON_STEPS = 6;
const BISECTION_STEPS = 20;
const VALUE_EPSILON = 1e-5;
const SLOPE_EPSILON = 1e-6;
const X_TOLERANCE = 1e-4;

export function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Easing {
  const coefAX = 3 * x1 - 3 * x2 + 1;
  const coefBX = 3 * x2 - 6 * x1;
  const coefCX = 3 * x1;
  const coefAY = 3 * y1 - 3 * y2 + 1;
  const coefBY = 3 * y2 - 6 * y1;
  const coefCY = 3 * y1;

  const sampleX = (t: number) => ((coefAX * t + coefBX) * t + coefCX) * t;
  const sampleY = (t: number) => ((coefAY * t + coefBY) * t + coefCY) * t;
  const slopeX = (t: number) => (3 * coefAX * t + 2 * coefBX) * t + coefCX;

  const refineNewton = (x: number, start: number): number => {
    let t = start;
    for (let step = 0; step < NEWTON_STEPS; step++) {
      const error = sampleX(t) - x;
      const slope = slopeX(t);
      if (Math.abs(error) < VALUE_EPSILON || Math.abs(slope) < SLOPE_EPSILON) {
        break;
      }
      t -= error / slope;
    }
    return t;
  };

  const refineBisection = (x: number): number => {
    let low = 0;
    let high = 1;
    let t = x;
    for (let step = 0; step < BISECTION_STEPS; step++) {
      if (sampleX(t) < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return t;
  };

  const solve = (x: number): number => {
    const newtonT = refineNewton(x, x);
    if (
      newtonT >= 0 &&
      newtonT <= 1 &&
      Math.abs(sampleX(newtonT) - x) < X_TOLERANCE
    ) {
      return newtonT;
    }
    return refineBisection(x);
  };

  return (progress) => {
    const x = clamp01(progress);
    if (x === 0 || x === 1) return x;
    return sampleY(solve(x));
  };
}

// glide between lyric lines: eases in, carries the list across the line change, settles softly (peak speed ~2.9x average instead of a late burst)
export const scrollEasing = cubicBezier(0.65, 0, 0.35, 1);
export const fogEasing = cubicBezier(0.22, 1, 0.36, 1);
// focus of the current line: rises/recedes quickly at first and settles gently
export const focusEasing = cubicBezier(0.33, 1, 0.68, 1);

export const cssEase = cubicBezier(0.25, 0.1, 0.25, 1);
