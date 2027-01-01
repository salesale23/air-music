const DEEP_LIGHTNESS = 0.62;
const BRIGHT_LIGHTNESS = 0.76;
const LIGHT_MIN_CHROMA = 0.16;
const DARK_INK = "#10140d";
const BRIGHT_HUE_START = 85;
const BRIGHT_HUE_END = 185;

interface OklchPolar {
  chroma: number;
  hue: number;
}

type Rgb = readonly [number, number, number];

/** sRGB 0–255 channel to linear light */
function channelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** linear light back to an sRGB 0–255 channel, clamped to the displayable range */
function linearToChannel(channel: number): number {
  const c = Math.min(1, Math.max(0, channel));
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(v * 255);
}

/** chroma and hue angle of a #rrggbb colour in OKLCH, with lightness dropped */
function hexToOklchPolar(hex: string): OklchPolar {
  const packed = parseInt(hex.slice(1), 16);
  const r = channelToLinear((packed >> 16) & 255);
  const g = channelToLinear((packed >> 8) & 255);
  const b = channelToLinear(packed & 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const alongA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const alongB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    chroma: Math.hypot(alongA, alongB),
    hue: Math.atan2(alongB, alongA),
  };
}

/** linear-light RGB for an OKLCH colour, before gamut checks */
function oklchToLinearRgb(lightness: number, chroma: number, hue: number): Rgb {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function inGamut(rgb: readonly number[]): boolean {
  return rgb.every((v) => v >= -0.0005 && v <= 1.0005);
}

/** green through cyan hues are light enough to need dark ink on top */
function isBrightHue(hue: number): boolean {
  const degrees = ((hue * 180) / Math.PI + 360) % 360;
  return degrees >= BRIGHT_HUE_START && degrees <= BRIGHT_HUE_END;
}

/** turns an accent hex into the deep tone used for buttons and the matching ink colour */
export function deepTone(hex: string): { color: string; ink: string } {
  const { chroma: sourceChroma, hue } = hexToOklchPolar(hex);
  const bright = isBrightHue(hue);
  const lightness = bright ? BRIGHT_LIGHTNESS : DEEP_LIGHTNESS;
  let chroma = Math.max(sourceChroma, LIGHT_MIN_CHROMA);
  let rgb = oklchToLinearRgb(lightness, chroma, hue);
  while (!inGamut(rgb) && chroma > 0.01) {
    chroma -= 0.004;
    rgb = oklchToLinearRgb(lightness, chroma, hue);
  }
  const channels = rgb.map(linearToChannel).join(", ");
  return {
    color: `rgb(${channels})`,
    ink: bright ? DARK_INK : "#ffffff",
  };
}

export { DARK_INK };
