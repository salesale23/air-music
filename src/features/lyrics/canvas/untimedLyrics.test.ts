import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectParser, type Lyric } from "@braccato/parsers";
import { buildLines } from "./buildLines";
import { LyricsCanvasRenderer } from "./lyricsCanvasRenderer";

const LINE_TOTAL = 30;
const FIRST_SYNCED_SECOND = 5;
const SECONDS_BETWEEN_LINES = 4;
const CHAR_WIDTH = 16;
const BOX_ASCENT = 30;
const BOX_DESCENT = 8;
const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 400;

/** join one line per index using the label builder and separator supplied */
function lineBlock(
  label: (position: number) => string,
  separator: string,
): string {
  return Array.from({ length: LINE_TOTAL }, (_, index) =>
    label(index + 1),
  ).join(separator);
}

function syncedStamp(seconds: number): string {
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return `[${mm}:${ss}.00]`;
}

const UNTIMED_TEXT = lineBlock(
  (position) => `plain line number ${position}`,
  "\n",
);

const TIMED_TEXT = lineBlock(
  (position) =>
    `${syncedStamp(FIRST_SYNCED_SECOND + (position - 1) * SECONDS_BETWEEN_LINES)}synced line number ${position}`,
  "\n",
);

function parse(raw: string): Lyric[] {
  return detectParser(raw).parse(raw);
}

/** a 2d context stub that records property sets and measures text by length */
function stubContext(): CanvasRenderingContext2D {
  const textMetrics = {
    width: 0,
    fontBoundingBoxAscent: BOX_ASCENT,
    fontBoundingBoxDescent: BOX_DESCENT,
  };
  const stops: { addColorStop: () => void } = { addColorStop: () => {} };
  return new Proxy({} as Record<string, unknown>, {
    get(backing, property) {
      if (property in backing) return backing[property as string];
      if (property === "measureText") {
        return (text: string) => ({
          ...textMetrics,
          width: text.length * CHAR_WIDTH,
        });
      }
      if (property === "createLinearGradient") return () => stops;
      return () => {};
    },
    set(backing, property, value) {
      backing[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function mountRenderer(timeMs: number): LyricsCanvasRenderer {
  const renderer = new LyricsCanvasRenderer(
    document.createElement("canvas"),
    document.createElement("canvas"),
    { timeMs: () => timeMs, playing: () => true },
    () => {},
  );
  renderer.resize(CANVAS_WIDTH, CANVAS_HEIGHT, 1);
  return renderer;
}

function scrollOf(renderer: LyricsCanvasRenderer): number {
  const internal = renderer as unknown as { motion: { position: number } };
  return internal.motion.position;
}

describe("untimed lyrics", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => stubContext() as never,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("marks plain text as untimed and lrc as timed", () => {
    const plainView = buildLines(parse(UNTIMED_TEXT));
    const timedView = buildLines(parse(TIMED_TEXT));
    expect(plainView.timed).toBe(false);
    expect(timedView.timed).toBe(true);
  });

  it("opens plain text at the top instead of the last line", () => {
    const renderer = mountRenderer(1_500);
    renderer.setLyrics(parse(UNTIMED_TEXT));
    expect(scrollOf(renderer)).toBe(0);
    renderer.follow();
    renderer.resize(CANVAS_WIDTH, 380, 1);
    expect(scrollOf(renderer)).toBe(0);
    renderer.dispose();
  });

  it("does not seek when a plain line is clicked", () => {
    const renderer = mountRenderer(1_500);
    renderer.setLyrics(parse(UNTIMED_TEXT));
    expect(renderer.lineStartAt(60)).toBeNull();
    renderer.dispose();
  });

  it("starts plain text at the top after a synced track scrolled down", () => {
    const renderer = mountRenderer(100_000);
    renderer.setLyrics(parse(TIMED_TEXT));
    const followed = scrollOf(renderer);
    expect(followed).toBeGreaterThan(0);
    renderer.setLyrics(parse(UNTIMED_TEXT));
    expect(scrollOf(renderer)).toBe(0);
    renderer.dispose();
  });

  it("keeps following synced lyrics", () => {
    const renderer = mountRenderer(100_000);
    renderer.setLyrics(parse(TIMED_TEXT));
    expect(scrollOf(renderer)).toBeGreaterThan(0);
    expect(renderer.lineStartAt(60)).not.toBeNull();
    renderer.dispose();
  });
});
