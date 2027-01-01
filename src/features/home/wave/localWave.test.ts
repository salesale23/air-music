import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listeningProfile, type ProfileSummary } from "../listeningProfile";
import { searchCatalog } from "@/shared/youtube";
import { searchSoundCloudTracks } from "@/shared/media/soundcloud";
import { fetchChartTracks } from "@/shared/data/trendingBrowse";
import {
  DISCOVERY_NEW_SHARE,
  WAVE_GENRES,
  buildLocalWave,
  isLocalWaveStyle,
  localWaveStyleId,
  waveGenre,
  waveGenreLabelKey,
} from "./localWave";

vi.mock("@/shared/youtube", () => ({ searchCatalog: vi.fn() }));
vi.mock("@/shared/media/soundcloud", () => ({
  searchSoundCloudTracks: vi.fn(),
}));
vi.mock("@/shared/data/trendingBrowse", () => ({
  fetchChartTracks: vi.fn(),
  GLOBAL_CHARTS_COUNTRY: "ZZ",
}));

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const catalogHits = (query: string) =>
  Array.from({ length: 20 }, (_, index) => ({
    type: "track" as const,
    id: "new-" + slug(query) + "-" + index,
    title: "New " + query + " " + index,
    artists: [{ id: null, name: "Fresh Act" }],
    durationMs: 200_000,
    cover: { url: "", width: 400, height: 400 },
  }));

function heardEntries(count: number, genre: string) {
  const entries: Record<string, unknown> = {};
  for (let index = 0; index < count; index += 1) {
    entries["heard-" + index] = {
      trackId: "heard-" + index,
      title: "Known " + index,
      artists: "Loved Act",
      artistKeys: ["loved-act"],
      artistNames: ["Loved Act"],
      artistIds: [],
      coverUrl: "",
      durationMs: 200_000,
      genres: [genre],
      plays: count - index,
      skips: 0,
      completions: count - index,
      scoreSum: (count - index) * 2,
      completionSum: count - index,
      lastPlayedAt: index,
    };
  }
  return entries;
}

function profileWithTaste(genre: string): ProfileSummary {
  return {
    coldStart: false,
    totalPlays: 30,
    topGenres: [{ genre, plays: 30, score: 60, completionRate: 1 }],
    topArtists: [{ key: "loved-act", name: "Loved Act", plays: 30, score: 60 }],
    recentTrackIds: [],
    recentEntries: [],
  };
}

function profileWithoutTaste(): ProfileSummary {
  return {
    coldStart: true,
    totalPlays: 0,
    topGenres: [],
    topArtists: [],
    recentTrackIds: [],
    recentEntries: [],
  };
}

describe("local wave helpers", () => {
  it("exposes the discovery shares requested by the listener", () => {
    expect(DISCOVERY_NEW_SHARE.familiar).toBeCloseTo(0.1);
    expect(DISCOVERY_NEW_SHARE.balanced).toBeCloseTo(0.5);
    expect(DISCOVERY_NEW_SHARE.fresh).toBeCloseTo(0.7);
  });

  it("round-trips built-in sound ids and maps them to locale keys", () => {
    for (const genre of WAVE_GENRES) {
      const id = localWaveStyleId(genre.id);
      expect(isLocalWaveStyle(id)).toBe(true);
      expect(waveGenre(id)).toBe(genre.id);
      expect(waveGenreLabelKey(genre.id)).toBe(
        "home.mySoundGenres." + genre.id,
      );
    }
    expect(isLocalWaveStyle("taste-style")).toBe(false);
    expect(waveGenre("taste-style")).toBeNull();
    expect(waveGenre(null)).toBeNull();
  });
});

describe("buildLocalWave", () => {
  beforeEach(() => {
    vi.mocked(searchCatalog).mockImplementation(async (query) =>
      catalogHits(query) as never,
    );
    vi.mocked(searchSoundCloudTracks).mockResolvedValue([]);
    vi.mocked(fetchChartTracks).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("changes the new-to-known split with Old favourites, A fair mix and Brand new", async () => {
    const entries = heardEntries(30, "pop");
    vi.spyOn(listeningProfile, "getData").mockReturnValue({
      version: 1,
      entries: entries as never,
      totalEvents: 30,
      lastEventAt: 1,
    });
    vi.spyOn(listeningProfile, "getSummary").mockReturnValue(
      profileWithTaste("pop"),
    );

    const run = async (discovery: "familiar" | "balanced" | "fresh") => {
      const tracks = await buildLocalWave({
        style: localWaveStyleId("pop"),
        discovery,
        k: 20,
      });
      expect(tracks).toHaveLength(20);
      return tracks.filter((track) => track.id.startsWith("new-")).length;
    };

    const familiar = await run("familiar");
    const balanced = await run("balanced");
    const fresh = await run("fresh");
    expect(familiar).toBe(2);
    expect(balanced).toBe(10);
    expect(fresh).toBe(14);
    expect(familiar).toBeLessThan(balanced);
    expect(balanced).toBeLessThan(fresh);
  });

  it("offers real sounds even with no listening history", async () => {
    vi.spyOn(listeningProfile, "getData").mockReturnValue({
      version: 1,
      entries: {},
      totalEvents: 0,
      lastEventAt: 0,
    });
    vi.spyOn(listeningProfile, "getSummary").mockReturnValue(
      profileWithoutTaste(),
    );

    const rock = await buildLocalWave({
      style: localWaveStyleId("rock"),
      discovery: "balanced",
      k: 10,
    });
    expect(rock.length).toBeGreaterThan(0);
    expect(rock.every((track) => track.id.startsWith("new-rock-hits"))).toBe(
      true,
    );

    const automatic = await buildLocalWave({ discovery: "fresh", k: 12 });
    expect(automatic.length).toBeGreaterThan(0);
  });

  it("falls back to known tracks and never throws when search and charts fail", async () => {
    vi.mocked(searchCatalog).mockRejectedValue(new Error("offline"));
    vi.mocked(searchSoundCloudTracks).mockRejectedValue(new Error("offline"));
    vi.mocked(fetchChartTracks).mockRejectedValue(new Error("offline"));
    vi.spyOn(listeningProfile, "getData").mockReturnValue({
      version: 1,
      entries: heardEntries(25, "rock") as never,
      totalEvents: 25,
      lastEventAt: 1,
    });
    vi.spyOn(listeningProfile, "getSummary").mockReturnValue(
      profileWithTaste("rock"),
    );

    const tracks = await buildLocalWave({
      style: localWaveStyleId("rock"),
      discovery: "fresh",
      k: 10,
    });
    expect(tracks).toHaveLength(10);
    expect(tracks.every((track) => track.id.startsWith("heard-"))).toBe(true);
  });

  it("returns an empty queue instead of failing with no history and no network", async () => {
    vi.mocked(searchCatalog).mockRejectedValue(new Error("offline"));
    vi.mocked(searchSoundCloudTracks).mockRejectedValue(new Error("offline"));
    vi.mocked(fetchChartTracks).mockRejectedValue(new Error("offline"));
    vi.spyOn(listeningProfile, "getData").mockReturnValue({
      version: 1,
      entries: {},
      totalEvents: 0,
      lastEventAt: 0,
    });
    vi.spyOn(listeningProfile, "getSummary").mockReturnValue(
      profileWithoutTaste(),
    );

    await expect(buildLocalWave({ k: 10 })).resolves.toEqual([]);
  });
});
