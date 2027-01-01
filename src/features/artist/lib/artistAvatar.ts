import { api, mediaUrl } from "@/shared/api";
import type { TrackArtist } from "@/shared/types";

export const AVATAR_PIXELS = 96;

const artistAvatarCache = new Map<string, string | null>();
const pendingArtistAvatars = new Map<string, Promise<string | null>>();
/** sized avatar urls already handed to the browser's image cache */
const warmedAvatars = new Set<string>();

function isKnownArtistId(id: string | undefined): id is string {
  return Boolean(id) && id !== "unknown";
}

export function primaryArtistId(
  artistId?: string,
  artistList?: TrackArtist[],
): string | undefined {
  const candidate = artistId || artistList?.[0]?.id;
  return isKnownArtistId(candidate) ? candidate : undefined;
}

/** the first one or two real artist ids of a track, lead artist first and no repeats */
export function avatarArtistIds(
  artistId?: string,
  artistList?: TrackArtist[],
): string[] {
  const candidates: (string | undefined)[] = [artistId];
  for (const artist of artistList ?? []) candidates.push(artist.id);

  const ids: string[] = [];
  for (const candidate of candidates) {
    if (!isKnownArtistId(candidate)) continue;
    if (ids.includes(candidate)) continue;
    ids.push(candidate);
    if (ids.length === 2) break;
  }
  return ids;
}

export function cachedArtistAvatar(
  artistId: string,
): string | null | undefined {
  return artistAvatarCache.get(artistId);
}

/** asks the api for an artist's picture; any failure simply means no picture */
async function fetchArtistAvatar(artistId: string): Promise<string | null> {
  try {
    const raw = await api.getArtistImage(artistId);
    return raw ? mediaUrl(raw) || null : null;
  } catch {
    return null;
  }
}

export function loadArtistAvatar(artistId: string): Promise<string | null> {
  const inFlight = pendingArtistAvatars.get(artistId);
  if (inFlight) return inFlight;

  const request = fetchArtistAvatar(artistId).then((url) => {
    artistAvatarCache.set(artistId, url);
    pendingArtistAvatars.delete(artistId);
    return url;
  });
  pendingArtistAvatars.set(artistId, request);
  return request;
}

const GOOGLE_AVATAR_HOST = /[a-zA-Z0-9_-]+\.(?:googleusercontent|ggpht)\.com/i;
const GOOGLE_AVATAR_SIZE = /=(?:w\d+-h\d+|s\d+)(?:-[a-zA-Z0-9_-]+)*$/;

/** Google-hosted avatars take their size in the url; every other host is left as it is */
export function sizedAvatarUrl(url: string, size: number): string {
  if (!GOOGLE_AVATAR_HOST.test(url)) return url;
  const wanted = `=s${size}-c`;
  if (!GOOGLE_AVATAR_SIZE.test(url)) return url + wanted;
  return url.replace(GOOGLE_AVATAR_SIZE, wanted);
}

function warmAvatar(url: string): void {
  const sized = sizedAvatarUrl(url, AVATAR_PIXELS);
  if (warmedAvatars.has(sized)) return;
  warmedAvatars.add(sized);
  const img = new Image();
  img.decoding = "async";
  img.src = sized;
  void img.decode().catch(() => {
    warmedAvatars.delete(sized);
  });
}

export async function preloadArtistAvatars(
  artistId?: string,
  artistList?: TrackArtist[],
): Promise<void> {
  if (typeof Image === "undefined") return;
  const ids = avatarArtistIds(artistId, artistList);
  const urls = await Promise.all(ids.map(loadArtistAvatar));
  for (const url of urls) {
    if (url) warmAvatar(url);
  }
}
