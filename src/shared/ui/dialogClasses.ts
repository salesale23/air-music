// Tailwind class strings shared by the app's small confirm / account dialogs.

/** Dialog body: the padded column inside a Dialog. */
export const DIALOG_BODY_CLASS = "flex flex-col px-[20px] pb-[20px]";

/** Dialog body with a 14px gap between its stacked sections (bio, artist profile, import likes). */
export const DIALOG_BODY_14_CLASS =
  "flex flex-col gap-[14px] px-[20px] pb-[20px]";

/** Dialog body with a 16px gap between its stacked sections (create / export playlist, update). */
export const DIALOG_BODY_16_CLASS =
  "flex flex-col gap-[16px] px-[20px] pb-[20px]";

/** Top heading of a small dialog. */
export const DIALOG_TITLE_CLASS =
  "m-0 text-[17px] font-[600] leading-[1.25] tracking-[-0.01em] text-text-primary";

/** First paragraph under a dialog heading. */
export const DIALOG_INTRO_CLASS =
  "m-0 mt-[6px] text-[13px] leading-[1.45] text-text-tertiary";

/** Description paragraph under a dialog title (dialog header / issue modal). */
export const DIALOG_DESCRIPTION_CLASS =
  "m-0 text-body leading-[1.45] text-text-tertiary";

/** Filled, borderless text input inside a small dialog (playlist title / link, likes name). */
export const DIALOG_INPUT_CLASS =
  "!rounded-item !border-transparent !bg-fill";

/** Reserved error line above the footer. */
export const DIALOG_ERROR_CLASS =
  "m-0 min-h-[18px] pt-[10px] text-caption leading-[18px] text-[#ff3b30] dark:text-[#ff453a]";

/** Footer buttons share the row evenly. */
export const DIALOG_BUTTON_CLASS = "!min-w-0 !flex-auto !px-[10px]";

/** Backdrop behind the flat light dialogs (bio, friends, artist, pickers). */
export const FLAT_BACKDROP_CLASS = "bg-black/40 !backdrop-blur-none";

/** Flat light panel surface used with FLAT_BACKDROP_CLASS; callers add their own padding/layout. */
export const FLAT_PANEL_CLASS =
  "!bg-[#f5f5f7] dark:!bg-[#161618] !backdrop-blur-none !backdrop-saturate-100";

/** Primary footer button (inverts to light on dark surfaces). */
export const DIALOG_PRIMARY_BUTTON_CLASS = `${DIALOG_BUTTON_CLASS} dark:!bg-white dark:!text-black dark:hover:!bg-white/90`;
