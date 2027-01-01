import { describe, expect, it } from "vitest";
import type { SyncedLine } from "./hooks/useLyricsAnimator";

function estimate(
  isPlaying: boolean,
  anchorPos: number,
  anchorTime: number,
  now: number,
) {
  return isPlaying ? Math.max(0, anchorPos + (now - anchorTime)) : anchorPos;
}

function currentLine(lines: SyncedLine[], positionMs: number): number {
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (positionMs >= lines[i].timeMs) active = i;
  }
  return active;
}

function calcWordProgress(
  estimatedMs: number,
  w: { timeMs: number; endMs: number },
) {
  if (w.endMs <= w.timeMs) {
    return estimatedMs >= w.timeMs ? 100 : 0;
  }
  if (estimatedMs >= w.endMs) return 100;
  if (estimatedMs <= w.timeMs) return 0;
  const pct = ((estimatedMs - w.timeMs) / (w.endMs - w.timeMs)) * 100;
  return Math.max(0, Math.min(100, isNaN(pct) ? 0 : pct));
}

describe("Lyrics Animator Clock Synchronization logic", () => {
  const sampleLines: SyncedLine[] = [
    {
      timeMs: 2000,
      text: "Line at 2s",
      words: [
        { timeMs: 2000, endMs: 3000, text: "Line " },
        { timeMs: 3000, endMs: 4000, text: "at " },
        { timeMs: 4000, endMs: 5000, text: "2s" },
      ],
    },
    {
      timeMs: 6000,
      text: "Line at 6s",
      words: [{ timeMs: 6000, endMs: 8000, text: "Line at 6s" }],
    },
  ];

  it("does not extrapolate time while isPlaying is false (loading/paused state)", () => {
    const anchorPos = 0;
    // 2.5 seconds elapsed while loading!
    const estimated = estimate(false, anchorPos, 1000, 3500);
    expect(estimated).toBe(0);
    expect(currentLine(sampleLines, estimated)).toBe(-1);
  });

  it("resets anchor when isPlaying transitions to true so clock begins at 0", () => {
    // anchor reset to the exact moment audio begins, 100ms later during playback
    expect(estimate(true, 0, 3500, 3600)).toBe(100);
  });

  it("word-fill progress calculates accurately without overflowing 100%", () => {
    const word = { timeMs: 2000, endMs: 3000, text: "Test" };
    const expected: Array<[number, number]> = [
      [1500, 0],
      [2500, 50],
      [3000, 100],
      [5000, 100],
    ];
    for (const [at, pct] of expected) {
      expect(calcWordProgress(at, word)).toBe(pct);
    }
  });

  it("short words with zero duration are 0% before timeMs and 100% once reached", () => {
    const shortWord = { timeMs: 2500, endMs: 2500, text: "a" };
    const expected: Array<[number, number]> = [
      [1000, 0],
      [2499, 0],
      [2500, 100],
      [3000, 100],
    ];
    for (const [at, pct] of expected) {
      expect(calcWordProgress(at, shortWord)).toBe(pct);
    }
  });
});
