import type { Track } from "@/shared/types";
import type { UserPlaylist, UserPlaylistDetails } from "@/shared/contracts";
import { normalizeTrackArtists, toContractTrack } from "./track";

/**
 * On-device playlists for the standalone build (no backend at localhost:3000).
 * Playlist import saves here directly; the local library then reads them back
 * without any /v1/me/playlists network call, so import never fails with
 * "couldn't reach the server".
 */
export const LOCAL_PLAYLIST_PREFIX = "localpl_";
export const isLocalPlaylistId = (id: string): boolean =>
  id.startsWith(LOCAL_PLAYLIST_PREFIX);

const STORAGE_KEY = "air_local_playlists_v1";
const MAX_TRACKS = 1000;
const TITLE_LIMIT = 200;
const DESCRIPTION_LIMIT = 2000;
const FALLBACK_TITLE = "Imported playlist";
const COVER_MOSAIC_SIZE = 4;

export interface LocalPlaylistRecord {
  id: string;
  title: string;
  description: string | null;
  coverUrl: string | null;
  tracks: Track[];
  createdAt: string;
  updatedAt: string;
}

/** the saved list, or nothing when storage is unavailable or holds something else */
function readRecords(): LocalPlaylistRecord[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalPlaylistRecord[]) : [];
  } catch {
    return [];
  }
}

function writeRecords(records: LocalPlaylistRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // storage full/unavailable: import still completes in-memory for this session via cache below
  }
}

let cache: LocalPlaylistRecord[] | null = null;

function all(): LocalPlaylistRecord[] {
  if (cache === null) cache = readRecords();
  return cache;
}

function persist(): void {
  writeRecords(all());
}

function newPlaylistId(): string {
  const random =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  return `${LOCAL_PLAYLIST_PREFIX}${random}`;
}

function firstCover(tracks: readonly Track[]): string | null {
  return tracks.find((track) => track.coverUrl)?.coverUrl ?? null;
}

/** up to four distinct pictures for the playlist tile: its own cover, or the first track covers */
function coverMosaic(record: LocalPlaylistRecord): string[] {
  const picked: string[] = [];
  if (record.coverUrl) {
    picked.push(record.coverUrl);
  } else {
    for (const track of record.tracks) {
      if (!track.coverUrl) continue;
      picked.push(track.coverUrl);
      if (picked.length === COVER_MOSAIC_SIZE) break;
    }
  }
  return [...new Set(picked)].slice(0, COVER_MOSAIC_SIZE);
}

function toUserPlaylist(record: LocalPlaylistRecord): UserPlaylist {
  const trackCount = record.tracks.length;
  const durationMs = record.tracks.reduce(
    (total, track) => total + (track.durationMs || 0),
    0,
  );
  return {
    id: record.id,
    ownerId: "",
    author: null,
    sourcePlaylistId: null,
    title: record.title,
    description: record.description,
    isPublic: false,
    revision: trackCount,
    trackCount,
    durationMs,
    coverUrl: record.coverUrl,
    coverUrls: coverMosaic(record),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

/** cleans up artist text and keeps the first copy of each track id */
function uniqueTracks(tracks: readonly Track[]): Track[] {
  const seen = new Set<string>();
  const kept: Track[] = [];
  for (const raw of tracks) {
    const track = normalizeTrackArtists(raw);
    if (!track?.id || seen.has(track.id)) continue;
    seen.add(track.id);
    kept.push(track);
  }
  return kept;
}

export function createLocalPlaylist(input: {
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  tracks?: Track[];
}): UserPlaylist {
  const timestamp = new Date().toISOString();
  const tracks = uniqueTracks(input.tracks ?? []).slice(0, MAX_TRACKS);
  const description = input.description?.trim();
  const record: LocalPlaylistRecord = {
    id: newPlaylistId(),
    title: input.title.trim().slice(0, TITLE_LIMIT) || FALLBACK_TITLE,
    description: description ? description.slice(0, DESCRIPTION_LIMIT) : null,
    coverUrl: input.coverUrl ?? firstCover(tracks),
    tracks,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  all().unshift(record);
  persist();
  return toUserPlaylist(record);
}

export interface LocalAddTracksResult {
  added: number;
  duplicates: number;
  rejected: number;
  overLimit: number;
  playlist: UserPlaylist;
}

/** sorts incoming tracks into new ones, duplicates and unusable rows */
function sortIncoming(existing: Set<string>, incoming: readonly Track[]) {
  const fresh: Track[] = [];
  let duplicates = 0;
  let rejected = 0;
  for (const raw of incoming) {
    const track = normalizeTrackArtists(raw);
    if (!track?.id || !track.title?.trim()) {
      rejected += 1;
    } else if (existing.has(track.id)) {
      duplicates += 1;
    } else {
      existing.add(track.id);
      fresh.push(track);
    }
  }
  return { fresh, duplicates, rejected };
}

/**
 * Appends tracks to an on-device playlist, skipping ids it already holds and
 * enforcing the same 1000-track cap as server playlists. Returns null when the
 * playlist no longer exists.
 */
export function addLocalPlaylistTracks(
  id: string,
  tracks: Track[],
  rejected = 0,
): LocalAddTracksResult | null {
  const record = getLocalPlaylist(id);
  if (!record) return null;
  const known = new Set(record.tracks.map((track) => track.id));
  const incoming = sortIncoming(known, tracks);
  const capacity = Math.max(0, MAX_TRACKS - record.tracks.length);
  const toAdd = incoming.fresh.slice(0, capacity);
  const overLimit = incoming.fresh.length - toAdd.length;
  if (toAdd.length > 0) {
    record.tracks = [...record.tracks, ...toAdd];
    if (!record.coverUrl) {
      record.coverUrl = firstCover(toAdd);
    }
    record.updatedAt = new Date().toISOString();
    persist();
  }
  return {
    added: toAdd.length,
    duplicates: incoming.duplicates,
    rejected: rejected + incoming.rejected,
    overLimit,
    playlist: toUserPlaylist(record),
  };
}

export function getLocalPlaylist(id: string): LocalPlaylistRecord | undefined {
  return all().find((record) => record.id === id);
}

export function listLocalPlaylists(): UserPlaylist[] {
  return all().map(toUserPlaylist);
}

function toPlaylistItem(
  record: LocalPlaylistRecord,
  rawTrack: Track,
  index: number,
) {
  const track = normalizeTrackArtists(rawTrack);
  const item = toContractTrack(track);
  if (!item) return [];
  const cover = track.coverUrl
    ? { url: track.coverUrl, width: null, height: null }
    : item.cover;
  return [
    {
      id: `${record.id}_item_${index}`,
      track: { ...item, cover },
      addedAt: record.updatedAt,
    },
  ];
}

export function readLocalPlaylistDetails(
  id: string,
): UserPlaylistDetails | null {
  const record = getLocalPlaylist(id);
  if (!record) return null;
  const items = record.tracks.flatMap((rawTrack, index) =>
    toPlaylistItem(record, rawTrack, index),
  );
  return {
    playlist: toUserPlaylist(record),
    owner: { username: null, displayName: "Air", avatarUrl: null },
    items,
    nextCursor: null,
  };
}

export function deleteLocalPlaylist(id: string): void {
  cache = all().filter((record) => record.id !== id);
  persist();
}

/** Test/util hook: clear in-memory + persisted local playlists. */
export function __resetLocalPlaylistsForTest(): void {
  cache = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // nothing saved to clear
  }
}
