import { useCallback, useRef, useState } from "react";
import { api } from "@/shared/api";
import { ImageFileInput, showToast } from "@/shared/ui";
import { useTranslation } from "@/languages";
import {
  getLocalPlaylistCoverUrl,
  removeLocalPlaylistCover,
  saveLocalPlaylistCover,
  useLocalPlaylistCoverUrl,
} from "@/shared/storage/localPlaylistCovers";
import {
  checkPickedFile,
  centerCropOf,
  loadImage,
  LOCAL_COVER_MAX_SIDE,
  LOCAL_COVER_QUALITY,
  preloadImage,
  playlistCoverErrorKey,
  renderCover,
} from "../lib/playlistCover";
import { notifyLibraryChanged } from "./usePlaylists";

/**
 * Sets, changes and removes a playlist's picture on this PC only. The picture
 * is resized locally and saved to IndexedDB; nothing is uploaded. A playlist
 * that still has a cover saved on the server keeps it, and it shows again
 * after the local picture is removed.
 */
export function usePlaylistCover(playlistId: string | null) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const localCoverUrl = useLocalPlaylistCoverUrl(playlistId);
  const hasLocalCover = Boolean(localCoverUrl);

  const fail = useCallback(
    (error: unknown) => {
      showToast(
        t(`playlist.cover.errors.${playlistCoverErrorKey(error)}`),
        "error",
      );
    },
    [t],
  );

  const apply = useCallback(
    async (picked: File) => {
      if (!playlistId) return;
      setBusy(true);
      try {
        const image = await loadImage(picked);
        const crop = centerCropOf(image.naturalWidth, image.naturalHeight);
        const blob = await renderCover(
          image,
          crop,
          LOCAL_COVER_MAX_SIDE,
          LOCAL_COVER_QUALITY,
        );
        await saveLocalPlaylistCover(playlistId, blob);
        const ready = await preloadImage(
          getLocalPlaylistCoverUrl(playlistId) ?? "",
        );
        if (ready) showToast(t("playlist.cover.updated"), "success");
        else showToast(t("playlist.cover.unavailable"), "error");
      } catch (error) {
        fail(error);
      } finally {
        setBusy(false);
      }
    },
    [fail, playlistId, t],
  );

  const accept = useCallback(
    (picked: File | undefined) => {
      if (!picked) return;
      const problem = checkPickedFile(picked);
      if (problem) {
        showToast(t(`playlist.cover.errors.${problem}`), "error");
        return;
      }
      void apply(picked);
    },
    [apply, t],
  );

  const pick = useCallback(() => {
    if (!busy) inputRef.current?.click();
  }, [busy]);

  const remove = useCallback(async () => {
    if (!playlistId || busy) return;
    setBusy(true);
    try {
      if (getLocalPlaylistCoverUrl(playlistId)) {
        await removeLocalPlaylistCover(playlistId);
        showToast(t("playlist.cover.removed"), "success");
        return;
      }
      // A cover saved on the server before local pictures existed: removing
      // it here still asks the server to drop it, as it always did.
      await api.removePlaylistCover(playlistId);
      notifyLibraryChanged();
      showToast(t("playlist.cover.removed"), "success");
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }, [busy, fail, playlistId, t]);

  const dropProps = {
    onDragOver: (event: React.DragEvent) => {
      if (event.dataTransfer.types.includes("Files")) event.preventDefault();
    },
    onDrop: (event: React.DragEvent) => {
      if (busy) return;
      const dropped = event.dataTransfer.files[0];
      if (!dropped) return;
      event.preventDefault();
      accept(dropped);
    },
  };

  const elements = <ImageFileInput inputRef={inputRef} onPick={accept} />;

  return { pick, remove, busy, hasLocalCover, dropProps, elements };
}
