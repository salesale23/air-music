import { ApiError as ApiFailure } from "../apiError";
import { call as apiCall } from "../call";
import { isLocalOnlyBaseUrl as isLocalOnly } from "../baseUrl";
import {
  addLocalPlaylistTracks as appendLocalTracks,
  createLocalPlaylist as makeLocalPlaylist,
  deleteLocalPlaylist as removeLocalPlaylist,
  getLocalPlaylist as findLocalPlaylist,
  isLocalPlaylistId as isLocalPlaylist,
  listLocalPlaylists as localPlaylists,
  readLocalPlaylistDetails as localPlaylistDetails,
} from "../localPlaylists";
import { clientCatalog as catalog } from "../clientCatalog";
import { toClientTrack as clientTrack } from "../track";
import { request as httpRequest } from "../http/request";
import type { Track } from "@/shared/types";
import { DEFAULT_TIMEOUT_MS as DEFAULT_TIMEOUT } from "../http/fetchWithTimeout";
import { isLocalTrackId as isDeviceTrack } from "@/shared/media/local";
import {
  createTranslatorSync as translatorSync,
  getStoredLocale as storedLocale,
} from "@/languages";
import type {
  AddItemsResult,
  ApiBody,
  ApiResponse,
  ApiRoute,
  Track as CatalogTrack,
  UserPlaylist,
  UserPlaylistDetails,
} from "@/shared/contracts";

type NullableText = string | null;
type PlaylistRecord = UserPlaylist;
type AddOutcome = AddItemsResult;
type PlaylistReadResult = UserPlaylistRead;
type PlaylistList = { items: UserPlaylist[] };

type PlaylistOwner = {
  username: NullableText;
  displayName: NullableText;
  avatarUrl: NullableText;
};

type SearchItemShape = {
  playlist: PlaylistRecord;
  owner: PlaylistOwner;
};

export type UserPlaylistRead = { notModified: true } | FullUserPlaylist;

type FullUserPlaylist = {
  notModified: false;
  etag?: string;
} & UserPlaylistDetails;

export type PublicPlaylistSearchItem = SearchItemShape;

const ADD_ROUTE = "POST /v1/playlists/:playlistId/items" satisfies ApiRoute;
// bulk add append size: the api looks every id up on youtube music or soundcloud
const ADD_CHUNK = 500;
const BULK_ADD_TIMEOUT_MS = 60_000;
const LOOKUP_MAX_ATTEMPTS = 2;
const RETRY_DELAY_MS = 1_500;
const LOOKUP_UNAVAILABLE_CODE = "TRACK_LOOKUP_UNAVAILABLE";
const ITEM_MISSING_CODE = "ITEM_NOT_FOUND";
const PLAYLIST_READ_ROUTE = "GET /v1/playlists/:playlistId";
const COVER_UPLOAD_ROUTE = "POST /v1/playlists/:playlistId/cover/uploads";
const COVER_FINISH_ROUTE = "PUT /v1/playlists/:playlistId/cover";
const COVER_REMOVE_ROUTE = "DELETE /v1/playlists/:playlistId/cover";
const PLAYLIST_COPY_ROUTE = "POST /v1/playlists/:playlistId/copies";
const PLAYLIST_CREATE_ROUTE = "POST /v1/me/playlists";
const PLAYLIST_UPDATE_ROUTE = "PATCH /v1/playlists/:playlistId";
const PLAYLIST_VISIBILITY_ROUTE = "PUT /v1/playlists/:playlistId/visibility";
const PLAYLIST_DELETE_ROUTE = "DELETE /v1/playlists/:playlistId";
const ITEM_DELETE_ROUTE = "DELETE /v1/playlists/:playlistId/items/:itemId";
const ITEM_MOVE_ROUTE = "POST /v1/playlists/:playlistId/items/:itemId/move";

function libraryText(key: string): string {
  const translate = translatorSync(storedLocale());
  return translate(key);
}

function localPlaylistMissing(): ApiFailure {
  return new ApiFailure(404, libraryText("library.playlist_not_found"));
}

function pause(ms: number): Promise<void> {
  return new Promise((settle) => setTimeout(settle, ms));
}

function addItems(
  targetPlaylist: string,
  ids: ApiBody<typeof ADD_ROUTE>["trackIds"],
  timeout = DEFAULT_TIMEOUT,
): Promise<AddOutcome> {
  return apiCall(
    ADD_ROUTE,
    { params: { playlistId: targetPlaylist }, body: { trackIds: ids } },
    { timeoutMs: timeout },
  );
}

async function retryAdd(
  targetPlaylist: string,
  ids: string[],
): Promise<AddOutcome> {
  let tries = 0;
  for (;;) {
    try {
      return await addItems(targetPlaylist, ids, BULK_ADD_TIMEOUT_MS);
    } catch (failure) {
      const retriable =
        failure instanceof ApiFailure &&
        failure.code === LOOKUP_UNAVAILABLE_CODE;
      if (!retriable || tries >= LOOKUP_MAX_ATTEMPTS) throw failure;
      tries += 1;
      await pause(RETRY_DELAY_MS);
    }
  }
}

function mergeAddResults(
  total: AddItemsResult,
  next: AddItemsResult,
): AddItemsResult {
  return {
    added: next.added + total.added,
    duplicates: next.duplicates + total.duplicates,
    rejected: next.rejected + total.rejected,
    overLimit: next.overLimit + total.overLimit,
    playlist: next.playlist,
  };
}

async function catalogTracksById(
  ids: string[],
): Promise<Map<string, CatalogTrack>> {
  try {
    return await catalog.getTracks(ids);
  } catch {
    return new Map();
  }
}

/*** adds to an on-device playlist; `resolved` skips the catalog lookup when the caller has the track */
async function addToLocalPlaylist(
  targetPlaylist: string,
  ids: string[],
  resolved?: Track[],
): Promise<AddOutcome> {
  if (!findLocalPlaylist(targetPlaylist)) throw localPlaylistMissing();
  let tracks: Track[] = [];
  let rejected = 0;
  if (resolved) {
    tracks = resolved;
  } else {
    const found = await catalogTracksById([...new Set(ids)]);
    for (const id of ids) {
      const hit = found.get(id);
      if (hit) tracks.push(clientTrack(hit));
      else rejected += 1;
    }
  }
  const result = appendLocalTracks(targetPlaylist, tracks, rejected);
  if (!result) throw localPlaylistMissing();
  return result;
}

type SearchReply = { items: PublicPlaylistSearchItem[] };

const playlistsApiImpl = {
  searchPublicPlaylists(q: string, limit = 20): Promise<SearchReply> {
    const query = new URLSearchParams({ q, limit: String(limit) });
    const path = `/v1/playlists?${query.toString()}`;
    const pending = httpRequest({ method: "GET", path });
    return pending as Promise<SearchReply>;
  },

  async listPlaylists(): Promise<PlaylistList> {
    if (isLocalOnly()) {
      return { items: localPlaylists() };
    }
    return apiCall("GET /v1/me/playlists");
  },

  readUserPlaylist: async (
    id: string,
    readOptions: { limit?: number; etag?: string } = {},
  ): Promise<PlaylistReadResult> => {
    if (isLocalPlaylist(id)) {
      const detail = localPlaylistDetails(id);
      if (!detail) throw localPlaylistMissing();
      const localRead = { notModified: false as const, ...detail };
      return localRead;
    }
    let status = 200;
    let validator: string | undefined;
    const limit = readOptions.limit || undefined;
    const extra = readOptions.etag
      ? { headers: { "If-None-Match": readOptions.etag } }
      : {};
    const body = await apiCall(
      PLAYLIST_READ_ROUTE,
      {
        params: { playlistId: id },
        query: { limit },
      },
      {
        ...extra,
        onResponse: (res) => {
          status = res.status;
          validator = res.headers?.get?.("etag") ?? undefined;
        },
      },
    );
    if (status === 304 || !body) {
      return { notModified: true };
    }
    const loaded = { notModified: false as const, etag: validator };
    return { ...loaded, ...body };
  },

  createPlaylistCoverUpload: (
    id: string,
    body: ApiBody<typeof COVER_UPLOAD_ROUTE>,
  ): Promise<ApiResponse<typeof COVER_UPLOAD_ROUTE, 201>> => {
    return apiCall(COVER_UPLOAD_ROUTE, {
      params: { playlistId: id },
      body,
    });
  },

  finishPlaylistCover: (
    id: string,
    uploadId: string,
  ): Promise<UserPlaylist> => {
    return apiCall(COVER_FINISH_ROUTE, {
      params: { playlistId: id },
      body: { uploadId },
    });
  },

  removePlaylistCover: (id: string): Promise<UserPlaylist> => {
    return apiCall(COVER_REMOVE_ROUTE, {
      params: { playlistId: id },
    });
  },

  copyPlaylist: (id: string): Promise<UserPlaylist> => {
    return apiCall(PLAYLIST_COPY_ROUTE, {
      params: { playlistId: id },
    });
  },

  async createPlaylist(
    input: ApiBody<typeof PLAYLIST_CREATE_ROUTE>,
  ): Promise<UserPlaylist> {
    // Standalone build (no backend at localhost:3000): keep the new playlist on
    // the device rather than relying on a server that is not running.
    if (isLocalOnly()) {
      const draft = {
        title: input.title,
        description: input.description ?? null,
      };
      return makeLocalPlaylist(draft);
    }
    return apiCall(PLAYLIST_CREATE_ROUTE, { body: input });
  },

  updatePlaylist(
    id: string,
    input: ApiBody<typeof PLAYLIST_UPDATE_ROUTE>,
  ): Promise<UserPlaylist> {
    return apiCall(PLAYLIST_UPDATE_ROUTE, {
      params: { playlistId: id },
      body: input,
    });
  },

  // shared links and opening by anyone signed in need public; private stays owner-only
  setPlaylistVisibility: (
    id: string,
    isPublic: boolean,
  ): Promise<UserPlaylist> => {
    return apiCall(PLAYLIST_VISIBILITY_ROUTE, {
      params: { playlistId: id },
      body: { public: isPublic },
    });
  },

  deletePlaylist: async (id: string): Promise<void> => {
    if (isLocalPlaylist(id)) {
      removeLocalPlaylist(id);
      return;
    }
    await apiCall(PLAYLIST_DELETE_ROUTE, {
      params: { playlistId: id },
    });
  },

  // metadata for the api comes from youtube music or soundcloud by id; an on-device
  // playlist takes the caller's track when given and otherwise falls back to the client catalog
  addPlaylistTrack: async (
    targetPlaylist: string,
    trackId: string,
    track?: Track,
  ): Promise<AddOutcome> => {
    if (isDeviceTrack(trackId)) {
      throw new Error(libraryText("library.local_tracks_device_only"));
    }
    if (isLocalPlaylist(targetPlaylist)) {
      const given = track && track.id === trackId ? [track] : undefined;
      return addToLocalPlaylist(targetPlaylist, [trackId], given);
    }
    return addItems(targetPlaylist, [trackId]);
  },

  /**
   * Appends many tracks by id in order (the playlist import), 500 per request;
   * a 503 from the api (a provider could not answer) is retried up to twice,
   * and the counts from every request are summed.
   */
  addPlaylistTracks: async (
    targetPlaylist: string,
    ids: string[],
  ): Promise<AddOutcome> => {
    if (ids.length === 0) {
      throw new Error(libraryText("library.no_tracks_to_add"));
    }
    if (isLocalPlaylist(targetPlaylist)) {
      return addToLocalPlaylist(targetPlaylist, ids);
    }
    let total: AddOutcome | undefined;
    let start = 0;
    while (start < ids.length) {
      const result = await retryAdd(
        targetPlaylist,
        ids.slice(start, start + ADD_CHUNK),
      );
      total = total ? mergeAddResults(total, result) : result;
      start += ADD_CHUNK;
    }
    if (!total) throw new Error(libraryText("library.no_tracks_to_add"));
    return total;
  },

  removePlaylistItem: async (
    playlistId: string,
    itemId: string,
  ): Promise<void> => {
    try {
      const target = { playlistId, itemId };
      await apiCall(ITEM_DELETE_ROUTE, {
        params: target,
      });
    } catch (failure) {
      if (!(
        failure instanceof ApiFailure && failure.code === ITEM_MISSING_CODE
      ))
        throw failure;
    }
  },

  movePlaylistItem: (
    playlistId: string,
    itemId: string,
    beforeId: string | null,
    revision: number,
  ): Promise<UserPlaylist> => {
    const target = { playlistId, itemId };
    const body = { beforeItemId: beforeId, revision };
    return apiCall(ITEM_MOVE_ROUTE, { params: target, body });
  },
};

export const playlistsApi = playlistsApiImpl;
