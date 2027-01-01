import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlayerStore } from "@/features/player/store/playerStore";
import type { Track } from "@/shared/types";

vi.mock("@/features/player/engine/playerEngine", () => ({
  playerEngine: {
    playNext: vi.fn(),
    addToQueue: vi.fn(),
    removeFromQueue: vi.fn(),
  },
}));

import { watchHostQueue } from "./hostQueue";

const track = (id: string): Track => ({
  id,
  title: `Song ${id}`,
  artists: `Artist ${id}`,
  durationMs: 200_000,
  coverUrl: `https://example.com/${id}.jpg`,
  playCount: 0,
});

describe("watchHostQueue", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    usePlayerStore.setState({
      status: "playing",
      queue: [track("1"), track("2")],
      currentIndex: 0,
      currentTrack: track("1"),
      positionMs: 0,
      durationMs: 200_000,
      playbackRate: 1,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** lets real time pass and then writes the position the player would report */
  function tick(advanceMs: number, positionMs: number) {
    vi.advanceTimersByTime(advanceMs);
    usePlayerStore.setState({ positionMs });
  }

  it("publishes steady playback only through its regular position ticks", () => {
    const onChange = vi.fn();
    const stop = watchHostQueue(onChange);

    tick(1000, 1000);
    tick(1000, 2000);
    tick(1000, 3000);
    tick(1000, 4000);
    expect(onChange).not.toHaveBeenCalled();

    stop();
    tick(1000, 9000);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("publishes at once when the host seeks forward while playing", () => {
    const onChange = vi.fn();
    const stop = watchHostQueue(onChange);

    tick(1000, 1000);
    tick(1000, 2000);
    expect(onChange).not.toHaveBeenCalled();

    // host jumps from 2 s to 5 s
    usePlayerStore.setState({ positionMs: 5000 });
    expect(onChange).toHaveBeenCalledTimes(1);

    // playback carries on from the new spot without another early publish
    tick(1000, 6000);
    tick(1000, 7000);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it("publishes at once when the host seeks backwards", () => {
    const onChange = vi.fn();
    const stop = watchHostQueue(onChange);

    tick(1000, 1000);
    tick(1000, 2000);
    tick(1000, 3000);
    expect(onChange).not.toHaveBeenCalled();

    usePlayerStore.setState({ positionMs: 800 });
    expect(onChange).toHaveBeenCalledTimes(1);

    // re-anchored at the new spot
    tick(1000, 1800);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it("leaves small jumps to the regular position updates", () => {
    const onChange = vi.fn();
    const stop = watchHostQueue(onChange);

    tick(1000, 1000);
    // 1 s ahead of where steady playback would be: under the seek threshold
    usePlayerStore.setState({ positionMs: 2000 });
    expect(onChange).not.toHaveBeenCalled();

    tick(1000, 3000);
    tick(1000, 4000);
    expect(onChange).not.toHaveBeenCalled();
    stop();
  });

  it("publishes a pause, and a seek made while paused", () => {
    const onChange = vi.fn();
    const stop = watchHostQueue(onChange);

    tick(1000, 1000);
    tick(1000, 2000);
    usePlayerStore.setState({ status: "paused" });
    expect(onChange).toHaveBeenCalledTimes(1);

    // the position standing still while paused is not a seek
    vi.advanceTimersByTime(5000);
    usePlayerStore.setState({ positionMs: 2000 });
    expect(onChange).toHaveBeenCalledTimes(1);

    // seeking while paused goes out right away
    usePlayerStore.setState({ positionMs: 90_000 });
    expect(onChange).toHaveBeenCalledTimes(2);

    // and repeating that position does not publish it again
    usePlayerStore.setState({ positionMs: 90_000 });
    vi.advanceTimersByTime(3000);
    usePlayerStore.setState({ positionMs: 90_000 });
    expect(onChange).toHaveBeenCalledTimes(2);

    // resuming is a change of its own
    usePlayerStore.setState({ status: "playing" });
    expect(onChange).toHaveBeenCalledTimes(3);
    stop();
  });

  it("does not mistake playback at 2x for a seek", () => {
    usePlayerStore.setState({ playbackRate: 2 });
    const onChange = vi.fn();
    const stop = watchHostQueue(onChange);

    tick(1000, 2000);
    tick(1000, 4000);
    tick(1000, 6000);
    expect(onChange).not.toHaveBeenCalled();

    // but a real jump at that speed still goes out at once
    usePlayerStore.setState({ positionMs: 20_000 });
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it("publishes queue changes: a new song, a reorder, an addition", () => {
    const onChange = vi.fn();
    const stop = watchHostQueue(onChange);

    usePlayerStore.setState({
      currentIndex: 1,
      currentTrack: track("2"),
    });
    expect(onChange).toHaveBeenCalledTimes(1);

    usePlayerStore.setState({ queue: [track("2"), track("1")] });
    expect(onChange).toHaveBeenCalledTimes(2);

    usePlayerStore.setState({ queue: [track("2"), track("1"), track("3")] });
    expect(onChange).toHaveBeenCalledTimes(3);

    // writing the same queue again is not a change
    usePlayerStore.setState({ queue: [track("2"), track("1"), track("3")] });
    expect(onChange).toHaveBeenCalledTimes(3);
    stop();
  });
});
