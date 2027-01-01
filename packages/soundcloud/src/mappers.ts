import type { ArtistAlbum, ArtistRelease, Cover, ListedTrack } from "./types";
import { asArray, asRecord, type JsonRecord, numberValue, trimmedString } from "@air/shared/json";
import { soundCloudPlaylistId, soundCloudTrackId, soundCloudUserId } from "./ids";

const ARTWORK_EDGE = 500;
const ARTWORK_SIZE_SUFFIX = /-(?:large|t\d+x\d+|crop|original)(?=\.[a-z]+$)/i;

export interface SoundCloudArtistRef {
  id: string;
  name: string;
}

export function soundCloudCover(rawUrl: unknown): Cover | undefined {
  const url = trimmedString(rawUrl);
  if (!url) return undefined;
  return {
    url: url.replace(ARTWORK_SIZE_SUFFIX, `-t${ARTWORK_EDGE}x${ARTWORK_EDGE}`),
    width: ARTWORK_EDGE,
    height: ARTWORK_EDGE,
    fallbackUrl: url,
  };
}

export function mapSoundCloudArtist(rawUser: unknown): SoundCloudArtistRef | undefined {
  const user = asRecord(rawUser);
  const id = numberValue(user?.id);
  const name = trimmedString(user?.username);
  return id !== undefined && name ? { id: soundCloudUserId(id), name } : undefined;
}

export function mapSoundCloudCatalogTrack(rawTrack: unknown): ListedTrack | null {
  const track = asRecord(rawTrack);
  const id = numberValue(track?.id);
  const title = trimmedString(track?.title);
  if (!track || id === undefined || !title) return null;
  const artist = mapSoundCloudArtist(track.user);
  const publisher = asRecord(track.publisher_metadata);
  const cover = soundCloudCover(track.artwork_url) ?? soundCloudCover(asRecord(track.user)?.avatar_url);
  const plays = numberValue(track.playback_count);
  const genre = trimmedString(track.genre);
  const tagList = trimmedString(track.tag_list)?.split(/\s+/).filter(Boolean);
  return {
    id: soundCloudTrackId(id),
    title,
    artists: artist ? [artist] : [],
    durationMs: numberValue(track.duration) ?? 0,
    ...(cover ? { cover } : {}),
    ...(publisher?.explicit === true ? { explicit: true } : {}),
    ...(plays !== undefined && plays >= 0 ? { plays } : {}),
    ...(genre ? { genre } : {}),
    ...(tagList && tagList.length > 0 ? { tags: tagList } : {}),
  };
}

export function mapSoundCloudTracks(rawTracks: unknown): ListedTrack[] {
  const tracks: ListedTrack[] = [];
  for (const raw of asArray(rawTracks)) {
    const track = mapSoundCloudCatalogTrack(raw);
    if (track) tracks.push(track);
  }
  return tracks;
}

export function soundCloudYear(record: JsonRecord): number | undefined {
  const dateText =
    trimmedString(record.release_date) ??
    trimmedString(record.display_date) ??
    trimmedString(record.created_at);
  const year = dateText ? Number.parseInt(dateText.slice(0, 4), 10) : Number.NaN;
  return Number.isFinite(year) && year > 1900 ? year : undefined;
}

export function soundCloudPlaylistCover(record: JsonRecord): Cover | undefined {
  const firstTrack = asRecord(asArray(record.tracks)[0]);
  return (
    soundCloudCover(record.artwork_url) ??
    soundCloudCover(firstTrack?.artwork_url) ??
    soundCloudCover(asRecord(record.user)?.avatar_url)
  );
}

export function mapSoundCloudRelease(rawPlaylist: unknown): ArtistAlbum | null {
  const record = asRecord(rawPlaylist);
  const id = numberValue(record?.id);
  const title = trimmedString(record?.title);
  if (!record || id === undefined || !title) return null;
  const cover = soundCloudPlaylistCover(record);
  const year = soundCloudYear(record);
  const trackCount = numberValue(record.track_count);
  return {
    id: soundCloudPlaylistId(id),
    title,
    ...(year ? { year } : {}),
    ...(cover ? { cover } : {}),
    ...(trackCount !== undefined ? { trackCount, totalTracks: trackCount } : {}),
  };
}

export function soundCloudReleaseType(rawPlaylist: unknown): ArtistRelease["releaseType"] | "album" {
  const setType = trimmedString(asRecord(rawPlaylist)?.set_type)?.toLowerCase();
  if (setType === "single") return "single";
  if (setType === "ep") return "ep";
  return "album";
}