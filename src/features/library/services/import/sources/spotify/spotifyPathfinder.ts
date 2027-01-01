import {
  asArray,
  asRecord,
  isRecord,
  type JsonRecord,
  numberValue,
  recordAt,
  stringValue,
} from "@/shared/utils/json";
import type { ClientImportedTrack } from "../../importTypes";
import { delay } from "../../shared/http";
import {
  getSpotifyGuestSession,
  resetSpotifySessionCache,
  SPOTIFY_CLIENT_VERSION,
  type SpotifySession,
} from "./spotifyAuth";
import { rethrowIfAborted } from "@/shared/utils/abort";
import { log } from "@/shared/utils/logger";

const SPOTIFY_PATHFINDER_HASH =
  "86dde7b9d9356e2369414647cf6950cfed96e778e129cfdfc99aea6c1613b3b0";
const PAGE_LIMIT = 100;
const MAX_PAGES = 60;
const PAGE_ATTEMPTS = 3;
const RETRY_AFTER_FALLBACK_SECONDS = 3;
const ERROR_TEXT_LIMIT = 300;
const FALLBACK_ARTIST = "Spotify Artist";

export interface PathfinderResult {
  tracks: ClientImportedTrack[];
  total: number | undefined;
}

function pathfinderUrl(playlistId: string, offset: number): string {
  const variables = {
    uri: `spotify:playlist:${playlistId}`,
    offset,
    limit: PAGE_LIMIT,
  };
  const extensions = {
    persistedQuery: { version: 1, sha256Hash: SPOTIFY_PATHFINDER_HASH },
  };
  const query = new URLSearchParams();
  query.set("operationName", "fetchPlaylistContents");
  query.set("variables", JSON.stringify(variables));
  query.set("extensions", JSON.stringify(extensions));
  return `https://api-partner.spotify.com/pathfinder/v1/query?${query.toString()}`;
}

function pathfinderHeaders(session: SpotifySession): Record<string, string> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${session.accessToken}`,
    accept: "application/json",
    "app-platform": "WebPlayer",
    "spotify-app-version": SPOTIFY_CLIENT_VERSION,
  };
  if (session.clientToken) headers["client-token"] = session.clientToken;
  return headers;
}

function artistName(raw: unknown): string | undefined {
  const artist = asRecord(raw);
  const profileName = stringValue(recordAt(artist, "profile")?.name);
  return profileName ?? stringValue(artist?.name);
}

export function mapPathfinderItem(
  item: JsonRecord,
): ClientImportedTrack | undefined {
  const track = recordAt(item, "itemV2", "data");
  if (!track || track.__typename !== "Track") return undefined;

  const title = typeof track.name === "string" ? track.name.trim() : undefined;
  if (!title) return undefined;

  const artists = asArray(recordAt(track, "artists")?.items)
    .map(artistName)
    .filter((name): name is string => Boolean(name));
  const uri = typeof track.uri === "string" ? track.uri : "";
  const album = recordAt(track, "albumOfTrack");
  const coverSources = asArray(recordAt(album, "coverArt")?.sources);
  const coverUrl = stringValue(asRecord(coverSources[0])?.url);
  const durationMs = numberValue(
    recordAt(track, "trackDuration")?.totalMilliseconds,
  );

  const mapped: ClientImportedTrack = {
    sourceId: uri.split(":").pop() || String(track.id ?? ""),
    title,
    artists: artists.length > 0 ? artists : [FALLBACK_ARTIST],
  };
  const albumName = stringValue(album?.name);
  if (albumName) mapped.album = albumName;
  if (coverUrl) mapped.coverUrl = coverUrl;
  if (durationMs !== undefined) mapped.durationMs = durationMs;
  return mapped;
}

function missingContentError(body: unknown): Error {
  const playlist = recordAt(body, "data", "playlistV2");
  const playlistType = stringValue(playlist?.__typename) ?? "no playlistV2";
  const errors = asArray(recordAt(body)?.errors);
  const details =
    errors.length > 0
      ? `, errors: ${JSON.stringify(errors).slice(0, ERROR_TEXT_LIMIT)}`
      : "";
  return new Error(`no playlist content (${playlistType}${details})`);
}

function retryDelayMs(response: Response): number {
  const header = response.headers.get("retry-after");
  const raw = header || RETRY_AFTER_FALLBACK_SECONDS;
  return Number(raw) * 1000;
}

async function requestPage(
  playlistId: string,
  offset: number,
  session: SpotifySession,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(pathfinderUrl(playlistId, offset), {
    headers: pathfinderHeaders(session),
    signal,
  });
}

async function fetchPage(
  playlistId: string,
  offset: number,
  signal?: AbortSignal,
): Promise<JsonRecord | undefined> {
  let session = await getSpotifyGuestSession(signal);

  for (let attempt = 1; attempt <= PAGE_ATTEMPTS; attempt += 1) {
    try {
      const response = await requestPage(playlistId, offset, session, signal);
      if (response.status === 429) {
        await delay(retryDelayMs(response), signal);
        continue;
      }
      if (response.status === 401 || response.status === 403) {
        resetSpotifySessionCache();
        session = await getSpotifyGuestSession(signal);
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const body = (await response.json()) as unknown;
      const content = recordAt(body, "data", "playlistV2", "content");
      if (content) return content;
      throw missingContentError(body);
    } catch (error) {
      rethrowIfAborted(signal);
      log(
        "yellow",
        "import",
        `spotify page at ${offset} failed (attempt ${attempt}): ${String(error)}`,
      );
      if (attempt < PAGE_ATTEMPTS) await delay(500 * attempt, signal);
    }
  }
  return undefined;
}

export async function fetchSpotifyPlaylistTracks(
  playlistId: string,
  signal?: AbortSignal,
): Promise<PathfinderResult> {
  const tracks: ClientImportedTrack[] = [];
  let total: number | undefined;
  let offset = 0;
  let page = 0;

  for (;;) {
    const hasMore = total === undefined || offset < total;
    if (page >= MAX_PAGES || !hasMore) break;

    const content = await fetchPage(playlistId, offset, signal);
    if (!content) {
      if (page === 0) throw new Error("spotify pathfinder returned nothing");
      break;
    }

    const count = numberValue(content.totalCount);
    if (count !== undefined) total = count;

    const items = asArray(content.items).filter(isRecord);
    if (items.length === 0) break;

    for (const item of items) {
      const mapped = mapPathfinderItem(item);
      if (mapped) tracks.push(mapped);
    }

    offset += PAGE_LIMIT;
    page += 1;
    await delay(50, signal);
  }

  return { tracks, total };
}
