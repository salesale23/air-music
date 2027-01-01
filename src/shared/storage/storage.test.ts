import { describe, it, expect, beforeEach } from "vitest";
import { airDb } from "./airDb";
import { audioCache } from "./audioCache";

const ARTIST = "Test Artist";
const WEBM = "audio/webm";
const OGG = "audio/ogg";
const LRC = "lrc" as const;
const WORD_SYNCED = "word_synced" as const;
const LINE_SYNCED = "line_synced" as const;
const WORD_LEVEL = "word_level" as const;
const LINE_LEVEL = "line_level" as const;

type ContentKind = typeof WORD_SYNCED | typeof LINE_SYNCED;
type SyncLevel = typeof WORD_LEVEL | typeof LINE_LEVEL;

interface Seed {
  trackId: string;
  provider: string;
  contentKind: ContentKind;
  syncLevel: SyncLevel;
  total: number;
  match: number;
  content: number;
  sync: number;
  text: string;
}

function trackStub(id: string, title: string, artists: string) {
  return {
    id,
    title,
    artists,
    durationMs: 1,
    coverUrl: "",
    playCount: 0,
  };
}

function memTracksOf(db: typeof airDb) {
  return (db as unknown as { memTracks: Map<string, unknown> }).memTracks;
}

function memAudioOf(db: typeof airDb) {
  return (db as unknown as { memAudio: Map<string, unknown> }).memAudio;
}

function makeChunk() {
  return new Blob(["1234567890".repeat(10)], { type: OGG });
}

async function seedLyrics(seed: Seed, at: number) {
  await airDb.putLyrics({
    trackId: seed.trackId,
    syncLevel: seed.syncLevel,
    quality: seed.total,
    activeProvider: seed.provider,
    availableProviders: [],
    rawLyrics: seed.text,
    rawFormat: LRC,
    candidate: {
      provider: seed.provider,
      contentKind: seed.contentKind,
      syncLevel: seed.syncLevel,
      quality: {
        total: seed.total,
        match: seed.match,
        content: seed.content,
        sync: seed.sync,
        source: 0,
        reasons: [],
      },
      lyrics: { format: LRC, content: seed.text },
    },
    lastCheckedAt: at,
    updatedAt: at,
  });
}

describe("airDb storage layer", () => {
  beforeEach(async () => {
    await airDb.clearAll();
  });

  it("keeps at most 500 tracks in memory, dropping the oldest written", async () => {
    const cache = memTracksOf(airDb);
    for (let n = 0; n <= 500; n++) {
      await airDb.putTrack(trackStub(`mem_${n}`, `T${n}`, "A"));
    }
    expect(cache.size).toBe(500);
    expect(cache.has("mem_0")).toBe(false);
    expect(cache.has("mem_500")).toBe(true);
  });

  it("stores and retrieves track metadata", async () => {
    await airDb.putTrack({
      id: "track_test_1",
      title: "Test Song",
      artists: ARTIST,
      durationMs: 180000,
      coverUrl: "",
      playCount: 0,
    });

    const stored = await airDb.getTrack("track_test_1");
    expect(stored).not.toBeNull();
    expect(stored?.title).toBe("Test Song");
    expect(stored?.artists).toBe(ARTIST);
    expect(stored?.durationMs).toBe(180000);
  });

  it("drops audio downloaded before a cache clear", async () => {
    const gen = audioCache.currentGeneration();
    audioCache.invalidate();
    const lateBlob = new Blob(["late download"], { type: WEBM });
    const lateTime = audioCache.currentGeneration();
    expect(
      await audioCache.saveAudioBlob("track_after_clear", lateBlob, WEBM, gen),
    ).toBe(false);
    expect(await audioCache.hasAudio("track_after_clear")).toBe(false);
    expect(
      await audioCache.saveAudioBlob(
        "track_after_clear",
        lateBlob,
        WEBM,
        lateTime,
      ),
    ).toBe(true);
    expect(await audioCache.hasAudio("track_after_clear")).toBe(true);
  });

  it("stores, checks, and calculates total bytes for audio blobs", async () => {
    const dummy = new Blob(["dummy audio data content"], { type: OGG });
    await audioCache.saveAudioBlob("track_audio_1", dummy, OGG);

    const present = await audioCache.hasAudio("track_audio_1");
    expect(present).toBe(true);

    const bytes = await airDb.getTotalAudioBytes();
    expect(bytes).toBe(dummy.size);

    await audioCache.deleteAudio("track_audio_1");
    const presentAfter = await audioCache.hasAudio("track_audio_1");
    expect(presentAfter).toBe(false);
  });

  it("marks stored lyrics stale so the next play asks the server again", async () => {
    const candidate = {
      provider: "air polaris",
      contentKind: WORD_SYNCED,
      syncLevel: WORD_LEVEL,
      quality: {
        total: 90,
        match: 30,
        content: 30,
        sync: 30,
        source: 0,
        reasons: [],
      },
      lyrics: { format: LRC, content: "[00:01.00] Edited" },
    };
    const recordFor = (trackId: string) => ({
      trackId,
      syncLevel: WORD_LEVEL,
      quality: 90,
      activeProvider: candidate.provider,
      availableProviders: [],
      rawLyrics: candidate.lyrics.content,
      rawFormat: LRC,
      candidate,
      lastCheckedAt: Date.now(),
      updatedAt: Date.now(),
    });
    await airDb.putLyrics(recordFor("stale_one"));
    await airDb.putLyrics(recordFor("stale_two"));

    await airDb.markLyricsStale(["stale_one", "never_cached"]);
    expect((await airDb.getLyrics("stale_one"))?.stale).toBe(true);
    expect((await airDb.getLyrics("stale_one"))?.lastCheckedAt).toBe(1);
    expect((await airDb.getLyrics("stale_two"))?.stale).toBeUndefined();
    expect(await airDb.getLyrics("never_cached")).toBeNull();

    await airDb.markAllLyricsStale();
    expect((await airDb.getLyrics("stale_two"))?.stale).toBe(true);

    await airDb.updateLyricsChecked("stale_two");
    expect((await airDb.getLyrics("stale_two"))?.stale).toBeUndefined();
    expect((await airDb.getLyrics("stale_two"))?.lastCheckedAt).toBeGreaterThan(
      1,
    );
  });

  it("stores lyrics and updates weekly checked timestamp", async () => {
    const initialTime = Date.now() - 10000;
    await seedLyrics(
      {
        trackId: "track_lyric_1",
        provider: "kugou",
        contentKind: WORD_SYNCED,
        syncLevel: WORD_LEVEL,
        total: 95,
        match: 30,
        content: 30,
        sync: 35,
        text: "[00:01.00] Hello world",
      },
      initialTime,
    );

    const stored = await airDb.getLyrics("track_lyric_1");
    expect(stored).not.toBeNull();
    expect(stored?.syncLevel).toBe(WORD_LEVEL);
    expect(stored?.quality).toBe(95);
    expect(stored?.lastCheckedAt).toBe(initialTime);

    await airDb.updateLyricsChecked("track_lyric_1");
    const updated = await airDb.getLyrics("track_lyric_1");
    expect(updated?.lastCheckedAt).toBeGreaterThan(initialTime);

    await seedLyrics(
      {
        trackId: "track_line_only",
        provider: "lrclib",
        contentKind: LINE_SYNCED,
        syncLevel: LINE_LEVEL,
        total: 60,
        match: 20,
        content: 20,
        sync: 20,
        text: "[00:01.00] Line only",
      },
      initialTime,
    );
    const lineStored = await airDb.getLyrics("track_line_only");
    expect(lineStored).not.toBeNull();
    expect(lineStored?.activeProvider).toBe("lrclib");
    expect(lineStored?.syncLevel).toBe(LINE_LEVEL);

    await seedLyrics(
      {
        trackId: "track_cadence_line",
        provider: "cadence",
        contentKind: LINE_SYNCED,
        syncLevel: LINE_LEVEL,
        total: 70,
        match: 20,
        content: 20,
        sync: 30,
        text: "[00:01.00] Cadence line",
      },
      initialTime,
    );
    const cadenceStored = await airDb.getLyrics("track_cadence_line");
    expect(cadenceStored?.activeProvider).toBe("cadence");
    expect(cadenceStored?.syncLevel).toBe(LINE_LEVEL);
  });

  it("stores artist data and calculates total artist bytes", async () => {
    const initialTime = Date.now() - 50000;
    await airDb.putArtist({
      id: "artist_test_1",
      data: {
        title: ARTIST,
        description: "Bio",
        coverUrl: "https://example.com/cover.jpg",
        verified: true,
        tracks: [],
        popularSongs: [],
        albums: [],
        reposts: [],
        singles: [],
      },
      savedAt: initialTime,
      lastCheckedAt: initialTime,
    });

    const stored = await airDb.getArtist("artist_test_1");
    expect(stored).not.toBeNull();
    expect(stored?.data.title).toBe(ARTIST);
    expect(stored?.lastCheckedAt).toBe(initialTime);

    const artistBytes = await airDb.getTotalArtistBytes();
    expect(artistBytes).toBeGreaterThan(0);

    await airDb.updateArtistChecked("artist_test_1");
    const touched = await airDb.getArtist("artist_test_1");
    expect(touched?.lastCheckedAt).toBeGreaterThan(initialTime);
  });

  it("keeps only the most recent audio blobs in memory instead of every played track", async () => {
    for (let n = 1; n <= 6; n++) {
      await airDb.putAudio(
        `track_mem_${n}`,
        new Blob([`audio ${n}`], { type: OGG }),
        OGG,
      );
    }
    const cached = [...memAudioOf(airDb).keys()];
    expect(cached).toEqual(["track_mem_4", "track_mem_5", "track_mem_6"]);

    await airDb.getAudio("track_mem_5");
    const afterTouch = [...memAudioOf(airDb).keys()];
    expect(afterTouch).toEqual(["track_mem_4", "track_mem_6", "track_mem_5"]);
  });

  it("tracks lastPlayedAt on putAudio and touchAudio", async () => {
    const clip = new Blob(["audio content 1"], { type: OGG });
    const earlyTime = 100000;
    await airDb.putAudio("track_lru_1", clip, OGG, earlyTime);

    const firstRead = await airDb.getAudio("track_lru_1");
    expect(firstRead?.lastPlayedAt).toBe(earlyTime);

    await airDb.touchAudio("track_lru_1");
    const touched = await airDb.getAudio("track_lru_1");
    expect(touched?.lastPlayedAt).toBeGreaterThan(earlyTime);
  });

  it("enforces cache limit and evicts oldest played tracks first", async () => {
    await airDb.putAudio("track_oldest", makeChunk(), OGG, 1000);
    await airDb.putAudio("track_middle", makeChunk(), OGG, 2000);
    await airDb.putAudio("track_newest", makeChunk(), OGG, 3000);

    const before = await airDb.getTotalAudioBytes();
    expect(before).toBe(300);

    const limit = 200;
    const removed = await audioCache.enforceCacheLimit(limit);
    expect(removed).toBeGreaterThan(0);

    const oldestExists = await audioCache.hasAudio("track_oldest");
    const newestExists = await audioCache.hasAudio("track_newest");

    expect(oldestExists).toBe(false);
    expect(newestExists).toBe(true);
  });

  it("handles getLimitBytes and setLimitBytes with defaults and clamping", async () => {
    const fakeStorage = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => fakeStorage.get(key) ?? null,
      setItem: (key: string, val: string) => fakeStorage.set(key, val),
      removeItem: (key: string) => fakeStorage.delete(key),
      clear: () => fakeStorage.clear(),
      length: 0,
      key: () => null,
    };
    Object.defineProperty(window, "localStorage", {
      value: mockStorage,
      writable: true,
      configurable: true,
    });

    expect(audioCache.getLimitBytes()).toBe(3 * 1024 * 1024 * 1024);

    const checks: Array<[number, number]> = [
      [100, 250 * 1024 * 1024],
      [0, 0],
      [5 * 1024 * 1024 * 1024, 5 * 1024 * 1024 * 1024],
    ];
    for (const [requested, expected] of checks) {
      await audioCache.setLimitBytes(requested);
      expect(audioCache.getLimitBytes()).toBe(expected);
    }
  });
});
