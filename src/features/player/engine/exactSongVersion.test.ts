import { describe, it, expect, vi, afterEach } from "vitest";
import type { SearchResult as Hit } from "@/shared/contracts";

const lookup = vi.hoisted(() => vi.fn());
vi.mock("@/shared/youtube", () => ({ searchRaw: lookup }));

import * as version from "./exactSongVersion";

const clearVersions = version.clearExactSongVersions;
const findExact = version.findExactSongVersion;

const KENDRICK_NAME = "Kendrick Lamar";
const KENDRICK = { name: KENDRICK_NAME, id: "UCkendrick" };
const ALBUM_ID = "NLZRYQMLDW4";
const SONG_ID = "Fb3j_yuFh1s";
const DNA = "DNA.";
const MUSIC_VIDEO = "music-video" as const;

const albumRow = {
  audioVariant: MUSIC_VIDEO,
  durationMs: 186_000,
  artistList: [KENDRICK],
  artists: KENDRICK_NAME,
  title: DNA,
  id: ALBUM_ID,
};

const song = (overrides: Partial<Hit & { type: "track" }> = {}) =>
  ({
    durationMs: 185_500,
    artists: [KENDRICK],
    title: DNA,
    id: SONG_ID,
    type: "track",
    ...overrides,
  }) as Hit;

const rejectCase = (label: string, candidate: Hit) =>
  [label, candidate] as const;

const L_TITLE = "a different title";
const L_ARTIST = "another artist with the same name";
const L_LENGTH = "a length more than 2 seconds off";
const L_ALBUM = "the album row itself";
const L_VIDEO = "a video result";

const CASES = [
  rejectCase(L_TITLE, song({ title: "DNA. (Live)" })),
  rejectCase(
    L_ARTIST,
    song({ artists: [{ id: "UCother", name: KENDRICK_NAME }] }),
  ),
  rejectCase(L_LENGTH, song({ durationMs: 189_000 })),
  rejectCase(L_ALBUM, song({ id: ALBUM_ID })),
  rejectCase(L_VIDEO, { ...song(), type: "video" } as unknown as Hit),
];

const SUITE = "findExactSongVersion";
const T_TAKES = "takes the song when title, artist and length all match";
const T_REMEMBER = "asks once per album row and remembers the answer";
const T_NO_REMEMBER = "does not remember a failed search";
const REJECTS = "rejects %s";

afterEach(() => {
  lookup.mockReset();
  clearVersions();
});

describe(SUITE, () => {
  it(T_TAKES, async () => {
    lookup.mockResolvedValue([song()]);
    await expect(findExact(albumRow, albumRow.id)).resolves.toBe(SONG_ID);
    expect(lookup).toHaveBeenCalledWith(
      "DNA. Kendrick Lamar",
      "track",
      undefined,
    );
  });

  it.each(CASES)(REJECTS, async (_label, candidate) => {
    lookup.mockResolvedValue([candidate]);
    await expect(findExact(albumRow, albumRow.id)).resolves.toBeNull();
  });

  it(T_REMEMBER, async () => {
    lookup.mockResolvedValue([song()]);
    await findExact(albumRow, albumRow.id);
    await findExact(albumRow, albumRow.id);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it(T_NO_REMEMBER, async () => {
    lookup.mockRejectedValueOnce(new Error("offline"));
    await expect(findExact(albumRow, albumRow.id)).resolves.toBeNull();
    lookup.mockResolvedValue([song()]);
    await expect(findExact(albumRow, albumRow.id)).resolves.toBe(SONG_ID);
  });
});
