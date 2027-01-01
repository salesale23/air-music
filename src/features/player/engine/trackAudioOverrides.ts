import { FLAT_EQ, normalizeEqGains } from "./equalizer";

export type TrackSpeedPitchOverride = {
  readonly playbackRate: number;
  readonly pitchSemitones: number;
  readonly isPitchLinked: boolean;
  readonly isReverbEnabled: boolean;
  readonly reverbLevel: number;
};
export type TrackEqOverride = {
  readonly isEqEnabled: boolean;
  readonly eqGains: number[];
};
export type TrackAudioOverride = {
  readonly speedPitch?: TrackSpeedPitchOverride;
  readonly eq?: TrackEqOverride;
  readonly updatedAt: number;
};
export type TrackAudioOverrides = Record<string, TrackAudioOverride>;

function defaultSpeedPitch(): TrackSpeedPitchOverride {
  return {
    playbackRate: 1,
    pitchSemitones: 0,
    isPitchLinked: true,
    isReverbEnabled: false,
    reverbLevel: 0.35,
  };
}

function defaultEq(): TrackEqOverride {
  return {
    isEqEnabled: false,
    eqGains: [...FLAT_EQ],
  };
}

export const DEFAULT_SPEED_PITCH = defaultSpeedPitch();
export const DEFAULT_EQ = defaultEq();
export const MAX_TRACK_AUDIO_OVERRIDES: number = 1000;

type UnknownRecord = Record<string, unknown>;
type OverridePart = "speedPitch" | "eq";

function toRecord(value: unknown): UnknownRecord | null {
  if (value === null || typeof value !== "object") return null;
  return value as UnknownRecord;
}

function boundedNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

const booleanOr = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

export const normalizeSpeedPitchOverride = (
  raw: unknown,
): TrackSpeedPitchOverride | undefined => {
  const source = toRecord(raw);
  if (!source) return undefined;
  return {
    playbackRate: boundedNumber(source["playbackRate"], 1, 0.5, 2),
    pitchSemitones: boundedNumber(source["pitchSemitones"], 0, -12, 12),
    isPitchLinked: booleanOr(source["isPitchLinked"], true),
    isReverbEnabled: booleanOr(source["isReverbEnabled"], false),
    reverbLevel: boundedNumber(source["reverbLevel"], 0.35, 0, 1),
  };
};

export const normalizeEqOverride = (
  raw: unknown,
): TrackEqOverride | undefined => {
  const source = toRecord(raw);
  if (!source) return undefined;
  return {
    isEqEnabled: booleanOr(source["isEqEnabled"], false),
    eqGains: normalizeEqGains(source["eqGains"]),
  };
};

function pruneOverrides(
  overrides: TrackAudioOverrides,
  limit = MAX_TRACK_AUDIO_OVERRIDES,
): TrackAudioOverrides {
  const pairs = Object.entries(overrides);
  if (pairs.length <= limit) return overrides;
  pairs.sort((left, right) => right[1].updatedAt - left[1].updatedAt);
  return Object.fromEntries(pairs.slice(0, limit));
}

export function normalizeTrackAudioOverrides(
  raw: unknown,
): TrackAudioOverrides {
  const source = toRecord(raw);
  if (!source) return {};

  const cleaned: TrackAudioOverrides = {};
  for (const [songId, rawValue] of Object.entries(source)) {
    if (!songId) continue;
    const candidate = toRecord(rawValue);
    if (!candidate) continue;

    const tempo = normalizeSpeedPitchOverride(candidate["speedPitch"]);
    const equalizer = normalizeEqOverride(candidate["eq"]);
    if (!tempo && !equalizer) continue;

    cleaned[songId] = {
      ...(tempo ? { speedPitch: tempo } : {}),
      ...(equalizer ? { eq: equalizer } : {}),
      updatedAt: boundedNumber(
        candidate["updatedAt"],
        0,
        Number.NEGATIVE_INFINITY,
        Number.POSITIVE_INFINITY,
      ),
    };
  }
  return pruneOverrides(cleaned);
}

function touchOverride(
  overrides: TrackAudioOverrides,
  songId: string,
  patch: Partial<TrackAudioOverride>,
): TrackAudioOverrides {
  const previous = overrides[songId];
  const updated: TrackAudioOverride = {
    ...previous,
    ...patch,
    updatedAt: Date.now(),
  };
  return pruneOverrides({ ...overrides, [songId]: updated });
}

export function upsertTrackSpeedPitchOverride(
  overrides: TrackAudioOverrides,
  songId: string,
  speedPitch: TrackSpeedPitchOverride,
): TrackAudioOverrides {
  return touchOverride(overrides, songId, { speedPitch: { ...speedPitch } });
}

export function upsertTrackEqOverride(
  overrides: TrackAudioOverrides,
  songId: string,
  eq: TrackEqOverride,
): TrackAudioOverrides {
  const sanitized: TrackEqOverride = {
    isEqEnabled: eq.isEqEnabled,
    eqGains: normalizeEqGains(eq.eqGains),
  };
  return touchOverride(overrides, songId, { eq: sanitized });
}

function withoutEntry(
  overrides: TrackAudioOverrides,
  songId: string,
): TrackAudioOverrides {
  const copy = { ...overrides };
  delete copy[songId];
  return copy;
}

function dropPart(
  overrides: TrackAudioOverrides,
  songId: string,
  part: OverridePart,
): TrackAudioOverrides {
  const entry = overrides[songId];
  if (!entry || !entry[part]) return overrides;

  const stamp = Date.now();
  if (part === "speedPitch") {
    const eq = entry.eq;
    if (!eq) return withoutEntry(overrides, songId);
    return { ...overrides, [songId]: { eq, updatedAt: stamp } };
  }

  const speedPitch = entry.speedPitch;
  if (!speedPitch) return withoutEntry(overrides, songId);
  return { ...overrides, [songId]: { speedPitch, updatedAt: stamp } };
}

export function removeTrackSpeedPitchOverride(
  overrides: TrackAudioOverrides,
  songId: string,
): TrackAudioOverrides {
  return dropPart(overrides, songId, "speedPitch");
}

export function removeTrackEqOverride(
  overrides: TrackAudioOverrides,
  songId: string,
): TrackAudioOverrides {
  return dropPart(overrides, songId, "eq");
}
