import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
});

const mocks = vi.hoisted(() => ({
  localOnly: { value: true },
  call: vi.fn(),
  getTracks: vi.fn(),
}));
vi.mock("../baseUrl", () => ({
  isLocalOnlyBaseUrl: () => mocks.localOnly.value,
}));
vi.mock("../call", () => ({
  call: (...args: unknown[]) => mocks.call(...args),
}));
vi.mock("../clientCatalog", () => ({
  clientCatalog: {
    getTracks: (...args: unknown[]) => mocks.getTracks(...args),
  },
}));

import { ApiError } from "../apiError";
import {
  __resetLocalPlaylistsForTest,
  listLocalPlaylists,
  readLocalPlaylistDetails,
} from "../localPlaylists";
import { playlistsApi } from "./playlists";

const serverPlaylist = {
  id: "7a1f0e7e-3b7c-4c55-9a43-1f1c4ab8e0de",
  ownerId: "owner",
  author: null,
  sourcePlaylistId: null,
  title: "Server mix",
  description: null,
  isPublic: false,
  revision: 1,
  trackCount: 0,
  durationMs: 0,
  coverUrl: null,
  coverUrls: [],
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

const clientTrack = (id: string, title = "Song " + id) => ({
  id,
  title,
  artists: "Artist",
  coverUrl: "https://img/" + id + ".jpg",
  durationMs: 1000,
  playCount: 0,
});

const catalogTrack = (id: string) => ({
  id,
  title: "Catalog " + id,
  artists: [{ id: null, name: "Artist" }],
  durationMs: 1000,
  cover: { url: "https://img/" + id + ".jpg", width: null, height: null },
});

describe("playlistsApi on-device playlists", () => {
  beforeEach(() => {
    __resetLocalPlaylistsForTest();
    mocks.localOnly.value = true;
    mocks.call.mockReset();
    mocks.getTracks.mockReset();
  });

  it("creates on-device playlists without calling the server in local-only mode", async () => {
    const pl = await playlistsApi.createPlaylist({
      title: "Road trip",
      description: "mix",
    });
    expect(pl.id).toMatch(/^localpl_/);
    expect(pl).toMatchObject({ title: "Road trip", description: "mix", trackCount: 0 });
    expect(mocks.call).not.toHaveBeenCalled();
    expect(listLocalPlaylists().map((p) => p.id)).toContain(pl.id);
  });

  it("still creates server playlists when an api base is configured", async () => {
    mocks.localOnly.value = false;
    mocks.call.mockResolvedValueOnce(serverPlaylist);
    const input = { title: "Server mix" };
    const pl = await playlistsApi.createPlaylist(input);
    expect(pl).toEqual(serverPlaylist);
    expect(mocks.call).toHaveBeenCalledWith("POST /v1/me/playlists", { body: input });
  });

  it("adds a given track to an on-device playlist without network or catalog lookup", async () => {
    const pl = await playlistsApi.createPlaylist({ title: "Mix" });
    const result = await playlistsApi.addPlaylistTrack(pl.id, "yt1", clientTrack("yt1"));
    expect(result).toMatchObject({
      added: 1,
      duplicates: 0,
      rejected: 0,
      overLimit: 0,
      playlist: { id: pl.id, trackCount: 1 },
    });
    expect(mocks.call).not.toHaveBeenCalled();
    expect(mocks.getTracks).not.toHaveBeenCalled();
    const detail = readLocalPlaylistDetails(pl.id);
    expect(detail?.items.map((i) => i.track.title)).toEqual(["Song yt1"]);
  });

  it("falls back to the client catalog for an on-device playlist", async () => {
    const pl = await playlistsApi.createPlaylist({ title: "Mix" });
    mocks.getTracks.mockResolvedValueOnce(new Map([["yt2", catalogTrack("yt2")]]));
    const result = await playlistsApi.addPlaylistTrack(pl.id, "yt2");
    expect(result).toMatchObject({ added: 1, rejected: 0, playlist: { trackCount: 1 } });
    expect(mocks.getTracks).toHaveBeenCalledWith(["yt2"]);
    expect(mocks.call).not.toHaveBeenCalled();
    expect(readLocalPlaylistDetails(pl.id)?.items[0]?.track.title).toBe("Catalog yt2");
  });

  it("reports a rejected track when the catalog does not know the id", async () => {
    const pl = await playlistsApi.createPlaylist({ title: "Mix" });
    mocks.getTracks.mockResolvedValueOnce(new Map());
    const result = await playlistsApi.addPlaylistTrack(pl.id, "missing");
    expect(result).toMatchObject({ added: 0, rejected: 1, playlist: { trackCount: 0 } });
  });

  it("bulk-adds resolved ids in order and counts duplicates, rejects and overflow", async () => {
    const pl = await playlistsApi.createPlaylist({ title: "Mix" });
    await playlistsApi.addPlaylistTrack(pl.id, "yt1", clientTrack("yt1"));
    mocks.getTracks.mockResolvedValueOnce(
      new Map([
        ["yt1", catalogTrack("yt1")],
        ["yt2", catalogTrack("yt2")],
      ]),
    );
    const result = await playlistsApi.addPlaylistTracks(pl.id, [
      "yt1",
      "yt2",
      "yt2",
      "nope",
    ]);
    expect(result).toMatchObject({
      added: 1,
      duplicates: 2,
      rejected: 1,
      overLimit: 0,
      playlist: { id: pl.id, trackCount: 2 },
    });
    expect(mocks.getTracks).toHaveBeenCalledWith(["yt1", "yt2", "nope"]);
    expect(mocks.call).not.toHaveBeenCalled();
    expect(readLocalPlaylistDetails(pl.id)?.items.map((i) => i.track.id)).toEqual([
      "yt1",
      "yt2",
    ]);
  });

  it("throws a not-found ApiError for a missing on-device playlist", async () => {
    const err = await playlistsApi
      .addPlaylistTracks("localpl_missing", ["yt1"])
      .catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(404);
    expect(mocks.getTracks).not.toHaveBeenCalled();
  });

  it("keeps server playlist adds on the network", async () => {
    mocks.localOnly.value = false;
    mocks.call.mockResolvedValueOnce({
      added: 1,
      duplicates: 0,
      rejected: 0,
      overLimit: 0,
      playlist: serverPlaylist,
    });
    await playlistsApi.addPlaylistTrack(serverPlaylist.id, "yt1", clientTrack("yt1"));
    expect(mocks.call).toHaveBeenCalledWith(
      "POST /v1/playlists/:playlistId/items",
      { params: { playlistId: serverPlaylist.id }, body: { trackIds: ["yt1"] } },
      { timeoutMs: 15000 },
    );
  });
});
