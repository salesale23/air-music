import { it, expect, describe } from "vitest";
import * as accent from "./accentStore";

const {
  DEFAULT_ACCENT: DEFAULT,
  MONO_ACCENT: MONO,
  accentTones: tones,
  isCustomAccent: isCustom,
  useAccentStore: store,
} = accent;

const VIOLET = "#947DFF";
const INK = "#10140d";
const HEX_A = "#123456";
const HEX_B = "#FF4545";
const HEX_C = "#223344";
const HEX_D = "#ABCDEF";
const WHITE = "#ffffff";
const MONO_NAME = "mono";
const FRUIT = "banana";

const SUITE = "accent";
const T_DEFAULT = "is white on dark and black on light by default";
const T_CUSTOM = "tells a custom color from the presets";
const T_USE = "uses a custom color as it is on dark and deepens it on light";
const T_FALLBACK = "falls back to the default for a value that is not a color";

describe(SUITE, () => {
  it(T_DEFAULT, () => {
    expect(DEFAULT).toBe(VIOLET);
    expect(tones(MONO, true).fill).toBe(WHITE);
    expect(tones(DEFAULT, true).fill).toBe(VIOLET);
    expect(tones(MONO, true).ink).not.toBe(tones(MONO, true).fill);
  });

  it(T_CUSTOM, () => {
    expect(isCustom(HEX_A)).toBe(true);
    expect(isCustom(HEX_B)).toBe(false);
    expect(isCustom(MONO_NAME)).toBe(false);
  });

  it(T_USE, () => {
    expect(tones(HEX_A, true).fill).toBe(HEX_A);
    expect(tones(HEX_A, false).fill).toMatch(/^rgb\(/);
    expect(tones(HEX_B, true).ink).toBe(INK);
    expect(tones(HEX_C, true).ink).toBe(INK);
  });

  it(T_FALLBACK, () => {
    store.getState().setAccent(HEX_D);
    expect(store.getState().accent).toBe(HEX_D);
    store.getState().setAccent(FRUIT);
    expect(store.getState().accent).toBe(DEFAULT);
  });
});
