import { describe, expect, it } from "vitest";
import { lyricCursor, toOverlayLyrics, wordGroups } from "./overlayLyrics";

const pieces = (...items: string[]) => items.map((text) => ({ text }));

const word = (timeMs: number, endMs: number, text: string) => ({
  timeMs,
  endMs,
  text,
});

describe("wordGroups", () => {
  it("puts the syllables of a word together, split at the spaces", () => {
    const groups = wordGroups(
      pieces("beau", "ti", "ful ", "day", " to", "night"),
    );
    expect(groups).toEqual([0, 0, 0, 1, 2, 2]);
  });
});

describe("toOverlayLyrics", () => {
  it("keeps nothing for plain lyrics, all lines at 0", () => {
    const plain = toOverlayLyrics("t", [
      { timeMs: 0, text: "one" },
      { timeMs: 0, text: "two" },
    ]);
    const empty = toOverlayLyrics("t", []);
    expect([plain, empty]).toEqual([null, null]);
  });

  it("is line-level when a sung line has no word timings", () => {
    const lyrics = toOverlayLyrics("t", [
      { timeMs: 1000, text: "one", words: [word(1000, 1400, "one")] },
      { timeMs: 3000, text: "two" },
    ])!;
    expect([lyrics.wordLevel, lyrics.lines.map((l) => l.t)]).toEqual([
      false,
      [1000, 3000],
    ]);
  });

  it("is word-level when every sung line has them, without background or blank words", () => {
    const lyrics = toOverlayLyrics("t", [
      {
        timeMs: 1000,
        text: "hello world",
        words: [
          word(1000, 1300, "hello "),
          word(1300, 1350, " "),
          { ...word(1300, 1600, "(ooh)"), isBackground: true },
          word(1400, 1800, "world"),
        ],
      },
      { timeMs: 2000, text: "", isInstrumental: true },
    ])!;
    expect([
      lyrics.wordLevel,
      lyrics.lines[0]!.words!.map((w) => w.text),
      lyrics.lines[1]!.text,
    ]).toEqual([true, ["hello ", "world"], ""]);
  });

  it("keeps syllables of one word together, the spaces only where the text has them", () => {
    const lyrics = toOverlayLyrics("t", [
      {
        timeMs: 1000,
        text: "beautiful day",
        words: [
          word(1000, 1200, "beau"),
          word(1200, 1400, "ti"),
          word(1400, 1600, "ful"),
          word(1600, 1650, " "),
          word(1650, 2000, "day"),
        ],
      },
    ])!;
    expect(lyrics.lines[0]!.words!.map((w) => w.text).join("")).toBe(
      "beautiful day",
    );
  });
});

describe("lyricCursor", () => {
  const lyrics = toOverlayLyrics("t", [
    {
      timeMs: 1000,
      text: "a b",
      words: [word(1000, 1500, "a"), word(1500, 2000, "b")],
    },
    { timeMs: 3000, text: "c", words: [word(3200, 3600, "c")] },
  ])!;

  it("finds the last started line and word", () => {
    const at = (timeMs: number) => lyricCursor(lyrics, timeMs);
    // the line has started, its first word not yet
    expect([
      at(500),
      at(1000),
      at(1700),
      at(3100),
      at(9000),
      lyricCursor(null, 1000),
    ]).toEqual([
      { line: -1, word: -1 },
      { line: 0, word: 0 },
      { line: 0, word: 1 },
      { line: 1, word: -1 },
      { line: 1, word: 0 },
      { line: -1, word: -1 },
    ]);
  });
});
