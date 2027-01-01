import { it, expect, describe } from "vitest";
import * as cover from "./playlistCover";

const {
  normalizeImportedCoverUrl: normalize,
  resolveImportedPlaylistCover: resolveCover,
  withImportedPlaylistCover: withCover,
} = cover;

const PL_COVER = "https://img/pl.jpg";
const TRACK_COVER = "https://img/t.jpg";
const TEMPLATE = "https://x/{w}x{h}.jpg";
const SIZED = "https://x/400x400.jpg";
const DATA_URL = "data:image/png;base64,xx";
const SOURCE = "deezer";
const SOURCE_URL = "u";
const TITLE = "T";
const TRACK_ID = "1";
const TRACK_TITLE = "a";
const ARTIST = "b";
const SUITE = "imported playlist cover mapping";
const T_PREFER = "prefers the source playlist cover over track covers";
const T_FALLBACK = "falls back to the first track cover";
const T_NORMALIZE = "normalizes apple template URLs and rejects non-http";
const T_WITH =
  "applies fallback cover without mutating missing-cover playlists";

type PlaylistInput = Parameters<typeof withCover>[0];

describe(SUITE, () => {
  it(T_PREFER, () => {
    const input = {
      coverUrl: PL_COVER,
      tracks: [{ coverUrl: TRACK_COVER } as never],
    };
    expect(resolveCover(input)).toBe(PL_COVER);
  });
  it(T_FALLBACK, () => {
    const input = {
      tracks: [
        { coverUrl: undefined } as never,
        { coverUrl: TRACK_COVER } as never,
      ],
    };
    expect(resolveCover(input)).toBe(TRACK_COVER);
  });
  it(T_NORMALIZE, () => {
    expect(normalize(TEMPLATE)).toBe(SIZED);
    expect(normalize(DATA_URL)).toBeUndefined();
    expect(normalize(undefined)).toBeUndefined();
  });
  it(T_WITH, () => {
    const p: PlaylistInput = {
      source: SOURCE,
      sourceUrl: SOURCE_URL,
      title: TITLE,
      tracks: [
        {
          sourceId: TRACK_ID,
          title: TRACK_TITLE,
          artists: [ARTIST],
          coverUrl: TRACK_COVER,
        },
      ],
    };
    expect(withCover(p).coverUrl).toBe(TRACK_COVER);
  });
});
