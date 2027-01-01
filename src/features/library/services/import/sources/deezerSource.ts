import {
  asArray,
  asRecord,
  type JsonRecord,
  numberValue,
  stringValue,
} from "@/shared/utils/json";
import type {
  ClientImportedPlaylist,
  ClientImportedTrack,
} from "../importTypes";
import { tryFetchJson } from "@/shared/api/tryFetch";
import { requireOk } from "../shared/http";

const DEEZER_API = "https://api.deezer.com";

export interface DeezerSearchTrack {
  sourceId: string;
  title: string;
  artists: string[];
  album?: string;
  durationMs?: number;
  coverUrl?: string;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    const text = stringValue(value);
    if (text !== undefined) return text;
  }
  return undefined;
}

function parseDeezerTrack(
  rawItem: unknown,
  requireBothNames = false,
): ClientImportedTrack | undefined {
  const item = asRecord(rawItem);
  if (!item) return undefined;
  const title = stringValue(item.title);
  const artist = stringValue(asRecord(item.artist)?.name);
  if (title === undefined || artist === undefined) return undefined;
  if (requireBothNames && (!title || !artist)) return undefined;

  const album = asRecord(item.album);
  const cover = firstString(album?.cover_big, album?.cover);
  const seconds = numberValue(item.duration);
  const parsed: ClientImportedTrack = {
    sourceId: String(item.id ?? ""),
    title,
    artists: [artist],
    album: stringValue(album?.title),
    durationMs: seconds === undefined ? undefined : seconds * 1000,
  };
  if (cover) parsed.coverUrl = cover;
  return parsed;
}

const searchQuery = (artist: string, title: string) =>
  [artist, title]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");

export async function searchDeezerTracks(
  artist: string,
  title: string,
  signal?: AbortSignal,
  limit = 10,
): Promise<DeezerSearchTrack[]> {
  const q = searchQuery(artist, title);
  if (!q) return [];

  const url = `${DEEZER_API}/search?q=${encodeURIComponent(q)}&limit=${limit}`;
  const body = asRecord(await tryFetchJson(url, { signal }));
  if (!body || body.error) return [];

  const found: DeezerSearchTrack[] = [];
  for (const raw of asArray(body.data)) {
    const parsed = parseDeezerTrack(raw, true);
    if (parsed) found.push(parsed);
  }
  return found;
}

function appendDeezerTracks(tracks: ClientImportedTrack[], data: unknown[]) {
  for (const raw of data) {
    const parsed = parseDeezerTrack(raw);
    if (parsed) tracks.push(parsed);
  }
}

async function collectNextPages(
  firstNext: string | undefined,
  tracks: ClientImportedTrack[],
  signal?: AbortSignal,
): Promise<number> {
  let nextUrl = firstNext;
  let pages = 0;
  while (nextUrl && pages < 50) {
    pages += 1;
    const body = asRecord(await tryFetchJson(nextUrl, { signal }));
    const data = asArray(body?.data);
    if (!body || data.length === 0) break;
    appendDeezerTracks(tracks, data);
    nextUrl = stringValue(body.next);
  }
  return pages;
}

async function fillMissingPages(
  id: string,
  body: JsonRecord | undefined,
  tracks: ClientImportedTrack[],
  alreadyRead: number,
  signal?: AbortSignal,
): Promise<void> {
  const expected = numberValue(body?.nb_tracks);
  let pages = alreadyRead;
  while (expected && tracks.length < expected && pages < 60) {
    pages += 1;
    const url = `${DEEZER_API}/playlist/${id}/tracks?limit=100&index=${tracks.length}`;
    const response = asRecord(await tryFetchJson(url, { signal }));
    const data = asArray(response?.data);
    if (data.length === 0) break;
    const before = tracks.length;
    appendDeezerTracks(tracks, data);
    if (tracks.length === before) break;
  }
}

export async function importDeezer(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<ClientImportedPlaylist> {
  const id = new URL(rawUrl).pathname.split("/").filter(Boolean).at(-1);
  if (!id || !/^\d+$/.test(id)) {
    throw new Error("Deezer playlist URL is invalid.");
  }

  const response = await fetch(`${DEEZER_API}/playlist/${id}`, { signal });
  requireOk(response, "Deezer");
  const body = asRecord((await response.json()) as unknown);
  const tracks: ClientImportedTrack[] = [];
  const trackPage = asRecord(body?.tracks);
  appendDeezerTracks(tracks, asArray(trackPage?.data));

  const pagesRead = await collectNextPages(
    stringValue(trackPage?.next),
    tracks,
    signal,
  );
  await fillMissingPages(id, body, tracks, pagesRead, signal);

  const coverUrl = firstString(
    body?.cover_xl,
    body?.picture_xl,
    body?.cover_big,
    body?.picture_big,
    body?.picture,
  );
  const title = firstString(body?.title) ?? "Imported Deezer playlist";
  return {
    source: "deezer",
    sourceUrl: rawUrl,
    title,
    description: stringValue(body?.description),
    ...(coverUrl ? { coverUrl } : {}),
    tracks,
  };
}

// Deezer rejects an empty q with {"error":{"type":"ParameterException","message":"empty parameter","code":500}},
// hence searchDeezerTracks skips the request when both parts are blank.
