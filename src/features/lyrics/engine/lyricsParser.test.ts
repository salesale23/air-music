import { expect, it, describe } from "vitest";
import { parseRawLyrics as parseLyrics } from "./lyricsParser";

const plainXml = [
  `<?xml version="1.0" encoding="UTF-8"?>`,
  `<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="en">`,
  `  <head><metadata><translations><p>Translated line</p></translations></metadata></head>`,
  `  <body>`,
  `    <div>`,
  `      <p>Parallelograms</p>`,
  `      <p>Parallelograms</p>`,
  `      <p></p>`,
  `      <p>Rhomboids, <span>cylinders</span> &amp; spheres</p>`,
  `      <p>Line one<br/>Line two</p>`,
  `    </div>`,
  `  </body>`,
  `</tt>`,
].join(`\n`);

const syncedXml = [
  `<?xml version="1.0" encoding="UTF-8"?>`,
  `<tt xmlns="http://www.w3.org/ns/ttml" xml:lang="en">`,
  `  <body>`,
  `    <div>`,
  `      <p begin="00:01.000" end="00:03.500">First line</p>`,
  `      <p begin="00:04.000" end="00:06.000">Second line</p>`,
  `    </div>`,
  `  </body>`,
  `</tt>`,
].join(`\n`);

const SUITE = "parseRawLyrics ttml";
const T_PLAIN = "returns untimed lines for plain ttml without timing";
const T_SYNCED = "keeps timing for synced ttml";
const SPHERE_LINE = "Rhomboids, cylinders & spheres";

describe(SUITE, () => {
  it(T_PLAIN, () => {
    const result = parseLyrics(plainXml, "ttml");

    expect(result.braccatoLyrics.map((entry) => entry.words)).toEqual([
      "Parallelograms",
      "Parallelograms",
      SPHERE_LINE,
      "Line one",
      "Line two",
    ]);
    const allUntimed = result.braccatoLyrics.every(
      (entry) => entry.startTimeMs === 0 && entry.durationMs === 0,
    );
    expect(allUntimed).toBe(true);
    expect(result.syncedLines).toHaveLength(5);
    expect(result.plainLyrics).toBe(
      "Parallelograms\nParallelograms\nRhomboids, cylinders & spheres\nLine one\nLine two",
    );
  });

  it(T_SYNCED, () => {
    const result = parseLyrics(syncedXml, "ttml");

    expect(
      result.braccatoLyrics.map((entry) => ({
        words: entry.words,
        startTimeMs: entry.startTimeMs,
        durationMs: entry.durationMs,
      })),
    ).toEqual([
      { startTimeMs: 1000, durationMs: 2500, words: "First line" },
      { startTimeMs: 4000, durationMs: 2000, words: "Second line" },
    ]);
  });
});
