import { useCallback, useRef, useState } from "react";
import { api, ApiError } from "@/shared/api";
import { showToast } from "@/shared/ui";
import { useTranslation } from "@/languages";
import { notifyLibraryChanged, rememberCreatedPlaylist } from "./usePlaylists";

// Toast keys and kinds plus the server-error threshold for copy failures.
const SAVED_TOAST_KEY = "playlist.saved_to_library";
const SAVED_TOAST_ICON = "checkmark";
const FAILED_TOAST_KEY = "playlist.save_failed";
const FAILED_TOAST_ICON = "error";
const SERVER_ERROR_STATUS = 500;

export function useCopyPlaylist() {
  const { t } = useTranslation();
  const [isCopying, setIsCopying] = useState(false);
  const pending = useRef(false);

  const copyPlaylist = useCallback(
    async (id: string) => {
      if (pending.current) return;
      pending.current = true;
      setIsCopying(true);
      try {
        const copy = await api.copyPlaylist(id);
        rememberCreatedPlaylist(copy);
        showToast(t(SAVED_TOAST_KEY), SAVED_TOAST_ICON, {
          description: copy.title,
        });
        notifyLibraryChanged();
      } catch (err) {
        const isClientError =
          err instanceof ApiError && err.status < SERVER_ERROR_STATUS;
        if (isClientError) {
          showToast(t(FAILED_TOAST_KEY), FAILED_TOAST_ICON);
          notifyLibraryChanged();
        }
      } finally {
        pending.current = false;
        setIsCopying(false);
      }
    },
    [t],
  );

  return { copyPlaylist, isCopying };
}
