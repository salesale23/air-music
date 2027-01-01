// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

type StoreModule = typeof import("./localPlaylistCovers");

/**
 * Tiny in-memory IndexedDB stand-in covering exactly what the cover store uses:
 * open with an upgrade, put/delete, and a cursor over one object store.
 */
function createFakeIndexedDb() {
  const stores = new Map<string, Map<string, unknown>>();
  let failWrites = false;

  const indexedDB = {
    open(_name: string, _version?: number) {
      const request: Record<string, any> = {};
      queueMicrotask(() => {
        const upgrading = !stores.has("covers");
        if (upgrading) stores.set("covers", new Map());
        const db: Record<string, any> = {
          objectStoreNames: { contains: (name: string) => stores.has(name) },
          createObjectStore: (name: string) => {
            if (!stores.has(name)) stores.set(name, new Map());
            return {};
          },
          close: () => undefined,
          transaction(storeName: string) {
            const tx: Record<string, any> = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              error: null,
            };
            const data = stores.get(storeName)!;
            const fail = () => queueMicrotask(() => tx.onerror?.());
            const store = {
              put: (value: unknown, key: string) => {
                if (failWrites) fail();
                else data.set(key, value);
              },
              delete: (key: string) => {
                if (failWrites) fail();
                else data.delete(key);
              },
              openCursor: () => {
                const cursorRequest: Record<string, any> = {};
                const rows = [...data.entries()];
                let index = 0;
                const step = () => {
                  if (index >= rows.length) {
                    cursorRequest.result = null;
                    cursorRequest.onsuccess?.();
                    return;
                  }
                  const [key, value] = rows[index++];
                  cursorRequest.result = {
                    key,
                    value,
                    continue: () => queueMicrotask(step),
                  };
                  cursorRequest.onsuccess?.();
                };
                queueMicrotask(step);
                return cursorRequest;
              },
            };
            tx.objectStore = () => store;
            queueMicrotask(() => queueMicrotask(() => tx.oncomplete?.()));
            return tx;
          },
        };
        request.result = db;
        if (upgrading) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  };

  return {
    indexedDB,
    stores,
    setFailWrites: (value: boolean) => {
      failWrites = value;
    },
  };
}

let urlSeq = 0;
let revoked: string[] = [];

beforeEach(() => {
  urlSeq = 0;
  revoked = [];
  URL.createObjectURL = vi.fn(() => `blob:local/${++urlSeq}`);
  URL.revokeObjectURL = vi.fn((url: string) => {
    revoked.push(url);
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function loadStore(): Promise<StoreModule> {
  vi.resetModules();
  return import("./localPlaylistCovers");
}

const blobOf = (text: string) => new Blob([text], { type: "image/webp" });

describe("local playlist pictures in memory", () => {
  it("starts with no pictures and keeps working without IndexedDB", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const store = await loadStore();
    await store.hydrateLocalPlaylistCovers();
    expect(store.getLocalPlaylistCoverUrl("pl1")).toBeUndefined();
    expect(store.hasLocalPlaylistCover("pl1")).toBe(false);
    expect(store.getLocalPlaylistCoverUrl(null)).toBeUndefined();
  });

  it("saves, replaces and removes a picture and tells subscribers", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const store = await loadStore();
    await store.hydrateLocalPlaylistCovers();
    const listener = vi.fn();
    const unsubscribe = store.subscribeLocalPlaylistCovers(listener);

    const startSnapshot = store.getLocalPlaylistCoversSnapshot();
    await store.saveLocalPlaylistCover("pl1", blobOf("one"));
    expect(store.getLocalPlaylistCoverUrl("pl1")).toBe("blob:local/1");
    expect(store.hasLocalPlaylistCover("pl1")).toBe(true);
    const afterSave = store.getLocalPlaylistCoversSnapshot();
    expect(afterSave).not.toBe(startSnapshot);
    expect(afterSave.get("pl1")).toBe("blob:local/1");
    expect(listener).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    await store.saveLocalPlaylistCover("pl1", blobOf("two"));
    expect(store.getLocalPlaylistCoverUrl("pl1")).toBe("blob:local/2");
    const afterReplace = store.getLocalPlaylistCoversSnapshot();
    expect(afterReplace).not.toBe(afterSave);
    expect(afterReplace.get("pl1")).toBe("blob:local/2");
    // the old picture is released only after a short grace period
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(10_000);
    expect(revoked).toEqual(["blob:local/1"]);
    vi.useRealTimers();

    vi.useFakeTimers();
    await store.removeLocalPlaylistCover("pl1");
    expect(store.getLocalPlaylistCoverUrl("pl1")).toBeUndefined();
    const afterRemove = store.getLocalPlaylistCoversSnapshot();
    expect(afterRemove).not.toBe(afterReplace);
    expect(afterRemove.has("pl1")).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(revoked).toEqual(["blob:local/1", "blob:local/2"]);
    vi.useRealTimers();

    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    await store.saveLocalPlaylistCover("pl2", blobOf("three"));
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("ignores empty playlist ids", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const store = await loadStore();
    await store.saveLocalPlaylistCover("", blobOf("x"));
    await store.removeLocalPlaylistCover("");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("puts the local picture in front of the regular cover without changing the input", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const store = await loadStore();
    await store.hydrateLocalPlaylistCovers();
    const playlist = {
      id: "pl1",
      coverUrl: "https://cdn.example/cover.jpg",
      coverUrls: ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"],
    };
    expect(store.withLocalPlaylistCover(playlist)).toBe(playlist);

    await store.saveLocalPlaylistCover("pl1", blobOf("one"));
    const shown = store.withLocalPlaylistCover(playlist);
    expect(shown).not.toBe(playlist);
    expect(shown.coverUrl).toBe("blob:local/1");
    expect(shown.coverUrls).toEqual(["blob:local/1"]);
    expect(playlist.coverUrl).toBe("https://cdn.example/cover.jpg");
  });

  it("reacts to picture changes in components", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const store = await loadStore();
    await store.hydrateLocalPlaylistCovers();
    const host = document.createElement("div");
    const root: Root = createRoot(host);

    function Probe({ id }: { id: string }) {
      const url = store.useLocalPlaylistCoverUrl(id);
      return React.createElement("span", { "data-url": url ?? "" });
    }

    await act(async () => {
      root.render(React.createElement(Probe, { id: "pl1" }));
    });
    expect(host.querySelector("span")?.getAttribute("data-url")).toBe("");

    await act(async () => {
      await store.saveLocalPlaylistCover("pl1", blobOf("one"));
    });
    expect(host.querySelector("span")?.getAttribute("data-url")).toBe(
      "blob:local/1",
    );

    await act(async () => {
      await store.removeLocalPlaylistCover("pl1");
    });
    expect(host.querySelector("span")?.getAttribute("data-url")).toBe("");
    act(() => root.unmount());
  });
});

describe("local playlist pictures saved on this PC", () => {
  it("stores the picture in IndexedDB and survives a restart", async () => {
    const fake = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", fake.indexedDB);

    const first = await loadStore();
    await first.hydrateLocalPlaylistCovers();
    await first.saveLocalPlaylistCover("pl1", blobOf("one"));
    expect(first.getLocalPlaylistCoverUrl("pl1")).toBe("blob:local/1");

    const stored = fake.stores.get("covers")?.get("pl1") as
      { blob: Blob; updatedAt: number } | undefined;
    expect(stored?.blob).toBeInstanceOf(Blob);
    expect(typeof stored?.updatedAt).toBe("number");

    // a fresh app start: new module instance, same database
    const restarted = await loadStore();
    await restarted.hydrateLocalPlaylistCovers();
    expect(restarted.getLocalPlaylistCoverUrl("pl1")).toBe("blob:local/2");
    expect(restarted.hasLocalPlaylistCover("pl1")).toBe(true);
  });

  it("removes the picture from IndexedDB", async () => {
    const fake = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", fake.indexedDB);

    const store = await loadStore();
    await store.hydrateLocalPlaylistCovers();
    await store.saveLocalPlaylistCover("pl1", blobOf("one"));
    await store.removeLocalPlaylistCover("pl1");

    expect(fake.stores.get("covers")?.has("pl1")).toBe(false);
    const restarted = await loadStore();
    await restarted.hydrateLocalPlaylistCovers();
    expect(restarted.getLocalPlaylistCoverUrl("pl1")).toBeUndefined();
  });

  it("reports a failed save and keeps the previous state", async () => {
    const fake = createFakeIndexedDb();
    vi.stubGlobal("indexedDB", fake.indexedDB);

    const store = await loadStore();
    await store.hydrateLocalPlaylistCovers();
    fake.setFailWrites(true);
    await expect(
      store.saveLocalPlaylistCover("pl1", blobOf("one")),
    ).rejects.toThrow();
    expect(store.getLocalPlaylistCoverUrl("pl1")).toBeUndefined();

    fake.setFailWrites(false);
    await store.saveLocalPlaylistCover("pl1", blobOf("two"));
    fake.setFailWrites(true);
    await expect(store.removeLocalPlaylistCover("pl1")).rejects.toThrow();
    expect(store.getLocalPlaylistCoverUrl("pl1")).toBe("blob:local/1");
  });
});
