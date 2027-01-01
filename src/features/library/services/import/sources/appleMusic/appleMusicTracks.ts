import {
  asRecord,
  type JsonRecord,
  numberValue,
  stringValue,
} from "@/shared/utils/json";
import type { ClientImportedTrack } from "../../importTypes";

const GRID_ARTWORK_SIZE = "400";
const ARTIST_SEPARATOR = /(?:,\s*|\s*&\s*)/;
const UNKNOWN_ARTIST = "Apple Music Artist";
const UNTITLED_PLAYLIST = "Imported Apple Music playlist";

function trimmedText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length > 0 ? text : undefined;
}

function firstText(...candidates: unknown[]): string | undefined {
  for (const candidate of candidates) {
    const text = trimmedText(candidate);
    if (text) return text;
  }
  return undefined;
}

/** Artwork URL sized to the importer's 400px grid. */
function artworkUrl(
  rawArtwork: unknown,
  size = GRID_ARTWORK_SIZE,
): string | undefined {
  return stringValue(asRecord(rawArtwork)?.url)
    ?.replaceAll("{w}", size)
    ?.replaceAll("{h}", size);
}

function splitArtists(rawArtistName: unknown): string[] {
  const line = trimmedText(rawArtistName);
  if (!line) return [UNKNOWN_ARTIST];
  const names = line
    .split(ARTIST_SEPARATOR)
    .map((name) => name.trim())
    .filter(Boolean);
  return names.length > 0 ? names : [line];
}

export function mapAppleMusicTrack(
  raw: unknown,
): ClientImportedTrack | undefined {
  const entry = asRecord(raw);
  const attributes = asRecord(entry?.attributes);
  if (!entry || !attributes) return undefined;

  const title = trimmedText(attributes.name);
  if (!title) return undefined;

  const album = trimmedText(attributes.albumName);
  const coverUrl = artworkUrl(attributes.artwork);
  const catalogId = asRecord(attributes.playParams)?.id ?? entry.id ?? "";

  return {
    sourceId: String(catalogId),
    title,
    artists: splitArtists(attributes.artistName),
    durationMs: numberValue(attributes.durationInMillis),
    ...(album ? { album } : {}),
    ...(coverUrl ? { coverUrl } : {}),
  };
}

export function appendAppleMusicTracks(
  tracks: ClientImportedTrack[],
  items: unknown[],
): void {
  const mapped = items
    .map((item) => mapAppleMusicTrack(item))
    .filter((track): track is ClientImportedTrack => track !== undefined);
  tracks.push(...mapped);
}

export function appleMusicPlaylistMeta(resource: JsonRecord): {
  title: string;
  description?: string;
  coverUrl?: string;
} {
  const attributes = asRecord(resource.attributes);
  const descriptionSource = asRecord(attributes?.description);
  const description =
    typeof descriptionSource?.standard === "string"
      ? trimmedText(descriptionSource.standard)
      : trimmedText(descriptionSource?.short);
  const coverUrl = artworkUrl(attributes?.artwork);
  return {
    title: firstText(attributes?.name, attributes?.title) ?? UNTITLED_PLAYLIST,
    ...(description ? { description } : {}),
    ...(coverUrl ? { coverUrl } : {}),
  };
}
