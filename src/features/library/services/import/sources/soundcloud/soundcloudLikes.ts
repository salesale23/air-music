import {
  asArray,
  asRecord,
  type JsonRecord,
  stringValue,
} from "@/shared/utils/json";
import { fetchSoundCloudApi, SOUNDCLOUD_API } from "@/shared/media/soundcloud";
import { log } from "@/shared/utils/logger";
import type { SoundCloudCollection } from "./soundcloudCollection";

export const MAX_LIKES_PAGES = 500;

const LIKES_PAGE_SIZE = 50;
const LOG_LEVEL = "yellow";
const LOG_SCOPE = "import";
const KIND_USER = "user";
const KIND_TRACK = "track";

function logLikes(message: string) {
  log(LOG_LEVEL, LOG_SCOPE, message);
}

export function isSoundCloudUserEntity(
  body: JsonRecord,
  isLikesUrl: boolean,
): boolean {
  if (body.kind === KIND_USER || isLikesUrl) return true;
  return typeof body.id === "number" && !body.tracks;
}

function likedTrack(item: unknown): JsonRecord | undefined {
  const record = asRecord(item);
  if (!record) return undefined;
  const wrapped = asRecord(record.track);
  return wrapped ?? (record.kind === KIND_TRACK ? record : undefined);
}

function nextLikesUrl(nextHref: unknown): string | null {
  const href = stringValue(nextHref);
  if (!href || !href.trim()) return null;
  return href;
}

export async function collectSoundCloudLikes(
  body: JsonRecord,
  fallbackUsername: string,
  collection: SoundCloudCollection,
  signal?: AbortSignal,
): Promise<void> {
  const username = stringValue(body.username) ?? fallbackUsername;
  collection.title = `${username} — Likes`;
  collection.description = `Liked tracks from SoundCloud user ${username}`;

  const visitedPages = new Set<string>();
  let nextUrl: string | null =
    `/users/${String(body.id)}/likes?limit=${LIKES_PAGE_SIZE}`;
  while (nextUrl) {
    const pageKey = new URL(nextUrl, SOUNDCLOUD_API).href;
    if (visitedPages.has(pageKey)) break;
    if (visitedPages.size >= MAX_LIKES_PAGES) {
      logLikes(
        `soundcloud likes import stopped at ${MAX_LIKES_PAGES} pages with ${collection.rawTracks.length} tracks`,
      );
      break;
    }
    visitedPages.add(pageKey);
    const response = await fetchSoundCloudApi(nextUrl, {}, { signal });
    if (!response.ok) {
      logLikes(
        `soundcloud likes import is partial: page ${visitedPages.size} failed with ${response.status}, kept ${collection.rawTracks.length} tracks`,
      );
      break;
    }
    const likesBody = asRecord((await response.json()) as unknown);
    const entries = asArray(likesBody?.collection);
    for (const entry of entries) {
      const track = likedTrack(entry);
      if (track) collection.rawTracks.push(track);
    }
    nextUrl = nextLikesUrl(likesBody?.next_href);
  }
}
