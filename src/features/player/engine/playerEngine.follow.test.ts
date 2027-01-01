import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FOLLOW_DRIFT_TOLERANCE_MS,
  playerEngine,
  usePlayerStore,
  type FollowHostUpdate,
} from "./playerEngine";
import {
  playerRuntime as maybeRuntime,
  type PlayerRuntime,
} from "./playerRuntime";
import type { Track } from "@/shared/types";
import { createTranslatorSync, getStoredLocale } from "@/languages";

vi.mock("@/shared/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/ui")>();
  return { ...actual, showToast: vi.fn() };
});
import { showToast } from "@/shared/ui";

// jsdom always has a window, so the app builds a runtime; the tests stand in for it
const runtimeInstance = maybeRuntime as PlayerRuntime;

function track(id: string, durationMs = 200_000): Track {
  return {
    id,
    title: `Song ${id}`,
    artists: `Artist ${id}`,
    durationMs,
    coverUrl: `https://example.com/${id}.jpg`,
    playCount: 0,
  };
}

function hostUpdate(
  overrides: Partial<FollowHostUpdate> & { current: Track | null },
): FollowHostUpdate {
  return { upNext: [], positionMs: 0, playing: true, ...overrides };
}

/** what the real runtime does once a load finishes: the song starts playing */
function runtimeStartsPlaying(positionMs: number): void {
  usePlayerStore.setState({ status: "playing", positionMs });
}

/** the runtime tracks which song it actually has loaded; the fake mirrors that */
let loadedTrackId: string | null = null;

const runtime = () => ({
  loadAndPlay: vi.mocked(runtimeInstance.loadAndPlay),
  hasLoadedSourceFor: vi.mocked(runtimeInstance.hasLoadedSourceFor),
  stop: vi.mocked(runtimeInstance.stop),
  pause: vi.mocked(runtimeInstance.pause),
  resume: vi.mocked(runtimeInstance.resume),
  seek: vi.mocked(runtimeInstance.seek),
  cancelPendingLoad: vi.mocked(runtimeInstance.cancelPendingLoad),
  applyPlaybackRateAndPitch: vi.mocked(
    runtimeInstance.applyPlaybackRateAndPitch,
  ),
});

beforeEach(() => {
  usePlayerStore.setState({
    status: "idle",
    queue: [],
    currentIndex: -1,
    currentTrack: null,
    positionMs: 0,
    durationMs: 0,
    playbackContext: null,
    playbackContextCover: null,
    playbackRate: 1,
    pitchSemitones: 0,
    isPitchLinked: true,
    repeat: "off",
    shuffle: false,
    volume: 0.7,
    error: null,
  });
  loadedTrackId = null;
  vi.mocked(showToast).mockClear();
  vi.spyOn(runtimeInstance, "loadAndPlay").mockImplementation(async (item) => {
    loadedTrackId = item.id;
  });
  vi.spyOn(runtimeInstance, "hasLoadedSourceFor").mockImplementation(
    (trackId) => loadedTrackId === trackId,
  );
  vi.spyOn(runtimeInstance, "stop").mockImplementation(() => {
    loadedTrackId = null;
  });
  vi.spyOn(runtimeInstance, "pause").mockImplementation(() => {});
  vi.spyOn(runtimeInstance, "resume").mockImplementation(() => {});
  vi.spyOn(runtimeInstance, "seek").mockImplementation(() => {});
  vi.spyOn(runtimeInstance, "cancelPendingLoad").mockImplementation(() => {});
  vi.spyOn(runtimeInstance, "applyPlaybackRateAndPitch").mockImplementation(
    () => {},
  );
});

afterEach(() => {
  // stop while the runtime is still faked, then put everything back
  playerEngine.stopFollowingHost();
  playerEngine.onFollowError = undefined;
  vi.restoreAllMocks();
});

describe("Shared Air guest follow mode", () => {
  it("plays the host's song and puts the guest's own playback aside until they leave", () => {
    const own1 = track("own-1");
    const own2 = track("own-2");
    usePlayerStore.setState({
      status: "playing",
      queue: [own1, own2],
      currentIndex: 1,
      currentTrack: own2,
      positionMs: 42_000,
      durationMs: 200_000,
      playbackContext: "playlist:p-1",
      playbackContextCover: "https://example.com/cover.jpg",
      playbackRate: 1.25,
      pitchSemitones: 3.9,
      isPitchLinked: true,
      shuffle: true,
      repeat: "all",
      volume: 0.35,
    });
    const host1 = track("host-1");
    const host2 = track("host-2");

    playerEngine.followHost(
      hostUpdate({ current: host1, upNext: [host2], positionMs: 30_000 }),
    );

    expect(playerEngine.isFollowingHost).toBe(true);
    let state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("host-1");
    expect(state.queue.map((item) => item.id)).toEqual(["host-1", "host-2"]);
    expect(state.currentIndex).toBe(0);
    expect(state.positionMs).toBe(30_000);
    expect(state.status).toBe("loading");
    expect(state.playbackContext).toBeNull();
    expect(state.playbackContextCover).toBeNull();
    // a followed song is always at normal speed and pitch; the guest's volume stays theirs
    expect(state.playbackRate).toBe(1);
    expect(state.pitchSemitones).toBe(0);
    expect(state.volume).toBe(0.35);
    expect(runtime().loadAndPlay).toHaveBeenCalledExactlyOnceWith(
      host1,
      30_000,
    );
    // the guest's own music is silenced before the host's song is fetched
    expect(runtime().stop.mock.invocationCallOrder[0]).toBeLessThan(
      runtime().loadAndPlay.mock.invocationCallOrder[0],
    );

    playerEngine.stopFollowingHost();

    expect(playerEngine.isFollowingHost).toBe(false);
    state = usePlayerStore.getState();
    expect(state.status).toBe("paused");
    expect(state.currentTrack?.id).toBe("own-2");
    expect(state.queue.map((item) => item.id)).toEqual(["own-1", "own-2"]);
    expect(state.currentIndex).toBe(1);
    expect(state.positionMs).toBe(42_000);
    expect(state.durationMs).toBe(200_000);
    expect(state.playbackContext).toBe("playlist:p-1");
    expect(state.playbackContextCover).toBe("https://example.com/cover.jpg");
    expect(state.playbackRate).toBe(1.25);
    expect(state.pitchSemitones).toBe(3.9);
    expect(state.shuffle).toBe(true);
    expect(state.repeat).toBe("all");
    expect(state.volume).toBe(0.35);
  });

  it("returns to an empty player on leaving when the guest had nothing on", () => {
    playerEngine.followHost(
      hostUpdate({ current: track("host-1"), positionMs: 5_000 }),
    );
    expect(playerEngine.isFollowingHost).toBe(true);

    playerEngine.stopFollowingHost();

    const state = usePlayerStore.getState();
    expect(state.status).toBe("idle");
    expect(state.currentTrack).toBeNull();
    expect(state.queue).toEqual([]);
    expect(state.currentIndex).toBe(-1);
    expect(state.positionMs).toBe(0);
    expect(state.durationMs).toBe(0);
  });

  it("does nothing when asked to stop without following", () => {
    const before = usePlayerStore.getState();
    playerEngine.stopFollowingHost();
    expect(runtime().stop).not.toHaveBeenCalled();
    expect(usePlayerStore.getState().status).toBe(before.status);
    expect(usePlayerStore.getState().queue).toEqual([]);
  });

  it("shows a host song the guest joined paused on, and starts it where the host is when they resume", () => {
    const host1 = track("host-1");

    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 30_000, playing: false }),
    );

    let state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("host-1");
    expect(state.status).toBe("paused");
    expect(state.positionMs).toBe(30_000);
    expect(runtime().loadAndPlay).not.toHaveBeenCalled();
    expect(runtime().stop).toHaveBeenCalled();

    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 38_000, playing: true }),
    );

    state = usePlayerStore.getState();
    expect(state.status).toBe("loading");
    expect(state.positionMs).toBe(38_000);
    expect(runtime().loadAndPlay).toHaveBeenCalledExactlyOnceWith(
      host1,
      38_000,
    );
    expect(runtime().resume).not.toHaveBeenCalled();
  });

  it("follows the host's pause and resume, and only pulls playback back when drift passes the tolerance", () => {
    const host1 = track("host-1", 240_000);
    playerEngine.followHost(hostUpdate({ current: host1, positionMs: 10_000 }));
    runtimeStartsPlaying(10_000);

    // the host paused a little ahead: pause here too, but do not move the audio
    usePlayerStore.setState({ positionMs: 12_000 });
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 12_600, playing: false }),
    );
    let state = usePlayerStore.getState();
    expect(state.status).toBe("paused");
    expect(state.positionMs).toBe(12_000);
    expect(runtime().pause).toHaveBeenCalledTimes(1);
    expect(runtime().seek).not.toHaveBeenCalled();

    // the host resumed: just carry on from where the guest was paused
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 13_000, playing: true }),
    );
    state = usePlayerStore.getState();
    expect(state.status).toBe("playing");
    expect(runtime().resume).toHaveBeenCalledTimes(1);
    expect(runtime().seek).not.toHaveBeenCalled();

    // a gap inside the tolerance is left alone so the guest's audio does not stutter
    usePlayerStore.setState({ positionMs: 20_000 });
    playerEngine.followHost(
      hostUpdate({
        current: host1,
        positionMs: 20_000 + FOLLOW_DRIFT_TOLERANCE_MS,
        playing: true,
      }),
    );
    expect(runtime().seek).not.toHaveBeenCalled();
    expect(usePlayerStore.getState().positionMs).toBe(20_000);

    // a gap past the tolerance is corrected
    const target =
      20_000 + FOLLOW_DRIFT_TOLERANCE_MS + 1 + FOLLOW_DRIFT_TOLERANCE_MS;
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: target, playing: true }),
    );
    expect(runtime().seek).toHaveBeenCalledExactlyOnceWith(target);
    expect(usePlayerStore.getState().positionMs).toBe(target);
    expect(usePlayerStore.getState().status).toBe("playing");
    expect(runtime().resume).toHaveBeenCalledTimes(1);
  });

  it("moves to the host's new spot on a far seek, seeking a paused song only when it is loaded", () => {
    const host1 = track("host-1", 240_000);
    // joined while paused: nothing is loaded, so the guest only remembers the host's spot
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 10_000, playing: false }),
    );
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 60_000, playing: false }),
    );
    expect(usePlayerStore.getState().positionMs).toBe(60_000);
    expect(runtime().seek).not.toHaveBeenCalled();
    expect(runtime().loadAndPlay).not.toHaveBeenCalled();

    // the host resumes from there: the song starts at the new position
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 61_000, playing: true }),
    );
    expect(runtime().loadAndPlay).toHaveBeenCalledExactlyOnceWith(
      host1,
      61_000,
    );
    runtimeStartsPlaying(61_000);

    // the host pauses at the guest's spot, then jumps far away while paused
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 63_000, playing: false }),
    );
    expect(usePlayerStore.getState().status).toBe("paused");
    expect(runtime().seek).not.toHaveBeenCalled();

    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 180_000, playing: false }),
    );
    expect(runtime().seek).toHaveBeenCalledExactlyOnceWith(180_000);
    expect(usePlayerStore.getState().positionMs).toBe(180_000);
    expect(usePlayerStore.getState().status).toBe("paused");

    // resuming while the guest sits where the host is: play, no second seek
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 181_000, playing: true }),
    );
    expect(runtime().resume).toHaveBeenCalledTimes(1);
    expect(runtime().seek).toHaveBeenCalledTimes(1);
    expect(usePlayerStore.getState().status).toBe("playing");
  });

  it("stays where it is while the started song is still loading, and clamps the target to the song's length", () => {
    const host1 = track("host-1", 100_000);
    playerEngine.followHost(hostUpdate({ current: host1, positionMs: 70_000 }));
    expect(usePlayerStore.getState().status).toBe("loading");

    // host updates that land during loading do not restart or seek the load
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 75_500, playing: true }),
    );
    expect(runtime().loadAndPlay).toHaveBeenCalledTimes(1);
    expect(runtime().seek).not.toHaveBeenCalled();
    expect(runtime().resume).not.toHaveBeenCalled();
    expect(usePlayerStore.getState().status).toBe("loading");

    // host paused while the guest is still loading: the pending load is dropped
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 76_000, playing: false }),
    );
    expect(runtime().cancelPendingLoad).toHaveBeenCalledTimes(1);
    expect(runtime().pause).not.toHaveBeenCalled();
    expect(usePlayerStore.getState().status).toBe("paused");

    // a position past the end of the song is pulled back to the song's length
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 150_000, playing: false }),
    );
    expect(usePlayerStore.getState().positionMs).toBe(100_000);
  });

  it("starts the host's next song and empties the bar when the host has nothing on", () => {
    const host1 = track("host-1");
    const host2 = track("host-2");
    const host3 = track("host-3");
    playerEngine.followHost(
      hostUpdate({ current: host1, upNext: [host2], positionMs: 50_000 }),
    );
    runtimeStartsPlaying(50_000);

    // the host skips: the next song starts from the top
    playerEngine.followHost(
      hostUpdate({
        current: host2,
        upNext: [host3],
        positionMs: 0,
        playing: true,
      }),
    );
    let state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("host-2");
    expect(state.queue.map((item) => item.id)).toEqual(["host-2", "host-3"]);
    expect(state.currentIndex).toBe(0);
    expect(state.positionMs).toBe(0);
    expect(state.status).toBe("loading");
    expect(runtime().loadAndPlay).toHaveBeenLastCalledWith(host2, 0);
    runtimeStartsPlaying(0);

    // the host clears their queue: the bar empties, but the guest is still following
    playerEngine.followHost(hostUpdate({ current: null, playing: false }));
    state = usePlayerStore.getState();
    expect(state.currentTrack).toBeNull();
    expect(state.queue).toEqual([]);
    expect(state.currentIndex).toBe(-1);
    expect(state.positionMs).toBe(0);
    expect(state.durationMs).toBe(0);
    expect(state.status).toBe("idle");
    expect(playerEngine.isFollowingHost).toBe(true);
    const stopsAfterClear = runtime().stop.mock.calls.length;

    // repeated "nothing on" updates leave the idle bar alone
    playerEngine.followHost(hostUpdate({ current: null, playing: false }));
    expect(runtime().stop).toHaveBeenCalledTimes(stopsAfterClear);

    // the host puts on something new: the guest hears it
    playerEngine.followHost(
      hostUpdate({ current: host3, positionMs: 1_500, playing: true }),
    );
    expect(usePlayerStore.getState().currentTrack?.id).toBe("host-3");
    expect(runtime().loadAndPlay).toHaveBeenLastCalledWith(host3, 1_500);
  });

  it("skips a host song that fails to load here and picks up at the host's next one", () => {
    const onFollowError = vi.fn();
    playerEngine.onFollowError = onFollowError;
    const host1 = track("host-1");
    const host2 = track("host-2");
    playerEngine.followHost(
      hostUpdate({ current: host1, upNext: [host2], positionMs: 15_000 }),
    );
    runtimeStartsPlaying(15_000);

    runtimeInstance.onError?.({ trackId: "host-1", message: "no stream" });

    expect(onFollowError).toHaveBeenCalledExactlyOnceWith({
      trackId: "host-1",
    });
    let state = usePlayerStore.getState();
    expect(state.currentTrack).toBeNull();
    expect(state.queue).toEqual([]);
    expect(state.status).toBe("idle");
    expect(state.positionMs).toBe(0);
    expect(playerEngine.isFollowingHost).toBe(true);
    const stopsAfterFailure = runtime().stop.mock.calls.length;

    // the host's next snapshot for the same song does not retry it
    playerEngine.followHost(
      hostUpdate({ current: host1, upNext: [host2], positionMs: 17_000 }),
    );
    state = usePlayerStore.getState();
    expect(state.currentTrack).toBeNull();
    expect(state.status).toBe("idle");
    expect(runtime().loadAndPlay).toHaveBeenCalledTimes(1);
    expect(onFollowError).toHaveBeenCalledTimes(1);
    expect(runtime().stop).toHaveBeenCalledTimes(stopsAfterFailure);

    // an error for some other song is not ours to handle
    runtimeInstance.onError?.({ trackId: "host-2", message: "late" });
    expect(onFollowError).toHaveBeenCalledTimes(1);

    // when the host moves on, the next song plays normally
    playerEngine.followHost(hostUpdate({ current: host2, positionMs: 2_000 }));
    state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("host-2");
    expect(state.status).toBe("loading");
    expect(runtime().loadAndPlay).toHaveBeenLastCalledWith(host2, 2_000);
  });

  it("does not retry a failed song after the same song comes around again later in the session", () => {
    const host1 = track("host-1");
    const host2 = track("host-2");
    playerEngine.followHost(hostUpdate({ current: host1, positionMs: 1_000 }));
    runtimeStartsPlaying(1_000);
    runtimeInstance.onError?.({ trackId: "host-1", message: "no stream" });

    playerEngine.followHost(hostUpdate({ current: host2, positionMs: 0 }));
    expect(usePlayerStore.getState().currentTrack?.id).toBe("host-2");
    runtimeStartsPlaying(0);

    playerEngine.followHost(hostUpdate({ current: host1, positionMs: 0 }));
    expect(usePlayerStore.getState().currentTrack?.id).toBe("host-2");
    expect(runtime().loadAndPlay).toHaveBeenCalledTimes(2);
  });

  it("stays quiet when a followed song ends and waits for the host to say what is next", () => {
    const host1 = track("host-1");
    const host2 = track("host-2");
    playerEngine.followHost(
      hostUpdate({ current: host1, upNext: [host2], positionMs: 0 }),
    );
    runtimeStartsPlaying(0);

    runtimeInstance.onEnded?.();

    let state = usePlayerStore.getState();
    expect(state.status).toBe("paused");
    expect(state.currentTrack?.id).toBe("host-1");
    expect(state.currentIndex).toBe(0);
    expect(runtime().loadAndPlay).toHaveBeenCalledTimes(1);

    // the host's client saw the song end too and moved on
    playerEngine.followHost(hostUpdate({ current: host2, positionMs: 250 }));
    state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("host-2");
    expect(state.status).toBe("loading");
    expect(runtime().loadAndPlay).toHaveBeenLastCalledWith(host2, 250);
  });

  it("locks out the guest's own transport and queue without touching what the host is playing", async () => {
    const own = track("own-1");
    usePlayerStore.setState({
      status: "paused",
      queue: [own],
      currentIndex: 0,
      currentTrack: own,
      positionMs: 20_000,
      durationMs: 200_000,
    });
    const host1 = track("host-1");
    const host2 = track("host-2");
    playerEngine.followHost(
      hostUpdate({ current: host1, upNext: [host2], positionMs: 30_000 }),
    );
    runtimeStartsPlaying(30_000);
    const lockedText = createTranslatorSync(getStoredLocale())(
      "shared_air.follow_locked",
    );

    // starting something new is refused and explained
    await playerEngine.playTrack(own, [own]);
    expect(showToast).toHaveBeenCalledExactlyOnceWith(lockedText, "info");
    await playerEngine.playShuffled([own]);
    await playerEngine.playNext(own);
    playerEngine.addToQueue(own);
    expect(showToast).toHaveBeenCalledTimes(4);

    // transport controls quietly do nothing
    playerEngine.pause();
    playerEngine.resume();
    playerEngine.togglePlayPause();
    await playerEngine.skipNext();
    await playerEngine.skipPrevious();
    playerEngine.seek(90_000);
    playerEngine.dropHidden();
    playerEngine.setRepeat("all");
    playerEngine.setShuffle(true);
    playerEngine.setPlaybackRate(1.5);
    playerEngine.setPitchSemitones(4);
    playerEngine.resetSpeedAndPitch();
    playerEngine.clearQueue();
    playerEngine.reorderQueue(0, 1);
    expect(playerEngine.removeFromQueue(1)).toBeNull();
    playerEngine.insertIntoQueue(0, own);

    let state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("host-1");
    expect(state.queue.map((item) => item.id)).toEqual(["host-1", "host-2"]);
    expect(state.currentIndex).toBe(0);
    expect(state.positionMs).toBe(30_000);
    expect(state.status).toBe("playing");
    expect(state.repeat).toBe("off");
    expect(state.shuffle).toBe(false);
    expect(state.playbackRate).toBe(1);
    expect(state.pitchSemitones).toBe(0);
    expect(runtime().pause).not.toHaveBeenCalled();
    expect(runtime().resume).not.toHaveBeenCalled();
    expect(runtime().seek).not.toHaveBeenCalled();
    expect(runtime().loadAndPlay).toHaveBeenCalledTimes(1);

    // signing out must not wipe the guest's saved queue either
    await playerEngine.stopAndClear();
    state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("host-1");
    expect(playerEngine.isFollowingHost).toBe(true);

    // volume is the guest's own and always works
    playerEngine.setVolume(0.2);
    expect(usePlayerStore.getState().volume).toBe(0.2);

    // leaving hands the guest's own queue back intact
    playerEngine.stopFollowingHost();
    state = usePlayerStore.getState();
    expect(state.currentTrack?.id).toBe("own-1");
    expect(state.queue.map((item) => item.id)).toEqual(["own-1"]);
    expect(state.positionMs).toBe(20_000);
    expect(state.volume).toBe(0.2);
  });

  it("forces normal speed while following and restores the guest's own speed on leave", () => {
    usePlayerStore.setState({
      playbackRate: 1.25,
      pitchSemitones: 3.9,
      isPitchLinked: true,
    });
    const host1 = track("host-1");
    playerEngine.followHost(hostUpdate({ current: host1, positionMs: 0 }));

    expect(usePlayerStore.getState().playbackRate).toBe(1);
    expect(usePlayerStore.getState().pitchSemitones).toBe(0);
    expect(runtime().applyPlaybackRateAndPitch).toHaveBeenCalledWith(1, true);

    // even a direct store write is pulled back to normal while following
    usePlayerStore.setState({ playbackRate: 1.5, pitchSemitones: 6 });
    expect(usePlayerStore.getState().playbackRate).toBe(1);
    expect(usePlayerStore.getState().pitchSemitones).toBe(0);

    // and the speed coming back on resume is normal too
    runtimeStartsPlaying(0);
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 500, playing: false }),
    );
    playerEngine.followHost(
      hostUpdate({ current: host1, positionMs: 500, playing: true }),
    );
    expect(runtime().applyPlaybackRateAndPitch).toHaveBeenLastCalledWith(
      1,
      true,
    );

    playerEngine.stopFollowingHost();
    expect(usePlayerStore.getState().playbackRate).toBe(1.25);
    expect(usePlayerStore.getState().pitchSemitones).toBe(3.9);
  });

  it("starts following again cleanly after leaving, forgetting songs that failed last time", () => {
    const host1 = track("host-1");
    playerEngine.followHost(hostUpdate({ current: host1, positionMs: 1_000 }));
    runtimeStartsPlaying(1_000);
    runtimeInstance.onError?.({ trackId: "host-1", message: "no stream" });
    playerEngine.stopFollowingHost();

    playerEngine.followHost(hostUpdate({ current: host1, positionMs: 2_000 }));
    expect(usePlayerStore.getState().currentTrack?.id).toBe("host-1");
    expect(usePlayerStore.getState().status).toBe("loading");
    expect(runtime().loadAndPlay).toHaveBeenLastCalledWith(host1, 2_000);
  });
});
