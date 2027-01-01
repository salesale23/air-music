import { it, expect, describe } from "vitest";
import { exitFade as fadeAt } from "./exitClock";
import { isLineAnimating as animating } from "./timing";
import { alignOffset as offsetFor } from "./wrapRuns";
import type { LyricLineModel as LyricLine } from "./types";

const WORD = "word";
const START = "start";
const CENTER = "center";
const END = "end";

const SUITE = "exit fade";
const T_AGAIN = "fades out again when the line is played a second time";
const T_STEP = "keeps fading through a small step back of the media clock";
const SUITE_ALIGN = "alignOffset";
const T_WIDE = "keeps a word wider than the row inside both margins";

function makeLine(): LyricLine {
  return {
    startMs: 1000,
    durationMs: 1000,
    endMs: 2000,
    nextStartMs: 3000,
    align: START,
    rtl: false,
    instrumental: false,
    tokens: [
      {
        text: WORD,
        startMs: 1000,
        durationMs: 1000,
        background: false,
        space: false,
      },
    ],
    subtitle: null,
  };
}

describe(SUITE, () => {
  it(T_AGAIN, () => {
    const model = makeLine();
    expect(fadeAt(model, 3000, 10_000)).toBe(1);
    expect(fadeAt(model, 3600, 10_600)).toBe(0);

    // rewind to before the line ends and replay its exit
    animating(model, 1500, 20_000);
    expect(fadeAt(model, 3000, 21_500)).toBe(1);
    expect(fadeAt(model, 3100, 21_600)).toBeGreaterThan(0.5);
  });

  it(T_STEP, () => {
    const model = makeLine();
    fadeAt(model, 3000, 10_000);
    animating(model, 2950, 10_300);
    expect(fadeAt(model, 3010, 10_300)).toBeLessThan(0.5);
  });
});

describe(SUITE_ALIGN, () => {
  it(T_WIDE, () => {
    expect(offsetFor(END, 120, 100)).toBe(-10);
    expect(offsetFor(CENTER, 120, 100)).toBe(-10);
    expect(offsetFor(START, 120, 100)).toBe(0);
    expect(offsetFor(END, 80, 100)).toBe(20);
  });
});
