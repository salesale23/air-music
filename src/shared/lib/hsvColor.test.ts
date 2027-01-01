import { it, expect, describe } from "vitest";
import * as hsv from "./hsvColor";

const {
  hexToHsv: toHsv,
  hsvToHex: toHex,
  isHexColor: isHex,
  relativeLuminance: lum,
} = hsv;

const UPPER = "#FAFF6E";
const LOWER = "#faff6e";
const BARE = "FAFF6E";
const SHORT = "#fff";
const WORD = "mono";
const RED = "#FF0000";
const GREEN = "#00FF00";
const BLUE = "#0000FF";
const WHITE = "#FFFFFF";
const BLACK = "#000000";
const GREY = "#808080";
const BLUE_ALT = "#508BFF";
const VIOLET = "#8D76FF";
const PALE = "#DCF4CA";

const SUITE = "color";
const T_HEX = "recognises a six digit hex color only";
const T_CONVERT = "converts the primaries and greys between hsv and hex";
const T_ROUND = "round trips a color through hsv";
const T_LIGHT = "tells light colors from dark ones";

describe(SUITE, () => {
  it(T_HEX, () => {
    expect(isHex(UPPER)).toBe(true);
    expect(isHex(LOWER)).toBe(true);
    expect(isHex(BARE)).toBe(false);
    expect(isHex(SHORT)).toBe(false);
    expect(isHex(WORD)).toBe(false);
    expect(isHex(undefined)).toBe(false);
  });

  it(T_CONVERT, () => {
    expect(toHex({ h: 0, s: 1, v: 1 })).toBe(RED);
    expect(toHex({ h: 120, s: 1, v: 1 })).toBe(GREEN);
    expect(toHex({ h: 240, s: 1, v: 1 })).toBe(BLUE);
    expect(toHex({ h: 0, s: 0, v: 1 })).toBe(WHITE);
    expect(toHex({ h: 200, s: 0.5, v: 0 })).toBe(BLACK);
    expect(toHsv(RED)).toEqual({ h: 0, s: 1, v: 1 });
    expect(toHsv(GREY).s).toBe(0);
  });

  it(T_ROUND, () => {
    const palette = [BLUE_ALT, UPPER, VIOLET, PALE];
    for (const hex of palette) {
      expect(toHex(toHsv(hex))).toBe(hex);
    }
  });

  it(T_LIGHT, () => {
    expect(lum(WHITE)).toBeGreaterThan(0.9);
    expect(lum(BLACK)).toBe(0);
    expect(lum(UPPER)).toBeGreaterThan(0.5);
    expect(lum(VIOLET)).toBeLessThan(0.3);
  });
});
