import { create } from "zustand";
import {
  isLocalTrackId,
  localRecordToTrack,
  toLocalTrackId,
  type LocalImportResult,
  type LocalTrackRecord,
} from "@/shared/media/local";
import { playerEngine } from "@/features/player/engine/playerEngine";
import type { Track } from "@/shared/types";

type RemovalTarget = string[] | "all";

async function releasePlayingTrack(target: RemovalTarget) {
  const playingId = playerEngine.getSnapshot().currentTrack?.id;
  if (!playingId || !isLocalTrackId(playingId)) return;
  const shouldRelease =
    target === "all" || target.map(toLocalTrackId).includes(playingId);
  if (shouldRelease) await playerEngine.stopAndClear().catch(() => {});
}

const LOAD_STATE = {
  idle: "idle",
  loading: "loading",
  ready: "ready",
  unavailable: "unavailable",
} as const;

type LoadState = (typeof LOAD_STATE)[keyof typeof LOAD_STATE];

interface LocalLibraryState {
  records: LocalTrackRecord[];
  tracks: Track[];
  loadState: LoadState;
  importing: boolean;
  load: () => Promise<void>;
  importPaths: (paths: string[]) => Promise<LocalImportResult | null>;
  pickFiles: () => Promise<LocalImportResult | null>;
  remove: (fileIds: string[]) => Promise<void>;
  removeAll: () => Promise<number>;
}

function sortNewestFirst(records: LocalTrackRecord[]) {
  return [...records].sort((a, b) => b.addedAt - a.addedAt);
}

function librarySnapshot(records: LocalTrackRecord[]) {
  const sorted = sortNewestFirst(records);
  return { records: sorted, tracks: sorted.map(localRecordToTrack) };
}

// keep a single store instance; electron bridge methods are only called when
// the bridge exists on the window
export const useLocalLibraryStore = create<LocalLibraryState>(
  (setState, getState) => {
    const performImport = async (
      request: () => Promise<LocalImportResult | null>,
    ): Promise<LocalImportResult | null> => {
      setState({ importing: true });
      try {
        const outcome = await request();
        if (outcome && outcome.added.length > 0) {
          setState(librarySnapshot([...getState().records, ...outcome.added]));
        }
        return outcome;
      } finally {
        setState({ importing: false });
      }
    };

    return {
      records: [],
      tracks: [],
      loadState: LOAD_STATE.idle,
      importing: false,

      load: async () => {
        const api = window.airElectron;
        if (!api) {
          setState({ loadState: LOAD_STATE.unavailable });
          return;
        }
        if (getState().loadState === LOAD_STATE.loading) return;
        setState({ loadState: LOAD_STATE.loading });
        try {
          const stored = await api.localTracksList();
          setState({ ...librarySnapshot(stored), loadState: LOAD_STATE.ready });
        } catch {
          setState({ loadState: LOAD_STATE.ready });
        }
      },

      importPaths: (filePaths) => {
        const api = window.airElectron;
        if (!api || filePaths.length === 0) return Promise.resolve(null);
        return performImport(() => api.localTracksImport(filePaths));
      },

      pickFiles: () => {
        const api = window.airElectron;
        if (!api) return Promise.resolve(null);
        return performImport(() => api.localTracksPick());
      },

      remove: async (ids) => {
        const api = window.airElectron;
        if (!api || ids.length === 0) return;
        const removedIds = new Set(ids);
        setState(
          librarySnapshot(
            getState().records.filter((record) => !removedIds.has(record.id)),
          ),
        );
        await releasePlayingTrack(ids);
        await api.localTracksRemove(ids);
      },

      removeAll: async () => {
        const api = window.airElectron;
        if (!api) return 0;
        setState(librarySnapshot([]));
        await releasePlayingTrack("all");
        return api.localTracksRemoveAll();
      },
    };
  },
);
