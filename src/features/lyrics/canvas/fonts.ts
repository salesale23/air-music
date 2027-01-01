import type { LyricsTypography } from "./types";

// Default canvas lyric stack, CSS custom property and weight tokens.
const DEFAULT_FAMILY = '"Inter", system-ui, sans-serif';
const FAMILY_PROPERTY = "--font-montserrat-family";
const FALLBACK_SUFFIX = `, system-ui, sans-serif`;
const BACKGROUND_WEIGHT = 500;
const LINE_WEIGHT = 700;
// Sizes sit ~18% above the first-pass rd scale (28/34 active, 22/28 idle) so
// the current line reads clearly from size and brightness alone.
const IDLE_SIZE = 26;
const IDLE_LINE_HEIGHT = 33;
const ACTIVE_SIZE = 33;
const ACTIVE_LINE_HEIGHT = 40;
const LINE_PADDING_Y = 8;

/** the line being sung: 33/40 bold */
export const LYRICS_TYPOGRAPHY: LyricsTypography = {
  family: DEFAULT_FAMILY,
  size: ACTIVE_SIZE,
  weight: LINE_WEIGHT,
  lineHeight: ACTIVE_LINE_HEIGHT,
  paddingY: LINE_PADDING_Y,
  paddingX: 0,
};

/**
 * the resting line size: resting lines are the active layout scaled by
 * idle.size / active.size, so this only carries the ratio (26/33)
 */
export function idleTypography(active: LyricsTypography): LyricsTypography {
  return {
    ...active,
    size: IDLE_SIZE,
    lineHeight: IDLE_LINE_HEIGHT,
    weight: LINE_WEIGHT,
  };
}

export const BACKGROUND_SCALE = 0.75;
export const SUBTITLE_SCALE = 0.8;
export const SUBTITLE_GAP = 6;

export function mainFont(type: LyricsTypography): string {
  const { weight, size, family } = type;
  return `${weight} ${size}px ${family}`;
}

export function backgroundFont(type: LyricsTypography): string {
  const { size, family } = type;
  return `${BACKGROUND_WEIGHT} ${size * BACKGROUND_SCALE}px ${family}`;
}

export function subtitleFont(type: LyricsTypography): string {
  const { weight, size, family } = type;
  return `${weight} ${size * SUBTITLE_SCALE}px ${family}`;
}

export function resolveFamily(element: Element): string {
  const computed = getComputedStyle(element);
  const family = computed.getPropertyValue(FAMILY_PROPERTY).trim();
  if (!family) return LYRICS_TYPOGRAPHY.family;
  return `${family}${FALLBACK_SUFFIX}`;
}

/** loads the faces both the active and the resting line sizes need before measuring */
export async function loadLyricsFonts(
  active: LyricsTypography,
  idle: LyricsTypography,
  text?: string,
): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return;
  const requests: Promise<unknown>[] = [];
  for (const type of [active, idle]) {
    requests.push(document.fonts.load(mainFont(type), text));
    requests.push(document.fonts.load(backgroundFont(type), text));
    requests.push(document.fonts.load(subtitleFont(type), text));
  }
  await Promise.allSettled(requests);
}
