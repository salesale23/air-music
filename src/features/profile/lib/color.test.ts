import { it, expect, describe } from "vitest";
import * as color from "./color";

const { hexToHsv: toHsv, hsvToHex: toHex, normalizeHex: normalize } = color;

const SHORT = "ABC";
const MIXED = " #11998E ";
const LOWER = "#11998e";
const LONG_BAD = "#12345";
const JUNK = "zzz";
const PALETTE = ["#000000", "#ffffff", "#ff0000", LOWER, "#7b2ff7"];
const GREEN = "#00ff00";
const GRAY = "#808080";
const SUITE = "color";
const T_NORMALIZE = "normalizes short and bare hex";
const T_ROUNDTRIP = "round-trips through hsv";
const T_HUES = "reads pure hues";

describe(SUITE, () => {
  it(T_NORMALIZE, () => {
    expect(normalize(SHORT)).toBe("#aabbcc");
    expect(normalize(MIXED)).toBe(LOWER);
    expect(normalize(LONG_BAD)).toBeNull();
    expect(normalize(JUNK)).toBeNull();
  });

  it(T_ROUNDTRIP, () => {
    for (const hex of PALETTE) {
      expect(toHex(toHsv(hex))).toBe(hex);
    }
  });

  it(T_HUES, () => {
    expect(toHsv(GREEN)).toEqual({ h: 120, s: 1, v: 1 });
    expect(toHsv(GRAY).s).toBe(0);
  });
});
