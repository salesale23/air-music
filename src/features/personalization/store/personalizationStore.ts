import { create } from "zustand";
import {
  accountDataKey,
  readAccountData,
  writeAccountData,
  type AccountDataFile,
  type AiUploaderEntry,
  type AiCheckResult,
  type AiOverride,
  type NotInterestedEntry,
} from "../lib/accountData";
import type { AiTrackInfo } from "../lib/aiRules";

/** A song the listener marked as AI from its menu. */
export interface AiManualTrack {
  id: string;
}

/** What a "mark as AI" action changed, so it can be undone in one step. */
export interface AiMarkUndo {
  /** Track IDs whose "ai" override was newly set. */
  ids: string[];
  /** Uploader IDs that were newly added to the blocked-uploader list. */
  uploaderIds: string[];
}

interface PersonalizationState {
  accountKey: string;
  loaded: boolean;
  aiDetection: boolean;
  aiResults: Record<string, AiCheckResult>;
  aiOverrides: Record<string, AiOverride>;
  aiUploaders: AiUploaderEntry[];
  notInterested: NotInterestedEntry[];
  load: (accountKey: string) => Promise<void>;
  setAiDetection: (on: boolean) => void;
  recordAiResult: (trackId: string, result: AiCheckResult) => void;
  markWrongDetection: (trackId: string) => void;
  /** Marks songs as AI by hand; their uploaders are blocked too when already known. */
  markTracksAsAi: (tracks: readonly AiManualTrack[]) => AiMarkUndo;
  /** Blocks the uploader of a song that was marked before its uploader was looked up. */
  recordMarkedUploader: (trackId: string, uploaderId: string, uploaderName: string) => void;
  /** Reverts exactly what markTracksAsAi changed. */
  undoMarkAi: (undo: AiMarkUndo) => void;
  /** Removes an uploader the listener blocked: its songs are shown again right away. */
  unflagAiUploader: (uploaderId: string) => void;
  addNotInterested: (entry: NotInterestedEntry) => void;
  removeNotInterested: (id: string) => void;
  clearNotInterested: () => void;
}

const SAVE_DEBOUNCE_MS = 500;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let loadToken = 0;

function snapshot(state: PersonalizationState): AccountDataFile {
  return {
    version: 1,
    aiDetection: state.aiDetection,
    aiResults: state.aiResults,
    aiOverrides: state.aiOverrides,
    aiUploaders: state.aiUploaders,
    notInterested: state.notInterested,
  };
}

function scheduleSave(): void {
  if (typeof window === "undefined") return;
  if (saveTimer !== null) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void flushPersonalizationSave();
  }, SAVE_DEBOUNCE_MS);
}

export async function flushPersonalizationSave(): Promise<void> {
  if (saveTimer !== null) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const state = usePersonalizationStore.getState();
  if (!state.loaded) return;
  await writeAccountData(state.accountKey, snapshot(state));
}

type FlaggedListener = (trackId: string, result: AiCheckResult) => void;
const flaggedListeners = new Set<FlaggedListener>();

/** Playback listens here so a song found to be AI can be skipped right away. */
export function onTrackFlaggedAsAi(listener: FlaggedListener): () => void {
  flaggedListeners.add(listener);
  return () => {
    flaggedListeners.delete(listener);
  };
}

type MarkedUploaderResolver = (trackId: string) => void;
let markedUploaderResolver: MarkedUploaderResolver | null = null;

/** The background checker registers how to look up the uploader of a freshly marked song. */
export function setMarkedUploaderResolver(resolver: MarkedUploaderResolver | null): void {
  markedUploaderResolver = resolver;
}

/**
 * Undo handles of songs whose uploader was not known when they were marked: if the
 * uploader is looked up a moment later, its ID is added to the handle so Undo still
 * removes it.
 */
const markUndoByTrack = new Map<string, AiMarkUndo>();

export const usePersonalizationStore = create<PersonalizationState>((set, get) => ({
  accountKey: accountDataKey(),
  loaded: false,
  aiDetection: true,
  aiResults: {},
  aiOverrides: {},
  aiUploaders: [],
  notInterested: [],

  load: async (accountKey) => {
    const token = ++loadToken;
    // Save anything pending for the previous account before switching files.
    const current = get();
    if (current.loaded && current.accountKey !== accountKey) {
      await flushPersonalizationSave();
    }
    const data = await readAccountData(accountKey);
    if (token !== loadToken) return;
    set({
      accountKey,
      loaded: true,
      aiDetection: data.aiDetection,
      aiResults: data.aiResults,
      aiOverrides: data.aiOverrides,
      aiUploaders: data.aiUploaders,
      notInterested: data.notInterested,
    });
  },

  setAiDetection: (on) => {
    if (get().aiDetection === on) return;
    set({ aiDetection: on });
    scheduleSave();
  },

  recordAiResult: (trackId, result) => {
    const state = get();
    const previous = state.aiResults[trackId];
    if (
      previous &&
      previous.ai === result.ai &&
      previous.reason === result.reason &&
      previous.uploaderId === result.uploaderId &&
      previous.uploaderName === result.uploaderName
    ) {
      return;
    }
    set({ aiResults: { ...state.aiResults, [trackId]: result } });
    scheduleSave();
    if (result.ai && state.aiDetection && state.aiOverrides[trackId] !== "human") {
      for (const listener of flaggedListeners) listener(trackId, result);
    }
  },

  markWrongDetection: (trackId) => {
    const state = get();
    if (!state.aiResults[trackId]?.ai && !state.aiOverrides[trackId]) return;
    if (state.aiOverrides[trackId] === "human") return;
    set({
      aiOverrides: { ...state.aiOverrides, [trackId]: "human" },
    });
    scheduleSave();
  },

  markTracksAsAi: (tracks) => {
    const state = get();
    const overrides = { ...state.aiOverrides };
    const ids: string[] = [];
    const aiUploaders = [...state.aiUploaders];
    const seen = new Set(aiUploaders.map((entry) => entry.id));
    const addedUploaders: string[] = [];
    const pendingLookup: string[] = [];
    const now = Date.now();
    for (const track of tracks) {
      if (!track?.id) continue;
      const newlyMarked = overrides[track.id] !== "ai";
      if (newlyMarked) {
        overrides[track.id] = "ai";
        ids.push(track.id);
      }
      // Marking a song also blocks its uploader (not the credited artists): every song
      // uploaded by that channel/account is hidden. Official releases have no uploader,
      // so only the song itself is marked.
      const result = state.aiResults[track.id];
      const uploaderId = result?.uploaderId;
      if (!uploaderId) {
        // Uploader not known yet (check still running or failed): look it up in the background.
        if (newlyMarked) pendingLookup.push(track.id);
        continue;
      }
      if (seen.has(uploaderId)) continue;
      seen.add(uploaderId);
      aiUploaders.push({ id: uploaderId, name: result?.uploaderName || uploaderId, at: now });
      addedUploaders.push(uploaderId);
    }
    if (ids.length > 0 || addedUploaders.length > 0) {
      set({ aiOverrides: overrides, aiUploaders });
      scheduleSave();
    }
    const undo: AiMarkUndo = { ids, uploaderIds: addedUploaders };
    for (const id of pendingLookup) {
      markUndoByTrack.set(id, undo);
      markedUploaderResolver?.(id);
    }
    return undo;
  },

  recordMarkedUploader: (trackId, uploaderId, uploaderName) => {
    const state = get();
    const id = uploaderId.trim();
    // Only songs still marked as AI: undoing the mark cancels a pending lookup.
    if (!id || state.aiOverrides[trackId] !== "ai") return;
    const name = uploaderName.trim() || id;
    const previous = state.aiResults[trackId];
    const results =
      previous && (previous.uploaderId !== id || previous.uploaderName !== name)
        ? { ...state.aiResults, [trackId]: { ...previous, uploaderId: id, uploaderName: name } }
        : state.aiResults;
    if (state.aiUploaders.some((entry) => entry.id === id)) {
      if (results !== state.aiResults) {
        set({ aiResults: results });
        scheduleSave();
      }
      return;
    }
    set({
      aiResults: results,
      aiUploaders: [...state.aiUploaders, { id, name, at: Date.now() }],
    });
    // Keep the mark's Undo handle current so one Undo also removes this late-found uploader.
    const undo = markUndoByTrack.get(trackId);
    if (undo && !undo.uploaderIds.includes(id)) undo.uploaderIds.push(id);
    scheduleSave();
  },

  undoMarkAi: (undo) => {
    const state = get();
    for (const id of undo.ids) {
      if (markUndoByTrack.get(id) === undo) markUndoByTrack.delete(id);
    }
    const overrides = { ...state.aiOverrides };
    let changed = false;
    for (const id of undo.ids) {
      if (overrides[id] === "ai") {
        delete overrides[id];
        changed = true;
      }
    }
    const drop = new Set(undo.uploaderIds.filter(Boolean));
    const aiUploaders = state.aiUploaders.filter((entry) => !drop.has(entry.id));
    if (aiUploaders.length !== state.aiUploaders.length) changed = true;
    if (!changed) return;
    set({ aiOverrides: overrides, aiUploaders });
    scheduleSave();
  },

  unflagAiUploader: (uploaderId) => {
    const id = uploaderId.trim();
    if (!id) return;
    const state = get();
    const aiUploaders = state.aiUploaders.filter((entry) => entry.id !== id);
    if (aiUploaders.length === state.aiUploaders.length) return;
    set({ aiUploaders });
    scheduleSave();
  },

  addNotInterested: (entry) => {
    const state = get();
    const rest = state.notInterested.filter((item) => item.id !== entry.id);
    set({ notInterested: [entry, ...rest].slice(0, 2000) });
    scheduleSave();
  },

  removeNotInterested: (id) => {
    const state = get();
    if (!state.notInterested.some((item) => item.id === id)) return;
    set({ notInterested: state.notInterested.filter((item) => item.id !== id) });
    scheduleSave();
  },

  clearNotInterested: () => {
    if (get().notInterested.length === 0) return;
    set({ notInterested: [] });
    scheduleSave();
  },
}));

/** A track is identified by its ID; its uploader comes from the saved check result. */
export interface AiHiddenTrack {
  id: string;
}

/** Either a track ID or a track with an ID. */
export type AiHiddenTarget = string | AiHiddenTrack;

/** The slices of the personalization store that decide whether a song is hidden as AI. */
export interface AiHideState {
  aiDetection: boolean;
  aiResults: Record<string, AiCheckResult>;
  aiOverrides: Record<string, AiOverride>;
  aiUploaders: readonly AiUploaderEntry[];
}

/**
 * Pure hiding rule. Order matters:
 * 1. detection off: nothing is hidden;
 * 2. "Wrong detection" (human) on the song always wins;
 * 3. a manual "Mark as AI", a saved AI result, or a song uploaded by a blocked uploader
 *    hides it. Credited artists are never matched here.
 */
export function computeAiHidden(target: AiHiddenTarget | null | undefined, state: AiHideState): boolean {
  if (!target || !state.aiDetection) return false;
  const id = typeof target === "string" ? target : target.id;
  if (!id) return false;
  const override = state.aiOverrides[id];
  if (override === "human") return false;
  if (override === "ai") return true;
  const result = state.aiResults[id];
  if (result?.ai === true) return true;
  return Boolean(
    result?.uploaderId && state.aiUploaders.some((entry) => entry.id === result.uploaderId),
  );
}

/**
 * True when the song is hidden as AI right now, including songs by a blocked uploader
 * that were checked earlier with a clean result.
 */
export function isAiHiddenNow(track: AiHiddenTarget | null | undefined): boolean {
  const state = usePersonalizationStore.getState();
  if (!state.aiDetection) return false;
  return computeAiHidden(track, state);
}

export function isKnownAiTrack(track: AiHiddenTarget | null | undefined): boolean {
  return isAiHiddenNow(track);
}

export function filterAiHidden<T extends AiHiddenTrack>(tracks: readonly T[]): T[] {
  const state = usePersonalizationStore.getState();
  if (!state.aiDetection) return [...tracks];
  return tracks.filter((track) => !computeAiHidden(track, state));
}

export function hasSavedResult(track: { id: string }): boolean {
  const state = usePersonalizationStore.getState();
  return Boolean(state.aiResults[track.id] || state.aiOverrides[track.id]);
}

/** What the background checker works with. */
export interface AiCheckTarget extends AiTrackInfo {
  id: string;
}

// Boot: load this account's file and follow sign-in/out.
const bootKey = accountDataKey();
void usePersonalizationStore.getState().load(bootKey);

if (typeof window !== "undefined") {
  window.airElectron?.authSession?.onChange?.(() => {
    const key = accountDataKey();
    if (key !== usePersonalizationStore.getState().accountKey) {
      void usePersonalizationStore.getState().load(key);
    }
  });
  window.addEventListener("beforeunload", () => {
    void flushPersonalizationSave();
  });
}
