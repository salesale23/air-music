/** 4×4 ordered (Bayer) dither matrix, row-major; entries run 0–15. */
export const BAYER_4X4: readonly (readonly number[])[] = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

/** the ordered-dither cutoff (0–1) for cell column x, row y of a dot grid. */
export function bayerThreshold(x: number, y: number): number {
  return (BAYER_4X4[y & 3]![x & 3]! + 0.5) / 16;
}
