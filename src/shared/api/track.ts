import { mediaUrl } from "./media";

import type { Track as ContractTrack } from "../contracts";
import type { Track } from "../types";

export type ArtistLike =
  string | { id?: string | null; name?: string | null } | null | undefined;

function trimmed(value: unknown): string | null {
  return typeof value === "string" ? value.trim() : null;
}

function nameFromRecord(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const rec = value as Record<string, unknown>;
  const direct = trimmed(rec.name);
  if (direct !== null) return direct;
  const flatArtist = trimmed(rec.artist);
  if (flatArtist !== null) return flatArtist;
  if (rec.artist && typeof rec.artist === "object") {
    const nested = trimmed((rec.artist as { name?: unknown }).name);
    if (nested !== null) return nested;
  }
  return trimmed(rec.title);
}

export function artistNameOf(value: ArtistLike): string {
  if (typeof value === "string") return value.trim();
  return nameFromRecord(value) ?? "";
}

function artistEntries(value: unknown): { id: string; name: string }[] {
  if (!Array.isArray(value)) return [];
  const entries: { id: string; name: string }[] = [];
  for (const entry of value) {
    const name = artistNameOf(entry as ArtistLike);
    if (!name) continue;
    const rawId = (entry as Record<string, unknown>)?.id;
    entries.push({
      id: typeof rawId === "string" ? rawId : "",
      name,
    });
  }
  return entries;
}

export function normalizeTrackArtists<T>(track: T): T {
  if (!track || typeof track !== "object") return track;
  const rec = track as Record<string, unknown>;
  const list = artistEntries(rec.artistList);
  const text =
    formatArtists(rec.artists) || list.map((entry) => entry.name).join(", ");
  return {
    ...rec,
    artists: text,
    artistList: list.length > 0 ? list : undefined,
  } as T;
}

export function formatArtists(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (!Array.isArray(value)) return artistNameOf(value as ArtistLike);
  const names: string[] = [];
  for (const item of value) {
    const name = artistNameOf(item);
    if (name) names.push(name);
  }
  return names.join(", ");
}

function sourceArtistList(raw: unknown): { id: string; name: string }[] {
  if (typeof raw === "string") {
    return raw.trim() ? [{ id: "", name: raw }] : [];
  }
  if (!Array.isArray(raw)) return [];
  return artistEntries(raw).map((entry) => ({
    id: entry.id || "",
    name: entry.name,
  }));
}

function sourceArtistsText(
  raw: unknown,
  list: { id: string; name: string }[],
): string {
  if (typeof raw === "string") return raw;
  if (raw && !Array.isArray(raw)) return formatArtists(raw);
  return list
    .map((entry) => entry.name)
    .filter(Boolean)
    .join(", ");
}

// the view model the ui renders from an api / catalog Track: artists as one
// string plus the list, the cover url, 0 for an unknown duration
export function toClientTrack(source: ContractTrack | null | undefined): Track {
  if (!source) {
    return {
      id: "",
      title: "",
      artists: "",
      coverUrl: "",
      durationMs: 0,
      playCount: 0,
    };
  }

  const rawArtists = source.artists as unknown;
  const artistList = sourceArtistList(rawArtists);
  const artistsString = sourceArtistsText(rawArtists, artistList);
  const rawCoverUrl = (source as Record<string, unknown>).coverUrl;
  const coverUrl = source.cover
    ? mediaUrl(source.cover.url)
    : typeof rawCoverUrl === "string"
      ? rawCoverUrl
      : "";

  // Wire tracks do not declare a release date; catalog shapes may still carry one.
  const rawReleaseDate = (source as { releaseDate?: unknown }).releaseDate;
  return {
    id: source.id ?? "",
    title: source.title ?? "",
    artists: artistsString,
    artistList: artistList.length > 0 ? artistList : undefined,
    artistId: artistList.find((artist) => artist.id)?.id,
    coverUrl,
    durationMs: source.durationMs ?? 0,
    playCount: 0,
    ...(source.plays !== undefined ? { plays: source.plays } : {}),
    explicit: source.explicit,
    ...(source.audioVariant ? { audioVariant: source.audioVariant } : {}),
    ...(source.unavailable ? { unavailable: true } : {}),
    ...(source.unavailableReason
      ? { unavailableReason: source.unavailableReason }
      : {}),
    album: source.album,
    ...(typeof rawReleaseDate === "string" && rawReleaseDate
      ? { releaseDate: rawReleaseDate }
      : {}),
    ...(source.sources ? { sources: source.sources } : {}),
    ...(source.genre ? { genre: source.genre } : {}),
    ...(source.tags?.length ? { tags: source.tags } : {}),
    ...(source.spotifyId ? { spotifyId: source.spotifyId } : {}),
  };
}

function contractArtists(track: Track): { id: string | null; name: string }[] {
  const raw: unknown = (track as { artists?: unknown }).artists;
  const fromList =
    track.artistList && track.artistList.length > 0
      ? track.artistList
      : undefined;
  if (fromList) {
    return (fromList as unknown[])
      .map((entry) => ({
        id: (entry as { id?: string | null })?.id || null,
        name: artistNameOf(entry as ArtistLike),
      }))
      .filter((entry) => entry.name);
  }
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => ({
        id: (entry as { id?: string | null })?.id ?? null,
        name: artistNameOf(entry),
      }))
      .filter((entry) => entry.name);
  }
  if (typeof raw === "string") {
    return raw
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => ({ id: null, name }));
  }
  const fallback = formatArtists(raw);
  return fallback ? [{ id: null, name: fallback }] : [];
}

export function toContractTrack(track: Track): ContractTrack | undefined {
  const title = track.title?.trim();
  if (!track.id || !title) return undefined;
  const artists = contractArtists(track);
  return {
    id: track.id,
    title,
    artists: artists.length > 0 ? artists : [{ id: null, name: "Unknown" }],
    durationMs: track.durationMs > 0 ? Math.round(track.durationMs) : null,
    ...(track.album?.id && track.album?.title
      ? { album: { id: track.album.id, title: track.album.title } }
      : {}),
    ...(track.coverUrl
      ? { cover: { url: track.coverUrl, width: null, height: null } }
      : {}),
    ...(track.explicit !== undefined ? { explicit: track.explicit } : {}),
  };
}
