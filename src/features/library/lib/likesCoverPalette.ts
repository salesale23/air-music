import likesCoverSvg from "@/assets/likes-cover.svg?raw";
import cachedCoverSvg from "@/assets/cached-songs-cover.svg?raw";
import localFilesCoverSvg from "@/assets/local-files-cover.svg?raw";
import { parseRgb, rgbToHsl, hslToRgb } from "@/shared/lib/color";
import type { FluidColors } from "@/features/home/lib/extractFluidColors";
import { DARK_TONE, vividness, type ImageTone } from "@/shared/lib/imageTone";

export {
  DARK_TONE,
  measureImageTone,
  toneFromPixels,
  vividness,
  type ImageTone,
} from "@/shared/lib/imageTone";

const STOP_INNER = "#111224";
const STOP_OUTER = "#433277";
const GLOW_BOTTOM = "#4D71FF";
const GLOW_TOP = "#7A4DFF";
const GLOW_LEFT = "#534DFF";
const SHADE = 'fill="black" fill-opacity="0.2"';

/** a pair of stock colour and the tint that takes its place */
type Tint = [stock: string, tinted: string];

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function mix(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function toHex(h: number, s: number, l: number): string {
  const hue = ((h % 1) + 1) % 1;
  const channels = hslToRgb(hue, clamp01(s), clamp01(l));
  const hex = channels.map((c) => c.toString(16).padStart(2, "0")).join("");
  return `#${hex}`;
}

/** applies every tint in turn to a copy of the artwork */
function applyTints(svg: string, tints: Tint[]): string {
  let result = svg;
  for (const [stock, tinted] of tints)
    result = result.replaceAll(stock, tinted);
  return result;
}

export function buildLikesCoverSvg(
  colors: FluidColors,
  tone: ImageTone = DARK_TONE,
): string {
  return tintLikesCoverSvg(colors, vividness(tone));
}

function tintLikesCoverSvg({ color1, color2 }: FluidColors, t: number): string {
  const [hue1, sat1] = rgbToHsl(...parseRgb(color1));
  const [hue2, sat2] = rgbToHsl(...parseRgb(color2));
  const shade = mix(0.45, 0.12, t).toFixed(2);
  const tints: Tint[] = [
    [STOP_INNER, toHex(hue2, sat2 * mix(0.4, 0.85, t), mix(0.03, 0.2, t))],
    [STOP_OUTER, toHex(hue2, sat2 * mix(0.6, 0.95, t), mix(0.16, 0.42, t))],
    [GLOW_BOTTOM, toHex(hue2, sat2 * mix(0.8, 1, t), mix(0.42, 0.58, t))],
    [GLOW_TOP, toHex(hue2 + 0.06, sat2 * mix(0.8, 1, t), mix(0.4, 0.62, t))],
    [GLOW_LEFT, toHex(hue1, Math.max(sat1, 0.4), mix(0.36, 0.5, t))],
  ];
  const shaded = likesCoverSvg.replace(
    SHADE,
    `fill="black" fill-opacity="${shade}"`,
  );
  return applyTints(shaded, tints);
}

const STOCK_COLORS: FluidColors = {
  color1: "rgb(83, 77, 255)",
  color2: "rgb(122, 77, 255)",
  logoColor: "rgb(255, 255, 255)",
};
const HEART = 'fill="white" fill-opacity="0.7"';
const LIGHT_SHADE = 'fill="white" fill-opacity="0.15"';
const LIGHT_HEART = 'fill="white" fill-opacity="0.92"';

export function buildLightLikesCoverSvg({
  color1,
  color2,
}: FluidColors = STOCK_COLORS): string {
  const [hue1, sat1] = rgbToHsl(...parseRgb(color1));
  const [hue2, sat2] = rgbToHsl(...parseRgb(color2));
  const tints: Tint[] = [
    [STOP_INNER, toHex(hue1, sat1 * 0.55, 0.84)],
    [STOP_OUTER, toHex(hue2, sat2 * 0.6, 0.7)],
    [GLOW_BOTTOM, toHex(hue2, sat2 * 0.9, 0.62)],
    [GLOW_TOP, toHex(hue2 + 0.06, sat2 * 0.9, 0.66)],
    [GLOW_LEFT, toHex(hue1, Math.max(sat1, 0.5), 0.6)],
  ];
  const lightened = likesCoverSvg
    .replace(SHADE, LIGHT_SHADE)
    .replace(HEART, LIGHT_HEART);
  return applyTints(lightened, tints);
}

const STOCK_PALETTE = [
  STOP_INNER,
  STOP_OUTER,
  GLOW_BOTTOM,
  GLOW_TOP,
  GLOW_LEFT,
];
const FULL_COLOUR_SATURATION = 0.45;

function hexToRgb(value: string): [number, number, number] {
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const STOCK_REFERENCE_HUE = rgbToHsl(...hexToRgb(GLOW_LEFT))[0];

export function buildAccentBackdropSvg({ color2 }: FluidColors): string {
  const [accentHue, accentSaturation] = rgbToHsl(...parseRgb(color2));
  const hueShift = accentHue - STOCK_REFERENCE_HUE;
  const saturationScale = Math.min(
    1,
    accentSaturation / FULL_COLOUR_SATURATION,
  );
  const tints: Tint[] = STOCK_PALETTE.map((stock) => {
    const [h, sat, l] = rgbToHsl(...hexToRgb(stock));
    return [stock, toHex(h + hueShift, sat * saturationScale, l)];
  });
  return applyTints(likesCoverSvg, tints);
}

export function buildLightCachedCoverSvg(): string {
  const lightened = cachedCoverSvg
    .replace(SHADE, LIGHT_SHADE)
    .replaceAll(
      'stroke="white" stroke-opacity="0.7"',
      'stroke="white" stroke-opacity="0.92"',
    );
  return applyTints(lightened, [
    ["#1E110A", "#FFE4D1"],
    ["#94441A", "#FFA770"],
    ["#FF7A33", "#FF8642"],
    ["#FFA640", "#FFB35C"],
    ["#FF5A2E", "#FF6E47"],
  ]);
}

export function buildLightLocalFilesCoverSvg(): string {
  const lightened = localFilesCoverSvg
    .replace(SHADE, LIGHT_SHADE)
    .replace(HEART, LIGHT_HEART);
  return applyTints(lightened, [
    ["#0E1C1F", "#D6F3EE"],
    ["#1F5C5A", "#7DD4C8"],
    ["#2EC4B6", "#35CFC0"],
    ["#3DDC97", "#4FE3A4"],
    ["#2E8BC4", "#4AA8E0"],
  ]);
}

export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
