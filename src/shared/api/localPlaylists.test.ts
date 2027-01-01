import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
});

import { __resetLocalPlaylistsForTest, addLocalPlaylistTracks, createLocalPlaylist, deleteLocalPlaylist, listLocalPlaylists, readLocalPlaylistDetails } from "./localPlaylists";

const track = (id: string) => ({
  id,
  title: "Song " + id,
  artists: "Artist",
  coverUrl: "https://img/" + id + ".jpg",
  durationMs: 1000,
  playCount: 0,
});

describe("localPlaylists", () => {
  beforeEach(() => __resetLocalPlaylistsForTest());

  it("creates, lists and reads back with name, cover and tracks", () => {
    const pl = createLocalPlaylist({ title: "Road trip", description: "mix", coverUrl: "https://img/pl.jpg", tracks: [track("a"), track("a"), track("b")] });
    expect(pl.id).toMatch(/^localpl_/);
    expect(pl.title).toBe("Road trip");
    expect(pl.coverUrl).toBe("https://img/pl.jpg");
    expect(pl.trackCount).toBe(2);
    expect(listLocalPlaylists().map((p) => p.id)).toContain(pl.id);
    const detail = readLocalPlaylistDetails(pl.id);
    expect(detail?.playlist.title).toBe("Road trip");
    expect(detail?.items.map((i) => i.track.id)).toEqual(["a", "b"]);
    expect(detail?.items[0]?.track.cover?.url).toBe("https://img/a.jpg");
  });

  it("falls back to first track cover and deletes", () => {
    const pl = createLocalPlaylist({ title: "T", tracks: [track("x")] });
    expect(pl.coverUrl).toBe("https://img/x.jpg");
    deleteLocalPlaylist(pl.id);
    expect(readLocalPlaylistDetails(pl.id)).toBeNull();
  });

  it("appends tracks, skips existing and repeated ids, and counts rejected ones", () => {
    const pl = createLocalPlaylist({ title: "Mix", tracks: [track("a")] });
    const result = addLocalPlaylistTracks(
      pl.id,
      [track("a"), track("b"), track("b"), track("c"), { ...track(""), title: "No id" } as never],
      2,
    );
    expect(result).toMatchObject({
      added: 2,
      duplicates: 2,
      rejected: 3,
      overLimit: 0,
    });
    expect(result?.playlist.trackCount).toBe(3);
    const detail = readLocalPlaylistDetails(pl.id);
    expect(detail?.items.map((i) => i.track.id)).toEqual(["a", "b", "c"]);
    expect(detail?.playlist.coverUrl).toBe("https://img/a.jpg");
  });

  it("fills an empty playlist cover from the first added track", () => {
    const pl = createLocalPlaylist({ title: "Empty" });
    expect(pl.coverUrl).toBeNull();
    const result = addLocalPlaylistTracks(pl.id, [track("z")]);
    expect(result?.playlist.coverUrl).toBe("https://img/z.jpg");
  });

  it("stops at 1000 tracks and reports the overflow", () => {
    const many = Array.from({ length: 999 }, (_, i) => track("t" + i));
    const pl = createLocalPlaylist({ title: "Big", tracks: many });
    const result = addLocalPlaylistTracks(pl.id, [track("x"), track("y"), track("z")]);
    expect(result).toMatchObject({ added: 1, duplicates: 0, rejected: 0, overLimit: 2 });
    expect(result?.playlist.trackCount).toBe(1000);
    expect(readLocalPlaylistDetails(pl.id)?.items.at(-1)?.track.id).toBe("x");
  });

  it("returns null for a missing playlist", () => {
    expect(addLocalPlaylistTracks("localpl_missing", [track("a")])).toBeNull();
  });
});

describe("localPlaylists object-artist regression", () => {
  beforeEach(() => __resetLocalPlaylistsForTest());
  it("never renders [object Object] for object/array-shaped artists", () => {
    const bad = { id: "bad1", title: "Song", artists: [{ id: "a1", name: "Real Artist" }], coverUrl: "", durationMs: 1000, playCount: 0 } as never;
    const pl = createLocalPlaylist({ title: "Imported", tracks: [bad] as never });
    const detail = readLocalPlaylistDetails(pl.id);
    const contractArtist = detail?.items[0]?.track.artists[0];
    expect(contractArtist?.name).toBe("Real Artist");
    expect(JSON.stringify(detail)).not.toContain("[object Object]");
  });
});
