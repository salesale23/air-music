import { useSyncExternalStore } from "react";

/**
 * Playlist pictures chosen by the user. They live only on this PC (IndexedDB)
 * and are never uploaded. While a picture is set it replaces the playlist's
 * cover everywhere it is shown on this device; removing it brings back the
 * playlist's normal cover (server cover or track mosaic).
 *
 * The small in-memory map in front of IndexedDB keeps reads synchronous so
 * covers render without a flash. If IndexedDB is missing or fails, pictures
 * still work for the current session.
 */

const DB_NAME = "air_playlist_covers_v1";
const STORE_NAME = "covers";
const REVOKE_DELAY_MS = 10_000;

interface StoredCover {
  blob: Blob;
  updatedAt: number;
}

type CoverMap = ReadonlyMap<string, string>;

/**
 * playlist id -> object URL of its local picture. A new map is made for
 * every change, so React can use the map itself as its snapshot.
 */
const NO_COVERS: CoverMap = new Map();
let covers: CoverMap = NO_COVERS;
const watchers = new Set<() => void>();

function notifyWatchers(): void {
  watchers.forEach((watcher) => watcher());
}

function rememberCover(playlistId: string, url: string): void {
  const next = new Map(covers);
  next.set(playlistId, url);
  covers = next;
}

function forgetCover(playlistId: string): void {
  const next = new Map(covers);
  next.delete(playlistId);
  covers = next;
}

/** Lets React swap to the new picture before the old object URL goes away. */
function revokeAfterDelay(url: string): void {
  if (typeof window === "undefined") return;
  window.setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // already revoked or not an object URL
    }
  }, REVOKE_DELAY_MS);
}

function isBlob(value: unknown): value is Blob {
  return typeof Blob !== "undefined" && value instanceof Blob;
}

let databasePromise: Promise<IDBDatabase | null> | null = null;

function openCoversDatabase(): Promise<IDBDatabase | null> {
  if (databasePromise) return databasePromise;
  if (typeof indexedDB === "undefined") {
    databasePromise = Promise.resolve(null);
    return databasePromise;
  }
  databasePromise = new Promise<IDBDatabase | null>((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, 1);
    } catch {
      resolve(null);
      return;
    }
    const forgetDatabase = () => {
      databasePromise = null;
    };
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        forgetDatabase();
      };
      db.onclose = forgetDatabase;
      resolve(db);
    };
    request.onerror = () => {
      forgetDatabase();
      resolve(null);
    };
  });
  return databasePromise;
}

function readStoredCovers(
  db: IDBDatabase,
): Promise<Array<[string, StoredCover]>> {
  return new Promise((resolve) => {
    const rows: Array<[string, StoredCover]> = [];
    let cursor: IDBRequest<IDBCursorWithValue | null>;
    try {
      cursor = db
        .transaction(STORE_NAME, "readonly")
        .objectStore(STORE_NAME)
        .openCursor();
    } catch {
      resolve(rows);
      return;
    }
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) {
        resolve(rows);
        return;
      }
      rows.push([String(row.key), row.value as StoredCover]);
      row.continue();
    };
    cursor.onerror = () => resolve(rows);
  });
}

async function loadStoredCovers(): Promise<void> {
  const db = await openCoversDatabase();
  if (!db || typeof URL === "undefined" || !URL.createObjectURL) return;
  const rows = await readStoredCovers(db);
  let merged: Map<string, string> | null = null;
  for (const [playlistId, record] of rows) {
    if (!playlistId || !isBlob(record?.blob)) continue;
    // a picture set while the database was still loading is newer
    if (covers.has(playlistId) || merged?.has(playlistId)) continue;
    if (!merged) merged = new Map(covers);
    merged.set(playlistId, URL.createObjectURL(record.blob));
  }
  if (!merged) return;
  covers = merged;
  notifyWatchers();
}

let hydrating: Promise<void> | null = null;

/** Loads the saved pictures once; safe to call from anywhere. */
export function hydrateLocalPlaylistCovers(): Promise<void> {
  if (!hydrating) hydrating = loadStoredCovers().catch(() => undefined);
  return hydrating;
}

function runWrite(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => void,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(STORE_NAME, mode);
    } catch (error) {
      reject(error);
      return;
    }
    try {
      work(tx.objectStore(STORE_NAME));
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("playlist cover write failed"));
    tx.onabort = () =>
      reject(tx.error ?? new Error("playlist cover write aborted"));
  });
}

/**
 * Saves a picture for the playlist on this PC, replacing any earlier one.
 * Rejects when the picture can't be written so the caller can tell the user.
 */
export async function saveLocalPlaylistCover(
  playlistId: string,
  blob: Blob,
): Promise<void> {
  if (!playlistId) return;
  await hydrateLocalPlaylistCovers();
  const db = await openCoversDatabase();
  if (db) {
    const record: StoredCover = { blob, updatedAt: Date.now() };
    await runWrite(db, "readwrite", (store) => {
      store.put(record, playlistId);
    });
  }
  if (typeof URL === "undefined" || !URL.createObjectURL) return;
  const url = URL.createObjectURL(blob);
  const replaced = covers.get(playlistId);
  rememberCover(playlistId, url);
  if (replaced) revokeAfterDelay(replaced);
  notifyWatchers();
}

/** Removes the playlist's local picture; its normal cover shows again. */
export async function removeLocalPlaylistCover(
  playlistId: string,
): Promise<void> {
  if (!playlistId) return;
  await hydrateLocalPlaylistCovers();
  const db = await openCoversDatabase();
  if (db) {
    await runWrite(db, "readwrite", (store) => {
      store.delete(playlistId);
    });
  }
  const removed = covers.get(playlistId);
  if (!removed) return;
  forgetCover(playlistId);
  revokeAfterDelay(removed);
  notifyWatchers();
}

export function getLocalPlaylistCoverUrl(
  playlistId: string | null | undefined,
): string | undefined {
  return playlistId ? covers.get(playlistId) : undefined;
}

export function hasLocalPlaylistCover(
  playlistId: string | null | undefined,
): boolean {
  return Boolean(playlistId && covers.has(playlistId));
}

/**
 * Returns the playlist with its local picture in place of the regular cover.
 * Pass a snapshot from useLocalPlaylistCovers() inside React components.
 */
export function withLocalPlaylistCover<
  T extends { id: string; coverUrl?: string | null; coverUrls?: string[] },
>(playlist: T, snapshot: CoverMap = covers): T {
  const local = snapshot.get(playlist.id);
  if (!local) return playlist;
  return { ...playlist, coverUrl: local, coverUrls: [local] };
}

export function subscribeLocalPlaylistCovers(listener: () => void): () => void {
  watchers.add(listener);
  return () => {
    watchers.delete(listener);
  };
}

/** The current pictures; a new map whenever one is loaded, set, replaced or removed. */
export function getLocalPlaylistCoversSnapshot(): CoverMap {
  return covers;
}

function noCovers(): CoverMap {
  return NO_COVERS;
}

export function useLocalPlaylistCovers(): CoverMap {
  return useSyncExternalStore(
    subscribeLocalPlaylistCovers,
    getLocalPlaylistCoversSnapshot,
    noCovers,
  );
}

function coverUrlFrom(
  snapshot: CoverMap,
  playlistId: string | null | undefined,
) {
  return playlistId ? snapshot.get(playlistId) : undefined;
}

export function useLocalPlaylistCoverUrl(
  playlistId: string | null | undefined,
): string | undefined {
  const snapshot = useLocalPlaylistCovers();
  return coverUrlFrom(snapshot, playlistId);
}

/** Test/util hook: forget in-memory pictures and listeners. */
export function __resetLocalPlaylistCoversForTest(): void {
  covers = NO_COVERS;
  watchers.clear();
  hydrating = null;
  databasePromise = null;
}

if (typeof window !== "undefined") {
  void hydrateLocalPlaylistCovers();
}
