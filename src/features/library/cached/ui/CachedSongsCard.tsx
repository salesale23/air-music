import { useEffect } from "react";
import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import { useTranslation } from "@/languages";
import { useCachedTracksStore } from "../store/cachedTracksStore";
import LibraryShelfCard from "../../ui/LibraryShelfCard";

export default function CachedSongsCard({
  viewMode = "grid",
}: {
  viewMode?: "grid" | "list";
}) {
  const { t } = useTranslation();
  const navigate = useStableNavigate();
  const count = useCachedTracksStore((state) => state.items.length);
  const loaded = useCachedTracksStore((state) => state.loaded);
  const load = useCachedTracksStore((state) => state.load);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <LibraryShelfCard
      viewMode={viewMode}
      title={t("library.cached.title")}
      count={loaded ? t("common.songs", { count }) : null}
      tileClass="rd-tile-cached"
      icon="schedule"
      onOpen={() => navigate("/library/cached")}
    />
  );
}
