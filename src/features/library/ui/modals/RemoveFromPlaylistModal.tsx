import { useCallback } from "react";
import { useToast } from "@/shared/ui";
import { useRemovePlaylistTracks } from "../../hooks";
import { ItemPreviewCard } from "./ItemPreviewCard";
import LibraryConfirmDialog from "./LibraryConfirmDialog";
import { useTranslation } from "@/languages";
import { useModalStore } from "../../store/modalStore";

export default function RemoveFromPlaylistModal() {
  const { toast } = useToast();
  const { t } = useTranslation();

  const open = useModalStore((state) => state.removeFromPlaylistOpen);
  const detail = useModalStore((state) => state.removeFromPlaylistDetail);
  const close = useModalStore((state) => state.closeRemoveFromPlaylist);

  const removeTracks = useRemovePlaylistTracks();

  const handleRemove = useCallback(() => {
    if (!detail || !detail.playlistId || !detail.playlistItemId) {
      close();
      return;
    }

    removeTracks.mutate({
      playlistId: detail.playlistId,
      itemId: detail.playlistItemId,
    });
    toast(t("common.removed_from_playlist"), "info", {
      description: detail.trackTitle || undefined,
    });
    close();
  }, [detail, toast, removeTracks, t, close]);

  return (
    <LibraryConfirmDialog
      open={open}
      onClose={close}
      title={t("common.are_you_sure")}
      description={t("common.remove_track_from_playlist_desc")}
      pending={removeTracks.isPending}
      confirmVariant="danger"
      pendingLabel={t("common.removing")}
      confirmDisabled={!detail?.playlistId || !detail?.playlistItemId}
      onConfirm={handleRemove}
    >
      {/* Track preview */}
      {detail && (
        <ItemPreviewCard
          title={detail.trackTitle}
          subtitle={detail.trackArtists}
          coverUrl={detail.trackCoverUrl}
          subtitleClassName="truncate"
        />
      )}
    </LibraryConfirmDialog>
  );
}
