import { describe, it, expect } from "vitest";
import * as eq from "./equalizer";

const PRESETS = eq.EQ_PRESETS;
const BANDS = eq.EQ_BANDS;
const MAX_CUSTOM = eq.EQ_MAX_CUSTOM_PRESETS;
const FLAT = eq.FLAT_EQ;
const clamp = eq.clampEqGain;
const preampDb = eq.eqPreampDb;
const findPreset = eq.findEqPreset;
const isActive = eq.isEqActive;
const normalizeCustom = eq.normalizeEqCustomPresets;
const normalizeGains = eq.normalizeEqGains;

const bassGains = () => PRESETS.find((p) => p.id === "bass")!.gains;

const SUITE = "equalizer";
const T_BANDS = "every preset covers all bands";
const T_UNIQUE = "preset ids are unique and curves stay in range";
const T_ENHANCE = "enhance presets stay gentle: no band moves more than 4 dB";
const T_CUSTOM = "drops broken custom presets and caps the list";
const T_CLAMP = "clamps and snaps gains to half a dB";
const T_FALLBACK = "falls back to flat on a broken persisted value";
const T_ACTIVE = "is only active when enabled and not flat";
const T_PREAMP =
  "matches presets and pulls the preamp down by the loudest boost";

describe(SUITE, () => {
  it(T_BANDS, () => {
    for (const preset of PRESETS)
      expect(preset.gains).toHaveLength(BANDS.length);
  });

  it(T_UNIQUE, () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const preset of PRESETS)
      expect(normalizeGains(preset.gains)).toEqual(preset.gains);
  });

  it(T_ENHANCE, () => {
    for (const p of PRESETS.filter((x) => x.category === "enhance"))
      for (const g of p.gains) expect(Math.abs(g)).toBeLessThanOrEqual(4);
  });

  it(T_CUSTOM, () => {
    const valid = {
      gains: [1, ...FLAT.slice(1)],
      name: "  Mine  ",
      id: "a",
    };
    const cleaned = normalizeCustom([valid, { id: "b", name: "" }, null, "x"]);
    expect(cleaned).toEqual([{ name: "Mine", gains: valid.gains, id: "a" }]);
    const list = Array.from({ length: 20 }, (_, n) => ({
      ...valid,
      id: String(n),
    }));
    expect(normalizeCustom(list)).toHaveLength(MAX_CUSTOM);
    expect(normalizeCustom(undefined)).toEqual([]);
  });

  it(T_CLAMP, () => {
    expect(clamp(20)).toBe(12);
    expect(clamp(-20)).toBe(-12);
    expect(clamp(3.3)).toBe(3.5);
  });

  it(T_FALLBACK, () => {
    expect(normalizeGains(undefined)).toEqual(FLAT);
    expect(normalizeGains([1, 2])).toEqual(FLAT);
    expect(normalizeGains([NaN, ...FLAT.slice(1)])).toEqual(FLAT);
  });

  it(T_ACTIVE, () => {
    const bass = bassGains();
    expect(isActive(true, FLAT)).toBe(false);
    expect(isActive(false, bass)).toBe(false);
    expect(isActive(true, bass)).toBe(true);
  });

  it(T_PREAMP, () => {
    const bass = bassGains();
    expect(findPreset(bass)?.id).toBe("bass");
    expect(findPreset([1, ...FLAT.slice(1)])).toBeNull();
    expect(preampDb(bass)).toBe(-6);
    expect(preampDb([-3, ...FLAT.slice(1)])).toBeCloseTo(0);
  });
});
