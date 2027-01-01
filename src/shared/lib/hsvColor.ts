export interface Hsv {
  h: number;
  s: number;
  v: number;
}

const HEX6 = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX6.test(value);
}

function hexChannels(hex: string): [number, number, number] {
  const packed = Number.parseInt(hex.slice(1), 16);
  return [(packed >> 16) & 255, (packed >> 8) & 255, packed & 255];
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const hue = ((h % 360) + 360) % 360;
  const channel = (n: number): string => {
    const k = (n + hue / 60) % 6;
    const intensity = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(intensity * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`.toUpperCase();
}

export function hexToHsv(hex: string): Hsv {
  const [r8, g8, b8] = hexChannels(hex).map((c) => c / 255);
  const max = Math.max(r8, g8, b8);
  const delta = max - Math.min(r8, g8, b8);
  let h = 0;
  if (delta > 0) {
    if (max === r8) h = ((g8 - b8) / delta) % 6;
    else if (max === g8) h = (b8 - r8) / delta + 2;
    else h = (r8 - g8) / delta + 4;
    h = (h * 60 + 360) % 360;
  }
  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

function linearized(channel8: number): number {
  const c = channel8 / 255;
  return c <= 0.04045 ? c / 12.92 : c ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexChannels(hex).map(linearized);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}