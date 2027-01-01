import type { ReactNode } from "react";
import { AddLine } from "@mingcute/react";
import { LuTrash2 } from "react-icons/lu";
import { useTranslation } from "@/languages";
import { HERO_BUTTON_CLASS, HERO_GLASS_BUTTON_CLASS } from "@/shared/ui";
import Button from "@/shared/ui/Button";
import type { Track } from "@/shared/types";
import { formatTotalDuration } from "../lib/formatLocalDurations";
import LocalFilesCover from "./LocalFilesCover";
import { SongCollectionHero } from "../../ui/SongCollectionHero";

interface LocalTracksHeroProps {
  tracks: Track[];
  importing: boolean;
  search: ReactNode;
  sort: ReactNode;
  onPlayAll: () => void;
  onShuffle: () => void;
  onAddFiles: () => void;
  onRemoveAll: () => void;
}

export default function LocalTracksHero({
  tracks,
  importing,
  search,
  sort,
  onPlayAll,
  onShuffle,
  onAddFiles,
  onRemoveAll,
}: LocalTracksHeroProps) {
  const { t } = useTranslation();
  const empty = tracks.length === 0;
  const totalMs = tracks.reduce(
    (sum, track) => sum + (track.durationMs || 0),
    0,
  );

  return (
    <SongCollectionHero
      cover={<LocalFilesCover className="absolute inset-0" />}
      title={t("library.local.title")}
      subtitle={t("library.local.subtitle")}
      songCount={tracks.length}
      extraMeta={!empty && formatTotalDuration(totalMs, t)}
      empty={empty}
      onPlayAll={onPlayAll}
      onShuffle={onShuffle}
      search={search}
      sort={sort}
      trailing={
        <>
          {!empty && (
            <Button
              variant="secondary"
              onClick={onRemoveAll}
              disabled={importing}
              className={`${HERO_BUTTON_CLASS} ${HERO_GLASS_BUTTON_CLASS} !w-[52px] !p-0 text-text-primary`}
              title={t("library.local.remove_all")}
              aria-label={t("library.local.remove_all")}
            >
              <LuTrash2 size={17} />
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={onAddFiles}
            disabled={importing}
            className={`${HERO_BUTTON_CLASS} ${HERO_GLASS_BUTTON_CLASS} px-[22px]`}
          >
            <AddLine
              size={16}
              className={importing ? "animate-pulse" : undefined}
            />
            <span className="truncate">
              {importing
                ? t("library.local.importing")
                : t("library.local.add_files")}
            </span>
          </Button>
        </>
      }
    />
  );
}
