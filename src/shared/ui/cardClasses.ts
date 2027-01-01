/**
 * One-line title of a card or compact row: track, playlist, album and artist
 * names under or beside a cover.
 */
export const CARD_TITLE_CLASS =
  "truncate text-label font-[500] text-text-primary";

/**
 * Muted one-line caption under a title (artist names, subtitle, image hint)
 * in cards, rows and dialogs.
 */
export const CARD_SUBTITLE_CLASS =
  "truncate text-caption text-text-tertiary";

/**
 * Emphasised one-line name in list rows, picker options and account cards:
 * the primary label (display name, handle, playlist title) above a subtitle.
 */
export const ROW_TITLE_CLASS =
  "truncate text-label font-[600] text-text-primary";

/**
 * Leading, flexible content area of a horizontal row (cover / glyph plus the
 * text column): library rows, skeleton rows and importing playlists.
 */
export const ROW_MAIN_CLASS =
  "flex items-center gap-[16px] min-w-0 flex-1";

/**
 * Trailing metadata cluster at the right end of a horizontal row card
 * (library item row, song card): track count, release year, duration, actions.
 */
export const CARD_META_GROUP_CLASS =
  "flex items-center shrink-0 ml-[16px] gap-[16px]";

/**
 * Headline number in a metric block (storage used, imported track count):
 * large, tabular figures with tight tracking.
 */
export const METRIC_VALUE_CLASS =
  "text-[28px] font-[600] leading-none tracking-[-0.02em] tabular-nums text-text-primary";
