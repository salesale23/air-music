import { create } from "zustand";
import {
  savedRecordToTrack as recordToTrack,
  setSavedTrackIndex as setTrackIndex,
  type SavedTrackRecord as SavedRecord,
} from "@/shared/media/saved";
import type { Track as TrackInfo } from "@/shared/types";
import {
  getAuthSession as readAuthSession,
  registerSignOutTask as onSignOut,
} from "@/shared/api";
import { log as writeLog } from "@/shared/utils/logger";
import { usePlayerStore as playerStore } from "@/features/player/store/playerStore";
import { playerEngine as engine } from "@/features/player/engine/playerEngine";
import {
  likedTracksSnapshot as likedSnapshot,
  loadLikedTracks as fetchLiked,
  subscribeLikedTracks as watchLiked,
} from "../../hooks/useLikedTracks";
import {
  createSavedTrackSync as makeSync,
  emptySyncMemory as blankMemory,
  type SavedSyncMemory as SyncMemory,
  type StoredClaims as Claims,
  type SyncStatus as Status,
} from "../engine/savedTrackSync";
import {
  classifySaveFailure as classifyFailure,
  saveLyricsToDevice as saveLyrics,
  saveTrackToDevice as saveTrack,
} from "../engine/savedTrackFetcher";
import {
  parseSignOutChoice as parseChoice,
  type SignOutChoice as SignOutAnswer,
} from "../engine/signOutChoice";

export const SAVE_LIKED_ENABLED_KEY = "air_save_liked_enabled";
export const SAVED_LIMIT_KEY = "air_saved_limit_bytes";
export const SAVED_SYNC_MEMORY_KEY = "air_saved_sync_v1";
export const SAVED_CLAIMS_KEY = "air_saved_claims_v1";
export const SIGN_OUT_CHOICE_KEY = "air_saved_sign_out_choice";

export const DEFAULT_SAVED_LIMIT_BYTES = 5 * 1024 * 1024 * 1024;
const RECONCILE_DEBOUNCE_MS = 4_000;
const SAVE_TIMEOUT_MS = 5 * 60_000;

type LoadState = "idle" | "loading" | "ready" | "unavailable";

interface SavedTracksState {
  records: SavedRecord[];
  tracks: TrackInfo[];
  sharedCount: number;
  loadState: LoadState;
  enabled: boolean;
  signOutChoice: SignOutAnswer;
  signOutAnswer: boolean | null;
  limitBytes: number;
  status: Status;
  load: () => Promise<void>;
  setEnabled: (enabled: boolean) => void;
  setSignOutChoice: (choice: SignOutAnswer) => void;
  answerSignOut: (keep: boolean, remember: boolean) => void;
  setLimitBytes: (bytes: number) => void;
  removeAll: () => Promise<number>;
  removeShared: () => Promise<number>;
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // In-memory state remains usable when persistence is blocked.
  }
}

const isNonEmptyId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

function loadEnabled(): boolean {
  return readRaw(SAVE_LIKED_ENABLED_KEY) !== "0";
}

function loadSignOutChoice(): SignOutAnswer {
  return parseChoice(readRaw(SIGN_OUT_CHOICE_KEY));
}

function loadLimit(): number {
  const raw = readRaw(SAVED_LIMIT_KEY);
  if (raw === null) return DEFAULT_SAVED_LIMIT_BYTES;
  const value = Number(raw);
  if (!Number.isFinite(value)) return DEFAULT_SAVED_LIMIT_BYTES;
  return Math.max(0, value);
}

function loadMemory(): SyncMemory {
  try {
    const raw = JSON.parse(readRaw(SAVED_SYNC_MEMORY_KEY) ?? "null");
    const usable = raw && typeof raw === "object";
    return usable ? { ...blankMemory(), ...raw } : blankMemory();
  } catch {
    return blankMemory();
  }
}

function storeMemory(memory: SyncMemory): void {
  writeRaw(SAVED_SYNC_MEMORY_KEY, JSON.stringify(memory));
}

export function readClaims(accountId: string | null): Claims {
  const raw = readRaw(SAVED_CLAIMS_KEY);
  if (raw === null) return accountId ? "all" : [];
  try {
    const parsed = JSON.parse(raw) as {
      accountId?: unknown;
      trackIds?: unknown;
    } | null;
    if (!parsed || parsed.accountId !== accountId) return [];
    if (!Array.isArray(parsed.trackIds)) return [];
    return parsed.trackIds.filter(isNonEmptyId);
  } catch {
    return [];
  }
}

export function writeClaims(accountId: string | null, trackIds: string[]) {
  writeRaw(SAVED_CLAIMS_KEY, JSON.stringify({ accountId, trackIds }));
}

const byNewest = (records: SavedRecord[]) =>
  [...records].sort((left, right) => right.savedAt - left.savedAt);

function buildState(records: SavedRecord[], sharedCount = 0) {
  const sorted = byNewest(records);
  setTrackIndex(sorted);
  const tracks = sorted.map((record) => recordToTrack(record));
  return { records: sorted, tracks, sharedCount };
}

const onlineNow = () => navigator.onLine;

function waitForOnline(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (onlineNow()) {
      resolve();
      return;
    }
    const onOnline = () => {
      if (!onlineNow()) return;
      window.removeEventListener("online", onOnline);
      resolve();
    };
    window.addEventListener("online", onOnline);
  });
}

const syncEngine = makeSync({
  now: () => Date.now(),
  sleep: (wait) => new Promise((done) => setTimeout(done, wait)),
  random: () => Math.random(),
  isOnline: onlineNow,
  waitForOnline,
  isPlayerBusy: () => playerStore.getState().status === "loading",
  currentTrackId: () => playerStore.getState().currentTrack?.id ?? null,
  isEnabled: () => useSavedTracksStore.getState().enabled,
  limitBytes: () => useSavedTracksStore.getState().limitBytes,
  usage: async () => {
    const measured = await window.airElectron?.savedTracksUsage();
    return measured ?? { bytes: 0, freeBytes: null };
  },
  saveTrack: (track) => saveTrack(track, AbortSignal.timeout(SAVE_TIMEOUT_MS)),
  saveLyrics,
  remove: async (trackIds) => {
    await window.airElectron?.savedTracksRemove(trackIds);
  },
  removeAll: async () => {
    await window.airElectron?.savedTracksRemoveAll();
  },
  accountId: () => readAuthSession()?.user?.id ?? null,
  readClaims,
  writeClaims,
  classify: classifyFailure,
  readMemory: loadMemory,
  writeMemory: storeMemory,
  onStatus: (status) => useSavedTracksStore.setState({ status }),
  onRecords: (claimed, all) =>
    useSavedTracksStore.setState(
      buildState(claimed, all.length - claimed.length),
    ),
  log: (message) => writeLog("cyan", "saved", message),
});

export const useSavedTracksStore = create<SavedTracksState>((update, read) => ({
  records: [],
  tracks: [],
  sharedCount: 0,
  loadState: "idle",
  enabled: loadEnabled(),
  signOutChoice: loadSignOutChoice(),
  signOutAnswer: null,
  limitBytes: loadLimit(),
  status: { phase: "starting", pending: 0 },

  load: async () => {
    const bridge = window.airElectron;
    if (!bridge?.savedTracksList) {
      update({ loadState: "unavailable" });
      return;
    }
    const current = read().loadState;
    if (current === "loading" || current === "ready") return;

    update({ loadState: "loading" });
    try {
      const stored = await bridge.savedTracksList();
      syncEngine.setRecords(stored);
    } catch {
      // A damaged index is presented as an empty list.
    }
    update({ loadState: "ready" });
  },

  setEnabled: (enabled) => {
    writeRaw(SAVE_LIKED_ENABLED_KEY, enabled ? "1" : "0");
    update({ enabled });
    if (enabled) syncEngine.forgetFailures();
    scheduleSync(0, enabled);
  },

  setSignOutChoice: (choice) => {
    writeRaw(SIGN_OUT_CHOICE_KEY, choice);
    update({ signOutChoice: choice });
  },

  answerSignOut: (keep, remember) => {
    update({ signOutAnswer: keep });
    if (!remember) return;
    read().setSignOutChoice(keep ? "keep" : "remove");
  },

  setLimitBytes: (bytes) => {
    writeRaw(SAVED_LIMIT_KEY, String(bytes));
    update({ limitBytes: bytes });
    void syncEngine.resume();
  },

  removeAll: async () => {
    if (!window.airElectron) return 0;
    const activeId = playerStore.getState().currentTrack?.id;
    const ownsActive = read().records.some(
      (record) => record.trackId === activeId,
    );
    writeRaw(SAVE_LIKED_ENABLED_KEY, "0");
    update({ enabled: false });
    if (activeId && ownsActive) {
      await engine.stopAndClear().catch(() => {});
    }
    return syncEngine.removeClaimed();
  },

  removeShared: async () => {
    if (!window.airElectron) return 0;
    return syncEngine.removeShared();
  },
}));

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let resumeAfterSync = false;

function runReconcile() {
  syncTimer = null;
  const shouldResume = resumeAfterSync;
  resumeAfterSync = false;
  const { tracks: liked, fromServer } = likedSnapshot();
  void syncEngine.reconcile(liked, fromServer).then(() => {
    if (shouldResume) void syncEngine.resume();
  });
}

function scheduleSync(delay = RECONCILE_DEBOUNCE_MS, resumeNow = false) {
  if (syncTimer) clearTimeout(syncTimer);
  resumeAfterSync = resumeAfterSync || resumeNow;
  syncTimer = setTimeout(runReconcile, delay);
}

let booted = false;

export function initSavedTracks() {
  if (booted || typeof window === "undefined") return;
  if (!window.airElectron?.savedTracksList) return;
  booted = true;

  onSignOut(async () => {
    useSavedTracksStore.setState({ signOutAnswer: null });
    // Saved audio is device-local, so sign-out always keeps the files.
    await syncEngine.signOut(true);
  });

  void useSavedTracksStore
    .getState()
    .load()
    .then(() => {
      watchLiked(() => scheduleSync());
      void fetchLiked();
      scheduleSync(0);
    });

  let lastTrackId = playerStore.getState().currentTrack?.id ?? null;
  playerStore.subscribe((state) => {
    const nextId = state.currentTrack?.id ?? null;
    if (nextId === lastTrackId) return;
    lastTrackId = nextId;
    void syncEngine.trackChanged();
  });
}
