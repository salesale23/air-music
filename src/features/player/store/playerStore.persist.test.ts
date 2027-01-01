import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "@/shared/types";

const SESSION_KEY = "air_player_session_v2";
const TICK_INTERVAL_MS = 250;
const PLAYBACK_SPAN_MS = 10_000;

function makeTrack(index: number): Track {
  return {
    id: `track-${index}`,
    title: `Track number ${index} with a reasonably long title`,
    artists: `Artist ${index % 97}, Featured ${index % 13}`,
    coverUrl: `https://cdn.example.com/covers/${index}/600x600.jpg`,
    durationMs: 180_000 + index,
    playCount: index,
    album: { id: `album-${index % 300}`, title: `Album ${index % 300}` },
  };
}

function makeQueue(size: number): Track[] {
  return Array.from({ length: size }, (_, position) => makeTrack(position));
}

async function importStore() {
  vi.resetModules();
  const playerModule = await import("./playerStore");
  const storageModule = await import("@/shared/utils/storage");
  return {
    usePlayerStore: playerModule.usePlayerStore,
    flush: storageModule.debouncedStorage.flush,
  };
}

type StoreHandle = Awaited<ReturnType<typeof importStore>>;

async function bootPlayingStore(size: number, activeIndex: number) {
  const handle = await importStore();
  const queue = makeQueue(size);
  handle.usePlayerStore.setState({
    queue,
    currentTrack: queue[activeIndex],
    currentIndex: activeIndex,
    status: "playing",
  });
  return { handle, queue };
}

function readSavedState() {
  return JSON.parse(localStorage.getItem(SESSION_KEY) ?? "{}").state;
}

function advancePositions(handle: StoreHandle, lastMs: number) {
  const player = handle.usePlayerStore;
  for (let position = 0; position <= lastMs; position += TICK_INTERVAL_MS) {
    player.getState().setPosition(position);
    vi.advanceTimersByTime(TICK_INTERVAL_MS);
  }
}

function prepareClock() {
  vi.useFakeTimers();
  localStorage.clear();
}

function cleanupClock() {
  vi.restoreAllMocks();
  vi.useRealTimers();
}

function meter() {
  const counters = { stringifiedBytes: 0, storageWrites: 0, storageBytes: 0 };
  const serialize = JSON.stringify;
  const stringifySpy = ((...input: Parameters<typeof JSON.stringify>) => {
    const output = serialize(...input);
    counters.stringifiedBytes += output?.length ?? 0;
    return output;
  }) as typeof JSON.stringify;
  vi.spyOn(JSON, "stringify").mockImplementation(stringifySpy);

  const originalSetItem = Storage.prototype.setItem;
  const setItemSpy = function (this: Storage, key: string, value: string) {
    counters.storageWrites += 1;
    counters.storageBytes += value.length;
    return originalSetItem.call(this, key, value);
  };
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(setItemSpy);
  return counters;
}

describe("player store persistence under playback ticks", () => {
  beforeEach(prepareClock);
  afterEach(cleanupClock);

  it("does not serialize or write the queue on position ticks", async () => {
    const { usePlayerStore } = await importStore();
    const queue = makeQueue(3000);
    usePlayerStore.setState({
      queue,
      currentTrack: queue[0],
      currentIndex: 0,
      status: "playing",
      durationMs: 180_000,
    });
    await vi.advanceTimersByTimeAsync(1_000);

    const counters = meter();
    for (
      let elapsed = 0;
      elapsed < PLAYBACK_SPAN_MS;
      elapsed += TICK_INTERVAL_MS
    ) {
      usePlayerStore.getState().setPosition(elapsed);
      vi.advanceTimersByTime(TICK_INTERVAL_MS);
    }
    vi.restoreAllMocks();

    process.stdout.write(
      `[perf] 10s playback, 3000-track queue: ${counters.stringifiedBytes} bytes JSON-serialized, ${counters.storageWrites} storage writes, ${counters.storageBytes} bytes written\n`,
    );
    expect(counters.stringifiedBytes).toBeLessThan(2_000);
    expect(counters.storageWrites).toBeLessThanOrEqual(2);
    expect(counters.storageBytes).toBeLessThan(2_000);
  });

  it("still writes the queue when it actually changes", async () => {
    const handle = await importStore();
    const queue = makeQueue(10);
    handle.usePlayerStore.setState({
      queue,
      currentTrack: queue[0],
      currentIndex: 0,
    });
    handle.flush();
    const firstSave = readSavedState();
    expect(firstSave.queue).toHaveLength(10);
    expect(firstSave.currentTrack.id).toBe("track-0");

    handle.usePlayerStore.getState().setQueue(queue.slice(0, 3));
    handle.flush();
    expect(readSavedState().queue).toHaveLength(3);
  });

  it("restores track and position saved by an older build", async () => {
    const queue = makeQueue(5);
    const legacySession = {
      state: {
        queue,
        currentIndex: 2,
        currentTrack: queue[2],
        positionMs: 42_000,
        durationMs: 180_002,
        volume: 0.4,
      },
      version: 0,
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(legacySession));
    const { usePlayerStore } = await importStore();
    const restored = usePlayerStore.getState();
    expect(restored.currentTrack?.id).toBe("track-2");
    expect(restored.positionMs).toBe(42_000);
    expect(restored.status).toBe("paused");
    expect(restored.queue).toHaveLength(5);
    expect(restored.volume).toBe(0.4);
  });

  it("restores the resume position saved on pause", async () => {
    const initial = await bootPlayingStore(5, 1);
    const livePlayer = initial.handle.usePlayerStore.getState();
    livePlayer.setPosition(5_000);
    livePlayer.setPosition(73_250);
    livePlayer.setStatus("paused");
    initial.handle.flush();

    const reopened = await importStore();
    const restored = reopened.usePlayerStore.getState();
    expect(restored.currentTrack?.id).toBe("track-1");
    expect(restored.positionMs).toBe(73_250);
    expect(restored.status).toBe("paused");
  });

  it("saves the resume position on a slow cadence while playing and on unload", async () => {
    const initial = await bootPlayingStore(5, 0);
    initial.handle.flush();
    advancePositions(initial.handle, 12_000);
    initial.handle.flush();
    const reloaded = await importStore();
    const resumed = reloaded.usePlayerStore.getState();
    expect(resumed.positionMs).toBeGreaterThanOrEqual(10_000);

    reloaded.usePlayerStore.setState({ status: "playing" });
    reloaded.usePlayerStore.getState().setPosition(15_500);
    window.dispatchEvent(new Event("beforeunload"));
    const afterReload = await importStore();
    expect(afterReload.usePlayerStore.getState().positionMs).toBe(15_500);
  });

  it("does not restore a stale position onto a different track", async () => {
    const initial = await bootPlayingStore(5, 0);
    const player = initial.handle.usePlayerStore;
    player.getState().setPosition(90_000);
    player.getState().setStatus("paused");
    player.getState().setCurrentTrack(initial.queue[3], 3);
    initial.handle.flush();

    const reopened = await importStore();
    const restored = reopened.usePlayerStore.getState();
    expect(restored.currentTrack?.id).toBe("track-3");
    expect(restored.positionMs).toBe(0);
  });
});
