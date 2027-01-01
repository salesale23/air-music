import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { useRecentlyPlayed } from "./useRecentlyPlayed";
import { api } from "@/shared/api";

vi.mock("@/shared/api", () => ({
  api: {
    getHistory: vi.fn(),
  },
  getAuthSession: () => null,
  toClientTrack: (track: any) => ({
    id: track.id,
    title: track.title,
    artists: track.artists || "",
    coverUrl: track.coverUrl || "",
    durationMs: track.durationMs || 0,
    playCount: track.playCount || 0,
    album: track.album,
  }),
}));

const abbeyRoad = (eventId: string, trackId: string, title: string) => ({
  id: eventId,
  track: {
    id: trackId,
    title,
    artists: "The Beatles",
    coverUrl: "https://example.com/abbey-road.jpg",
    album: { id: "album-abbey", title: "Abbey Road" },
  },
  context: { type: "album", id: "album-abbey" },
});

describe("useRecentlyPlayed", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.clearAllMocks();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    document.body.removeChild(container);
  });

  it("collapses consecutive and non-consecutive tracks from the same album into a single album item", async () => {
    const events = [
      abbeyRoad("event-1", "track-3", "Track Three"),
      abbeyRoad("event-2", "track-2", "Track Two"),
      abbeyRoad("event-3", "track-1", "Track One"),
      {
        id: "event-4",
        track: {
          id: "standalone-track",
          title: "Standalone Single",
          artists: "Solo Artist",
          coverUrl: "https://example.com/single.jpg",
        },
        context: { type: "search" },
      },
    ];
    (api.getHistory as any).mockResolvedValue({
      items: events,
      nextCursor: null,
    });

    let hookResult: ReturnType<typeof useRecentlyPlayed> | undefined;
    function TestComponent() {
      hookResult = useRecentlyPlayed(15);
      return <div>loaded: {(!hookResult.isLoading).toString()}</div>;
    }

    await act(async () => {
      root.render(<TestComponent />);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(hookResult?.isLoading).toBe(false);

    expect(hookResult?.data).toEqual([
      {
        type: "album",
        item: {
          id: "album-abbey",
          title: "Abbey Road",
          artist: "The Beatles",
          coverUrl: "https://example.com/abbey-road.jpg",
          totalTracks: 0,
          albumType: "album",
        },
        playCount: 1,
      },
      {
        type: "track",
        item: expect.objectContaining({
          id: "standalone-track",
          title: "Standalone Single",
        }),
        playCount: 1,
      },
    ]);
  });
});
