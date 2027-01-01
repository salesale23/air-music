// @vitest-environment jsdom
import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { useLikedTracks, applyOptimisticLike } from "./useLikedTracks";
import { api } from "@/shared/api";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/shared/api", () => ({
  api: {
    listLikedTracks: vi.fn(),
  },
  getAuthSession: () => ({ accessToken: "test-token", user: { id: "u1" } }),
  isLocalOnlyBaseUrl: () => false,
  toContractTrack: (track: { id: string }) => track,
  toClientTrack: (track: any) => ({
    id: track.id,
    title: track.title,
    artists: track.artists || "",
    coverUrl: track.coverUrl || "",
    durationMs: track.durationMs || 0,
    playCount: track.playCount || 0,
  }),
}));

const entry = (id: string, title: string, artist: string) => ({
  track: { id, title, artists: artist },
});

const page = (...items: ReturnType<typeof entry>[]) => ({
  items,
  nextCursor: null,
});

describe("useLikedTracks", () => {
  let container: HTMLDivElement;
  let root: Root;
  const listApi = api.listLikedTracks as any;
  const flush = (action: () => void) =>
    act(async () => {
      action();
      await Promise.resolve();
    });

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

  it("does not flip isLoading to true when library:changed event is dispatched after initial load", async () => {
    listApi.mockResolvedValue(page(entry("track-1", "Song 1", "Artist 1")));

    let hookResult: ReturnType<typeof useLikedTracks> | undefined;
    function TestComponent() {
      hookResult = useLikedTracks();
      return <div>loaded: {(!hookResult.isLoading).toString()}</div>;
    }

    await flush(() => {
      root.render(<TestComponent />);
    });
    await flush(() => {});
    expect(hookResult?.isLoading).toBe(false);
    expect(hookResult?.data.tracks).toHaveLength(1);

    act(() => {
      applyOptimisticLike("track-2");
    });
    const afterLike = [hookResult?.data.tracks.length, hookResult?.isLoading];
    expect(afterLike).toEqual([2, false]);

    let finish: (value: any) => void;
    const pending = new Promise((resolve) => {
      finish = resolve;
    });
    listApi.mockImplementation(() => pending);
    await flush(() => {
      window.dispatchEvent(new Event("library:changed"));
    });
    expect(hookResult?.isLoading).toBe(false);

    await act(async () => {
      finish!(
        page(
          entry("track-1", "Song 1", "Artist 1"),
          entry("track-2", "Song 2", "Artist 2"),
        ),
      );
      await Promise.resolve();
    });

    expect([hookResult?.isLoading, hookResult?.data.tracks.length]).toEqual([
      false,
      2,
    ]);
  });
});
