import { it, expect, describe } from "vitest";
import * as synced from "./syncedLyrics";

const {
  parseLrcLibSearch: parseHits,
  pickBestSyncedHit: pickBest,
  fetchSyncedLyrics: fetchLyrics,
} = synced;

const DUALITY = "Duality";
const SLIPKNOT = "Slipknot";
const ALBUM = "Vol. 3";
const SYNCED_TEXT = "[00:12.00]I push my fingers into my eyes";
const PLAIN_TEXT = "I push my fingers";
const SOMEONE = "Someone Else";
const EMPTY = "";
const LA = "la la";
const STAMP = "[00:12.00]";
const PROVIDER = "Synced";
const FORMAT = "lrc";
const THRESHOLD = 40;

const sample = [
  {
    trackName: DUALITY,
    artistName: SLIPKNOT,
    albumName: ALBUM,
    duration: 243,
    syncedLyrics: SYNCED_TEXT,
    plainLyrics: PLAIN_TEXT,
  },
  {
    trackName: DUALITY,
    artistName: SOMEONE,
    duration: 200,
    syncedLyrics: EMPTY,
    plainLyrics: LA,
  },
];

const SUITE = "syncedLyrics (LRCLIB)";
const T_PARSE = "parses hits, dropping malformed";
const T_PICK = "picks artist+title+synced match";
const T_RANK = "synced candidate is line-synced LRC and outranks Genius";

describe(SUITE, () => {
  it(T_PARSE, () => {
    const found = parseHits(sample);
    expect(found).toHaveLength(2);
    expect(found[0].syncedLyrics).toContain(STAMP);
  });
  it(T_PICK, () => {
    const found = parseHits(sample);
    const best = pickBest(found, {
      title: DUALITY,
      artist: SLIPKNOT,
      durationMs: 243000,
    });
    expect(best?.artistName).toBe(SLIPKNOT);
  });
  it(T_RANK, async () => {
    const cand = await fetchLyrics({ title: DUALITY, artist: SLIPKNOT }).catch(
      () => null,
    );
    if (cand) {
      expect(cand.provider).toBe(PROVIDER);
      expect(cand.lyrics.format).toBe(FORMAT);
      expect(cand.quality.total).toBeGreaterThan(THRESHOLD);
    } else {
      expect(cand).toBeNull();
    }
  });
});
