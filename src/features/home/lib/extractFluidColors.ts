import { rgbToHsl, hslToRgb } from "@/shared/lib/color";
import {
  createColorBuckets,
  findBestBucket,
  getMonochromePalette,
  type ColorBucket,
} from "./colorAnalysis";

export interface FluidColors {
  color1: string;
  color2: string;
  logoColor: string;
}

export const DEFAULT_FLUID_COLORS: FluidColors = {
  color1: "rgb(20, 22, 28)",
  color2: "rgb(120, 140, 175)",
  logoColor: "rgb(235, 242, 250)",
};

// sampling and classification thresholds for the fluid backdrop palette
const SAMPLE_SIZE = 48;
const CANVAS_2D = "2d";
const CANVAS_OPTIONS: CanvasRenderingContext2DSettings = {
  willReadFrequently: true,
};
const BUCKET_COUNT = 12;
const LAST_BUCKET = BUCKET_COUNT - 1;
const MIN_ALPHA = 128;
const DARK_MAX_LUMA = 0.25;
const BRIGHT_MIN_LUMA = 0.65;
const MIN_COLOR_SATURATION = 0.16;
const MIN_COLOR_LUMA = 0.12;
const MAX_COLOR_LUMA = 0.88;
const MIN_COLORFUL_RATIO = 0.05;
const BRIGHT_SATURATION_SCALE = 1.15;
const BRIGHT_SATURATION_CAP = 0.95;
const BRIGHT_LIGHTNESS = 0.52;
const LOGO_SATURATION_SCALE = 0.7;
const LOGO_SATURATION_CAP = 0.45;
const LOGO_LIGHTNESS = 0.88;
const SECONDARY_BUCKET_DISTANCE = 0.2;
const SECONDARY_SATURATION_SCALE = 0.85;
const SECONDARY_SATURATION_FLOOR = 0.35;
const DARK_SATURATION_SCALE = 0.9;
const DARK_SATURATION_FLOOR = 0.35;
const DARK_LIGHTNESS = 0.24;

interface PixelStats {
  total: number;
  colored: number;
  buckets: ColorBucket[];
  darkSum: number[];
  darkCount: number;
  brightSum: number[];
  brightCount: number;
}

function rgbString([red, green, blue]: readonly number[]): string {
  return `rgb(${red}, ${green}, ${blue})`;
}

function samplePixels(source: HTMLImageElement): Uint8ClampedArray | null {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext(CANVAS_2D, CANVAS_OPTIONS);
  if (!context) return null;

  canvas.width = SAMPLE_SIZE;
  canvas.height = SAMPLE_SIZE;
  context.drawImage(source, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  return context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
}

function collectStats(pixels: Uint8ClampedArray): PixelStats {
  const buckets = createColorBuckets(BUCKET_COUNT);
  const stats: PixelStats = {
    total: 0,
    colored: 0,
    buckets,
    darkSum: [0, 0, 0],
    darkCount: 0,
    brightSum: [0, 0, 0],
    brightCount: 0,
  };

  for (let offset = 0; offset < pixels.length; offset += 4) {
    if (pixels[offset + 3]! < MIN_ALPHA) continue;
    const red = pixels[offset]!;
    const green = pixels[offset + 1]!;
    const blue = pixels[offset + 2]!;
    stats.total++;

    const [hue, saturation, lightness] = rgbToHsl(red, green, blue);

    if (lightness < DARK_MAX_LUMA) {
      stats.darkSum[0]! += red;
      stats.darkSum[1]! += green;
      stats.darkSum[2]! += blue;
      stats.darkCount++;
    } else if (lightness > BRIGHT_MIN_LUMA) {
      stats.brightSum[0]! += red;
      stats.brightSum[1]! += green;
      stats.brightSum[2]! += blue;
      stats.brightCount++;
    }

    if (
      saturation >= MIN_COLOR_SATURATION &&
      lightness >= MIN_COLOR_LUMA &&
      lightness <= MAX_COLOR_LUMA
    ) {
      stats.colored++;
      const bucket =
        buckets[Math.min(LAST_BUCKET, Math.floor(hue * BUCKET_COUNT))]!;
      bucket.count++;
      bucket.sSum += saturation;
      bucket.hSum += hue;
    }
  }

  return stats;
}

export function extractColorsFromImage(source: HTMLImageElement): FluidColors {
  try {
    const pixels = samplePixels(source);
    if (!pixels) return DEFAULT_FLUID_COLORS;

    const stats = collectStats(pixels);
    if (stats.total === 0) return DEFAULT_FLUID_COLORS;

    if (stats.colored / stats.total < MIN_COLORFUL_RATIO) {
      return getMonochromePalette(
        stats.darkSum,
        stats.darkCount,
        stats.brightSum,
        stats.brightCount,
      );
    }

    const dominantIndex = findBestBucket(stats.buckets);
    if (dominantIndex === -1) return DEFAULT_FLUID_COLORS;

    const dominant = stats.buckets[dominantIndex]!;
    const dominantHue = dominant.hSum / dominant.count;
    const dominantSat = dominant.sSum / dominant.count;
    const accentRgb = hslToRgb(
      dominantHue,
      Math.min(dominantSat * BRIGHT_SATURATION_SCALE, BRIGHT_SATURATION_CAP),
      BRIGHT_LIGHTNESS,
    );
    const color2 = rgbString(accentRgb);
    const logoRgb = hslToRgb(
      dominantHue,
      Math.min(dominantSat * LOGO_SATURATION_SCALE, LOGO_SATURATION_CAP),
      LOGO_LIGHTNESS,
    );
    const logoColor = rgbString(logoRgb);

    const secondaryIndex = findBestBucket(
      stats.buckets,
      dominantIndex,
      SECONDARY_BUCKET_DISTANCE,
    );
    if (secondaryIndex !== -1) {
      const secondary = stats.buckets[secondaryIndex]!;
      const darkRgb = hslToRgb(
        secondary.hSum / secondary.count,
        Math.max(
          (secondary.sSum / secondary.count) * SECONDARY_SATURATION_SCALE,
          SECONDARY_SATURATION_FLOOR,
        ),
        DARK_LIGHTNESS,
      );
      return {
        color1: rgbString(darkRgb),
        color2,
        logoColor,
      };
    }

    const baseRgb = hslToRgb(
      dominantHue,
      Math.max(dominantSat * DARK_SATURATION_SCALE, DARK_SATURATION_FLOOR),
      DARK_LIGHTNESS,
    );
    return {
      color1: rgbString(baseRgb),
      color2,
      logoColor,
    };
  } catch {
    return DEFAULT_FLUID_COLORS;
  }
}
