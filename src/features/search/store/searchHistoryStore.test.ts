import { describe, it, expect, beforeEach } from "vitest";
import { useSearchHistoryStore } from "./searchHistoryStore";
import { clearSearchAndQueryCache } from "@/shared/utils/cacheManager";
import { debouncedStorage } from "@/shared/utils/storage";

const history = () => useSearchHistoryStore.getState();

function push(type: "track" | "artist" | "query", id: string, title: string) {
  history().addItem({ id, type, title });
}

describe("searchHistoryStore", () => {
  beforeEach(() => {
    history().clearHistory();
  });

  it("starts with empty history", () => {
    expect(history().items).toEqual([]);
  });

  it("adds items to the front of history", () => {
    push("track", "track-1", "Track One");
    history().clearHistory();
    push("track", "track-1", "Track One");
    push("artist", "artist-1", "Artist One");

    const items = history().items;
    expect(items.length).toBe(2);
    expect(items[0].id).toBe("artist-1");
    expect(items[1].id).toBe("track-1");
  });

  it("deduplicates and bumps existing items to the front", () => {
    push("track", "track-1", "Track One");
    push("track", "track-2", "Track Two");
    push("track", "track-1", "Track One Updated");

    const items = history().items;
    expect(items.length).toBe(2);
    expect(items[0].id).toBe("track-1");
    expect(items[0].title).toBe("Track One Updated");
    expect(items[1].id).toBe("track-2");
  });

  it("deduplicates queries case-insensitively", () => {
    push("query", "query:cupsize", "CUPSIZE");
    push("query", "query:cupsize", "cupsize");

    const items = history().items;
    expect(items.length).toBe(1);
    expect(items[0].title).toBe("cupsize");
  });

  it("removes individual items", () => {
    push("track", "track-1", "Track One");
    push("track", "track-2", "Track Two");

    history().removeItem("track-1");

    const items = history().items;
    expect(items.length).toBe(1);
    expect(items[0].id).toBe("track-2");
  });

  it("clears all items", () => {
    push("track", "track-1", "Track One");
    history().clearHistory();

    expect(history().items).toEqual([]);
  });

  it("caps at maximum 30 items", () => {
    for (let i = 0; i < 35; i++) {
      push("track", `track-${i}`, `Track ${i}`);
    }

    const items = history().items;
    expect(items.length).toBe(30);
    expect(items[0].id).toBe("track-34");
  });

  it("clears search history from both in-memory store and storage when cache is wiped", async () => {
    push("track", "track-1", "Track One");
    expect(history().items.length).toBe(1);

    await clearSearchAndQueryCache();

    expect(history().items).toEqual([]);
    expect(debouncedStorage.getItem("air_search_history")).toBeNull();
  });
});
