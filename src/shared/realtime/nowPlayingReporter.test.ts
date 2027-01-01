import {
  afterEach as cleanup,
  beforeEach as prepare,
  describe as suite,
  expect as assert,
  it as test,
  vi as mock,
} from "vitest";
import { NowPlayingReporter as Reporter } from "./nowPlayingReporter";
import { RealtimeError as SocketError } from "./realtimeClient";

const TRACK_ID = "abcdefghijk";

const buildHarness = () => {
  const sinkApi = {
    update: mock.fn(async () => ({})),
    clear: mock.fn(async () => ({})),
  };
  const reporterApi = new Reporter(sinkApi, () => Date.now());
  return { sink: sinkApi, reporter: reporterApi };
};

const playingState = (trackId: string, positionMs = 0) => ({
  trackId,
  status: "playing",
  positionMs,
});

const sendSample = async (
  reporterApi: Reporter,
  trackId: string | null,
  status: "playing" | "paused" | "idle",
  positionMs = 0,
  waitMs = 500,
) => {
  reporterApi.sample({ trackId, status, positionMs });
  await mock.advanceTimersByTimeAsync(waitMs);
};

suite("NowPlayingReporter", () => {
  prepare(() => mock.useFakeTimers());
  cleanup(() => mock.useRealTimers());

  test("sends only the track id on a track change", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, TRACK_ID, "playing");

    assert(sinkApi.update).toHaveBeenCalledWith({
      trackId: TRACK_ID,
      positionMs: 0,
      playing: true,
    });
  });

  test("does not repeat itself while playback just moves along", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, TRACK_ID, "playing");

    for (let sec = 1; sec <= 30; sec++) {
      await mock.advanceTimersByTimeAsync(1_000);
      reporterApi.sample(playingState(TRACK_ID, 500 + sec * 1_000));
    }
    await mock.advanceTimersByTimeAsync(500);
    assert(sinkApi.update).toHaveBeenCalledTimes(1);
  });

  test("sends a pause, a resume and a seek", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, TRACK_ID, "playing");

    await sendSample(reporterApi, TRACK_ID, "paused", 5_000);
    assert(sinkApi.update).toHaveBeenLastCalledWith({
      trackId: TRACK_ID,
      positionMs: 5_000,
      playing: false,
    });

    await sendSample(reporterApi, TRACK_ID, "playing", 5_000);
    assert(sinkApi.update).toHaveBeenCalledTimes(3);

    await sendSample(reporterApi, TRACK_ID, "playing", 90_000);
    assert(sinkApi.update).toHaveBeenCalledTimes(4);
  });

  test("sends a seek while the track plays on and the player ticks", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, TRACK_ID, "playing");

    // jump to 60 s, then tick on every 250 ms while playback continues
    let position = 60_000;
    for (let beat = 0; beat < 8; beat++) {
      reporterApi.sample(playingState(TRACK_ID, position));
      await mock.advanceTimersByTimeAsync(250);
      position += 250;
    }
    assert(sinkApi.update).toHaveBeenCalledTimes(2);
    assert(sinkApi.update).toHaveBeenLastCalledWith(
      assert.objectContaining({ playing: true }),
    );
    const sent = (
      sinkApi.update.mock.calls.at(-1) as unknown[] | undefined
    )?.[0] as {
      positionMs: number;
    };
    assert(sent.positionMs).toBeGreaterThanOrEqual(60_000);
  });

  test("settles skipping through tracks into one update", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, "aaaaaaaaaaa", "playing", 0, 100);
    await sendSample(reporterApi, "bbbbbbbbbbb", "playing", 0, 100);
    await sendSample(reporterApi, "ccccccccccc", "playing");

    assert(sinkApi.update).toHaveBeenCalledTimes(1);
    assert(sinkApi.update).toHaveBeenCalledWith(
      assert.objectContaining({ trackId: "ccccccccccc" }),
    );
  });

  test("clears when the player goes idle, once", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, TRACK_ID, "playing");

    reporterApi.sample({ trackId: null, status: "idle", positionMs: 0 });
    await sendSample(reporterApi, null, "idle");
    assert(sinkApi.clear).toHaveBeenCalledTimes(1);
  });

  test("never shares a local file", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, "local:abc", "playing");
    assert(sinkApi.update).not.toHaveBeenCalled();
    assert(sinkApi.clear).not.toHaveBeenCalled();
  });

  test("clears a track the server refused instead of leaving the one before", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, "aaaaaaaaaaa", "playing");

    sinkApi.update.mockRejectedValueOnce(new SocketError("not_found", "no"));
    await sendSample(reporterApi, "bbbbbbbbbbb", "playing", 0, 1_000);
    assert(sinkApi.clear).toHaveBeenCalledTimes(1);

    // once refused, the track is not sent again as it keeps playing
    await sendSample(reporterApi, "bbbbbbbbbbb", "playing", 10_000);
    assert(sinkApi.update).toHaveBeenCalledTimes(2);

    await sendSample(reporterApi, "ccccccccccc", "playing");
    assert(sinkApi.update).toHaveBeenLastCalledWith(
      assert.objectContaining({ trackId: "ccccccccccc" }),
    );
  });

  test("keeps the track when the socket was only offline", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    sinkApi.update.mockRejectedValueOnce(new SocketError("closed", "down"));
    await sendSample(reporterApi, TRACK_ID, "playing", 0, 1_000);
    assert(sinkApi.clear).not.toHaveBeenCalled();
  });

  test("says it again after the socket signed in again", async () => {
    const { sink: sinkApi, reporter: reporterApi } = buildHarness();
    await sendSample(reporterApi, TRACK_ID, "playing");

    reporterApi.resend();
    await mock.advanceTimersByTimeAsync(500);
    assert(sinkApi.update).toHaveBeenCalledTimes(2);
  });
});
