import type { StoreApi, UseBoundStore } from "zustand";
import { api } from "@/shared/api";
import { showToast } from "@/shared/ui";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { notifyLibraryChanged } from "../hooks/usePlaylists";
import type { ActiveImportState } from "./importStore";

// Import job status, toast kinds and translation keys used after an import.
const COMPLETED_STATUS = "completed";
const REJECTED_TRACK_MESSAGE = "track was rejected";
const ADDED_TOAST_KEY = "common.added_to_playlist";
const ADDED_TOAST_ICON = "checkmark";
const FAILED_TOAST_KEY = "common.failed_add_playlist";
const FAILED_TOAST_ICON = "error";

async function addTrackToPlaylist(
  playlistId: string,
  trackId: string,
  title: string | undefined,
): Promise<void> {
  const translate = createTranslatorSync(getStoredLocale());
  try {
    const { added } = await api.addPlaylistTrack(playlistId, trackId);
    if (added === 0) throw new Error(REJECTED_TRACK_MESSAGE);
    notifyLibraryChanged();
    showToast(translate(ADDED_TOAST_KEY), ADDED_TOAST_ICON, {
      description: title || undefined,
    });
  } catch {
    showToast(translate(FAILED_TOAST_KEY), FAILED_TOAST_ICON);
  }
}

export function watchPendingTrackAfterImport(
  store: UseBoundStore<StoreApi<ActiveImportState>>,
): void {
  let lastHandledJobId: string | null = null;

  store.subscribe((state) => {
    const { job, pendingTrack } = state;
    if (
      !job ||
      job.status !== COMPLETED_STATUS ||
      !job.playlistId ||
      !pendingTrack
    ) {
      return;
    }
    if (job.id === lastHandledJobId) return;
    lastHandledJobId = job.id;
    const playlistId = job.playlistId;

    store.setState({ pendingTrack: null });

    void addTrackToPlaylist(playlistId, pendingTrack.id, pendingTrack.title);
  });
}
