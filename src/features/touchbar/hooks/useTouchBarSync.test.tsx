import {
  afterEach as cleanup,
  beforeEach as prepare,
  describe as suite,
  expect as assert,
  it as test,
  vi,
} from "vitest";
import { act as flushAct } from "react";
import {
  createRoot as mountRoot,
  type Root as MountedRoot,
} from "react-dom/client";
import type { Track as TrackItem } from "@/shared/types";

vi.mock("react-router-dom", () => {
  const navigate = vi.fn();
  return {
    useNavigate: () => navigate,
    useLocation: () => ({ pathname: "/" }),
  };
});

vi.mock("@/features/library/hooks", () => {
  const liked = () => false;
  const toggler = () => vi.fn();
  return { useIsTrackLiked: liked, useToggleTrackLike: toggler };
});

vi.mock("@/features/lyrics", async () => {
  const lyricsModule = await import("@/features/lyrics/store/lyricsStore");
  return { useLyricsStore: lyricsModule.useLyricsStore };
});

vi.mock(
  "@/features/player/engine/playerEngine",
  async function playerEngineMock() {
    const playerModule = await import("@/features/player/store/playerStore");
    const playerStore = playerModule.usePlayerStore;
    return {
      playerEngine: {
        subscribe: (listener: () => void) => playerStore.subscribe(listener),
        getSnapshot: () => playerStore.getState(),
        togglePlayPause: vi.fn(),
        resume: vi.fn(),
        pause: vi.fn(),
        skipNext: vi.fn(),
        skipPrevious: vi.fn(),
        seek: vi.fn(),
        setVolume: vi.fn(),
        setShuffle: vi.fn(),
      },
    };
  },
);

import { usePlayerStore as playerStore } from "@/features/player/store/playerStore";
import { useLyricsStore as lyricsStore } from "@/features/lyrics/store/lyricsStore";
import { useTouchBarSync as useTouchBar } from "./useTouchBarSync";

const mock = vi;
const STEP = 250;
const FRAME_DELAY_MS = 16;

const makeTrack = (id: string): TrackItem => {
  const cover = `https://cdn/${id}.jpg`;
  return {
    id,
    title: `Title ${id}`,
    artists: "Artist",
    coverUrl: cover,
    durationMs: 200_000,
    playCount: 0,
  };
};

const makeLyricLines = (count: number) =>
  Array.from({ length: count }, (_, idx) => {
    const startMs = 1_000 + idx * 3_000;
    return {
      timeMs: startMs,
      text: `line number ${idx} of the song`,
      words: [
        { text: "line ", timeMs: startMs, endMs: startMs + 500 },
        {
          text: `number ${idx}`,
          timeMs: startMs + 500,
          endMs: startMs + 1_500,
        },
      ],
    };
  });

const Probe = () => {
  useTouchBar();
  return null;
};

type Totals = {
  messages: number;
  bytes: number;
  raf: number;
};

suite("useTouchBarSync ipc volume", () => {
  let host: HTMLDivElement;
  let viewRoot: MountedRoot;
  let outbox: Array<Record<string, unknown>>;
  let bytesSent: number;
  let frameTicks: number;

  const mount = (platformName: string) => {
    window.airElectron = {
      platform: platformName,
      touchbarUpdateState: (payload: Record<string, unknown>) => {
        outbox.push(payload);
        bytesSent += JSON.stringify(payload).length;
      },
      onTouchBarAction: () => () => {},
      onTouchBarRequestSync: () => () => undefined,
    } as never;
    flushAct(() => {
      viewRoot.render(<Probe />);
    });
  };

  const totals = (): Totals => ({
    messages: outbox.length,
    bytes: bytesSent,
    raf: frameTicks,
  });

  const advance = (spanMs: number, offsetMs = 0) => {
    for (let cursor = offsetMs; cursor < offsetMs + spanMs; cursor += STEP) {
      flushAct(() => {
        playerStore.getState().setPosition(cursor);
        mock.advanceTimersByTime(STEP);
      });
    }
  };

  const wait = (spanMs: number) => {
    for (let cursor = 0; cursor < spanMs; cursor += STEP) {
      flushAct(() => {
        mock.advanceTimersByTime(STEP);
      });
    }
  };

  const resetCounters = () => {
    outbox = [];
    bytesSent = 0;
    frameTicks = 0;
  };

  const logPerf = (platformName: string, playing: Totals, paused: Totals) => {
    process.stdout.write(
      `[perf] touchbar ${platformName} 10s playing: ${JSON.stringify(playing)}; paused: ${JSON.stringify(paused)}\n`,
    );
  };

  const countFramesWithLyrics = (frames: Array<Record<string, unknown>>) =>
    frames.filter(
      (frame) =>
        Array.isArray(frame.syncedLines) &&
        (frame.syncedLines as unknown[]).length > 0,
    ).length;

  prepare(() => {
    mock.useFakeTimers();
    resetCounters();
    mock.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frameTicks += 1;
      return setTimeout(
        () => cb(performance.now()),
        FRAME_DELAY_MS,
      ) as unknown as number;
    });
    mock.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
    playerStore.setState({
      status: "playing",
      currentTrack: makeTrack("a"),
      queue: [makeTrack("a"), makeTrack("b")],
      currentIndex: 0,
      positionMs: 0,
      durationMs: 200_000,
    });
    lyricsStore.setState({
      syncedLines: makeLyricLines(60),
      activeLineIndex: null,
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    viewRoot = mountRoot(host);
  });

  cleanup(() => {
    flushAct(() => viewRoot.unmount());
    host.remove();
    const electronWindow = window;
    delete electronWindow.airElectron;
    mock.unstubAllGlobals();
    mock.useRealTimers();
  });

  test("windows: sends almost nothing while playing and nothing while paused", () => {
    mount("win32");
    resetCounters();
    advance(10_000);
    const playing = totals();

    flushAct(() => playerStore.getState().setStatus("paused"));
    resetCounters();
    wait(10_000);
    const paused = totals();
    logPerf("win32", playing, paused);

    assert(playing.messages).toBe(0);
    assert(playing.raf).toBe(0);
    assert(paused.messages).toBe(0);
    assert(paused.raf).toBe(0);
  });

  test("windows: keeps the thumbar and sleep blocker fed with status and track", () => {
    mount("win32");
    assert(outbox.at(-1)).toMatchObject({
      status: "playing",
      track: { id: "a" },
    });
    resetCounters();
    flushAct(() => playerStore.getState().setStatus("paused"));
    assert(outbox).toHaveLength(1);
    assert(outbox[0]).toMatchObject({ status: "paused", track: { id: "a" } });
    flushAct(() => playerStore.getState().setCurrentTrack(makeTrack("b"), 1));
    assert(outbox).toHaveLength(2);
    assert(outbox[1]).toMatchObject({ status: "paused", track: { id: "b" } });
    flushAct(() => playerStore.getState().setVolume(0.3));
    assert(outbox).toHaveLength(2);
  });

  test("macos: lyric lines go out once per track, line changes at a low rate", () => {
    mount("darwin");
    const initialWithLines = countFramesWithLyrics(outbox);
    resetCounters();
    advance(10_000);
    const playing = totals();
    const linesResent = countFramesWithLyrics(outbox);

    flushAct(() => playerStore.getState().setStatus("paused"));
    resetCounters();
    wait(10_000);
    const paused = totals();
    logPerf("darwin", playing, paused);

    assert(initialWithLines).toBe(1);
    assert(linesResent).toBe(0);
    assert(playing.raf).toBe(0);
    assert(playing.messages).toBeLessThanOrEqual(6);
    assert(paused.messages).toBe(0);
    assert(paused.raf).toBe(0);
  });

  test("macos: reports the current lyric line", () => {
    mount("darwin");
    advance(5_000);
    const last = outbox.at(-1) as {
      activeLyricText?: string;
      status?: string;
    };
    assert(last.status).toBe("playing");
    assert(last.activeLyricText).toBe("line number 1 of the song");
  });
});
