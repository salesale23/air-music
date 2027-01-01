import {
  asArray,
  asRecord,
  findFirst,
  type JsonRecord,
  numberValue,
  parseJsonSafe,
  recordAt,
  stringValue,
  trimmedString,
} from "@/shared/utils/json";
import type { ClientImportedTrack } from "../../importTypes";
import { tryFetchText } from "@/shared/api/tryFetch";
import type { SpotifyEntityType } from "./spotifyUrl";

export interface SpotifyEmbedData {
  title?: string;
  description?: string;
  coverUrl?: string;
  tracks: ClientImportedTrack[];
}

const NEXT_DATA_SCRIPT =
  /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/;
const INITIAL_STATE_SCRIPT =
  /<script id="(?:initial-state|session)"[^>]*>([\s\S]*?)<\/script>/;
const SPOTIFY_ARTIST = "Spotify Artist";

function firstImageUrl(list: unknown): string | undefined {
  for (const entry of asArray(list)) {
    const url = stringValue(asRecord(entry)?.url);
    if (url) return url;
  }
  return undefined;
}

function embedCoverUrl(entity: JsonRecord): string | undefined {
  const direct = [
    entity.image,
    entity.coverUrl,
    entity.thumbnail,
  ]
    .map((value) => trimmedString(value))
    .find((value): value is string => Boolean(value));
  if (direct) return direct;

  const coverArt = entity.coverArt;
  if (coverArt && typeof coverArt === "object") {
    const fromCoverArt = firstImageUrl((coverArt as JsonRecord).sources);
    if (fromCoverArt) return fromCoverArt;
  }
  return firstImageUrl(entity.images);
}

function splitArtists(subtitle: unknown): string[] {
  const text = typeof subtitle === "string" ? subtitle : "";
  return text
    .split(/,[\s\u00A0]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function parseJsonScript(html: string, pattern: RegExp): unknown {
  const payload = html.match(pattern)?.[1];
  return payload ? parseJsonSafe(payload) : undefined;
}

function embedJson(html: string): unknown {
  const nextData = parseJsonScript(html, NEXT_DATA_SCRIPT);
  if (nextData !== undefined && nextData !== null) return nextData;
  return parseJsonScript(html, INITIAL_STATE_SCRIPT);
}

function findEntity(data: unknown): JsonRecord | undefined {
  const pageProps = recordAt(data, "props", "pageProps");
  if (!pageProps?.state) return findFirst(data, "entity");
  return recordAt(pageProps, "state", "data", "entity");
}

function artistsOrFallback(raw: unknown): string[] {
  const names = splitArtists(raw);
  return names.length > 0 ? names : [SPOTIFY_ARTIST];
}

function mapTrackListItem(
  rawItem: unknown,
  entityType: SpotifyEntityType,
  title: string,
): ClientImportedTrack | undefined {
  const item = asRecord(rawItem);
  const trackTitle = trimmedString(item?.title);
  if (!item || !trackTitle) return undefined;

  const uri = typeof item.uri === "string" ? item.uri : "";
  const mapped: ClientImportedTrack = {
    sourceId: uri.split(":").pop() || String(item.uid ?? ""),
    title: trackTitle,
    artists: artistsOrFallback(item.subtitle),
    durationMs: numberValue(item.duration),
  };
  if (entityType === "album" && title) mapped.album = title;
  return mapped;
}

function standaloneTrack(
  entity: JsonRecord,
  entityId: string,
  title: string,
): ClientImportedTrack {
  return {
    sourceId: entityId,
    title,
    artists: artistsOrFallback(entity.subtitle),
    durationMs: numberValue(entity.duration),
  };
}

export function parseSpotifyEmbedHtml(
  html: string,
  entityType: SpotifyEntityType,
  entityId: string,
  fallbackTitle: string,
): SpotifyEmbedData {
  const entity = findEntity(embedJson(html));
  if (!entity) return { tracks: [] };

  const title = trimmedString(entity.title) || trimmedString(entity.name);
  const description = trimmedString(entity.subtitle);
  const listTitle = title ?? fallbackTitle;
  const tracks: ClientImportedTrack[] = [];
  for (const rawItem of asArray(entity.trackList)) {
    const track = mapTrackListItem(rawItem, entityType, listTitle);
    if (track) tracks.push(track);
  }

  if (tracks.length === 0 && entityType === "track" && title) {
    tracks.push(standaloneTrack(entity, entityId, title));
  }

  const coverUrl = embedCoverUrl(entity);
  return {
    title,
    description,
    ...(coverUrl ? { coverUrl } : {}),
    tracks,
  };
}

export async function fetchSpotifyEmbed(
  entityType: SpotifyEntityType,
  entityId: string,
  fallbackTitle: string,
  signal?: AbortSignal,
): Promise<SpotifyEmbedData> {
  const url = `https://open.spotify.com/embed/${entityType}/${encodeURIComponent(entityId)}`;
  const html = await tryFetchText(url, { signal });
  if (!html) return { tracks: [] };
  return parseSpotifyEmbedHtml(html, entityType, entityId, fallbackTitle);
}
