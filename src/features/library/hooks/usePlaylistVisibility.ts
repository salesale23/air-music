import { useCallback } from "react";
import { api, ApiError } from "@/shared/api";
import { showToast } from "@/shared/ui";
import { useTranslation } from "@/languages";
import { openShare } from "@/features/share/store/shareStore";
import { applyPlaylistVisibility, notifyLibraryChanged } from "./usePlaylists";

const TOAST_CHECK = "checkmark";
const TOAST_ERROR = "error";
const TOAST_INFO = "info";
const SHARE_KIND_PLAYLIST = "playlist";
const NO_TITLE = "";
const SERVER_ERROR_THRESHOLD = 500;

const visibilityToastKey = (isPublic: boolean) =>
  isPublic ? "playlist.made_public" : "playlist.made_private";

const isClientRejection = (error: unknown) =>
  error instanceof ApiError && error.status < SERVER_ERROR_THRESHOLD;

// The optimistic list/detail update and the server-confirmed value are applied
// separately so a rejected request can restore the previous visibility.
export function usePlaylistVisibility() {
  const { t } = useTranslation();

  const changeVisibility = useCallback(
    async (
      playlistId: string,
      makePublic: boolean,
      options: { quiet?: boolean } = {},
    ): Promise<boolean> => {
      applyPlaylistVisibility(playlistId, makePublic);
      try {
        const updated = await api.setPlaylistVisibility(playlistId, makePublic);
        applyPlaylistVisibility(playlistId, updated.isPublic);
        notifyLibraryChanged();
        if (!options.quiet) {
          showToast(t(visibilityToastKey(updated.isPublic)), TOAST_CHECK);
        }
        return true;
      } catch (error) {
        applyPlaylistVisibility(playlistId, !makePublic);
        // Low-level HTTP failures already produced a toast in the API layer.
        if (isClientRejection(error)) {
          showToast(t("playlist.visibility_failed"), TOAST_ERROR);
        }
        return false;
      }
    },
    [t],
  );

  const sharePlaylist = useCallback(
    (
      playlistId: string,
      isPublic: boolean | undefined,
      title?: string,
      coverUrl?: string,
    ) => {
      const openPlaylistShare = () =>
        openShare({
          kind: SHARE_KIND_PLAYLIST,
          itemId: playlistId,
          title: title ?? NO_TITLE,
          artworkUrl: coverUrl,
        });

      if (isPublic) {
        openPlaylistShare();
        return;
      }

      showToast(t("playlist.share_private"), TOAST_INFO, {
        id: `playlist-share-private-${playlistId}`,
        description: title || undefined,
        action: {
          label: t("playlist.make_public"),
          onClick: () => {
            void changeVisibility(playlistId, true, { quiet: true }).then(
              (changed) => {
                if (changed) openPlaylistShare();
              },
            );
          },
        },
      });
    },
    [changeVisibility, t],
  );

  return { changeVisibility, sharePlaylist };
}
