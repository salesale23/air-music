import {
  asRecord,
  type JsonRecord,
  numberValue,
  stringValue,
} from "@/shared/utils/json";
import { soundCloudCover } from "@/shared/media/soundcloud";
import type { ClientImportedTrack } from "../../importTypes";
import { withoutArtistPrefix } from "../../shared/titles";

// Prefixes used to namespace SoundCloud ids inside the local library.
const USER_ID_PREFIX = `sc_user_`;
const CANONICAL_PREFIX = "sc:";
const EMPTY_SOURCE_ID = "";

/**
 * Most uploads carry their own artwork, but reupload channels often leave
 * artwork_url empty. SoundCloud then falls back to the set artwork or the
 * uploader's avatar, so the same fallback chain is mirrored here.
 */
function resolveTrackCover(
  item: JsonRecord,
  user: JsonRecord | undefined,
  fallbackArtworkUrl?: string,
): string | undefined {
  const ownCover = soundCloudCover(item.artwork_url)?.url;
  if (ownCover !== undefined) return ownCover;
  const fallbackCover = soundCloudCover(fallbackArtworkUrl)?.url;
  if (fallbackCover !== undefined) return fallbackCover;
  return soundCloudCover(user?.avatar_url)?.url;
}

function pickArtist(
  publisherArtist: string | undefined,
  user: JsonRecord | undefined,
): unknown {
  const trimmed = publisherArtist?.trim();
  return trimmed ? trimmed : user?.username;
}

export function mapSoundCloudTrack(
  item: JsonRecord,
  fallbackArtworkUrl?: string,
): ClientImportedTrack | undefined {
  const publisher = asRecord(item.publisher_metadata);
  const user = asRecord(item.user);
  const publisherArtist = stringValue(publisher?.artist);
  const artist = pickArtist(publisherArtist, user);
  const title =
    typeof item.title === "string"
      ? withoutArtistPrefix(item.title, publisherArtist)
      : undefined;
  if (typeof title !== "string" || typeof artist !== "string") return undefined;

  const artwork = resolveTrackCover(item, user, fallbackArtworkUrl);
  const artistId =
    typeof user?.id === "number" ? `${USER_ID_PREFIX}${user.id}` : undefined;
  return {
    sourceId: String(item.id ?? EMPTY_SOURCE_ID),
    title,
    artists: [artist],
    artistIds: [artistId],
    album: stringValue(publisher?.release_title),
    durationMs: numberValue(item.duration),
    ...(artwork ? { coverUrl: artwork } : {}),
  };
}

export function soundCloudCanonicalId(sourceId: string): string {
  if (sourceId.startsWith(CANONICAL_PREFIX)) return sourceId;
  return `sc:${sourceId}`;
}
