// 10-band graphic equalizer: band layout, presets and helpers shared by the
// audio graph (pitchShifter) and the picker UI.
export const EQ_BANDS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;
export const EQ_BAND_Q = 1.4;
export const EQ_MAX_CUSTOM_PRESETS = 12;
export const EQ_PRESET_NAME_MAX = 24;
export const FLAT_EQ: number[] = EQ_BANDS.map(() => 0);

export type EqPresetCategory = "enhance" | "genre" | "accent";
export const EQ_PRESET_CATEGORIES: EqPresetCategory[] = [
  "enhance",
  "genre",
  "accent",
];
export interface EqPreset {
  id: string;
  category: EqPresetCategory;
  gains: number[];
}
export interface EqCustomPreset {
  id: string;
  name: string;
  gains: number[];
}

type PresetRow = [string, EqPresetCategory, number[]];

// Rows follow the band order: 32, 64, 125, 250, 500, 1k, 2k, 4k, 8k, 16k.
// enhance: lifts the whole mix gently; genre: tuned to a style; accent: pushes one region.
const PRESET_ROWS: PresetRow[] = [
  // a subtle "smile": fuller lows and more air, mids untouched
  ["hifi", "enhance", [2, 1.5, 0.5, 0, -0.5, 0, 0.5, 1.5, 2, 2.5]],
  ["clarity", "enhance", [0, 0, -0.5, -1.5, -1, 0, 1.5, 2, 1.5, 1]],
  ["warmth", "enhance", [1.5, 2, 1.5, 0.5, 0, 0, -0.5, -1, -1, -1.5]],
  ["spacious", "enhance", [1, 1, 0, -1, -1.5, -1, 0, 1, 2, 2.5]],
  ["headphones", "enhance", [2.5, 2, 1, 0, -0.5, 0, 1, 1.5, 0.5, -0.5]],
  ["laptop", "enhance", [-4, -1, 2, 2.5, 1, 0, 1, 1.5, 1, 0]],
  ["night", "enhance", [-2, -1.5, -0.5, 0, 0.5, 1, 1, 0, -1, -2]],
  ["punch", "enhance", [1, 2, 1.5, 0, -1.5, -0.5, 1, 1.5, 0.5, 0]],
  ["smooth", "enhance", [0.5, 0.5, 0.5, 0, 0, 0, -1, -2, -1, 0]],
  ["pop", "genre", [-1, 0, 1.5, 2.5, 2, 0.5, -0.5, 0, 1, 1.5]],
  ["rock", "genre", [3, 2.5, 1, -0.5, -1, -0.5, 1, 2, 2.5, 2.5]],
  ["hiphop", "genre", [4, 3.5, 1.5, 0.5, -0.5, -0.5, 0.5, 0, 1, 1.5]],
  ["electronic", "genre", [3.5, 3, 1, 0, -1.5, 0, 1, 1, 2.5, 3]],
  ["jazz", "genre", [2, 1.5, 0.5, 1, -1, -1, 0, 1, 1.5, 2]],
  ["classical", "genre", [2, 1.5, 1, 0.5, 0, 0, 0, 1, 1.5, 2]],
  ["acoustic", "genre", [1.5, 1, 1, 1.5, 0.5, 0.5, 1, 1.5, 1, 0.5]],
  ["rnb", "genre", [3, 3, 1.5, 0, -1, 0, 1, 1, 1.5, 2]],
  ["lofi", "genre", [1, 1.5, 2, 1, 0, -0.5, -1.5, -2.5, -4, -6]],
  ["bass", "accent", [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]],
  ["deep_bass", "accent", [9, 8, 5, 1, -1, 0, 0, 0, 0, 0]],
  ["less_bass", "accent", [-6, -5, -3, -1, 0, 0, 0, 0, 0, 0]],
  ["vocal", "accent", [-2, -2, -1, 0, 2, 4, 4, 2, 0, -1]],
  ["treble", "accent", [0, 0, 0, 0, 0, 0, 2, 4, 5, 6]],
  ["loudness", "accent", [5, 4, 2, 0, -1, 0, 0, 2, 4, 5]],
];

export const EQ_PRESETS: EqPreset[] = PRESET_ROWS.map(
  ([id, category, gains]) => ({
    id,
    category,
    gains,
  }),
);

const GAIN_TOLERANCE = 0.01;
const HALF_DB = 0.5;

export function clampEqGain(db: number): number {
  const rounded = Math.round(db / HALF_DB) * HALF_DB;
  return Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, rounded));
}

function sanitizeGain(gain: unknown): number {
  const usable = typeof gain === "number" && Number.isFinite(gain);
  return usable ? clampEqGain(gain) : 0;
}

export function normalizeEqGains(value: unknown): number[] {
  if (!Array.isArray(value) || value.length !== EQ_BANDS.length) return FLAT_EQ;
  return value.map(sanitizeGain);
}

function isUsableCustom(p: unknown): p is EqCustomPreset {
  const candidate = p as EqCustomPreset | null;
  if (!candidate) return false;
  const named =
    typeof candidate.id === "string" && typeof candidate.name === "string";
  return named && candidate.name.trim().length > 0;
}

export function normalizeEqCustomPresets(value: unknown): EqCustomPreset[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isUsableCustom)
    .slice(0, EQ_MAX_CUSTOM_PRESETS)
    .map((row) => ({
      id: row.id,
      name: row.name.trim().slice(0, EQ_PRESET_NAME_MAX),
      gains: normalizeEqGains(row.gains),
    }));
}

function gainsClose(a: number, b: number): boolean {
  return Math.abs(a - b) < GAIN_TOLERANCE;
}

export function isEqFlat(gains: number[]): boolean {
  return gains.every((gain) => Math.abs(gain) < GAIN_TOLERANCE);
}

export function isEqActive(enabled: boolean, gains: number[]): boolean {
  return enabled && !isEqFlat(gains);
}

export function sameEqGains(a: number[], b: number[]): boolean {
  return a.every((gain, index) => gainsClose(gain, b[index] ?? 0));
}

export function findEqPreset(gains: number[]): EqPreset | null {
  for (const candidate of EQ_PRESETS) {
    if (sameEqGains(candidate.gains, gains)) return candidate;
  }
  return null;
}

export function findEqCustomPreset(
  presets: EqCustomPreset[],
  gains: number[],
): EqCustomPreset | null {
  for (const candidate of presets) {
    if (sameEqGains(candidate.gains, gains)) return candidate;
  }
  return null;
}

// Boosts would clip a mastered track, so pull the chain down by the largest one.
export function eqPreampDb(gains: number[]): number {
  return -Math.max(0, ...gains);
}

export function formatEqFrequency(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}
