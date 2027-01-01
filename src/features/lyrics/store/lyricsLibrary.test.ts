import {
  beforeEach,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";
import type { LyricsCandidate as Candidate } from "@/shared/contracts/lyrics";

/** in-memory cache table standing in for the airDb lyrics store */
const table = vi.hoisted(() => {
  const rows = new Map<string, Record<string, unknown>>();
  const flagStale = (id: string, record: Record<string, unknown>) => {
    rows.set(id, { ...record, stale: true, lastCheckedAt: 1 });
  };
  return {
    rows,
    clearChecked(id: string) {
      const existing = rows.get(id);
      if (!existing) return;
      const now = Date.now();
      rows.set(id, {
        ...existing,
        lastCheckedAt: now,
        stale: undefined,
      });
    },
    flagIds(ids: string[]) {
      for (const id of ids) {
        const existing = rows.get(id);
        if (existing) flagStale(id, existing);
      }
    },
    flagAll() {
      for (const [id, existing] of rows) flagStale(id, existing);
    },
  };
});

/** saved-track copies on the device and the writes made to them */
const deviceStore = vi.hoisted(() => ({
  saved: new Map<string, unknown>(),
  writes: [] as unknown[][],
}));

vi.mock("@/shared/storage/airDb", () => {
  return {
    airDb: {
      getLyrics: async (id: string) => table.rows.get(id) ?? null,
      putLyrics: async (entry: { trackId: string }) => {
        table.rows.set(entry.trackId, entry as never);
      },
      deleteLyrics: async (trackId: string) => {
        table.rows.delete(trackId);
      },
      updateLyricsChecked: async (id: string) => table.clearChecked(id),
      markLyricsStale: async (ids: string[]) => table.flagIds(ids),
      markAllLyricsStale: async () => table.flagAll(),
    },
  };
});

vi.mock("@/shared/media/saved", () => {
  return {
    isSavedTrack: (id: string) => deviceStore.saved.has(id),
    readSavedLyrics: async (
      id: string,
      accept: (value: unknown) => boolean,
    ) => {
      const stored = deviceStore.saved.get(id);
      return accept(stored) ? stored : null;
    },
  };
});

import {
  conditionalEtag as etagFor,
  hasStoredLyrics as storedLyricsExist,
  markAllLyricsStale as staleEveryTrack,
  markLyricsChecked as checkedNow,
  markLyricsStale as staleTracks,
  needsServerCheck as serverCheckNeeded,
  readHeldLyrics as readHeld,
  removeStoredLyrics as dropStored,
  storeLyrics as saveLyrics,
} from "./lyricsLibrary";

const HOUR = 60 * 60 * 1000;
const NOW = 1_000_000_000_000;
const WORD_SYNCED = "word_synced" as const;

function makeCandidate(
  provider: string,
  syncLevel: Candidate["syncLevel"] = "word_level",
  raw = "[00:01.00] Hello there",
): Candidate {
  return {
    provider,
    contentKind: WORD_SYNCED,
    syncLevel,
    quality: {
      total: 90,
      match: 30,
      content: 30,
      sync: 30,
      source: 0,
      reasons: [],
    },
    lyrics: { format: "lrc", content: raw },
  } as Candidate;
}

/** the common shape of a held lyrics record, with the cache origin */
function heldBase() {
  return {
    trackId: "t",
    candidate: makeCandidate("Air Lyrics"),
    availableProviders: [],
    userLocked: false,
    stale: false,
    origin: "cache" as const,
  };
}

beforeEach(() => {
  table.rows.clear();
  deviceStore.saved.clear();
  deviceStore.writes.length = 0;
  const recordWrite = async (...args: unknown[]) => {
    deviceStore.writes.push(args);
    return true;
  };
  const bridge = {
    window: {
      airElectron: {
        savedTracksSetLyrics: vi.fn(recordWrite),
      },
    },
  };
  Object.assign(globalThis, bridge);
});

suite("what the library holds for a track", () => {
  scenario(
    "prefers the cache record and carries its validator and flags",
    async () => {
      await saveLyrics("a", makeCandidate("Air Lyrics"), [], "etag-1");
      const held = await readHeld("a");
      check(held?.origin).toBe("cache");
      check(held?.etag).toBe("etag-1");
      check(held?.stale).toBe(false);
    },
  );

  scenario(
    "falls back to the copy saved on the device when the cache has nothing",
    async () => {
      deviceStore.saved.set("b", makeCandidate("Lrclib Stored"));
      const held = await readHeld("b");
      check(held?.origin).toBe("device");
      check(held?.candidate.provider).toBe("Lrclib Stored");
    },
  );

  scenario("has nothing for a track nobody stored", async () => {
    check(await readHeld("none")).toBeNull();
  });
});

suite("when the server must be asked", () => {
  const base = heldBase();

  scenario("is not needed for a recent check of a word-timed text", () => {
    const recent = { ...base, lastCheckedAt: NOW - HOUR };
    check(serverCheckNeeded(recent, NOW)).toBe(false);
  });

  scenario("is needed once a line-timed text is a few hours old", () => {
    const line = makeCandidate("x", "line_level");
    const staleLine = {
      ...base,
      candidate: line,
      lastCheckedAt: NOW - 7 * HOUR,
    };
    check(serverCheckNeeded(staleLine, NOW)).toBe(true);
  });

  scenario(
    "is always needed for a stale mark, whatever the last check says",
    () => {
      const flagged = { ...base, stale: true, lastCheckedAt: NOW };
      check(serverCheckNeeded(flagged, NOW)).toBe(true);
    },
  );

  scenario("is always needed for a copy that comes from the device", () => {
    const fromDevice = {
      ...base,
      origin: "device" as const,
      lastCheckedAt: NOW,
    };
    check(serverCheckNeeded(fromDevice, NOW)).toBe(true);
  });

  scenario("is never needed for a text the user locked", () => {
    const locked = { ...base, userLocked: true, stale: true, lastCheckedAt: 0 };
    check(serverCheckNeeded(locked, NOW)).toBe(false);
  });

  scenario(
    "sends the validator only for a plain, not stale, cached text",
    () => {
      const held = { ...base, lastCheckedAt: NOW, etag: "e" };
      check(etagFor(held)).toBe("e");
      check(etagFor({ ...held, stale: true })).toBeUndefined();
      check(etagFor({ ...held, origin: "device" as const })).toBeUndefined();
    },
  );
});

suite("keeping the stores in step", () => {
  scenario(
    "writes the refreshed text back to the device copy of a saved track",
    async () => {
      deviceStore.saved.set("s", makeCandidate("Lrclib Stored"));
      const fresh = makeCandidate(
        "Air Lyrics",
        "word_level",
        "[00:02.00] Edited text",
      );
      await saveLyrics("s", fresh, [], "e2");
      check(deviceStore.writes).toEqual([["s", "found", fresh]]);
    },
  );

  scenario(
    "does not touch the device for a track that is not saved",
    async () => {
      await saveLyrics("plain", makeCandidate("Air Lyrics"), []);
      check(deviceStore.writes).toEqual([]);
    },
  );

  scenario(
    "marks stale one track or all, and a check clears the mark",
    async () => {
      await saveLyrics("a", makeCandidate("Air Lyrics"), []);
      await saveLyrics("b", makeCandidate("Air Lyrics"), []);

      await staleTracks(["a"]);
      check((await readHeld("a"))?.stale).toBe(true);
      check((await readHeld("b"))?.stale).toBe(false);

      await staleEveryTrack();
      check((await readHeld("b"))?.stale).toBe(true);

      await checkedNow("b");
      check((await readHeld("b"))?.stale).toBe(false);
    },
  );

  scenario(
    "removes a track from the cache but leaves the device copy as the offline fallback",
    async () => {
      deviceStore.saved.set("s", makeCandidate("Lrclib Stored"));
      await saveLyrics("s", makeCandidate("Air Lyrics"), []);
      check(await storedLyricsExist("s")).toBe(true);
      await dropStored("s");
      check(await storedLyricsExist("s")).toBe(false);
      check((await readHeld("s"))?.origin).toBe("device");
    },
  );
});
