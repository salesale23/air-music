import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { usePlayerStore as store } from "../store/playerStore";
import { useSleepTimerStore as timerStore } from "../store/sleepTimerStore";
import { SleepTimer as Timer } from "./sleepTimer";

interface FakeAudio {
  volume: number;
  duration: number;
  currentTime: number;
}

const START = "2026-12-27T00:00:00Z";
const TRACK_ONE = "track-1";
const TRACK_TWO = "track-2";

const audioOf = (over: Partial<FakeAudio> = {}): FakeAudio => ({
  currentTime: 0,
  duration: 600,
  volume: 0.8,
  ...over,
});

function timerFor(el: FakeAudio, pause = vi.fn()) {
  return new Timer({
    getAudio: () => el as unknown as HTMLAudioElement,
    pause,
  });
}

const snap = () => timerStore.getState();
const tick = (ms: number) => vi.advanceTimersByTime(ms);

const SUITE = "SleepTimer";
const T_COUNTDOWN =
  "counts down by wall clock and fades for 10 seconds before pausing";
const T_CATCHUP = "catches up after a long jump, like waking from PC sleep";
const T_CANCEL_FADE = "restores volume immediately when cancelled mid-fade";
const T_END_OF_SONG = "end of song intercepts the ended track and fades";
const T_END_SKIP =
  "end of song ignores a different track and cancels on manual skip";

function resetAll() {
  timerStore.getState().clearTimer();
  store.setState({
    positionMs: 0,
    durationMs: 180_000,
    currentTrack: { id: TRACK_ONE } as never,
    volume: 0.8,
  });
}

describe(SUITE, () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(START));
    resetAll();
  });

  afterEach(() => {
    resetAll();
    vi.useRealTimers();
  });

  it(T_COUNTDOWN, () => {
    const el = audioOf();
    const stop = vi.fn();
    const sleep = timerFor(el, stop);
    sleep.start(1);

    expect(snap()).toMatchObject({
      mode: "minutes",
      phase: "counting",
    });

    tick(49_000);
    expect(snap().phase).toBe("counting");
    expect(snap().remainingMs).toBeGreaterThan(0);

    tick(1_000);
    expect(snap().phase).toBe("fading");

    tick(5_000);
    expect(el.volume).toBeLessThan(0.8);
    expect(el.volume).toBeGreaterThan(0);

    tick(6_100);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(el.volume).toBe(0.8);
    expect(store.getState().volume).toBe(0.8);
    expect(snap().mode).toBe("off");
  });

  it(T_CATCHUP, () => {
    const el = audioOf();
    const stop = vi.fn();
    const sleep = timerFor(el, stop);
    sleep.start(1);

    tick(120_000);
    expect(stop).toHaveBeenCalled();
    expect(el.volume).toBe(0.8);
    expect(snap().mode).toBe("off");
  });

  it(T_CANCEL_FADE, () => {
    const el = audioOf();
    const stop = vi.fn();
    const sleep = timerFor(el, stop);
    sleep.start(1);

    tick(55_000);
    expect(snap().phase).toBe("fading");
    expect(el.volume).toBeLessThan(0.8);

    sleep.cancel();
    expect(el.volume).toBe(0.8);
    expect(stop).not.toHaveBeenCalled();
    expect(snap().mode).toBe("off");
  });

  it(T_END_OF_SONG, () => {
    const el = audioOf({ currentTime: 175, duration: 180 });
    const stop = vi.fn();
    const sleep = timerFor(el, stop);
    sleep.startEndOfSong();

    expect(sleep.handleTrackEnded()).toBe(true);
    expect(snap().phase).toBe("fading");

    tick(10_100);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(el.volume).toBe(0.8);
    expect(snap().mode).toBe("off");
  });

  it(T_END_SKIP, () => {
    const el = audioOf({ currentTime: 0, duration: 180 });
    const sleep = timerFor(el);
    sleep.startEndOfSong();

    store.setState({
      currentTrack: { id: TRACK_TWO } as never,
    });
    expect(sleep.handleTrackEnded()).toBe(false);

    sleep.handleTrackChanged(TRACK_TWO);
    expect(snap().mode).toBe("off");
  });
});
