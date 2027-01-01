// Tailwind class strings for the floating tooltip arrow.

/**
 * Surface colour of the tooltip arrow. While a cover glow is active behind it
 * ([[data-cover-glow=on]_&]) it switches to a translucent tint so the arrow
 * stays visible over the glowing cover instead of blending into it.
 */
export const TOOLTIP_ARROW_FILL_CLASS =
  "fill-bg-elevated [[data-cover-glow=on]_&]:fill-white/60 dark:[[data-cover-glow=on]_&]:fill-black/45";

/** Hairline stroke around the tooltip arrow; hidden while the cover glow is on. */
export const TOOLTIP_ARROW_STROKE_CLASS =
  "stroke-border-primary [[data-cover-glow=on]_&]:stroke-transparent";
