// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  genreLabel,
  PLAYLIST_GENRES,
  sortGenreIds,
} from "@/shared/data/genres";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

type StoreModule = typeof import("./playlistGenres");

const KEY = "air_playlist_genres_v1";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

async function loadStore(): Promise<StoreModule> {
  vi.resetModules();
  return import("./playlistGenres");
}

function stored(): unknown {
  const raw = window.localStorage.getItem(KEY);
  return raw === null ? null : JSON.parse(raw);
}

describe("playlist genres in memory and on this PC", () => {
  it("adds genres, keeps the list's order and drops duplicates and unknown ids", async () => {
    const store = await loadStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribePlaylistGenres(listener);
    const before = store.getPlaylistGenresSnapshot();

    store.addPlaylistGenre("pl1", "rock");
    store.addPlaylistGenre("pl1", "jazz");
    store.addPlaylistGenre("pl1", "rock");
    store.addPlaylistGenre("pl1", "not-a-genre");

    // jazz comes before rock in the genre list, whatever order they were picked in
    expect(store.getPlaylistGenres("pl1")).toEqual(["jazz", "rock"]);
    expect(store.getPlaylistGenresSnapshot()).not.toBe(before);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(stored()).toEqual({ pl1: ["jazz", "rock"] });

    unsubscribe();
    store.addPlaylistGenre("pl1", "pop");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("removes one genre at a time and clears the entry when the last one goes", async () => {
    const store = await loadStore();
    const listener = vi.fn();
    store.subscribePlaylistGenres(listener);

    store.addPlaylistGenre("pl1", "pop");
    store.addPlaylistGenre("pl1", "rock");
    store.addPlaylistGenre("pl2", "jazz");
    expect(listener).toHaveBeenCalledTimes(3);

    store.removePlaylistGenre("pl1", "pop");
    expect(store.getPlaylistGenres("pl1")).toEqual(["rock"]);
    expect(stored()).toEqual({ pl1: ["rock"], pl2: ["jazz"] });

    store.removePlaylistGenre("pl1", "rock");
    expect(store.getPlaylistGenres("pl1")).toEqual([]);
    expect(stored()).toEqual({ pl2: ["jazz"] });

    // removing what is not there changes nothing and saves nothing
    store.removePlaylistGenre("pl1", "rock");
    store.removePlaylistGenre("missing", "rock");
    expect(listener).toHaveBeenCalledTimes(5);

    store.clearPlaylistGenres("pl2");
    expect(store.getPlaylistGenresSnapshot().size).toBe(0);
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(listener).toHaveBeenCalledTimes(6);
  });

  it("replaces a playlist's genres and skips writes that change nothing", async () => {
    const store = await loadStore();
    store.setPlaylistGenres("pl1", ["rock", "pop", "rock", "bogus"]);
    expect(store.getPlaylistGenres("pl1")).toEqual(["pop", "rock"]);

    const snapshot = store.getPlaylistGenresSnapshot();
    const listener = vi.fn();
    store.subscribePlaylistGenres(listener);
    store.setPlaylistGenres("pl1", ["rock", "pop"]);
    expect(store.getPlaylistGenresSnapshot()).toBe(snapshot);
    expect(listener).not.toHaveBeenCalled();

    store.setPlaylistGenres("pl1", []);
    expect(store.getPlaylistGenres("pl1")).toEqual([]);
    expect(stored()).toBeNull();
  });

  it("loads saved genres on a fresh start and ignores broken entries", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({
        pl1: ["rock", "bogus", "rock", 5],
        pl2: "nope",
        pl3: [],
      }),
    );
    let store = await loadStore();
    expect(store.getPlaylistGenres("pl1")).toEqual(["rock"]);
    expect(store.getPlaylistGenres("pl2")).toEqual([]);
    expect(store.getPlaylistGenresSnapshot().has("pl3")).toBe(false);

    // a change survives a restart
    store.addPlaylistGenre("pl2", "jazz");
    store = await loadStore();
    expect(store.getPlaylistGenres("pl1")).toEqual(["rock"]);
    expect(store.getPlaylistGenres("pl2")).toEqual(["jazz"]);

    // a value that is not JSON, or not an object, starts empty
    window.localStorage.setItem(KEY, "{not json");
    store = await loadStore();
    expect(store.getPlaylistGenresSnapshot().size).toBe(0);
    window.localStorage.setItem(KEY, JSON.stringify(["jazz"]));
    store = await loadStore();
    expect(store.getPlaylistGenresSnapshot().size).toBe(0);
  });

  it("keeps working in memory when localStorage refuses writes", async () => {
    const store = await loadStore();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    store.addPlaylistGenre("pl1", "pop");
    expect(store.getPlaylistGenres("pl1")).toEqual(["pop"]);
    store.removePlaylistGenre("pl1", "pop");
    expect(store.getPlaylistGenres("pl1")).toEqual([]);
  });

  it("finds which playlists have a genre", async () => {
    const store = await loadStore();
    store.addPlaylistGenre("pl1", "jazz");
    store.addPlaylistGenre("pl2", "rock");
    store.addPlaylistGenre("pl2", "jazz");
    store.addPlaylistGenre("pl3", "rock");
    const map = store.getPlaylistGenresSnapshot();

    expect(store.playlistHasGenre(map, "pl1", "jazz")).toBe(true);
    expect(store.playlistHasGenre(map, "pl1", "rock")).toBe(false);
    expect(store.playlistHasGenre(map, "missing", "jazz")).toBe(false);
    expect(store.getPlaylistGenres(null, map)).toEqual([]);
    expect(store.getPlaylistGenres("missing", map)).toEqual([]);
  });

  it("reacts to genre changes in components", async () => {
    const store = await loadStore();
    const host = document.createElement("div");
    const root: Root = createRoot(host);

    function Probe({ id }: { id: string }) {
      const ids = store.usePlaylistGenres(id);
      return React.createElement("span", { "data-genres": ids.join(",") });
    }

    await act(async () => {
      root.render(React.createElement(Probe, { id: "pl1" }));
    });
    expect(host.querySelector("span")?.getAttribute("data-genres")).toBe("");

    await act(async () => {
      store.addPlaylistGenre("pl1", "rock");
    });
    expect(host.querySelector("span")?.getAttribute("data-genres")).toBe(
      "rock",
    );

    await act(async () => {
      store.addPlaylistGenre("pl1", "jazz");
    });
    expect(host.querySelector("span")?.getAttribute("data-genres")).toBe(
      "jazz,rock",
    );

    await act(async () => {
      store.removePlaylistGenre("pl1", "rock");
    });
    expect(host.querySelector("span")?.getAttribute("data-genres")).toBe(
      "jazz",
    );

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});

describe("genre list data", () => {
  it("has unique ids and shows unknown genres as they are", () => {
    const ids = PLAYLIST_GENRES.map((genre) => genre.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(genreLabel("hip-hop")).toBe("Hip-Hop");
    expect(genreLabel("something-new")).toBe("something-new");
    expect(sortGenreIds(["rock", "jazz", "unknown"])).toEqual(["jazz", "rock"]);
  });
});
