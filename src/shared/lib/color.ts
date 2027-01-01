export interface DominantDarkColor {
  r: number;
  g: number;
  b: number;
  rgb: string;
  rgba: (alpha: number) => string;
}

type RgbTriple = [number, number, number];

/** the first three numbers in a css colour string ("rgb(20, 22, 28)"); missing ones are 0 */
export function parseRgb(value: string): RgbTriple {
  const parts = value.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function clamp255(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const range = max - min;
  const lightness = (max + min) / 2;
  if (range === 0) return [0, 0, lightness];
  const saturation = lightness > 0.5 ? range / (2 - max - min) : range / (max + min);
  let hue: number;
  if (max === rn) hue = (gn - bn) / range + (gn < bn ? 6 : 0);
  else if (max === gn) hue = (bn - rn) / range + 2;
  else hue = (rn - gn) / range + 4;
  return [hue / 6, saturation, lightness];
}

export function hslToRgb(h: number, s: number, l: number): RgbTriple {
  if (s === 0) {
    const grey = clamp255(l * 255);
    return [grey, grey, grey];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number): number => {
    let adjusted = t;
    if (adjusted < 0) adjusted += 1;
    if (adjusted > 1) adjusted -= 1;
    if (adjusted < 1 / 6) return p + (q - p) * 6 * adjusted;
    if (adjusted < 1 / 2) return q;
    if (adjusted < 2 / 3) return p + (q - p) * (2 / 3 - adjusted) * 6;
    return p;
  };
  return [clamp255(channel(h + 1 / 3) * 255), clamp255(channel(h) * 255), clamp255(channel(h - 1 / 3) * 255)];
}

interface SampledPixels {
  data: Uint8ClampedArray;
  size: number;
}

function sampleImage(img: HTMLImageElement, size: number): SampledPixels | null {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  canvas.width = size;
  canvas.height = size;
  ctx.drawImage(img, 0, 0, size, size);
  return { data: ctx.getImageData(0, 0, size, size).data, size };
}

const DEFAULT_DARK = { r: 35, g: 35, b: 42 };

export function extractDarkDominantRgb(img: HTMLImageElement): RgbTriple | null {
  try {
    const sampled = sampleImage(img, 32);
    if (!sampled) return null;
    const { data } = sampled;
    let best = DEFAULT_DARK;
    let bestScore = -1;
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! < 128) continue;
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 15 || lum > 240) continue;
      const score = (Math.max(r, g, b) - Math.min(r, g, b)) * (1 - Math.abs(lum - 128) / 140);
      if (score > bestScore) {
        bestScore = score;
        best = { r, g, b };
      }
      rSum += r;
      gSum += g;
      bSum += b;
      count += 1;
    }
    const chosen = bestScore <= 8 && count > 0
      ? { r: Math.round(rSum / count), g: Math.round(gSum / count), b: Math.round(bSum / count) }
      : best;
    const [h, s] = rgbToHsl(chosen.r, chosen.g, chosen.b);
    const saturation = Math.min(Math.max(s * 1.15, 0.4), 0.85);
    return hslToRgb(h, saturation, 0.17);
  } catch {
    return null;
  }
}

const HUE_BUCKETS = 24;

export function extractBannerRgb(img: HTMLImageElement): RgbTriple | null {
  try {
    const sampled = sampleImage(img, 48);
    if (!sampled) return null;
    const { data } = sampled;
    const weights = Array.from({ length: HUE_BUCKETS }, () => 0);
    const saturationSums = Array.from({ length: HUE_BUCKETS }, () => 0);
    const hueX = Array.from({ length: HUE_BUCKETS }, () => 0);
    const hueY = Array.from({ length: HUE_BUCKETS }, () => 0);
    let total = 0;
    let colored = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! < 128) continue;
      total += 1;
      const [h, s, l] = rgbToHsl(data[i]!, data[i + 1]!, data[i + 2]!);
      if (s < 0.2 || l < 0.1 || l > 0.9) continue;
      colored += 1;
      const w = s * (1 - Math.abs(l - 0.5));
      const bucket = Math.min(HUE_BUCKETS - 1, Math.floor(h * HUE_BUCKETS));
      weights[bucket]! += w;
      saturationSums[bucket]! += s * w;
      hueX[bucket]! += Math.cos(h * 2 * Math.PI) * w;
      hueY[bucket]! += Math.sin(h * 2 * Math.PI) * w;
    }
    if (total === 0) return null;
    if (colored / total < 0.06) return hslToRgb(0, 0, 0.22);

    let bestBucket = 0;
    let bestScore = -1;
    for (let b = 0; b < HUE_BUCKETS; b += 1) {
      const score = weights[b]! + 0.5 * (weights[(b + HUE_BUCKETS - 1) % HUE_BUCKETS]! + weights[(b + 1) % HUE_BUCKETS]!);
      if (score > bestScore) {
        bestScore = score;
        bestBucket = b;
      }
    }

    let x = 0;
    let y = 0;
    let w = 0;
    let s = 0;
    for (const offset of [-1, 0, 1]) {
      const k = (bestBucket + offset + HUE_BUCKETS) % HUE_BUCKETS;
      x += hueX[k]!;
      y += hueY[k]!;
      w += weights[k]!;
      s += saturationSums[k]!;
    }
    let hue = Math.atan2(y, x) / (2 * Math.PI);
    if (hue < 0) hue += 1;
    const averageSaturation = w > 0 ? s / w : 0.5;
    return hslToRgb(hue, Math.min(Math.max(averageSaturation * 1.2, 0.5), 0.8), 0.27);
  } catch {
    return null;
  }
}

export function lightBannerRgb(deep: RgbTriple): RgbTriple {
  const [h, s] = rgbToHsl(deep[0], deep[1], deep[2]);
  return hslToRgb(h, Math.min(s, 0.6) * 0.85, 0.84);
}