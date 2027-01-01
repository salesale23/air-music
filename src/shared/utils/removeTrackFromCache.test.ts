import { beforeEach, describe, expect, it } from "vitest";
import { airDb } from "@/shared/storage/airDb";
import { audioCache } from "@/shared/storage/audioCache";
import { lyricsCache } from "@/features/lyrics";
import type { LyricsCandidate } from "@/shared/contracts/lyrics";
import { useCachedTracksStore } from "@/features/library/cached/store/cachedTracksStore";
import {
  removeTrackFromCache,
  subscribeStorageAnalytics,
} from "./cacheManager";

const fields = {
  title: "Song",
  artists: "Artist",
  artistId: "artist_1",
  durationMs: 1000,
  coverUrl: "",
  playCount: 0,
};
const track = { ...fields, id: "cached_1" };
const otherTrack = { ...fields, id: "cached_2" };

const candidate: LyricsCandidate = {
  provider: "lrclib",
  contentKind: "line_synced",
  syncLevel: "line_level",
  quality: {
    total: 80,
    match: 20,
    content: 30,
    sync: 30,
    source: 0,
    reasons: [],
  },
  lyrics: { format: "lrc", content: "[00:01.00] line" },
};

const nextCachedIds = () =>
  new Promise<void>((resolve) => {
    const off = audioCache.subscribeCachedIds(() => {
      off();
      resolve();
    });
  });

async function seed(item: typeof track) {
  await airDb.putTrack(item);
  await audioCache.saveAudioBlob(item.id, new Blob(["abc"]), "audio/ogg");
  const stamp = Date.now();
  await airDb.putLyrics({
    trackId: item.id,
    syncLevel: candidate.syncLevel,
    quality: candidate.quality.total,
    activeProvider: candidate.provider,
    availableProviders: [],
    rawLyrics: candidate.lyrics.content,
    rawFormat: candidate.lyrics.format,
    candidate,
    lastCheckedAt: stamp,
    updatedAt: stamp,
  });
  return item;
}

describe("removeTrackFromCache", () => {
  beforeEach(async () => {
    await airDb.clearAll();
    audioCache.invalidate();
    lyricsCache.clear();
    useCachedTracksStore.setState({ items: [], loaded: false, loading: false });
  });

  it("tracks which tracks have cached audio", async () => {
    const reported = nextCachedIds();
    await audioCache.saveAudioBlob(track.id, new Blob(["abc"]), "audio/ogg");
    await reported;
    expect([
      audioCache.isCached(track.id),
      audioCache.isCached(otherTrack.id),
    ]).toEqual([true, false]);

    await audioCache.deleteAudio(track.id);
    expect(audioCache.isCached(track.id)).toBe(false);
  });

  it("drops only that track's audio and lyrics and refreshes the cached list and analytics", async () => {
    const entries = await Promise.all([track, otherTrack].map(seed));
    useCachedTracksStore.setState({
      loaded: true,
      items: entries.map((item) => ({
        track: item,
        bytes: 3,
        lastPlayedAt: 0,
      })),
    });

    let updates = 0;
    const off = subscribeStorageAnalytics(() => {
      updates += 1;
    });
    await removeTrackFromCache(track.id).finally(off);

    const outcome = {
      firstAudio: await airDb.hasAudio(track.id),
      firstLyrics: await airDb.getLyrics(track.id),
      firstLive: audioCache.isCached(track.id),
      secondAudio: await airDb.hasAudio(otherTrack.id),
      secondLyrics: await airDb.getLyrics(otherTrack.id),
      row: await airDb.getTrack(track.id),
      listed: useCachedTracksStore
        .getState()
        .items.map((item) => item.track.id),
      updates,
    };
    expect(outcome).toEqual({
      firstAudio: false,
      firstLyrics: null,
      firstLive: false,
      secondAudio: true,
      secondLyrics: expect.anything(),
      row: expect.anything(),
      listed: [otherTrack.id],
      updates: 1,
    });
  });
});
