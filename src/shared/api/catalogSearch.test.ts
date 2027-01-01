import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SearchResult } from "@/shared/contracts";

const scHits = vi.hoisted(() => ({ current: [] as never[] }));
const spotifyHits = vi.hoisted(() => ({ current: [] as never[] }));

vi.mock("@/shared/media/soundcloud", () => ({
  searchSoundCloudTracks: vi.fn(async () => scHits.current),
}));
vi.mock("@/shared/media/spotify/spotifySearch", () => ({
  searchSpotifyTracks: vi.fn(async () => spotifyHits.current),
  mergeSpotifyTracks: (_q: string, primary: SearchResult[]) => primary,
}));

import { searchCatalogStreamed, YOUTUBE_SEARCH_TIMEOUT_MS } from "./catalogSearch";

type TrackResult = Extract<SearchResult, { type: "track" }>;

function ytHit(id: string, title: string, artist: string): TrackResult {
  return {
    type: "track",
    id,
    title,
    artists: [{ id: `${id}-artist`, name: artist }],
    durationMs: 200_000,
  };
}

function scHit(id: string, title: string, uploader: string) {
  return {
    track: ytHit(id, title, uploader),
    uploader,
    plays: 0,
  };
}

beforeEach(() => {
  scHits.current = [] as never[];
  spotifyHits.current = [] as never[];
});

describe("searchCatalogStreamed", () => {
  it("emits SoundCloud hits before a stuck YouTube search resolves", async () => {
    scHits.current = [scHit("sc:1", "Midnight Glass", "nuvole")] as never[];
    let resolveYt: (v: { items: SearchResult[] }) => void = () => {};
    const primary = () =>
      new Promise<{ items: SearchResult[] }>((res) => {
        resolveYt = res;
      });
    const partials: string[][] = [];
    const done = searchCatalogStreamed("midnight glass", "track", primary, (items) => {
      partials.push(items.map((i) => i.id));
    });
    // let the fast sources settle while YT is still pending
    await new Promise((r) => setTimeout(r, 50));
    expect(partials.some((ids) => ids.includes("sc:1"))).toBe(true);
    resolveYt({ items: [ytHit("yt1", "Midnight Glass", "nuvole")] });
    const res = await done;
    expect(res.items.map((i) => i.id)).toEqual(["yt1"]);
  });

  it("resolves with SoundCloud-only results when YouTube fails", async () => {
    scHits.current = [scHit("sc:2", "Midnight Glass", "nuvole")] as never[];
    const res = await searchCatalogStreamed("midnight glass", "track", () => Promise.reject(new Error("403")));
    expect(res.items.map((i) => i.id)).toEqual(["sc:2"]);
  });

  it("rejects when every source fails", async () => {
    await expect(
      searchCatalogStreamed("midnight glass", "track", () => Promise.reject(new Error("403"))),
    ).rejects.toThrow("403");
  });

  it("stops waiting for a stuck YouTube search and keeps the SoundCloud results", async () => {
    vi.useFakeTimers();
    try {
      scHits.current = [scHit("sc:4", "Midnight Glass", "nuvole")] as never[];
      let aborted = false;
      const primary = (signal: AbortSignal) => {
        signal.addEventListener("abort", () => {
          aborted = true;
        });
        return new Promise<{ items: SearchResult[] }>(() => {});
      };
      const pending = searchCatalogStreamed("midnight glass", "track", primary);
      const outcome = pending.then((res) => res.items.map((i) => i.id));
      await vi.advanceTimersByTimeAsync(YOUTUBE_SEARCH_TIMEOUT_MS);
      expect(await outcome).toEqual(["sc:4"]);
      expect(aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("times out a stuck non-track search instead of hanging", async () => {
    vi.useFakeTimers();
    try {
      const primary = (signal: AbortSignal) =>
        new Promise<{ items: SearchResult[] }>((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        });
      const pending = searchCatalogStreamed("midnight glass", "artist", primary);
      const outcome = pending.then(
        () => null,
        (error: Error) => error.message,
      );
      await vi.advanceTimersByTimeAsync(YOUTUBE_SEARCH_TIMEOUT_MS);
      expect(await outcome).toBe(`YouTube Music search timed out after ${YOUTUBE_SEARCH_TIMEOUT_MS} ms`);
    } finally {
      vi.useRealTimers();
    }
  });
});