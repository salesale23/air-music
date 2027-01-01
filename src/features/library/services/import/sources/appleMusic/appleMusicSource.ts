import {
  asArray,
  asRecord,
  type JsonRecord,
  recordAt,
  stringValue,
} from "@/shared/utils/json";
import type {
  ClientImportedPlaylist,
  ClientImportedTrack,
} from "../../importTypes";
import { tryFetchJson } from "@/shared/api/tryFetch";
import { getAppleMusicWebToken } from "./appleMusicToken";
import {
  appendAppleMusicTracks,
  appleMusicPlaylistMeta,
} from "./appleMusicTracks";
import { parseAppleMusicUrl, type AppleMusicTarget } from "./appleMusicUrl";

const CATALOG_API = "https://api.music.apple.com";
const HOME_STOREFRONT = "us";
const MAX_TRACK_PAGES = 50;
const STATUS_UNAUTHORIZED = 401;
const STATUS_NOT_FOUND = 404;
const SOURCE_NAME = "apple_music";

const FAILURE = {
  notFound: "Apple Music item was not found.",
  emptyPlaylist: "No tracks found in the Apple Music playlist.",
} as const;

type CatalogAnswer = {
  resource: JsonRecord;
  token: string;
};

const authHeaders = (token: string) => ({ authorization: `Bearer ${token}` });

function catalogPath(target: AppleMusicTarget): string {
  const kind = `${target.type}s`;
  return `${CATALOG_API}/v1/catalog/${target.storefront}/${kind}/${encodeURIComponent(target.id)}`;
}

function absoluteCatalogUrl(next: string): string {
  return next.startsWith("http") ? next : `${CATALOG_API}${next}`;
}

function sendCatalogRequest(
  url: string,
  token: string,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(url, { headers: authHeaders(token), signal });
}

/** Loads the playlist or album record, refreshing the token once and trying the US storefront as a fallback. */
async function loadCatalogAnswer(
  inputUrl: string,
  signal?: AbortSignal,
): Promise<CatalogAnswer> {
  const target = parseAppleMusicUrl(inputUrl);
  const endpoint = catalogPath(target);
  let token = await getAppleMusicWebToken(false, signal);
  let response = await sendCatalogRequest(endpoint, token, signal);

  if (response.status === STATUS_UNAUTHORIZED) {
    token = await getAppleMusicWebToken(true, signal);
    response = await sendCatalogRequest(endpoint, token, signal);
  }

  if (
    response.status === STATUS_NOT_FOUND &&
    target.storefront !== HOME_STOREFRONT
  ) {
    const fallback = await sendCatalogRequest(
      catalogPath({ ...target, storefront: HOME_STOREFRONT }),
      token,
      signal,
    );
    if (fallback.ok) response = fallback;
  }

  if (!response.ok) {
    throw new Error(`Apple Music API request failed (${response.status}).`);
  }

  const body = asRecord((await response.json()) as unknown);
  const resource = asRecord(asArray(body?.data)[0]);
  if (!resource) throw new Error(FAILURE.notFound);
  return { resource, token };
}

/** Yields the raw track arrays from the continuation pages that follow the first one. */
async function* continuationPages(
  firstPage: string | undefined,
  token: string,
  signal?: AbortSignal,
): AsyncGenerator<unknown[]> {
  let nextPage = firstPage;
  for (let read = 0; nextPage && read < MAX_TRACK_PAGES; read += 1) {
    const payload = asRecord(
      await tryFetchJson(absoluteCatalogUrl(nextPage), {
        headers: authHeaders(token),
        signal,
      }),
    );
    const entries = asArray(payload?.data);
    if (entries.length === 0) return;
    yield entries;
    nextPage = stringValue(payload?.next);
  }
}

async function collectPlaylistTracks(
  resource: JsonRecord,
  token: string,
  signal?: AbortSignal,
): Promise<ClientImportedTrack[]> {
  const tracksRelationship = recordAt(resource, "relationships", "tracks");
  const collected: ClientImportedTrack[] = [];
  appendAppleMusicTracks(collected, asArray(tracksRelationship?.data));

  for await (const entries of continuationPages(
    stringValue(tracksRelationship?.next),
    token,
    signal,
  )) {
    const totalBefore = collected.length;
    appendAppleMusicTracks(collected, entries);
    if (collected.length === totalBefore) break;
  }
  return collected;
}

export async function importAppleMusic(
  inputUrl: string,
  signal?: AbortSignal,
): Promise<ClientImportedPlaylist> {
  const { resource, token } = await loadCatalogAnswer(inputUrl, signal);
  const tracks = await collectPlaylistTracks(resource, token, signal);
  if (tracks.length === 0) throw new Error(FAILURE.emptyPlaylist);

  return {
    source: SOURCE_NAME,
    sourceUrl: inputUrl,
    ...appleMusicPlaylistMeta(resource),
    tracks,
  };
}
