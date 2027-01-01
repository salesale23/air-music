import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore } from "../store/playerStore";
import { useHoldingPatternStore } from "../store/holdingPatternStore";
import {
  HoldingPattern,
  HOLDING_END_MARGIN_MS,
  HOLDING_MIN_LOOP_MS,
} from "./holdingPattern";

interface FakeAudio {
  paused: boolean;
  currentTime: number;
}

const TRACK = { id: "track-1", title: "Song", durationMs: 180_000 } as never;
const DURATION_MS = 180_000;

function makePattern() {
  const audio: FakeAudio = { paused: false, currentTime: 0 };
  const seek = vi.fn((positionMs: number) => {
    usePlayerStore.getState().setPosition(positionMs);
    if (Number.isFinite(audio.currentTime))
      audio.currentTime = positionMs / 1000;
  });
  const pattern = new HoldingPattern({
    getAudio: () => audio as unknown as HTMLAudioElement,
    seek,
  });
  return { audio, seek, pattern };
}

describe("HoldingPattern", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-28T00:00:00Z"));
    useHoldingPatternStore.getState().clearPattern();
    usePlayerStore.setState({
      currentTrack: TRACK,
      durationMs: DURATION_MS,
      positionMs: 0,
      status: "playing",
    });
  });

  afterEach(() => {
    useHoldingPatternStore.getState().clearPattern();
    vi.useRealTimers();
  });

  it("loops between the picked start and end until turned off", () => {
    const { audio, seek, pattern } = makePattern();

    usePlayerStore.getState().setPosition(30_000);
    expect(pattern.pickStart()).toBe("ok");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      trackId: "track-1",
      startMs: 30_000,
      endMs: null,
      active: false,
    });

    usePlayerStore.getState().setPosition(45_000);
    expect(pattern.pickEnd()).toBe("ok");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      startMs: 30_000,
      endMs: 45_000,
      active: true,
    });

    // inside the section nothing happens
    audio.currentTime = 44.9;
    vi.advanceTimersByTime(100);
    expect(seek).not.toHaveBeenCalled();

    // reaching the end jumps back to the start
    audio.currentTime = 45.01;
    vi.advanceTimersByTime(25);
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek).toHaveBeenLastCalledWith(30_000);
    expect(audio.currentTime).toBe(30);

    // the settled guard keeps playback at the start for the next few ticks
    audio.currentTime = 45.01;
    vi.advanceTimersByTime(100);
    expect(seek).toHaveBeenCalledTimes(1);
    audio.currentTime = 30;

    // after that it loops again when the end is reached once more
    audio.currentTime = 44.95;
    vi.advanceTimersByTime(50);
    expect(seek).toHaveBeenCalledTimes(1);
    audio.currentTime = 45.02;
    vi.advanceTimersByTime(150);
    expect(seek).toHaveBeenCalledTimes(2);
    expect(seek).toHaveBeenLastCalledWith(30_000);

    // turning the loop off lets playback run past the end
    pattern.setActive(false);
    seek.mockClear();
    audio.currentTime = 45.5;
    vi.advanceTimersByTime(500);
    expect(seek).not.toHaveBeenCalled();
    expect(useHoldingPatternStore.getState()).toMatchObject({
      startMs: 30_000,
      endMs: 45_000,
      active: false,
    });
  });

  it("jumps back straight away when the loop is switched on past its end", () => {
    const { audio, seek, pattern } = makePattern();
    audio.paused = true;
    usePlayerStore.getState().setStatus("paused");
    usePlayerStore.getState().setPosition(60_000);
    pattern.pickStart(20_000);
    vi.advanceTimersByTime(500);
    expect(seek).not.toHaveBeenCalled();

    usePlayerStore.getState().setPosition(70_000);
    pattern.pickEnd(50_000);
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek).toHaveBeenLastCalledWith(20_000);
    expect(usePlayerStore.getState().positionMs).toBe(20_000);

    // and switching it back on from past the end jumps again
    pattern.setActive(false);
    usePlayerStore.getState().setPosition(80_000);
    pattern.setActive(true);
    expect(seek).toHaveBeenCalledTimes(2);
    expect(seek).toHaveBeenLastCalledWith(20_000);
  });

  it("waits for a start, and an end at least one second after it", () => {
    const { pattern } = makePattern();
    usePlayerStore.getState().setPosition(50_000);
    expect(pattern.pickEnd()).toBe("no-start");
    expect(useHoldingPatternStore.getState().active).toBe(false);

    expect(pattern.pickStart()).toBe("ok");
    usePlayerStore.getState().setPosition(50_500);
    expect(pattern.pickEnd()).toBe("end-too-early");
    usePlayerStore.getState().setPosition(40_000);
    expect(pattern.pickEnd()).toBe("end-too-early");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      startMs: 50_000,
      endMs: null,
      active: false,
    });

    usePlayerStore.getState().setPosition(50_000 + HOLDING_MIN_LOOP_MS);
    expect(pattern.pickEnd()).toBe("ok");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      startMs: 50_000,
      endMs: 51_000,
      active: true,
    });
  });

  it("keeps the end just before the end of the track", () => {
    const { pattern } = makePattern();
    pattern.pickStart(170_000);
    usePlayerStore.getState().setPosition(DURATION_MS);
    expect(pattern.pickEnd()).toBe("ok");
    expect(useHoldingPatternStore.getState().endMs).toBe(
      DURATION_MS - HOLDING_END_MARGIN_MS,
    );
  });

  it("drops the end when the start moves to or past it, and keeps it otherwise", () => {
    const { audio, seek, pattern } = makePattern();
    pattern.pickStart(20_000);
    pattern.pickEnd(40_000);
    expect(useHoldingPatternStore.getState()).toMatchObject({
      startMs: 20_000,
      endMs: 40_000,
      active: true,
    });

    // moving the start earlier keeps the end and stays looping
    usePlayerStore.getState().setPosition(10_000);
    expect(pattern.pickStart()).toBe("ok");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      startMs: 10_000,
      endMs: 40_000,
      active: true,
    });

    // moving it onto the end drops the end and turns the loop off
    usePlayerStore.getState().setPosition(40_000);
    expect(pattern.pickStart()).toBe("ok");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      startMs: 40_000,
      endMs: null,
      active: false,
    });
    seek.mockClear();
    audio.currentTime = 41;
    vi.advanceTimersByTime(300);
    expect(seek).not.toHaveBeenCalled();
  });

  it("clamps the start so an end can still follow it", () => {
    const { pattern } = makePattern();
    usePlayerStore.getState().setPosition(DURATION_MS);
    expect(pattern.pickStart()).toBe("ok");
    const startMs = useHoldingPatternStore.getState().startMs ?? 0;
    expect(startMs).toBe(
      DURATION_MS - HOLDING_END_MARGIN_MS - HOLDING_MIN_LOOP_MS,
    );
    expect(pattern.pickEnd(DURATION_MS)).toBe("ok");
    expect(useHoldingPatternStore.getState().endMs).toBe(
      DURATION_MS - HOLDING_END_MARGIN_MS,
    );
  });

  it("refuses songs that are too short or missing", () => {
    const { pattern } = makePattern();
    usePlayerStore.setState({ currentTrack: null });
    expect(pattern.pickStart()).toBe("no-track");
    expect(pattern.pickEnd()).toBe("no-track");

    // needs at least the minimum loop plus the end margin before the track ends
    usePlayerStore.setState({
      currentTrack: { id: "short", durationMs: 1200 } as never,
      durationMs: 1200,
    });
    expect(pattern.pickStart()).toBe("track-too-short");
    expect(useHoldingPatternStore.getState().trackId).toBeNull();
  });

  it("resets completely when the song changes, and only then", () => {
    const { audio, seek, pattern } = makePattern();
    pattern.pickStart(20_000);
    pattern.pickEnd(40_000);

    pattern.handleTrackChanged("track-1");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      trackId: "track-1",
      startMs: 20_000,
      endMs: 40_000,
      active: true,
    });

    // another song, or nothing playing, clears the points and stops the loop
    pattern.handleTrackChanged("track-2");
    expect(useHoldingPatternStore.getState()).toMatchObject({
      trackId: null,
      startMs: null,
      endMs: null,
      active: false,
    });
    seek.mockClear();
    audio.currentTime = 41;
    vi.advanceTimersByTime(500);
    expect(seek).not.toHaveBeenCalled();

    pattern.pickStart(20_000);
    pattern.pickEnd(40_000);
    pattern.handleTrackChanged(null);
    expect(useHoldingPatternStore.getState().trackId).toBeNull();
  });

  it("clears itself if the song changes without a signal", () => {
    const { audio, seek, pattern } = makePattern();
    pattern.pickStart(20_000);
    pattern.pickEnd(40_000);
    seek.mockClear();

    usePlayerStore.setState({
      currentTrack: { id: "track-9", durationMs: 200_000 } as never,
      durationMs: 200_000,
    });
    audio.currentTime = 45;
    vi.advanceTimersByTime(500);
    expect(useHoldingPatternStore.getState().trackId).toBeNull();
    expect(seek).not.toHaveBeenCalled();
  });

  it("clear() drops the points and stops looping", () => {
    const { audio, seek, pattern } = makePattern();
    pattern.pickStart(20_000);
    pattern.pickEnd(40_000);
    seek.mockClear();
    pattern.clear();
    expect(useHoldingPatternStore.getState()).toMatchObject({
      trackId: null,
      startMs: null,
      endMs: null,
      active: false,
    });
    audio.currentTime = 45;
    vi.advanceTimersByTime(500);
    expect(seek).not.toHaveBeenCalled();
  });

  it("does not jump while paused, and jumps once playback resumes past the end", () => {
    const { audio, seek, pattern } = makePattern();
    pattern.pickStart(20_000);
    pattern.pickEnd(40_000);
    seek.mockClear();

    audio.paused = true;
    usePlayerStore.getState().setStatus("paused");
    audio.currentTime = 45;
    vi.advanceTimersByTime(500);
    expect(seek).not.toHaveBeenCalled();

    audio.paused = false;
    usePlayerStore.getState().setStatus("playing");
    vi.advanceTimersByTime(25);
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek).toHaveBeenLastCalledWith(20_000);
  });
});
