import { beforeEach, describe, expect, it } from "vitest";
import * as parserApi from "./engine/lyricsParser";
import * as lyricsApi from "./store/lyricsStore";
import type * as parsers from "@braccato/parsers";

const { applyLyricsOffset: shiftLyrics, parseRawLyrics: parseLyrics } =
  parserApi;
const { useLyricsStore: lyricsStore } = lyricsApi;
type Lyric = parsers.Lyric;

const OFFSET_SUITE = "applyLyricsOffset";
const STORE_SUITE = "useLyricsStore offset handling";

const T_ZERO = "returns original when offset is 0";
const T_POSITIVE = "applies positive offset (delaying lyrics)";
const T_NEGATIVE = "applies negative offset (advancing lyrics)";
const T_CLAMP = "clamps negative offset so timestamps never drop below 0";
const T_SET_ADJUST = "sets and adjusts offset";
const T_PER_TRACK = "remembers offset per track in trackOffsets";
const T_RICHSYNC =
  "correctly parses richsync with relative and absolute offsets without time doubling";
const T_MERGE_SPACES =
  "merges standalone space tokens into preceding words in richsync while keeping syllables contiguous";
const T_TTML = "parses TTML lyrics directly with braccato parser";
const T_QRC = "parses QRC lyrics directly with braccato parser";
const T_LRC = "parses LRC lyrics directly with braccato parser";

const HELLO_WORLD = "Hello world";
const HELLO_SPACE = "Hello ";
const WORLD = "world";
const SECOND_LINE = "Second line";
const WORLD_CAP = "World";
const HEL = "Hel";
const LO = "lo";
const SPACE_CHAR = " ";
const LO_SPACE = "lo ";
const TRACK_ONE = "track-1";
const LINE_ONE = "Line 1";
const TRACK_A = "track-a";
const TRACK_B = "track-b";
const LABEL_A = "A";
const LABEL_B = "B";
const RICHSYNC = "richsync";
const TTML = "ttml";
const QRC = "qrc";
const LRC = "lrc";

interface RichsyncToken {
  c: string;
  o: number;
}

const wordPart = (start: number, duration: number, text: string) => ({
  startTimeMs: start,
  durationMs: duration,
  words: text,
});

const timedWord = (time: number, end: number, text: string) => ({
  timeMs: time,
  endMs: end,
  text,
});

/** build a single-line richsync document from a line span and its tokens */
const buildRichLine = (ts: number, te: number, tokens: RichsyncToken[]) =>
  JSON.stringify([{ ts, te, l: tokens }]);

/** Two timed lines: the first has two word parts, the second is timed as a whole. */
const buildSample = () => ({
  braccatoLyrics: [
    {
      startTimeMs: 1000,
      durationMs: 2000,
      words: HELLO_WORLD,
      parts: [wordPart(1000, 900, HELLO_SPACE), wordPart(1900, 1100, WORLD)],
    },
    {
      startTimeMs: 3500,
      durationMs: 1500,
      words: SECOND_LINE,
    },
  ] as Lyric[],
  syncedLines: [
    {
      timeMs: 1000,
      text: HELLO_WORLD,
      words: [timedWord(1000, 1900, HELLO_SPACE), timedWord(1900, 3000, WORLD)],
    },
    {
      timeMs: 3500,
      text: SECOND_LINE,
    },
  ],
});

describe(OFFSET_SUITE, () => {
  it(T_ZERO, () => {
    const out = shiftLyrics(buildSample(), 0);
    expect(out.braccatoLyrics[0].startTimeMs).toBe(1000);
    expect(out.syncedLines[0].timeMs).toBe(1000);
  });

  it(T_POSITIVE, () => {
    const out = shiftLyrics(buildSample(), 500);

    expect(out.braccatoLyrics[0].startTimeMs).toBe(1500);
    expect(out.braccatoLyrics[0].parts?.[0].startTimeMs).toBe(1500);
    expect(out.braccatoLyrics[0].parts?.[1].startTimeMs).toBe(2400);
    expect(out.braccatoLyrics[1].startTimeMs).toBe(4000);

    expect(out.syncedLines[0].timeMs).toBe(1500);
    expect(out.syncedLines[0].words?.[0].timeMs).toBe(1500);
    expect(out.syncedLines[0].words?.[0].endMs).toBe(2400);
    expect(out.syncedLines[1].timeMs).toBe(4000);
  });

  it(T_NEGATIVE, () => {
    const out = shiftLyrics(buildSample(), -300);

    expect(out.braccatoLyrics[0].startTimeMs).toBe(700);
    expect(out.braccatoLyrics[0].parts?.[0].startTimeMs).toBe(700);
    expect(out.braccatoLyrics[0].parts?.[1].startTimeMs).toBe(1600);
    expect(out.braccatoLyrics[1].startTimeMs).toBe(3200);

    expect(out.syncedLines[0].timeMs).toBe(700);
    expect(out.syncedLines[0].words?.[0].timeMs).toBe(700);
    expect(out.syncedLines[0].words?.[0].endMs).toBe(1600);
    expect(out.syncedLines[0].words?.[1].timeMs).toBe(1600);
    expect(out.syncedLines[0].words?.[1].endMs).toBe(2700);
  });

  it(T_CLAMP, () => {
    const out = shiftLyrics(buildSample(), -2000);

    expect(out.braccatoLyrics[0].startTimeMs).toBe(0);
    expect(out.braccatoLyrics[0].parts?.[0].startTimeMs).toBe(0);
    expect(out.syncedLines[0].timeMs).toBe(0);
    expect(out.syncedLines[0].words?.[0].timeMs).toBe(0);
  });
});

describe(STORE_SUITE, () => {
  const snapshot = () => lyricsStore.getState();

  /** payload holding one line for the given track */
  const payloadFor = (trackId: string, words: string, timeMs: number) => ({
    currentLyricsTrackId: trackId,
    braccatoLyrics: [{ startTimeMs: timeMs, durationMs: 1000, words }],
    syncedLines: [{ timeMs, text: words }],
  });

  beforeEach(() => {
    lyricsStore.getState().reset();
  });

  it(T_SET_ADJUST, () => {
    const api = lyricsStore.getState();

    api.setLyricsState(payloadFor(TRACK_ONE, LINE_ONE, 2000));

    expect(snapshot().offsetMs).toBe(0);
    expect(snapshot().braccatoLyrics[0].startTimeMs).toBe(2000);

    snapshot().setOffset(500);
    expect(snapshot().offsetMs).toBe(500);
    expect(snapshot().braccatoLyrics[0].startTimeMs).toBe(2500);
    expect(snapshot().syncedLines[0].timeMs).toBe(2500);

    snapshot().adjustOffset(-200);
    expect(snapshot().offsetMs).toBe(300);
    expect(snapshot().braccatoLyrics[0].startTimeMs).toBe(2300);

    snapshot().resetOffset();
    expect(snapshot().offsetMs).toBe(0);
    expect(snapshot().braccatoLyrics[0].startTimeMs).toBe(2000);
  });

  it(T_PER_TRACK, () => {
    snapshot().setLyricsState(payloadFor(TRACK_A, LABEL_A, 1000));

    snapshot().setOffset(400);
    expect(snapshot().trackOffsets[TRACK_A]).toBe(400);

    // Switch to track-b
    snapshot().setLyricsState(payloadFor(TRACK_B, LABEL_B, 1000));

    expect(snapshot().offsetMs).toBe(0);
    expect(snapshot().braccatoLyrics[0].startTimeMs).toBe(1000);

    // Switch back to track-a
    snapshot().setLyricsState(payloadFor(TRACK_A, LABEL_A, 1000));

    expect(snapshot().offsetMs).toBe(400);
    expect(snapshot().braccatoLyrics[0].startTimeMs).toBe(1400);
  });

  it(T_RICHSYNC, () => {
    const relativeDoc = buildRichLine(60, 65, [
      { c: HELLO_SPACE, o: 0.5 },
      { c: WORLD_CAP, o: 2.0 },
    ]);

    const relativeOut = parseLyrics(relativeDoc, RICHSYNC);
    expect(relativeOut.syncedLines[0].words?.[0].timeMs).toBe(60500);
    expect(relativeOut.syncedLines[0].words?.[1].timeMs).toBe(62000);

    const absoluteDoc = buildRichLine(60, 65, [
      { c: HELLO_SPACE, o: 60.5 },
      { c: WORLD_CAP, o: 62.0 },
    ]);

    const absoluteOut = parseLyrics(absoluteDoc, RICHSYNC);
    expect(absoluteOut.syncedLines[0].words?.[0].timeMs).toBe(60500);
    expect(absoluteOut.syncedLines[0].words?.[1].timeMs).toBe(62000);
  });

  it(T_MERGE_SPACES, () => {
    const spacedDoc = buildRichLine(10, 15, [
      { c: HEL, o: 0.1 },
      { c: LO, o: 0.3 },
      { c: SPACE_CHAR, o: 0.5 },
      { c: WORLD, o: 0.7 },
    ]);

    const mergedOut = parseLyrics(spacedDoc, RICHSYNC);
    expect(mergedOut.braccatoLyrics[0].parts?.length).toBe(3);
    expect(mergedOut.braccatoLyrics[0].parts?.[0].words).toBe(HEL);
    expect(mergedOut.braccatoLyrics[0].parts?.[1].words).toBe(LO_SPACE);
    expect(mergedOut.braccatoLyrics[0].parts?.[2].words).toBe(WORLD);
    expect(mergedOut.braccatoLyrics[0].words).toBe(HELLO_WORLD);
  });

  it(T_TTML, () => {
    const ttmlDoc = `<?xml version="1.0" encoding="utf-8"?><tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="00:01.000" end="00:03.000"><span begin="00:01.000" end="00:02.000">Hello </span><span begin="00:02.000" end="00:03.000">world</span></p></div></body></tt>`;

    const ttmlOut = parseLyrics(ttmlDoc, TTML);
    expect(ttmlOut.braccatoLyrics.length).toBe(1);
    expect(ttmlOut.braccatoLyrics[0].startTimeMs).toBe(1000);
    expect(ttmlOut.syncedLines.length).toBe(1);
    expect(ttmlOut.syncedLines[0].words?.length).toBe(2);
    expect(ttmlOut.syncedLines[0].words?.[0].timeMs).toBe(1000);
  });

  it(T_QRC, () => {
    const qrcPayload =
      "[0,2000](0,1000)Hello (1000,1000)world\n[2000,2000](2000,2000)Second line";
    const QUOTE = String.fromCharCode(34);
    const qrcDoc = `<?xml version="1.0" encoding="utf-8"?>
<QrcInfos>
  <QrcInfo>
    <LyricInfo>
      <LyricContent=${QUOTE}${qrcPayload}${QUOTE}/>
    </LyricInfo>
  </QrcInfo>
</QrcInfos>`;

    const qrcOut = parseLyrics(qrcDoc, QRC);
    expect(qrcOut.braccatoLyrics.length).toBe(2);
    expect(qrcOut.braccatoLyrics[0].startTimeMs).toBe(0);
    expect(qrcOut.syncedLines[0].words?.length).toBe(2);
  });

  it(T_LRC, () => {
    const lrcDoc = `[00:01.50]Line 1
[00:05.00]Line 2`;

    const lrcOut = parseLyrics(lrcDoc, LRC);
    expect(lrcOut.braccatoLyrics.length).toBe(2);
    expect(lrcOut.braccatoLyrics[0].startTimeMs).toBe(1500);
    expect(lrcOut.braccatoLyrics[1].startTimeMs).toBe(5000);
  });
});
