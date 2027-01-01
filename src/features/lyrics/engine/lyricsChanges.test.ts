import { describe, expect, it, vi } from "vitest";
import {
  CURSOR_OVERLAP_MS,
  FIRST_SINCE,
  syncLyricsChanges,
  type LyricsChangeDeps,
  type LyricsChanges,
} from "./lyricsChanges";

const NOW = Date.parse("2026-12-04T12:00:00.000Z");
const serverTime = () => new Date(NOW).toISOString();
const overlapCursor = () => new Date(NOW - CURSOR_OVERLAP_MS).toISOString();

function runSync(
  reply: LyricsChanges | Error,
  storedCursor: string | null = null,
) {
  const saved: string[] = [];
  const calls = {
    fetchChanges: vi.fn(async () => {
      if (reply instanceof Error) throw reply;
      return reply;
    }),
    markStale: vi.fn(async () => {}),
    markAllStale: vi.fn(async () => {}),
    forgetMemory: vi.fn(),
    forgetAllMemory: vi.fn(),
    refreshCurrent: vi.fn(),
    readCursor: () => storedCursor,
    writeCursor: (value: string) => saved.push(value),
    now: () => NOW,
  } satisfies LyricsChangeDeps;
  return { calls, saved };
}

describe("syncing the tracks whose lyrics changed", () => {
  it("asks from the very beginning on the first run so earlier edits count too", async () => {
    const { calls } = runSync({ ids: [], now: serverTime(), reset: false });
    await syncLyricsChanges(calls);
    expect(calls.fetchChanges).toHaveBeenCalledWith(FIRST_SINCE);
  });

  it("asks from the stored cursor afterwards", async () => {
    const cursor = "2026-12-04T10:00:00.000Z";
    const { calls } = runSync(
      { ids: [], now: serverTime(), reset: false },
      cursor,
    );
    await syncLyricsChanges(calls);
    expect(calls.fetchChanges).toHaveBeenCalledWith(cursor);
  });

  it("marks only the changed tracks stale and refreshes the one playing", async () => {
    const { calls, saved } = runSync({
      ids: ["a", "b"],
      now: serverTime(),
      reset: false,
    });
    await syncLyricsChanges(calls);
    expect(calls.markStale).toHaveBeenCalledWith(["a", "b"]);
    expect(calls.forgetMemory).toHaveBeenCalledWith(["a", "b"]);
    expect(calls.markAllStale).not.toHaveBeenCalled();
    expect(calls.refreshCurrent).toHaveBeenCalledWith(new Set(["a", "b"]));
    expect(saved).toEqual([overlapCursor()]);
  });

  it("touches nothing when nothing changed", async () => {
    const { calls, saved } = runSync({
      ids: [],
      now: serverTime(),
      reset: false,
    });
    await syncLyricsChanges(calls);
    expect(calls.markStale).not.toHaveBeenCalled();
    expect(calls.refreshCurrent).not.toHaveBeenCalled();
    expect(saved).toHaveLength(1);
  });

  it("marks everything stale when the server asks for a reset", async () => {
    const { calls } = runSync({ ids: [], now: serverTime(), reset: true });
    await syncLyricsChanges(calls);
    expect(calls.markAllStale).toHaveBeenCalled();
    expect(calls.forgetAllMemory).toHaveBeenCalled();
    expect(calls.refreshCurrent).toHaveBeenCalledWith(null);
  });

  it("keeps the cursor when the request fails, so the next run covers the gap", async () => {
    const { calls, saved } = runSync(new Error("offline"));
    await expect(syncLyricsChanges(calls)).rejects.toThrow("offline");
    expect(saved).toEqual([]);
  });

  it("falls back to the local clock when the server time is unreadable", async () => {
    const { calls, saved } = runSync({ ids: [], now: "nope", reset: false });
    await syncLyricsChanges(calls);
    expect(saved).toEqual([overlapCursor()]);
  });
});
