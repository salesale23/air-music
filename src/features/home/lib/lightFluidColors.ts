import { parseRgb, rgbToHsl, hslToRgb } from "@/shared/lib/color";

export function withLightness(color: string, lightness: number): string {
  const [h, s] = rgbToHsl(...parseRgb(color));
  const [r, g, b] = hslToRgb(h, Math.min(s, 0.7), lightness);
  return `rgb(${r}, ${g}, ${b})`;
}
