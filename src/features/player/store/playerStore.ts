import { create as makeStore } from "zustand";
import { persist as withPersistence } from "zustand/middleware";
import type { Track as AudioTrack } from "@/shared/types";
import { normalizeTrackArtists as cleanTrackArtists } from "@/shared/api/track";
import {
  createIncrementalJSONStorage as incrementalStorage,
  debouncedStorage as debounced,
} from "@/shared/utils/storage";
import {
  FLAT_EQ as FLAT_BANDS,
  normalizeEqCustomPresets as cleanEqPresets,
  normalizeEqGains as cleanEqGains,
  type EqCustomPreset as EqPreset,
} from "../engine/equalizer";
import {
  DEFAULT_EQ as BASE_EQ,
  DEFAULT_SPEED_PITCH as BASE_SPEED_PITCH,
  normalizeEqOverride as cleanEqOverride,
  normalizeSpeedPitchOverride as cleanSpeedPitchOverride,
  normalizeTrackAudioOverrides as cleanTrackOverrides,
  removeTrackEqOverride as dropTrackEqOverride,
  removeTrackSpeedPitchOverride as dropTrackSpeedPitchOverride,
  upsertTrackEqOverride as storeTrackEqOverride,
  upsertTrackSpeedPitchOverride as storeTrackSpeedPitchOverride,
  type TrackAudioOverrides as AudioOverrides,
  type TrackEqOverride as EqOverride,
  type TrackSpeedPitchOverride as SpeedPitchOverride,
} from "../engine/trackAudioOverrides";

export { debounced as debouncedStorage };

const ACCENT_NAMES = [
  "default",
  "spotify",
  "discord",
  "telegram",
  "aurora",
  "sunset",
  "ocean",
  "forest",
  "berry",
  "carbon",
  "pixel",
  "scanlines",
  "vhs",
] as const;

const REPEAT_MODES = ["off", "all", "one"] as const;
const STATUSES = ["idle", "loading", "playing", "paused", "error"] as const;
const MINI_PLAYER_STYLES = ["default", "rounded"] as const;
const AUDIO_QUALITIES = ["low", "standard", "high", "lossless"] as const;
const DOUBLE_CLICK_BEHAVIORS = ["play", "next", "queue"] as const;
const PLAYBACK_CONTEXTS = ["resume", "empty"] as const;

export type AccentVariant = (typeof ACCENT_NAMES)[number];
export type RepeatMode = (typeof REPEAT_MODES)[number];
export type PlayerStatus = (typeof STATUSES)[number];
export type MiniPlayerStyle = (typeof MINI_PLAYER_STYLES)[number];
export type AudioQuality = (typeof AUDIO_QUALITIES)[number];
export type TrackDoubleClickBehavior = (typeof DOUBLE_CLICK_BEHAVIORS)[number];
export type DefaultPlaybackContext = (typeof PLAYBACK_CONTEXTS)[number];

export interface TransportState {
  readonly status: PlayerStatus;
  readonly playbackMode: "hls" | "mp3" | null;
  readonly error: string | null;
}
export interface TimelineState {
  readonly positionMs: number;
  readonly durationMs: number;
}
export interface QueueState {
  readonly queue: AudioTrack[];
  readonly currentIndex: number;
  readonly currentTrack: AudioTrack | null;
  readonly playbackContext: string | null;
  readonly playbackContextCover: string | null;
}
export interface SessionState {
  readonly volume: number;
  readonly repeat: RepeatMode;
  readonly shuffle: boolean;
  readonly audioQuality: AudioQuality;
  readonly miniPlayerStyle: MiniPlayerStyle;
  readonly accentVariant: AccentVariant;
  readonly audioOutputDeviceId: string;
  readonly pauseOnDeviceChange: boolean;
  readonly autoplaySimilar: boolean;
  readonly trackDoubleClickBehavior: TrackDoubleClickBehavior;
  readonly defaultPlaybackContext: DefaultPlaybackContext;
  readonly fullscreen: boolean;
  readonly playbackRate: number;
  readonly pitchSemitones: number;
  readonly isPitchLinked: boolean;
  readonly keepSpeedAcrossTracks: boolean;
  readonly isReverbEnabled: boolean;
  readonly reverbLevel: number;
  readonly isEqEnabled: boolean;
  readonly eqGains: number[];
  readonly eqCustomPresets: EqPreset[];
  readonly globalSpeedPitch: SpeedPitchOverride;
  readonly globalEq: EqOverride;
  readonly trackAudioOverrides: AudioOverrides;
}
export type PlayerState = TransportState &
  TimelineState &
  QueueState &
  SessionState;

export type PlayerCommand =
  | {
      readonly type: "PLAY_REQUESTED";
      readonly track: AudioTrack;
      readonly queue?: AudioTrack[];
      readonly context?: string | null;
      readonly contextCover?: string | null;
    }
  | { readonly type: "PAUSE_REQUESTED" }
  | { readonly type: "RESUME_REQUESTED" }
  | { readonly type: "SEEK_COMMITTED"; readonly positionMs: number }
  | { readonly type: "SKIP_NEXT"; readonly isAutoEnd?: boolean }
  | { readonly type: "SKIP_PREVIOUS" }
  | { readonly type: "SET_VOLUME"; readonly volume: number }
  | { readonly type: "SET_PLAYBACK_RATE"; readonly rate: number }
  | { readonly type: "SET_PITCH_SEMITONES"; readonly semitones: number }
  | { readonly type: "SET_REVERB_ENABLED"; readonly enabled: boolean }
  | { readonly type: "SET_REVERB_LEVEL"; readonly level: number }
  | { readonly type: "TOGGLE_PLAY_PAUSE" };

export interface PlayerStore extends PlayerState {
  readonly dispatch: (command: PlayerCommand) => void;
  readonly setStatus: (status: PlayerStatus, error?: string | null) => void;
  readonly setPosition: (positionMs: number) => void;
  readonly setDuration: (durationMs: number) => void;
  readonly setPlaybackMode: (mode: "hls" | "mp3" | null) => void;
  readonly setRepeat: (mode: RepeatMode) => void;
  readonly setShuffle: (shuffle: boolean) => void;
  readonly setVolume: (volume: number) => void;
  readonly setCurrentTrack: (track: AudioTrack | null, index: number) => void;
  readonly setQueue: (queue: AudioTrack[]) => void;
  readonly setPlaybackContext: (context: string | null) => void;
  readonly setPlaybackContextCover: (cover: string | null) => void;
  readonly setAudioQuality: (quality: AudioQuality) => void;
  readonly setMiniPlayerStyle: (style: MiniPlayerStyle) => void;
  readonly setAccentVariant: (variant: AccentVariant) => void;
  readonly setAudioOutputDeviceId: (deviceId: string) => void;
  readonly setPauseOnDeviceChange: (value: boolean) => void;
  readonly setAutoplaySimilar: (value: boolean) => void;
  readonly setTrackDoubleClickBehavior: (
    value: TrackDoubleClickBehavior,
  ) => void;
  readonly setDefaultPlaybackContext: (value: DefaultPlaybackContext) => void;
  readonly setFullscreen: (value: boolean) => void;
  readonly setPlaybackRate: (rate: number) => void;
  readonly setPitchSemitones: (semitones: number) => void;
  readonly setIsPitchLinked: (linked: boolean) => void;
  readonly setKeepSpeedAcrossTracks: (keep: boolean) => void;
  readonly setIsReverbEnabled: (enabled: boolean) => void;
  readonly setReverbLevel: (level: number) => void;
  readonly setIsEqEnabled: (enabled: boolean) => void;
  readonly setEqGains: (gains: number[]) => void;
  readonly setEqCustomPresets: (presets: EqPreset[]) => void;
  readonly setTrackSpeedPitchSaved: (saved: boolean) => void;
  readonly setTrackEqSaved: (saved: boolean) => void;
  readonly applyTrackAudioSettings: (
    trackId: string,
    isNewTrack: boolean,
  ) => void;
  readonly resetSpeedAndPitch: () => void;
  readonly clearQueue: () => void;
  readonly resetPlayback: () => void;
}

const SESSION_STORAGE_KEY = "air_player_session_v2";
const RESUME_STORAGE_KEY = "air_player_resume_v1";
const RESUME_INTERVAL_MS = 10_000;
const DEFAULT_REVERB_LEVEL = 0.35;

interface ResumePosition {
  readonly trackId: string;
  readonly positionMs: number;
}

const normalizeTrack = (track: AudioTrack): AudioTrack =>
  cleanTrackArtists(track);

const isAccentVariant = (value: unknown): value is AccentVariant =>
  typeof value === "string" &&
  (ACCENT_NAMES as readonly string[]).includes(value);

function numberOr(value: unknown, fallback: number): number {
  if (typeof value !== "number" || Number.isNaN(value)) return fallback;
  return value;
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  if (typeof value !== "boolean") return fallback;
  return value;
}

const decodeResume = (stored: string): ResumePosition | null => {
  const candidate = JSON.parse(stored) as Partial<ResumePosition> | null;
  const trackId = candidate?.trackId;
  const positionMs = candidate?.positionMs;
  if (typeof trackId !== "string") return null;
  if (typeof positionMs !== "number" || !Number.isFinite(positionMs)) {
    return null;
  }
  return { trackId, positionMs };
};

function loadResumePosition(): ResumePosition | null {
  try {
    const stored = debounced.getItem(RESUME_STORAGE_KEY);
    return stored ? decodeResume(stored) : null;
  } catch {
    return null;
  }
}

const currentSpeedPitch = (state: PlayerState): SpeedPitchOverride => ({
  playbackRate: state.playbackRate,
  pitchSemitones: state.pitchSemitones,
  isPitchLinked: state.isPitchLinked,
  isReverbEnabled: state.isReverbEnabled,
  reverbLevel: state.reverbLevel,
});

const currentEq = (state: PlayerState): EqOverride => ({
  isEqEnabled: state.isEqEnabled,
  eqGains: state.eqGains,
});

function routeEqEdit(
  state: PlayerState,
  incoming: EqOverride,
): Partial<PlayerState> {
  const songId = state.currentTrack?.id;
  const shared = {
    isEqEnabled: incoming.isEqEnabled,
    eqGains: incoming.eqGains,
  };
  const hasLocalEq =
    Boolean(songId) && Boolean(state.trackAudioOverrides[songId!]?.eq);
  if (hasLocalEq) {
    return {
      ...shared,
      trackAudioOverrides: storeTrackEqOverride(
        state.trackAudioOverrides,
        songId!,
        incoming,
      ),
    };
  }
  return { ...shared, globalEq: incoming };
}

function routeSpeedPitchEdit(
  state: PlayerState,
  changes: Partial<SpeedPitchOverride>,
): Partial<PlayerState> {
  const songId = state.currentTrack?.id;
  const merged: SpeedPitchOverride = {
    ...currentSpeedPitch(state),
    ...changes,
  };
  const hasLocalOverride =
    Boolean(songId) && Boolean(state.trackAudioOverrides[songId!]?.speedPitch);
  if (hasLocalOverride) {
    return {
      ...changes,
      trackAudioOverrides: storeTrackSpeedPitchOverride(
        state.trackAudioOverrides,
        songId!,
        merged,
      ),
    };
  }
  return { ...changes, globalSpeedPitch: merged };
}

const blankTransport = (): TransportState => ({
  status: "idle",
  playbackMode: null,
  error: null,
});

const blankTimeline = (): TimelineState => ({
  positionMs: 0,
  durationMs: 0,
});

const blankQueue = (): QueueState => ({
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  playbackContext: null,
  playbackContextCover: null,
});

const blankSession = (): SessionState => ({
  volume: 1,
  repeat: "off",
  shuffle: false,
  audioQuality: "high",
  miniPlayerStyle: "default",
  accentVariant: "default",
  audioOutputDeviceId: "default",
  pauseOnDeviceChange: true,
  autoplaySimilar: true,
  trackDoubleClickBehavior: "play",
  defaultPlaybackContext: "resume",
  fullscreen: false,
  playbackRate: 1,
  pitchSemitones: 0,
  isPitchLinked: true,
  keepSpeedAcrossTracks: true,
  isReverbEnabled: false,
  reverbLevel: DEFAULT_REVERB_LEVEL,
  isEqEnabled: false,
  eqGains: FLAT_BANDS,
  eqCustomPresets: [],
  globalSpeedPitch: { ...BASE_SPEED_PITCH },
  globalEq: { ...BASE_EQ, eqGains: [...FLAT_BANDS] },
  trackAudioOverrides: {},
});

export const createInitialPlayerState = (): PlayerState => ({
  ...blankTransport(),
  ...blankTimeline(),
  ...blankQueue(),
  ...blankSession(),
});

type MutableStore = { -readonly [K in keyof PlayerStore]: PlayerStore[K] };
type MutablePlayerState = {
  -readonly [K in keyof PlayerState]: PlayerState[K];
};

function restoreHydratedState(state: PlayerStore): void {
  const live = state as MutableStore;
  if (live.currentTrack) {
    live.currentTrack = cleanTrackArtists(live.currentTrack);
    live.status = "paused";
  }
  if (Array.isArray(live.queue)) live.queue = live.queue.map(normalizeTrack);
  if (!isAccentVariant(live.accentVariant)) live.accentVariant = "default";

  live.playbackRate = numberOr(live.playbackRate, 1);
  live.pitchSemitones = numberOr(live.pitchSemitones, 0);
  live.isPitchLinked = booleanOr(live.isPitchLinked, true);
  live.keepSpeedAcrossTracks = booleanOr(live.keepSpeedAcrossTracks, true);
  live.isReverbEnabled = booleanOr(live.isReverbEnabled, false);
  live.reverbLevel = numberOr(live.reverbLevel, DEFAULT_REVERB_LEVEL);
  live.isEqEnabled = booleanOr(live.isEqEnabled, false);
  live.eqGains = cleanEqGains(live.eqGains);
  live.eqCustomPresets = cleanEqPresets(live.eqCustomPresets);
  live.globalSpeedPitch =
    cleanSpeedPitchOverride(live.globalSpeedPitch) ?? currentSpeedPitch(live);
  live.globalEq = cleanEqOverride(live.globalEq) ?? currentEq(live);
  live.trackAudioOverrides = cleanTrackOverrides(live.trackAudioOverrides);
}

function selectPersisted(state: PlayerState) {
  const queueBlock =
    state.defaultPlaybackContext === "resume"
      ? {
          queue: state.queue,
          currentIndex: state.currentIndex,
          currentTrack: state.currentTrack,
          playbackContext: state.playbackContext,
          playbackContextCover: state.playbackContextCover,
          playbackMode: state.playbackMode,
          durationMs: state.durationMs,
        }
      : {};
  return {
    ...queueBlock,
    repeat: state.repeat,
    shuffle: state.shuffle,
    volume: state.volume,
    audioQuality: state.audioQuality,
    miniPlayerStyle: state.miniPlayerStyle,
    accentVariant: state.accentVariant,
    audioOutputDeviceId: state.audioOutputDeviceId,
    pauseOnDeviceChange: state.pauseOnDeviceChange,
    autoplaySimilar: state.autoplaySimilar,
    trackDoubleClickBehavior: state.trackDoubleClickBehavior,
    defaultPlaybackContext: state.defaultPlaybackContext,
    playbackRate: state.playbackRate,
    pitchSemitones: state.pitchSemitones,
    isPitchLinked: state.isPitchLinked,
    keepSpeedAcrossTracks: state.keepSpeedAcrossTracks,
    isReverbEnabled: state.isReverbEnabled,
    reverbLevel: state.reverbLevel,
    isEqEnabled: state.isEqEnabled,
    eqGains: state.eqGains,
    eqCustomPresets: state.eqCustomPresets,
    globalSpeedPitch: state.globalSpeedPitch,
    globalEq: state.globalEq,
    trackAudioOverrides: state.trackAudioOverrides,
  };
}

function mergePersisted(stored: unknown, current: PlayerStore): PlayerStore {
  const incoming = (stored ?? {}) as Partial<PlayerStore>;
  const merged: PlayerStore = { ...current, ...incoming };
  const nextTrack = merged.currentTrack
    ? cleanTrackArtists(merged.currentTrack)
    : merged.currentTrack;
  const nextQueue = Array.isArray(merged.queue)
    ? merged.queue.map(normalizeTrack)
    : merged.queue;
  const resume = loadResumePosition();
  const sameTrack = Boolean(resume) && nextTrack?.id === resume?.trackId;
  const mergedState: PlayerStore = {
    ...merged,
    currentTrack: nextTrack,
    queue: nextQueue,
    ...(sameTrack && resume ? { positionMs: resume.positionMs } : {}),
  };
  return mergedState;
}

export const usePlayerStore = makeStore<PlayerStore>()(
  withPersistence(
    (set, get) => ({
      ...createInitialPlayerState(),

      dispatch: () => undefined,

      setStatus: (nextStatus, error = null) =>
        set({ status: nextStatus, error }),
      setPosition: (nextPositionMs) => set({ positionMs: nextPositionMs }),
      setDuration: (nextDurationMs) => set({ durationMs: nextDurationMs }),
      setPlaybackMode: (nextMode) => set({ playbackMode: nextMode }),
      setRepeat: (nextRepeat) => set({ repeat: nextRepeat }),
      setShuffle: (nextShuffle) => set({ shuffle: nextShuffle }),
      setVolume: (nextVolume) => set({ volume: nextVolume }),
      setCurrentTrack: (rawTrack, currentIndex) =>
        set((state) => {
          const currentTrack = rawTrack
            ? cleanTrackArtists(rawTrack)
            : rawTrack;
          const changed = state.currentTrack?.id !== currentTrack?.id;
          if (!changed) return { currentTrack, currentIndex };
          return { currentTrack, currentIndex, positionMs: 0 };
        }),
      setQueue: (nextQueue) => set({ queue: nextQueue.map(normalizeTrack) }),
      setPlaybackContext: (nextContext) =>
        set({ playbackContext: nextContext }),
      setPlaybackContextCover: (nextCover) =>
        set({ playbackContextCover: nextCover }),
      setAudioQuality: (nextQuality) => set({ audioQuality: nextQuality }),
      setMiniPlayerStyle: (nextStyle) => set({ miniPlayerStyle: nextStyle }),
      setAccentVariant: (nextAccent) => set({ accentVariant: nextAccent }),
      setAudioOutputDeviceId: (nextDeviceId) =>
        set({ audioOutputDeviceId: nextDeviceId || "default" }),
      setPauseOnDeviceChange: (nextValue) =>
        set({ pauseOnDeviceChange: nextValue }),
      setAutoplaySimilar: (nextValue) => set({ autoplaySimilar: nextValue }),
      setTrackDoubleClickBehavior: (nextBehavior) =>
        set({ trackDoubleClickBehavior: nextBehavior }),
      setDefaultPlaybackContext: (nextContext) =>
        set({ defaultPlaybackContext: nextContext }),
      setFullscreen: (nextFullscreen) => {
        if (get().fullscreen !== nextFullscreen) {
          set({ fullscreen: nextFullscreen });
        }
      },
      setPlaybackRate: (nextRate) =>
        set((state) => routeSpeedPitchEdit(state, { playbackRate: nextRate })),
      setPitchSemitones: (nextSemitones) =>
        set((state) =>
          routeSpeedPitchEdit(state, { pitchSemitones: nextSemitones }),
        ),
      setIsPitchLinked: (nextLinked) =>
        set((state) =>
          routeSpeedPitchEdit(state, { isPitchLinked: nextLinked }),
        ),
      setKeepSpeedAcrossTracks: (nextKeep) =>
        set({ keepSpeedAcrossTracks: nextKeep }),
      setIsReverbEnabled: (nextEnabled) =>
        set((state) =>
          routeSpeedPitchEdit(state, { isReverbEnabled: nextEnabled }),
        ),
      setReverbLevel: (rawLevel) =>
        set((state) =>
          routeSpeedPitchEdit(state, {
            reverbLevel: Math.max(0, Math.min(1, rawLevel)),
          }),
        ),
      setIsEqEnabled: (nextEnabled) =>
        set((state) =>
          routeEqEdit(state, {
            isEqEnabled: nextEnabled,
            eqGains: state.eqGains,
          }),
        ),
      setEqGains: (rawGains) =>
        set((state) =>
          routeEqEdit(state, {
            isEqEnabled: state.isEqEnabled,
            eqGains: cleanEqGains(rawGains),
          }),
        ),
      setEqCustomPresets: (nextPresets) =>
        set({ eqCustomPresets: cleanEqPresets(nextPresets) }),
      setTrackSpeedPitchSaved: (saved) =>
        set((state) => {
          const songId = state.currentTrack?.id;
          if (!songId) return {};
          const snapshot = currentSpeedPitch(state);
          if (saved) {
            return {
              trackAudioOverrides: storeTrackSpeedPitchOverride(
                state.trackAudioOverrides,
                songId,
                snapshot,
              ),
            };
          }
          return {
            globalSpeedPitch: snapshot,
            trackAudioOverrides: dropTrackSpeedPitchOverride(
              state.trackAudioOverrides,
              songId,
            ),
          };
        }),
      setTrackEqSaved: (saved) =>
        set((state) => {
          const songId = state.currentTrack?.id;
          if (!songId) return {};
          const snapshot = currentEq(state);
          if (saved) {
            return {
              trackAudioOverrides: storeTrackEqOverride(
                state.trackAudioOverrides,
                songId,
                snapshot,
              ),
            };
          }
          return {
            globalEq: snapshot,
            trackAudioOverrides: dropTrackEqOverride(
              state.trackAudioOverrides,
              songId,
            ),
          };
        }),
      applyTrackAudioSettings: (trackId, isNewTrack) =>
        set((state) => {
          const override = state.trackAudioOverrides[trackId];
          const changes: Partial<MutablePlayerState> = {};

          if (override?.speedPitch) {
            Object.assign(changes, override.speedPitch);
          } else if (isNewTrack) {
            const base: SpeedPitchOverride = state.keepSpeedAcrossTracks
              ? state.globalSpeedPitch
              : {
                  ...state.globalSpeedPitch,
                  playbackRate: 1,
                  pitchSemitones: 0,
                };
            Object.assign(changes, base);
            if (!state.keepSpeedAcrossTracks) changes.globalSpeedPitch = base;
          }

          const resolvedEq = override?.eq ?? state.globalEq;
          changes.isEqEnabled = resolvedEq.isEqEnabled;
          changes.eqGains = resolvedEq.eqGains;
          return changes;
        }),
      resetSpeedAndPitch: () =>
        set((state) =>
          routeSpeedPitchEdit(state, { playbackRate: 1, pitchSemitones: 0 }),
        ),
      resetPlayback: () =>
        set({
          status: "idle",
          playbackMode: null,
          error: null,
          positionMs: 0,
          durationMs: 0,
          queue: [],
          currentIndex: -1,
          currentTrack: null,
          playbackContext: null,
          playbackContextCover: null,
          fullscreen: false,
        }),
      clearQueue: () => {
        const state = get();
        const clearedContext = {
          playbackContext: null,
          playbackContextCover: null,
        };
        if (state.currentTrack) {
          set({
            queue: [state.currentTrack],
            currentIndex: 0,
            ...clearedContext,
          });
          return;
        }
        set({
          queue: [],
          currentIndex: -1,
          currentTrack: null,
          fullscreen: false,
          ...clearedContext,
        });
      },
    }),
    {
      name: SESSION_STORAGE_KEY,
      storage: incrementalStorage(debounced),
      merge: (persisted, current) => mergePersisted(persisted, current),
      onRehydrateStorage: () => (hydrated) => {
        if (hydrated) restoreHydratedState(hydrated);
      },
      partialize: (state) => selectPersisted(state),
    },
  ),
);

let lastResumeWriteAt = 0;
let lastResumePayload: string | null = null;

function persistResume(state: PlayerState): void {
  lastResumeWriteAt = Date.now();
  const shouldResume =
    state.defaultPlaybackContext === "resume" && Boolean(state.currentTrack);
  if (!shouldResume) {
    if (lastResumePayload === "") return;
    lastResumePayload = "";
    debounced.removeItem(RESUME_STORAGE_KEY);
    return;
  }

  const payload: ResumePosition = {
    trackId: state.currentTrack!.id,
    positionMs: Math.max(0, Math.round(state.positionMs)),
  };
  const encoded = JSON.stringify(payload);
  if (encoded === lastResumePayload) return;
  lastResumePayload = encoded;
  debounced.setItem(RESUME_STORAGE_KEY, encoded);
}

const resumeContextChanged = (
  next: PlayerState,
  previous: PlayerState,
): boolean => {
  const songChanged = next.currentTrack?.id !== previous.currentTrack?.id;
  return (
    songChanged ||
    next.status !== previous.status ||
    next.defaultPlaybackContext !== previous.defaultPlaybackContext
  );
};

usePlayerStore.subscribe((current, previous) => {
  if (resumeContextChanged(current, previous)) {
    persistResume(current);
    return;
  }
  const positionMoved = current.positionMs !== previous.positionMs;
  const intervalElapsed = Date.now() - lastResumeWriteAt >= RESUME_INTERVAL_MS;
  if (positionMoved && intervalElapsed) persistResume(current);
});

if (typeof window !== "undefined") {
  const flushResumeOnExit = () => {
    persistResume(usePlayerStore.getState());
    debounced.flush();
  };
  window.addEventListener("beforeunload", flushResumeOnExit);
}
