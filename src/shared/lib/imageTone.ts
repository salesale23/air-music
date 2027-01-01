import { rgbToHsl } from "./color";
import { clamp01 } from "./utils";

export interface ImageTone {
  luminance: number;
  colorfulness: number;
  hue?: number;
}

export const DARK_TONE: ImageTone = { luminance: 0, colorfulness: 0 };

interface ToneAccumulator {
  luminance: number;
  saturation: number;
  pixels: number;
  saturatedPixels: number;
  hueX: number;
  hueY: number;
}

function newAccumulator(): ToneAccumulator {
  return { luminance: 0, saturation: 0, pixels: 0, saturatedPixels: 0, hueX: 0, hueY: 0 };
}

export function toneFromPixels(data: ArrayLike<number>): ImageTone {
  const acc = newAccumulator();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    acc.pixels += 1;
    acc.luminance += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const [h, s, l] = rgbToHsl(r, g, b);
    if (l <= 0.1 || l >= 0.9) continue;
    acc.saturation += s;
    acc.saturatedPixels += 1;
    acc.hueX += Math.cos(h * Math.PI * 2) * s;
    acc.hueY += Math.sin(h * Math.PI * 2) * s;
  }
  if (acc.pixels === 0) return DARK_TONE;
  const huePresent = Math.abs(acc.hueX) + Math.abs(acc.hueY) > 1e-6;
  return {
    luminance: acc.luminance / acc.pixels,
    colorfulness: acc.saturatedPixels > 0 ? (acc.saturation / acc.saturatedPixels) * (acc.saturatedPixels / acc.pixels) : 0,
    hue: huePresent ? (Math.atan2(acc.hueY, acc.hueX) / (Math.PI * 2) + 1) % 1 : undefined,
  };
}

export function measureImageTone(img: HTMLImageElement): ImageTone {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return DARK_TONE;
    ctx.drawImage(img, 0, 0, 32, 32);
    return toneFromPixels(ctx.getImageData(0, 0, 32, 32).data);
  } catch {
    return DARK_TONE;
  }
}

export function vividness({ luminance, colorfulness }: ImageTone): number {
  const brightness = clamp01((luminance - 0.18) / 0.3);
  const color = clamp01(colorfulness / 0.4);
  return brightness * (0.35 + 0.65 * color);
}