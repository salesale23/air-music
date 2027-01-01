/**
 * Shared class strings for the redesigned Library screen. Everything here
 * speaks the rd design tokens (see globals.css) so the grid, list rows,
 * shelf tiles and empty states stay in step with the mockup.
 */

/** Collections grid (2 columns on phones up to 6 on wide windows). */
export const LIB_GRID_CLASS =
  "grid grid-cols-2 gap-gutter-lg pb-gutter-lg sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";

/** List-mode stack. */
export const LIB_LIST_CLASS = "flex flex-col gap-gutter-xs pb-gutter-lg";

/** Zero-size out-of-flow wrapper for a card's context menu so the inline anchor adds no text line. */
export const LIB_MENU_ANCHOR_CLASS =
  "pointer-events-none absolute left-0 top-0 h-0 w-0";

/** Grid card shell: cover on top, title and meta underneath; lifts a little on hover. */
export const LIB_CARD_CLASS =
  "group flex min-w-0 cursor-pointer flex-col gap-gutter-sm rounded-rd-md text-left no-underline outline-none transition-transform duration-300 ease-rd-enter hover:-translate-y-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0";

/** Square cover frame of a grid card; picks up a soft shadow when the card lifts. */
export const LIB_COVER_CLASS =
  "relative aspect-square w-full overflow-hidden rounded-rd-md border border-rd-outline-variant bg-rd-surface-container transition-shadow duration-300 ease-rd-enter group-hover:shadow-[0_20px_38px_-22px_rgba(6,5,13,0.55)]";

/** Cover images zoom slightly when their card is hovered. */
export const LIB_COVER_IMG_HOVER_CLASS =
  "object-cover transition-transform duration-[240ms] ease-rd-enter group-hover:scale-105";

/** Big glyph centered on the gradient shelf tiles (stays light in both themes). */
export const LIB_TILE_ICON_CLASS =
  "pointer-events-none text-[#F4F3FF] transition-transform duration-300 ease-rd-enter group-hover:scale-110";

/** Muted glyph shown when a card has no artwork. */
export const LIB_FALLBACK_ICON_CLASS = "text-rd-on-surface-variant/50";

/** Text column under a cover / beside a row cover. */
export const LIB_TEXT_STACK_CLASS = "flex min-w-0 flex-col";

/** Card title line. */
export const LIB_TITLE_CLASS =
  "truncate font-rd-display text-rd-title-md text-rd-on-surface";

/** Mono meta line (playlist, performer, shelf counts). */
export const LIB_SUBTITLE_MONO_CLASS =
  "m-0 flex min-w-0 items-center gap-gutter-xs font-rd-mono text-rd-mono-sm uppercase tracking-wider tabular-nums text-rd-on-surface-variant";

/** Display meta line (album and release details). */
export const LIB_SUBTITLE_BODY_CLASS =
  "m-0 flex min-w-0 items-center gap-gutter-xs font-rd-display text-rd-body-md text-rd-on-surface-variant";

/** Loading shimmer for counts and meta lines. */
export const LIB_SHIMMER_CLASS =
  "block h-3 w-16 animate-pulse rounded-rd-sm bg-rd-surface-high";

/** List-mode row shell (opens on click, highlights on hover). */
export const LIB_ROW_CLASS =
  "flex w-full cursor-pointer select-none items-center justify-between gap-gutter-md rounded-rd-md px-gutter-sm py-2 outline-none transition-colors duration-150 hover:bg-rd-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

/** Leading cover + text group inside a list row. */
export const LIB_ROW_MAIN_CLASS = "flex min-w-0 items-center gap-gutter-md";

/** 48px cover (or gradient tile) at the start of a list row. */
export const LIB_ROW_COVER_CLASS =
  "relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-rd border border-rd-outline-variant bg-rd-surface-container";

/** Trailing count + menu cluster of a list row. */
export const LIB_ROW_META_CLASS = "flex shrink-0 items-center gap-gutter-sm";

/** Track count shown at the end of a list row. */
export const LIB_ROW_COUNT_CLASS =
  "hidden font-rd-mono text-rd-mono-sm uppercase tabular-nums text-rd-on-surface-variant sm:inline";

/** Round "more" button of a list row. */
export const LIB_ROW_MORE_BTN_CLASS =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-rd-on-surface-variant transition-colors duration-150 hover:bg-rd-surface-high hover:text-rd-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

/** Empty / no-results box. */
export const LIB_EMPTY_PAGE_CLASS =
  "flex min-h-[320px] flex-col items-center justify-center gap-gutter-md px-gutter-md text-center";

/** Heading of an empty / no-results box. */
export const LIB_EMPTY_HEADING_CLASS =
  "m-0 font-rd-display text-rd-headline-md text-rd-on-surface";

/** Supporting copy of an empty / no-results box. */
export const LIB_EMPTY_COPY_CLASS =
  "m-0 max-w-[360px] font-rd-display text-rd-body-md leading-relaxed text-rd-on-surface-variant";

/** Filled pill button (primary action). */
export const LIB_PRIMARY_BTN_CLASS =
  "inline-flex cursor-pointer items-center justify-center gap-gutter-xs rounded-full border-0 bg-rd-primary px-gutter-md py-gutter-xs font-rd-display text-rd-label-lg text-rd-on-primary transition-[opacity,transform] duration-200 hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

/** Outlined pill button (secondary action). */
export const LIB_GHOST_BTN_CLASS =
  "inline-flex cursor-pointer items-center justify-center gap-gutter-xs rounded-full border border-rd-outline-variant bg-transparent px-gutter-md py-gutter-xs font-rd-display text-rd-label-lg text-rd-on-surface transition-colors duration-200 hover:bg-rd-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

/** Accent pill tag (active genre name in empty states). */
export const LIB_ACCENT_TAG_CLASS =
  "mb-gutter-xs inline-flex items-center gap-gutter-xs rounded-full bg-rd-secondary-container px-gutter-sm py-gutter-xs font-rd-mono text-rd-mono-sm uppercase tracking-wider text-rd-on-secondary-container";
