import { asArray, asRecord, numberValue, recordAt, stringValue } from "@/shared/utils/json";
import { getSpotifyGuestSession } from "@/features/library/services/import/sources/spotify/spotifyAuth";
import { isSameRecording, recordingProfile } from "@/shared/media/matching/sameRecording";
import { toSoundCloudTrackId } from "@/shared/media/soundcloud";
import { isRelevantSearchHit, searchRelevance } from "../search/searchRelevance";
import { placeTracks } from "../search/mergeSoundCloudTracks";
import { log } from "@/shared/utils/logger";
import type { SearchResult } from "@/shared/contracts";

/**
 * Spotify metadata via the guest session (canonical track data only).
 * Playback never uses Spotify audio: no 30-second previews, no ads — a
 * Spotify track resolves through a full-length match elsewhere.
 */

export interface SpotifyTrackHit {
  spotifyId: string;
  title: string;
  artists: string;
  artistNames: string[];
  album: string;
  coverUrl: string;
  durationMs: number;
}

const SPOTIFY_API = "https://api.spotify.com/v1";

export function isSpotifyTrackId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith("spotify:");
}

export function spotifyTrackIdOf(id: string): string | null {
  return isSpotifyTrackId(id) ? id.slice("spotify:".length) : null;
}

function firstImageUrl(album: Record<string, unknown> | undefined): string {
  for (const image of album ? asArray(album["images"]) : []) {
    const url = stringValue(asRecord(image)?.["url"]);
    if (url) return url;
  }
  return "";
}

function parseSpotifyTrackRecord(raw: unknown): SpotifyTrackHit | null {
  const item = asRecord(raw);
  if (!item) return null;
  const id = stringValue(item["id"]);
  const title = stringValue(item["name"]);
  if (!id || !title) return null;
  const album = asRecord(item["album"]);
  const artistNames = asArray(item["artists"])
    .map((artist) => stringValue(asRecord(artist)?.["name"]) ?? "")
    .filter(Boolean);
  return {
    spotifyId: id,
    title,
    artists: artistNames.join(", "),
    artistNames,
    album: stringValue(album?.["name"]) ?? "",
    coverUrl: firstImageUrl(album),
    durationMs: numberValue(item["duration_ms"]) ?? 0,
  };
}

export function parseSpotifyTrack(json: unknown): SpotifyTrackHit | null {
  return parseSpotifyTrackRecord(json);
}

export function parseSpotifySearch(json: unknown): SpotifyTrackHit[] {
  const tracks = recordAt(json, "tracks");
  const hits: SpotifyTrackHit[] = [];
  for (const raw of asArray(tracks?.["items"])) {
    const hit = parseSpotifyTrackRecord(raw);
    if (hit) hits.push(hit);
  }
  return hits;
}

type TrackResult = Extract<SearchResult, { type: "track" }>;

export function spotifyHitToTrack(hit: SpotifyTrackHit): TrackResult {
  return {
    type: "track",
    id: "spotify:" + hit.spotifyId,
    title: hit.title,
    artists: hit.artistNames.map((name) => ({ id: null, name })),
    durationMs: hit.durationMs > 0 ? hit.durationMs : null,
    album: hit.album ? { id: "spotify:album:" + hit.spotifyId, title: hit.album } : undefined,
    cover: hit.coverUrl ? { url: hit.coverUrl, width: 640, height: 640 } : undefined,
    sources: ["SP"],
    spotifyId: hit.spotifyId,
  } as TrackResult;
}

async function spotifyGet(pathname: string, signal?: AbortSignal): Promise<unknown> {
  const session = await getSpotifyGuestSession(signal);
  const response = await fetch(`${SPOTIFY_API}${pathname}`, {
    headers: { authorization: "Bearer " + session.accessToken, accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    log("yellow", "catalog", `spotify request failed with HTTP ${response.status}`);
    return null;
  }
  return response.json();
}

export async function searchSpotifyTracks(query: string, signal?: AbortSignal, limit = 10): Promise<SpotifyTrackHit[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  try {
    const params = new URLSearchParams({ q: trimmed, type: "track", limit: String(limit) });
    const json = await spotifyGet("/search?" + params.toString(), signal);
    return json === null ? [] : parseSpotifySearch(json);
  } catch (error) {
    if (!signal?.aborted) {
      log("yellow", "catalog", `spotify search failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    return [];
  }
}

interface ScoredTrack {
  track: TrackResult;
  score: number;
}

function isTrack(item: SearchResult): item is TrackResult {
  return item.type === "track";
}

/**
 * Folds Spotify hits into a primary result list (YouTube Music + SoundCloud):
 * - a twin of an existing recording gains the SP source/id; when that twin is
 *   a SoundCloud upload the Spotify version takes its place (the catalog
 *   version wins for a popular song), while a YouTube Music twin stays on top;
 * - Spotify-only recordings are filtered for relevance and mixed into the
 *   track rows by score, most relevant first, like the SoundCloud hits.
 */
export function mergeSpotifyTracks(query: string, primary: SearchResult[], hits: SpotifyTrackHit[]): SearchResult[] {
  if (hits.length === 0) return primary;
  const replaced = new Map<TrackResult, ScoredTrack>();
  const extras: ScoredTrack[] = [];
  for (let rank = 0; rank < hits.length; rank += 1) {
    const hit = hits[rank]!;
    const asTrack = spotifyHitToTrack(hit);
    const profile = recordingProfile(asTrack as never, hit.artistNames);
    const twin = primary.find(
      (item): item is TrackResult => item.type === "track" && isSameRecording(profile, item as never),
    );
    if (twin) {
      const fromSoundCloud = toSoundCloudTrackId(twin.id) !== null;
      const enriched = twin as TrackResult & { sources?: string[]; spotifyId?: string };
      // the row keeps its own source as the visible badge; SP is added after it
      enriched.sources = [...new Set([...(twin.sources ?? [fromSoundCloud ? "SC" : "YT"]), "SP"])];
      if (hit.spotifyId) enriched.spotifyId = hit.spotifyId;
      if (fromSoundCloud && !replaced.has(twin)) {
        const spotifyTrack = asTrack as TrackResult & { sources?: string[] };
        spotifyTrack.sources = [...new Set([...(spotifyTrack.sources ?? []), ...(twin.sources ?? [])])];
        replaced.set(twin, { track: spotifyTrack, score: searchRelevance(query, spotifyTrack as never, rank) });
      }
      continue;
    }
    if (extras.some((extra) => isSameRecording(profile, extra.track as never))) continue;
    if (!isRelevantSearchHit(query, asTrack as never)) continue;
    extras.push({ track: asTrack, score: searchRelevance(query, asTrack as never, rank) });
  }
  if (extras.length === 0 && replaced.size === 0) return primary;

  const spotifyScores = new Map<TrackResult, number>();
  const items = primary.map((item) => {
    const replacement = item.type === "track" ? replaced.get(item) : undefined;
    if (!replacement) return item;
    spotifyScores.set(replacement.track, replacement.score);
    return replacement.track;
  });
  const scored: { track: TrackResult; score: number; order: number }[] = [];
  let rank = 0;
  for (const item of items) {
    if (!isTrack(item)) continue;
    const score = spotifyScores.get(item) ?? searchRelevance(query, item as never, rank);
    scored.push({ track: item, score, order: rank });
    rank += 1;
  }
  for (const extra of extras) scored.push({ track: extra.track, score: extra.score, order: scored.length });
  scored.sort((left, right) => right.score - left.score || left.order - right.order);
  return placeTracks(items, scored.map((entry) => entry.track));
}

/**
 * One track's canonical Spotify metadata by id, via the same guest session as
 * search. Playback uses it to confirm the exact recording/duration, then
 * resolves a full-length stream elsewhere.
 */
export async function fetchSpotifyTrackById(id: string, signal?: AbortSignal): Promise<SpotifyTrackHit | null> {
  const clean = id.trim();
  if (!clean) return null;
  try {
    const json = await spotifyGet("/tracks/" + encodeURIComponent(clean), signal);
    return json === null ? null : parseSpotifyTrack(json);
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}