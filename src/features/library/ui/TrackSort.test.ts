import { it, expect, describe } from "vitest";
import * as trackSort from "./TrackSort";

const { sortOptionsFor: optionsFor, sortTracks: sortBy } = trackSort;

const OLD = "old";
const NEWEST = "newest";
const MIDDLE = "middle";
const A = "a";
const B = "b";
const DATED = "dated";
const ALBUM_TRACK = "album track";
const PLAYLIST_TRACK = "playlist track";
const ADDED = "added";
const T_OLD = "2026-01-01T00:00:00Z";
const T_NEWEST = "2026-10-20T00:00:00Z";
const T_MIDDLE = "2026-05-01T00:00:00Z";
const T_DATED = "2026-03-01T00:00:00Z";
const SUITE = "sort by date added";
const T_FIRST = "puts the most recently added tracks first";
const T_UNDATED =
  "keeps tracks without a date at the end in their original order";
const T_OPTIONS = "only offers the option when the list has dates";

const song = (title: string, addedAt?: string) => ({
  title,
  durationMs: 0,
  playCount: 0,
  addedAt,
});

describe(SUITE, () => {
  it(T_FIRST, () => {
    const list = [
      song(OLD, T_OLD),
      song(NEWEST, T_NEWEST),
      song(MIDDLE, T_MIDDLE),
    ];
    expect(sortBy(list, ADDED).map((t) => t.title)).toEqual([
      NEWEST,
      MIDDLE,
      OLD,
    ]);
  });

  it(T_UNDATED, () => {
    const list = [song(A), song(DATED, T_DATED), song(B)];
    expect(sortBy(list, ADDED).map((t) => t.title)).toEqual([DATED, A, B]);
  });

  it(T_OPTIONS, () => {
    expect(optionsFor([song(ALBUM_TRACK)])).not.toContain(ADDED);
    expect(optionsFor([song(PLAYLIST_TRACK, T_DATED)])).toContain(ADDED);
  });
});
