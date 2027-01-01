import { getAuthSession } from "./index";
import { writeScreenCache } from "@/shared/cache/screenCache";
import type { Track } from "@/shared/types";

/**
 * Renderer side of the userData cache file (electron/local-cache.ts).
 * Startup: merge the file into the existing local stores (never deleting
 * anything) so likes/playlists/feed paint instantly, then refresh in the
 * background via the normal loaders. Changes write through (debounced) on
 * library/auth changes. No passwords or tokens are ever included.
 */
const LOCAL_LIKES_KEY = "air_local_likes_v1";
const LOCAL_PLAYLISTS_KEY = "air_local_playlists_v1";
const PUSH_DELAY_MS = 600;

export interface LocalCachePayload {
  cachedSongs: unknown[];
  likedSongs: unknown[];
  playlists: unknown[];
  homeFeed?: unknown;
}

type LocalCacheBridge = NonNullable<Window["airElectron"]>["localCache"];

function cacheBridge(): LocalCacheBridge {
  return typeof window !== "undefined"
    ? window.airElectron?.localCache
    : undefined;
}

export function localCacheAccountKey(): string {
  try {
    return getAuthSession()?.user?.id ?? "local";
  } catch {
    return "local";
  }
}

/** signed-in accounts always cache under their own likes list, never the shared one */
function likesStorageKey(): string {
  const account = localCacheAccountKey();
  if (account === "local") return LOCAL_LIKES_KEY;
  return `${LOCAL_LIKES_KEY}:${account}`;
}

function readStoredArray(key: string): Record<string, unknown>[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
  } catch {
    return [];
  }
}

function itemId(item: Record<string, unknown>): string {
  return typeof item.id === "string" ? item.id : "";
}

/** saved items from the file are added first; the copies already on this PC win and keep their place */
function mergeById(
  existing: Record<string, unknown>[],
  incoming: Record<string, unknown>[],
): Record<string, unknown>[] {
  const byId = new Map<string, Record<string, unknown>>();
  for (const item of [...incoming, ...existing]) {
    const id = itemId(item);
    if (id) byId.set(id, item);
  }
  return Array.from(byId.values());
}

function isTrackLike(value: unknown): value is Track {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { id?: unknown }).id === "string"
  );
}

function isPlaylistLike(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as { id?: unknown }).id === "string"
  );
}

type CachedEntry = { track: Track; bytes: number; lastPlayedAt: number };

function isCachedEntry(value: unknown): value is CachedEntry {
  return (
    !!value &&
    typeof value === "object" &&
    isTrackLike((value as { track?: unknown }).track)
  );
}

let started = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

async function currentCachedSongs(): Promise<unknown[]> {
  try {
    const mod =
      await import("@/features/library/cached/store/cachedTracksStore");
    return mod.useCachedTracksStore.getState().items;
  } catch {
    /* cached-songs store not available: skip */
    return [];
  }
}

async function currentHomeFeed(): Promise<unknown> {
  try {
    const hm = await import("@/features/home/homeFeedService");
    const { readScreenCache } = await import("@/shared/cache/screenCache");
    return readScreenCache(hm.homeFeedCacheKey())?.data;
  } catch {
    /* feed service not available: skip */
    return undefined;
  }
}

async function collectPayload(): Promise<LocalCachePayload> {
  const likedSongs = readStoredArray(likesStorageKey()).filter(isTrackLike);
  const playlists = readStoredArray(LOCAL_PLAYLISTS_KEY);
  const cachedSongs = await currentCachedSongs();
  const homeFeed = await currentHomeFeed();
  const payload: LocalCachePayload = { cachedSongs, likedSongs, playlists };
  if (homeFeed) payload.homeFeed = homeFeed;
  return payload;
}

export function scheduleLocalCachePush(): void {
  const bridge = cacheBridge();
  if (!bridge) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void collectPayload()
      .then((payload) => bridge.set(localCacheAccountKey(), payload))
      .catch(() => undefined);
  }, PUSH_DELAY_MS);
}

function restoreLikes(slice: LocalCachePayload): boolean {
  const liked = (
    Array.isArray(slice.likedSongs) ? slice.likedSongs : []
  ).filter(isTrackLike);
  if (liked.length === 0) return false;
  try {
    const key = likesStorageKey();
    const before = readStoredArray(key);
    const merged = mergeById(
      before,
      liked as unknown as Record<string, unknown>[],
    );
    localStorage.setItem(key, JSON.stringify(merged));
    if (key !== LOCAL_LIKES_KEY) {
      localStorage.setItem(`${LOCAL_LIKES_KEY}:claimed_by`, localCacheAccountKey());
    }
    return merged.length !== before.length;
  } catch {
    /* storage unavailable: normal loaders still run */
    return false;
  }
}

function restorePlaylists(slice: LocalCachePayload): void {
  const saved = Array.isArray(slice.playlists) ? slice.playlists : [];
  const playlists = saved.filter(isPlaylistLike);
  if (playlists.length === 0) return;
  try {
    const merged = mergeById(readStoredArray(LOCAL_PLAYLISTS_KEY), playlists);
    localStorage.setItem(LOCAL_PLAYLISTS_KEY, JSON.stringify(merged));
  } catch {
    /* ignore */
  }
}

async function restoreHomeFeed(slice: LocalCachePayload): Promise<void> {
  if (!slice.homeFeed || typeof slice.homeFeed !== "object") return;
  const feed = slice.homeFeed as { sections?: unknown };
  if (!Array.isArray(feed.sections)) return;
  try {
    const hm = await import("@/features/home/homeFeedService");
    writeScreenCache(hm.homeFeedCacheKey(), feed);
  } catch {
    /* feed seed is best-effort */
  }
}

async function restoreCachedSongs(slice: LocalCachePayload): Promise<void> {
  if (!Array.isArray(slice.cachedSongs) || slice.cachedSongs.length === 0)
    return;
  try {
    const mod =
      await import("@/features/library/cached/store/cachedTracksStore");
    const items = slice.cachedSongs.filter(isCachedEntry);
    if (items.length > 0 && !mod.useCachedTracksStore.getState().loaded) {
      mod.useCachedTracksStore.setState({ items, loaded: true });
    }
  } catch {
    /* best-effort */
  }
}

export async function initLocalCache(): Promise<void> {
  if (started || typeof window === "undefined") return;
  started = true;
  const bridge = cacheBridge();
  if (!bridge) return;
  try {
    const slice = await bridge.get(localCacheAccountKey());
    if (slice) {
      const likesRestored = restoreLikes(slice);
      restorePlaylists(slice);
      await restoreHomeFeed(slice);
      await restoreCachedSongs(slice);
      if (likesRestored) {
        // the likes view may already have loaded before the file arrived
        const likes = await import(
          "@/features/library/hooks/useLikedTracks"
        );
        likes.refreshLocalLikes();
      }
    }
  } catch {
    /* missing/damaged cache: app data in localStorage/idb untouched */
  }
  window.addEventListener("library:changed", scheduleLocalCachePush);
  window.addEventListener("auth:changed", scheduleLocalCachePush);
  scheduleLocalCachePush();
}
