import * as playerStoreModule from "../store/playerStore";
import * as storageModule from "@/shared/storage";
import * as loggerModule from "@/shared/utils/logger";
import * as youtubeModule from "@/shared/youtube";
import * as audioOutputModule from "./audioOutput";
import * as streamResolverModule from "./streamResolver";
import * as audioEffectsModule from "./equalizer";
import * as nowPlayingModule from "./nowPlayingLog";
import { ApiError as ApiFailure } from "@/shared/api";
import { clamp01 as clampUnit } from "@/shared/lib/utils";
import { isStandaloneAudioFile as isStandaloneFile } from "@/shared/storage/audioFormat";
import { isLocalTrackId as isLocalId } from "@/shared/media/local";
import {
  getStoredLocale as readStoredLocale,
  createTranslatorSync as makeTranslatorSync,
} from "@/languages";
import { isSavedTrack as isSavedAudioTrack } from "@/shared/media/saved";
import { pitchShifter as pitchEngine } from "./pitchShifter";
import type { PlaybackSource as PlaybackOrigin } from "./playbackStream";
import type { Track as AudioTrack } from "@/shared/types";

const { usePlayerStore: playerStore } = playerStoreModule;
const { audioCache: cachedAudioStore, airDb: audioDb } = storageModule;
const { log: traceLog } = loggerModule;
const {
  SYSTEM_DEFAULT_DEVICE_ID: DEFAULT_DEVICE_ID,
  applyAudioSink: applySink,
  evaluateOutputChange: evaluateDeviceChange,
  listAudioOutputDevices: listOutputDevices,
} = audioOutputModule;
type OutputDevicesSnapshot = audioOutputModule.AudioOutputSnapshot;
const { resolvePlaybackStream: resolveStream } = streamResolverModule;
type ResolvedStream = streamResolverModule.PlaybackStream;
const { isEqActive: eqIsActive, FLAT_EQ: FLAT_GAINS } = audioEffectsModule;
const { getStreamOrigin: readStreamOrigin, logNowPlaying: recordNowPlaying } =
  nowPlayingModule;
const {
  toVideoId: videoIdFor,
  downloadAudioBytes: fetchAudioBytes,
  isBotCheckError: isBotGateError,
  prefersSignInPrompt: wantsSignInPrompt,
  isYoutubeSignedIn: youtubeHasSession,
  requestYoutubeSignIn: askYoutubeSignIn,
  isYoutubeSignInDeclined: youtubeSignInDeclined,
} = youtubeModule;

const playerState = () => playerStore.getState();

type NerdSource = PlaybackOrigin | "cache" | null;
type NullableText = string | null;
type NullableCount = number | null;
type NerdFlag = boolean;
type NerdNumber = number;
type NerdText = string;
type NerdContextState = AudioContextState | "bypass";

export type PlayerNerdStats = {
  trackId: NullableText;
  videoId: NullableText;
  source: NerdSource;
  clientName: NullableText;
  tvAuth: NerdFlag;
  youtubeSignedIn: NerdFlag;
  standIn: NerdFlag;
  fromCache: NerdFlag;
  cacheBytes: NullableCount;
  mimeType: NullableText;
  codec: NullableText;
  bitrate: NullableCount;
  itag: NullableCount;
  contentLength: NullableCount;
  requestedAtMs: NullableCount;
  ttfbMs: NerdNumber;
  expiresAtMs: NullableCount;
  recoveryAttempts: NerdNumber;
  currentTimeSec: NerdNumber;
  durationSec: NerdNumber;
  readyState: NerdNumber;
  networkState: NerdNumber;
  bufferedStartSec: NerdNumber;
  bufferedEndSec: NerdNumber;
  bufferAheadSec: NerdNumber;
  volume: NerdNumber;
  playbackRate: NerdNumber;
  pitchSemitones: NerdNumber;
  isPitchLinked: NerdFlag;
  isEqEnabled: NerdFlag;
  isReverbEnabled: NerdFlag;
  audioOutputDeviceId: NerdText;
  audioContextState: NerdContextState;
  audioContextSampleRate: NullableCount;
  isBlobUrl: NerdFlag;
};

// Error recovery tuning, read by the audio error and timeupdate handlers.
const RECOVERY_HOLD_MS = 3_000;
// A buffering hiccup shorter than this grace window never becomes a loading state.
const WAIT_GRACE_MS = 300;
const PLAYABLE_TIMEOUT_MS = 3000;
const FADE_MS = 180;
const FADE_STEP_MS = 16;
const DEVICE_DEBOUNCE_MS = 150;
const EXPIRY_MARGIN_MS = 15_000;
const BUFFER_SLACK_SEC = 0.25;
const MAX_BACKGROUND_CACHE_MS = 20 * 60 * 1000;
const AUTOPLAY_BLOCKED_TEXT = "autoplay blocked — waiting for user gesture";
const RESUME_RECOVERY_TEXT = "resume failed — attempting cache/stream recovery";
const NOT_CACHEABLE_MESSAGE = `not caching: stream is not a standalone audio file`;

const ARTWORK_SIZES = ["96x96", "256x256", "512x512"] as const;

// Events after which the system media controls should refresh their position.
const POSITION_EVENTS = [
  "seeked",
  "ratechange",
  "play",
  "pause",
  "loadedmetadata",
];
// Events that prove playback resumed, so a pending stall timer can be dropped.
const STALL_CLEARING_EVENTS = [
  "playing",
  "seeked",
  "canplay",
  "pause",
  "emptied",
];

const SESSION_PLAYBACK_STATES: Record<string, MediaSessionPlaybackState> = {
  playing: `playing`,
  loading: `playing`,
  paused: `paused`,
};

const GRAPH_KEYS = [
  `playbackRate`,
  `isPitchLinked`,
  `pitchSemitones`,
  `isReverbEnabled`,
  `reverbLevel`,
  `isEqEnabled`,
  `eqGains`,
] as const;

type PlayerSnapshot = ReturnType<typeof playerStore.getState>;
type RuntimeRole = { onEnded?: () => void };
type RuntimeErrorInfo = { trackId: string; message: string };
type NerdStatsSnapshot = PlayerNerdStats;
type RuntimeStreamInfo = Pick<
  PlayerNerdStats,
  | `videoId`
  | `source`
  | `clientName`
  | `tvAuth`
  | `standIn`
  | `fromCache`
  | `cacheBytes`
  | `mimeType`
  | `codec`
  | `bitrate`
  | `itag`
  | `contentLength`
  | `requestedAtMs`
> & { trackId: string };

/** True when any setting that feeds the audio graph changed between two playerSnapshot snapshots. */
function audioGraphDiffers(
  next: PlayerSnapshot,
  prev: PlayerSnapshot,
): boolean {
  return GRAPH_KEYS.some((key) => next[key] !== prev[key]);
}

const hasWindow = () => typeof window !== "undefined";
const hasDocument = () => typeof document !== "undefined";
const hasMediaSession = () =>
  typeof navigator !== "undefined" && "mediaSession" in navigator;
const hasMediaDevices = () =>
  typeof navigator !== "undefined" && Boolean(navigator.mediaDevices);

function readAudioHost(): (Window & { __air_audio?: HTMLAudioElement }) | null {
  if (!hasWindow()) return null;
  return window as Window & { __air_audio?: HTMLAudioElement };
}

function readPageAudio(): HTMLAudioElement | null {
  if (!hasDocument()) return null;
  return document.getElementById("air-audio") as HTMLAudioElement | null;
}

function buildAudioElement(): HTMLAudioElement {
  const el = new Audio();
  el.id = "air-audio";
  el.crossOrigin = "anonymous";
  el.preload = "auto";
  if (hasDocument()) {
    document.body.appendChild(el);
  }
  return el;
}

export class PlayerRuntime implements RuntimeRole {
  private audio!: HTMLAudioElement;
  private activeTrackId: string | null = null;
  private loadToken = 0;
  private loadController: AbortController | null = null;
  private resettingElement = false;
  private fadeTimeout: ReturnType<typeof setTimeout> | null = null;
  private loadBeganAt = 0;
  private firstByteLatencyMs = 0;
  private ownedBlobUrl: string | null = null;
  private streamReleaser: (() => void) | null = null;
  // AudioTrack whose audio is currently attached to the element. During a skip the old
  // source stays attached (paused) until the next one is ready, so this may lag
  // activeTrackId briefly.
  private boundTrackId: string | null = null;
  private preloadId: string | null = null;
  private preloadJob: Promise<void> | null = null;
  private preloadController: AbortController | null = null;
  private cacheLoadAbort: AbortController | null = null;
  private streamExpiresAt: number | null = null;
  private recoveryCount = 0;
  // After a recovery the retry budget only refills once playback passes this
  // position: a single playing event is not proof, because a bad frame further on
  // would otherwise loop error, recover, play, error forever.
  private recoveryThresholdMs: number | null = null;
  // A waiting event only becomes the loading state once it lasts. A seek inside an
  // already loaded or cached track fires waiting then playing within milliseconds,
  // and flipping the status for that re-animated the play button on every seek.
  private stallTimeout: ReturnType<typeof setTimeout> | null = null;
  private deviceSnapshot: OutputDevicesSnapshot | null = null;
  private deviceTimer: ReturnType<typeof setTimeout> | null = null;
  private activeStreamInfo: RuntimeStreamInfo | null = null;
  private queuedStartMs = 0;
  public onEnded?: () => void;
  public suppressNextAutoAdvance: boolean = false;
  public onError?: (info: RuntimeErrorInfo) => void;

  constructor() {
    const host = readAudioHost();
    const fromPage = readPageAudio();
    const mediaElement = host?.__air_audio || fromPage || buildAudioElement();
    if (host) {
      host.__air_audio = mediaElement;
    }
    this.audio = mediaElement;
    this.wireAudioEvents(mediaElement);

    const initial = playerState();
    this.audio.volume = initial.volume;
    this.refreshRate();
    void this.syncOutputDevice(initial.audioOutputDeviceId);
    traceLog("cyan", "boot", `volume ${initial.volume}`);

    playerStore.subscribe((next, prev) => this.onStoreUpdate(next, prev));

    this.registerDeviceWatcher();
    this.registerMediaSession();
    traceLog("green", "boot", "player runtime initialized");
  }

  private onStoreUpdate(next: PlayerSnapshot, prev: PlayerSnapshot) {
    if (next.status !== prev.status) {
      this.pushSessionPlaybackState(next.status);
    }
    if (next.volume !== prev.volume) {
      this.clearFadeTimer();
      if (!this.audio.paused) {
        this.audio.volume = next.volume;
      }
    }
    if (next.audioOutputDeviceId !== prev.audioOutputDeviceId) {
      void this.syncOutputDevice(next.audioOutputDeviceId);
    }
    if (audioGraphDiffers(next, prev)) {
      const rate = next.playbackRate ?? 1;
      const preservesPitch = !next.isPitchLinked;
      this.refreshRate(rate, preservesPitch);
    }
  }

  private async syncOutputDevice(deviceId: string) {
    const target = deviceId || DEFAULT_DEVICE_ID;
    pitchEngine.setPreferredSinkId(target);
    const sinkResult = await applySink(
      this.audio,
      pitchEngine.getContext(),
      target,
    );
    const playerSnapshot = playerState();
    if (
      sinkResult.fellBackToDefault &&
      playerSnapshot.audioOutputDeviceId !== DEFAULT_DEVICE_ID
    ) {
      playerSnapshot.setAudioOutputDeviceId(DEFAULT_DEVICE_ID);
    }
  }

  private registerDeviceWatcher() {
    if (!hasMediaDevices()) return;
    const mediaDevices = navigator.mediaDevices;

    const refreshOutputs = async () => {
      const next = await listOutputDevices();
      const selected = playerState().audioOutputDeviceId;
      const verdict = evaluateDeviceChange(this.deviceSnapshot, next, selected);
      this.deviceSnapshot = next;

      if (verdict.fallbackToDefault) {
        playerState().setAudioOutputDeviceId(DEFAULT_DEVICE_ID);
        await this.syncOutputDevice(DEFAULT_DEVICE_ID);
      }

      const state = playerState();
      const shouldHoldPlayback =
        verdict.shouldPause &&
        state.pauseOnDeviceChange &&
        !this.audio.paused &&
        state.status === "playing";
      if (shouldHoldPlayback) {
        this.pause();
      }
    };

    const onDeviceChange = () => {
      if (this.deviceTimer) {
        clearTimeout(this.deviceTimer);
      }
      this.deviceTimer = setTimeout(() => {
        this.deviceTimer = null;
        void refreshOutputs();
      }, DEVICE_DEBOUNCE_MS);
    };

    try {
      mediaDevices.addEventListener("devicechange", onDeviceChange);
      void listOutputDevices().then((snapshot) => {
        this.deviceSnapshot = snapshot;
      });
    } catch {
      // no supported media APIs here
    }
  }

  private registerMediaSession() {
    if (!hasMediaSession()) {
      return;
    }
    const session = navigator.mediaSession;

    try {
      const actions: Array<[MediaSessionAction, () => void]> = [
        [
          "play",
          () => {
            playerState().dispatch({ type: "RESUME_REQUESTED" });
          },
        ],
        [
          "pause",
          () => {
            playerState().dispatch({ type: "PAUSE_REQUESTED" });
          },
        ],
        [
          "previoustrack",
          () => {
            playerState().dispatch({ type: "SKIP_PREVIOUS" });
          },
        ],
        [
          "nexttrack",
          () => {
            playerState().dispatch({ type: "SKIP_NEXT" });
          },
        ],
        [
          "stop",
          () => {
            playerState().dispatch({ type: "PAUSE_REQUESTED" });
          },
        ],
      ];
      for (const [action, handler] of actions) {
        session.setActionHandler(action, handler);
      }

      const seekRelative = (offsetSeconds: number) => {
        const sessionState = playerState();
        const maxPosition =
          sessionState.durationMs > 0
            ? sessionState.durationMs
            : Number.POSITIVE_INFINITY;
        const targetPosition = Math.min(
          maxPosition,
          Math.max(0, sessionState.positionMs + offsetSeconds * 1000),
        );
        sessionState.dispatch({
          type: "SEEK_COMMITTED",
          positionMs: Math.round(targetPosition),
        });
      };
      session.setActionHandler("seekbackward", (info) => {
        seekRelative(-(info.seekOffset ?? 10));
      });
      session.setActionHandler("seekforward", (info) => {
        seekRelative(info.seekOffset ?? 10);
      });
      session.setActionHandler("seekto", (info) => {
        const target = info.seekTime;
        if (target === undefined || Number.isNaN(target)) return;
        playerState().dispatch({
          type: "SEEK_COMMITTED",
          positionMs: Math.round(target * 1000),
        });
      });
    } catch {
      // this environment does not accept these action handlers
    }
  }

  // Windows media controls (and apps built on them, like FluentFlyout) read this.
  // Loading between tracks still reports playing so the session never looks finished.
  private pushSessionPlaybackState(playbackStatus: string) {
    if (!hasMediaSession()) {
      return;
    }
    try {
      const currentSession = navigator.mediaSession;
      currentSession.playbackState =
        SESSION_PLAYBACK_STATES[playbackStatus] ?? "none";
      if (playbackStatus === "idle") currentSession.metadata = null;
    } catch {
      // no supported media APIs here
    }
  }

  // Progress / seek bar in the system controls.
  private pushSessionPosition() {
    if (!hasMediaSession()) {
      return;
    }
    const mediaSession = navigator.mediaSession as MediaSession & {
      setPositionState?: (positionState?: MediaPositionState) => void;
    };
    if (typeof mediaSession.setPositionState !== "function") return;
    if (this.boundTrackId !== this.activeTrackId) return;
    const totalSeconds = this.audio.duration;
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return;
    const speed = this.audio.playbackRate;
    try {
      mediaSession.setPositionState({
        duration: totalSeconds,
        playbackRate: speed > 0 ? speed : 1,
        position: Math.min(
          totalSeconds,
          Math.max(0, this.audio.currentTime || 0),
        ),
      });
    } catch {
      // transient position values can be rejected
    }
  }

  public updateMediaSessionMetadata(track: AudioTrack | null) {
    if (!hasMediaSession()) {
      return;
    }
    const session = navigator.mediaSession;
    if (!track) {
      session.metadata = null;
      return;
    }

    const coverUrl = track.coverUrl;
    const albumTitle = (track as { albumTitle?: string }).albumTitle;
    const artwork = coverUrl
      ? ARTWORK_SIZES.map((sizes) => ({
          src: coverUrl,
          sizes,
          type: "image/jpeg",
        }))
      : [];
    try {
      session.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artists,
        album: albumTitle || "Air",
        artwork,
      });
    } catch {
      // metadata writes are best-effort
    }
  }

  private wireAudioEvents(mediaElement: HTMLAudioElement) {
    mediaElement.addEventListener("timeupdate", () =>
      this.onTimeUpdate(mediaElement),
    );
    mediaElement.addEventListener("durationchange", () =>
      this.onDurationChange(mediaElement),
    );
    for (const type of POSITION_EVENTS) {
      mediaElement.addEventListener(type, () => {
        if (this.resettingElement || mediaElement !== this.audio) return;
        this.pushSessionPosition();
      });
    }
    mediaElement.addEventListener("waiting", () =>
      this.onWaiting(mediaElement),
    );
    for (const type of STALL_CLEARING_EVENTS) {
      mediaElement.addEventListener(type, () =>
        this.onStallCleared(mediaElement, type),
      );
    }
    mediaElement.addEventListener("ended", () =>
      this.onEndedEvent(mediaElement),
    );
    mediaElement.addEventListener("playing", () =>
      this.onPlaying(mediaElement),
    );
    mediaElement.addEventListener("pause", () =>
      this.onPauseEvent(mediaElement),
    );
    mediaElement.addEventListener("error", () =>
      this.onAudioError(mediaElement),
    );
  }

  private onTimeUpdate(mediaElement: HTMLAudioElement) {
    if (this.resettingElement || mediaElement !== this.audio) return;
    if (!this.activeTrackId) return;
    if (playerState().status === "loading") return;
    if (Number.isNaN(mediaElement.currentTime)) return;

    const posMs = Math.round(mediaElement.currentTime * 1000);
    playerState().setPosition(posMs);
    const floor = this.recoveryThresholdMs;
    if (floor !== null && posMs >= floor) {
      this.recoveryThresholdMs = null;
      this.recoveryCount = 0;
    }
  }

  private onDurationChange(mediaElement: HTMLAudioElement) {
    if (this.resettingElement || mediaElement !== this.audio) return;
    if (!this.activeTrackId) return;
    const seconds = mediaElement.duration;
    if (Number.isNaN(seconds) || seconds <= 0) return;

    playerState().setDuration(Math.round(seconds * 1000));
    this.pushSessionPosition();
  }

  private onWaiting(mediaElement: HTMLAudioElement) {
    if (this.resettingElement || mediaElement !== this.audio) return;
    traceLog("yellow", "audio", "buffering (waiting)");
    if (this.stallTimeout) clearTimeout(this.stallTimeout);
    this.stallTimeout = setTimeout(() => {
      this.stallTimeout = null;
      // Still stuck after the grace window: that is a real stall, show it.
      if (
        mediaElement !== this.audio ||
        mediaElement.paused ||
        mediaElement.readyState >= 3
      )
        return;
      const playerSnapshot = playerState();
      if (playerSnapshot.status === "playing") {
        playerSnapshot.setStatus("loading");
      }
    }, WAIT_GRACE_MS);
  }

  private onStallCleared(mediaElement: HTMLAudioElement, type: string) {
    if (mediaElement !== this.audio || !this.stallTimeout) return;
    if (type === "seeked" && mediaElement.readyState < 3) return;
    clearTimeout(this.stallTimeout);
    this.stallTimeout = null;
  }

  private onEndedEvent(mediaElement: HTMLAudioElement) {
    if (this.resettingElement || mediaElement !== this.audio) return;
    if (!this.activeTrackId) return;
    if (this.boundTrackId !== this.activeTrackId) return;

    // Make sure the track truly finished (not an empty media load or teardown artefact).
    const duration = mediaElement.duration;
    const currentTime = mediaElement.currentTime;
    const reachedEnd =
      duration > 0 && currentTime >= Math.max(0, duration - 1.5);
    if (!reachedEnd) return;
    traceLog("cyan", "audio", "ended — skipping to next");
    this.onEnded?.();
    if (this.consumeAutoAdvanceSuppression()) return;
    playerState().dispatch({ type: "SKIP_NEXT", isAutoEnd: true });
  }

  private consumeAutoAdvanceSuppression(): boolean {
    if (!this.suppressNextAutoAdvance) return false;
    this.suppressNextAutoAdvance = !this.suppressNextAutoAdvance;
    return true;
  }

  private onPlaying(mediaElement: HTMLAudioElement) {
    if (this.resettingElement || mediaElement !== this.audio) return;
    traceLog("green", "audio", "playing");
    if (this.recoveryThresholdMs === null) this.recoveryCount = 0;
    this.refreshRate();

    if (!this.activeTrackId || mediaElement.paused) return;
    const playerSnapshot = playerState();
    if (playerSnapshot.status !== "paused") {
      playerSnapshot.setStatus("playing");
    }
  }

  private onPauseEvent(mediaElement: HTMLAudioElement) {
    if (this.resettingElement || mediaElement !== this.audio) return;
    traceLog("cyan", "audio", "paused");
    const playerSnapshot = playerState();
    if (playerSnapshot.status === "playing") {
      playerSnapshot.setStatus("paused");
    }
  }

  private onAudioError(mediaElement: HTMLAudioElement) {
    if (this.resettingElement || mediaElement !== this.audio) return;
    const trackId = this.activeTrackId;
    if (
      !trackId ||
      !mediaElement.src ||
      mediaElement.src === window.location.href
    ) {
      return;
    }
    // The previous track's source is still attached while the next one loads.
    if (this.boundTrackId !== trackId) return;

    const message = mediaElement.error?.message || "Audio playback error";
    const code = mediaElement.error?.code;
    console.error(
      "[AudioElementError]",
      trackId,
      code,
      message,
      mediaElement.src,
    );
    traceLog("red", "audio", `error (code ${code}): ${message}`);

    if (this.ownedBlobUrl) {
      URL.revokeObjectURL(this.ownedBlobUrl);
      this.ownedBlobUrl = null;
      void audioDb.deleteAudio(trackId);
      cachedAudioStore.deleteAudio(trackId);
    }

    const playerSnapshot = playerState();
    const currentTrack = playerSnapshot.currentTrack;
    const position =
      Number.isFinite(mediaElement.currentTime) && mediaElement.currentTime > 0
        ? Math.round(mediaElement.currentTime * 1000)
        : playerSnapshot.positionMs;
    const canRecover = Boolean(
      currentTrack && currentTrack.id === trackId && this.recoveryCount < 1,
    );

    if (canRecover && currentTrack) {
      this.recoveryCount += 1;
      this.recoveryThresholdMs = position + RECOVERY_HOLD_MS;
      traceLog(
        "yellow",
        "playback",
        `audio error encountered — recovering via cache/stream at ${position}ms`,
      );
      void this.loadAndPlay(currentTrack, position, true);
      return;
    }

    playerState().setStatus("error", message);
    this.onError?.({ trackId, message });
  }

  /** True once the attached stream URL is within 15s of expiry (or past it). */
  private streamExpired(): boolean {
    const expiresAt = this.streamExpiresAt;
    return expiresAt !== null && Date.now() >= expiresAt - EXPIRY_MARGIN_MS;
  }

  public getCurrentTrackId(): NullableText {
    return this.activeTrackId;
  }

  public hasLoadedSourceFor(id: string): boolean {
    const src = this.audio.src;
    return Boolean(
      this.activeTrackId === id &&
      this.boundTrackId === id &&
      (this.audio.currentSrc || src) &&
      src !== window.location.href &&
      !this.audio.error &&
      !this.streamExpired(),
    );
  }

  private refreshRate(rate?: number, pitchPreserved?: boolean): void {
    this.applyPlaybackRateAndPitch(rate, pitchPreserved);
  }

  public applyPlaybackRateAndPitch(r?: number, p?: boolean): void {
    if (!this.audio) return;
    const playerSnapshot = playerState();
    const desiredRate = r ?? playerSnapshot.playbackRate ?? 1;
    const pitchLinked = playerSnapshot.isPitchLinked ?? true;
    const desiredPitch =
      p ??
      (playerSnapshot.isPitchLinked !== undefined
        ? !playerSnapshot.isPitchLinked
        : true);
    const mediaElement = this.audio;

    try {
      mediaElement.playbackRate = desiredRate;
      mediaElement.defaultPlaybackRate = desiredRate;
      mediaElement.preservesPitch = desiredPitch;
    } catch {
      // media element properties are unavailable here
    }

    try {
      const pitchSemitones = playerSnapshot.pitchSemitones ?? 0;
      const isReverbEnabled = playerSnapshot.isReverbEnabled ?? false;
      const eqGains = playerSnapshot.eqGains ?? FLAT_GAINS;
      const isEqEnabled = playerSnapshot.isEqEnabled ?? false;
      const reverbLevel = playerSnapshot.reverbLevel ?? 0.35;
      const pitchActive = !pitchLinked && Math.abs(pitchSemitones) >= 0.05;
      const needsEffects =
        isReverbEnabled || eqIsActive(isEqEnabled, eqGains) || pitchActive;
      if (!needsEffects && !pitchEngine.isAttached()) return;
      pitchEngine.attach(mediaElement);
      pitchEngine.update({
        pitchSemitones,
        isPitchLinked: pitchLinked,
        isReverbEnabled,
        reverbLevel,
        isEqEnabled,
        eqGains,
      });
    } catch (error) {
      console.error("[PlayerRuntime] applyPlaybackRateAndPitch error:", error);
    }
  }

  private clearFadeTimer(): void {
    if (this.fadeTimeout === null) return;
    clearTimeout(this.fadeTimeout);
    this.fadeTimeout = null;
  }

  private fadeVolume(
    targetVolume: number,
    durationMs: number = FADE_MS,
    onComplete?: () => void,
  ): void {
    this.clearFadeTimer();
    const mediaElement = this.audio;
    const startVolume = mediaElement.volume;
    const delta = targetVolume - startVolume;
    const finish = () => {
      mediaElement.volume = clampUnit(targetVolume);
      onComplete?.();
    };
    if (Math.abs(delta) < 0.001 || durationMs <= 0) {
      finish();
      return;
    }

    const fadeStart = performance.now();
    const tick = () => {
      const fadeElapsed = performance.now() - fadeStart;
      const fadeRatio = Math.min(fadeElapsed / durationMs, 1);
      const curve = 0.5 - 0.5 * Math.cos(fadeRatio * Math.PI);
      mediaElement.volume = clampUnit(startVolume + delta * curve);
      if (fadeRatio < 1) {
        // Audio fade ticks independently of display vsync in the background.
        this.fadeTimeout = setTimeout(tick, FADE_STEP_MS);
        return;
      }
      this.fadeTimeout = null;
      finish();
    };
    this.fadeTimeout = setTimeout(tick, FADE_STEP_MS);
  }

  private releaseActiveStream() {
    const release = this.streamReleaser;
    this.streamReleaser = null;
    release?.();
  }

  private watchCompletedStream(trackId: string, stream: ResolvedStream) {
    const { completed: fullSourceJob, needsFullSource: needsUpgrade } = stream;
    if (!fullSourceJob || !needsUpgrade) return;
    void fullSourceJob
      .then((audioBlob) => {
        const stillCurrent =
          this.activeTrackId === trackId && this.audio.src === stream.url;
        if (!stillCurrent) return;
        if (needsUpgrade()) this.promoteFullSource(audioBlob);
      })
      .catch(() => undefined);
  }

  private promoteFullSource(audioBlob: Blob) {
    const audioElement = this.audio;
    const resumeAt = audioElement.currentTime;
    const keepPlaying = !audioElement.paused;
    const mediaUrl = URL.createObjectURL(audioBlob);
    this.resettingElement = true;
    this.releaseActiveStream();
    if (this.ownedBlobUrl) URL.revokeObjectURL(this.ownedBlobUrl);
    this.ownedBlobUrl = mediaUrl;
    audioElement.src = mediaUrl;
    this.refreshRate();
    const settle = () => {
      this.resettingElement = false;
    };
    audioElement.addEventListener(
      "loadedmetadata",
      () => {
        audioElement.currentTime = resumeAt;
        if (!keepPlaying) {
          settle();
          return;
        }
        void audioElement.play().then(settle, settle);
      },
      { once: true },
    );
    traceLog("cyan", "playback", "switched to the fully downloaded source");
  }

  private resetAudioElement() {
    this.resettingElement = true;
    this.streamExpiresAt = null;
    const audioElement = this.audio;
    try {
      this.clearFadeTimer();
      audioElement.pause();
      this.releaseActiveStream();
      if (this.ownedBlobUrl) {
        URL.revokeObjectURL(this.ownedBlobUrl);
        this.ownedBlobUrl = null;
      }
      audioElement.removeAttribute("src");
      audioElement.load();
      this.boundTrackId = null;
    } catch {
      // the element may already be torn down
    } finally {
      this.resettingElement = false;
    }
  }

  // While switching tracks, mute the outgoing source and leave it attached until
  // the incoming one is ready. Clearing the element here caused Chromium to lose
  // the system media session on each skip, so Windows controls / FluentFlyout
  // stopped seeing Air after a track change.
  private silenceForTransition() {
    this.resettingElement = true;
    this.streamExpiresAt = null;
    try {
      this.clearFadeTimer();
      this.audio.pause();
    } catch {
      // pausing a torn down element is harmless
    } finally {
      this.resettingElement = false;
    }
  }

  private setAudioSource(mediaUrl: string, isBlob: boolean, trackId: string) {
    const previousBlob = this.ownedBlobUrl;
    this.audio.src = mediaUrl;
    this.ownedBlobUrl = isBlob ? mediaUrl : null;
    this.boundTrackId = trackId;
    if (previousBlob && previousBlob !== mediaUrl)
      URL.revokeObjectURL(previousBlob);
  }

  public cancelPendingLoad = (): void => {
    this.loadToken += 1;
    this.loadController?.abort();
    this.loadController = null;
    this.cacheLoadAbort?.abort();
    this.cacheLoadAbort = null;
    this.activeTrackId = null;
    this.streamExpiresAt = null;
    this.recoveryCount = 0;
    this.recoveryThresholdMs = null;
    this.resetAudioElement();
    playerState().setStatus("paused");
    traceLog("cyan", "playback", "pending load cancelled");
  };

  public async preloadTrack(track: AudioTrack): Promise<void> {
    if (isLocalId(track.id) || isSavedAudioTrack(track.id)) return;
    if (this.activeTrackId === track.id) return;
    if (this.preloadId === track.id) return;

    const cached = await audioDb.getAudio(track.id);
    if (cached) return;

    this.preloadController?.abort();
    const requestController = new AbortController();
    this.preloadController = requestController;
    this.preloadId = track.id;
    const generation = cachedAudioStore.currentGeneration();

    const job = (async () => {
      try {
        const stream = await resolveStream(track, requestController.signal);
        if (requestController.signal.aborted) return;

        const audioBlob = await this.fetchAudioBlob(
          stream,
          requestController.signal,
        );
        if (!audioBlob || requestController.signal.aborted) return;
        if (generation !== cachedAudioStore.currentGeneration()) return;
        if (!(await this.storeAudioBlob(track, audioBlob, generation))) return;
        const kb = Math.round(audioBlob.size / 1024);
        traceLog(
          "green",
          "preload",
          `preloaded audio: "${track.title}" (${kb} KB)`,
        );
      } catch {
        // preloading is best-effort
      } finally {
        if (this.preloadId === track.id) {
          this.preloadId = null;
          this.preloadJob = null;
          this.preloadController = null;
        }
      }
    })();

    this.preloadJob = job;
    await job;
  }

  public stop(): void {
    void this.cancelPendingLoad();
    void this.updateMediaSessionMetadata(null);
    if (!hasMediaSession()) {
      return;
    }
    try {
      const activeSession = navigator.mediaSession;
      activeSession.playbackState = "none";
    } catch {
      // no supported media APIs here
    }
  }

  public setPendingSeek(targetMs: number): void {
    this.queuedStartMs = targetMs;
    playerState().setPosition(targetMs);
    const src = this.audio.src;
    if (!src || src === window.location.href) return;
    const apply = () => {
      try {
        this.audio.currentTime = targetMs / 1000;
      } catch {
        // media not seekable yet
      }
    };
    this.runWhenSeekable(apply);
  }

  private requestObsolete(
    loadToken: number,
    requestController: AbortController,
  ): boolean {
    return loadToken !== this.loadToken || requestController.signal.aborted;
  }

  private loadErrorText(error: unknown): string {
    if (error instanceof ApiFailure) return error.message;
    if (error instanceof Error) return error.message;
    return makeTranslatorSync(readStoredLocale())("player.failed_start");
  }

  private async finishPendingPreload(trackId: string) {
    if (this.preloadId === trackId && this.preloadJob) {
      await this.preloadJob;
      return;
    }
    if (!this.preloadId || this.preloadId === trackId) return;
    this.preloadController?.abort();
    this.preloadController = null;
    this.preloadId = null;
    this.preloadJob = null;
  }

  public loadAndPlay = async (
    track: AudioTrack,
    beginMs: number = 0,
    skipCache: boolean = false,
  ) => {
    this.clearFadeTimer();
    this.queuedStartMs = beginMs;
    const loadToken = ++this.loadToken;
    const isNewTrack = this.activeTrackId !== track.id;

    if (isNewTrack) {
      this.recoveryCount = 0;
      this.recoveryThresholdMs = null;
    }

    await this.finishPendingPreload(track.id);

    this.loadController?.abort();
    const requestController = new AbortController();
    this.loadController = requestController;

    this.cacheLoadAbort?.abort();
    const cacheController = new AbortController();
    this.cacheLoadAbort = cacheController;

    const playerSnapshot = playerState();
    playerSnapshot.applyTrackAudioSettings(track.id, isNewTrack);
    this.activeTrackId = track.id;
    this.loadBeganAt = performance.now();
    void this.updateMediaSessionMetadata(track);

    playerSnapshot.setStatus("loading", null);
    playerSnapshot.setPosition(beginMs > 0 ? beginMs : 0);
    this.silenceForTransition();

    try {
      const cachedAudio =
        skipCache || isSavedAudioTrack(track.id)
          ? null
          : await audioDb.getAudio(track.id);
      if (this.requestObsolete(loadToken, requestController)) return;

      const cachedBlob = cachedAudio?.blob;
      const validCache =
        Boolean(cachedBlob) &&
        cachedBlob!.size > 0 &&
        (!cachedBlob!.type || cachedBlob!.type.startsWith("audio/"));

      if (cachedAudio && !validCache) {
        void audioDb.deleteAudio(track.id);
        cachedAudioStore.deleteAudio(track.id);
      }

      if (cachedAudio && validCache) {
        await this.playFromCache(
          track,
          cachedAudio,
          beginMs,
          loadToken,
          requestController,
        );
        return;
      }

      await this.playFromStream(
        track,
        beginMs,
        loadToken,
        requestController,
        cacheController.signal,
      );
    } catch (caught) {
      if (this.requestObsolete(loadToken, requestController)) return;

      if (caught instanceof DOMException && caught.name === "AbortError") {
        return;
      }

      if (caught instanceof DOMException && caught.name === "NotAllowedError") {
        traceLog("yellow", "playback", AUTOPLAY_BLOCKED_TEXT);
        playerState().setStatus("paused");
        return;
      }

      if (
        isBotGateError(caught) &&
        !youtubeHasSession() &&
        !youtubeSignInDeclined() &&
        wantsSignInPrompt()
      ) {
        traceLog("yellow", "playback", "youtube sign-in required, pausing");
        playerState().setStatus("paused");
        askYoutubeSignIn();
        return;
      }

      const failureText = this.loadErrorText(caught);
      console.error("[LoadAndPlayError]", track.id, caught);
      traceLog("red", "playback", `failed: ${failureText}`);
      playerState().setStatus("error", failureText);
      this.onError?.({ trackId: track.id, message: failureText });
    }
  };

  private async playFromCache(
    track: AudioTrack,
    cachedAudio: NonNullable<Awaited<ReturnType<typeof audioDb.getAudio>>>,
    startPositionMs: number,
    loadToken: number,
    requestController: AbortController,
  ) {
    const originInfo = readStreamOrigin(track.id);
    const audioBlob = cachedAudio.blob;
    const bytes = cachedAudio.byteSize ?? audioBlob.size;
    this.firstByteLatencyMs = Math.round(performance.now() - this.loadBeganAt);
    this.activeStreamInfo = {
      trackId: track.id,
      videoId: originInfo?.resolvedVideoId ?? videoIdFor(track.id),
      source: originInfo?.source ?? "cache",
      clientName: originInfo?.clientName ?? null,
      tvAuth: originInfo?.tvAuth ?? false,
      standIn: originInfo?.standIn ?? false,
      fromCache: true,
      cacheBytes: bytes,
      mimeType: originInfo?.mimeType ?? (audioBlob.type || null),
      codec: originInfo?.codec ?? null,
      bitrate: originInfo?.bitrate ?? null,
      itag: originInfo?.itag ?? null,
      contentLength: bytes,
      requestedAtMs: originInfo?.requestedAtMs ?? Date.now(),
    };
    this.streamExpiresAt = null;
    void audioDb.putTrack(track);
    const objectUrl = URL.createObjectURL(audioBlob);
    this.setAudioSource(objectUrl, true, track.id);
    this.prepareAttachedSource(loadToken, startPositionMs);
    const cacheKb = Math.round(cachedAudio.byteSize / 1024);
    traceLog(
      "cyan",
      "playback",
      `audio cache hit for "${track.title}" (${cacheKb} KB)`,
    );

    const latency = await this.completeAttachedLoad(
      loadToken,
      requestController,
    );
    if (latency === null) return;
    recordNowPlaying(track, true, latency);
  }

  private async playFromStream(
    track: AudioTrack,
    startPositionMs: number,
    loadToken: number,
    requestController: AbortController,
    cacheSignal: AbortSignal,
  ) {
    const requestedAtMs = Date.now();
    const resolved = await resolveStream(track, requestController.signal, {
      progressive: true,
    });
    this.firstByteLatencyMs = Math.round(performance.now() - this.loadBeganAt);

    if (this.requestObsolete(loadToken, requestController)) {
      resolved.release?.();
      const supersededMessage = `superseded before stream ready (${track.title})`;
      traceLog("yellow", "playback", supersededMessage);
      return;
    }

    const resolvedCodec = resolved.codec;
    const resolvedBitrate = resolved.bitrate;
    this.activeStreamInfo = {
      trackId: track.id,
      videoId: resolved.resolvedVideoId ?? videoIdFor(track.id),
      source: resolved.source ?? "youtube",
      clientName: resolved.clientName ?? null,
      tvAuth: Boolean(resolved.tvAuth),
      standIn: Boolean(resolved.standIn),
      fromCache: false,
      cacheBytes: null,
      mimeType: resolved.mimeType || null,
      codec: resolved.codec || null,
      bitrate: resolved.bitrate || null,
      itag: resolved.itag ?? null,
      contentLength: resolved.contentLength ?? resolved.blob?.size ?? null,
      requestedAtMs,
    };
    this.streamExpiresAt = resolved.expiresAtMs;
    traceLog("cyan", "playback", `resolved stream for ${track.title}`);
    this.releaseActiveStream();
    const mediaUrl = resolved.blob
      ? URL.createObjectURL(resolved.blob)
      : resolved.url;
    this.setAudioSource(mediaUrl, Boolean(resolved.blob), track.id);
    this.streamReleaser = resolved.release ?? null;
    this.watchCompletedStream(track.id, resolved);
    this.prepareAttachedSource(loadToken, startPositionMs);
    traceLog(
      "green",
      "playback",
      `stream attached: ${resolvedCodec} ${resolvedBitrate} bps (${track.title})`,
    );

    const latency = await this.completeAttachedLoad(
      loadToken,
      requestController,
    );
    if (latency === null) return;
    if (loadToken === this.loadToken) {
      this.persistInBackground(track, resolved, cacheSignal);
    }
    recordNowPlaying(track, false, latency);
  }

  private prepareAttachedSource(loadToken: number, startPositionMs: number) {
    const mediaElement = this.audio;
    mediaElement.volume = 0;
    mediaElement.load();
    this.refreshRate();
    const target =
      this.queuedStartMs > 0 ? this.queuedStartMs : startPositionMs;
    this.seekAfterMetadata(loadToken, target);
  }

  private async completeAttachedLoad(
    loadToken: number,
    requestController: AbortController,
  ): Promise<number | null> {
    await this.awaitPlayable();
    if (this.requestObsolete(loadToken, requestController)) return null;
    return this.startWithFadeIn(loadToken);
  }

  /** Resolves once the attached source can play, or after a 3s grace period. */
  private awaitPlayable(): Promise<void> {
    const mediaElement = this.audio;
    if (mediaElement.readyState >= 3) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        mediaElement.removeEventListener("canplay", finish);
        mediaElement.removeEventListener("error", finish);
        resolve();
      };
      const timeout = setTimeout(finish, PLAYABLE_TIMEOUT_MS);
      mediaElement.addEventListener("canplay", finish, { once: true });
      mediaElement.addEventListener("error", finish, { once: true });
    });
  }

  /** Starts the attached source, fades in when still current, and returns the start latency. */
  private async startWithFadeIn(loadToken: number): Promise<number> {
    await this.audio.play();
    const latencyMs = Math.round(performance.now() - this.loadBeganAt);
    if (loadToken === this.loadToken) {
      const playerSnapshot = playerState();
      playerSnapshot.setStatus("playing");
      this.fadeVolume(playerSnapshot.volume, FADE_MS);
    }
    return latencyMs;
  }

  private seekAfterMetadata(loadToken: number, seekMs: number) {
    if (seekMs <= 0) return;
    const apply = () => {
      if (loadToken !== this.loadToken) return;
      try {
        this.audio.currentTime = seekMs / 1000;
      } catch {
        // metadata is not available for seeking yet
      }
    };
    this.runWhenSeekable(apply);
  }

  private runWhenSeekable(action: () => void): void {
    const audioElement = this.audio;
    try {
      if (audioElement.readyState >= 1) {
        action();
      } else {
        audioElement.addEventListener("loadedmetadata", action, { once: true });
      }
    } catch {
      // seek setup can fail before metadata exists
    }
  }

  public pause() {
    const loadToken = ++this.loadToken;
    this.loadController?.abort();
    this.loadController = null;
    playerState().setStatus("paused");
    traceLog("cyan", "audio", "pause requested (fading out)");

    this.fadeVolume(0, FADE_MS, () => {
      if (loadToken !== this.loadToken) return;
      this.audio.pause();
    });
  }

  public resume() {
    const loadToken = ++this.loadToken;
    this.loadController?.abort();
    this.loadController = null;

    const playerSnapshot = playerState();
    const targetVolume = playerSnapshot.volume;
    playerSnapshot.setStatus("playing");
    pitchEngine.resumeContext();
    this.refreshRate();
    traceLog("cyan", "audio", "resume requested (fading in)");

    const currentTrack = playerState().currentTrack;
    const mediaElement = this.audio;
    const src = mediaElement.src;
    const sourceReady =
      Boolean(src) &&
      src !== window.location.href &&
      !this.streamExpired() &&
      !mediaElement.error;

    if (!sourceReady && currentTrack) {
      void this.loadAndPlay(currentTrack, playerState().positionMs);
      return;
    }

    if (!mediaElement.paused) {
      this.fadeVolume(targetVolume, FADE_MS);
      return;
    }

    mediaElement.volume = 0;
    void mediaElement
      .play()
      .then(() => {
        if (loadToken !== this.loadToken) return;
        this.fadeVolume(targetVolume, FADE_MS);
      })
      .catch((error) => {
        if (loadToken !== this.loadToken) return;
        this.onResumeFailure(error, currentTrack);
      });
  }

  private onResumeFailure(
    reason: { name?: string },
    currentTrack: AudioTrack | null,
  ) {
    if (reason.name === "NotAllowedError") {
      traceLog("yellow", "audio", "play blocked — waiting for user gesture");
      playerState().setStatus("paused");
      return;
    }
    if (reason.name === "AbortError") return;
    traceLog("red", "audio", `play failed: ${String(reason)}`);
    if (currentTrack && this.recoveryCount < 1) {
      this.recoveryCount += 1;
      traceLog("yellow", "playback", RESUME_RECOVERY_TEXT);
      void this.loadAndPlay(currentTrack, playerState().positionMs, true);
      return;
    }
    playerState().setStatus("paused");
  }

  public seek(targetMs: number): void {
    const src = this.audio.src;
    if (!src || src === window.location.href) return;
    const apply = () => {
      try {
        this.audio.currentTime = targetMs / 1000;
      } catch {
        // seeking can fail until enough media is available
      }
    };
    this.runWhenSeekable(apply);
  }

  private async fetchAudioBlob(
    sourceStream: ResolvedStream,
    abortSignal: AbortSignal,
  ): Promise<Blob | null> {
    if (sourceStream.blob) return sourceStream.blob;
    if (sourceStream.completed) return sourceStream.completed;
    const fetchStart = performance.now();
    const bytes = await fetchAudioBytes(sourceStream.url, {
      contentLength: sourceStream.contentLength,
      signal: abortSignal,
    });
    if (!bytes || abortSignal.aborted) return null;
    const resolvedMime = sourceStream.mimeType || "audio/webm";
    const cacheableMime =
      resolvedMime.startsWith("audio/") || resolvedMime.startsWith("video/");
    if (!cacheableMime) return null;
    if (!isStandaloneFile(bytes.subarray(0, 16))) {
      traceLog("yellow", "download", NOT_CACHEABLE_MESSAGE);
      return null;
    }
    const elapsedMs = Math.round(performance.now() - fetchStart);
    const transferMode = sourceStream.contentLength
      ? "chunked"
      : "single request";
    const kb = Math.round(bytes.byteLength / 1024);
    traceLog(
      "cyan",
      "download",
      `${kb} KB in ${elapsedMs}ms (${transferMode})`,
    );
    return new Blob([bytes], { type: resolvedMime });
  }

  /** Stores the track metadata first, then hands the audio audioBlob to the cache. */
  private async storeAudioBlob(
    track: AudioTrack,
    audioBlob: Blob,
    generation: number,
  ): Promise<boolean> {
    // Metadata first: saving the audio tells the cached songs list to reload.
    await audioDb.putTrack(track);
    return cachedAudioStore.saveAudioBlob(
      track.id,
      audioBlob,
      audioBlob.type,
      generation,
    );
  }

  private readBufferedRanges(currentTimeSec: number) {
    const measurement = {
      bufferedStartSec: 0,
      bufferedEndSec: 0,
      bufferAheadSec: 0,
    };
    try {
      const bufferedRanges = this.audio.buffered;
      if (!bufferedRanges || bufferedRanges.length === 0) return measurement;
      measurement.bufferedStartSec = bufferedRanges.start(0);
      measurement.bufferedEndSec = bufferedRanges.end(
        bufferedRanges.length - 1,
      );
      for (let index = 0; index < bufferedRanges.length; index += 1) {
        const rangeStart = bufferedRanges.start(index);
        const rangeEnd = bufferedRanges.end(index);
        const coversPlayhead =
          currentTimeSec >= rangeStart - BUFFER_SLACK_SEC &&
          currentTimeSec <= rangeEnd + BUFFER_SLACK_SEC;
        if (coversPlayhead) {
          measurement.bufferAheadSec = Math.max(0, rangeEnd - currentTimeSec);
          break;
        }
      }
    } catch {
      // ignore invalid buffered bufferedRanges
    }
    return measurement;
  }

  public getNerdStats(): NerdStatsSnapshot {
    const playerSnapshot = playerState();
    const audioElement = this.audio;
    const track = playerSnapshot.currentTrack;
    const meta =
      this.activeStreamInfo &&
      (!track || this.activeStreamInfo.trackId === track.id)
        ? this.activeStreamInfo
        : null;
    const info: Partial<RuntimeStreamInfo> = meta ?? {};
    const currentTimeSec = Number.isFinite(audioElement.currentTime)
      ? audioElement.currentTime
      : 0;
    const durationSec = Number.isFinite(audioElement.duration)
      ? audioElement.duration
      : (playerSnapshot.durationMs || 0) / 1000;
    const buffered = this.readBufferedRanges(currentTimeSec);
    const audioContext = pitchEngine.getContext();

    const trackId = track?.id ?? this.activeTrackId;
    const videoId = info.videoId ?? (track?.id ? videoIdFor(track.id) : null);
    const source = info.source ?? null;
    const clientName = info.clientName ?? null;
    const tvAuth = info.tvAuth ?? false;
    const standIn = info.standIn ?? false;
    const fromCache = info.fromCache ?? false;
    const cacheBytes = info.cacheBytes ?? null;
    const mimeType = info.mimeType ?? null;
    const codec = info.codec ?? null;
    const bitrate = info.bitrate ?? null;
    const itag = info.itag ?? null;
    const contentLength = info.contentLength ?? null;
    const requestedAtMs = info.requestedAtMs ?? null;

    return {
      trackId,
      videoId,
      source,
      clientName,
      tvAuth,
      youtubeSignedIn: youtubeHasSession(),
      standIn,
      fromCache,
      cacheBytes,
      mimeType,
      codec,
      bitrate,
      itag,
      contentLength,
      requestedAtMs,
      ttfbMs: this.firstByteLatencyMs,
      expiresAtMs: this.streamExpiresAt,
      recoveryAttempts: this.recoveryCount,
      currentTimeSec,
      durationSec,
      readyState: audioElement.readyState,
      networkState: audioElement.networkState,
      bufferedStartSec: buffered.bufferedStartSec,
      bufferedEndSec: buffered.bufferedEndSec,
      bufferAheadSec: buffered.bufferAheadSec,
      volume: playerSnapshot.volume,
      playbackRate: playerSnapshot.playbackRate,
      pitchSemitones: playerSnapshot.pitchSemitones,
      isPitchLinked: playerSnapshot.isPitchLinked,
      isEqEnabled: playerSnapshot.isEqEnabled,
      isReverbEnabled: playerSnapshot.isReverbEnabled,
      audioOutputDeviceId: playerSnapshot.audioOutputDeviceId,
      audioContextState: audioContext ? audioContext.state : "bypass",
      audioContextSampleRate: audioContext ? audioContext.sampleRate : null,
      isBlobUrl: Boolean(this.ownedBlobUrl),
    };
  }

  private persistInBackground(
    track: AudioTrack,
    stream: ResolvedStream,
    abortSignal: AbortSignal,
  ) {
    if (isLocalId(track.id) || isSavedAudioTrack(track.id)) return;
    const durationMs = track.durationMs;
    if (durationMs && durationMs > MAX_BACKGROUND_CACHE_MS) return;
    const generation = cachedAudioStore.currentGeneration();
    void (async () => {
      try {
        const audioBlob = await this.fetchAudioBlob(stream, abortSignal);
        if (!audioBlob || abortSignal.aborted) return;
        if (generation !== cachedAudioStore.currentGeneration()) return;
        if (!(await this.storeAudioBlob(track, audioBlob, generation))) return;
        const kb = Math.round(audioBlob.size / 1024);
        traceLog(
          "green",
          "playback",
          `background cached: ${track.title} (${kb} KB)`,
        );
      } catch {
        // background caching is best-effort
      }
    })();
  }
}

export const playerRuntime = hasWindow() ? new PlayerRuntime() : null;
