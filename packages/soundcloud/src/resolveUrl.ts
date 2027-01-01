import type { SearchResult, SearchType } from "./types";
import { rethrowIfAborted } from "@air/shared/abort";
import { type JsonRecord, numberValue, trimmedString } from "@air/shared/json";
import type { SoundCloudApi } from "./api";
import { getJson } from "./request";
import { soundCloudPlaylistId } from "./ids";
import {
  mapSoundCloudArtist,
  mapSoundCloudCatalogTrack,
  soundCloudCover,
  soundCloudPlaylistCover,
  soundCloudYear,
} from "./mappers";

const SOUNDCLOUD_LINK = /^(?:https?:\/\/)?(?:www\.|m\.|on\.)?soundcloud\.com\/\S+$/i;
const SHORT_LINK_HOST = "on.soundcloud.com";

export function isSoundCloudUrl(value: string): boolean {
  return SOUNDCLOUD_LINK.test(value.trim());
}

function withoutQuery(value: string): string {
  const url = new URL(value);
  return `${url.origin}${url.pathname}`;
}

async function canonicalLink(api: SoundCloudApi, value: string, signal?: AbortSignal): Promise<string> {
  const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  if (url.hostname.toLowerCase() === SHORT_LINK_HOST) {
    try {
      const response = await api.fetch(url.toString(), { redirect: "follow", signal });
      if (response.url) return withoutQuery(response.url);
    } catch {
      rethrowIfAborted(signal);
    }
  }
  return `https://soundcloud.com${url.pathname}`;
}

function setToResult(record: JsonRecord): SearchResult | null {
  const id = numberValue(record.id);
  const title = trimmedString(record.title);
  if (id === undefined || !title) return null;
  const cover = soundCloudPlaylistCover(record);
  const artist = mapSoundCloudArtist(record.user);
  if (record.is_album === true || trimmedString(record.set_type)) {
    const year = soundCloudYear(record);
    return {
      type: "album",
      id: soundCloudPlaylistId(id),
      title,
      artists: artist ? [artist] : [],
      ...(year ? { year } : {}),
      ...(cover ? { cover } : {}),
    };
  }
  return {
    type: "playlist",
    id: soundCloudPlaylistId(id),
    title,
    ...(artist ? { author: artist.name } : {}),
    ...(cover ? { cover } : {}),
  };
}

function resolvedToResult(record: JsonRecord): SearchResult | null {
  if (record.kind === "user") {
    const artist = mapSoundCloudArtist(record);
    const cover = soundCloudCover(record.avatar_url);
    return artist ? { type: "artist", ...artist, ...(cover ? { cover } : {}) } : null;
  }
  if (record.kind === "playlist") return setToResult(record);
  if (record.kind === "track") {
    const track = mapSoundCloudCatalogTrack(record);
    return track ? { ...track, type: "track" } : null;
  }
  return null;
}

function typeMatches(result: SearchResult, wanted: SearchType): boolean {
  return wanted === "all" || result.type === wanted;
}

/** What a soundcloud.com link (or its on.soundcloud.com short form) points at, when of the wanted type. */
export async function resolveSoundCloudUrl(
  api: SoundCloudApi,
  value: string,
  wanted: SearchType = "all",
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const url = await canonicalLink(api, value.trim(), signal);
  const result = resolvedToResult(await getJson(api, "/resolve", { url }, signal));
  return result && typeMatches(result, wanted) ? [result] : [];
}