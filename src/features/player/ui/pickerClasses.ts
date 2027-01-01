/**
 * Root wrapper of the player pickers (sleep timer, speed & pitch, equalizer):
 * a column of controls that keeps its own clicks.
 */
export const PLAYER_PICKER_ROOT_CLASS =
  "flex flex-col gap-[14px] text-text-primary select-none";

/** Compact preset chip used by the sleep timer and equalizer pickers. */
export const PICKER_CHIP_CLASS =
  "relative flex h-[26px] min-w-0 items-center justify-center rounded-[6px] border-0 px-[6px] text-[11px] font-[600] transition-colors";

/** Small explanatory text under a picker control (option hint, empty custom presets notice). */
export const PICKER_HINT_CLASS =
  "text-[11px] leading-[1.35] text-text-tertiary";

/** Resting tint of a preset chip. */
export const PICKER_CHIP_IDLE_CLASS =
  "bg-black/[0.06] text-text-secondary hover:text-text-primary dark:bg-white/[0.06]";
