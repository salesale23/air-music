import {
  afterEach,
  beforeEach,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";

const sessionState = { accessToken: "token", refreshToken: "refresh" };
const refreshSession = vi.fn(async () => null as unknown);
const storeSession = vi.fn();
const SESSION_TTL_MS = 60_000;
const CREATED_AT = "2026-10-01T00:00:00.000Z";
const UPDATED_AT = "2026-10-02T00:00:00.000Z";
const CHUNK_PAD = "0";
const ETAG_ONE = '"e1"';
const BEARER_FRESH = "Bearer fresh";
const MISSING_PLAYLIST = "PLAYLIST_NOT_FOUND";
const COLLECTION_KIND = "artists";
const COLLECTION_ID = "UC1";
const COLLECTION_URL = "https://api.test/v1/me/saved/artists/UC1";
const NO_TRACK_MESSAGE = "YouTube Music and SoundCloud have no such track.";

vi.mock("./auth-session", () => ({
  getAuthSession: () => sessionState,
  getSessionExpiryMs: () => Date.now() + SESSION_TTL_MS,
  getValidAccessToken: async () => sessionState.accessToken,
  refreshAuthSession: () => refreshSession(),
  setAuthSession: (next: unknown) => storeSession(next),
}));
vi.mock("./baseUrl", () => ({
  getApiBaseUrl: () => "https://api.test",
}));
vi.mock("@/shared/ui/Toast", () => ({
  showToast: () => undefined,
}));

import { api, ApiError as ApiFailure } from "./api";

const artistRef = { id: null, name: "Artist" };
const song = {
  id: "dQw4w9WgXcQ",
  title: "Song",
  artists: [artistRef],
  durationMs: 0,
};

const PLAYLIST_ID = "7a1f0e7e-3b7c-4c55-9a43-1f1c4ab8e0de";
const OWNER_ID = "7a1f0e7e-3b7c-4c55-9a43-1f1c4ab8e0df";
const baseFields = {
  description: null,
  isPublic: false,
  trackCount: 1,
  durationMs: 0,
  coverUrls: [],
  createdAt: CREATED_AT,
  updatedAt: UPDATED_AT,
} as const;
const playlist = {
  id: PLAYLIST_ID,
  ownerId: OWNER_ID,
  title: "Mine",
  revision: 2,
  ...baseFields,
};
const updatedPlaylist = { ...playlist, isPublic: true, revision: 3 };

const fetchSpy = vi.fn();

const reply = (status: number, body?: unknown, headers?: HeadersInit) => {
  fetchSpy.mockImplementationOnce(async () => {
    const payload = body === undefined ? null : JSON.stringify(body);
    return new Response(payload, {
      status,
      headers,
    });
  });
};

function lastCall(call = 0): {
  url: string;
  method?: string;
  body: unknown;
  authorization?: string;
} {
  const [url, init] = fetchSpy.mock.calls[call] as [string, RequestInit];
  const parsed =
    typeof init.body === "string" ? JSON.parse(init.body) : undefined;
  const headerMap = init.headers as Record<string, string> | undefined;
  return {
    url,
    method: init.method,
    body: parsed,
    authorization: headerMap?.Authorization,
  };
}

function countsReply(counts: {
  added: number;
  duplicates: number;
  rejected: number;
}) {
  return {
    ...counts,
    overLimit: 0,
    playlist: {
      ...playlist,
      revision: playlist.revision + counts.added,
    },
  };
}

const ownerMe = {
  username: "me",
  displayName: null,
  avatarUrl: null,
};

const unauthorized = (code: string, message: string) => ({
  statusCode: 401,
  error: "Unauthorized",
  code,
  message,
});

const errorReply = (code: string, message: string) => ({
  statusCode: 404,
  error: "Not Found",
  code,
  message,
});

function freshToken() {
  refreshSession.mockImplementation(async () => {
    sessionState.accessToken = "fresh";
    const refreshed = { accessToken: "fresh" };
    return refreshed;
  });
}

suite("api", () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    fetchSpy.mockReset();
    refreshSession.mockReset();
    storeSession.mockReset();
    refreshSession.mockResolvedValue(null);
    sessionState.accessToken = "token";
    globalThis.fetch = fetchSpy as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  scenario(
    "likes a track by id only: the api reads its metadata itself",
    async () => {
      reply(204);
      await api.likeTrack(song.id);
      check(lastCall()).toMatchObject({
        url: `https://api.test/v1/me/likes/${song.id}`,
        method: "PUT",
      });
      check(lastCall().body).not.toHaveProperty("track");
    },
  );

  scenario(
    "answers the api's error when no provider knows the track",
    async () => {
      reply(404, {
        statusCode: 404,
        error: "Not Found",
        code: "TRACK_NOT_FOUND",
        message: NO_TRACK_MESSAGE,
      });
      const failure = await api.likeTrack(song.id).catch((err) => err);
      check(failure).toBeInstanceOf(ApiFailure);
      check(failure).toMatchObject({ status: 404, code: "TRACK_NOT_FOUND" });
    },
  );

  scenario(
    "adds one track by id as a list of one and answers the counts",
    async () => {
      reply(200, countsReply({ added: 1, duplicates: 0, rejected: 0 }));
      const result = await api.addPlaylistTrack(PLAYLIST_ID, song.id);
      check(lastCall()).toMatchObject({
        url: `https://api.test/v1/playlists/${PLAYLIST_ID}/items`,
        method: "POST",
        body: { trackIds: [song.id] },
      });
      check(result).toMatchObject({ added: 1, playlist: { revision: 3 } });
    },
  );

  scenario("bulk adds ids in chunks of 500 and sums the counts", async () => {
    const ids = Array.from(
      { length: 501 },
      (_, i) => `id${String(i).padStart(9, CHUNK_PAD)}`,
    );
    reply(200, countsReply({ added: 500, duplicates: 0, rejected: 0 }));
    reply(200, countsReply({ added: 0, duplicates: 0, rejected: 1 }));
    const result = await api.addPlaylistTracks(PLAYLIST_ID, ids);
    check(fetchSpy).toHaveBeenCalledTimes(2);
    check(result).toMatchObject({ added: 500, rejected: 1 });
  });

  scenario(
    "reads a playlist page without compact and keeps the details shape",
    async () => {
      const details = {
        playlist,
        owner: ownerMe,
        items: [],
        nextCursor: "next",
      };
      reply(200, details);
      check(await api.readUserPlaylist(PLAYLIST_ID, { limit: 100 })).toEqual({
        notModified: false,
        etag: undefined,
        ...details,
      });
      check(lastCall().url).toBe(
        `https://api.test/v1/playlists/${PLAYLIST_ID}?limit=100`,
      );

      reply(200, { ...details, nextCursor: null }, { etag: ETAG_ONE });
      check(await api.readUserPlaylist(PLAYLIST_ID)).toMatchObject({
        etag: ETAG_ONE,
        nextCursor: null,
      });
      check(lastCall(1).url).toBe(
        `https://api.test/v1/playlists/${PLAYLIST_ID}`,
      );
    },
  );

  scenario(
    "refreshes and retries a playlist read answered 401 for a stale token",
    async () => {
      freshToken();
      reply(401, unauthorized("UNAUTHORIZED", "Unauthorized."));
      reply(200, {
        playlist,
        owner: ownerMe,
        items: [],
        nextCursor: null,
      });
      const shared = await api.readUserPlaylist(PLAYLIST_ID);
      check(shared).toMatchObject({ playlist: { id: PLAYLIST_ID } });
      check(refreshSession).toHaveBeenCalledTimes(1);
      check(lastCall(0).authorization).toBe("Bearer token");
      check(lastCall(1)).toMatchObject({
        url: `https://api.test/v1/playlists/${PLAYLIST_ID}`,
        authorization: BEARER_FRESH,
      });
    },
  );

  scenario(
    "signs out when a fresh token is still answered 401 for a dead session",
    async () => {
      sessionState.accessToken = "token";
      freshToken();
      const dead = unauthorized(
        "INVALID_TOKEN",
        "Invalid or expired access token",
      );
      reply(401, dead);
      reply(401, dead);
      const failure = api.readUserPlaylist(PLAYLIST_ID);
      await check(failure).rejects.toBeInstanceOf(ApiFailure);
      check(storeSession).toHaveBeenCalledWith(null);
    },
  );

  scenario(
    "keeps the session when a 401 is not about the session",
    async () => {
      sessionState.accessToken = "token";
      freshToken();
      const other = unauthorized(
        "INVALID_SIGNATURE",
        "The request signature is not valid.",
      );
      reply(401, other);
      reply(401, other);
      const failure = api.readUserPlaylist(PLAYLIST_ID);
      await check(failure).rejects.toBeInstanceOf(ApiFailure);
      check(storeSession).not.toHaveBeenCalled();
    },
  );

  scenario(
    "changes a playlist's visibility with { public } and answers the playlist",
    async () => {
      reply(200, updatedPlaylist);
      check(await api.setPlaylistVisibility(PLAYLIST_ID, true)).toMatchObject({
        isPublic: true,
        revision: 3,
      });
      check(lastCall()).toMatchObject({
        url: `https://api.test/v1/playlists/${PLAYLIST_ID}/visibility`,
        method: "PUT",
        body: { public: true },
      });
    },
  );

  scenario(
    "treats a playlist item that is already gone as removed",
    async () => {
      reply(404, errorReply("ITEM_NOT_FOUND", "No such item."));
      const removal = api.removePlaylistItem(PLAYLIST_ID, "item");
      await check(removal).resolves.toBeUndefined();

      reply(404, errorReply(MISSING_PLAYLIST, "No such playlist."));
      const rejected = api.removePlaylistItem(PLAYLIST_ID, "item");
      await check(rejected).rejects.toMatchObject({
        code: MISSING_PLAYLIST,
      });
    },
  );

  scenario("saves a collection by id", async () => {
    reply(204);
    await api.saveCollection(COLLECTION_KIND, COLLECTION_ID);
    check(lastCall()).toMatchObject({
      url: COLLECTION_URL,
      method: "PUT",
    });
  });
});
