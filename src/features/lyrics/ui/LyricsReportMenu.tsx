import { useState } from "react";
import { Flag1Line } from "@mingcute/react";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { useTranslation } from "@/languages";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import { formatArtists } from "@/shared/api/track";
import { ReportLyricsDialog, type ReportedTrack } from "./ReportLyricsDialog";

// Fixed menu entry identity and icon size for the report action.
const REPORT_ITEM_ID = "report-lyrics";
const REPORT_LABEL_KEY = "player.report_lyrics.menu";
const FLAG_ICON_SIZE = 16;

interface LyricsReportMenuProps {
  position: { x: number; y: number } | null;
  onClose: () => void;
}

function snapshotCurrentTrack(): ReportedTrack | null {
  const current = usePlayerStore.getState().currentTrack;
  if (!current) return null;
  return {
    id: current.id,
    title: current.title,
    artist: formatArtists(current.artists as never),
    durationMs: current.durationMs,
  };
}

export function LyricsReportMenu({ position, onClose }: LyricsReportMenuProps) {
  const { t } = useTranslation();
  const [track, setTrack] = useState<ReportedTrack | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const openDialog = () => {
    const snapshot = snapshotCurrentTrack();
    if (!snapshot) return;
    setTrack(snapshot);
    setDialogOpen(true);
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const menuItems = [
    {
      id: REPORT_ITEM_ID,
      label: t(REPORT_LABEL_KEY),
      icon: <Flag1Line size={FLAG_ICON_SIZE} />,
      onClick: openDialog,
    },
  ];

  return (
    <>
      <DropdownMenu
        trigger={null}
        open={position !== null}
        onOpenChange={handleOpenChange}
        position={position}
        items={menuItems}
      />
      <ReportLyricsDialog
        track={track}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
      />
    </>
  );
}
