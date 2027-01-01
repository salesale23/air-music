// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  buildSnapshot,
  countedPlayThresholdMs,
  shouldCountPlay,
  useStatsStore,
} from "./statsStore";
import type { Track } from "@/shared/types";

const makeTrack = (id: string, durationMs = 200000): Track => ({
  id,
  title: "Song " + id,
  artists: "Artist",
  coverUrl: "",
  durationMs,
  playCount: 0,
});

const stats = () => useStatsStore.getState();
const snapshotOf = () => buildSnapshot(stats().data);

function resetStats() {
  useStatsStore.setState({
    accountKey: "local",
    data: { totalPlayedMs: 0, appOpens: 0, tracks: {}, lastOpenAt: 0 },
    countedTrackIds: [],
    countedPlayMs: {},
    started: false,
  });
}

beforeEach(() => {
  localStorage.clear();
  resetStats();
});

describe("stats thresholds", () => {
  it("counts after 30 seconds, or half for songs under a minute", () => {
    const regular = makeTrack("a", 180000);
    const short = makeTrack("b", 40000);
    expect(countedPlayThresholdMs(regular)).toBe(30000);
    expect(countedPlayThresholdMs(short)).toBe(20000);
    expect(shouldCountPlay(regular, 29999)).toBe(false);
    expect(shouldCountPlay(regular, 30000)).toBe(true);
    expect(shouldCountPlay(short, 20000)).toBe(true);
    expect(shouldCountPlay(makeTrack("c", 0), 30000)).toBe(true);
  });
});

describe("stats store", () => {
  it("records real played time and counts each play once", () => {
    const song = makeTrack("one");
    stats().recordPlayedMs(song, 15000);
    stats().recordPlayedMs(song, 15000);
    stats().recordPlayedMs(song, 15000);
    const first = snapshotOf();
    expect(first.totalPlayedMs).toBe(45000);
    expect(first.topSongs[0]?.countedPlays).toBe(1);
    expect(first.topReplayed).toHaveLength(0);

    stats().resetCurrentPlay("one");
    stats().recordPlayedMs(song, 30000);
    const second = snapshotOf();
    expect(second.topSongs[0]?.countedPlays).toBe(2);
    expect(second.topReplayed[0]?.replays).toBe(1);
  });

  it("app opens count once per recordAppOpen call and persist per account", () => {
    stats().recordAppOpen();
    stats().recordAppOpen();
    expect(stats().data.appOpens).toBe(2);
    const raw = localStorage.getItem("air_stats_v1:local");
    expect(raw).toContain('"appOpens":2');
  });

  it("seeds from the existing listening profile only when stats are new", () => {
    localStorage.setItem(
      "air:listening-profile:v1",
      JSON.stringify({
        version: 1,
        totalEvents: 2,
        lastEventAt: 1,
        entries: {
          hist: {
            trackId: "hist",
            title: "History Song",
            artists: "Old Artist",
            coverUrl: "",
            durationMs: 200000,
            plays: 3,
            completionSum: 2.5,
            lastPlayedAt: 42,
          },
        },
      }),
    );
    stats().recordAppOpen();
    const snap = snapshotOf();
    expect(snap.topSongs[0]?.trackId).toBe("hist");
    expect(snap.topSongs[0]?.countedPlays).toBe(3);
    expect(snap.topReplayed[0]?.replays).toBe(2);
    expect(snap.totalPlayedMs).toBe(500000);
  });
});
