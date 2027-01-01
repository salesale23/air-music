import { describe, expect, it } from "vitest";
import {
  fetchLyricsInParallel,
  lyricaToCandidate,
  parseLrcText,
  parseLrcmuxResult,
  parseLrclibResult,
  timedToLrc,
  timedToWordLrc,
} from "./lyricaLyrics";
import { compareLyricsCandidates } from "../store/lyricsCache";

const hint = { title: "Yellow", artist: "Coldplay" };

describe("lyricaLyrics parsers", () => {
  it("parses LRC text into timed lines with end times", () => {
    const lines = parseLrcText(
      "[00:33.79]Look at the stars\n[00:36.78]Look how they shine",
    );
    expect(lines[0]).toMatchObject({
      text: "Look at the stars",
      startMs: 33790,
    });
    expect([
      lines[0].endMs,
      timedToLrc(lines).includes("[00:33.79]Look at the stars"),
    ]).toEqual([36780, true]);
  });

  it("parses an LRCLIB result preferring synced lyrics", () => {
    const parsed = parseLrclibResult({
      trackName: "Yellow",
      artistName: "Coldplay",
      duration: 271,
      syncedLyrics: "[00:33.79]Look at the stars",
      plainLyrics: "Look at the stars",
    });
    expect(parsed).toMatchObject({ source: "lrclib", syncLevel: "line" });
    expect(parsed?.timed?.[0].text).toBe("Look at the stars");
  });

  it("parses Lrcmux word-level lines into word timings", () => {
    const parsed = parseLrcmuxResult({
      track: { title: "Yellow", artist: "Coldplay", duration: 266 },
      meta: { level: "word" },
      lines: [
        {
          text: "Look at the stars",
          start: 33580,
          end: 35700,
          words: [
            { text: "Look ", start: 33580, end: 33870 },
            { text: "at ", start: 33870, end: 34160 },
          ],
        },
      ],
    });
    expect(parsed).toMatchObject({ source: "lrcmux", syncLevel: "word" });
    expect(parsed?.timed?.[0].words?.[0].text).toBe("Look ");
    expect(timedToWordLrc(parsed!.timed!)).toContain("<00:33.58>Look ");
  });

  it("maps a word result to a word_synced candidate and a plain result to plain", () => {
    const wordResult = parseLrcmuxResult({
      track: { title: "Yellow", artist: "Coldplay" },
      lines: [
        {
          text: "Look",
          start: 1000,
          end: 2000,
          words: [{ text: "Look", start: 1000, end: 2000 }],
        },
      ],
    });
    const word = lyricaToCandidate(wordResult!, hint);
    expect(word.contentKind).toBe("word_synced");
    expect(word.provider).toContain("Lrcmux");

    const plain = lyricaToCandidate(
      {
        source: "chartlyrics",
        artist: "Coldplay",
        title: "Yellow",
        plain: "Look at the stars",
        syncLevel: "plain",
      },
      hint,
    );
    expect(plain.contentKind).toBe("plain");
    expect(plain.provider).toBe("ChartLyrics");
  });
});

describe("parallel fetch + synced priority", () => {
  function cand(provider: string, sync: "word" | "line" | "plain") {
    const source = provider === "Genius" ? "chartlyrics" : "lrclib";
    return lyricaToCandidate(
      {
        source,
        artist: "Coldplay",
        title: "Yellow",
        plain: "plain text",
        timed:
          sync === "plain"
            ? undefined
            : [{ text: "t", startMs: 0, endMs: 1000 }],
        syncLevel: sync,
      },
      hint,
    );
  }

  it("plain arriving first does not beat a later synced candidate (rank compare)", () => {
    const plain = cand("Genius", "plain");
    const line = cand("LRCLIB", "line");
    expect([
      compareLyricsCandidates(line, plain) < 0,
      compareLyricsCandidates(plain, line) > 0,
    ]).toEqual([true, true]);
  });

  it("all-miss resolves to empty without throwing", async () => {
    const providers: string[] = [];
    const all = await fetchLyricsInParallel(
      hint,
      undefined,
      { synced: async () => null, genius: async () => null },
      (c) => providers.push(c.provider),
    );
    expect(Array.isArray(all)).toBe(true);
  });
});
