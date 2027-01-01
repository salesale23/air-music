import { describe, expect, it } from "vitest";
import type { SharedAirTrack } from "@/../electron/shared-air-protocol";
import {
  MAX_PUBLISHED_UP_NEXT,
  buildSharedAirPublish,
  fromSharedAirTrack,
  sharedAirItemIdOf,
  toSharedAirTrack,
  type SharedAirQueueTrack,
} from "./sharedAirTracks";
import { sharedAirJoinErrorKey, sharedAirResultKey } from "./sharedAirMessages";

function song(
  overrides: Partial<SharedAirQueueTrack> = {},
): SharedAirQueueTrack {
  return {
    id: "track-1",
    title: "Song One",
    artists: "Artist A, Artist B",
    artistList: [
      { id: "a1", name: "Artist A" },
      { id: "a2", name: "Artist B" },
    ],
    coverUrl: "https://covers.example/one.jpg",
    durationMs: 201_400,
    playCount: 3,
    ...overrides,
  };
}

const shared: SharedAirTrack = {
  id: "track-1",
  title: "Song One",
  artists: [
    { id: "a1", name: "Artist A" },
    { id: "a2", name: "Artist B" },
  ],
  durationMs: 201_400,
  cover: { url: "https://covers.example/one.jpg", width: null, height: null },
};

describe("toSharedAirTrack", () => {
  it("only lets catalogue songs with a title travel", () => {
    expect(toSharedAirTrack(null)).toBeNull();
    expect(toSharedAirTrack(undefined)).toBeNull();
    expect(toSharedAirTrack(song({ id: "" }))).toBeNull();
    expect(toSharedAirTrack(song({ title: "   " }))).toBeNull();
    expect(toSharedAirTrack(song({ id: "local:abc123" }))).toBeNull();
  });

  it("keeps only the catalogue fields and leaves out local-only ones", () => {
    const result = toSharedAirTrack(
      song({
        playCount: 999,
        addedAt: "2026-01-01",
        genre: "Pop",
        playlistItemId: "row-7",
      }),
    );
    expect(result).toEqual(shared);
    expect(result).not.toHaveProperty("explicit");
    expect(result).not.toHaveProperty("audioVariant");
    expect(result).not.toHaveProperty("playCount");
  });

  it("splits a plain artists string into separate names", () => {
    const result = toSharedAirTrack(
      song({ artistList: undefined, artists: "Artist A, Artist B" }),
    );
    expect(result?.artists).toEqual([
      { id: null, name: "Artist A" },
      { id: null, name: "Artist B" },
    ]);
  });

  it("drops covers that are not short https links", () => {
    expect(
      toSharedAirTrack(song({ coverUrl: "http://covers.example/one.jpg" }))
        ?.cover,
    ).toBeNull();
    expect(toSharedAirTrack(song({ coverUrl: "" }))?.cover).toBeNull();
    const longUrl = `https://covers.example/${"a".repeat(1000)}`;
    expect(toSharedAirTrack(song({ coverUrl: longUrl }))?.cover).toBeNull();
  });

  it("rounds the duration and drops values that cannot be one", () => {
    expect(toSharedAirTrack(song({ durationMs: 1234.6 }))?.durationMs).toBe(
      1235,
    );
    expect(toSharedAirTrack(song({ durationMs: 0 }))?.durationMs).toBeNull();
    expect(toSharedAirTrack(song({ durationMs: -5 }))?.durationMs).toBeNull();
    expect(
      toSharedAirTrack(song({ durationMs: Number.NaN }))?.durationMs,
    ).toBeNull();
    expect(
      toSharedAirTrack(song({ durationMs: 90_000_000 }))?.durationMs,
    ).toBeNull();
  });

  it("passes explicit and the special audio variants through", () => {
    expect(toSharedAirTrack(song({ explicit: true }))?.explicit).toBe(true);
    expect(
      toSharedAirTrack(song({ audioVariant: "music-video" }))?.audioVariant,
    ).toBe("music-video");
    expect(
      toSharedAirTrack(song({ audioVariant: "premium-only" }))?.audioVariant,
    ).toBe("premium-only");
  });
});

describe("fromSharedAirTrack", () => {
  it("turns a shared song into a queue row and tags it with its item id", () => {
    const row = fromSharedAirTrack(shared, "i-1");
    expect(row).toMatchObject({
      id: "track-1",
      title: "Song One",
      artists: "Artist A, Artist B",
      artistId: "a1",
      artistList: [
        { id: "a1", name: "Artist A" },
        { id: "a2", name: "Artist B" },
      ],
      coverUrl: "https://covers.example/one.jpg",
      durationMs: 201_400,
      playCount: 0,
      sharedAirItemId: "i-1",
    });
    expect(sharedAirItemIdOf(row)).toBe("i-1");
  });

  it("leaves the row untagged when no item id is given", () => {
    const row = fromSharedAirTrack(shared);
    expect(row).not.toHaveProperty("sharedAirItemId");
    expect(sharedAirItemIdOf(row)).toBeNull();
    expect(sharedAirItemIdOf(null)).toBeNull();
    expect(sharedAirItemIdOf(undefined)).toBeNull();
    expect(sharedAirItemIdOf(song())).toBeNull();
  });

  it("fills in defaults for songs without cover, duration or artist ids", () => {
    const row = fromSharedAirTrack({
      id: "t2",
      title: "No Extras",
      artists: [{ id: null, name: "Solo" }],
      durationMs: null,
      cover: null,
    });
    expect(row.coverUrl).toBe("");
    expect(row.durationMs).toBe(0);
    expect(row.artistId).toBeUndefined();
    expect(row.artists).toBe("Solo");
  });

  it("round-trips back to the same shared song", () => {
    expect(toSharedAirTrack(fromSharedAirTrack(shared, "i-1"))).toEqual(shared);
  });
});

describe("buildSharedAirPublish", () => {
  it("publishes the current song and only the rows after it", () => {
    const current = song({ id: "now", title: "Now" });
    const next = song({ id: "next", title: "Next" });
    const publish = buildSharedAirPublish(
      {
        status: "playing",
        positionMs: 1234.6,
        queue: [song({ id: "before", title: "Before" }), current, next],
        currentIndex: 1,
        currentTrack: current,
      },
      new Set(),
    );
    expect(publish).toEqual({
      playing: true,
      positionMs: 1235,
      current: toSharedAirTrack(current),
      upNext: [{ itemId: null, track: toSharedAirTrack(next) }],
    });
  });

  it("tags a guest row only while the host still has it on record", () => {
    const owned = song({
      id: "guest-song",
      title: "Guest Song",
      sharedAirItemId: "i-owned",
    });
    const stale = song({
      id: "stale",
      title: "Stale",
      sharedAirItemId: "i-stale",
    });
    const hostSong = song({ id: "host-1", title: "Host One" });
    const publish = buildSharedAirPublish(
      {
        status: "playing",
        positionMs: 0,
        queue: [owned, hostSong, stale],
        currentIndex: -1,
        currentTrack: null,
      },
      new Set(["i-owned"]),
    );
    expect(publish.current).toBeNull();
    expect(publish.upNext).toEqual([
      { itemId: "i-owned", track: toSharedAirTrack(owned) },
      { itemId: null, track: toSharedAirTrack(hostSong) },
      { itemId: null, track: toSharedAirTrack(stale) },
    ]);
  });

  it("reports pause and idle players as not playing", () => {
    for (const status of ["paused", "idle", "loading"] as const) {
      const publish = buildSharedAirPublish(
        {
          status,
          positionMs: -10,
          queue: [],
          currentIndex: -1,
          currentTrack: null,
        },
        new Set(),
      );
      expect(publish.playing).toBe(false);
      expect(publish.positionMs).toBe(0);
    }
  });

  it("skips local files and rows that cannot travel", () => {
    const queue = [
      song({ id: "local:abc" }),
      song({ id: "untitled", title: "  " }),
      song({ id: "ok", title: "Ok" }),
    ];
    const publish = buildSharedAirPublish(
      {
        status: "playing",
        positionMs: 0,
        queue,
        currentIndex: -1,
        currentTrack: null,
      },
      new Set(),
    );
    expect(publish.upNext.map((entry) => entry.track.id)).toEqual(["ok"]);
  });

  it("stops at the most songs the host rules publish", () => {
    const queue = Array.from(
      { length: MAX_PUBLISHED_UP_NEXT + 20 },
      (_, index) => song({ id: `song-${index}`, title: `Song ${index}` }),
    );
    const publish = buildSharedAirPublish(
      {
        status: "playing",
        positionMs: 0,
        queue,
        currentIndex: -1,
        currentTrack: null,
      },
      new Set(),
    );
    expect(publish.upNext).toHaveLength(MAX_PUBLISHED_UP_NEXT);
    expect(publish.upNext[0]?.track.id).toBe("song-0");
    expect(publish.upNext.at(-1)?.track.id).toBe(
      `song-${MAX_PUBLISHED_UP_NEXT - 1}`,
    );
  });
});

describe("shared air message keys", () => {
  it("maps every known join error to its own text", () => {
    expect(sharedAirJoinErrorKey("no_account")).toBe(
      "shared_air.error_no_account",
    );
    expect(sharedAirJoinErrorKey("bad_code")).toBe("shared_air.error_bad_code");
    expect(sharedAirJoinErrorKey("bad_name")).toBe("shared_air.error_bad_name");
    expect(sharedAirJoinErrorKey("busy")).toBe("shared_air.error_busy");
    expect(sharedAirJoinErrorKey("full")).toBe("shared_air.error_full");
    expect(sharedAirJoinErrorKey("rejected")).toBe("shared_air.error_rejected");
    expect(sharedAirJoinErrorKey("timeout")).toBe("shared_air.error_timeout");
    expect(sharedAirJoinErrorKey("connect_failed")).toBe(
      "shared_air.error_connect_failed",
    );
    expect(sharedAirJoinErrorKey("cancelled")).toBe(
      "shared_air.error_cancelled",
    );
    expect(sharedAirJoinErrorKey("something_new")).toBe(
      "shared_air.error_unknown",
    );
  });

  it("maps every host refusal to its own text", () => {
    expect(sharedAirResultKey("rate_limited")).toBe(
      "shared_air.error_rate_limited",
    );
    expect(sharedAirResultKey("guest_limit")).toBe(
      "shared_air.error_guest_limit",
    );
    expect(sharedAirResultKey("queue_full")).toBe(
      "shared_air.error_queue_full",
    );
    expect(sharedAirResultKey("not_owner")).toBe("shared_air.error_not_owner");
    expect(sharedAirResultKey("not_found")).toBe("shared_air.error_not_found");
    expect(sharedAirResultKey("bad_track")).toBe("shared_air.error_bad_track");
    expect(sharedAirResultKey("timeout")).toBe("shared_air.error_timeout");
    expect(sharedAirResultKey("send_failed")).toBe(
      "shared_air.error_send_failed",
    );
    expect(sharedAirResultKey("not_joined")).toBe(
      "shared_air.error_not_joined",
    );
    expect(sharedAirResultKey("not_member")).toBe("shared_air.error_rejected");
    expect(sharedAirResultKey("busy")).toBe("shared_air.error_busy_request");
    expect(sharedAirResultKey("bad_request")).toBe("shared_air.error_unknown");
    expect(sharedAirResultKey(undefined)).toBe("shared_air.error_unknown");
  });
});
