import { describe, expect, it } from "vitest";
import type { Track } from "@/shared/types";
import { arrangeChartForTaste } from "./chartTaste";
import { resolveChartCountry, detectSystemRegion } from "./store/chartCountryStore";
import type { ProfileSummary } from "./listeningProfile";

const track = (id: string, artists: string, genre?: string): Track => ({
  id,
  title: "Song " + id,
  artists,
  coverUrl: "",
  durationMs: 180_000,
  playCount: 0,
  ...(genre ? { genre } : {}),
});

const profile = (overrides: Partial<ProfileSummary>): ProfileSummary => ({
  coldStart: false,
  totalPlays: 20,
  topGenres: [],
  topArtists: [],
  recentTrackIds: [],
  recentEntries: [],
  ...overrides,
});

const country = [
  track("c1", "Local One", "pop"),
  track("c2", "Local Two", "pop"),
  track("c3", "Local Three", "rock"),
  track("c4", "Local Four", "pop"),
];
const world = [
  track("w1", "Global Pop", "pop"),
  track("w2", "Bad Bunny", "latin"),
  track("w3", "Other Act", "jazz"),
  track("w4", "Another Pop", "pop"),
];

describe("arrangeChartForTaste", () => {
  it("leads with the country chart when there is no history", () => {
    const out = arrangeChartForTaste(country, world, profile({ coldStart: true }), 4);
    expect(out.map((t) => t.id)).toEqual(["c1", "c2", "c3", "c4"]);
  });

  it("falls back to the worldwide chart when the country chart is empty", () => {
    const out = arrangeChartForTaste([], world, null, 3);
    expect(out.map((t) => t.id)).toEqual(["w1", "w2", "w3"]);
  });

  it("returns nothing when both charts failed", () => {
    expect(arrangeChartForTaste([], [], profile({}), 10)).toEqual([]);
  });

  it("promotes listened genres and international artists from the worldwide chart", () => {
    const taste = profile({
      topGenres: [{ genre: "latin", plays: 9, score: 9, completionRate: 1 }],
      topArtists: [{ key: "bad bunny", name: "Bad Bunny", plays: 8, score: 8 }],
    });
    const out = arrangeChartForTaste(country, world, taste, 4);
    expect(out[0].id).toBe("w2");
    // worldwide share stays capped so the country chart still leads overall
    expect(out.filter((t) => t.id.startsWith("w")).length).toBeLessThanOrEqual(1);
    expect(out).toHaveLength(4);
  });

  it("keeps at most a third of the section from the worldwide chart", () => {
    const taste = profile({
      topGenres: [{ genre: "pop", plays: 9, score: 9, completionRate: 1 }],
    });
    const out = arrangeChartForTaste(country, world, taste, 6);
    expect(out.filter((t) => t.id.startsWith("w")).length).toBeLessThanOrEqual(2);
  });
});

describe("chart country resolution", () => {
  it("uses an explicit country, else the system region, else worldwide", () => {
    expect(resolveChartCountry("GB", "US")).toBe("GB");
    expect(resolveChartCountry("auto", "de")).toBe("DE");
    expect(resolveChartCountry("auto", "")).toBe("ZZ");
    expect(resolveChartCountry("not-a-code", "fr")).toBe("FR");
  });

  it("detects a region from the system locale without any location access", () => {
    expect(detectSystemRegion()).toMatch(/^([A-Z]{2})?$/);
  });
});
