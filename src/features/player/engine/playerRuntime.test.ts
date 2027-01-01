import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stubs = vi.hoisted(() => ({ resolvePlaybackStream: vi.fn() }));

vi.mock("./streamResolver", () => {
  return { resolvePlaybackStream: stubs.resolvePlaybackStream };
});

import {
  playerRuntime as runtime,
  PlayerRuntime as Runtime,
} from "./playerRuntime";
import { usePlayerStore as store } from "../store/playerStore";
import { airDb as db } from "@/shared/storage";
import type { Track as Song } from "@/shared/types";

const STREAM_URL = "https://rr1.googlevideo.com/videoplayback?itag=251";

const urlStream = {
  bitrate: 128000,
  expiresAtMs: null,
  codec: "opus",
  mimeType: "audio/webm",
  url: STREAM_URL,
};

const baseTrack: Song = {
  playCount: 0,
  coverUrl: "",
  durationMs: 100_000,
  artists: "Artist",
  title: "Track",
  id: "t1",
};

const STALL_DELAY_MS = 100;
const STALL_LOADING_MS = 300;
const SEE_THOUSAND_MS = 1_000;

const SUITE_STATUS =
  "PlayerRuntime — status must always match the real audio state";
const SUITE_BUFFER =
  "PlayerRuntime — buffering hiccups don't flash the loading state";
const SUITE_CACHE = "PlayerRuntime audio caching";

const T_STALE_SETTLE =
  "a stale resume() play-promise settling after a newer pause() must not restart the fade/playback sequence";
const T_STALE_REJECT =
  "a stale resume() play-promise rejecting after a newer pause() must not touch status either";
const T_SEEK =
  "a seek inside a loaded track (waiting -> seeked right away) keeps the play state";
const T_STALL = "a real stall still shows loading once it lasts";
const T_CACHE_HIT =
  "plays directly from airDb cache when audio blob exists without resolving a stream";
const T_CACHE_MISS = "fetches, plays, and saves to airDb on cache miss";
const T_PRELOAD =
  "preloads audio in the background and enables instant cache-hit play on skip";
const T_CORRUPT =
  "evicts corrupt 0-byte audio blob from cache and fetches fresh stream";
const T_PARTIAL =
  "does not cache partial stream chunks when content-range exceeds downloaded bytes";
const T_DROP =
  "drops an unreadable cached file, recovers from the network once and does not cache a dash segment";

const audioEl = () => (runtime as any).audio;

const statusOf = () => store.getState().status;

const trackWith = (id: string, title: string): Song => ({
  ...baseTrack,
  id,
  title,
});

const notCalled = (spy: { mock: { calls: unknown[] } }) =>
  expect(spy.mock.calls).toHaveLength(0);

const calledOnce = (spy: { mock: { calls: unknown[] } }) =>
  expect(spy.mock.calls).toHaveLength(1);

function markAudioPaused(value: boolean) {
  defineAudioProp("paused", value);
}

function defineAudioProp(key: string, value: unknown) {
  Object.defineProperty(audioEl(), key, { value, configurable: true });
}

function clearAudioFlags(...keys: string[]) {
  keys.forEach((key) => Reflect.deleteProperty(audioEl(), key));
}

function fireAudio(name: string) {
  audioEl().dispatchEvent(new Event(name));
}

const mediaProto = HTMLMediaElement.prototype;

const mediaPlay = () => vi.spyOn(mediaProto, "play");

const stubFetch = () => vi.spyOn(globalThis, "fetch");

function mockPlayPending(gate: Promise<void>) {
  mediaPlay().mockReturnValue(gate as unknown as Promise<void>);
}

const mockPlayOk = () => mediaPlay().mockResolvedValue();

const mockPauseSilently = () =>
  vi.spyOn(mediaProto, "pause").mockImplementation(() => {});

function mockFetchBytes(
  bytes: number[],
  status: number,
  headers: Record<string, string>,
) {
  return stubFetch().mockResolvedValue(
    new Response(new Uint8Array(bytes), { status, headers }),
  );
}

function installUrlStubs() {
  const urlApi = globalThis.URL as unknown as Record<string, any>;
  const createKey = "createObjectURL";
  const revokeKey = "revokeObjectURL";
  if (!urlApi[createKey]) {
    urlApi[createKey] = vi.fn((_blob: Blob) => "blob:mock-object-url");
  } else {
    vi.spyOn(urlApi, createKey).mockReturnValue("blob:mock-object-url");
  }
  if (!urlApi[revokeKey]) {
    urlApi[revokeKey] = vi.fn();
  } else {
    vi.spyOn(urlApi, revokeKey).mockImplementation(() => {});
  }
}

describe(SUITE_STATUS, () => {
  beforeEach(() => {
    store.setState({
      error: null,
      volume: 1,
      durationMs: baseTrack.durationMs,
      positionMs: 0,
      currentIndex: 0,
      queue: [baseTrack],
      currentTrack: baseTrack,
      status: "idle",
    });
    audioEl().src = "blob:mock-stream";
    markAudioPaused(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it(T_STALE_SETTLE, async () => {
    const originalFade = (Runtime.prototype as any).fadeVolume;
    const fadeSpy = vi
      .spyOn(Runtime.prototype as any, "fadeVolume")
      .mockImplementation(function (this: unknown, ...rest: unknown[]) {
        return Reflect.apply(originalFade, this, rest);
      });

    let resolvePlay: () => void;
    const playGate = new Promise<void>((resolve) => {
      resolvePlay = resolve;
    });
    mockPlayPending(playGate);
    const pauseSpy = mockPauseSilently();

    runtime!.resume();
    expect(statusOf()).toBe("playing");
    notCalled(fadeSpy);

    runtime!.pause();
    expect(statusOf()).toBe("paused");
    calledOnce(pauseSpy);
    calledOnce(fadeSpy);

    resolvePlay!();
    await playGate;
    await Promise.resolve();
    await Promise.resolve();

    calledOnce(fadeSpy);
    expect(statusOf()).toBe("paused");
  });

  it(T_STALE_REJECT, async () => {
    let failPlay: (err: unknown) => void;
    const playGate = new Promise<void>((_resolve, reject) => {
      failPlay = reject;
    });
    mockPlayPending(playGate);
    mockPauseSilently();

    runtime!.resume();
    runtime!.pause();
    expect(statusOf()).toBe("paused");

    failPlay!(new DOMException("aborted", "AbortError"));
    await playGate.catch(() => {});
    await Promise.resolve();
    await Promise.resolve();

    expect(statusOf()).toBe("paused");
  });
});

describe(SUITE_BUFFER, () => {
  beforeEach(() => {
    vi.useFakeTimers();
    store.setState({
      error: null,
      currentTrack: baseTrack,
      status: "playing",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    clearAudioFlags("readyState", "paused");
  });

  it(T_SEEK, () => {
    defineAudioProp("paused", false);
    defineAudioProp("readyState", 4);
    fireAudio("waiting");
    fireAudio("seeked");
    vi.advanceTimersByTime(SEE_THOUSAND_MS);
    expect(statusOf()).toBe("playing");
  });

  it(T_STALL, () => {
    defineAudioProp("paused", false);
    defineAudioProp("readyState", 2);
    fireAudio("waiting");
    vi.advanceTimersByTime(STALL_DELAY_MS);
    expect(statusOf()).toBe("playing");
    vi.advanceTimersByTime(STALL_LOADING_MS);
    expect(statusOf()).toBe("loading");
  });
});

describe(SUITE_CACHE, () => {
  beforeEach(() => {
    installUrlStubs();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    stubs.resolvePlaybackStream.mockReset();
  });

  it(T_CACHE_HIT, async () => {
    const playSpy = mockPlayOk();
    const resolveSpy = stubs.resolvePlaybackStream;
    const fetchCalls = vi.spyOn(globalThis, "fetch");

    const cachedBlob = new Blob(["fake-opus-data"], { type: "audio/webm" });
    await db.putAudio("cached-track-1", cachedBlob, "audio/webm");

    const cachedTrack = trackWith("cached-track-1", "Cached Track");

    await runtime!.loadAndPlay(cachedTrack);

    notCalled(resolveSpy);
    notCalled(fetchCalls);
    expect(playSpy.mock.calls.length).toBeGreaterThan(0);
    expect(statusOf()).toBe("playing");
  });

  it(T_CACHE_MISS, async () => {
    const playSpy = mockPlayOk();
    const resolveSpy = stubs.resolvePlaybackStream.mockResolvedValue(urlStream);
    const fetchSpy = mockFetchBytes(
      [0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0],
      206,
      { "content-type": "audio/webm" },
    );

    const freshTrack = trackWith("fresh-track-2", "Fresh Track");

    await runtime!.loadAndPlay(freshTrack);

    calledOnce(resolveSpy);
    expect(playSpy.mock.calls.length).toBeGreaterThan(0);

    await vi.waitFor(async () => {
      const response = await db.getAudio("fresh-track-2");
      expect(response?.byteSize).toBe(16);
    });
    calledOnce(fetchSpy);
  });

  it(T_PRELOAD, async () => {
    const resolveSpy = stubs.resolvePlaybackStream.mockResolvedValue(urlStream);
    const fetchSpy = mockFetchBytes(
      [0x1a, 0x45, 0xdf, 0xa3, 5, 6, 7, 8, 0, 0, 0, 0, 0, 0, 0, 0],
      206,
      { "content-type": "audio/webm" },
    );

    const nextTrack = trackWith("next-track-3", "Next Track");

    await runtime!.preloadTrack(nextTrack);

    calledOnce(resolveSpy);
    calledOnce(fetchSpy);

    const stored = await db.getAudio("next-track-3");
    expect(stored).not.toBeNull();
    expect(stored?.byteSize).toBe(16);

    resolveSpy.mockClear();
    fetchSpy.mockClear();

    const playSpy = mockPlayOk();
    await runtime!.loadAndPlay(nextTrack);

    notCalled(resolveSpy);
    notCalled(fetchSpy);
    expect(playSpy.mock.calls.length).toBeGreaterThan(0);
    expect(statusOf()).toBe("playing");
  });

  it(T_CORRUPT, async () => {
    const playSpy = mockPlayOk();
    const resolveSpy = stubs.resolvePlaybackStream.mockResolvedValue(urlStream);
    mockFetchBytes(
      [0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0],
      200,
      { "content-type": "audio/webm" },
    );

    const zeroBlob = new Blob([], { type: "audio/webm" });
    await db.putAudio("corrupt-track-4", zeroBlob, "audio/webm");

    const corruptTrack = trackWith("corrupt-track-4", "Corrupt Track");

    await runtime!.loadAndPlay(corruptTrack);

    calledOnce(resolveSpy);
    expect(playSpy.mock.calls.length).toBeGreaterThan(0);
    expect(statusOf()).toBe("playing");

    const afterEvict = await db.getAudio("corrupt-track-4");
    expect(afterEvict?.byteSize).not.toBe(0);
  });

  it(T_PARTIAL, async () => {
    stubs.resolvePlaybackStream.mockResolvedValue(urlStream);
    const partialHeaders: Record<string, string> = {};
    partialHeaders["content-type"] = "audio/webm";
    partialHeaders["content-range"] = "bytes 0-3/1000000";
    mockFetchBytes([1, 2, 3, 4], 206, partialHeaders);

    const partialTrack = trackWith("partial-track-5", "Partial Track");

    await runtime!.preloadTrack(partialTrack);

    const missing = await db.getAudio("partial-track-5");
    expect(missing).toBeNull();
  });

  it(
    T_DROP,
    async () => {
      mockPlayOk();
      const resolveSpy =
        stubs.resolvePlaybackStream.mockResolvedValue(urlStream);
      const dashHeader = [
        0,
        0,
        0,
        0x18,
        0x73,
        0x74,
        0x79,
        0x70,
        ...Array.from({ length: 8 }, () => 0),
      ];
      stubFetch().mockImplementation(
        async () => new Response(new Uint8Array(dashHeader), { status: 206 }),
      );

      const brokenTrack = trackWith("corrupt-track", "Corrupt");
      const badBlob = new Blob([new Uint8Array([9, 9, 9])], {
        type: "audio/webm",
      });
      await db.putAudio(brokenTrack.id, badBlob, "audio/webm");
      store.setState({ currentTrack: brokenTrack, positionMs: 0 });
      await runtime!.loadAndPlay(brokenTrack);
      notCalled(resolveSpy);

      const demuxError = { code: 4, message: "DEMUXER_ERROR_COULD_NOT_OPEN" };
      Object.defineProperty(audioEl(), "error", {
        value: demuxError,
        configurable: true,
      });
      try {
        fireAudio("error");
        await vi.waitFor(() => expect(resolveSpy.mock.calls.length).toBe(1));
        await vi.waitFor(() => expect(statusOf()).toBe("playing"), {
          timeout: 5000,
        });
        expect(await db.getAudio(brokenTrack.id)).toBeNull();

        fireAudio("error");
        await vi.waitFor(() => expect(statusOf()).toBe("error"));
        calledOnce(resolveSpy);
      } finally {
        Reflect.deleteProperty(audioEl(), "error");
      }
    },
    15_000,
  );
});
