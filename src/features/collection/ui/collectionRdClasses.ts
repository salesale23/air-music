import { PAGE_SCROLL_PLAIN_CLASS } from "@/shared/ui";

/**
 * Shared class strings for the redesigned Album / Playlist detail screen
 * (mockup: air_album_detail). Everything speaks the rd design tokens in
 * globals.css so the hero, toolbar, track panel and skeleton stay in step.
 */

/** Page root: the page scrolls inside itself, like Home and Library. */
export const COL_PAGE_CLASS = `${PAGE_SCROLL_PLAIN_CLASS} relative isolate overflow-x-hidden font-rd-display text-rd-on-surface`;

/** Soft purple wash behind the hero. */
export const COL_WASH_CLASS =
  "rd-wash pointer-events-none absolute inset-x-0 top-0 z-0 h-[560px]";

/** Centred content column (matches Home / Library). */
export const COL_COLUMN_CLASS =
  "relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-gutter-lg px-4 pb-40 pt-gutter-md sm:px-6 lg:px-8";

/** History buttons on the left, catalogue eyebrow on the right. */
export const COL_TOP_ROW_CLASS =
  "flex items-center justify-between gap-gutter-md";
export const COL_EYEBROW_CLASS =
  "truncate font-rd-mono text-rd-mono-sm uppercase tracking-widest text-rd-on-surface-variant tabular-nums";

/** Hero: cover beside the kind eyebrow, title and meta line. */
export const COL_HERO_CLASS =
  "flex flex-col gap-gutter-lg border-b border-rd-outline-variant pb-gutter-lg pt-gutter-xs sm:flex-row sm:items-end";
export const COL_COVER_FRAME_CLASS =
  "relative h-40 w-40 shrink-0 overflow-hidden rounded-rd-lg border border-rd-outline-variant bg-rd-surface-container sm:h-44 sm:w-44";
export const COL_COVER_IMG_CLASS = "object-cover object-center";
export const COL_HERO_TEXT_CLASS = "flex min-w-0 flex-col gap-gutter-sm";
export const COL_KIND_ROW_CLASS =
  "flex items-center gap-gutter-sm font-rd-mono text-rd-mono-sm uppercase tracking-widest text-rd-accent";
export const COL_KIND_DOT_CLASS = "h-2 w-2 shrink-0 rounded-full bg-rd-accent";
export const COL_TITLE_CLASS =
  "m-0 line-clamp-2 break-words font-rd-display font-bold rd-wide text-[40px] leading-none text-rd-on-surface [text-wrap:balance] sm:text-rd-display-lg sm:leading-none";
export const COL_META_ROW_CLASS =
  "flex flex-wrap items-center gap-x-gutter-sm gap-y-gutter-xs text-rd-on-surface-variant";
export const COL_META_DOT_CLASS = "select-none text-rd-on-surface-variant";
export const COL_META_FACT_CLASS =
  "font-rd-mono text-rd-mono-sm uppercase tabular-nums whitespace-nowrap";
export const COL_META_NAME_CLASS =
  "m-0 flex min-w-0 items-center font-rd-display text-rd-title-md text-rd-on-surface";
export const COL_CREDIT_LINK_CLASS =
  "text-rd-on-surface no-underline transition-colors hover:text-rd-accent";
export const COL_TAGS_ROW_CLASS = "mt-gutter-xs";

/** Action toolbar under the hero. */
export const COL_TOOLBAR_CLASS =
  "flex flex-wrap items-center justify-between gap-gutter-md";
export const COL_ACTIONS_CLASS = "flex items-center gap-gutter-sm";
export const COL_TOOLBAR_END_CLASS = "flex flex-wrap items-center gap-gutter-sm";
export const COL_PLAY_BTN_CLASS =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-gutter-sm rounded-full border-0 bg-rd-primary px-gutter-lg font-rd-display text-rd-label-lg text-rd-on-primary transition-[opacity,transform] duration-200 hover:opacity-90 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent disabled:pointer-events-none disabled:cursor-default disabled:opacity-40";
export const COL_ICON_BTN_CLASS =
  "inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rd-outline-variant bg-rd-surface-container text-rd-on-surface transition-[background-color,transform] duration-150 hover:bg-rd-surface-high active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent disabled:pointer-events-none disabled:cursor-default disabled:opacity-40";
export const COL_GHOST_PILL_CLASS =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-gutter-xs rounded-full border border-rd-outline-variant bg-rd-surface-container px-gutter-md font-rd-display text-rd-label-lg text-rd-on-surface transition-[background-color,transform] duration-150 hover:bg-rd-surface-high active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent disabled:pointer-events-none disabled:cursor-default disabled:opacity-40";

/** Track panel: rounded surface-low card that hugs its rows. */
export const COL_PANEL_CLASS =
  "rounded-rd-xl border border-rd-outline-variant bg-rd-surface-low p-gutter-sm";
export const COL_LIST_CLASS =
  "flex flex-col divide-y divide-rd-outline-variant/40";

/** Loading shimmer blocks. */
export const COL_SHIMMER_CLASS = "animate-pulse rounded-rd-sm bg-rd-surface-high";
