import type { LyricsPalette } from "./types";

/** dark fullscreen colours, used when the rd tokens cannot be read from the page */
export const DARK_LYRICS_PALETTE: LyricsPalette = {
  active: "244, 243, 255",
  idle: "184, 179, 216",
  accent: "184, 115, 255",
};

const ON_SURFACE = "--rd-on-surface";
const ON_SURFACE_VARIANT = "--rd-on-surface-variant";
const ACCENT = "--rd-accent";
const HEX_LONG = 6;
const HEX_SHORT = 3;
const HEX_PAIR = 2;
const MAX_CHANNEL = 255;

/** `rgba()` string for an "r, g, b" channel triple and an alpha between 0 and 1 */
export function rgba(channels: string, alpha: number): string {
  const clamped = alpha <= 0 ? 0 : alpha >= 1 ? 1 : alpha;
  return `rgba(${channels}, ${clamped.toFixed(3)})`;
}

function hexChannels(hex: string): string | null {
  const raw = hex.slice(1);
  const full =
    raw.length === HEX_SHORT
      ? raw
          .split("")
          .map((digit) => digit + digit)
          .join("")
      : raw;
  if (full.length !== HEX_LONG || !/^[0-9a-f]+$/i.test(full)) return null;
  const channel = (at: number) =>
    parseInt(full.slice(at, at + HEX_PAIR), 16);
  return `${channel(0)}, ${channel(2)}, ${channel(4)}`;
}

function cssChannels(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("#")) return hexChannels(trimmed);
  const parts = trimmed.match(/rgba?\(([^)]+)\)/i)?.[1];
  if (!parts) return null;
  const channels = parts
    .split(/[,\s/]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map(Number);
  if (channels.length < 3 || channels.some((part) => Number.isNaN(part))) {
    return null;
  }
  return channels
    .map((part) => Math.max(0, Math.min(MAX_CHANNEL, Math.round(part))))
    .join(", ");
}

/** reads the rd colour tokens from the surrounding theme, falling back to the dark palette */
export function resolvePalette(element: Element): LyricsPalette {
  if (typeof getComputedStyle !== "function") return DARK_LYRICS_PALETTE;
  const style = getComputedStyle(element);
  const pick = (property: string, fallback: string) =>
    cssChannels(style.getPropertyValue(property)) ?? fallback;
  return {
    active: pick(ON_SURFACE, DARK_LYRICS_PALETTE.active),
    idle: pick(ON_SURFACE_VARIANT, DARK_LYRICS_PALETTE.idle),
    accent: pick(ACCENT, DARK_LYRICS_PALETTE.accent),
  };
}
