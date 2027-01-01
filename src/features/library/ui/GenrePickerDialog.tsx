import { CheckLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { PLAYLIST_GENRES } from "@/shared/data/genres";
import {
  addPlaylistGenre,
  removePlaylistGenre,
  usePlaylistGenres,
} from "@/shared/storage/playlistGenres";
import Dialog from "@/shared/ui/Dialog";
import { DIALOG_BODY_14_CLASS, DialogButton, DialogHeader } from "@/shared/ui";

interface GenrePickerDialogProps {
  open: boolean;
  playlistId: string;
  onClose: () => void;
}

// class lists and aria tokens for the genre picker
const BODY_CLASS = `${DIALOG_BODY_14_CLASS} pt-[20px]`;
const LIST_ROLE = "group";
const LIST_DATA_ATTR = "true";
const LIST_CLASS =
  "-mx-[6px] flex max-h-[min(50vh,340px)] flex-col gap-[2px] overflow-y-auto overscroll-contain px-[6px]";
const OPTION_BASE_CLASS = `flex h-[38px] w-full shrink-0 cursor-pointer items-center justify-between gap-[12px] rounded-item border-0 px-[12px] text-left text-body font-[500] transition-colors`;
const OPTION_ON_CLASS = "bg-fill-strong text-text-primary";
const OPTION_OFF_CLASS = "bg-transparent text-text-primary hover:bg-fill";
const LABEL_CLASS = "truncate";
const CHECK_BASE_CLASS = `flex size-[20px] shrink-0 items-center justify-center rounded-full transition-colors`;
const CHECK_ON_CLASS = "bg-btn-primary-bg text-btn-primary-text";
const CHECK_OFF_CLASS = "bg-fill text-text-tertiary";
const CHECK_ICON_ON_CLASS = "";
const CHECK_ICON_OFF_CLASS = "opacity-0";
const FOOTER_CLASS = "flex items-center gap-[8px]";
const COUNT_CLASS =
  "min-w-0 flex-1 truncate px-[2px] text-caption text-text-secondary";
const DONE_BUTTON_CLASS = "!min-w-[104px] !flex-none";

/**
 * Picks the genres of one playlist from a scrollable list. Each click is
 * persisted on this machine immediately, so the playlist behind the dialog
 * updates at the same time.
 */
export default function GenrePickerDialog({
  open,
  playlistId,
  onClose,
}: GenrePickerDialogProps) {
  const { t } = useTranslation();
  const selectedGenres = usePlaylistGenres(playlistId);

  const toggleGenre = (genreId: string, isActive: boolean) => {
    if (isActive) {
      removePlaylistGenre(playlistId, genreId);
    } else {
      addPlaylistGenre(playlistId, genreId);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => (!nextOpen ? onClose() : undefined)}
      maxWidth={400}
      zIndex={260}
    >
      <div className={BODY_CLASS}>
        <DialogHeader
          title={t("playlist.genres.dialog_title")}
          description={t("playlist.genres.dialog_description")}
        />

        <div
          role={LIST_ROLE}
          aria-label={t("playlist.genres.dialog_title")}
          data-genre-list={LIST_DATA_ATTR}
          className={LIST_CLASS}
        >
          {PLAYLIST_GENRES.map((genre) => {
            const isActive = selectedGenres.includes(genre.id);
            return (
              <button
                key={genre.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => toggleGenre(genre.id, isActive)}
                className={`${OPTION_BASE_CLASS} ${
                  isActive ? OPTION_ON_CLASS : OPTION_OFF_CLASS
                }`}
              >
                <span className={LABEL_CLASS}>{genre.label}</span>
                <span
                  aria-hidden
                  className={`${CHECK_BASE_CLASS} ${
                    isActive ? CHECK_ON_CLASS : CHECK_OFF_CLASS
                  }`}
                >
                  <CheckLine
                    size={13}
                    className={
                      isActive ? CHECK_ICON_ON_CLASS : CHECK_ICON_OFF_CLASS
                    }
                  />
                </span>
              </button>
            );
          })}
        </div>

        <div className={FOOTER_CLASS}>
          <span className={COUNT_CLASS}>
            {t("playlist.genres.selected_count", {
              count: selectedGenres.length,
            })}
          </span>
          <DialogButton
            type="button"
            variant="primary"
            onClick={onClose}
            className={DONE_BUTTON_CLASS}
          >
            {t("common.done")}
          </DialogButton>
        </div>
      </div>
    </Dialog>
  );
}
