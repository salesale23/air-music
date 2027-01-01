import { useCallback } from "react";
import { useContextMenu } from "@/shared/hooks";
import PlayIcon from "@/shared/ui/PlayIcon";
import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import { playerEngine } from "@/features/player";
import { collectionPreviewState } from "@/features/collection/lib/collectionPreview";
import { useToast } from "@/shared/ui";
import { useTranslation } from "@/languages";
import type { DropdownMenuItem } from "@/shared/ui/DropdownMenu";
import { primeMixCollection, type DailyMix } from "./useDailyMixes";
import { AddFill } from "@mingcute/react";

export function useDailyMixActions(mix: DailyMix) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useStableNavigate();
  const contextMenu = useContextMenu();

  const handlePlay = useCallback(() => {
    if (mix.tracks.length === 0) return;
    const firstTrack = mix.tracks[0];
    if (!firstTrack) return;
    void playerEngine.playTrack(
      firstTrack,
      mix.tracks,
      mix.title,
      mix.coverUrl || firstTrack.coverUrl,
    );
  }, [mix]);

  const handleAddQueue = useCallback(() => {
    if (mix.tracks.length === 0) return;
    for (const track of mix.tracks) {
      playerEngine.addToQueue({
        id: track.id,
        title: track.title,
        artists: track.artists,
        artistId: track.artistId,
        artistList: track.artistList,
        coverUrl: track.coverUrl,
        durationMs: track.durationMs,
        playCount: track.playCount ?? 0,
      });
    }
    toast(t("common.added_to_queue"), "checkmark", {
      description: `${mix.title} (${mix.trackCount} ${t("library.tracks")})`,
    });
  }, [mix, toast, t]);

  const menuItems: DropdownMenuItem[] = [
    {
      id: "play",
      label: t("artist.play"),
      icon: <PlayIcon size={16} />,
      onClick: handlePlay,
    },
    {
      id: "add_to_queue",
      label: t("artist.add_to_queue"),
      icon: <AddFill size={16} />,
      onClick: handleAddQueue,
    },
  ];

  const handleClick = useCallback(() => {
    primeMixCollection(mix);
    navigate(
      `/collection?type=playlist&id=${encodeURIComponent(mix.id)}`,
      collectionPreviewState({
        coverUrl: mix.coverUrl,
        title: mix.title,
        subtitle: mix.clusterArtists.join(", "),
      }),
    );
  }, [mix, navigate]);

  return {
    menuItems,
    menuOpen: contextMenu.open,
    setMenuOpen: contextMenu.setOpen,
    menuPosition: contextMenu.position,
    setMenuPosition: contextMenu.setPosition,
    handleContextMenu: contextMenu.onContextMenu,
    handleClick,
  };
}
