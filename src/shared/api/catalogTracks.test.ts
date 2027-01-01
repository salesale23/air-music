import { describe, it, expect, afterEach, vi } from "vitest";
import type { Track as Item } from "@/shared/contracts";

const fetchTracks = vi.hoisted(() => vi.fn());
vi.mock("./clientCatalog", () => {
  const clientCatalog = { getTracks: fetchTracks };
  return { clientCatalog };
});

import { withCatalogTracks as withTracks } from "./catalogTracks";

const REAL_TITLE = "real title";
const REAL_ARTIST = "real artist";
const SC_USER = "sc_user_9";
const COVER = "https://i1.sndcdn.com/a.jpg";
const MUSIC_VIDEO = "music-video" as const;
const FIVE_SECONDS = 5000;

const apiTrack = (id: string, extra: Partial<Item> = {}): Item => ({
  durationMs: 1000,
  artists: [{ name: "api artist", id: null }],
  title: `api ${id}`,
  id,
  ...extra,
});

const SUITE = "withCatalogTracks";
const T_MERGE =
  "takes what a track is from the catalogs, in the api's order, keeping what only the api knows";
const T_FALLBACK =
  "plays with what the api sent when the catalogs fail or are too slow";

afterEach(() => {
  fetchTracks.mockReset();
  vi.useRealTimers();
});

describe(SUITE, () => {
  it(T_MERGE, async () => {
    fetchTracks.mockResolvedValue(
      new Map<string, Item>([
        [
          "sc:1",
          {
            id: "sc:1",
            title: REAL_TITLE,
            artists: [{ id: SC_USER, name: REAL_ARTIST }],
            durationMs: 0,
            cover: { url: COVER, width: 500, height: 500 },
          },
        ],
      ]),
    );

    const ids = ["yt1", "sc:1"];
    const items = await withTracks([
      apiTrack("yt1"),
      apiTrack("sc:1", { audioVariant: MUSIC_VIDEO }),
    ]);

    expect(fetchTracks).toHaveBeenCalledWith(ids);
    expect(items[0]).toEqual(apiTrack("yt1"));
    expect(items[1]).toEqual({
      id: "sc:1",
      title: REAL_TITLE,
      artists: [{ id: SC_USER, name: REAL_ARTIST }],
      durationMs: 1000,
      audioVariant: MUSIC_VIDEO,
      cover: { url: COVER, width: 500, height: 500 },
    });
  });

  it(T_FALLBACK, async () => {
    fetchTracks.mockRejectedValueOnce(new Error("down"));
    await expect(withTracks([apiTrack("a")])).resolves.toEqual([apiTrack("a")]);

    vi.useFakeTimers();
    fetchTracks.mockReturnValueOnce(new Promise(() => {}));
    const pending = withTracks([apiTrack("b")]);
    await vi.advanceTimersByTimeAsync(FIVE_SECONDS);
    await expect(pending).resolves.toEqual([apiTrack("b")]);
  });
});
