import {
  markAllLyricsStale as markEverythingStale,
  markLyricsStale as markIdsStale,
} from "@/features/lyrics/store/lyricsLibrary";
import { getValidAccessToken as fetchAccessToken } from "@/shared/api/auth-session";
import { syncLyricsChanges as runLyricsSync } from "@/features/lyrics/engine/lyricsChanges";
import { lyricsCache as cachedLyrics } from "@/features/lyrics/store/lyricsCache";
import { playerEngine as engine } from "./playerEngine";
import { api as backend } from "@/shared/api";

const CURSOR_STORAGE_KEY = "air_lyrics_changes_cursor_v3";
const INITIAL_DELAY_MS = 20_000;
const ROUND_INTERVAL_MS = 30 * 60_000;

const runner = { started: false, busy: false };

function loadCursor(): string | null {
  try {
    return localStorage.getItem(CURSOR_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveCursor(value: string): void {
  try {
    localStorage.setItem(CURSOR_STORAGE_KEY, value);
  } catch {
    /* storage can be unavailable in private windows */
  }
}

function roundDeps() {
  return {
    fetchChanges: (since: string) => backend.lyricsChangesSince(since),
    markStale: (ids: string[]) => markIdsStale(ids),
    markAllStale: () => markEverythingStale(),
    forgetMemory: (ids: string[]) => {
      for (const id of ids) cachedLyrics.delete(id);
    },
    forgetAllMemory: () => cachedLyrics.clear(),
    refreshCurrent: (ids: ReadonlySet<string> | null) =>
      engine.refreshLyricsOf(ids),
    readCursor: loadCursor,
    writeCursor: saveCursor,
    now: () => Date.now(),
  };
}

async function runRound(): Promise<void> {
  if (runner.busy || navigator.onLine === false) return;
  runner.busy = true;
  try {
    const token = await fetchAccessToken();
    if (!token) return;
    await runLyricsSync(roundDeps());
  } catch {
    /* the next scheduled round retries */
  } finally {
    runner.busy = false;
  }
}

function startRound(): void {
  void runRound();
}

export function initLyricsChangeSync(): void {
  if (runner.started || typeof window === "undefined") return;
  runner.started = true;
  window.setTimeout(startRound, INITIAL_DELAY_MS);
  window.setInterval(startRound, ROUND_INTERVAL_MS);
  window.addEventListener("online", startRound);
}
