import { describe, expect, it } from "vitest";
import type { ApiProfileModule, ProfileLayoutModule } from "@/shared/api";

type Card = Parameters<typeof isModuleEmpty>[0];
import {
  isModuleEmpty,
  isSetUp,
  layoutBody,
  layoutFromView,
  moduleFromApi,
} from "./profileModules";

const TRACK = {
  id: "abcdefghijk",
  title: "Song",
  artists: [
    { id: "a1", name: "One" },
    { id: null, name: "Two" },
  ],
  durationMs: 180_000,
  cover: { url: "https://cover/1.jpg", width: 100, height: 100 },
};

function stored(
  id: string,
  visibility: ProfileLayoutModule["visibility"] = "everyone",
): ProfileLayoutModule {
  return { id, type: "top_tracks", visibility, settings: {} };
}

function readyCard(
  id: string,
  type: string,
  data: Record<string, unknown>,
): ApiProfileModule {
  return { id, type, state: "ready", data } as unknown as ApiProfileModule;
}

function squareCover(url: string, size = 100) {
  return { url, width: size, height: size };
}

function coverCard(id: string) {
  return { id };
}

describe("moduleFromApi", () => {
  it("keeps the artist id of a top artist so its photo and page can load", () => {
    const module = readyCard("top_artists", "top_artists", {
      range: "month",
      items: [
        {
          artist: { id: "UCartist1", name: "madk1d" },
          plays: 12,
          cover: squareCover("https://cover/song.jpg"),
        },
      ],
    });
    expect(moduleFromApi(module)).toEqual({
      id: "top_artists",
      kind: "top-artists",
      range: "month",
      artists: [
        {
          id: "UCartist1",
          name: "madk1d",
          imageUrl: "https://cover/song.jpg",
        },
      ],
    });
  });

  it("maps a ready card to its desktop module, keeping the api id", () => {
    const module = readyCard("top_tracks", "top_tracks", {
      range: "month",
      listenedMs: 60_000,
      items: [{ track: TRACK, plays: 3 }],
    });
    expect(moduleFromApi(module)).toEqual({
      id: "top_tracks",
      kind: "top-tracks",
      listenedMs: 60_000,
      range: "month",
      tracks: [
        {
          title: "Song",
          artist: "One, Two",
          coverUrl: "https://cover/1.jpg",
          playable: {
            id: "abcdefghijk",
            title: "Song",
            artists: "One, Two",
            artistList: [
              { id: "a1", name: "One" },
              { id: "", name: "Two" },
            ],
            artistId: "a1",
            coverUrl: "https://cover/1.jpg",
            durationMs: 180_000,
            playCount: 0,
            explicit: undefined,
            album: undefined,
          },
        },
      ],
    });
  });

  it("maps a recent_tracks module with playable track data", () => {
    const playedAt = "2026-11-19T18:00:00.000Z";
    const module = readyCard("recent_tracks", "recent_tracks", {
      items: [{ track: TRACK, playedAt }],
    });
    const mapped = moduleFromApi(module);
    expect(mapped).toMatchObject({
      id: "recent_tracks",
      kind: "recent",
      tracks: [
        {
          title: "Song",
          artist: "One, Two",
          coverUrl: "https://cover/1.jpg",
          playedAt: Date.parse(playedAt),
          playable: {
            id: "abcdefghijk",
            title: "Song",
          },
        },
      ],
    });
  });

  it("maps a saved_albums module with album id, cover and author", () => {
    const module = readyCard("saved_albums-1", "saved_albums", {
      total: 5,
      items: [
        {
          id: "album-abc",
          album: {
            title: "Test Album",
            author: "Artist A",
            cover: squareCover("https://cover/a.jpg", 300),
          },
        },
      ],
    });
    expect(moduleFromApi(module)).toEqual({
      id: "saved_albums-1",
      kind: "saved-albums",
      total: 5,
      albums: [
        {
          id: "album-abc",
          title: "Test Album",
          artist: "Artist A",
          coverUrl: "https://cover/a.jpg",
        },
      ],
    });
  });

  it("turns empty and unavailable cards into placeholders", () => {
    const card = { id: "saved", type: "saved", state: "empty" };
    expect(moduleFromApi(card as ApiProfileModule)).toEqual({
      id: "saved",
      kind: "placeholder",
      type: "saved",
      state: "empty",
    });
  });

  it("handles legacy shelf module type for backward compatibility", () => {
    const legacy = {
      id: "shelf-1",
      type: "shelf",
      state: "ready",
      data: {
        total: 1,
        items: [
          {
            id: "album-1",
            album: {
              title: "Legacy Album",
              author: "Legacy Artist",
              cover: squareCover("https://cover/leg.jpg"),
            },
          },
        ],
      },
    };
    expect(moduleFromApi(legacy as ApiProfileModule)).toEqual({
      id: "shelf-1",
      kind: "saved-albums",
      total: 1,
      albums: [
        {
          id: "album-1",
          title: "Legacy Album",
          artist: "Legacy Artist",
          coverUrl: "https://cover/leg.jpg",
        },
      ],
    });
  });
});

describe("layout", () => {
  it("reads the view's columns, then its hidden section", () => {
    const columns = [[coverCard("a"), coverCard("b")], [coverCard("c")]];
    expect(
      layoutFromView({
        columns,
        hidden: [[coverCard("d")], []],
      }),
    ).toEqual([["a", "b"], ["c"], ["d"], []]);
    // a visitor gets no hidden section
    expect(layoutFromView({ columns: [[coverCard("a")], []] })).toEqual([
      ["a"],
      [],
      [],
      [],
    ]);
  });

  it("sends settings for the modules they name, each module once", () => {
    const body = layoutBody(
      [["a", "b", "a"], [], [], []],
      {
        columns: [[stored("a"), stored("b")], []],
        hidden: [[], []],
      },
      3,
      new Map([["a", { range: "all" }]]),
    );
    expect(body).toEqual({
      revision: 3,
      columns: [
        [
          { id: "a", type: "top_tracks", settings: { range: "all" } },
          { id: "b", type: "top_tracks" },
        ],
        [],
      ],
      hidden: [[], []],
    });
  });

  it("sends the columns as they are and keeps a stored module they do not hold", () => {
    const body = layoutBody(
      [["c", "a"], ["b"], ["d"], []],
      {
        columns: [[stored("a"), stored("b", "friends")], []],
        hidden: [[stored("c"), stored("d")], [stored("kept")]],
      },
      7,
    );
    const entry = (id: string) => ({ id, type: "top_tracks" });
    expect(body).toEqual({
      revision: 7,
      columns: [[entry("c"), entry("a")], [entry("b")]],
      // "kept" is not in the columns: it stays where it was instead of being removed
      hidden: [[entry("d")], [entry("kept")]],
    });
  });
});

describe("isSetUp", () => {
  it("needs at least 1 playlist for the pins, 1 album for saved albums, nothing for the rest", () => {
    expect(isSetUp("pinned_playlists", { playlistIds: [] })).toBe(false);
    const pinCounts = [
      ["p"],
      ["p1", "p2"],
      ["p1", "p2", "p3"],
      ["p1", "p2", "p3", "p4"],
    ];
    for (const playlistIds of pinCounts) {
      expect(isSetUp("pinned_playlists", { playlistIds })).toBe(true);
    }
    expect(isSetUp("saved", { albumIds: [] })).toBe(false);
    expect(isSetUp("saved", {})).toBe(false);
    expect(isSetUp("saved", { albumIds: ["a1"] })).toBe(true);
    expect(isSetUp("saved_albums", { albumIds: ["a1"] })).toBe(true);
    expect(isSetUp("top_tracks", {})).toBe(true);
  });
});

describe("isModuleEmpty", () => {
  it("treats null, undefined and placeholders as empty", () => {
    const empty: Card[] = [null, undefined];
    for (const candidate of empty) {
      expect(isModuleEmpty(candidate)).toBe(true);
    }
    expect(
      isModuleEmpty({
        id: "saved_albums",
        kind: "placeholder",
        type: "saved_albums",
        state: "empty",
      }),
    ).toBe(true);
    expect(
      isModuleEmpty({
        id: "top_tracks",
        kind: "placeholder",
        type: "top_tracks",
        state: "unavailable",
      }),
    ).toBe(true);
  });

  it("checks item arrays of modules", () => {
    const tracks: Card[] = [
      {
        id: "top_tracks",
        kind: "top-tracks",
        tracks: [],
        listenedMs: 0,
      },
      {
        id: "top_tracks",
        kind: "top-tracks",
        tracks: [{ title: "T", artist: "A" }],
        listenedMs: 100,
      },
    ];
    expect(isModuleEmpty(tracks[0])).toBe(true);
    expect(isModuleEmpty(tracks[1])).toBe(false);

    const pins: Card[] = [
      { id: "pinned", kind: "pinned-playlists", playlists: [] },
      {
        id: "pinned",
        kind: "pinned-playlists",
        playlists: [
          { title: "P1", coverUrl: "", trackCount: 1, durationMs: 100 },
          { title: "P2", coverUrl: "", trackCount: 2, durationMs: 200 },
        ],
      },
    ];
    expect(isModuleEmpty(pins[0])).toBe(true);
    expect(isModuleEmpty(pins[1])).toBe(false);

    const shelves: Card[] = [
      {
        id: "saved_albums",
        kind: "saved-albums",
        albums: [],
        total: 0,
      },
      {
        id: "saved_albums",
        kind: "saved-albums",
        albums: [{ title: "A", artist: "Art", coverUrl: "" }],
        total: 1,
      },
    ];
    expect(isModuleEmpty(shelves[0])).toBe(true);
    expect(isModuleEmpty(shelves[1])).toBe(false);
  });
});
