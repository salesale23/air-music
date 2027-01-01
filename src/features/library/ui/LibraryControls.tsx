import DropdownMenu, {
  type DropdownMenuItem,
} from "@/shared/ui/DropdownMenu";
import { PLAYLIST_GENRES, genreLabel, isGenreId } from "@/shared/data/genres";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import type { LibraryTab, LibraryViewMode } from "../types";
import { useTranslation } from "@/languages";

interface LibraryControlsProps {
  activeTab: LibraryTab;
  query: string;
  onQueryChange: (query: string) => void;
  viewMode: LibraryViewMode;
  onViewModeChange: (mode: LibraryViewMode) => void;
  /** shown only when provided (playlist tabs) */
  onCreatePlaylist?: () => void;
  /** genre the Library is filtered by on the playlist tabs; omit the handler to hide the filter */
  genreFilter?: string | null;
  onGenreFilterChange?: (genre: string | null) => void;
}

// Toolbar controls of the redesigned Library: search pill, genre pill, the
// segmented grid/list switch and the filled create button.
const CONTROLS_ROW = "flex flex-wrap items-center gap-gutter-sm";
const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

const SEARCH_PILL_CLASS =
  "flex w-60 items-center rounded-full border border-rd-outline-variant bg-rd-surface-low px-gutter-md py-gutter-xs transition-colors duration-200 focus-within:border-rd-accent lg:w-64";
const SEARCH_ICON_CLASS = "mr-gutter-sm shrink-0 text-rd-on-surface-variant";
const SEARCH_INPUT_CLASS =
  "w-full min-w-0 border-0 bg-transparent p-0 font-rd-display text-rd-body-md text-rd-on-surface placeholder:text-rd-on-surface-variant focus:outline-none focus:ring-0";
const SEARCH_CLEAR_CLASS = `ml-gutter-xs inline-flex shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-rd-on-surface-variant transition-colors hover:text-rd-on-surface ${FOCUS_RING}`;

const PILL_BASE = `inline-flex cursor-pointer items-center justify-center gap-gutter-xs rounded-full border px-gutter-md py-gutter-xs font-rd-display text-rd-label-lg transition-colors duration-200 ${FOCUS_RING}`;
const GENRE_IDLE_CLASS = `${PILL_BASE} border-rd-outline-variant bg-rd-surface-container text-rd-on-surface hover:bg-rd-surface-high`;
const GENRE_ACTIVE_CLASS = `${PILL_BASE} border-rd-accent/60 bg-rd-secondary-container text-rd-on-secondary-container hover:bg-rd-secondary-container/80`;

const VIEW_GROUP_CLASS =
  "inline-flex items-center gap-gutter-xs rounded-rd-md border border-rd-outline-variant bg-rd-surface-container p-gutter-xs";
const VIEW_BTN_BASE = `flex h-7 w-8 cursor-pointer items-center justify-center rounded-rd-sm border-0 bg-transparent transition-colors duration-200 ${FOCUS_RING}`;
const VIEW_BTN_ACTIVE_CLASS = "bg-rd-surface-highest text-rd-on-surface";
const VIEW_BTN_IDLE_CLASS =
  "text-rd-on-surface-variant hover:text-rd-on-surface";

const CREATE_BTN_CLASS =
  "inline-flex cursor-pointer items-center justify-center gap-gutter-xs rounded-full border-0 bg-rd-primary px-gutter-md py-gutter-xs font-rd-display text-rd-label-lg text-rd-on-primary transition-[opacity,transform] duration-200 hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

const ICON_SIZE = 18;

export default function LibraryControls({
  activeTab,
  query,
  onQueryChange,
  viewMode,
  onViewModeChange,
  onCreatePlaylist,
  genreFilter = null,
  onGenreFilterChange,
}: LibraryControlsProps) {
  const { t } = useTranslation();

  const showsGenreFilter =
    (activeTab === "all" || activeTab === "playlists") &&
    onGenreFilterChange !== undefined;
  const selectedGenreLabel =
    genreFilter && isGenreId(genreFilter) ? genreLabel(genreFilter) : null;
  const genreItems: DropdownMenuItem[] = [
    {
      id: "all-genres",
      label: t("library.genre_filter.all"),
      icon: <RdIcon name="filter_list" size={16} />,
      active: !genreFilter,
      onClick: () => onGenreFilterChange?.(null),
    },
    ...PLAYLIST_GENRES.map((genre) => ({
      id: genre.id,
      label: genre.label,
      active: genreFilter === genre.id,
      onClick: () => onGenreFilterChange?.(genre.id),
    })),
  ];

  const placeholderByTab: Record<LibraryTab, string> = {
    all: t("library.search_all"),
    playlists: t("library.search_playlists"),
    albums: t("library.search_albums"),
    artists: t("library.search_artists"),
  };

  const genreLabelText = selectedGenreLabel ?? t("library.genre_filter.label");

  return (
    <div className={CONTROLS_ROW}>
      <div role="search" data-no-window-drag className={SEARCH_PILL_CLASS}>
        <RdIcon name="search" size={ICON_SIZE} className={SEARCH_ICON_CLASS} />
        <input
          type="text"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={placeholderByTab[activeTab]}
          aria-label={placeholderByTab[activeTab]}
          spellCheck={false}
          autoComplete="off"
          onKeyDown={(event) => {
            if (event.key === "Escape" && query) {
              event.preventDefault();
              onQueryChange("");
            }
          }}
          className={SEARCH_INPUT_CLASS}
        />
        {query.length > 0 && (
          <button
            type="button"
            aria-label={t("track_search.clear")}
            data-no-tooltip="true"
            onClick={() => onQueryChange("")}
            className={SEARCH_CLEAR_CLASS}
          >
            <RdIcon name="close" size={16} />
          </button>
        )}
      </div>

      {showsGenreFilter && (
        <DropdownMenu
          solid
          trigger={
            <button
              type="button"
              data-no-tooltip="true"
              title={t("library.genre_filter.label")}
              className={
                genreFilter ? GENRE_ACTIVE_CLASS : GENRE_IDLE_CLASS
              }
            >
              <RdIcon name="filter_list" size={ICON_SIZE} />
              <span className="max-w-[120px] truncate">{genreLabelText}</span>
            </button>
          }
          items={genreItems}
        />
      )}

      <div className={VIEW_GROUP_CLASS}>
        <button
          type="button"
          data-no-tooltip="true"
          aria-label={t("library.view_grid")}
          aria-pressed={viewMode === "grid"}
          onClick={() => onViewModeChange("grid")}
          className={`${VIEW_BTN_BASE} ${
            viewMode === "grid" ? VIEW_BTN_ACTIVE_CLASS : VIEW_BTN_IDLE_CLASS
          }`}
        >
          <RdIcon name="grid_view" size={ICON_SIZE} />
        </button>
        <button
          type="button"
          data-no-tooltip="true"
          aria-label={t("library.view_list")}
          aria-pressed={viewMode === "list"}
          onClick={() => onViewModeChange("list")}
          className={`${VIEW_BTN_BASE} ${
            viewMode === "list" ? VIEW_BTN_ACTIVE_CLASS : VIEW_BTN_IDLE_CLASS
          }`}
        >
          <RdIcon name="view_list" size={ICON_SIZE} />
        </button>
      </div>

      {onCreatePlaylist && (
        <button
          type="button"
          onClick={onCreatePlaylist}
          className={CREATE_BTN_CLASS}
          title={t("library.create_playlist")}
        >
          <RdIcon name="add" size={ICON_SIZE} />
          <span>{t("library.create_playlist")}</span>
        </button>
      )}
    </div>
  );
}
