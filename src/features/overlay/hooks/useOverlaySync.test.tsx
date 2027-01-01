import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Track } from "@/shared/types";

vi.mock("@/features/library/hooks", () => ({
  useIsTrackLiked: () => false,
  useToggleTrackLike: () => vi.fn(),
}));

vi.mock("@/features/covers", () => ({
  useCoverSrc: (url?: string | null) => url ?? null,
}));

vi.mock("@/shared/api", () => ({
  getAuthSession: () => ({ user: { id: "u" } }),
}));

vi.mock("@/features/auth/store/authStore", () => ({
  useAuthStore: (selector: (s: { status: string }) => unknown) =>
    selector({ status: "authenticated" }),
}));

vi.mock("@/shared/ui/Toast", () => ({ showToast: vi.fn() }));

vi.mock("@/features/player/engine/playerEngine", async () => {
  const { usePlayerStore } =
    await import("@/features/player/store/playerStore");
  return {
    playerEngine: {
      subscribe: (listener: () => void) => usePlayerStore.subscribe(listener),
      getSnapshot: () => usePlayerStore.getState(),
      togglePlayPause: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      skipNext: vi.fn(),
      skipPrevious: vi.fn(),
      seek: vi.fn(),
      setVolume: vi.fn(),
    },
  };
});

import { usePlayerStore } from "@/features/player/store/playerStore";
import {
  DEFAULT_ACCENT,
  useAccentStore,
} from "@/features/settings/store/accentStore";
import { useOverlaySync } from "./useOverlaySync";

const TICK_MS = 250;

function makeTrack(id: string): Track {
  return {
    id,
    title: `Title ${id}`,
    artists: "Artist",
    coverUrl: `https://cdn/${id}.jpg`,
    durationMs: 200_000,
    playCount: 0,
  };
}

function SyncProbe() {
  useOverlaySync();
  return null;
}

describe("useOverlaySync ipc volume", () => {
  let host: HTMLDivElement;
  let tree: Root;
  let messages: Array<Record<string, unknown>>;

  function mountProbe() {
    window.airElectron = {
      platform: "win32",
      overlayUpdateState: (state: Record<string, unknown>) => {
        messages.push(state);
      },
      onOverlayAction: () => () => {},
      setOverlayAuthenticated: () => {},
      updateOverlaySettings: () => {},
      closeOverlay: () => {},
    } as never;
    act(() => {
      tree.render(<SyncProbe />);
    });
  }

  function advanceWith(positionMs: number | null) {
    act(() => {
      if (positionMs !== null) {
        usePlayerStore.getState().setPosition(positionMs);
      }
      vi.advanceTimersByTime(TICK_MS);
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    messages = [];
    usePlayerStore.setState({
      status: "playing",
      currentTrack: makeTrack("a"),
      queue: [makeTrack("a")],
      currentIndex: 0,
      positionMs: 0,
      durationMs: 200_000,
      playbackRate: 1,
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    tree = createRoot(host);
  });

  afterEach(() => {
    act(() => tree.unmount());
    host.remove();
    delete window.airElectron;
    vi.useRealTimers();
  });

  it("sends position only on seek, status or track change", () => {
    mountProbe();
    messages = [];
    for (let t = 0; t < 10_000; t += TICK_MS) advanceWith(t);
    const playing = messages.length;

    act(() => usePlayerStore.getState().setStatus("paused"));
    messages = [];
    for (let t = 0; t < 10_000; t += TICK_MS) advanceWith(null);
    const paused = messages.length;
    process.stdout.write(
      `[perf] overlay sync 10s playing: ${playing} messages; paused: ${paused} messages\n`,
    );

    expect(playing).toBe(0);
    expect(paused).toBe(0);
  });

  it("resyncs the overlay on seek, pause and track change with a fresh position", () => {
    mountProbe();
    expect(messages.at(-1)).toMatchObject({ status: "playing", positionMs: 0 });
    for (let t = 0; t < 2_000; t += TICK_MS) advanceWith(t);
    messages = [];

    advanceWith(60_000);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      positionMs: 60_000,
      status: "playing",
    });
    expect(typeof messages[0].positionAt).toBe("number");

    act(() => {
      usePlayerStore.getState().setPosition(60_400);
      usePlayerStore.getState().setStatus("paused");
    });
    expect(messages).toHaveLength(2);
    expect(messages[1]).toMatchObject({ positionMs: 60_400, status: "paused" });

    act(() => usePlayerStore.getState().setPosition(30_000));
    expect(messages).toHaveLength(3);
    expect(messages[2]).toMatchObject({ positionMs: 30_000, status: "paused" });

    act(() => usePlayerStore.getState().setCurrentTrack(makeTrack("b"), 1));
    expect(messages.at(-1)).toMatchObject({
      positionMs: 0,
      track: { id: "b" },
    });
  });

  it("sends a newly picked accent to the overlay", () => {
    mountProbe();
    expect(messages.at(-1)).toMatchObject({ accent: "#947DFF" });
    messages = [];
    act(() => useAccentStore.getState().setAccent("#FF4545"));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ accent: "#FF4545" });
    act(() => useAccentStore.getState().setAccent(DEFAULT_ACCENT));
  });

  it("treats a speed change as a resync point", () => {
    mountProbe();
    messages = [];
    for (let t = 0; t < 2_000; t += TICK_MS) advanceWith(t);
    act(() => usePlayerStore.getState().setPlaybackRate(1.5));
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ playbackRate: 1.5 });
    messages = [];
    for (let t = 2_000; t < 8_000; t += TICK_MS * 1.5)
      advanceWith(Math.round(t));
    expect(messages).toHaveLength(0);
  });
});
