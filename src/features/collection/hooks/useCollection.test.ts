import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getDailyMixes: vi.fn(),
  getPlaylist: vi.fn(),
  getAlbum: vi.fn(),
  fetchWithSwr: vi.fn(),
  cached: vi.fn(),
  useCachedQuery: vi.fn(),
  getDailyMixArtists: vi.fn(),
}));

vi.mock("@/shared/api", () => ({
  api: {
    getDailyMixes: mocks.getDailyMixes,
    getPlaylist: mocks.getPlaylist,
    getAlbum: mocks.getAlbum,
  },
  mediaUrl: (raw: string) => `https://media.test/${raw}`,
  toClientTrack: (raw: Record<string, unknown>) => ({ ...raw }),
}));
vi.mock("@/shared/youtube", () => ({
  YOUTUBE_THUMBNAIL_HOST: "i.ytimg.com",
}));
vi.mock("@/features/home/hooks/useDailyMixes", () => ({
  getDailyMixArtists: mocks.getDailyMixArtists,
}));
vi.mock("@/shared/cache/queryCache", () => ({
  queryCache: {
    fetchWithSwr: mocks.fetchWithSwr,
    get: mocks.cached,
  },
}));
vi.mock("@/shared/cache/useCachedQuery", () => ({
  useCachedQuery: mocks.useCachedQuery,
}));

import {
  fetchCollection,
  prefetchCollection,
  useCollection,
} from "./useCollection";

const STALE_MS = 5 * 60 * 1000;
const YT_COVER = "https://i.ytimg.com/vi/abc/hq.jpg";
const OWN_COVER = "https://cdn.test/own.jpg";
const ALBUM_COVER = "https://media.test/cover.jpg";

function rawTrack(overrides: Record<string, unknown> = {}) {
  return {
    id: "t1",
    title: "Track",
    artists: "Artist",
    coverUrl: "",
    durationMs: 1000,
    playCount: 0,
    ...overrides,
  };
}

function albumResponse(overrides: Record<string, unknown> = {}) {
  return {
    type: "album",
    title: "The Record",
    year: 2024,
    cover: { url: "cover.jpg" },
    artists: [{ id: "ar1", name: "Artist" }],
    tracks: [rawTrack()],
    ...overrides,
  };
}

describe("collection loading", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchWithSwr.mockImplementation(
      (key: string, load: () => Promise<unknown>) =>
        load().then((data) => ({ data })),
    );
    mocks.getDailyMixArtists.mockImplementation((cluster: string[]) =>
      cluster.slice(0, 4),
    );
  });

  it("builds a daily mix page from the mixes endpoint", async () => {
    mocks.getDailyMixes.mockResolvedValue({
      items: [
        {
          id: "daily-mix-1",
          title: "Evening Mix",
          clusterArtists: ["A", "B", "C", "D", "E"],
          tracks: [
            rawTrack({ id: "t1" }),
            rawTrack({ id: "t2", coverUrl: "https://img.test/2.jpg" }),
          ],
        },
      ],
    });

    const page = await fetchCollection("playlist", "daily-mix-1");

    expect(page).toMatchObject({
      type: "playlist",
      title: "Evening Mix",
      author: "A, B, C, D",
      coverUrl: "https://img.test/2.jpg",
      isDailyMix: true,
    });
    expect(page.tracks.map((track) => track.id)).toEqual(["t1", "t2"]);
    expect(mocks.getDailyMixArtists).toHaveBeenCalledWith(
      ["A", "B", "C", "D", "E"],
      expect.any(Array),
      4,
    );
    expect(mocks.getPlaylist).not.toHaveBeenCalled();
    expect(mocks.fetchWithSwr.mock.calls[0][0]).toBe(
      "collection:playlist:daily-mix-1",
    );
    expect(mocks.fetchWithSwr.mock.calls[0][2]).toEqual({
      staleTimeMs: STALE_MS,
    });
  });

  it("falls back to the playlist endpoint when the mix is gone", async () => {
    mocks.getDailyMixes.mockResolvedValue({ items: [] });
    mocks.getPlaylist.mockResolvedValue({
      type: "playlist",
      title: "Curated",
      author: "Curator",
      description: "Liner notes",
      year: 2020,
      cover: { url: "list.jpg" },
      tracks: [rawTrack()],
    });

    const page = await fetchCollection("playlist", "daily-mix-404");

    expect(mocks.getPlaylist).toHaveBeenCalledWith("daily-mix-404");
    expect(page).toEqual({
      type: "playlist",
      title: "Curated",
      author: "Curator",
      description: "Liner notes",
      year: 2020,
      coverUrl: "https://media.test/list.jpg",
      tracks: [rawTrack()],
    });
    expect(page.artists).toBeUndefined();
  });

  it("skips the mixes endpoint for ordinary playlists", async () => {
    mocks.getPlaylist.mockResolvedValue({
      type: "playlist",
      title: "Plain",
      author: "Someone",
      description: "",
      year: 2021,
      cover: null,
      tracks: [],
    });

    const page = await fetchCollection("playlist", "pl-7");

    expect(mocks.getDailyMixes).not.toHaveBeenCalled();
    expect(page.coverUrl).toBe("");
    expect(page.type).toBe("playlist");
  });

  it("fills album details and covers on album tracks only when needed", async () => {
    mocks.getAlbum.mockResolvedValue(
      albumResponse({
        tracks: [
          rawTrack({ id: "empty" }),
          rawTrack({
            id: "yt-cover",
            album: { id: "own", title: "Own Album" },
            coverUrl: YT_COVER,
          }),
          rawTrack({
            id: "kept",
            album: { id: "own", title: "Own Album" },
            coverUrl: OWN_COVER,
          }),
          rawTrack({ id: "own-cover", coverUrl: OWN_COVER }),
        ],
      }),
    );

    const page = await fetchCollection("album", "alb%2F1");

    expect(mocks.getDailyMixes).not.toHaveBeenCalled();
    expect(mocks.getAlbum).toHaveBeenCalledWith("alb%2F1");
    expect(page).toMatchObject({
      type: "album",
      title: "The Record",
      year: 2024,
      coverUrl: ALBUM_COVER,
      artists: [{ id: "ar1", name: "Artist" }],
    });
    expect(page.author).toBeUndefined();
    expect(page.tracks.find((track) => track.id === "empty")).toMatchObject({
      album: { id: "alb/1", title: "The Record" },
      coverUrl: ALBUM_COVER,
    });
    expect(page.tracks.find((track) => track.id === "yt-cover")).toMatchObject({
      album: { id: "own", title: "Own Album" },
      coverUrl: ALBUM_COVER,
    });
    expect(page.tracks.find((track) => track.id === "kept")).toMatchObject({
      album: { id: "own", title: "Own Album" },
      coverUrl: OWN_COVER,
    });
    expect(page.tracks.find((track) => track.id === "own-cover")).toMatchObject(
      {
        album: { id: "alb/1", title: "The Record" },
        coverUrl: OWN_COVER,
      },
    );
  });

  it("leaves track covers alone when the album has no artwork", async () => {
    mocks.getAlbum.mockResolvedValue(
      albumResponse({ cover: null, tracks: [rawTrack({ id: "bare" })] }),
    );

    const page = await fetchCollection("album", "alb-2");

    expect(page.coverUrl).toBe("");
    expect(page.tracks[0]).toMatchObject({
      id: "bare",
      coverUrl: "",
      album: { id: "alb-2", title: "The Record" },
    });
  });
});

describe("collection prefetching", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchWithSwr.mockImplementation(
      (key: string, load: () => Promise<unknown>) =>
        load().then((data) => ({ data })),
    );
    mocks.getPlaylist.mockResolvedValue({
      type: "playlist",
      title: "Warm",
      author: "",
      description: "",
      cover: null,
      tracks: [],
    });
  });

  it("does nothing when the collection is already cached", () => {
    mocks.cached.mockReturnValue({ title: "cached" });

    prefetchCollection("playlist", "pl-1");

    expect(mocks.fetchWithSwr).not.toHaveBeenCalled();
    expect(mocks.getPlaylist).not.toHaveBeenCalled();
  });

  it("fetches an uncached collection and swallows failures", async () => {
    mocks.cached.mockReturnValue(undefined);
    mocks.getPlaylist.mockRejectedValueOnce(new Error("offline"));

    expect(() => prefetchCollection("playlist", "pl-2")).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();

    expect(mocks.fetchWithSwr).toHaveBeenCalledTimes(1);
    expect(mocks.fetchWithSwr.mock.calls[0][0]).toBe(
      "collection:playlist:pl-2",
    );
  });
});

describe("useCollection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAlbum.mockResolvedValue(albumResponse());
  });

  it("passes a namespaced cache key and stale window to the cached query", async () => {
    useCollection("album", "alb-9");

    expect(mocks.useCachedQuery).toHaveBeenCalledTimes(1);
    const [key, load, staleMs] = mocks.useCachedQuery.mock.calls[0];
    expect(key).toBe("collection:album:alb-9");
    expect(staleMs).toBe(STALE_MS);
    await load();
    expect(mocks.getAlbum).toHaveBeenCalledWith("alb-9");
  });

  it("uses a null cache key until both type and id are known", () => {
    useCollection("playlist", null);
    useCollection(null, "alb-9");

    expect(mocks.useCachedQuery.mock.calls[0][0]).toBeNull();
    expect(mocks.useCachedQuery.mock.calls[1][0]).toBeNull();
  });
});
