// Tailwind class strings for text and controls that react to a hovered row.

/**
 * Quiet text inside a `group` row (nav icons, shortcut keys, slider values,
 * theme names): stays tertiary until the row is hovered, then steps up to
 * secondary so the active row reads brighter.
 */
export const GROUP_HOVER_MUTED_CLASS =
  "text-text-tertiary group-hover:text-text-secondary";

/**
 * Idle colour of a tappable tab, link or icon button: secondary, brightening
 * to primary while hovered.
 */
export const INTERACTIVE_TEXT_CLASS =
  "text-text-secondary hover:text-text-primary";

/**
 * Quiet idle tone of a secondary link or clear button: tertiary, brightening
 * to primary on hover.
 */
export const QUIET_INTERACTIVE_TEXT_CLASS =
  "text-text-tertiary hover:text-text-primary";

/**
 * Pulsing placeholder laid over an image frame (avatar, module cover) while
 * the bitmap is loading; ignores the pointer so it never blocks clicks.
 */
export const IMAGE_LOADING_PULSE_CLASS =
  "pointer-events-none absolute inset-0 animate-pulse bg-fill-hover";
