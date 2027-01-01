import { airDb } from "./airDb";

/**
 * The on-device audio blob cache living in IndexedDB (see airDb).
 * Tracks live object URLs for the blobs handed to <audio> elements, remembers
 * which track ids are cached (with subscribers), and evicts oldest-first when
 * the user-configured byte budget is exceeded.
 */
export const AUDIO_CACHE_LIMIT_STORAGE_KEY = "air_audio_cache_limit_bytes";
export const DEFAULT_AUDIO_CACHE_LIMIT_BYTES = 3 * 1024 * 1024 * 1024;
export const MIN_AUDIO_CACHE_LIMIT_BYTES = 250 * 1024 * 1024;

const EVICTION_HEADROOM = 0.9;

type CachedIdsState = "idle" | "loading" | "ready";

interface CacheCore {
  /** object URLs currently handed out, by track id */
  liveUrls: Map<string, string>;
  /** bumped by a clear: downloads started before it must not write back */
  generation: number;
  cachedIds: Set<string>;
  cachedIdsState: CachedIdsState;
  cachedIdsEpoch: number;
  cachedIdsListeners: Set<() => void>;
}

function readLimitBytes(): number {
  if (typeof window === "undefined" || !window.localStorage) return DEFAULT_AUDIO_CACHE_LIMIT_BYTES;
  const raw = localStorage.getItem(AUDIO_CACHE_LIMIT_STORAGE_KEY);
  if (!raw) return DEFAULT_AUDIO_CACHE_LIMIT_BYTES;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return DEFAULT_AUDIO_CACHE_LIMIT_BYTES;
  return parsed === 0 ? 0 : Math.max(MIN_AUDIO_CACHE_LIMIT_BYTES, parsed);
}

function createAudioCache() {
  const core: CacheCore = {
    liveUrls: new Map(),
    generation: 0,
    cachedIds: new Set(),
    cachedIdsState: "idle",
    cachedIdsEpoch: 0,
    cachedIdsListeners: new Set(),
  };

  const notifyCachedIds = (): void => {
    for (const listener of core.cachedIdsListeners) listener();
  };

  const markCached = (trackId: string, cached: boolean): void => {
    core.cachedIdsEpoch += 1;
    if (cached === core.cachedIds.has(trackId)) return;
    if (cached) core.cachedIds.add(trackId);
    else core.cachedIds.delete(trackId);
    notifyCachedIds();
  };

  const revokeTrackUrl = (trackId: string): void => {
    const existing = core.liveUrls.get(trackId);
    if (!existing || typeof URL === "undefined" || !URL.revokeObjectURL) return;
    URL.revokeObjectURL(existing);
    core.liveUrls.delete(trackId);
  };

  const revokeAll = (): void => {
    if (typeof URL !== "undefined" && URL.revokeObjectURL) {
      for (const url of core.liveUrls.values()) URL.revokeObjectURL(url);
    }
    core.liveUrls.clear();
  };

  const loadCachedIds = async (): Promise<void> => {
    core.cachedIdsState = "loading";
    const epoch = core.cachedIdsEpoch;
    const ids = await airDb.listAudioIds().catch(() => [] as string[]);
    if (core.cachedIdsState !== "loading") return;
    if (epoch !== core.cachedIdsEpoch) {
      void loadCachedIds();
      return;
    }
    core.cachedIds = new Set(ids);
    core.cachedIdsState = "ready";
    notifyCachedIds();
  };

  const deleteAudio = async (trackId: string): Promise<void> => {
    revokeTrackUrl(trackId);
    await airDb.deleteAudio(trackId);
    markCached(trackId, false);
  };

  const cache = {
    currentGeneration(): number {
      return core.generation;
    },

    invalidate(): void {
      core.generation += 1;
      revokeAll();
      core.cachedIdsEpoch += 1;
      core.cachedIds.clear();
      core.cachedIdsState = "ready";
      notifyCachedIds();
    },

    isCached(trackId: string): boolean {
      return core.cachedIds.has(trackId);
    },

    subscribeCachedIds(listener: () => void): () => void {
      core.cachedIdsListeners.add(listener);
      if (core.cachedIdsState === "idle") void loadCachedIds();
      return () => {
        core.cachedIdsListeners.delete(listener);
      };
    },

    getLimitBytes(): number {
      return readLimitBytes();
    },

    async setLimitBytes(bytes: number): Promise<void> {
      if (typeof window !== "undefined" && window.localStorage) {
        const stored = bytes === 0 ? 0 : Math.max(MIN_AUDIO_CACHE_LIMIT_BYTES, bytes);
        localStorage.setItem(AUDIO_CACHE_LIMIT_STORAGE_KEY, String(stored));
      }
      await cache.enforceCacheLimit();
    },

    async enforceCacheLimit(customLimit?: number): Promise<number> {
      const limit = customLimit !== undefined ? customLimit : readLimitBytes();
      if (limit <= 0) return 0;
      const totalBytes = await airDb.getTotalAudioBytes();
      if (totalBytes <= limit) return 0;
      const bytesToEvict = totalBytes - Math.floor(limit * EVICTION_HEADROOM);
      let evictedBytes = 0;
      for (const item of await airDb.getOldestAudioRecords()) {
        if (evictedBytes >= bytesToEvict) break;
        await deleteAudio(item.trackId);
        evictedBytes += item.byteSize || item.blob?.size || 0;
      }
      return evictedBytes;
    },

    async getAudioSrc(trackId: string): Promise<string | null> {
      const live = core.liveUrls.get(trackId);
      if (live) {
        void airDb.touchAudio(trackId);
        return live;
      }
      const record = await airDb.getAudio(trackId);
      if (!record) return null;
      void airDb.touchAudio(trackId);
      if (typeof URL === "undefined" || !URL.createObjectURL) return null;
      const objectUrl = URL.createObjectURL(record.blob);
      core.liveUrls.set(trackId, objectUrl);
      return objectUrl;
    },

    async saveAudioBlob(trackId: string, blob: Blob, mimeType = "audio/ogg", generation?: number): Promise<boolean> {
      if (generation !== undefined && generation !== core.generation) return false;
      await airDb.putAudio(trackId, blob, mimeType);
      markCached(trackId, true);
      await cache.enforceCacheLimit();
      return true;
    },

    async saveAudioFromUrl(trackId: string, url: string, mimeType?: string): Promise<void> {
      try {
        const response = await fetch(url);
        if (!response.ok) return;
        const blob = await response.blob();
        await cache.saveAudioBlob(trackId, blob, mimeType || blob.type || "audio/ogg");
      } catch {
        // best-effort warm-up fetch; failures leave the cache untouched
      }
    },

    async hasAudio(trackId: string): Promise<boolean> {
      return airDb.hasAudio(trackId);
    },

    deleteAudio,
    revokeTrackUrl,
    revokeAll,
  };

  return cache;
}

export const audioCache = createAudioCache();