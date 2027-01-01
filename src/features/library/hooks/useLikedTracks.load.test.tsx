// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, Root } from "react-dom/client";
import { act } from "react";
import { useLikedTracks, reloadLikedTracks } from "./useLikedTracks";
import { api } from "@/shared/api";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const session = vi.hoisted(() => ({ userId: "u1" }));

vi.mock("@/shared/api", () => ({
  api: {
    listLikedTracks: vi.fn(),
  },
  getAuthSession: () => ({
    accessToken: "test-token",
    user: { id: session.userId },
  }),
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

const likesKey = (owner: string) => "air_local_likes_v1:" + owner;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function page(ids: string[], nextCursor: string | null = null) {
  return {
    items: ids.map((id) => ({
      track: { id, title: "Song " + id, artists: "Artist " + id },
      likedAt: "2026-01-01T00:00:00.000Z",
    })),
    nextCursor,
  };
}

const listLikedTracks = api.listLikedTracks as unknown as ReturnType<typeof vi.fn>;

describe("useLikedTracks loading", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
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

  function mount(owner: string) {
    session.userId = owner;
    const box: { view?: ReturnType<typeof useLikedTracks> } = {};
    function Test() {
      box.view = useLikedTracks();
      return null;
    }
    act(() => {
      root.render(<Test />);
    });
    return box;
  }

  it("shows each page as it arrives on a cold open and persists once complete", async () => {
    const first = deferred<ReturnType<typeof page>>();
    const second = deferred<ReturnType<typeof page>>();
    listLikedTracks.mockImplementation((_limit: number, cursor?: string) =>
      cursor ? second.promise : first.promise,
    );

    const box = mount("cold-stream");
    expect(box.view?.isLoading).toBe(true);
    expect(listLikedTracks).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.resolve(page(["a", "b"], "cur-2"));
      await Promise.resolve();
    });
    expect(box.view?.isLoading).toBe(false);
    expect(box.view?.error).toBe(false);
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["a", "b"]);
    expect(listLikedTracks).toHaveBeenLastCalledWith(100, "cur-2");
    expect(localStorage.getItem(likesKey("cold-stream"))).toBeNull();

    await act(async () => {
      second.resolve(page(["c"], null));
      await Promise.resolve();
    });
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(
      JSON.parse(localStorage.getItem(likesKey("cold-stream"))!).map(
        (t: any) => t.id,
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("shows cached likes immediately and swaps only when the refresh completes", async () => {
    localStorage.setItem(
      likesKey("warm"),
      JSON.stringify([{ id: "local-1", title: "Local song", artists: "Me" }]),
    );
    const first = deferred<ReturnType<typeof page>>();
    const second = deferred<ReturnType<typeof page>>();
    listLikedTracks.mockImplementation((_limit: number, cursor?: string) =>
      cursor ? second.promise : first.promise,
    );

    const box = mount("warm");
    expect(box.view?.isLoading).toBe(false);
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["local-1"]);

    await act(async () => {
      first.resolve(page(["s1"], "cur-2"));
      await Promise.resolve();
    });
    expect(box.view?.isLoading).toBe(false);
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["local-1"]);

    await act(async () => {
      second.resolve(page(["s2"], null));
      await Promise.resolve();
    });
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["s1", "s2"]);
    expect(
      JSON.parse(localStorage.getItem(likesKey("warm"))!).map(
        (t: any) => t.id,
      ),
    ).toEqual(["s1", "s2"]);
  });

  it("shows the error state when nothing could be loaded and lets Retry recover", async () => {
    listLikedTracks.mockRejectedValueOnce(new Error("network down"));

    const box = mount("cold-error");
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(box.view?.isLoading).toBe(false);
    expect(box.view?.error).toBe(true);
    expect(box.view?.data.tracks).toEqual([]);

    const retry = deferred<ReturnType<typeof page>>();
    listLikedTracks.mockImplementation(() => retry.promise);
    let pending!: Promise<void>;
    act(() => {
      pending = reloadLikedTracks();
    });
    expect(box.view?.isLoading).toBe(true);
    expect(box.view?.error).toBe(false);

    await act(async () => {
      retry.resolve(page(["a"], null));
      await pending;
    });
    expect(box.view?.isLoading).toBe(false);
    expect(box.view?.error).toBe(false);
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["a"]);
  });

  it("reports an error instead of an empty playlist when a cold load fails mid-way, and retries on the next visit", async () => {
    const first = deferred<ReturnType<typeof page>>();
    const second = deferred<ReturnType<typeof page>>();
    listLikedTracks.mockImplementation((_limit: number, cursor?: string) =>
      cursor ? second.promise : first.promise,
    );

    const box = mount("cold-fail");
    await act(async () => {
      first.resolve(page(["a"], "cur-2"));
      await Promise.resolve();
    });
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["a"]);

    await act(async () => {
      second.reject(new Error("server error"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(box.view?.isLoading).toBe(false);
    expect(box.view?.error).toBe(true);
    expect(box.view?.data.tracks).toEqual([]);
    expect(localStorage.getItem(likesKey("cold-fail"))).toBeNull();

    const retry = deferred<ReturnType<typeof page>>();
    listLikedTracks.mockImplementation(() => retry.promise);
    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    const revisited = mount("cold-fail");
    expect(listLikedTracks).toHaveBeenCalledTimes(3);
    expect(revisited.view?.isLoading).toBe(true);
    await act(async () => {
      retry.resolve(page(["a", "b"], null));
      await Promise.resolve();
    });
    expect(revisited.view?.error).toBe(false);
    expect(revisited.view?.data.tracks.map((t) => t.id)).toEqual(["a", "b"]);
  });

  it("keeps cached likes on screen when a refresh fails", async () => {
    localStorage.setItem(
      likesKey("warm-fail"),
      JSON.stringify([{ id: "local-1", title: "Local song", artists: "Me" }]),
    );
    listLikedTracks.mockRejectedValueOnce(new Error("network down"));

    const box = mount("warm-fail");
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(box.view?.isLoading).toBe(false);
    expect(box.view?.error).toBe(false);
    expect(box.view?.data.tracks.map((t) => t.id)).toEqual(["local-1"]);
  });
});
