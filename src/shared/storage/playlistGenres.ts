import { useSyncExternalStore } from "react";
import { isGenreId, sortGenreIds } from "@/shared/data/genres";

/**
 * Genres the user picked for playlists. They live only on this PC (localStorage,
 * `air_playlist_genres_v1`) and are never uploaded, so they work the same for
 * playlists made on Air and for imported ones.
 *
 * The small in-memory map in front of localStorage keeps reads synchronous, so
 * chips and the Library filter update without a flash. If localStorage is
 * missing or fails, genres still work for the current session.
 */

export const PLAYLIST_GENRES_STORAGE_KEY = "air_playlist_genres_v1";

/** playlist id -> genre ids, in the genre list's order. A new map is made for every change. */
export type PlaylistGenreMap = ReadonlyMap<string, readonly string[]>;

const NO_GENRES: readonly string[] = [];
const EMPTY_MAP: PlaylistGenreMap = new Map();

/** The one place that touches localStorage; a missing or throwing store is treated as empty. */
const backingStore = {
  read(): string | null {
    try {
      if (typeof window === "undefined") return null;
      return window.localStorage.getItem(PLAYLIST_GENRES_STORAGE_KEY);
    } catch {
      return null;
    }
  },
  write(payload: string | null): void {
    try {
      if (typeof window === "undefined") return;
      const storage = window.localStorage;
      if (payload === null) {
        storage.removeItem(PLAYLIST_GENRES_STORAGE_KEY);
      } else {
        storage.setItem(PLAYLIST_GENRES_STORAGE_KEY, payload);
      }
    } catch {
      // storage is blocked or full: the genres still work until Air closes
    }
  },
};

function sameGenreIds(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}

/** the stored JSON as a plain record, or null when it is missing or not an object */
function decodeRecord(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  return parsed as Record<string, unknown>;
}

/** known genre ids, once each and in the list's order; anything else in the value is ignored */
function storedGenreIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names = value.filter((id): id is string => typeof id === "string");
  return sortGenreIds(names);
}

function parseStored(raw: string | null): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const record = decodeRecord(raw);
  if (!record) return map;
  for (const [playlistId, value] of Object.entries(record)) {
    if (!playlistId) continue;
    const ids = storedGenreIds(value);
    if (ids.length > 0) map.set(playlistId, ids);
  }
  return map;
}

function encodeRecord(map: PlaylistGenreMap): string | null {
  if (map.size === 0) return null;
  return JSON.stringify(Object.fromEntries(map));
}

function emptyOr(map: Map<string, string[]>): PlaylistGenreMap {
  return map.size === 0 ? EMPTY_MAP : map;
}

let current: PlaylistGenreMap = EMPTY_MAP;
const subscribers = new Set<() => void>();

function notifyAll(): void {
  subscribers.forEach((listener) => listener());
}

function playlistGenres(playlistId: string): readonly string[] {
  return current.get(playlistId) ?? NO_GENRES;
}

function commit(next: PlaylistGenreMap): void {
  current = next.size === 0 ? EMPTY_MAP : next;
  backingStore.write(encodeRecord(next));
  notifyAll();
}

/** Reads the saved genres again (after a reset in tests, or a change in another window). */
export function reloadPlaylistGenresFromStorage(): void {
  current = emptyOr(parseStored(backingStore.read()));
  notifyAll();
}

/**
 * Replaces the genres of one playlist. Unknown and repeated ids are dropped,
 * and a playlist with no genres left is removed from storage.
 */
export function setPlaylistGenres(
  playlistId: string,
  genreIds: readonly string[],
): void {
  if (!playlistId) return;
  const wanted = sortGenreIds(genreIds);
  if (sameGenreIds(wanted, playlistGenres(playlistId))) return;
  const next = new Map<string, readonly string[]>(current);
  if (wanted.length === 0) {
    next.delete(playlistId);
  } else {
    next.set(playlistId, wanted);
  }
  commit(next);
}

export function addPlaylistGenre(playlistId: string, genreId: string): void {
  if (!playlistId || !isGenreId(genreId)) return;
  const known = playlistGenres(playlistId);
  if (known.includes(genreId)) return;
  setPlaylistGenres(playlistId, [...known, genreId]);
}

export function removePlaylistGenre(playlistId: string, genreId: string): void {
  const known = playlistId ? current.get(playlistId) : undefined;
  if (!known?.includes(genreId)) return;
  setPlaylistGenres(
    playlistId,
    known.filter((id) => id !== genreId),
  );
}

export function clearPlaylistGenres(playlistId: string): void {
  setPlaylistGenres(playlistId, []);
}

/** The genres of one playlist from a snapshot (keeps the same empty list when there are none). */
export function getPlaylistGenres(
  playlistId: string | null | undefined,
  map: PlaylistGenreMap = current,
): readonly string[] {
  if (!playlistId) return NO_GENRES;
  return map.get(playlistId) ?? NO_GENRES;
}

export function playlistHasGenre(
  map: PlaylistGenreMap,
  playlistId: string,
  genreId: string,
): boolean {
  return map.get(playlistId)?.includes(genreId) ?? false;
}

export function subscribePlaylistGenres(listener: () => void): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

/** The current genres; a new map whenever one is loaded, added or removed. */
export function getPlaylistGenresSnapshot(): PlaylistGenreMap {
  return current;
}

function emptySnapshot(): PlaylistGenreMap {
  return EMPTY_MAP;
}

export function usePlaylistGenresSnapshot(): PlaylistGenreMap {
  return useSyncExternalStore(
    subscribePlaylistGenres,
    getPlaylistGenresSnapshot,
    emptySnapshot,
  );
}

export function usePlaylistGenres(
  playlistId: string | null | undefined,
): readonly string[] {
  const map = usePlaylistGenresSnapshot();
  return getPlaylistGenres(playlistId, map);
}

/** Test/util hook: forget in-memory genres and listeners. */
export function __resetPlaylistGenresForTest(): void {
  current = EMPTY_MAP;
  subscribers.clear();
}

if (typeof window !== "undefined") {
  current = emptyOr(parseStored(backingStore.read()));
  window.addEventListener("storage", (event) => {
    if (event.key === PLAYLIST_GENRES_STORAGE_KEY || event.key === null) {
      reloadPlaylistGenresFromStorage();
    }
  });
}
