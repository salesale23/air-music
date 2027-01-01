import { useState } from "react";
import { AddLine, CloseLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { genreLabel } from "@/shared/data/genres";
import {
  removePlaylistGenre,
  usePlaylistGenres,
} from "@/shared/storage/playlistGenres";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import GenrePickerDialog from "./GenrePickerDialog";

interface PlaylistGenreBarProps {
  playlistId: string | null | undefined;
  /** whether genres can be added and removed here (the owner's playlist or one kept on this PC) */
  canEdit: boolean;
  /** "rd" is the redesign chip look used in the Album / Playlist detail hero */
  variant?: "default" | "rd";
}

// class lists for the chips, their remove buttons and the add button
const BAR_CLASS = "flex flex-wrap items-center gap-[6px]";
const CHIP_CLASS =
  "inline-flex h-[26px] shrink-0 items-center rounded-full bg-black/[0.05] text-caption font-[500] text-text-primary dark:bg-white/[0.09]";
const CHIP_EDITABLE_CLASS = "gap-[2px] pr-[3px] pl-[10px]";
const CHIP_FIXED_CLASS = "px-[10px]";
const CHIP_BUTTON_CLASS =
  "inline-flex h-[26px] shrink-0 cursor-pointer items-center gap-[4px] rounded-full border-0 bg-black/[0.05] px-[10px] text-caption font-[500] text-text-primary transition-colors hover:bg-black/[0.09] dark:bg-white/[0.09] dark:hover:bg-white/[0.16]";
const REMOVE_BUTTON_CLASS =
  "flex size-[20px] shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-text-secondary transition-colors hover:bg-black/[0.08] hover:text-text-primary dark:hover:bg-white/[0.14]";
const REMOVE_ICON_SIZE = 13;
const ADD_ICON_SIZE = 14;

// rd skin: outlined surface-container pills with rd icons
const RD_BAR_CLASS = "flex flex-wrap items-center gap-gutter-xs";
const RD_CHIP_CLASS =
  "inline-flex h-7 shrink-0 items-center rounded-full border border-rd-outline-variant bg-rd-surface-container font-rd-display text-rd-label-sm text-rd-on-surface-variant";
const RD_CHIP_EDITABLE_CLASS = "gap-1 pr-1 pl-3";
const RD_CHIP_FIXED_CLASS = "px-3";
const RD_CHIP_BUTTON_CLASS =
  "inline-flex h-7 shrink-0 cursor-pointer items-center gap-gutter-xs rounded-full border border-rd-outline-variant bg-rd-surface-container px-3 font-rd-display text-rd-label-sm text-rd-on-surface transition-colors duration-150 hover:bg-rd-surface-high focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const RD_REMOVE_BUTTON_CLASS =
  "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-rd-on-surface-variant transition-colors hover:bg-rd-surface-high hover:text-rd-on-surface";

const BUTTON_TYPE = "button";
const POPUP_DIALOG = "dialog";

/**
 * The genres under a playlist's name inside its banner, with an "Add genres"
 * button for playlists the user can edit. Viewers of someone else's playlist
 * only see the genres it has.
 */
export default function PlaylistGenreBar({
  playlistId,
  canEdit,
  variant = "default",
}: PlaylistGenreBarProps) {
  const { t } = useTranslation();
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const genreList = usePlaylistGenres(playlistId);

  if (!playlistId) return null;
  if (genreList.length === 0 && !canEdit) return null;

  const rd = variant === "rd";
  const barClass = rd ? RD_BAR_CLASS : BAR_CLASS;
  const chipClass = rd ? RD_CHIP_CLASS : CHIP_CLASS;
  const editClass = rd ? RD_CHIP_EDITABLE_CLASS : CHIP_EDITABLE_CLASS;
  const fixedClass = rd ? RD_CHIP_FIXED_CLASS : CHIP_FIXED_CLASS;
  const chipButtonClass = rd ? RD_CHIP_BUTTON_CLASS : CHIP_BUTTON_CLASS;
  const removeButtonClass = rd ? RD_REMOVE_BUTTON_CLASS : REMOVE_BUTTON_CLASS;

  return (
    <div className={barClass}>
      {genreList.map((genreId) => {
        const genreText = genreLabel(genreId);
        const removeTitle = t("playlist.genres.remove", { genre: genreText });
        return (
          <span
            key={genreId}
            className={`${chipClass} ${canEdit ? editClass : fixedClass}`}
          >
            <span>{genreText}</span>
            {canEdit && (
              <button
                type={BUTTON_TYPE}
                onClick={() => removePlaylistGenre(playlistId, genreId)}
                aria-label={removeTitle}
                title={removeTitle}
                className={removeButtonClass}
              >
                {rd ? (
                  <RdIcon name="close" size={12} />
                ) : (
                  <CloseLine size={REMOVE_ICON_SIZE} />
                )}
              </button>
            )}
          </span>
        );
      })}
      {canEdit && (
        <button
          type={BUTTON_TYPE}
          onClick={() => setIsPickerOpen(true)}
          aria-haspopup={POPUP_DIALOG}
          className={chipButtonClass}
        >
          {rd ? (
            <RdIcon name="add" size={14} />
          ) : (
            <AddLine size={ADD_ICON_SIZE} />
          )}
          <span>{t("playlist.genres.add")}</span>
        </button>
      )}
      {canEdit && (
        <GenrePickerDialog
          open={isPickerOpen}
          playlistId={playlistId}
          onClose={() => setIsPickerOpen(false)}
        />
      )}
    </div>
  );
}
