import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import { useTranslation } from "@/languages";
import { useLocalTracks } from "../hooks/useLocalTracks";
import LibraryShelfCard from "../../ui/LibraryShelfCard";

interface LocalFilesCardProps {
  viewMode?: "grid" | "list";
}

export default function LocalFilesCard({
  viewMode = "grid",
}: LocalFilesCardProps) {
  const { t } = useTranslation();
  const navigate = useStableNavigate();
  const { tracks, isLoading, isAvailable } = useLocalTracks();

  if (!isAvailable) return null;

  return (
    <LibraryShelfCard
      viewMode={viewMode}
      title={t("library.local.title")}
      count={isLoading ? null : t("common.songs", { count: tracks.length })}
      tileClass="rd-tile-device"
      icon="folder"
      onOpen={() => navigate("/library/local")}
    />
  );
}
