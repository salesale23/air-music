import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PREVIOUS_RESTART_THRESHOLD_MS as RESTART_AFTER_MS,
  playerEngine as engine,
  usePlayerStore as store,
} from "./playerEngine";
import { playerRuntime as runtime } from "./playerRuntime";
import type { Track as Song } from "@/shared/types";

const COVER_PREFIX = "https://example.com/cover-";
const COVER_SUFFIX = ".jpg";

const makeTrack = (id: string, title: string, durationMs = 180000): Song => ({
  artists: "Artist " + id,
  coverUrl: COVER_PREFIX + id + COVER_SUFFIX,
  durationMs,
  playCount: 0,
  title,
  id,
});

const makeTracks = (count: number, durationMs?: number) =>
  Array.from({ length: count }, (_, index) =>
    makeTrack(String(index + 1), `Track ${index + 1}`, durationMs),
  );

const twoTracks = () => [makeTrack("1", "Track 1"), makeTrack("2", "Track 2")];

const containing = (id: string) => expect.objectContaining({ id });

const snap = () => store.getState();

function resetStore() {
  store.setState({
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

const SUITE_STATE = "Player State Machine";
const SUITE_ERRORS = "Player auto-skip on playback error";
const SUITE_ORDER = "reorderQueue";
const SUITE_REMOVE = "removeFromQueue";
const SUITE_PRELOAD = "Queue Preload Behavior";

const T_START = "starts playback and updates state immediately";
const T_FAST_SKIP =
  "handles fast skipping (rapid next clicks) with instantaneous UI transitions";
const T_REPEAT_ONE =
  "overrides repeat='one' mode on manual skipNext and respects it on natural track end";
const T_REPEAT_ALL = "respects repeat='all' loop around the queue";
const T_REPEAT_OFF_WRAP =
  "wraps to the first track on manual skipNext at end of queue with repeat='off'";
const T_QUEUE_ENDED =
  "does not restart the finished track on play/pause once the queue has ended";
const T_RESTART =
  "restarts the current track when skipPrevious is called more than 3 seconds in";
const T_AFTER_RESTART =
  "goes to the previous track when Previous is pressed right after a restart";
const T_THRESHOLD =
  "moves to the previous track at exactly the 3 second threshold";
const T_BEFORE_THRESHOLD =
  "goes to previous track when skipPrevious is called before 3 seconds";
const T_PRESERVE_QUEUE =
  "preserves queue and currentIndex when modifying queue items";
const T_SHUFFLE_UPCOMING =
  "shuffles only upcoming tracks when shuffle is enabled";
const T_RESTORE_ORDER =
  "restores original relative order of remaining upcoming tracks when shuffle is disabled";
const T_PLAY_SHUFFLED =
  "plays shuffled from full playlist and cleanly restores original order upon unshuffle";
const T_NO_RESHUFFLE =
  "does not re-shuffle queue when hand-picking a track from the queue while shuffle is enabled";
const T_ERROR_ADVANCE =
  "advances to the next track when the current one fails to load/play";
const T_ERROR_REPEAT =
  "advances past a broken track even under repeat='one' instead of reselecting it forever";
const T_ERROR_STALE =
  "ignores a stale error for a track the user has already navigated away from";
const T_ERROR_STOP =
  "stops instead of auto-skipping forever when many consecutive tracks fail";
const T_ORDER_ACTIVE =
  "reorders queue items and tracks currentIndex when moving active track";
const T_ORDER_ACROSS =
  "adjusts currentIndex when an item moves across the active track position";
const T_ORDER_INVALID = "ignores invalid indices or equal from/to indices";
const T_REMOVE_PLACE =
  "removes upcoming and past tracks and keeps the playing one in place";
const T_REMOVE_INVALID = "ignores the playing track and invalid indices";
const T_UNDO_PLACE =
  "undo puts a removed track back in place, before or after the playing one";
const T_UNDO_CHANGED = "undo does nothing once the queue has changed";
const T_PRELOAD_ONE =
  "preloads strictly only 1 next track in queue without spamming upcoming tracks";

describe(SUITE_STATE, () => {
  beforeEach(resetStore);

  it(T_START, async () => {
    const first = makeTrack("1", "First Song");
    const second = makeTrack("2", "Second Song");

    await engine.playTrack(first, [first, second]);

    const view = snap();
    expect(view.currentTrack?.id).toBe("1");
    expect(view.currentIndex).toBe(0);
    expect(view.queue.length).toBe(2);
    expect(view.status).toBe("loading");
    expect(view.positionMs).toBe(0);
    expect(view.durationMs).toBe(180000);
  });

  it(T_FAST_SKIP, async () => {
    const list = makeTracks(10, 200000);

    await engine.playTrack(list[0], list);
    expect(snap().currentIndex).toBe(0);

    // skip five times in a row
    for (let step = 0; step < 5; step++) {
      await engine.skipNext();
    }

    const view = snap();
    expect(view.currentIndex).toBe(5);
    expect(view.currentTrack?.id).toBe("6");
    expect(view.positionMs).toBe(0);
    expect(view.status).toBe("loading");
  });

  it(T_REPEAT_ONE, async () => {
    const list = twoTracks();
    await engine.playTrack(list[0], list);

    engine.setRepeat("one");
    await engine.skipNext();

    let view = snap();
    expect(view.currentIndex).toBe(1);
    expect(view.currentTrack?.id).toBe("2");
    expect(view.repeat).toBe("one");

    await engine.skipNext(true);

    view = snap();
    expect(view.currentIndex).toBe(1);
    expect(view.currentTrack?.id).toBe("2");
    expect(view.repeat).toBe("one");
  });

  it(T_REPEAT_ALL, async () => {
    const list = twoTracks();
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    engine.setRepeat("all");
    await engine.skipNext();

    const view = snap();
    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack?.id).toBe("1");
  });

  it(T_REPEAT_OFF_WRAP, async () => {
    const list = twoTracks();
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    engine.setRepeat("off");
    await engine.skipNext();

    const view = snap();
    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack?.id).toBe("1");
  });

  it(T_QUEUE_ENDED, async () => {
    if (!runtime) return;
    const single = makeTrack("1", "Track 1");
    await engine.playTrack(single, [single]);
    engine.setRepeat("off");
    await engine.skipNext(true);
    expect(snap().currentTrack).toBeNull();

    const resumeWatch = vi
      .spyOn(runtime, "resume")
      .mockImplementation(() => {});
    engine.togglePlayPause();
    engine.resume();

    expect(resumeWatch).not.toHaveBeenCalled();
    expect(snap().status).toBe("idle");
    resumeWatch.mockRestore();
  });

  it(T_RESTART, async () => {
    const list = twoTracks();
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    store.setState({ positionMs: 5000 });
    await engine.skipPrevious();

    const view = snap();
    expect(view.currentIndex).toBe(1);
    expect(view.currentTrack?.id).toBe("2");
    expect(view.positionMs).toBe(0);
  });

  it(T_AFTER_RESTART, async () => {
    const list = twoTracks();
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    store.setState({ positionMs: 5000 });
    await engine.skipPrevious(); // first press restarts the current track
    store.setState({ positionMs: 800 });
    await engine.skipPrevious(); // second press moves back to the first track

    const view = snap();
    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack?.id).toBe("1");
    expect(view.positionMs).toBe(0);
  });

  it(T_THRESHOLD, async () => {
    const list = twoTracks();
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    store.setState({ positionMs: RESTART_AFTER_MS });
    await engine.skipPrevious();

    const view = snap();
    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack?.id).toBe("1");
  });

  it(T_BEFORE_THRESHOLD, async () => {
    const list = twoTracks();
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    store.setState({ positionMs: 1000 });
    await engine.skipPrevious();

    const view = snap();
    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack?.id).toBe("1");
  });

  it(T_PRESERVE_QUEUE, () => {
    const first = makeTrack("1", "Track 1");
    const second = makeTrack("2", "Track 2");
    const third = makeTrack("3", "Track 3");

    engine.addToQueue(first);
    engine.addToQueue(second);
    expect(snap().queue.length).toBe(2);

    engine.playNext(third);
    const ids = snap().queue.map((item) => item.id);
    expect(ids).toContain("3");
  });

  it(T_SHUFFLE_UPCOMING, async () => {
    const list = makeTracks(6);
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    engine.setShuffle(true);
    const view = snap();

    expect(view.shuffle).toBe(true);
    expect(view.currentIndex).toBe(1);
    expect(view.queue[0].id).toBe("1");
    expect(view.queue[1].id).toBe("2");

    const upcoming = view.queue.slice(2).map((item) => item.id);
    expect(upcoming.sort()).toEqual(["3", "4", "5", "6"]);
  });

  it(T_RESTORE_ORDER, async () => {
    const list = makeTracks(6);
    await engine.playTrack(list[1], list, undefined, undefined, 1);

    engine.setShuffle(true);

    await engine.skipNext();
    const playing = snap().currentTrack!;

    engine.setShuffle(false);
    const view = snap();

    expect(view.shuffle).toBe(false);
    expect(view.currentTrack?.id).toBe(playing.id);

    const upcoming = view.queue
      .slice(view.currentIndex + 1)
      .map((item) => item.id);
    for (let index = 0; index < upcoming.length - 1; index++) {
      expect(Number(upcoming[index])).toBeLessThan(Number(upcoming[index + 1]));
    }
  });

  it(T_PLAY_SHUFFLED, async () => {
    const list = makeTracks(6);
    await engine.playShuffled(list, "playlist:test", null, 2);

    const view = snap();
    expect(view.shuffle).toBe(true);
    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack?.id).toBe("3");
    expect(view.queue.length).toBe(6);

    await engine.skipNext();
    const playing = snap().currentTrack!;

    engine.setShuffle(false);
    const restored = snap();

    expect(restored.shuffle).toBe(false);
    expect(restored.currentTrack?.id).toBe(playing.id);

    const upcoming = restored.queue
      .slice(restored.currentIndex + 1)
      .map((item) => item.id);
    for (let index = 0; index < upcoming.length - 1; index++) {
      expect(Number(upcoming[index])).toBeLessThan(Number(upcoming[index + 1]));
    }
  });

  it(T_NO_RESHUFFLE, async () => {
    const list = makeTracks(6);
    await engine.playTrack(list[0], list, undefined, undefined, 0);

    engine.setShuffle(true);
    const beforePick = [...snap().queue];
    const picked = beforePick[3];

    await engine.playTrack(picked, beforePick, undefined, undefined, 3, true);

    const view = snap();
    expect(view.currentIndex).toBe(3);
    expect(view.currentTrack?.id).toBe(picked.id);
    expect(view.queue.map((item) => item.id)).toEqual(
      beforePick.map((item) => item.id),
    );
  });
});

describe(SUITE_ERRORS, () => {
  beforeEach(resetStore);

  it(T_ERROR_ADVANCE, async () => {
    const list = [
      makeTrack("1", "Track 1"),
      makeTrack("2", "Track 2"),
      makeTrack("3", "Track 3"),
    ];
    await engine.playTrack(list[0], list);
    expect(snap().currentIndex).toBe(0);

    runtime!.onError!({ trackId: "1", message: "Track was not found." });

    const view = snap();
    expect(view.currentIndex).toBe(1);
    expect(view.currentTrack?.id).toBe("2");
  });

  it(T_ERROR_REPEAT, async () => {
    const list = twoTracks();
    await engine.playTrack(list[0], list);
    engine.setRepeat("one");

    runtime!.onError!({ trackId: "1", message: "dead track" });

    const view = snap();
    expect(view.currentIndex).toBe(1);
    expect(view.currentTrack?.id).toBe("2");
  });

  it(T_ERROR_STALE, async () => {
    const list = twoTracks();
    await engine.playTrack(list[0], list);
    await engine.skipNext();
    expect(snap().currentTrack?.id).toBe("2");

    runtime!.onError!({ trackId: "1", message: "stale error" });

    const view = snap();
    expect(view.currentIndex).toBe(1);
    expect(view.currentTrack?.id).toBe("2");
  });

  it(T_ERROR_STOP, async () => {
    const list = makeTracks(10);
    await engine.playTrack(list[0], list);

    for (let round = 0; round < 8; round++) {
      const current = snap().currentTrack;
      if (!current) break;
      runtime!.onError!({ trackId: current.id, message: "dead track" });
    }

    const view = snap();
    expect(view.status).toBe("idle");
    expect(view.currentTrack).toBeNull();
  });

  describe(SUITE_ORDER, () => {
    it(T_ORDER_ACTIVE, async () => {
      const list = [...makeTracks(3), makeTrack("4", "Track 4")];
      await engine.playTrack(list[1], list, null, null, 1);
      expect(snap().currentIndex).toBe(1);
      expect(snap().currentTrack?.id).toBe("2");

      engine.reorderQueue(1, 3);

      const view = snap();
      expect(view.queue.map((item) => item.id)).toEqual(["1", "3", "4", "2"]);
      expect(view.currentIndex).toBe(3);
      expect(view.currentTrack?.id).toBe("2");
    });

    it(T_ORDER_ACROSS, async () => {
      const list = [...makeTracks(3), makeTrack("4", "Track 4")];
      await engine.playTrack(list[2], list, null, null, 2);
      expect(snap().currentIndex).toBe(2);

      engine.reorderQueue(0, 3);
      expect(snap().queue.map((item) => item.id)).toEqual(["2", "3", "4", "1"]);
      expect(snap().currentIndex).toBe(1);
      expect(snap().currentTrack?.id).toBe("3");

      engine.reorderQueue(2, 0);
      expect(snap().queue.map((item) => item.id)).toEqual(["4", "2", "3", "1"]);
      expect(snap().currentIndex).toBe(2);
      expect(snap().currentTrack?.id).toBe("3");
    });

    it(T_ORDER_INVALID, async () => {
      const list = twoTracks();
      await engine.playTrack(list[0], list);

      engine.reorderQueue(0, 0);
      engine.reorderQueue(-1, 1);
      engine.reorderQueue(0, 10);

      expect(snap().queue.map((item) => item.id)).toEqual(["1", "2"]);
      expect(snap().currentIndex).toBe(0);
    });
  });

  describe(SUITE_REMOVE, () => {
    it(T_REMOVE_PLACE, async () => {
      const list = ["1", "2", "3", "4"].map((id) =>
        makeTrack(id, `Track ${id}`),
      );
      await engine.playTrack(list[2], list, null, null, 2);

      engine.removeFromQueue(3);
      expect(snap().queue.map((item) => item.id)).toEqual(["1", "2", "3"]);
      expect(snap().currentIndex).toBe(2);

      engine.removeFromQueue(0);
      expect(snap().queue.map((item) => item.id)).toEqual(["2", "3"]);
      expect(snap().currentIndex).toBe(1);
      expect(snap().currentTrack?.id).toBe("3");
    });

    it(T_REMOVE_INVALID, async () => {
      const list = twoTracks();
      await engine.playTrack(list[0], list);

      expect(engine.removeFromQueue(0)).toBeNull();
      expect(engine.removeFromQueue(-1)).toBeNull();
      expect(engine.removeFromQueue(5)).toBeNull();

      expect(snap().queue.map((item) => item.id)).toEqual(["1", "2"]);
      expect(snap().currentIndex).toBe(0);
    });

    it(T_UNDO_PLACE, async () => {
      const list = ["1", "2", "3", "4"].map((id) =>
        makeTrack(id, `Track ${id}`),
      );
      await engine.playTrack(list[2], list, null, null, 2);

      engine.removeFromQueue(0)?.();
      expect(snap().queue.map((item) => item.id)).toEqual(["1", "2", "3", "4"]);
      expect(snap().currentIndex).toBe(2);
      expect(snap().currentTrack?.id).toBe("3");

      engine.removeFromQueue(3)?.();
      expect(snap().queue.map((item) => item.id)).toEqual(["1", "2", "3", "4"]);
      expect(snap().currentIndex).toBe(2);
    });

    it(T_UNDO_CHANGED, async () => {
      const list = ["1", "2", "3"].map((id) => makeTrack(id, `Track ${id}`));
      await engine.playTrack(list[0], list);

      const undo = engine.removeFromQueue(2);
      const other = ["7", "8"].map((id) => makeTrack(id, `Track ${id}`));
      await engine.playTrack(other[0], other);
      undo?.();
      expect(snap().queue.map((item) => item.id)).toEqual(["7", "8"]);

      // pressing the same undo twice must not add the track twice
      const again = engine.removeFromQueue(1);
      again?.();
      again?.();
      expect(snap().queue.map((item) => item.id)).toEqual(["7", "8"]);
    });
  });

  describe(SUITE_PRELOAD, () => {
    it(T_PRELOAD_ONE, async () => {
      if (!runtime) return;
      const preloadCalls = vi.spyOn(runtime, "preloadTrack");
      const list = Array.from({ length: 10 }, (_, index) =>
        makeTrack(`queue-${index + 1}`, `Song ${index + 1}`),
      );

      await engine.playTrack(list[0], list);
      expect(snap().currentIndex).toBe(0);

      expect(preloadCalls).toHaveBeenCalledWith(containing("queue-2"));
      expect(preloadCalls).not.toHaveBeenCalledWith(containing("queue-3"));
      expect(preloadCalls).not.toHaveBeenCalledWith(containing("queue-4"));

      preloadCalls.mockRestore();
    });
  });
});
