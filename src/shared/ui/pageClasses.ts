/**
 * Root wrapper of the full-page views that stack a grid of cross-fading
 * layers (artist, playlist, local files, cached songs, saved likes).
 */
export const PAGE_ROOT_CLASS =
  "relative h-full w-full overflow-hidden bg-transparent";

/**
 * Inner grid of the layered pages: every layer sits in the same cell and
 * cross-fades over the others.
 */
export const PAGE_LAYERS_CLASS =
  "relative z-1 grid grid-cols-1 w-full h-full min-h-0 overflow-hidden";

/** Centered single-message body ("not found", empty likes…). */
export const PAGE_CENTER_CLASS =
  "h-full w-full bg-transparent flex items-center justify-center";

/**
 * Scroll wrapper of the tabbed pages that bring their own header (library,
 * stats): full height, bottom inset only.
 */
export const PAGE_SCROLL_PLAIN_CLASS =
  "h-full w-full overflow-y-auto bg-transparent pb-(--page-inset-bottom)";

/** Scroll column under the banner inside the layered entity pages. */
export const PAGE_LIST_SCROLL_CLASS =
  "relative z-10 flex flex-col h-full w-full min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain box-border pb-(--page-inset-bottom)";

/** Root scroll wrapper of the simple reader views (home feed, help). */
export const PAGE_SCROLL_CLASS =
  "relative h-full w-full overflow-y-auto overflow-x-hidden bg-transparent pt-[10px] pb-(--page-inset-bottom)";
