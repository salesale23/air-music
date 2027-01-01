import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CloseCircleFill, Search2Line } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { isMacPlatform } from "@/features/shortcuts";
import { isBlockingOverlayOpen } from "@/features/navigation/utils/shortcutGuards";
import { HERO_GLASS_CLASS } from "@/shared/ui";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import {
  filterTracks,
  type SearchableTrack,
  type TrackMatch,
} from "@/shared/utils/trackSearch";

// In-page search for track lists (playlists, albums, mixes, liked songs).
// It narrows what is shown only: playback, Play all, Shuffle and Add to queue
// keep reading the full list, so a track started from the results still plays
// the whole playlist from there.

export interface TrackSearchState<T> {
  query: string;
  /** trimmed, deferred query the results were computed for ("" = not filtering) */
  activeQuery: string;
  /** null while not filtering */
  matches: TrackMatch<T>[] | null;
  focusToken: number;
  setQuery: (q: string) => void;
  focus: () => void;
}

function isFindShortcut(event: KeyboardEvent): boolean {
  if (event.code !== "KeyF") return false;
  const modifierHeld = event.ctrlKey || event.metaKey;
  return modifierHeld && !event.altKey && !event.shiftKey;
}

function useFindShortcut(focus: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isFindShortcut(event) || isBlockingOverlayOpen()) return;
      event.preventDefault();
      focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focus]);
}

export function useTrackSearch<T extends SearchableTrack>(
  tracks: readonly T[],
  /** search resets when this changes (e.g. the playlist id) */
  resetKey: unknown,
): TrackSearchState<T> {
  const [query, setQuery] = useState("");
  const [focusToken, setFocusToken] = useState(0);
  const deferredQuery = useDeferredValue(query);
  const activeQuery = deferredQuery.trim();

  useEffect(() => {
    setQuery("");
  }, [resetKey]);

  const matches = useMemo(
    () => (activeQuery ? filterTracks(tracks, activeQuery) : null),
    [tracks, activeQuery],
  );

  const focus = useCallback(() => {
    setFocusToken((count) => count + 1);
  }, []);

  // ctrl/cmd+f focuses the search, matching find-in-page elsewhere
  useFindShortcut(focus);

  return { query, activeQuery, matches, focusToken, setQuery, focus };
}

/** Glass pill that holds a search icon, the text input and a clear button. */
export const SEARCH_FIELD_CLASS =
  "flex h-[32px] w-[220px] items-center gap-[8px] rounded-[9px] px-[10px] text-text-primary";

/** Borderless input that fills the search pill. */
export const SEARCH_INPUT_CLASS =
  "h-[32px] min-w-0 flex-1 border-none bg-transparent p-0 text-label leading-[32px] font-[400] text-text-primary outline-none placeholder:text-text-secondary";

/** Small icon button that clears the search query. */
export const SEARCH_CLEAR_BUTTON_CLASS =
  "-mr-[2px] flex shrink-0 items-center justify-center border-none bg-transparent p-0 cursor-pointer text-text-tertiary transition-colors hover:text-text-primary";

// The search field and the empty state come in two skins: the original one
// (used by liked songs, local files, cached songs and own playlists) and the
// redesign "rd" skin used by the Album / Playlist detail screen.
interface SearchSkin {
  field: string;
  icon: string;
  input: string;
  count: string;
  clear: string;
}

const SKIN_DEFAULT: SearchSkin = {
  field: SEARCH_FIELD_CLASS,
  icon: "shrink-0 text-text-secondary",
  input: SEARCH_INPUT_CLASS,
  count: "shrink-0 text-caption tabular-nums text-text-tertiary select-none",
  clear: SEARCH_CLEAR_BUTTON_CLASS,
};

/** rd skin: round surface-low pill, 40 px tall, accent border while focused. */
const RD_SEARCH_FIELD_CLASS =
  "flex h-10 w-full min-w-0 items-center gap-gutter-sm rounded-full border border-rd-outline-variant bg-rd-surface-low px-gutter-md font-rd-display text-rd-body-md text-rd-on-surface transition-colors duration-150 focus-within:border-rd-accent";

const SKIN_RD: SearchSkin = {
  field: RD_SEARCH_FIELD_CLASS,
  icon: "shrink-0 text-rd-on-surface-variant",
  input:
    "h-10 min-w-0 flex-1 border-none bg-transparent p-0 font-rd-display text-rd-body-md text-rd-on-surface outline-none placeholder:text-rd-on-surface-variant",
  count:
    "shrink-0 font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant select-none",
  clear:
    "-mr-1 flex shrink-0 cursor-pointer items-center justify-center border-none bg-transparent p-0 text-rd-on-surface-variant transition-colors hover:text-rd-on-surface",
};

const CLEAR_MOTION_PROPS = {
  initial: { opacity: 0, scale: 0.85 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.85 },
  transition: { duration: 0.1 },
};

interface SearchEmptySkin {
  box: string;
  icon: string;
  text: string;
  action: string;
}

const EMPTY_SKIN_DEFAULT: SearchEmptySkin = {
  box: "flex min-h-[40vh] flex-col items-center justify-center gap-[10px] text-center select-none",
  icon: "text-text-tertiary/70",
  text: "m-0 max-w-[360px] truncate text-label font-[500] text-text-primary",
  action:
    "cursor-pointer border-0 bg-transparent p-0 text-body text-text-tertiary transition-colors hover:text-text-primary",
};

const EMPTY_SKIN_RD: SearchEmptySkin = {
  box: "flex min-h-[240px] flex-col items-center justify-center gap-gutter-sm px-gutter-md text-center select-none",
  icon: "text-rd-on-surface-variant/70",
  text: "m-0 max-w-[360px] truncate font-rd-display text-rd-body-md text-rd-on-surface",
  action:
    "cursor-pointer border-0 bg-transparent p-0 font-rd-display text-rd-body-md text-rd-on-surface-variant underline-offset-2 transition-colors hover:text-rd-on-surface",
};

interface TrackSearchFieldProps {
  search: TrackSearchState<unknown>;
  totalCount: number;
  placeholder: string;
  /** Enter: play the first result */
  onSubmit?: () => void;
  className?: string;
}

export interface HeroTrackSearchProps {
  search: TrackSearchState<unknown>;
  totalCount: number;
  /** Enter: play the first result */
  onSubmit?: () => void;
  /** placeholder text; defaults to the playlist search placeholder */
  placeholder?: string;
}

/**
 * The track search box in the hero action bar of a song list page
 * (album, playlist, liked songs, local files, cached songs).
 */
export function HeroTrackSearch({
  search,
  totalCount,
  onSubmit,
  placeholder,
}: HeroTrackSearchProps) {
  const { t } = useTranslation();
  const label = placeholder ?? t("track_search.placeholder_playlist");
  return (
    <TrackSearchField
      search={search}
      totalCount={totalCount}
      placeholder={label}
      onSubmit={onSubmit}
      className={HERO_GLASS_CLASS}
    />
  );
}

function useFocusOnToken(
  inputRef: React.RefObject<HTMLInputElement | null>,
  focusToken: number,
) {
  useEffect(() => {
    if (focusToken === 0) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, [focusToken, inputRef]);
}

function shortcutHint(): string {
  return isMacPlatform() ? "⌘F" : "Ctrl+F";
}

interface SearchBaseProps extends TrackSearchFieldProps {
  skin: SearchSkin;
}

function TrackSearchBase({
  skin,
  search,
  totalCount,
  placeholder,
  onSubmit,
  className = "",
}: SearchBaseProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const { query, setQuery, focusToken, matches } = search;

  useFocusOnToken(inputRef, focusToken);

  const hasQuery = query.trim().length > 0;

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      // handled here so the app-wide Escape (back / close panels) stands down
      event.preventDefault();
      event.stopPropagation();
      if (query) setQuery("");
      else inputRef.current?.blur();
    } else if (event.key === "Enter") {
      event.preventDefault();
      onSubmit?.();
    }
  }

  function clearSearch() {
    setQuery("");
    inputRef.current?.focus();
  }

  return (
    <div
      role="search"
      data-no-window-drag
      className={`${skin.field} ${className}`}
    >
      {skin === SKIN_RD ? (
        <RdIcon name="search" size={18} className={skin.icon} />
      ) : (
        <Search2Line size={16} className={skin.icon} />
      )}
      <input
        ref={inputRef}
        type="text"
        value={query}
        placeholder={placeholder}
        aria-label={`${placeholder} (${shortcutHint()})`}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={handleKeyDown}
        className={skin.input}
      />
      {hasQuery && matches && (
        <span className={skin.count} aria-live="polite">
          {t("track_search.count", {
            count: matches.length,
            total: totalCount,
          })}
        </span>
      )}
      <AnimatePresence>
        {hasQuery && (
          <motion.button
            key="clear"
            type="button"
            {...CLEAR_MOTION_PROPS}
            aria-label={t("track_search.clear")}
            data-no-tooltip="true"
            // keep focus in the field while clearing
            onMouseDown={(event) => event.preventDefault()}
            onClick={clearSearch}
            className={skin.clear}
          >
            {skin === SKIN_RD ? (
              <RdIcon name="close" size={16} />
            ) : (
              <CloseCircleFill size={15} />
            )}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

export const TrackSearchField = memo(function TrackSearchField(
  props: TrackSearchFieldProps,
) {
  return <TrackSearchBase skin={SKIN_DEFAULT} {...props} />;
});

/** Redesign skin of the track search field (Album / Playlist detail toolbar). */
export function RdTrackSearchField(props: TrackSearchFieldProps) {
  return <TrackSearchBase skin={SKIN_RD} {...props} />;
}

function TrackSearchEmptyBase({
  skin,
  query,
  onClear,
}: {
  skin: SearchEmptySkin;
  query: string;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={skin.box}>
      {skin === EMPTY_SKIN_RD ? (
        <RdIcon name="search" size={32} className={skin.icon} />
      ) : (
        <Search2Line size={32} className={skin.icon} />
      )}
      <p className={skin.text}>
        {t("track_search.no_results", { query })}
      </p>
      <button type="button" onClick={onClear} className={skin.action}>
        {t("track_search.clear")}
      </button>
    </div>
  );
}

export const TrackSearchEmpty = memo(function TrackSearchEmpty({
  query,
  onClear,
}: {
  query: string;
  onClear: () => void;
}) {
  return (
    <TrackSearchEmptyBase
      skin={EMPTY_SKIN_DEFAULT}
      query={query}
      onClear={onClear}
    />
  );
});

/** Redesign skin of the "no tracks match" empty state. */
export const RdTrackSearchEmpty = memo(function RdTrackSearchEmpty({
  query,
  onClear,
}: {
  query: string;
  onClear: () => void;
}) {
  return (
    <TrackSearchEmptyBase skin={EMPTY_SKIN_RD} query={query} onClear={onClear} />
  );
});
