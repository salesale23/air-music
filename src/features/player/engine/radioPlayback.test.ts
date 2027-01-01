import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import {
  playerEngine as engine,
  usePlayerStore as store,
} from "./playerEngine";
import { api as backend } from "@/shared/api";
import type { Track as Song } from "@/shared/types";

const trackOf = (id: string): Song => ({
  playCount: 0,
  coverUrl: "",
  durationMs: 180000,
  artists: `Artist ${id}`,
  title: `Track ${id}`,
  id,
});

const radioPage = (list: string[]) => ({
  source: "air" as const,
  items: list.map((id) => ({
    durationMs: 180000,
    artists: [{ name: `Artist ${id}`, id: null }],
    title: `Track ${id}`,
    id,
  })),
});

const settle = (ms = 500) => vi.advanceTimersByTimeAsync(ms);

const RADIO_OFF = { autoplaySimilar: false };

const SUITE = "radio playback";
const T_REPEAT_OFF = "turns repeat-all off when a station starts";
const T_REFILL_ONE =
  "refills when one track is left, even with autoplay-similar off";
const T_NEVER_WRAP =
  "never wraps to the first track; at the end it fetches more and keeps going";
const T_REMOVE_LAST =
  "removing the last upcoming track fetches similar tracks when autoplay-similar is on";
const T_REPEAT_LOOP =
  "repeat-all loops a playlist instead of adding similar tracks";
const T_PLAIN_LOOP = "plain playlists still loop with repeat-all";
const T_REPEAT_KEEP_LOOP =
  "repeat-all keeps looping the playlist instead of appending similar tracks";
const T_DROP_LATE =
  "drops similar tracks that arrive after repeat was turned on";

let radioSpy: ReturnType<typeof vi.spyOn>;

function resetStore() {
  store.setState({
    playbackContext: null,
    ...RADIO_OFF,
    error: null,
    shuffle: false,
    repeat: "off",
    durationMs: 0,
    positionMs: 0,
    currentTrack: null,
    currentIndex: -1,
    queue: [],
    status: "idle",
  });
}

describe(SUITE, () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetStore();
    radioSpy = vi.spyOn(backend, "getRadio");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it(T_REPEAT_OFF, async () => {
    radioSpy.mockResolvedValue(radioPage(["b", "c"]));
    engine.setRepeat("all");
    await engine.startRadioStation(trackOf("a"));
    expect(store.getState().repeat).toBe("off");
  });

  it(T_REFILL_ONE, async () => {
    radioSpy.mockResolvedValueOnce(radioPage(["b", "c"])); // station start
    await engine.startRadioStation(trackOf("a"));
    expect(store.getState().queue.map((t) => t.id)).toEqual(["a", "b", "c"]);

    radioSpy.mockResolvedValueOnce(radioPage(["d", "e"]));
    await engine.skipNext(); // on "b": one left after it -> refill
    await settle();
    expect(store.getState().queue.map((t) => t.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
  });

  it(T_NEVER_WRAP, async () => {
    radioSpy.mockResolvedValueOnce(radioPage([])); // station start returns nothing
    await engine.startRadioStation(trackOf("a"));
    store.getState().setRepeat("all"); // even if repeat-all sneaks in

    radioSpy.mockResolvedValueOnce(radioPage(["x"]));
    await engine.skipNext(true);
    const view = store.getState();
    expect(view.currentTrack?.id).toBe("x");
    expect(view.currentIndex).toBe(1);
  });

  it(T_REMOVE_LAST, async () => {
    store.setState({ autoplaySimilar: true });
    const list = [trackOf("1"), trackOf("2")];
    await engine.playTrack(list[0], list, "playlist:p");
    await settle();
    expect(radioSpy).not.toHaveBeenCalled();

    radioSpy.mockResolvedValueOnce(radioPage(["s1", "s2"]));
    engine.removeFromQueue(1);
    await settle();
    expect(radioSpy).toHaveBeenCalledTimes(1);
    expect(store.getState().queue.map((t) => t.id)).toEqual(["1", "s1", "s2"]);
  });

  it(T_REPEAT_LOOP, async () => {
    store.setState({ autoplaySimilar: true });
    radioSpy.mockResolvedValue(radioPage(["s1", "s2"]));
    const list = [trackOf("1"), trackOf("2")];
    await engine.playTrack(list[0], list, "playlist:p");
    engine.setRepeat("all");
    await engine.skipNext();
    await settle();
    expect(radioSpy).not.toHaveBeenCalled();
    await engine.skipNext(true);
    const view = store.getState();
    expect(view.currentTrack?.id).toBe("1");
    expect(view.queue.map((t) => t.id)).toEqual(["1", "2"]);
  });

  it(T_PLAIN_LOOP, async () => {
    const list = [trackOf("1"), trackOf("2")];
    await engine.playTrack(list[0], list, "playlist:p");
    engine.setRepeat("all");
    await engine.skipNext();
    await engine.skipNext();
    expect(store.getState().currentTrack?.id).toBe("1");
  });

  it(T_REPEAT_KEEP_LOOP, async () => {
    store.setState({ autoplaySimilar: true });
    radioSpy.mockResolvedValue(radioPage(["s1", "s2"]));
    const list = [trackOf("1"), trackOf("2")];
    await engine.playTrack(list[0], list, "playlist:p");
    engine.setRepeat("all");
    await engine.skipNext();
    await settle();
    expect(radioSpy).not.toHaveBeenCalled();
    expect(store.getState().queue.map((t) => t.id)).toEqual(["1", "2"]);

    await engine.skipNext(true);
    expect(store.getState().currentTrack?.id).toBe("1");
  });

  it(T_DROP_LATE, async () => {
    store.setState({ autoplaySimilar: true });
    let finish!: (value: unknown) => void;
    radioSpy.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const list = [trackOf("1"), trackOf("2")];
    await engine.playTrack(list[1], list, "playlist:p");
    await settle();
    expect(radioSpy).toHaveBeenCalledTimes(1);

    engine.setRepeat("all");
    finish(radioPage(["s1", "s2"]));
    await settle(0);
    expect(store.getState().queue.map((t) => t.id)).toEqual(["1", "2"]);
  });
});
