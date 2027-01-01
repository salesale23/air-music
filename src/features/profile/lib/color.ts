/** hue 0-360, saturation and value 0-1 */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

const HEX_INPUT = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#abc", "abc", "#aabbcc" → "#aabbcc"; anything else → null */
export function normalizeHex(input: string): string | null {
  const found = HEX_INPUT.exec(input.trim());
  if (!found) return null;
  const digits = found[1].toLowerCase();
  if (digits.length === 6) return `#${digits}`;
  const doubled = digits
    .split("")
    .map((digit) => digit + digit)
    .join("");
  return `#${doubled}`;
}

export function hexToHsv(hex: string): Hsv {
  const source = normalizeHex(hex) ?? "#000000";
  const [r, g, b] = [1, 3, 5].map(
    (start) => parseInt(source.slice(start, start + 2), 16) / 255,
  );
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);

  let h = 0;
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  return { h, s: max > 0 ? delta / max : 0, v: max };
}

function toHexByte(unit: number): string {
  return Math.round(unit * 255)
    .toString(16)
    .padStart(2, "0");
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (sector: number) => {
    const k = (sector + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  // red sits five sectors back, green three, blue one
  return `#${[5, 3, 1].map((sector) => toHexByte(channel(sector))).join("")}`;
}
