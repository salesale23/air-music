import type {
  ImportResult,
  ImportReview,
  ImportSource,
  Track,
} from "@/shared/contracts";
import { videoThumbnailCover } from "@/shared/youtube";
import { resolveImportedPlaylistCover } from "../playlistCover";
import { EMPTY_IMPORTED_PLAYLIST_MESSAGE } from "../importTypes";
import {
  parseImportSource,
  type ClientImportedPlaylist,
  type ClientImportedTrack,
} from "../index";
import { findCatalogMatch } from "@/shared/media/matching";
import { formatArtists } from "@/shared/api/track";

/** Normalises artist values to strings so object-shaped input never leaks "[object Object]" into review rows. */
export function cleanImportedTrack<T extends ClientImportedTrack>(track: T): T {
  const raw: unknown = track.artists;
  const inputs = Array.isArray(raw) ? raw : [raw];
  const names = inputs
    .map((artist) => formatArtists(artist as never))
    .filter(Boolean) as string[];

  let artists = names;
  if (artists.length === 0) {
    const fallback = formatArtists(raw as never);
    artists = fallback ? [fallback] : [track.title];
  }
  return { ...track, artists };
}

const SEARCH_CONCURRENCY = 4;
const PROGRESS_THROTTLE_MS = 120;

export type ImportPhase = "loading_source" | "matching" | "saving";

export interface ImportProgress {
  phase: ImportPhase;
  title?: string;
  description?: string;
  coverUrl?: string;
  result: ImportResult;
}

export interface ClientImportOutcome {
  source: ImportSource;
  title: string;
  description?: string;
  coverUrl?: string;
  approvedTracks: Track[];
  reviewItems: ImportReview[];
  result: ImportResult;
}

export interface RunImportOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ImportProgress) => void;
}

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

interface LooseArtist {
  id?: string | null;
  name?: string;
  artist?: unknown;
}

function nestedName(value: unknown): string | undefined {
  if (value && typeof value === "object") {
    return (value as { name?: string }).name;
  }
  return typeof value === "string" ? value : undefined;
}

function toArtistEntry(
  raw: unknown,
  index: number,
  artistIds: (string | undefined)[] | undefined,
) {
  const object =
    raw && typeof raw === "object" ? (raw as LooseArtist) : null;
  const fromArtistField = nestedName(object?.artist);
  const name =
    typeof raw === "string"
      ? raw
      : (fromArtistField ?? object?.name ?? formatArtists(raw as never));
  return {
    id: object?.id ?? artistIds?.[index] ?? null,
    name,
  };
}

function canonicalTrackId(source: ImportSource, sourceId: string): string {
  const needsPrefix = source === "soundcloud" && !sourceId.startsWith("sc:");
  return needsPrefix ? `sc:${sourceId}` : sourceId;
}

function canonicalCover(source: ImportSource, track: ClientImportedTrack) {
  if (track.coverUrl) {
    return {
      cover: { url: track.coverUrl, width: 480, height: 360 },
    };
  }
  if (source === "soundcloud") return {};
  return { cover: videoThumbnailCover(track.sourceId) };
}

function canonicalTrack(
  source: ImportSource,
  track: ClientImportedTrack,
): Track {
  const rawArtists: unknown = track.artists;
  const artistInputs = Array.isArray(rawArtists) ? rawArtists : [rawArtists];
  const artistEntries = artistInputs
    .map((raw, index) => toArtistEntry(raw, index, track.artistIds))
    .filter((artist) => artist.name);

  const albumPart = track.album
    ? {
        album: {
          id: track.albumId || `sc_rel_${track.sourceId}`,
          title: track.album,
        },
      }
    : {};

  return {
    id: canonicalTrackId(source, track.sourceId),
    title: track.title,
    artists: artistEntries,
    ...albumPart,
    durationMs: track.durationMs ?? 0,
    ...canonicalCover(source, track),
  };
}

async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let nextIndex = 0;

  const runWorker = async () => {
    for (;;) {
      const index = nextIndex;
      if (index >= items.length) return;
      nextIndex += 1;
      results[index] = await fn(items[index], index);
    }
  };

  const workerCount = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workerCount }, runWorker));
  return results;
}

type CatalogOutcome = Awaited<ReturnType<typeof findCatalogMatch>>;

function reviewItem(
  sourceTrack: ClientImportedTrack,
  position: number,
  outcome: CatalogOutcome,
): ImportReview | null {
  if (outcome.status !== "pending") return null;
  return {
    id: newId(),
    sourceTrack: cleanImportedTrack(sourceTrack),
    ...(outcome.proposedTrack ? { proposedTrack: outcome.proposedTrack } : {}),
    ...(outcome.score !== undefined ? { score: outcome.score } : {}),
    reason: outcome.reason,
    status: "pending",
    position,
    createdAt: new Date().toISOString(),
  };
}

function playlistHeader(playlist: ClientImportedPlaylist) {
  const coverUrl = resolveImportedPlaylistCover(playlist);
  return {
    title: playlist.title,
    description: playlist.description,
    ...(coverUrl ? { coverUrl } : {}),
  };
}

async function lookupTrack(
  track: ClientImportedTrack,
  signal?: AbortSignal,
): Promise<CatalogOutcome> {
  try {
    return await findCatalogMatch(track, signal);
  } catch (error: unknown) {
    if (signal?.aborted) throw error;
    console.warn("[import] catalog lookup failed", {
      title: track.title,
      artists: track.artists,
      error,
    });
    return {
      status: "pending" as const,
      reason: "catalog_lookup_failed" as const,
    };
  }
}

async function matchPlaylist(
  input: ClientImportedPlaylist,
  options: RunImportOptions,
): Promise<ClientImportOutcome> {
  const playlist = {
    ...input,
    tracks: input.tracks.map(cleanImportedTrack),
  };
  const total = playlist.tracks.length;
  const result: ImportResult = { total, imported: 0, skipped: 0 };
  const header = playlistHeader(playlist);
  let lastEmit = 0;

  const emitProgress = (force = false) => {
    const now = Date.now();
    if (!force && now - lastEmit < PROGRESS_THROTTLE_MS) return;
    lastEmit = now;
    options.onProgress?.({
      phase: "matching",
      ...header,
      result: { ...result },
    });
  };

  const outcomes = await mapConcurrent(
    playlist.tracks,
    SEARCH_CONCURRENCY,
    async (track) => {
      const outcome = await lookupTrack(track, options.signal);
      if (outcome.status === "approved") result.imported += 1;
      else result.skipped += 1;
      emitProgress(result.imported + result.skipped === total);
      return outcome;
    },
  );

  const approvedTracks: Track[] = [];
  const reviewItems: ImportReview[] = [];
  outcomes.forEach((outcome, index) => {
    if (outcome.status === "approved") {
      approvedTracks.push(outcome.track);
      return;
    }
    const item = reviewItem(playlist.tracks[index], index, outcome);
    if (item) reviewItems.push(item);
  });

  return {
    source: playlist.source,
    ...header,
    approvedTracks,
    reviewItems,
    result,
  };
}

export async function runClientImport(
  url: string,
  options: RunImportOptions = {},
): Promise<ClientImportOutcome> {
  options.onProgress?.({
    phase: "loading_source",
    result: { total: 0, imported: 0, skipped: 0 },
  });

  const playlist = await parseImportSource(url, options.signal);
  if (playlist.tracks.length === 0) {
    throw new Error(EMPTY_IMPORTED_PLAYLIST_MESSAGE);
  }

  const cleanedTracks = playlist.tracks.map(cleanImportedTrack);
  if (playlist.canonicalTrackIds) {
    const total = cleanedTracks.length;
    return {
      source: playlist.source,
      ...playlistHeader(playlist),
      approvedTracks: cleanedTracks.map((track) =>
        canonicalTrack(playlist.source, track),
      ),
      reviewItems: [],
      result: { total, imported: total, skipped: 0 },
    };
  }

  options.onProgress?.({
    phase: "matching",
    ...playlistHeader(playlist),
    result: { total: playlist.tracks.length, imported: 0, skipped: 0 },
  });
  return matchPlaylist(playlist, options);
}
