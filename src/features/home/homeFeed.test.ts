import { describe as suite, it as test, expect as assert, vi } from "vitest";
import * as profileApi from "./listeningProfile";
import * as feedApi from "./homeFeedService";
import type { Track as TrackItem } from "@/shared/types";

const {
  createMemoryProfileStorage: createMemoryStorage,
  ListeningProfileStore: ProfileStoreCtor,
  buildProfile: buildUserProfile,
  applyListen: applyListenEvent,
  emptyProfileForTest: makeEmptyProfile,
  inferGenres: guessGenres,
  genresForTrack: genresOfTrack,
} = profileApi;
type EventStats = profileApi.ListenEventStats;
type ProfileStore = InstanceType<typeof ProfileStoreCtor>;

const {
  buildColdStartFeed: buildColdFeed,
  buildSections: buildFeedSections,
  loadHomeFeed: loadFeed,
} = feedApi;
type SectionShape = feedApi.FeedSection;

const chartCalls = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/shared/data/trendingBrowse", () => {
  return {
    fetchYouTubeMusicCharts: async () => {
      chartCalls.calls++;
      return [];
    },
  };
});

const makeTrack = (
  id: string,
  artists: string,
  extra: Partial<TrackItem> = {},
): TrackItem => {
  const title = "Song " + id;
  return {
    id,
    title,
    artists,
    coverUrl: "",
    durationMs: 200_000,
    playCount: 0,
    ...extra,
  };
};

const completedStats = (_plays: number, skipCount = 0): EventStats => {
  const stats: EventStats = {
    playedMs: 200_000,
    completed: true,
    skipped: skipCount > 0,
  };
  return stats;
};

const listenRepeatedly = (
  profileStore: ProfileStore,
  count: number,
  prefix: string,
  artist: string,
  stats: EventStats = completedStats(1),
) => {
  for (let index = 0; index < count; index++) {
    profileStore.recordListen(makeTrack(prefix + index, artist), stats);
  }
};

const freshStore = () => new ProfileStoreCtor(createMemoryStorage());

suite("listeningProfile", () => {
  test("stays cold-start below the threshold", () => {
    const profileStore = freshStore();
    assert(profileStore.getSummary().coldStart).toBe(true);
    profileStore.recordListen(makeTrack("t1", "Slipknot"), completedStats(1));
    profileStore.recordListen(makeTrack("t2", "Slipknot"), completedStats(1));
    assert(profileStore.getSummary().coldStart).toBe(true);
    assert(profileStore.getSummary().totalPlays).toBe(2);
  });

  test("infers genres from artist names and text", () => {
    const genreChecks: Array<[string, string]> = [
      ["Slipknot", "metal"],
      ["Drake hip hop", "hip-hop"],
    ];
    for (const [text, genre] of genreChecks) {
      assert(guessGenres(text)).toContain(genre);
    }
    const tagged = makeTrack("x", "Taylor Swift", { tags: ["country"] });
    assert(genresOfTrack(tagged)).toContain("country");
  });

  test("builds a ranked profile: metal first after metal listening", () => {
    const storage = createMemoryStorage();
    const profileStore = new ProfileStoreCtor(storage);
    listenRepeatedly(profileStore, 6, "m", "Slipknot");
    listenRepeatedly(profileStore, 2, "p", "Ed Sheeran");
    const snapshot = profileStore.getSummary();
    assert(snapshot.coldStart).toBe(false);
    assert(snapshot.topGenres[0].genre).toBe("metal");
    assert(snapshot.topArtists[0].name).toBe("Slipknot");
    assert(storage.data?.totalEvents).toBe(8);
  });

  test("penalises skipped tracks in affinity", () => {
    const profileStore = freshStore();
    listenRepeatedly(profileStore, 6, "m", "Slipknot", {
      playedMs: 8_000,
      completed: false,
      skipped: true,
    });
    const snapshot = profileStore.getSummary();
    assert(snapshot.topGenres[0]?.score ?? 0).toBeLessThan(6);
  });

  test("emptyProfileForTest helper exists and applyListen is pure", () => {
    const profile = makeEmptyProfile();
    const updated = applyListenEvent(
      profile,
      makeTrack("t1", "Beyonce"),
      completedStats(1),
      1000,
    );
    assert(updated.entries["t1"].plays).toBe(1);
    assert(profile.entries["t1"]).toBeUndefined();
    const genres = buildUserProfile(updated).topGenres.map((g) => g.genre);
    assert(genres).toContain("pop");
  });
});

suite("homeFeedService sections", () => {
  const trendingTracks: TrackItem[] = [
    makeTrack("trend1", "Trending Artist", { plays: 9_000_000 }),
    makeTrack("trend2", "Metallica", { plays: 5_000_000 }),
    makeTrack("trend3", "Pop Star", { plays: 7_000_000 }),
  ];

  const failingSource = async () => {
    throw new Error("down");
  };
  const failingProviders = {
    fetchCharts: failingSource,
    searchYouTube: failingSource,
    searchSoundCloud: failingSource,
    fetchArtistTopSongs: failingSource,
    fetchRadio: failingSource,
  };
  const noResults = async () => [];

  test("cold-start feed is the trending list", () => {
    const feedResult = buildColdFeed(trendingTracks, []);
    assert(feedResult.mode).toBe("cold-start");
    const ids = feedResult.sections[0].tracks.map((t) => t.id);
    assert(ids).toEqual(["trend1", "trend2", "trend3"]);
  });

  test("builds Recommended / New Releases / Deep Cuts without duplicates or overlap", () => {
    const profileStore = freshStore();
    listenRepeatedly(profileStore, 6, "m", "Slipknot");
    const snapshot = profileStore.getSummary();
    const topMetalPick = makeTrack("mp1", "Metallica", { plays: 8_000_000 });
    const deepMetalPick = makeTrack("md1", "Obscure Metal Band", {
      genre: "metal",
      plays: 12,
    });
    const builtSections = buildFeedSections(
      snapshot,
      {
        recommended: [
          topMetalPick,
          makeTrack("pop1", "Ed Sheeran", { plays: 9_000_000 }),
        ],
        newReleases: [makeTrack("nr1", "Slipknot", { plays: 3_000_000 })],
        deepCuts: [deepMetalPick, topMetalPick],
      },
      trendingTracks,
    );
    const kinds = builtSections.map((section) => section.kind);
    const wantedKinds = ["recommended", "new-releases", "deep-cuts"];
    for (const kind of wantedKinds) {
      assert(kinds).toContain(kind);
    }
    const allIds = builtSections.flatMap((section) =>
      section.tracks.map((t) => t.id),
    );
    assert(new Set(allIds).size).toBe(allIds.length);
    const recommended: SectionShape | undefined = builtSections.find(
      (section) => section.kind === "recommended",
    );
    assert(recommended?.tracks[0].id).toBe("mp1");
    const deep: SectionShape | undefined = builtSections.find(
      (section) => section.kind === "deep-cuts",
    );
    assert(deep?.tracks.map((t) => t.id)).toContain("md1");
  });

  test("falls back to broader trending when a genre pool is empty", async () => {
    const profileStore = freshStore();
    listenRepeatedly(profileStore, 6, "m", "Slipknot");
    const snapshot = profileStore.getSummary();
    const deps = {
      fetchCharts: async () => trendingTracks,
      searchYouTube: noResults,
      searchSoundCloud: noResults,
      fetchArtistTopSongs: noResults,
      fetchRadio: noResults,
    };
    const feedResult = await loadFeed(snapshot, deps);
    assert(feedResult.mode).toBe("personalized");
    assert(feedResult.sections.length).toBeGreaterThan(0);
    assert(feedResult.sections[0].tracks.length).toBeGreaterThan(0);
  });

  test("concurrent default loads share one in-flight fetch", async () => {
    chartCalls.calls = 0;
    const firstLoad = loadFeed();
    const secondLoad = loadFeed();
    assert(firstLoad).toBe(secondLoad);
    await Promise.all([firstLoad, secondLoad]);
    assert(chartCalls.calls).toBe(1);
  });

  test("never throws when every source fails", async () => {
    const profileStore = freshStore();
    const snapshot = profileStore.getSummary();
    const pending = loadFeed(snapshot, failingProviders);
    await assert(pending).resolves.toMatchObject({
      mode: "cold-start",
    });
  });
});
