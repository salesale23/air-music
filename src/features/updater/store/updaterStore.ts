import { create as makeStore } from "zustand";
import type {
  UpdateInfo as ReleaseInfo,
  UpdateDownloadProgress as DownloadProgress,
} from "@/tauri/bridge";

const PHASE_NAMES = [
  "idle",
  "checking",
  "available",
  "downloading",
  "downloaded",
  "error",
] as const;

type UpdaterPhase = (typeof PHASE_NAMES)[number];

export type UpdaterStatus = UpdaterPhase;

type NullableText = string | null;
type AsyncVoid = () => Promise<void>;
type VoidHandler = () => void;
type ListenerInit = () => () => void;

type UpdaterModel = {
  status: UpdaterPhase;
  updateInfo: ReleaseInfo | null;
  isDialogOpen: boolean;
  downloadProgress: DownloadProgress | null;
  error: string | null;
  dismissedVersion: NullableText;
  checkForUpdates: AsyncVoid;
  skipUpdate: VoidHandler;
  openDialog: VoidHandler;
  startDownload: AsyncVoid;
  installUpdate: AsyncVoid;
  reset: VoidHandler;
  initUpdaterListeners: ListenerInit;
};

export type UpdaterState = UpdaterModel;

const bridge = () => window.airElectron;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const useUpdaterStore = makeStore<UpdaterModel>((set, get) => ({
  status: "idle",
  updateInfo: null,
  isDialogOpen: false,
  downloadProgress: null as DownloadProgress | null,
  error: null,
  dismissedVersion: null as string | null,

  checkForUpdates: async () => {
    const api = bridge();
    if (!api?.checkForUpdates) return;
    set({ status: "checking", error: null });
    try {
      const result = await api.checkForUpdates();
      if (result?.available && result.version) {
        set({
          status: "available",
          updateInfo: {
            version: result.version,
            releaseNotes: result.releaseNotes,
          },
          error: null,
          isDialogOpen: get().dismissedVersion !== result.version,
        });
      } else {
        set({ status: "idle", updateInfo: null, error: result?.error ?? null });
      }
    } catch (error) {
      set({ status: "error", error: errorText(error) });
    }
  },

  skipUpdate: () => {
    const nextVersion = get().updateInfo?.version ?? null;
    set({ isDialogOpen: false, dismissedVersion: nextVersion });
  },

  openDialog: () => {
    if (get().updateInfo) set({ isDialogOpen: true });
  },

  startDownload: async () => {
    const info = get().updateInfo;
    const api = bridge();
    if (!info || !api?.downloadUpdate) return;
    set({
      status: "downloading",
      isDialogOpen: false,
      downloadProgress: null,
      error: null,
    });
    try {
      const result = await api.downloadUpdate();
      if (!result?.success) {
        set({
          status: "error",
          error: result?.error ?? "The update could not be downloaded.",
        });
      }
    } catch (error) {
      set({ status: "error", error: errorText(error) });
    }
  },

  installUpdate: async () => {
    const api = bridge();
    if (!api?.quitAndInstall) return;
    try {
      const restarted = await api.quitAndInstall();
      if (restarted === false) {
        set({ status: "error", error: "The update could not be installed." });
      }
    } catch (error) {
      set({ status: "error", error: errorText(error) });
    }
  },

  reset: () => {
    set({
      status: "idle",
      updateInfo: null,
      isDialogOpen: false,
      downloadProgress: null as DownloadProgress | null,
      error: null,
    });
  },

  // The backend pushes updater events (startup check, download progress, finished, error)
  // through the bridge's long poll.
  initUpdaterListeners: () => {
    const api = bridge();
    if (!api) return () => {};
    const offs: Array<() => void> = [];
    if (api.onUpdateAvailable) {
      offs.push(
        api.onUpdateAvailable((info) => {
          if (!info?.version || info.version === get().dismissedVersion) return;
          set({
            status: "available",
            updateInfo: {
              version: info.version,
              releaseNotes: info.releaseNotes,
              releaseDate: info.releaseDate,
            },
            error: null,
            isDialogOpen: true,
          });
        }),
      );
    }
    if (api.onUpdateDownloadProgress) {
      offs.push(
        api.onUpdateDownloadProgress((progress) => {
          if (get().status === "downloading") set({ downloadProgress: progress });
        }),
      );
    }
    if (api.onUpdateDownloaded) {
      offs.push(
        api.onUpdateDownloaded(() => {
          set({ status: "downloaded", downloadProgress: null });
        }),
      );
    }
    if (api.onUpdateError) {
      offs.push(
        api.onUpdateError((err) => {
          set({ status: "error", error: err?.message ?? "The update failed." });
        }),
      );
    }
    return () => {
      for (const off of offs) off();
    };
  },
}));
