import { airDb as db } from "@/shared/storage/airDb";
import { useLocalLibraryStore as useLocalLibrary } from "@/features/library/local/store/localLibraryStore";
import { useSavedTracksStore as useSavedTracks } from "@/features/library/saved/store/savedTracksStore";
import { useCachedTracksStore as useCachedTracks } from "@/features/library/cached/store/cachedTracksStore";
import {
  audioCache as audioStore,
  DEFAULT_AUDIO_CACHE_LIMIT_BYTES,
  MIN_AUDIO_CACHE_LIMIT_BYTES,
} from "@/shared/storage/audioCache";
import { queryCache as queries } from "@/shared/cache/queryCache";
import {
  clearPersistedScreenCache as clearPersistedScreens,
  clearScreenCache as clearScreens,
} from "@/shared/cache/screenCache";
import {
  lyricsCache as lyricCache,
  removeStoredLyrics as dropStoredLyrics,
} from "@/features/lyrics";
import { clearCoverRegistry as clearCovers } from "@/features/covers";
import { useSearchHistoryStore as useSearchHistory } from "@/features/search/store/searchHistoryStore";
import { debouncedStorage as baseStorage } from "@/shared/utils/storage";

/**
 * Storage management: what Air keeps on disk, clearing caches by category,
 * storage analytics for Settings, and the custom cache-location bridge.
 * Auth/locale keys always survive a cache clear.
 */

export { DEFAULT_AUDIO_CACHE_LIMIT_BYTES, MIN_AUDIO_CACHE_LIMIT_BYTES };

const browserWindow = (): Window | null =>
  typeof window === "undefined" ? null : window;

export const getAudioCacheLimitBytes = (): number => audioStore.getLimitBytes();

export const setAudioCacheLimitBytes = async (bytes: number): Promise<void> => {
  await audioStore.setLimitBytes(bytes);
};

// auth/locale keys must survive cache clears.
const PROTECTED_KEYS = new Set([
  "air_access_token",
  "air_refresh_token",
  "air_auth_session",
  "air_locale",
  "theme",
]);

export type StorageCategoryId =
  "covers" | "audio" | "lyrics" | "metadata" | "local" | "liked" | "shared";
export type StorageCategoryGroup = "music" | "cache";

export const LIBRARY_CATEGORY_IDS: ReadonlySet<StorageCategoryId> = new Set([
  "local",
  "liked",
  "shared",
]);

export interface StorageCategoryItem {
  readonly id: StorageCategoryId;
  readonly labelKey: string;
  readonly bytes: number;
  readonly count?: number;
  readonly color: string;
  readonly group: StorageCategoryGroup;
}

export interface StorageAnalytics {
  readonly categories: StorageCategoryItem[];
  readonly totalBytes: number;
  readonly musicBytes: number;
  readonly freeBytes?: number;
  readonly audioCacheLimitBytes?: number;
  readonly deviceQuotaBytes?: number;
  readonly deviceUsageBytes?: number;
  readonly deviceUsagePercent?: number;
  readonly cachePath?: string;
}

const COVER_PREFIXES = [
  "air:playlist-covers",
  "air:cover:",
  "air:cache:",
] as const;
const SEARCH_PREFIXES = [
  "air:search:",
  "air:query:",
  "air_search_",
  "search-cache",
] as const;
const METADATA_PREFIXES = ["air:artist:", ...SEARCH_PREFIXES] as const;

function listStorageKeys(): string[] {
  const win = browserWindow();
  if (!win?.localStorage) return [];
  const keys: string[] = [];
  for (let index = 0; index < win.localStorage.length; index += 1) {
    const key = win.localStorage.key(index);
    if (key) keys.push(key);
  }
  return keys;
}

function dropKeysMatching(matches: (key: string) => boolean): void {
  const store = browserWindow()?.localStorage;
  if (!store) return;
  for (const key of listStorageKeys()) {
    if (matches(key)) store.removeItem(key);
  }
}

const startsWithAny = (key: string, prefixes: readonly string[]): boolean =>
  prefixes.some((prefix) => key.startsWith(prefix));

function wipeSearchHistory(): void {
  try {
    useSearchHistory.getState().clearHistory();
    baseStorage.removeItem("air_search_history");
    baseStorage.flush();
  } catch {
    // best-effort in non-store environments
  }
}

async function wipeCoverCaches(): Promise<void> {
  const win = browserWindow();
  if (win && "caches" in win) {
    try {
      const keys = await win.caches.keys();
      await Promise.all(keys.map((entry) => win.caches.delete(entry)));
    } catch {
      // best-effort cache cleanup
    }
  }
  dropKeysMatching((key) => startsWithAny(key, COVER_PREFIXES));
}

/** Clears cached network responses and cover image caches stored in CacheStorage and localStorage. */
export const clearMediaAndCoverCache = async (): Promise<void> => {
  clearCovers();
  await wipeCoverCaches();
};

/** Clears search query caches and cached catalog lookups. */
export const clearSearchAndQueryCache = async (): Promise<void> => {
  queries.clear();
  clearScreens();
  wipeSearchHistory();
  dropKeysMatching(
    (key) =>
      startsWithAny(key, SEARCH_PREFIXES) || key === "air_search_history",
  );
};

/** Clears temporary application cache while preserving auth and user settings. */
export const clearApplicationCacheSafely = async (): Promise<void> => {
  clearCovers();
  wipeSearchHistory();
  await Promise.all([clearMediaAndCoverCache(), clearSearchAndQueryCache()]);
  dropKeysMatching(
    (key) =>
      !PROTECTED_KEYS.has(key) &&
      (key.startsWith("air:") ||
        key.startsWith("lyrics-storage") ||
        key === "player-temp"),
  );
};

const COVER_CACHE_NAME = "air-covers-v2";
const COVER_SAMPLE_LIMIT = 20;

async function responseByteSize(response: Response): Promise<number> {
  const contentLength = response.headers.get("content-length");
  if (contentLength) return Number.parseInt(contentLength, 10) || 0;
  const blob = await response.clone().blob();
  return blob.size;
}

// approximates cover cache size in serviceworker storage: sample up to 20 entries to avoid main-thread jank
async function coverCacheUsage(): Promise<{ bytes: number; count: number }> {
  const win = browserWindow();
  if (!win || !("caches" in win)) {
    return { bytes: 0, count: 0 };
  }
  try {
    if (!(await win.caches.has(COVER_CACHE_NAME))) {
      return { bytes: 0, count: 0 };
    }
    const cache = await win.caches.open(COVER_CACHE_NAME);
    const requests = await cache.keys();
    const total = requests.length;
    if (total === 0) return { bytes: 0, count: 0 };
    const sampleLimit = Math.min(total, COVER_SAMPLE_LIMIT);
    let sampleBytes = 0;
    for (let index = 0; index < sampleLimit; index += 1) {
      const response = await cache.match(requests[index]!);
      if (response) sampleBytes += await responseByteSize(response);
    }
    const average = sampleLimit > 0 ? sampleBytes / sampleLimit : 0;
    return { bytes: Math.round(average * total), count: total };
  } catch {
    return { bytes: 0, count: 0 };
  }
}

interface ElectronCacheStats {
  readonly cacheSize: number;
  readonly httpCacheSize: number;
  readonly codeCacheSize: number;
  readonly serviceWorkerSize: number;
  readonly indexedDbSize: number;
  readonly localStorageSize: number;
  readonly blobStorageSize: number;
  readonly cachePath: string;
}

function getBridge() {
  const win = browserWindow();
  return win ? win.airElectron : null;
}

function reconcileBytes(
  measured: number,
  diskTotal: number,
  floorBytes: number,
  hasMeasured: boolean,
): number {
  if (!hasMeasured) return measured;
  if (measured > 0) return Math.max(measured, diskTotal);
  return diskTotal > floorBytes ? diskTotal : 0;
}

const CATEGORY_TABLE: Array<
  [StorageCategoryId, string, string, StorageCategoryGroup]
> = [
  ["covers", "settings.storage.categories.covers", "#06B6D4", "cache"],
  ["audio", "settings.storage.categories.audio", "#8B5CF6", "cache"],
  ["lyrics", "settings.storage.categories.lyrics", "#EC4899", "cache"],
  ["metadata", "settings.storage.categories.metadata", "#F59E0B", "cache"],
  ["local", "settings.storage.categories.local", "#047857", "music"],
  ["liked", "settings.storage.categories.liked", "#34D399", "music"],
  ["shared", "settings.storage.categories.shared", "#6EE7B7", "music"],
];

export const getStorageAnalytics = async (): Promise<StorageAnalytics> => {
  let audioSize = 0;
  let coverSize = 0;
  let coverFiles = 0;
  let lyricsSize = 0;
  let metadataSize = 0;
  let cacheDir = "";
  let localSize = 0;
  let localFiles = 0;
  let likedSize = 0;
  let likedFiles = 0;
  let sharedSize = 0;
  let sharedFiles = 0;
  let freeBytes: number | undefined;

  const bridge = getBridge();
  let diskStats: ElectronCacheStats | null = null;
  if (bridge?.getCacheStats) {
    try {
      diskStats = await bridge.getCacheStats();
      if (diskStats.cachePath) cacheDir = diskStats.cachePath;
    } catch {
      // analytics are best-effort
    }
  }

  try {
    audioSize =
      (await db.getTotalTrackBytes()) + (await db.getTotalAudioBytes());
  } catch {
    // leave at zero
  }
  const indexedDbBytes = diskStats?.indexedDbSize ?? 0;
  if (indexedDbBytes > 0) {
    audioSize = reconcileBytes(
      audioSize,
      indexedDbBytes + (diskStats!.blobStorageSize || 0),
      2 * 1024 * 1024,
      true,
    );
  }

  try {
    const coverStats = await coverCacheUsage();
    coverSize = coverStats.bytes;
    coverFiles = coverStats.count;
  } catch {
    // leave at zero
  }
  const swBytes = diskStats?.serviceWorkerSize ?? 0;
  if (swBytes > 0) {
    coverSize = reconcileBytes(coverSize, swBytes, 1024 * 1024, coverSize > 0);
  }

  try {
    lyricsSize = (await db.getTotalLyricsBytes()) + lyricCache.getStats().bytes;
  } catch {
    // leave at zero
  }
  try {
    metadataSize += await db.getTotalArtistBytes();
  } catch {
    // leave at zero
  }

  for (const key of listStorageKeys()) {
    const size = (key.length + (localStorage.getItem(key) || "").length) * 2;
    if (startsWithAny(key, COVER_PREFIXES.slice(0, 2))) coverSize += size;
    else if (
      startsWithAny(key, SEARCH_PREFIXES) ||
      key === "air_search_history"
    ) {
      metadataSize += size;
    } else if (key.startsWith("air:artist:")) metadataSize += size;
    else if (key.startsWith("lyrics-storage")) lyricsSize += size;
  }

  if (bridge?.localTracksUsage) {
    try {
      const localUsage = await bridge.localTracksUsage();
      localSize = localUsage.bytes;
      localFiles = localUsage.count;
    } catch {
      // leave at zero
    }
  }

  if (bridge?.savedTracksUsage) {
    try {
      const savedIds = useSavedTracks
        .getState()
        .records.map((entry) => entry.trackId);
      const [savedUsage, claimed] = await Promise.all([
        bridge.savedTracksUsage(),
        savedIds.length > 0 && bridge.savedTracksUsageOf
          ? bridge.savedTracksUsageOf(savedIds)
          : Promise.resolve({ count: 0, bytes: 0 }),
      ]);
      likedSize = claimed.bytes;
      likedFiles = claimed.count;
      sharedFiles = Math.max(0, savedUsage.count - claimed.count);
      sharedSize =
        sharedFiles > 0 ? Math.max(0, savedUsage.bytes - likedSize) : 0;
      if (savedUsage.freeBytes !== null) freeBytes = savedUsage.freeBytes;
    } catch {
      // leave at zero
    }
  }

  let quotaBytes: number | undefined;
  let usageBytes: number | undefined;
  let usagePercent: number | undefined;
  if (typeof navigator !== "undefined" && navigator.storage) {
    const storageManager = navigator.storage;
    try {
      const estimate = await storageManager.estimate();
      quotaBytes = estimate.quota;
      usageBytes = estimate.usage;
      if (quotaBytes && quotaBytes > 0 && usageBytes !== undefined) {
        usagePercent = Math.min(
          100,
          Math.max(0.01, (usageBytes / quotaBytes) * 100),
        );
      }
    } catch {
      // leave quota unset
    }
  }

  const amounts: Partial<
    Record<StorageCategoryId, { bytes: number; count?: number }>
  > = {
    covers: { bytes: coverSize, count: coverFiles },
    audio: { bytes: audioSize },
    lyrics: { bytes: lyricsSize },
    metadata: { bytes: metadataSize },
    local: { bytes: localSize, count: localFiles },
    liked: { bytes: likedSize, count: likedFiles },
    shared: { bytes: sharedSize, count: sharedFiles },
  };
  const categories: StorageCategoryItem[] = CATEGORY_TABLE.map(
    ([id, labelKey, color, group]) => ({
      id,
      labelKey,
      color,
      group,
      ...amounts[id]!,
    }),
  );

  const sumBytes = (list: StorageCategoryItem[]) =>
    list.reduce((total, item) => total + item.bytes, 0);
  const totalBytes = sumBytes(
    categories.filter((item) => !LIBRARY_CATEGORY_IDS.has(item.id)),
  );
  const musicBytes = sumBytes(
    categories.filter((item) => item.group === "music"),
  );

  return {
    categories,
    totalBytes,
    musicBytes,
    ...(freeBytes !== undefined ? { freeBytes } : {}),
    audioCacheLimitBytes: audioStore.getLimitBytes(),
    deviceQuotaBytes: quotaBytes,
    deviceUsageBytes: usageBytes,
    deviceUsagePercent: usagePercent,
    cachePath: cacheDir,
  };
};

/** Clears the chosen categories cleanly while maintaining the user session. */
export const clearStorageCategories = async (
  categoryIds: StorageCategoryId[],
): Promise<void> => {
  const chosen = new Set(categoryIds);

  if (chosen.has("local")) {
    await useLocalLibrary.getState().removeAll();
  }

  const allContent =
    chosen.has("audio") &&
    chosen.has("covers") &&
    chosen.has("lyrics") &&
    chosen.has("metadata");

  const bridge = getBridge();
  if (chosen.has("audio")) {
    audioStore.invalidate();
    await db.clearStore("audio");
    await db.clearStore("tracks");
    if (allContent) await db.close();
    if (bridge?.clearAudioCache) await bridge.clearAudioCache(allContent);
  }

  if (chosen.has("covers")) {
    await wipeCoverCaches();
    if (bridge?.clearCoversCache) await bridge.clearCoversCache();
  }

  if (chosen.has("lyrics")) {
    lyricCache.clear();
    await db.clearStore("lyrics");
    dropKeysMatching(
      (key) => key === "lyrics-storage" || key.startsWith("air_lyrics_"),
    );
  }

  if (chosen.has("metadata")) {
    await db.clearStore("artists");
    clearPersistedScreens();
    wipeSearchHistory();
    dropKeysMatching(
      (key) =>
        startsWithAny(key, METADATA_PREFIXES) || key === "air_search_history",
    );
  }

  if (bridge?.clearHttpCache) await bridge.clearHttpCache();
};

export const removeTrackFromCache = async (trackId: string): Promise<void> => {
  await useCachedTracks.getState().remove(trackId);
  await dropStoredLyrics(trackId);
  await refreshStorageAnalytics(true).catch(() => null);
};

export const openCacheFolder = async (): Promise<boolean> => {
  const bridge = getBridge();
  return bridge?.openCacheFolder ? bridge.openCacheFolder() : false;
};

export interface StorageLocation {
  readonly custom: boolean;
  readonly dir: string;
  readonly unavailable: boolean;
  readonly result: { ok: boolean; to: string | null } | null;
}

export type LocationPlanStatus =
  "ok" | "same" | "nested" | "unwritable" | "no-space" | "cancelled";

export interface LocationPlan {
  readonly status: LocationPlanStatus;
  readonly target: string | null;
  readonly bytes: number;
  readonly freeBytes: number | null;
  readonly existing: boolean;
}

const CANCELLED_PLAN: LocationPlan = {
  status: "cancelled",
  target: null,
  bytes: 0,
  freeBytes: null,
  existing: false,
};
const DEFAULT_LOCATION: StorageLocation = {
  custom: false,
  dir: "",
  unavailable: false,
  result: null,
};

export const getStorageLocation = async (): Promise<StorageLocation> => {
  const bridge = getBridge();
  if (!bridge?.getStorageLocation) return DEFAULT_LOCATION;
  return bridge.getStorageLocation().catch(() => DEFAULT_LOCATION);
};

export const pickStorageLocation = async (): Promise<LocationPlan> => {
  const bridge = getBridge();
  if (!bridge?.pickStorageLocation) return CANCELLED_PLAN;
  return (await bridge
    .pickStorageLocation()
    .catch(() => CANCELLED_PLAN)) as LocationPlan;
};

export const planStorageReset = async (): Promise<LocationPlan> => {
  const bridge = getBridge();
  if (!bridge?.planStorageReset) return CANCELLED_PLAN;
  return (await bridge
    .planStorageReset()
    .catch(() => CANCELLED_PLAN)) as LocationPlan;
};

export const applyStorageLocation = async (
  target: string | null,
): Promise<string> => {
  const bridge = getBridge();
  if (!bridge?.applyStorageLocation) return "cancelled";
  return bridge.applyStorageLocation(target).catch(() => "cancelled");
};

export const openDownloadsFolder = async (): Promise<boolean> => {
  const bridge = getBridge();
  return bridge?.savedTracksOpenFolder ? bridge.savedTracksOpenFolder() : false;
};

export const formatStorageBytes = (bytes: number): string => {
  if (bytes <= 0 || !Number.isFinite(bytes)) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const units: Array<[string, number]> = [
    ["KB", 1024],
    ["MB", 1024 ** 2],
    ["GB", 1024 ** 3],
  ];
  for (const [unit, factor] of units) {
    const value = bytes / factor;
    if (value < 1024 || unit === "GB") {
      return `${value.toFixed(unit === "GB" ? 2 : 1)} ${unit}`;
    }
  }
  return "0 B";
};

const CACHE_ANALYTICS_STORAGE_KEY = "air_cached_storage_analytics";

function loadCachedAnalytics(): StorageAnalytics | null {
  const session = browserWindow()?.sessionStorage;
  if (!session) return null;
  try {
    const raw = session.getItem(CACHE_ANALYTICS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StorageAnalytics) : null;
  } catch {
    return null;
  }
}

function saveCachedAnalytics(data: StorageAnalytics): void {
  const session = browserWindow()?.sessionStorage;
  if (!session) return;
  try {
    session.setItem(CACHE_ANALYTICS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // session storage is best-effort
  }
}

const analyticsState = {
  cached: null as StorageAnalytics | null,
  inflight: null as Promise<StorageAnalytics> | null,
  listeners: new Set<(data: StorageAnalytics) => void>(),
};
analyticsState.cached = loadCachedAnalytics();

export const subscribeStorageAnalytics = (
  listener: (data: StorageAnalytics) => void,
): (() => void) => {
  analyticsState.listeners.add(listener);
  return () => {
    analyticsState.listeners.delete(listener);
  };
};

export const forgetStorageAnalytics = (): void => {
  analyticsState.cached = null;
  const session = browserWindow()?.sessionStorage;
  if (!session) return;
  try {
    session.removeItem(CACHE_ANALYTICS_STORAGE_KEY);
  } catch {
    // best-effort
  }
};

export const getCachedStorageAnalytics = (): StorageAnalytics | null =>
  analyticsState.cached;

export const refreshStorageAnalytics = async (
  force = false,
): Promise<StorageAnalytics> => {
  if (analyticsState.inflight) {
    if (!force) return analyticsState.cached ?? analyticsState.inflight;
    await analyticsState.inflight.catch(() => null);
  }
  const request = getStorageAnalytics();
  analyticsState.inflight = request;
  try {
    const data = await request;
    analyticsState.cached = data;
    saveCachedAnalytics(data);
    for (const listener of analyticsState.listeners) listener(data);
    analyticsState.inflight = null;
    return data;
  } catch (error) {
    if (analyticsState.inflight === request) analyticsState.inflight = null;
    throw error;
  }
};

export const initBackgroundStorageAnalytics = (): void => {
  if (!browserWindow()) return;
  // non-blocking initial fetch 1.5s after launch
  setTimeout(() => {
    void refreshStorageAnalytics();
  }, 1500);
};

// automatically start in browser/electron
if (browserWindow()) {
  initBackgroundStorageAnalytics();
}
