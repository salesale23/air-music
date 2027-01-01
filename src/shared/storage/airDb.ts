import type { Track as TrackInfo, TrackArtist } from "@/shared/types";
import type { LyricsCandidate as Candidate } from "@/shared/contracts/lyrics";
import type { LyricsSyncLevel as SyncLevel } from "@/shared/contracts/lyrics";
import type { LyricsProviderOption as ProviderOption } from "@/features/lyrics/store/lyricsStore";
import { formatArtists as formatArtistNames } from "@/shared/api/track";
import {
  shouldCacheLyricsCandidate as cacheableLyrics,
  compareLyricsCandidates as compareCandidates,
  mergeLyricsProvider as mergeProvider,
} from "@/features/lyrics";

/**
 * Air's IndexedDB cache (`air_db_v1`): cached tracks, offline audio blobs,
 * lyrics and artist lookups, each fronted by a small bounded in-memory map
 * so hot reads stay out of IndexedDB. Every operation degrades to the memory
 * maps when IndexedDB is missing or errors, and never rejects to callers.
 */

type CachedArtistList = TrackArtist[];

interface CachedTrackRecordData {
  id: string;
  title: string;
  artists: string;
  artistId?: string;
  artistList?: CachedArtistList;
  albumTitle?: string;
  albumId?: string;
  coverUrl?: string;
  durationMs: number;
  savedAt: number;
}
export type CachedTrackRecord = CachedTrackRecordData;

interface CachedAudioRecordData {
  trackId: string;
  blob: Blob;
  mimeType: string;
  byteSize: number;
  savedAt: number;
  lastPlayedAt?: number;
}
export type CachedAudioRecord = CachedAudioRecordData;

type CachedAudioEntryKey = "trackId" | "byteSize" | "savedAt" | "lastPlayedAt";
export type CachedAudioEntry = Pick<CachedAudioRecord, CachedAudioEntryKey>;

type LyricsProviderId = string;

interface CachedLyricsRecordData {
  trackId: string;
  syncLevel: SyncLevel;
  quality: number;
  activeProvider: LyricsProviderId;
  availableProviders: ProviderOption[];
  rawLyrics: string;
  rawFormat: string;
  candidate: Candidate;
  providers?: Record<string, Candidate>;
  /** ETag returned by the server for this text, used with If-None-Match on revalidation */
  etag?: string;
  lastCheckedAt: number;
  updatedAt: number;
  userLocked?: boolean;
  stale?: boolean;
}
export type CachedLyricsRecord = CachedLyricsRecordData;

interface CachedArtistRecordData {
  id: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  savedAt: number;
  lastCheckedAt: number;
}
export type CachedArtistRecord = CachedArtistRecordData;

const DATABASE = "air_db_v1";
const SCHEMA_VERSION = 4;
const unavailableError = () => new Error("IndexedDB is not available");
const INDEX_OPTIONS: IDBIndexParameters = { unique: false };
const addIndex = (store: IDBObjectStore, keyPath: string): void => {
  if (!store.indexNames.contains(keyPath)) {
    store.createIndex(keyPath, keyPath, INDEX_OPTIONS);
  }
};

const AUDIO_MEM_LIMIT = 3;
// These in-memory maps front IndexedDB, so cap their size: a long session should not retain every record ever seen.
const TRACK_MEM_LIMIT = 500;
const LYRICS_MEM_LIMIT = 100;
const ARTIST_MEM_LIMIT = 100;

type StoreId = "tracks" | "audio" | "lyrics" | "artists";

// Retain the newest writes; insertion order is iteration order for maps, so the first key is the oldest one.
function keepRecent<T>(
  map: Map<string, T>,
  key: string,
  value: T,
  limit: number,
): void {
  map.delete(key);
  map.set(key, value);
  while (map.size > limit) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function requestValue<T>(request: IDBRequest<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    request.onsuccess = () => resolve(request.result ?? fallback);
    request.onerror = () => resolve(fallback);
  });
}

function commitWrite<T>(
  request: IDBRequest<T>,
  swallowErrors: boolean,
): Promise<void> {
  return new Promise<void>((done, fail) => {
    request.onsuccess = () => done();
    request.onerror = () => (swallowErrors ? done() : fail(request.error));
  });
}

/** Walks a cursor; `onError` value resolves when the walk fails. */
function scanStore<T>(
  store: IDBObjectStore,
  visit: (value: unknown) => void,
  onDone: () => T,
  onError: T,
): Promise<T> {
  return new Promise<T>((resolve) => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        visit(cursor.value);
        cursor.continue();
      } else {
        resolve(onDone());
      }
    };
    request.onerror = () => resolve(onError);
  });
}

const utf16Bytes = (value: unknown): number =>
  JSON.stringify(value || {}).length * 2;
const leastRecentFirst = (a: CachedAudioRecord, b: CachedAudioRecord): number =>
  (a.lastPlayedAt ?? a.savedAt) - (b.lastPlayedAt ?? b.savedAt);

function lyricsBytes(record: CachedLyricsRecord): number {
  if (record.providers) {
    let bytes = 0;
    for (const candidate of Object.values(record.providers))
      bytes += (candidate.lyrics?.content?.length || 0) * 2;
    return bytes;
  }
  return (record.rawLyrics?.length || 0) * 2;
}

function buildAirDb() {
  const core = {
    connection: null as Promise<IDBDatabase> | null,
    supported: typeof indexedDB !== "undefined",
    tracks: new Map<string, CachedTrackRecord>(),
    audio: new Map<string, CachedAudioRecord>(),
    lyrics: new Map<string, CachedLyricsRecord>(),
    artists: new Map<string, CachedArtistRecord>(),
  };

  const dropConnection = (): void => {
    core.connection = null;
  };

  const connect = (): Promise<IDBDatabase> => {
    if (!core.supported) {
      return Promise.reject(unavailableError());
    }
    if (core.connection) return core.connection;

    core.connection = new Promise<IDBDatabase>((resolve, reject) => {
      let opener: IDBOpenDBRequest;
      try {
        opener = indexedDB.open(DATABASE, SCHEMA_VERSION);
      } catch (error) {
        dropConnection();
        reject(error);
        return;
      }

      opener.onupgradeneeded = (upgradeEvent) => {
        const database = opener.result;
        if (!database.objectStoreNames.contains("tracks")) {
          const tracksStore = database.createObjectStore("tracks", {
            keyPath: "id",
          });
          tracksStore.createIndex("savedAt", "savedAt", { unique: false });
        }
        if (!database.objectStoreNames.contains("audio")) {
          const audioStore = database.createObjectStore("audio", {
            keyPath: "trackId",
          });
          addIndex(audioStore, "savedAt");
          addIndex(audioStore, "byteSize");
          addIndex(audioStore, "lastPlayedAt");
        } else {
          const audioStore = opener.transaction?.objectStore("audio");
          if (audioStore) addIndex(audioStore, "lastPlayedAt");
        }
        if (!database.objectStoreNames.contains("lyrics")) {
          const lyricsStore = database.createObjectStore("lyrics", {
            keyPath: "trackId",
          });
          addIndex(lyricsStore, "lastCheckedAt");
          addIndex(lyricsStore, "syncLevel");
        } else if (upgradeEvent.oldVersion < 4) {
          // wipe the old lyrics store when upgrading to schema v4
          try {
            opener.transaction?.objectStore("lyrics").clear();
          } catch {
            // store may already be mid-teardown
          }
        }
        if (!database.objectStoreNames.contains("artists")) {
          const artistsStore = database.createObjectStore("artists", {
            keyPath: "id",
          });
          addIndex(artistsStore, "lastCheckedAt");
        }
      };

      opener.onsuccess = () => {
        const database = opener.result;
        database.onclose = dropConnection;
        database.onversionchange = () => {
          try {
            database.close();
          } catch {
            // already closed
          }
          dropConnection();
        };
        database.onerror = dropConnection;
        resolve(database);
      };
      opener.onerror = () => {
        dropConnection();
        reject(opener.error);
      };
      opener.onblocked = dropConnection;
    });

    return core.connection;
  };

  // Runs one IndexedDB transaction, retries once with a fresh connection, and never leaks an unhandled rejection.
  const transact = async <T>(
    targetStore: StoreId,
    txMode: IDBTransactionMode,
    runOp: (objectStore: IDBObjectStore) => Promise<T>,
  ): Promise<T | null> => {
    if (!core.supported) return null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const database = await connect();
        return await new Promise<T>((settleOk, settleErr) => {
          try {
            const tx = database.transaction(targetStore, txMode);
            tx.onerror = () => settleErr(tx.error);
            tx.onabort = () => settleErr(new Error("tx aborted"));
            runOp(tx.objectStore(targetStore)).then(settleOk, settleErr);
          } catch (error) {
            settleErr(error);
          }
        });
      } catch {
        dropConnection();
        if (attempt === 0) continue;
      }
    }
    return null;
  };

  const readRecord = <T>(storeName: StoreId, key: string): Promise<T | null> =>
    transact(storeName, "readonly", (store) =>
      requestValue(store.get(key) as IDBRequest<T>, null as unknown as T),
    );

  const readKeys = (storeName: StoreId): Promise<IDBValidKey[] | null> =>
    transact(storeName, "readonly", (store) =>
      requestValue(
        store.getAllKeys() as IDBRequest<IDBValidKey[]>,
        [] as IDBValidKey[],
      ),
    );

  const keepAudio = (trackId: string, record: CachedAudioRecord): void => {
    keepRecent(core.audio, trackId, record, AUDIO_MEM_LIMIT);
  };

  const normalizeTrack = (record: CachedTrackRecord): CachedTrackRecord => ({
    ...record,
    artists: formatArtistNames(record.artists as never),
    artistList: record.artistList
      ?.map((artist) => ({
        id: artist.id ?? "",
        name: formatArtistNames(artist as never),
      }))
      .filter((artist) => artist.name),
  });

  const api = {
    getTrack: async (id: string): Promise<CachedTrackRecord | null> => {
      const cached = core.tracks.get(id);
      if (cached)
        return {
          ...cached,
          artists: formatArtistNames(cached.artists as never),
        };
      const stored = await readRecord<CachedTrackRecord>("tracks", id);
      if (stored) {
        const clean = normalizeTrack(stored);
        keepRecent(core.tracks, id, clean, TRACK_MEM_LIMIT);
        return clean;
      }
      const fallback = core.tracks.get(id);
      return fallback
        ? { ...fallback, artists: formatArtistNames(fallback.artists as never) }
        : null;
    },

    putTrack: async (trackInfo: TrackInfo): Promise<void> => {
      const trackRecord: CachedTrackRecord = {
        id: trackInfo.id,
        title: trackInfo.title,
        artists: formatArtistNames(trackInfo.artists as never),
        artistId: trackInfo.artistId,
        artistList: trackInfo.artistList?.map(({ id, name }) => ({
          id,
          name,
        })),
        albumTitle: trackInfo.album?.title,
        albumId: trackInfo.album?.id,
        coverUrl: trackInfo.coverUrl,
        durationMs: trackInfo.durationMs,
        savedAt: Date.now(),
      };
      keepRecent(core.tracks, trackInfo.id, trackRecord, TRACK_MEM_LIMIT);
      await transact("tracks", "readwrite", (store) =>
        commitWrite(store.put(trackRecord), false),
      );
    },

    getTotalTrackBytes: async (): Promise<number> => {
      const stored = await transact("tracks", "readonly", (store) => {
        let total = 0;
        return scanStore(
          store,
          (value) => {
            total += utf16Bytes(value);
          },
          () => total,
          0,
        );
      });
      if (stored !== null && stored !== undefined) return stored;
      let total = 0;
      for (const item of core.tracks.values()) total += utf16Bytes(item);
      return total;
    },

    getAudio: async (trackId: string): Promise<CachedAudioRecord | null> => {
      const cached = core.audio.get(trackId);
      if (cached) {
        keepAudio(trackId, cached);
        return cached;
      }
      const stored = await readRecord<CachedAudioRecord>("audio", trackId);
      if (stored) {
        keepAudio(trackId, stored);
        return stored;
      }
      return core.audio.get(trackId) || null;
    },

    putAudio: async (
      trackId: string,
      blob: Blob,
      mimeType: string,
      playedAt?: number,
    ): Promise<void> => {
      const existingAudio = core.audio.get(trackId);
      const now = Date.now();
      const audioRecord: CachedAudioRecord = {
        trackId,
        blob,
        mimeType,
        byteSize: blob.size,
        savedAt: existingAudio?.savedAt ?? now,
        lastPlayedAt: playedAt ?? now,
      };
      keepAudio(trackId, audioRecord);
      await transact("audio", "readwrite", (store) =>
        commitWrite(store.put(audioRecord), false),
      );
    },

    touchAudio: async (trackId: string): Promise<void> => {
      const audioEntry = await api.getAudio(trackId);
      if (!audioEntry) return;
      audioEntry.lastPlayedAt = Date.now();
      keepAudio(trackId, audioEntry);
      await transact("audio", "readwrite", (store) =>
        commitWrite(store.put(audioEntry), true),
      );
    },

    getOldestAudioRecords: async (): Promise<CachedAudioRecord[]> => {
      const stored = await transact("audio", "readonly", (store) => {
        const storedRecords: CachedAudioRecord[] = [];
        return scanStore(
          store,
          (value) => {
            storedRecords.push(value as CachedAudioRecord);
          },
          () => storedRecords.sort(leastRecentFirst),
          [],
        );
      });
      if (stored && stored.length > 0) return stored;
      return Array.from(core.audio.values()).sort(leastRecentFirst);
    },

    listAudioEntries: async (): Promise<CachedAudioEntry[]> => {
      const stored = await transact("audio", "readonly", (store) => {
        const audioEntries: CachedAudioEntry[] = [];
        return scanStore(
          store,
          (value) => {
            const audioRecord = value as CachedAudioRecord;
            audioEntries.push({
              trackId: audioRecord.trackId,
              byteSize: audioRecord.byteSize,
              savedAt: audioRecord.savedAt,
              lastPlayedAt: audioRecord.lastPlayedAt,
            });
          },
          () => audioEntries,
          [],
        );
      });
      return stored ?? [];
    },

    hasAudio: async (trackId: string): Promise<boolean> => {
      if (core.audio.has(trackId)) return true;
      const stored = await transact(
        "audio",
        "readonly",
        (store) =>
          new Promise<boolean>((resolve) => {
            const request = store.count(IDBKeyRange.only(trackId));
            request.onsuccess = () => resolve(request.result > 0);
            request.onerror = () => resolve(false);
          }),
      );
      return stored ?? core.audio.has(trackId);
    },

    deleteAudio: async (trackId: string): Promise<void> => {
      core.audio.delete(trackId);
      await transact("audio", "readwrite", (store) =>
        commitWrite(store.delete(trackId), true),
      );
    },

    listAudioIds: async (): Promise<string[]> => {
      const keys = await readKeys("audio");
      const stored = keys ? keys.map((key) => String(key)) : null;
      return stored ?? Array.from(core.audio.keys());
    },

    deleteLyrics: async (trackId: string): Promise<void> => {
      core.lyrics.delete(trackId);
      await transact("lyrics", "readwrite", (store) =>
        commitWrite(store.delete(trackId), true),
      );
    },

    getTotalAudioBytes: async (): Promise<number> => {
      const stored = await transact("audio", "readonly", (store) => {
        let total = 0;
        return scanStore(
          store,
          (value) => {
            const record = value as CachedAudioRecord;
            total += record.byteSize || record.blob?.size || 0;
          },
          () => total,
          0,
        );
      });
      if (stored !== null && stored !== undefined) return stored;
      let total = 0;
      for (const item of core.audio.values()) total += item.byteSize || 0;
      return total;
    },

    getLyrics: async (trackId: string): Promise<CachedLyricsRecord | null> => {
      const cached = core.lyrics.get(trackId);
      if (cached) return cached;
      const stored = await readRecord<CachedLyricsRecord>("lyrics", trackId);
      if (stored) {
        if (!stored.providers) {
          stored.providers = {};
          if (stored.candidate)
            stored.providers[stored.candidate.provider.toLowerCase().trim()] =
              stored.candidate;
          if (stored.availableProviders) {
            for (const option of stored.availableProviders) {
              if (option.candidate)
                stored.providers[option.provider.toLowerCase().trim()] =
                  option.candidate;
            }
          }
        }
        keepRecent(core.lyrics, trackId, stored, LYRICS_MEM_LIMIT);
        return stored;
      }
      return core.lyrics.get(trackId) || null;
    },

    putLyrics: async (incoming: CachedLyricsRecord): Promise<void> => {
      const providers: Record<string, Candidate> = { ...incoming.providers };
      if (incoming.candidate) mergeProvider(providers, incoming.candidate);
      if (incoming.availableProviders) {
        for (const option of incoming.availableProviders) {
          if (option.candidate) mergeProvider(providers, option.candidate);
        }
      }
      const validCandidates = Object.values(providers).filter(cacheableLyrics);
      if (validCandidates.length === 0) return;
      const providerOptions: ProviderOption[] = validCandidates
        .map((candidate) => ({
          provider: candidate.provider,
          syncLevel: candidate.syncLevel,
          quality: candidate.quality.total,
          candidate,
        }))
        .sort((a, b) => compareCandidates(a.candidate, b.candidate));
      const primary =
        incoming.candidate && cacheableLyrics(incoming.candidate)
          ? incoming.candidate
          : providerOptions[0]!.candidate;
      const sanitized: CachedLyricsRecord = {
        ...incoming,
        syncLevel: primary.syncLevel,
        quality: primary.quality.total,
        activeProvider: primary.provider,
        rawLyrics: primary.lyrics.content,
        rawFormat: primary.lyrics.format,
        candidate: primary,
        providers,
        availableProviders: providerOptions,
      };
      keepRecent(core.lyrics, incoming.trackId, sanitized, LYRICS_MEM_LIMIT);
      await transact("lyrics", "readwrite", (store) =>
        commitWrite(store.put(sanitized), false),
      );
    },

    updateLyricsChecked: async (trackId: string): Promise<void> => {
      const storedLyrics = await api.getLyrics(trackId);
      if (!storedLyrics) return;
      storedLyrics.lastCheckedAt = Date.now();
      delete storedLyrics.stale;
      await api.putLyrics(storedLyrics);
    },

    markLyricsStale: async (trackIds: string[]): Promise<void> => {
      for (const idToMark of trackIds) {
        const storedLyrics = await api.getLyrics(idToMark);
        if (!storedLyrics || storedLyrics.stale) continue;
        await api.putLyrics({
          ...storedLyrics,
          stale: true,
          lastCheckedAt: 1,
        });
      }
    },

    markAllLyricsStale: async (): Promise<void> => {
      const keys = await readKeys("lyrics");
      await api.markLyricsStale(
        keys ? keys.map(String) : Array.from(core.lyrics.keys()),
      );
    },

    getTotalLyricsBytes: async (): Promise<number> => {
      const stored = await transact("lyrics", "readonly", (store) => {
        let total = 0;
        return scanStore(
          store,
          (value) => {
            total += lyricsBytes(value as CachedLyricsRecord);
          },
          () => total,
          0,
        );
      });
      if (stored !== null && stored !== undefined) return stored;
      let total = 0;
      for (const item of core.lyrics.values()) total += lyricsBytes(item);
      return total;
    },

    getArtist: async (id: string): Promise<CachedArtistRecord | null> => {
      const cached = core.artists.get(id);
      if (cached) return cached;
      const stored = await readRecord<CachedArtistRecord>("artists", id);
      if (stored) {
        keepRecent(core.artists, id, stored, ARTIST_MEM_LIMIT);
        return stored;
      }
      return core.artists.get(id) || null;
    },

    putArtist: async (record: CachedArtistRecord): Promise<void> => {
      keepRecent(core.artists, record.id, record, ARTIST_MEM_LIMIT);
      await transact("artists", "readwrite", (store) =>
        commitWrite(store.put(record), false),
      );
    },

    updateArtistChecked: async (id: string): Promise<void> => {
      const storedArtist = await api.getArtist(id);
      if (!storedArtist) return;
      storedArtist.lastCheckedAt = Date.now();
      await api.putArtist(storedArtist);
    },

    getTotalArtistBytes: async (): Promise<number> => {
      const stored = await transact("artists", "readonly", (store) => {
        let total = 0;
        return scanStore(
          store,
          (value) => {
            total += utf16Bytes((value as CachedArtistRecord).data);
          },
          () => total,
          0,
        );
      });
      if (stored !== null && stored !== undefined) return stored;
      let total = 0;
      for (const item of core.artists.values()) total += utf16Bytes(item.data);
      return total;
    },

    clearStore: async (storeName: StoreId): Promise<void> => {
      if (storeName === "tracks") core.tracks.clear();
      if (storeName === "audio") core.audio.clear();
      if (storeName === "lyrics") core.lyrics.clear();
      if (storeName === "artists") core.artists.clear();
      await transact(storeName, "readwrite", (store) =>
        commitWrite(store.clear(), true),
      );
    },

    close: async (): Promise<void> => {
      if (!core.connection) return;
      try {
        const database = await core.connection;
        database.close();
      } catch {
        // already closed
      }
      dropConnection();
    },

    clearAll: async (): Promise<void> => {
      core.tracks.clear();
      core.audio.clear();
      core.lyrics.clear();
      core.artists.clear();
      await api.clearStore("audio");
      await api.clearStore("tracks");
      await api.clearStore("lyrics");
      await api.clearStore("artists");
    },
  };

  return Object.assign(api, {
    // exposed for tests that assert the memory-map bounds
    memTracks: core.tracks,
    memAudio: core.audio,
    memLyrics: core.lyrics,
    memArtists: core.artists,
  });
}

export const airDb = buildAirDb();
