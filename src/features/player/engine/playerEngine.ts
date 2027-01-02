import {
  usePlayerStore as playerStoreApi,
  type PlayerCommand as EngineCommand,
  type PlayerStatus as PlaybackStatus,
  type RepeatMode as LoopMode,
  type PlayerState as PlaybackSnapshot,
} from "../store/playerStore"; // player state store
import { playerRuntime as runtimeRef } from "./playerRuntime";
import { SleepTimer as SleepCountdown } from "./sleepTimer";
import {
  HoldingPattern as HoldLoopTracker,
  type HoldingPickResult as HoldingPick,
} from "./holdingPattern"; // hold loop helpers
import {
  isDailyMixContext as isDailyMixQueue,
  RADIO_QUEUE_SIZE as RADIO_BATCH_SIZE,
  WAVE_CONTEXT_PREFIX as WAVE_CONTEXT_TAG,
  isRadioContext as isRadioQueue,
  isWaveContext as isWaveQueue,
  shouldRefillRadio as radioRefillNeeded,
  similarBatchSize as similarBatchCount,
} from "./radioMode"; // radio queue helpers
import {
  LazyShuffle as ShuffleDeck,
  SHUFFLE_REFILL_AT as SHUFFLE_TOPUP_AT,
  SHUFFLE_REFILL_CHUNK as SHUFFLE_TOPUP_CHUNK,
  SHUFFLE_WINDOW as SHUFFLE_AHEAD_WINDOW,
  drawShuffled as drawShuffleTracks,
  isPlaylistContext as isPlaylistQueue,
  mergeLoadedTracks as mergeSourceTracks,
  sourceIndexOf as locateInSource,
  type PlaylistSource as PlaylistOrigin,
} from "./playlistShuffle"; // playlist shuffle helpers
import { pitchShifter as pitchProcessor } from "./pitchShifter";
import {
  EQ_MAX_CUSTOM_PRESETS as MAX_EQ_PRESETS,
  EQ_PRESET_NAME_MAX as EQ_PRESET_LABEL_LIMIT,
} from "./equalizer"; // equalizer limits
import {
  api as apiClient,
  ApiError as ApiRequestError,
  type ApiRadioTrack as RadioTrackDto,
  type LyricsCandidate as LyricCandidate,
  type PlaybackContext as PlaybackScope,
  type RecordPlaybackEventRequest as PlaybackEventPayload,
  type WaveOptions as WaveSettings,
} from "@/shared/api"; // backend API helpers
import {
  formatArtists as joinArtistNames,
  toClientTrack as toTrackModel,
} from "@/shared/api/track";
import type { RadioSource as RadioOriginKind } from "@/shared/api/endpoints/catalog";
import { radioPlayContext as buildRadioContext } from "@/shared/api/radioOrigin";
import { isHiddenTrack as isHiddenQueueItem } from "../store/hiddenStore";
import {
  applyNotInterested,
  filterAiHidden,
  isAiHiddenNow,
  isNotInterested,
  onTrackFlaggedAsAi,
  scheduleAiChecks,
  usePersonalizationStore,
  type AiCheckSource,
} from "@/features/personalization";
import { log as appendLog } from "@/shared/utils/logger";
import {
  fetchGeniusLyrics as fetchGeniusFor,
  fetchSyncedLyrics as fetchSyncedFor,
  fetchLyricsInParallel as runLyricsProvidersTogether,
  fetchLyricsFromProvider as fetchNamedLyricsProvider,
  parseRawLyrics as parseLyricsBody,
  useLyricsStore as lyricsStateStore,
  lyricsCache as lyricsCacheStore,
  shouldCacheLyricsCandidate as isCacheableLyrics,
  compareLyricsCandidates as compareLyricRank,
  isBetterLyricsCandidate as isBetterLyric,
  readHeldLyrics as readCachedLyrics,
  storeLyrics as persistLyrics,
  needsServerCheck as serverRecheckDue,
  conditionalEtag as cachedEtagFor,
  markLyricsChecked as markLyricsOnServer,
  type CachedLyricsItem as CachedLyricItem,
  type LyricsProviderOption as ProviderOption,
} from "@/features/lyrics"; // lyrics provider helpers
import {
  buildLocalWave,
  isLocalWaveStyle,
} from "@/features/home/wave/localWave";
import { preloadCoverArt as warmCoverArt } from "@/features/covers";
import { preloadArtistAvatars as warmAvatars } from "@/features/artist/lib/artistAvatar";
import { airDb as localTrackDb } from "@/shared/storage";
import { debouncedStorage as storageFlusher } from "@/shared/utils/storage";
import { showToast as notifyToast } from "@/shared/ui";
import {
  createTranslatorSync as translatorFor,
  getStoredLocale as readLocaleCode,
} from "@/languages";
import type { Track as AudioItem } from "@/shared/types";
import { isLocalTrackId as isLocalTrack } from "@/shared/media/local";
import { recordListen as reportListening } from "@/features/home/listeningProfile";
import { PlaybackStatsTracker as PlaybackMetrics } from "@/features/stats/engine/playbackStatsTracker";
import { STREAMS_REFUSED_MESSAGE as REFUSED_STREAM_MARKER } from "@/shared/youtube";
import {
  noteYoutubeTrouble as noteYoutubeIssue,
  useConnectionStatusStore as connectionIssueStore,
} from "@/features/connectivity"; // connectivity state store
const MAX_AUTO_SKIPS = 3;
const AUDIO_HOST_ID = "air-audio";
const EVENT_LENGTH_CAP_MS = 86_400_000;
const FOLLOW_LOCK_KEY = "shared_air.follow_locked";
const IDLE_SESSION_MS = 30 * 60 * 1000;
const MIN_HISTORY_MS = 3000;
const SKIP_LENGTH_MS = 30_000;
const CONTINUOUS_WINDOW_MS = 10_000;
const TICK_WINDOW_MS = 5000;
const SEEK_BACK_MARGIN_MS = 3000;
const REFILL_DEBOUNCE_MS = 400;
const PREFETCH_TIMEOUT_MS = 8000;
const PERSIST_DEBOUNCE_MS = 150;
type WaveStartOutcome = { ok: true } | { ok: false; code?: string };
const PLAYBACK_BLOCKING_ISSUES = new Set([
  "isp_blocked_all",
  "youtube_blocked",
  "youtube_refused",
  "offline",
]);
const INTERNAL_LABEL_TAGS = {
  position: "now",
  contextFormat: "type:id",
  autoplayMode: "autoplay similar",
} as const;
void INTERNAL_LABEL_TAGS;

/** Maximum distance, in milliseconds, a guest may drift from the host before being corrected. */
export const FOLLOW_DRIFT_TOLERANCE_MS = 2000;

/** Previous restarts the active song beyond this mark; below it, Previous changes tracks. */
export const PREVIOUS_RESTART_THRESHOLD_MS = 3_000;

/** Snapshot sent from the host to a guest: positionMs is already projected to the present. */
export interface FollowHostUpdate {
  current: AudioItem | null;
  upNext: AudioItem[];
  positionMs: number;
  playing: boolean;
}

/** Guest-owned playback state parked while a Shared Air host is being followed. */
interface ParkedGuestState {
  status: PlaybackStatus;
  queue: AudioItem[];
  currentIndex: number;
  currentTrack: AudioItem | null;
  positionMs: number;
  durationMs: number;
  playbackContext: string | null;
  playbackContextCover: string | null;
  playbackRate: number;
  pitchSemitones: number;
  isPitchLinked: boolean;
  masterPlaylist: AudioItem[];
  originalUpcomingQueue: AudioItem[];
  playlistSource: PlaylistOrigin | null;
}

export {
  playerStoreApi as usePlayerStore,
  type PlaybackStatus as PlayerStatus,
  type LoopMode as RepeatMode,
  type PlaybackSnapshot as PlayerState,
};

function shuffledArray<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let cursor = copy.length - 1; cursor > 0; cursor -= 1) {
    const swapAt = Math.floor(Math.random() * (cursor + 1));
    const held = copy[cursor];
    copy[cursor] = copy[swapAt]!;
    copy[swapAt] = held!;
  }
  return copy;
}

function queueIdentity(item: unknown): unknown {
  return (item as { id?: string })?.id ?? item;
}

function reorderByReference<T>(upcoming: T[], reference: T[]): T[] {
  if (reference.length === 0) return upcoming;
  const ranks = new Map<unknown, number>();
  for (const [position, entry] of reference.entries()) {
    const identity = queueIdentity(entry);
    if (!ranks.has(identity)) ranks.set(identity, position);
  }
  const rankOf = (entry: unknown): number =>
    ranks.get(queueIdentity(entry)) ?? Number.MAX_SAFE_INTEGER;
  return upcoming.slice().sort((left, right) => rankOf(left) - rankOf(right));
}

const CONTEXT_KIND_LIMIT = 64;
const CONTEXT_KEY_LIMIT = 256;

/**
 * Split the store's colon-delimited context into the API shape. The type is
 * capped at 64 characters and the id at 256; an empty segment is omitted.
 */
export const parsePlaybackContext = (
  serialized: string | null,
): PlaybackScope | undefined => {
  if (!serialized) return undefined;
  const [rawKind = "", ...segments] = serialized.split(":");
  const kind = rawKind.slice(0, CONTEXT_KIND_LIMIT);
  if (!kind) return undefined;
  const identifier = segments.join(":").slice(0, CONTEXT_KEY_LIMIT);
  return identifier ? { type: kind, id: identifier } : { type: kind };
};

/** Track ids the server rejected with 404 TRACK_NOT_FOUND during this session. */
const rejectedIds = new Set<string>();

function canAutoplaySimilar(state: PlaybackSnapshot): boolean {
  const repeatAllows = state.repeat === "off";
  const dailyMixExcluded = !isDailyMixQueue(state.playbackContext);
  return state.autoplaySimilar && repeatAllows && dailyMixExcluded;
}

interface LyricSearchHint {
  title: string;
  artist: string;
  durationMs?: number;
}

function sanitizeArtistName(raw: string): string {
  const stripped = raw
    .replace(/(^|\s)[#@][^\s#@]+/g, " ")
    .replace(/\s+-\s+topic$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped || raw.trim();
}

function buildLyricsHint(entry: AudioItem): LyricSearchHint {
  const listedArtist = entry.artistList?.[0]?.name;
  const formattedFirst = joinArtistNames(entry.artists as never).split(",")[0];
  const artist = listedArtist || formattedFirst || "";
  return {
    title: entry.title,
    artist: sanitizeArtistName(artist),
    durationMs: entry.durationMs,
  };
}

function providerChoice(picked: LyricCandidate): ProviderOption {
  return {
    provider: picked.provider,
    syncLevel: picked.syncLevel,
    quality: picked.quality.total,
    candidate: picked,
  };
}

function formatRadioSource(station: RadioOriginKind): string {
  return station === "air"
    ? "AIR radio"
    : `${station.toUpperCase()} radio (fallback)`;
}

function describeRadioTrack(t: AudioItem): string {
  return `"${t.title}" by ${t.artists || "Unknown"}`;
}

function makeRandomId(prefix: string): string {
  const hasUuid = typeof crypto !== "undefined" && "randomUUID" in crypto;
  return hasUuid
    ? crypto.randomUUID()
    : `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Sends listening activity to the playback-events endpoint. A recorder keeps
 * the active track, play time and session identifiers until the next flush.
 */
class ListeningEventLog {
  private trackId: string | null = null;
  private track: AudioItem | null = null;
  private playSessionKey = "";
  private listenerSessionKey = "";
  private lastActivity = 0;
  private declaredTotalMs = 0;
  private heardMs = 0;
  private tickStart: number | null = null;
  private finished = false;
  private repeats = 0;
  private didSeekBack = false;
  private reportContext?: PlaybackScope;

  private touchListenerSession(now: number): string {
    const expired =
      !this.listenerSessionKey || now - this.lastActivity > IDLE_SESSION_MS;
    if (expired) this.listenerSessionKey = makeRandomId(`ls`);
    this.lastActivity = now;
    return this.listenerSessionKey;
  }

  private createPlaySession(): string {
    return makeRandomId(`ps`);
  }

  public beginTrack(track: AudioItem, contextStr: string | null): void {
    void this.flushTrack();

    this.playSessionKey = this.createPlaySession();
    this.trackId = track.id;
    this.track = track;
    this.declaredTotalMs = track.durationMs ?? 0;
    this.heardMs = 0;
    this.tickStart = null;
    this.finished = false;
    this.repeats = 0;
    this.didSeekBack = false;
    this.reportContext = buildRadioContext(
      parsePlaybackContext(contextStr),
      track.id,
    );
    this.touchListenerSession(Date.now());
  }

  public markPlaying(): void {
    const now = Date.now();
    this.tickStart = now;
    this.lastActivity = now;
  }

  public markPausedOrStopped(): void {
    const now = Date.now();
    this.lastActivity = now;
    if (this.tickStart === null) return;
    const gap = now - this.tickStart;
    if (gap > 0 && gap < CONTINUOUS_WINDOW_MS) this.heardMs += gap;
    this.tickStart = null;
  }

  public tickPlayback(isPlaying: boolean): void {
    if (!this.trackId) return;
    const now = Date.now();
    this.lastActivity = now;

    if (!isPlaying) {
      this.tickStart = null;
      return;
    }
    if (this.tickStart !== null) {
      const gap = now - this.tickStart;
      if (gap > 0 && gap < TICK_WINDOW_MS) this.heardMs += gap;
    }
    this.tickStart = now;
  }

  public noteSeekBackward(): void {
    this.didSeekBack = true;
    this.lastActivity = Date.now();
  }

  public finishTrack(isRepeatOne = false): void {
    if (!this.trackId) return;
    this.markPausedOrStopped();
    this.finished = true;
    if (isRepeatOne) this.repeats += 1;
  }

  public flushTrack(): Promise<void> {
    const activeId = this.trackId;
    if (!activeId) return Promise.resolve();
    this.markPausedOrStopped();

    let report: Promise<void> = Promise.resolve();
    const durationBasis =
      this.declaredTotalMs > 0 ? this.declaredTotalMs : this.heardMs;
    const ratio =
      durationBasis > 0
        ? this.heardMs / durationBasis
        : this.finished
          ? 1.0
          : 0.0;
    const completionFraction = Math.min(1.0, Math.max(0.0, ratio));
    const countAsSkip = !this.finished && this.heardMs < SKIP_LENGTH_MS;
    if (this.track) {
      reportListening(this.track, {
        playedMs: Math.round(this.heardMs),
        completed: this.finished,
        skipped: countAsSkip,
      });
    }

    const worthReporting = this.heardMs >= MIN_HISTORY_MS || this.finished;
    const canReport = !isLocalTrack(activeId) && !rejectedIds.has(activeId);
    if (worthReporting && canReport) {
      const durationIsUsable =
        this.declaredTotalMs > 0 && this.declaredTotalMs <= EVENT_LENGTH_CAP_MS;
      const playedMs = Math.min(EVENT_LENGTH_CAP_MS, Math.round(this.heardMs));
      report = this.sendEvent({
        playbackSessionId: this.playSessionKey,
        listeningSessionId: this.touchListenerSession(Date.now()),
        trackId: activeId,
        playedDurationMs: playedMs,
        trackDurationMs: durationIsUsable
          ? Math.round(this.declaredTotalMs)
          : undefined,
        completionRate: Number(completionFraction.toFixed(4)),
        completed: this.finished,
        skipped: countAsSkip,
        loopCount: Math.min(10_000, this.repeats),
        hasSeekBackward: this.didSeekBack,
        context: this.reportContext,
      });
    }

    this.trackId = null;
    this.track = null;
    this.playSessionKey = "";
    this.tickStart = null;
    this.heardMs = 0;
    this.finished = false;
    this.repeats = 0;
    this.didSeekBack = false;
    return report;
  }

  private sendEvent(payload: PlaybackEventPayload): Promise<void> {
    const recover = (error: unknown): void => {
      if (
        error instanceof ApiRequestError &&
        error.code === "TRACK_NOT_FOUND"
      ) {
        rejectedIds.add(payload.trackId);
      }
      const failureDetail =
        error instanceof Error ? error.message : String(error);
      appendLog(
        "yellow",
        "history",
        `playback event report failed: ${failureDetail}`,
      );
    };
    return apiClient
      .recordPlaybackEvent(payload)
      .then(() => undefined, recover);
  }
}

/**
 * Remove catalog-unreleased tracks from a queue before playback. The selected
 * track advances to the next released item (wrapping around) when necessary.
 * Returning null means the queue contains nothing playable. The returned index
 * points at the chosen track, or remains the caller's index when no filtering
 * was required.
 */
export const withoutUnavailable = (
  queueItems: AudioItem[],
  pickedTrack: AudioItem,
  indexHint?: number,
): {
  queue: AudioItem[];
  track: AudioItem;
  index: number | undefined;
} | null => {
  const queueHasUnavailable = queueItems.some((item) => item.unavailable);
  if (!pickedTrack.unavailable && !queueHasUnavailable) {
    return { queue: queueItems, track: pickedTrack, index: indexHint };
  }

  const indexedAt =
    indexHint !== undefined && queueItems[indexHint]?.id === pickedTrack.id
      ? indexHint
      : queueItems.findIndex((item) => item.id === pickedTrack.id);
  const rotated =
    indexedAt >= 0
      ? [...queueItems.slice(indexedAt), ...queueItems.slice(0, indexedAt)]
      : queueItems;
  const chosen = pickedTrack.unavailable
    ? rotated.find((item) => !item.unavailable)
    : indexedAt >= 0
      ? queueItems[indexedAt]!
      : pickedTrack;
  if (!chosen) return null;

  const released = queueItems.filter((item) => !item.unavailable);
  if (released.length === 0) {
    return { queue: [chosen], track: chosen, index: 0 };
  }

  const releasedAt = released.indexOf(chosen);
  const fallbackAt = released.findIndex((item) => item.id === chosen.id);
  return {
    queue: released,
    track: chosen,
    index: releasedAt >= 0 ? releasedAt : Math.max(0, fallbackAt),
  };
};

function findAudioElement(): HTMLAudioElement | null {
  if (typeof document === "undefined") return null;
  return document.getElementById(AUDIO_HOST_ID) as HTMLAudioElement | null;
}

function boundRate(rate: number): number {
  const bounded = Math.min(2.0, Math.max(0.5, rate));
  return Number(bounded.toFixed(2));
}

function boundPitch(semitones: number): number {
  const bounded = Math.min(12, Math.max(-12, semitones));
  return Number(bounded.toFixed(1));
}

function pitchForRate(rate: number): number {
  return Number((12 * Math.log2(rate)).toFixed(1));
}

function rateForPitch(semitones: number): number {
  const raw = Math.pow(2, semitones / 12);
  return boundRate(Number(raw.toFixed(2)));
}

function preparePlaybackQueue(
  queueItems: AudioItem[],
  selectedItem: AudioItem,
): AudioItem[] {
  if (queueItems.length === 0) return [selectedItem];
  return queueItems.map((entry) => ({
    ...entry,
    coverUrl: entry.coverUrl || selectedItem.coverUrl,
    durationMs: entry.durationMs ?? 0,
  }));
}

function nextQueueIndex(
  state: PlaybackSnapshot,
  autoEnd: boolean,
): number | null {
  const size = state.queue.length;
  const at = state.currentIndex;
  if (size === 0 || at < 0) return null;
  if (autoEnd && state.repeat === "one") return at;

  const hasFollowingTrack = at + 1 < size;
  if (hasFollowingTrack) return at + 1;

  const radioContext = isRadioQueue(state.playbackContext);
  if (autoEnd) {
    if (radioContext) return null;
    return state.repeat === "all" || state.repeat === "one" ? 0 : null;
  }
  return radioContext ? null : 0;
}

/** Background AI metadata check input for one queue track. */
function aiCheckSourceOf(track: AudioItem): AiCheckSource {
  return {
    id: track.id,
    title: track.title,
    artists: track.artists,
    artistList: track.artistList,
    genre: track.genre,
    tags: track.tags,
    releaseDate: track.releaseDate,
  };
}

/** Removes AI-hidden tracks and Not Interested songs from recommended / auto queues. */
function filterRecommendedQueue(tracks: readonly AudioItem[]): AudioItem[] {
  const entries = usePersonalizationStore.getState().notInterested;
  return applyNotInterested(filterAiHidden(tracks), entries);
}

function blocksPlaybackByConnection(issue: string | null): boolean {
  return issue !== null && PLAYBACK_BLOCKING_ISSUES.has(issue);
}

function captureGuestPlayback(
  stateStore: PlaybackSnapshot,
  masterPlaylist: AudioItem[],
  originalUpcomingQueue: AudioItem[],
  playlistSource: PlaylistOrigin | null,
): ParkedGuestState {
  return {
    status: stateStore.status,
    queue: stateStore.queue,
    currentIndex: stateStore.currentIndex,
    currentTrack: stateStore.currentTrack,
    positionMs: stateStore.positionMs,
    durationMs: stateStore.durationMs,
    playbackContext: stateStore.playbackContext,
    playbackContextCover: stateStore.playbackContextCover,
    playbackRate: stateStore.playbackRate,
    pitchSemitones: stateStore.pitchSemitones,
    isPitchLinked: stateStore.isPitchLinked,
    masterPlaylist: masterPlaylist.slice(),
    originalUpcomingQueue: originalUpcomingQueue.slice(),
    playlistSource,
  };
}

class PlayerEngine {
  private playRun = 0;
  private waveOptions: Pick<WaveSettings, "style" | "discovery"> = {};
  private lyricsEpoch = 0;
  private lyricsAbortController: AbortController | null = null;
  private lyricsTrackId: string | null = null;
  private masterPlaylist: AudioItem[] = [];
  private linearTail: AudioItem[] = [];
  private shuffleSource: PlaylistOrigin | null = null;
  private listeningLog = new ListeningEventLog();
  private metricsTracker = new PlaybackMetrics();
  private countdownTimer = new SleepCountdown({
    getAudio: findAudioElement,
    pause: () => this.pause(),
  });
  private holdLoop = new HoldLoopTracker({
    getAudio: findAudioElement,
    seek: (positionMs) => this.seek(positionMs),
  });
  private refillTimer: ReturnType<typeof setTimeout> | null = null;
  // One shared similar-tracks request lets a scheduled refill and an end-of-queue wait reuse the same work.
  private sharedRadioRequest: Promise<void> | null = null;
  private autoSkipFailures = 0;
  private preloadPairKey: string | null = null;
  private lyricsPrefetchJobs = new Map<string, Promise<void>>();
  // Shared Air follow mode: the guest's parked playback, the mirrored host song, and host songs that failed locally.
  private parkedGuest: ParkedGuestState | null = null;
  private mirroringTrackId: string | null = null;
  private failedMirrorIds = new Set<string>();
  private unsubscribeAiFlag: (() => void) | null = null;
  /** Invoked when the host song currently being mirrored cannot be loaded on this device. */
  public onFollowError?: (info: { trackId: string }) => void;

  constructor() {
    const boundDispatch = this.dispatch.bind(this);
    playerStoreApi.setState({ dispatch: boundDispatch });
    this.bindRuntimeHandlers();
    if (typeof window !== "undefined") this.attachBrowserBindings();
    // A song found to be AI in the background is skipped right away (or removed from the upcoming queue).
    this.unsubscribeAiFlag = onTrackFlaggedAsAi((trackId, result) => {
      this.handleTrackFlaggedAsAi(trackId, result.reason);
    });
  }

  private queueAiChecks(tracks: readonly AudioItem[]): void {
    if (this.parkedGuest) return;
    if (!usePersonalizationStore.getState().aiDetection) return;
    const sources = tracks.filter((item) => item && item.id).map(aiCheckSourceOf);
    if (sources.length > 0) scheduleAiChecks(sources, { front: true });
  }

  private handleTrackFlaggedAsAi(trackId: string, reason: string): void {
    if (this.parkedGuest) return;
    const state = playerStoreApi.getState();
    const current = state.currentTrack;
    if (current?.id === trackId) {
      const translate = translatorFor(readLocaleCode());
      appendLog("yellow", "playback", `skipped "${current.title}": detected as AI (${reason})`);
      notifyToast(translate("player.ai_skipped_toast"), "info");
      void this.skipNext();
      return;
    }
    this.dropAiBlockedUpcoming();
  }

  /** Called when AI detection is switched on: stops a flagged song and clears flagged queue entries. */
  public applyAiDetectionChange(): void {
    if (this.parkedGuest) return;
    const current = playerStoreApi.getState().currentTrack;
    if (current && isAiHiddenNow(current)) {
      const translate = translatorFor(readLocaleCode());
      appendLog("yellow", "playback", `skipped "${current.title}": detected as AI`);
      notifyToast(translate("player.ai_skipped_toast"), "info");
      void this.skipNext();
      return;
    }
    this.dropAiBlockedUpcoming();
    // Songs that were never checked (detection was off) are checked now; a flagged current
    // song is skipped and flagged upcoming songs are dropped from the queue.
    const after = playerStoreApi.getState();
    if (current && current.id) this.queueAiChecks([current]);
    const upcoming = after.queue.slice(after.currentIndex + 1, after.currentIndex + 11);
    if (upcoming.length > 0) this.queueAiChecks(upcoming);
  }

  /** Called when a song is marked Not Interested: drops such songs from auto queues. */
  public dropNotInterested(): void {
    if (this.parkedGuest) return;
    const state = playerStoreApi.getState();
    const context = state.playbackContext;
    if (
      !isRadioQueue(context) &&
      !isDailyMixQueue(context) &&
      !isWaveQueue(context)
    ) {
      return;
    }
    const entries = usePersonalizationStore.getState().notInterested;
    const filtered = state.queue.filter(
      (entry, index) =>
        index <= state.currentIndex || !isNotInterested(entry, entries),
    );
    if (filtered.length !== state.queue.length) {
      state.setQueue(filtered);
      this.preloadUpcomingTrack(playerStoreApi.getState());
    }
  }

  /** Removes upcoming songs detected as AI from the queue without touching the playing song. */
  private dropAiBlockedUpcoming(): void {
    if (this.parkedGuest) return;
    const state = playerStoreApi.getState();
    const filtered = state.queue.filter(
      (entry, index) => index <= state.currentIndex || !isAiHiddenNow(entry),
    );
    if (filtered.length !== state.queue.length) {
      state.setQueue(filtered);
      this.preloadUpcomingTrack(playerStoreApi.getState());
    }
  }

  private bindRuntimeHandlers(): void {
    if (!runtimeRef) return;
    runtimeRef.onEnded = () => {
      if (this.parkedGuest) {
        // The host controls the next song; keep the guest paused until another host update arrives.
        playerStoreApi.getState().setStatus("paused");
        return;
      }
      const repeatSingle = playerStoreApi.getState().repeat === "one";
      this.listeningLog.finishTrack(repeatSingle);
      const sleepTimerEnded = this.countdownTimer.handleTrackEnded();
      if (sleepTimerEnded && runtimeRef) {
        runtimeRef.suppressNextAutoAdvance = true;
      }
    };
    runtimeRef.onError = (info) => this.handlePlaybackFailure(info);
  }

  private attachBrowserBindings(): void {
    const hostWindow = window as Window & { __playerEngineUnsub?: () => void };
    // During hot reload a new engine replaces the subscription owned by the previous instance.
    hostWindow.__playerEngineUnsub?.();

    const flushOnUnload = () => {
      void this.listeningLog.flushTrack();
    };
    window.addEventListener("beforeunload", flushOnUnload);

    let watchedTrackId: string | null =
      playerStoreApi.getState().currentTrack?.id || null;
    let watchedStatus = "idle";
    let trackChanged = false;

    const unsubscribe = playerStoreApi.subscribe((nextSnapshot) => {
      // A mirrored host song always stays at normal speed and pitch; leaving follow mode restores the guest settings.
      const offNormalSpeed =
        nextSnapshot.playbackRate !== 1 || nextSnapshot.pitchSemitones !== 0;
      if (this.parkedGuest && offNormalSpeed) {
        playerStoreApi.setState({ playbackRate: 1, pitchSemitones: 0 });
      }

      const activeId = nextSnapshot.currentTrack?.id || null;
      if (activeId !== watchedTrackId) {
        watchedTrackId = activeId;
        trackChanged = true;
        this.countdownTimer.handleTrackChanged(activeId);
        this.holdLoop.handleTrackChanged(activeId);
        this.preloadPairKey = null;
        if (nextSnapshot.currentTrack) {
          this.listeningLog.beginTrack(
            nextSnapshot.currentTrack,
            nextSnapshot.playbackContext,
          );
        } else {
          void this.listeningLog.flushTrack();
        }
        void this.loadLyricsForTrack(nextSnapshot.currentTrack);
        this.preloadUpcomingTrack(nextSnapshot);
      }

      this.listeningLog.tickPlayback(nextSnapshot.status === "playing");

      if (nextSnapshot.status !== watchedStatus || trackChanged) {
        if (nextSnapshot.status === "playing") {
          this.listeningLog.markPlaying();
          this.autoSkipFailures = 0;
        } else if (
          nextSnapshot.status === "paused" ||
          nextSnapshot.status === "idle"
        ) {
          this.listeningLog.markPausedOrStopped();
        }
        watchedStatus = nextSnapshot.status;
        void this.syncDiscordActivity(nextSnapshot, trackChanged);
        trackChanged = false;
      }
    });

    hostWindow.__playerEngineUnsub = unsubscribe;
    this.metricsTracker.start();
    this.countdownTimer.startOnce();

    const teardownOnUnload = () => {
      this.countdownTimer.destroy();
      this.holdLoop.destroy();
    };
    window.addEventListener("beforeunload", teardownOnUnload);

    const resumeHydratedTrack = () => {
      const snapshot = playerStoreApi.getState();
      const hydrated = snapshot.currentTrack;
      if (!hydrated) return;
      watchedTrackId = hydrated.id;
      void this.loadLyricsForTrack(hydrated);
      this.preloadUpcomingTrack(snapshot);
    };

    if (playerStoreApi.persist.hasHydrated()) {
      resumeHydratedTrack();
    } else {
      playerStoreApi.persist.onFinishHydration(resumeHydratedTrack);
    }
  }

  public subscribe(onStoreChange: () => void): () => void {
    return playerStoreApi.subscribe(onStoreChange);
  }

  public getSnapshot(): PlaybackSnapshot {
    return playerStoreApi.getState();
  }

  public primeUserGesture = (): void => {
    // Gesture priming is deliberately a no-op for now.
  };

  public dispatch(action: EngineCommand): void {
    switch (action.type) {
      case "PLAY_REQUESTED":
        void this.playTrack(
          action.track,
          action.queue,
          action.context,
          action.contextCover,
        );
        break;
      case "PAUSE_REQUESTED":
        this.pause();
        break;
      case "RESUME_REQUESTED":
        this.resume();
        break;
      case "SEEK_COMMITTED":
        this.seek(action.positionMs);
        break;
      case "SKIP_NEXT":
        void this.skipNext(action.isAutoEnd);
        break;
      case "SKIP_PREVIOUS":
        void this.skipPrevious().catch(() => undefined);
        break;
      case "SET_VOLUME":
        this.setVolume(action.volume);
        break;
      case "SET_PLAYBACK_RATE":
        this.setPlaybackRate(action.rate);
        break;
      case "SET_PITCH_SEMITONES": {
        this.setPitchSemitones(action.semitones);
        break;
      }
      case "TOGGLE_PLAY_PAUSE":
        this.togglePlayPause();
        break;
    }
  }

  public playTrack = async (
    track: AudioItem,
    entryQueue?: AudioItem[],
    contextKey?: string | null,
    coverUrlOverride?: string | null,
    queuePosition?: number,
    keepExistingQueue?: boolean,
  ): Promise<void> => {
    if (this.rejectWhileFollowing()) return;
    // A saved AI result is read synchronously: a flagged song never starts and nothing waits for checks.
    if (isAiHiddenNow(track)) {
      const translate = translatorFor(readLocaleCode());
      appendLog("yellow", "playback", `blocked "${track.title}": detected as AI`);
      notifyToast(translate("player.ai_detected_blocked_toast"), "info");
      return;
    }
    const stateStore = playerStoreApi.getState();

    // Songs detected as AI never enter the queue; the clicked song keeps its place.
    if (entryQueue && entryQueue.some((item) => isAiHiddenNow(item))) {
      const filteredQueue: AudioItem[] = [];
      let removedBefore = 0;
      entryQueue.forEach((item, index) => {
        if (isAiHiddenNow(item)) {
          if (queuePosition === undefined || index < queuePosition) removedBefore += 1;
          return;
        }
        filteredQueue.push(item);
      });
      entryQueue = filteredQueue;
      if (queuePosition !== undefined) {
        queuePosition = Math.max(0, queuePosition - removedBefore);
      }
    }

    // Upcoming album tracks that are not released yet never enter the queue.
    const playable = withoutUnavailable(
      entryQueue ?? [track],
      track,
      queuePosition,
    );
    if (!playable) {
      const notOutNotice = `"${track.title}" is not out yet, nothing to play`;
      appendLog("yellow", "playback", notOutNotice);
      return;
    }

    track = playable.track;
    queuePosition = playable.index;
    const prepared = preparePlaybackQueue(playable.queue, track);
    const requestedIndex =
      queuePosition !== undefined
        ? queuePosition
        : Math.max(
            0,
            prepared.findIndex((item) => item.id === track.id),
          );

    this.playRun += 1;
    const run = this.playRun;

    if (contextKey !== undefined) stateStore.setPlaybackContext(contextKey);
    if (coverUrlOverride !== undefined)
      stateStore.setPlaybackContextCover(coverUrlOverride);

    let ordered = prepared;
    let activeIndex = requestedIndex;
    const queueLength = prepared.length;
    const sameQueueAtIndex =
      queuePosition !== undefined &&
      stateStore.queue.length > 0 &&
      stateStore.queue.length === queueLength &&
      stateStore.queue[queuePosition]?.id === track.id;
    const selectingInPlace = keepExistingQueue === true || sameQueueAtIndex;

    if (!selectingInPlace) {
      this.masterPlaylist = prepared.slice();
      this.shuffleSource = isPlaylistQueue(contextKey)
        ? { context: contextKey, tracks: prepared, shuffle: null }
        : null;
    }

    const origin = this.shuffleSource;
    const wantsShuffle = stateStore.shuffle && queueLength > 1;
    if (!selectingInPlace && wantsShuffle && origin) {
      origin.shuffle = new ShuffleDeck(queueLength, requestedIndex);
      ordered = [
        prepared[requestedIndex] ?? track,
        ...drawShuffleTracks(origin, SHUFFLE_AHEAD_WINDOW),
      ];
      activeIndex = 0;
      this.linearTail = [];
    } else if (!selectingInPlace && wantsShuffle) {
      const before = prepared.slice(0, requestedIndex);
      const anchor = prepared[requestedIndex] ?? track;
      const after = prepared.slice(requestedIndex + 1);
      this.linearTail = after.slice();
      ordered = [...before, anchor, ...shuffledArray(after)];
      activeIndex = requestedIndex;
    } else if (!selectingInPlace) {
      this.linearTail = [];
    }

    stateStore.setQueue(ordered);
    const chosen = ordered[activeIndex] ?? track;
    stateStore.setCurrentTrack(chosen, activeIndex);
    stateStore.setPosition(0);
    stateStore.setDuration(chosen.durationMs ?? 0);
    stateStore.setStatus("loading", null);

    if (runtimeRef) void runtimeRef.loadAndPlay(chosen);
    this.queueAiChecks([chosen]);
    this.extendQueueWhenDue(run, chosen.id, activeIndex, ordered.length);
  };

  public playShuffled = async (
    entries: AudioItem[],
    contextKey?: string | null,
    coverUrlOverride?: string | null,
    initialIndex?: number,
  ): Promise<void> => {
    if (this.rejectWhileFollowing()) return;
    if (!entries || entries.length === 0) return;

    // Songs detected as AI never enter a shuffled queue.
    if (entries.some((entry) => isAiHiddenNow(entry))) {
      const anchorTrack = initialIndex !== undefined ? entries[initialIndex] : undefined;
      const filteredEntries: AudioItem[] = [];
      let removedBefore = 0;
      entries.forEach((entry, index) => {
        if (isAiHiddenNow(entry)) {
          if (initialIndex === undefined || index < initialIndex) removedBefore += 1;
          return;
        }
        filteredEntries.push(entry);
      });
      entries = filteredEntries;
      if (entries.length === 0) return;
      if (initialIndex !== undefined) {
        const moved = anchorTrack ? entries.indexOf(anchorTrack) : -1;
        initialIndex = moved >= 0 ? moved : Math.max(0, initialIndex - removedBefore);
      }
    }

    if (entries.some((entry) => entry.unavailable)) {
      const anchor =
        initialIndex !== undefined ? entries[initialIndex] : undefined;
      entries = entries.filter((entry) => !entry.unavailable);
      if (entries.length === 0) return;
      const movedTo = anchor ? entries.indexOf(anchor) : -1;
      initialIndex = movedTo >= 0 ? movedTo : undefined;
    }

    const stateStore = playerStoreApi.getState();
    const validStart =
      initialIndex !== undefined &&
      initialIndex >= 0 &&
      initialIndex < entries.length;
    const anchorIndex =
      validStart && initialIndex !== undefined
        ? initialIndex
        : Math.floor(Math.random() * entries.length);
    const anchor = entries[anchorIndex]!;
    let arrangement: AudioItem[];

    this.masterPlaylist = entries.slice();
    if (isPlaylistQueue(contextKey)) {
      const sourceOrigin: PlaylistOrigin = {
        context: contextKey,
        tracks: entries.slice(),
        shuffle: new ShuffleDeck(entries.length, anchorIndex),
      };
      this.shuffleSource = sourceOrigin;
      this.linearTail = [];
      arrangement = [
        anchor,
        ...drawShuffleTracks(sourceOrigin, SHUFFLE_AHEAD_WINDOW),
      ];
    } else {
      const remaining = [
        ...entries.slice(0, anchorIndex),
        ...entries.slice(anchorIndex + 1),
      ];
      this.shuffleSource = null;
      this.linearTail = remaining.slice();
      arrangement = [anchor, ...shuffledArray(remaining)];
    }

    stateStore.setShuffle(true);
    if (contextKey !== undefined) stateStore.setPlaybackContext(contextKey);
    if (coverUrlOverride !== undefined)
      stateStore.setPlaybackContextCover(coverUrlOverride);

    this.playRun += 1;
    const run = this.playRun;
    stateStore.setQueue(arrangement);
    stateStore.setCurrentTrack(anchor, 0);
    stateStore.setPosition(0);
    stateStore.setDuration(anchor.durationMs ?? 0);
    stateStore.setStatus("loading", null);

    if (runtimeRef) void runtimeRef.loadAndPlay(anchor);
    this.queueAiChecks([anchor]);
    this.extendQueueWhenDue(run, anchor.id, 0, arrangement.length);
  };

  /**
   * Gets the next batch for My Sound. The wave service is asked first unless
   * the listener picked a built-in sound; if it is unreachable, has no taste
   * yet or returns nothing, the queue is built on the device from the
   * listening profile, catalog searches and the charts.
   */
  private async fetchWaveBatch(
    options: Pick<WaveSettings, "style" | "discovery">,
    k: number,
    exclude?: string[],
  ): Promise<RadioTrackDto[]> {
    if (!isLocalWaveStyle(options.style)) {
      try {
        const response = await apiClient.getWave({
          ...options,
          ...(exclude && exclude.length > 0 ? { exclude } : {}),
          k,
        });
        if (response.items.length > 0) return response.items;
      } catch (failure) {
        const failureDetail =
          failure instanceof Error ? failure.message : String(failure);
        appendLog(
          "yellow",
          "radio",
          `wave service unavailable, building locally: ${failureDetail}`,
        );
      }
    }
    const localTracks = await buildLocalWave({
      style: options.style,
      discovery: options.discovery,
      exclude,
      k,
    });
    return localTracks as unknown as RadioTrackDto[];
  }

  public startWave = async (
    requestOptions: Pick<WaveSettings, "style" | "discovery"> = {},
  ): Promise<WaveStartOutcome> => {
    if (this.rejectWhileFollowing()) return { ok: false };
    const stateStore = playerStoreApi.getState();
    this.playRun += 1;
    const run = this.playRun;

    let fetchedTracks: RadioTrackDto[];
    try {
      fetchedTracks = await this.fetchWaveBatch(requestOptions, 20);
    } catch (failure) {
      const failureDetail =
        failure instanceof Error ? failure.message : String(failure);
      appendLog("yellow", "radio", `my wave failed: ${failureDetail}`);
      return {
        ok: false,
        code: failure instanceof ApiRequestError ? failure.code : undefined,
      };
    }

    if (run !== this.playRun) return { ok: false };
    const waveQueue = filterRecommendedQueue(
      fetchedTracks
        .map(toTrackModel)
        .filter((item) => !isHiddenQueueItem(item)),
    );
    const initialTrack = waveQueue[0];
    if (!initialTrack) return { ok: false };

    this.waveOptions = requestOptions;
    stateStore.setPlaybackContext(`${WAVE_CONTEXT_TAG}${crypto.randomUUID()}`);
    if (stateStore.repeat === "all") stateStore.setRepeat("off");
    if (stateStore.shuffle) stateStore.setShuffle(false);
    stateStore.setPlaybackContextCover(initialTrack.coverUrl ?? null);
    stateStore.setQueue(waveQueue);
    this.linearTail = [];
    this.shuffleSource = null;
    stateStore.setCurrentTrack(initialTrack, 0);
    stateStore.setPosition(0);
    stateStore.setDuration(initialTrack.durationMs ?? 0);
    stateStore.setStatus("loading", null);
    if (runtimeRef) void runtimeRef.loadAndPlay(initialTrack);
    this.queueAiChecks(waveQueue.slice(0, 12));
    appendLog(
      "green",
      "radio",
      `started my wave with ${waveQueue.length} tracks`,
    );
    return { ok: true };
  };

  public async startRadioStation(track: AudioItem): Promise<void> {
    if (this.rejectWhileFollowing()) return;
    if (isLocalTrack(track.id)) return;

    const stateStore = playerStoreApi.getState();
    this.playRun += 1;
    const run = this.playRun;

    stateStore.setPlaybackContext(`radio:${track.id}`);
    // A station never wraps back to its first track.
    if (stateStore.repeat === "all") stateStore.setRepeat("off");
    if (stateStore.shuffle) stateStore.setShuffle(false);
    stateStore.setPlaybackContextCover(track.coverUrl ?? null);
    stateStore.setQueue([track]);
    this.linearTail = [];
    this.shuffleSource = null;
    stateStore.setCurrentTrack(track, 0);
    stateStore.setPosition(0);
    stateStore.setDuration(track.durationMs ?? 0);
    stateStore.setStatus("loading", null);
    if (runtimeRef) void runtimeRef.loadAndPlay(track);

    try {
      const radioResponse = await apiClient.getRadio(track.id, {
        k: RADIO_BATCH_SIZE - 1,
      });
      if (run !== this.playRun) return;
      const extraTracks = filterRecommendedQueue(
        radioResponse.items
          .map(toTrackModel)
          .filter((item) => item.id !== track.id && !isHiddenQueueItem(item)),
      );
      if (extraTracks.length === 0) return;

      const latest = playerStoreApi.getState();
      latest.setQueue([track, ...extraTracks]);
      this.queueAiChecks(extraTracks.slice(0, 8));
      const previewText = extraTracks
        .slice(0, 3)
        .map(describeRadioTrack)
        .join(", ");
      appendLog(
        "green",
        "radio",
        `started station for "${track.title}" with ${extraTracks.length} tracks from ${formatRadioSource(radioResponse.source)}: [${previewText}]`,
      );
    } catch (failure) {
      const failureDetail =
        failure instanceof Error ? failure.message : String(failure);
      appendLog("yellow", "radio", `radio fetch failed: ${failureDetail}`);
    }
  }

  public dropHidden = (): void => {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    const context = stateStore.playbackContext;
    if (!isRadioQueue(context) && !isDailyMixQueue(context)) return;

    const filtered = stateStore.queue.filter(
      (entry, index) =>
        index <= stateStore.currentIndex ||
        (!isHiddenQueueItem(entry) && !isAiHiddenNow(entry)),
    );
    if (filtered.length !== stateStore.queue.length) {
      stateStore.setQueue(filtered);
      this.preloadUpcomingTrack(playerStoreApi.getState());
    }

    if (stateStore.currentTrack && isHiddenQueueItem(stateStore.currentTrack)) {
      void this.skipNext();
      return;
    }
    const refreshed = playerStoreApi.getState();
    if (refreshed.currentTrack) {
      this.extendQueueWhenDue(
        this.playRun,
        refreshed.currentTrack.id,
        refreshed.currentIndex,
        refreshed.queue.length,
      );
    }
  };

  public pause(): void {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    const cancellingLoad = stateStore.status === "loading";
    if (cancellingLoad) runtimeRef?.cancelPendingLoad();

    const audio = findAudioElement();
    if (audio && !Number.isNaN(audio.currentTime)) {
      stateStore.setPosition(Math.round(audio.currentTime * 1000));
    }
    stateStore.setStatus("paused");
    if (runtimeRef && !cancellingLoad) runtimeRef.pause();
  }

  public resume(): void {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    const track = stateStore.currentTrack;
    if (!track || !runtimeRef) return;

    if (!runtimeRef.hasLoadedSourceFor(track.id)) {
      void runtimeRef.loadAndPlay(track, stateStore.positionMs);
    } else {
      stateStore.setStatus("playing");
      runtimeRef.resume();
    }
  }

  public togglePlayPause = (): void => {
    if (this.parkedGuest) return;
    const status = playerStoreApi.getState().status;
    if (status === "playing" || status === "loading") this.pause();
    else this.resume();
  };

  public async skipNext(autoEnded = false): Promise<void> {
    // While following, the host's next update decides what plays, including when a song ends.
    if (this.parkedGuest) return;
    this.dropAiBlockedUpcoming();
    const stateStore = playerStoreApi.getState();
    let nextIndex = nextQueueIndex(stateStore, autoEnded);
    // Step over any upcoming song already known to be AI instead of starting it.
    for (let guard = 0; nextIndex !== null && guard < 500; guard += 1) {
      const candidate = stateStore.queue[nextIndex];
      if (!candidate || !isAiHiddenNow(candidate)) break;
      const probe = { ...playerStoreApi.getState(), currentIndex: nextIndex };
      const following = nextQueueIndex(probe, true);
      if (following === null || following === nextIndex) {
        nextIndex = null;
        break;
      }
      nextIndex = following;
    }
    const radioNeedsRefill =
      nextIndex === null &&
      isRadioQueue(stateStore.playbackContext) &&
      stateStore.currentTrack !== null;

    if (radioNeedsRefill && stateStore.currentTrack) {
      // Radio ran dry because a refill is late or failed earlier; fetch now, then advance.
      const previousLength = stateStore.queue.length;
      const waitRun = this.playRun;
      stateStore.setStatus("loading", null);
      this.cancelRefillTimer();
      await this.appendSimilarForSeed(waitRun, stateStore.currentTrack.id);
      if (waitRun !== this.playRun) return;
      if (playerStoreApi.getState().queue.length > previousLength) {
        await this.skipNext(autoEnded);
        return;
      }
    }

    if (nextIndex === null) {
      this.haltPlayback();
      stateStore.setStatus("idle");
      stateStore.setPosition(0);
      stateStore.setDuration(0);
      stateStore.setCurrentTrack(null, -1);
      stateStore.setFullscreen(false);
      return;
    }

    this.playRun += 1;
    const run = this.playRun;
    const following = stateStore.queue[nextIndex];
    if (!following) return;

    // Update the visible state before the runtime finishes loading.
    stateStore.setCurrentTrack(following, nextIndex);
    stateStore.setPosition(0);
    stateStore.setDuration(following.durationMs ?? 0);
    stateStore.setStatus("loading", null);
    if (runtimeRef) void runtimeRef.loadAndPlay(following);
    this.extendQueueWhenDue(
      run,
      following.id,
      nextIndex,
      stateStore.queue.length,
    );
  }

  public skipPrevious = async (): Promise<void> => {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    if (stateStore.queue.length === 0 || stateStore.currentIndex < 0) return;

    // Deep into a track, Previous restarts it instead of moving away.
    if (stateStore.positionMs > PREVIOUS_RESTART_THRESHOLD_MS) {
      this.seek(0);
      return;
    }

    const previousIndex =
      stateStore.currentIndex > 0
        ? stateStore.currentIndex - 1
        : stateStore.queue.length - 1;
    this.playRun += 1;
    const run = this.playRun;
    const previous = stateStore.queue[previousIndex];
    if (!previous) return;

    stateStore.setCurrentTrack(previous, previousIndex);
    stateStore.setPosition(0);
    stateStore.setDuration(previous.durationMs ?? 0);
    stateStore.setStatus("loading", null);
    if (runtimeRef) void runtimeRef.loadAndPlay(previous);
    this.extendQueueWhenDue(
      run,
      previous.id,
      previousIndex,
      stateStore.queue.length,
    );
  };

  public setVolume(level: number): void {
    playerStoreApi.getState().setVolume(Math.min(1, Math.max(0, level)));
  }

  public setVolumeSmooth(target: number): void {
    this.setVolume(target);
  }

  public setSleepTimerMinutes(totalMinutes: number): void {
    this.countdownTimer.start(totalMinutes);
  }

  public setSleepTimerEndOfSong = (): void => {
    this.countdownTimer.startEndOfSong();
  };

  public cancelSleepTimer = (): void => {
    this.countdownTimer.cancel();
  };

  public isSleepTimerActive = (): boolean => {
    return this.countdownTimer.isActive();
  };

  /** Choose where the Holding Pattern loop begins, using the current position unless one is supplied. */
  public pickHoldingStart(positionMs?: number): HoldingPick {
    return this.holdLoop.pickStart(positionMs);
  }

  /** Choose where the Holding Pattern loop ends; once both points exist the loop is enabled. */
  public pickHoldingEnd(positionMs?: number): HoldingPick {
    return this.holdLoop.pickEnd(positionMs);
  }

  /** Enable or disable the Holding Pattern loop without discarding its two points. */
  public setHoldingActive(active: boolean): void {
    this.holdLoop.setActive(active);
  }

  /** Remove both Holding Pattern points and switch the loop off. */
  public clearHolding(): void {
    this.holdLoop.clear();
  }

  public setPlaybackRate(targetRate: number): void {
    if (this.parkedGuest) return;
    pitchProcessor.resumeContext();
    const clamped = boundRate(targetRate);
    const stateStore = playerStoreApi.getState();
    if (stateStore.isPitchLinked) {
      stateStore.setPitchSemitones(pitchForRate(clamped));
    }
    stateStore.setPlaybackRate(clamped);
  }

  public setPitchSemitones(targetSemitones: number): void {
    if (this.parkedGuest) return;
    pitchProcessor.resumeContext();
    const clamped = boundPitch(targetSemitones);
    const stateStore = playerStoreApi.getState();
    if (stateStore.isPitchLinked) {
      stateStore.setPlaybackRate(rateForPitch(clamped));
    }
    stateStore.setPitchSemitones(clamped);
  }

  public setIsPitchLinked(pitchLinked: boolean): void {
    pitchProcessor.resumeContext();
    const stateStore = playerStoreApi.getState();
    stateStore.setIsPitchLinked(pitchLinked);
    if (!pitchLinked) return;
    const currentRate = stateStore.playbackRate ?? 1;
    stateStore.setPitchSemitones(pitchForRate(currentRate));
  }

  public setKeepSpeedAcrossTracks(keepSpeed: boolean): void {
    playerStoreApi.getState().setKeepSpeedAcrossTracks(keepSpeed);
  }

  public setIsReverbEnabled(reverbOn: boolean): void {
    pitchProcessor.resumeContext();
    playerStoreApi.getState().setIsReverbEnabled(reverbOn);
  }

  public setReverbLevel(reverbAmount: number): void {
    pitchProcessor.resumeContext();
    playerStoreApi.getState().setReverbLevel(reverbAmount);
  }

  public setIsEqEnabled(eqOn: boolean): void {
    pitchProcessor.resumeContext();
    playerStoreApi.getState().setIsEqEnabled(eqOn);
  }

  public setEqGains(bandGains: number[]): void {
    pitchProcessor.resumeContext();
    playerStoreApi.getState().setEqGains(bandGains);
  }

  public setTrackSpeedPitchSaved(isSaved: boolean): void {
    playerStoreApi.getState().setTrackSpeedPitchSaved(isSaved);
  }

  public setTrackEqSaved(eqSaved: boolean): void {
    playerStoreApi.getState().setTrackEqSaved(eqSaved);
  }

  /** Store the current equalizer curve under a name; matching names replace, up to the preset limit. */
  public saveEqPreset(presetName: string): void {
    const stateStore = playerStoreApi.getState();
    const label = presetName.trim().slice(0, EQ_PRESET_LABEL_LIMIT);
    if (!label) return;

    const normalized = label.toLowerCase();
    const kept = stateStore.eqCustomPresets.filter(
      (preset) => preset.name.toLowerCase() !== normalized,
    );
    if (kept.length >= MAX_EQ_PRESETS) return;
    stateStore.setEqCustomPresets([
      ...kept,
      {
        id: crypto.randomUUID(),
        name: label,
        gains: stateStore.eqGains.slice(),
      },
    ]);
  }

  public deleteEqPreset(presetId: string): void {
    const stateStore = playerStoreApi.getState();
    const remaining = stateStore.eqCustomPresets.filter(
      (preset) => preset.id !== presetId,
    );
    stateStore.setEqCustomPresets(remaining);
  }

  public resetSpeedAndPitch = (): void => {
    if (this.parkedGuest) return;
    playerStoreApi.getState().resetSpeedAndPitch();
  };

  public setRepeat(mode: LoopMode): void {
    if (this.parkedGuest) return;
    playerStoreApi.getState().setRepeat(mode);
  }

  public setShuffle(shuffleOn: boolean): void {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    if (stateStore.shuffle === shuffleOn) return;

    stateStore.setShuffle(shuffleOn);
    if (this.rebuildFromSource(shuffleOn)) return;

    const { queue, currentIndex } = stateStore;
    if (queue.length === 0 || currentIndex < 0) return;
    const before = queue.slice(0, currentIndex);
    const playingEntry = queue[currentIndex];
    const after = queue.slice(currentIndex + 1);

    if (shuffleOn) {
      this.linearTail = after.slice();
      stateStore.setQueue([...before, playingEntry, ...shuffledArray(after)]);
      return;
    }

    const reference =
      this.masterPlaylist.length > 0 ? this.masterPlaylist : this.linearTail;
    const restored = reorderByReference(after, reference);
    stateStore.setQueue([...before, playingEntry, ...restored]);
    this.linearTail = [];
  }

  public seek(positionMs: number, autoPlay = false): void {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    const previousMs = stateStore.positionMs;
    const knownDuration =
      stateStore.durationMs || stateStore.currentTrack?.durationMs || 0;
    const upperBound = knownDuration || positionMs;
    const targetMs = Math.round(Math.max(0, Math.min(upperBound, positionMs)));

    if (targetMs < previousMs - SEEK_BACK_MARGIN_MS) {
      this.listeningLog.noteSeekBackward();
    }
    stateStore.setPosition(targetMs);
    if (!runtimeRef) return;

    const track = stateStore.currentTrack;
    const sourceReady = track ? runtimeRef.hasLoadedSourceFor(track.id) : false;
    if (track && !sourceReady) {
      const pendingForThisTrack =
        runtimeRef.getCurrentTrackId() === track.id &&
        stateStore.status === "loading";
      if (pendingForThisTrack) {
        runtimeRef.setPendingSeek(targetMs);
        return;
      }
      if (autoPlay || stateStore.status === "playing") {
        void runtimeRef.loadAndPlay(track, targetMs);
      }
      return;
    }

    runtimeRef.seek(targetMs);
    if (autoPlay && stateStore.status !== "playing") this.resume();
  }

  public seekAndPlay(targetPositionMs: number): void {
    this.seek(targetPositionMs, true);
  }

  public addToQueue(track: AudioItem): void {
    if (this.rejectWhileFollowing()) return;
    if (track.unavailable) return; // unreleased tracks are skipped
    if (isAiHiddenNow(track)) return; // AI-detected songs never enter the queue

    this.drainShuffleRemainder();
    const stateStore = playerStoreApi.getState();
    stateStore.setQueue([...stateStore.queue, track]);
    const master = this.masterPlaylist;
    if (master.length > 0) {
      master.push(track);
    }
    if (stateStore.shuffle) this.linearTail.push(track);
    this.queueAiChecks([track]);
    this.preloadUpcomingTrack(stateStore);
  }

  public playNext(track: AudioItem): void {
    if (this.rejectWhileFollowing()) return;
    if (track.unavailable) return; // unreleased tracks are skipped
    if (isAiHiddenNow(track)) return; // AI-detected songs never enter the queue

    const stateStore = playerStoreApi.getState();
    const queue = stateStore.queue;
    const at = stateStore.currentIndex;
    if (queue.length === 0) {
      // Nothing is queued yet, so this track becomes the whole queue.
      const singleQueue = [track];
      void this.playTrack(track, singleQueue);
      return;
    }

    stateStore.setQueue([
      ...queue.slice(0, at + 1),
      track,
      ...queue.slice(at + 1),
    ]);

    const master = this.masterPlaylist;
    if (master.length > 0) {
      const playing = stateStore.currentTrack;
      const masterIndex = playing
        ? master.findIndex((entry) => entry.id === playing.id)
        : -1;
      if (masterIndex >= 0) {
        master.splice(masterIndex + 1, 0, track);
      } else {
        master.push(track);
      }
    }
    if (stateStore.shuffle) this.linearTail.unshift(track);
    this.queueAiChecks([track]);
    this.preloadUpcomingTrack(stateStore);
  }

  public stopAndClear = async (): Promise<void> => {
    // While following, the guest's own playback is parked and must survive sign-out.
    if (this.parkedGuest) return;
    const pendingReport = this.listeningLog.flushTrack();
    this.cancelRefillTimer();
    this.sharedRadioRequest = null;

    this.lyricsAbortController?.abort();
    this.lyricsAbortController = null;
    this.lyricsEpoch += 1;
    this.lyricsTrackId = null;

    this.masterPlaylist = [];
    this.linearTail = [];
    this.shuffleSource = null;
    this.preloadPairKey = null;
    this.autoSkipFailures = 0;

    runtimeRef?.stop();
    playerStoreApi.getState().resetPlayback();
    lyricsStateStore.getState().reset();
    storageFlusher.flush();
    await pendingReport;
  };

  public clearQueue = (): void => {
    if (this.parkedGuest) return;
    playerStoreApi.getState().clearQueue();
    this.masterPlaylist = [];
    this.linearTail = [];
    this.shuffleSource = null;
  };

  /* ---------- Shared Air guest mode ---------- */

  public get isFollowingHost(): boolean {
    return this.parkedGuest !== null;
  }

  /**
   * Mirror the host: load their song at the projected position and follow
   * their play, pause, seek and skip updates. The first call parks the guest's
   * queue and settings; stopFollowingHost restores them.
   */
  public followHost(update: FollowHostUpdate): void {
    const stateStore = playerStoreApi.getState();
    if (!this.parkedGuest) {
      this.parkedGuest = captureGuestPlayback(
        stateStore,
        this.masterPlaylist,
        this.linearTail,
        this.shuffleSource,
      );
      this.mirroringTrackId = null;
      this.failedMirrorIds.clear();
      stateStore.setPlaybackContext(null);
      stateStore.setPlaybackContextCover(null);
      // Silence the guest's own music immediately, even when the host currently has nothing playing.
      this.clearMirrorNow();
      this.applyFollowSpeed();
    }

    const hostTrack = update.current;
    if (!hostTrack) {
      if (this.mirroringTrackId !== null) this.clearMirrorNow();
      return;
    }
    // A host song that failed on this device remains skipped until the host chooses another.
    if (this.failedMirrorIds.has(hostTrack.id)) return;
    if (hostTrack.id === this.mirroringTrackId) {
      this.updateMirroring(update, hostTrack);
      return;
    }
    this.beginMirroring(update, hostTrack);
  }

  /** Leave mirror mode and restore the guest queue and position in a paused state. */
  public stopFollowingHost(): void {
    const parked = this.parkedGuest;
    if (!parked) return;

    this.parkedGuest = null;
    this.mirroringTrackId = null;
    this.failedMirrorIds.clear();
    this.playRun += 1;
    this.cancelRefillTimer();
    runtimeRef?.stop();

    this.masterPlaylist = parked.masterPlaylist;
    this.linearTail = parked.originalUpcomingQueue;
    this.shuffleSource = parked.playlistSource;
    this.preloadPairKey = null;

    const guestSettings = {
      playbackRate: parked.playbackRate,
      pitchSemitones: parked.pitchSemitones,
      isPitchLinked: parked.isPitchLinked,
    };
    if (!parked.currentTrack) {
      playerStoreApi.setState({
        ...guestSettings,
        status: "idle",
        queue: parked.queue,
        currentIndex: parked.currentIndex,
        currentTrack: null,
        positionMs: 0,
        durationMs: 0,
        playbackContext: null,
        playbackContextCover: null,
      });
      lyricsStateStore.getState().reset();
      return;
    }

    playerStoreApi.setState({
      ...guestSettings,
      status: "paused",
      queue: parked.queue,
      currentIndex: parked.currentIndex,
      currentTrack: parked.currentTrack,
      positionMs: parked.positionMs,
      durationMs: parked.durationMs,
      playbackContext: parked.playbackContext,
      playbackContextCover: parked.playbackContextCover,
    });
  }

  /** Returns true, and notifies the guest, when local playback controls are locked by follow mode. */
  private rejectWhileFollowing(): boolean {
    if (!this.parkedGuest) return false;
    const message = translatorFor(readLocaleCode())(FOLLOW_LOCK_KEY);
    notifyToast(message, "info");
    return true;
  }

  /** Mirrored songs run at normal speed and pitch; the guest's own values return when follow mode ends. */
  private applyFollowSpeed(): void {
    if (!this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    const offNormalSpeed =
      stateStore.playbackRate !== 1 || stateStore.pitchSemitones !== 0;
    if (offNormalSpeed) {
      playerStoreApi.setState({ playbackRate: 1, pitchSemitones: 0 });
    }
    runtimeRef?.applyPlaybackRateAndPitch(1, true);
  }

  private beginMirroring(update: FollowHostUpdate, track: AudioItem): void {
    this.mirroringTrackId = track.id;
    this.playRun += 1;
    this.cancelRefillTimer();

    const stateStore = playerStoreApi.getState();
    const hostPosition = Math.max(0, Math.round(update.positionMs));
    stateStore.setQueue([track, ...update.upNext]);
    stateStore.setCurrentTrack(track, 0);
    stateStore.setDuration(track.durationMs ?? 0);
    stateStore.setPosition(hostPosition);

    if (update.playing) {
      stateStore.setStatus("loading", null);
      if (runtimeRef) {
        void runtimeRef.loadAndPlay(track, hostPosition);
        this.applyFollowSpeed();
      }
      return;
    }
    // The host is paused: show the song without loading it; it starts when the host resumes.
    runtimeRef?.stop();
    stateStore.setPosition(hostPosition);
    stateStore.setStatus("paused");
  }

  private updateMirroring(update: FollowHostUpdate, track: AudioItem): void {
    const stateStore = playerStoreApi.getState();
    if (stateStore.currentTrack?.id !== track.id) return;

    const duration = stateStore.durationMs || track.durationMs || 0;
    const requested = Math.max(0, Math.round(update.positionMs));
    const hostTarget = duration > 0 ? Math.min(requested, duration) : requested;
    const sourceLoaded = runtimeRef
      ? runtimeRef.hasLoadedSourceFor(track.id)
      : true;
    const drift = Math.abs(stateStore.positionMs - hostTarget);

    if (update.playing) {
      if (!sourceLoaded) {
        // Joined while the host was paused, or the source was released: begin at the current host spot.
        stateStore.setPosition(hostTarget);
        stateStore.setStatus("loading", null);
        if (runtimeRef) {
          void runtimeRef.loadAndPlay(track, hostTarget);
          this.applyFollowSpeed();
        }
        return;
      }
      // Still starting up: the load already used the host's position.
      if (stateStore.status === "loading") return;
      if (drift > FOLLOW_DRIFT_TOLERANCE_MS) {
        stateStore.setPosition(hostTarget);
        runtimeRef?.seek(hostTarget);
      }
      if (stateStore.status !== "playing") this.startMirroredPlayback();
      return;
    }

    // Host paused: correct the guest's spot only after clear drift.
    const pausedButOff =
      stateStore.status !== "loading" && drift > FOLLOW_DRIFT_TOLERANCE_MS;
    if (pausedButOff) {
      stateStore.setPosition(hostTarget);
      if (sourceLoaded) runtimeRef?.seek(hostTarget);
    }
    if (stateStore.status === "playing" || stateStore.status === "loading") {
      this.haltMirroredPlayback();
    }
  }

  private startMirroredPlayback(): void {
    playerStoreApi.getState().setStatus("playing");
    if (!runtimeRef) return;
    runtimeRef.resume();
    this.applyFollowSpeed();
  }

  private haltMirroredPlayback(): void {
    const status = playerStoreApi.getState().status;
    if (status === "loading") runtimeRef?.cancelPendingLoad();
    else runtimeRef?.pause();
    playerStoreApi.getState().setStatus("paused");
  }

  private clearMirrorQueue(): void {
    this.playRun += 1;
    this.cancelRefillTimer();
    runtimeRef?.stop();
    const stateStore = playerStoreApi.getState();
    stateStore.setQueue([]);
    stateStore.setCurrentTrack(null, -1);
    stateStore.setPosition(0);
    stateStore.setDuration(0);
    stateStore.setStatus("idle");
  }

  /** The host has nothing playing: clear the bar but remain in follow mode with the guest state parked. */
  private clearMirrorNow(): void {
    this.mirroringTrackId = null;
    this.clearMirrorQueue();
  }

  /** A host song failed here: idle the bar and remember this song as skipped. */
  private markMirrorFailed(trackId: string): void {
    this.failedMirrorIds.add(trackId);
    this.clearMirrorQueue();
  }

  public syncPlaylistTracks(context: string, tracks: AudioItem[]): void {
    if (this.parkedGuest) return;
    const origin = this.shuffleSource;
    if (!origin || origin.context !== context) return;

    const previousTail = origin.tracks[origin.tracks.length - 1];
    const newTracks = mergeSourceTracks(origin, tracks);
    if (newTracks.length === 0) return;
    if (origin.shuffle) {
      this.topUpShuffleWindow();
      return;
    }

    const stateStore = playerStoreApi.getState();
    const queueTail = stateStore.queue[stateStore.queue.length - 1];
    if (queueTail !== previousTail) return;
    stateStore.setQueue([...stateStore.queue, ...newTracks]);
    this.preloadUpcomingTrack(playerStoreApi.getState());
  }

  private rebuildFromSource(enabled: boolean): boolean {
    const origin = this.shuffleSource;
    const stateStore = playerStoreApi.getState();
    const current = stateStore.currentTrack;
    if (!origin || !current || stateStore.currentIndex < 0) return false;

    const sourceIndex = locateInSource(origin, current);
    if (sourceIndex < 0) return false;

    const sourceIds = new Set(origin.tracks.map((entry) => entry.id));
    const extraTracks = stateStore.queue
      .slice(stateStore.currentIndex + 1)
      .filter((entry) => !sourceIds.has(entry.id));

    this.linearTail = [];
    if (enabled) {
      origin.shuffle = new ShuffleDeck(origin.tracks.length, sourceIndex);
      playerStoreApi.setState({
        queue: [
          current,
          ...extraTracks,
          ...drawShuffleTracks(origin, SHUFFLE_AHEAD_WINDOW),
        ],
        currentIndex: 0,
      });
    } else {
      origin.shuffle = null;
      playerStoreApi.setState({
        queue: [
          ...origin.tracks.slice(0, sourceIndex),
          current,
          ...extraTracks,
          ...origin.tracks.slice(sourceIndex + 1),
        ],
        currentIndex: sourceIndex,
      });
    }

    const updated = playerStoreApi.getState();
    this.preloadUpcomingTrack(updated);
    this.extendQueueWhenDue(
      this.playRun,
      current.id,
      updated.currentIndex,
      updated.queue.length,
    );
    return true;
  }

  private topUpShuffleWindow(): void {
    const origin = this.shuffleSource;
    if (!origin?.shuffle || origin.shuffle.remaining === 0) return;
    const stateStore = playerStoreApi.getState();
    if (stateStore.currentIndex < 0) return;

    const bufferedAhead = stateStore.queue.length - 1 - stateStore.currentIndex;
    if (bufferedAhead > SHUFFLE_TOPUP_AT) return;
    stateStore.setQueue([
      ...stateStore.queue,
      ...drawShuffleTracks(origin, SHUFFLE_TOPUP_CHUNK),
    ]);
  }

  private drainShuffleRemainder(): void {
    const origin = this.shuffleSource;
    if (!origin?.shuffle || origin.shuffle.remaining === 0) return;
    const stateStore = playerStoreApi.getState();
    stateStore.setQueue([
      ...stateStore.queue,
      ...drawShuffleTracks(origin, origin.shuffle.remaining),
    ]);
  }

  public reorderQueue(sourceIndex: number, targetIndex: number): void {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    const queue = stateStore.queue.slice();
    const invalidIndex =
      sourceIndex < 0 ||
      sourceIndex >= queue.length ||
      targetIndex < 0 ||
      targetIndex >= queue.length ||
      sourceIndex === targetIndex;
    if (invalidIndex) return;

    const [moved] = queue.splice(sourceIndex, 1);
    queue.splice(targetIndex, 0, moved!);

    let activeIndex = stateStore.currentIndex;
    if (stateStore.currentIndex === sourceIndex) {
      activeIndex = targetIndex;
    } else if (
      sourceIndex < stateStore.currentIndex &&
      targetIndex >= stateStore.currentIndex
    ) {
      activeIndex -= 1;
    } else if (
      sourceIndex > stateStore.currentIndex &&
      targetIndex <= stateStore.currentIndex
    ) {
      activeIndex += 1;
    }

    stateStore.setQueue(queue);
    if (activeIndex !== stateStore.currentIndex) {
      stateStore.setCurrentTrack(stateStore.currentTrack, activeIndex);
    }
    this.preloadUpcomingTrack(stateStore);
  }

  /**
   * Remove an upcoming or past entry; the active track cannot be removed here.
   * Returns an undo callback, or null when nothing was removed.
   */
  public removeFromQueue(removeAt: number): (() => void) | null {
    if (this.parkedGuest) return null;
    const stateStore = playerStoreApi.getState();
    const queue = stateStore.queue;
    const invalidIndex =
      removeAt < 0 ||
      removeAt >= queue.length ||
      removeAt === stateStore.currentIndex;
    if (invalidIndex) return null;

    const removed = queue[removeAt]!;
    const trimmed = queue.filter((_entry, cursor) => cursor !== removeAt);
    stateStore.setQueue(trimmed);
    // The store normalizes every entry into a fresh array, so remember the array it actually kept.
    const storedQueue = playerStoreApi.getState().queue;
    if (removeAt < stateStore.currentIndex) {
      stateStore.setCurrentTrack(
        stateStore.currentTrack,
        stateStore.currentIndex - 1,
      );
    }

    const updated = playerStoreApi.getState();
    this.preloadUpcomingTrack(updated);
    // Taking the last upcoming entry leaves the current one at the end, so trigger the same refill as a skip.
    if (updated.currentTrack) {
      this.extendQueueWhenDue(
        this.playRun,
        updated.currentTrack.id,
        updated.currentIndex,
        updated.queue.length,
      );
    }

    // Undo is bound to this exact queue array and is ignored after the queue has been replaced or edited.
    return () => {
      if (playerStoreApi.getState().queue === storedQueue) {
        this.insertIntoQueue(removeAt, removed);
      }
    };
  }

  /** Undo for removeFromQueue: reinsert a track at its previous position. */
  public insertIntoQueue(index: number, track: AudioItem): void {
    if (this.parkedGuest) return;
    const stateStore = playerStoreApi.getState();
    const insertAt = Math.max(0, Math.min(index, stateStore.queue.length));
    const queue = stateStore.queue.slice();
    queue.splice(insertAt, 0, track);
    stateStore.setQueue(queue);
    if (stateStore.currentIndex >= 0 && insertAt <= stateStore.currentIndex) {
      stateStore.setCurrentTrack(
        stateStore.currentTrack,
        stateStore.currentIndex + 1,
      );
    }
    this.preloadUpcomingTrack(playerStoreApi.getState());
  }

  public snapshotQueue(): AudioItem[] {
    return playerStoreApi.getState().queue.slice();
  }

  private haltPlayback(): void {
    runtimeRef?.pause();
  }

  private cancelRefillTimer(): void {
    if (!this.refillTimer) return;
    clearTimeout(this.refillTimer);
    this.refillTimer = null;
  }

  private handlePlaybackFailure(failureInfo: {
    trackId: string;
    message: string;
  }): void {
    const stateStore = playerStoreApi.getState();
    const track = stateStore.currentTrack;
    if (!track || track.id !== failureInfo.trackId) return;

    const streamsRefused = failureInfo.message.startsWith(
      REFUSED_STREAM_MARKER,
    );
    const trouble = streamsRefused ? "refused" : "failed";
    if (this.parkedGuest) {
      // A song that will not load is skipped; the guest waits quietly for the host's next song.
      appendLog(
        "yellow",
        "playback",
        `followed song "${track.title}" failed (${failureInfo.message}) — waiting for the host's next song`,
      );
      noteYoutubeIssue(trouble);
      this.markMirrorFailed(track.id);
      this.onFollowError?.({ trackId: track.id });
      return;
    }

    const translate = translatorFor(readLocaleCode());
    // Refusal of every stream usually reflects the connection, not the individual track.
    noteYoutubeIssue(trouble);
    const activeIssue = connectionIssueStore.getState().activeIssue;

    if (blocksPlaybackByConnection(activeIssue)) {
      const blockedNotice = `"${track.title}" failed while ${activeIssue} — stopping instead of auto-skipping`;
      appendLog("yellow", "playback", blockedNotice);
      const blockedDesc = translate("connectivity.playback_blocked_toast_desc");
      const degradedLabel = translate("connectivity.degraded_toast_action");
      const blockedToast = {
        id: "playback-blocked",
        description: blockedDesc,
        action: {
          label: degradedLabel,
          onClick: () => connectionIssueStore.getState().openModal(),
        },
      };
      const blockedTitle = translate(
        "connectivity.playback_blocked_toast_title",
      );
      notifyToast(blockedTitle, "info", blockedToast);
      this.autoSkipFailures = 0;
      this.haltPlayback();
      stateStore.setStatus("idle");
      stateStore.setPosition(0);
      stateStore.setDuration(0);
      stateStore.setCurrentTrack(null, -1);
      return;
    }

    const refusalBody = translate("player.youtube_refused_description");
    const refusalToast = { description: refusalBody };
    this.autoSkipFailures += 1;

    if (this.autoSkipFailures > MAX_AUTO_SKIPS) {
      appendLog(
        "red",
        "playback",
        `${this.autoSkipFailures} consecutive tracks failed to play — stopping instead of skipping further`,
      );
      if (streamsRefused) {
        const refusedTitle = translate("player.youtube_refused_title");
        notifyToast(refusedTitle, "error", refusalToast);
      } else {
        const stoppedMessage = translate(
          "player.playback_stopped_too_many_errors",
        );
        notifyToast(stoppedMessage, "error");
      }
      this.autoSkipFailures = 0;
      this.haltPlayback();
      stateStore.setStatus("idle");
      stateStore.setPosition(0);
      stateStore.setDuration(0);
      stateStore.setCurrentTrack(null, -1);
      return;
    }

    console.error("[PlaybackError]", failureInfo.trackId, failureInfo.message);
    const skipNotice = `"${track.title}" failed (${failureInfo.message}) — skipping to next`;
    appendLog("yellow", "playback", skipNotice);
    if (streamsRefused) {
      const refusedTitle = translate("player.youtube_refused_title");
      notifyToast(refusedTitle, "error", refusalToast);
    } else {
      const unavailableTitle = translate("player.track_unavailable_title");
      let trackLabel = track.title;
      if (track.artists) {
        trackLabel = `${track.title} — ${track.artists}`;
      }
      notifyToast(unavailableTitle, "error", { description: trackLabel });
    }
    void this.skipNext();
  }

  /** Queue refill trigger: radio asks early with one song left; similar autoplay asks at the last song. */
  private extendQueueWhenDue(
    session: number,
    seedTrackId: string,
    index: number,
    queueLength: number,
  ): void {
    this.topUpShuffleWindow();
    const latest = playerStoreApi.getState();
    const length = Math.max(queueLength, latest.queue.length);
    const radio = isRadioQueue(latest.playbackContext);
    const refillDue = radio
      ? radioRefillNeeded(length, index)
      : index === length - 1;
    if (refillDue) this.scheduleSimilarRefill(session, seedTrackId);
  }

  private scheduleSimilarRefill(session: number, seedTrackId: string): void {
    this.cancelRefillTimer();
    this.refillTimer = setTimeout(() => {
      void this.appendSimilarForSeed(session, seedTrackId);
    }, REFILL_DEBOUNCE_MS);
  }

  private appendSimilarForSeed(
    session: number,
    seedTrackId: string,
  ): Promise<void> {
    const existing = this.sharedRadioRequest;
    if (existing) return existing;

    const request = this.loadSimilarAdditions(session, seedTrackId).finally(
      () => {
        if (this.sharedRadioRequest === request) this.sharedRadioRequest = null;
      },
    );
    this.sharedRadioRequest = request;
    return request;
  }

  private async loadSimilarAdditions(
    session: number,
    seedTrackId: string,
  ): Promise<void> {
    const before = playerStoreApi.getState();
    // Radio keeps going by itself; ordinary queues continue only when autoplay similar is enabled.
    const radio = isRadioQueue(before.playbackContext);
    if (!radio && !canAutoplaySimilar(before)) return;
    if (isLocalTrack(seedTrackId)) return;
    const startedInContext = before.playbackContext;

    const visitedIds = before.queue
      .map((entry) => entry.id)
      .filter((id) => !isLocalTrack(id));
    const wanted = similarBatchCount(before.queue.length);

    let fetchedTracks: RadioTrackDto[];
    let stationSource: RadioOriginKind;
    try {
      if (isWaveQueue(before.playbackContext)) {
        fetchedTracks = await this.fetchWaveBatch(
          this.waveOptions,
          wanted,
          visitedIds.slice(-300),
        );
        stationSource = "air";
      } else {
        const station = await apiClient.getRadio(seedTrackId, {
          history: visitedIds.slice(-20),
          k: wanted,
        });
        fetchedTracks = station.items;
        stationSource = station.source;
      }
    } catch (failure) {
      const failureDetail =
        failure instanceof Error ? failure.message : String(failure);
      appendLog(
        "yellow",
        "radio",
        `similar tracks fetch failed: ${failureDetail}`,
      );
      return;
    }

    const after = playerStoreApi.getState();
    // A station remains valid while the same context is active, even across skips;
    // ordinary queues only accept results for the exact session that requested them.
    if (radio) {
      if (after.playbackContext !== startedInContext) return;
    } else if (session !== this.playRun) {
      return;
    }
    if (!radio && !canAutoplaySimilar(after)) return;

    const alreadyQueued = new Set(after.queue.map((entry) => entry.id));
    const newTracks = filterRecommendedQueue(
      fetchedTracks
        .map(toTrackModel)
        .filter(
          (entry) => !alreadyQueued.has(entry.id) && !isHiddenQueueItem(entry),
        ),
    );
    if (newTracks.length === 0) return;

    const previewText = newTracks
      .slice(0, 3)
      .map(describeRadioTrack)
      .join(", ");
    appendLog(
      "green",
      "radio",
      `appending ${newTracks.length} tracks from ${formatRadioSource(stationSource)} (history=${visitedIds.length}): [${previewText}]`,
    );
    after.setQueue([...after.queue, ...newTracks]);
    this.queueAiChecks(newTracks.slice(0, 10));
    this.preloadUpcomingTrack(after);
  }

  private async syncDiscordActivity(
    _state: PlaybackSnapshot,
    _trackChanged = false,
  ): Promise<void> {}

  private preloadUpcomingTrack(state: PlaybackSnapshot): void {
    const { queue, currentIndex } = state;
    let next: AudioItem | null = null;
    const hasNextSlot = currentIndex >= 0 && currentIndex < queue.length - 1;
    if (hasNextSlot) {
      next = queue[currentIndex + 1] ?? null;
    } else if (
      state.repeat === "all" &&
      queue.length > 0 &&
      !isRadioQueue(state.playbackContext)
    ) {
      next = queue[0] ?? null;
    }

    if (!next) {
      this.preloadPairKey = null;
      return;
    }

    const activeId = state.currentTrack?.id || "none";
    const pairKey = `${activeId}->${next.id}`;
    if (this.preloadPairKey === pairKey) return;
    this.preloadPairKey = pairKey;

    // Check the next few queue songs ahead in the background.
    const lookaheadStart = hasNextSlot ? currentIndex + 1 : 0;
    const lookahead: AudioItem[] = [];
    for (let offset = 0; offset < 3 && lookaheadStart + offset < queue.length; offset += 1) {
      const candidate = queue[lookaheadStart + offset];
      if (candidate) lookahead.push(candidate);
    }
    this.queueAiChecks(lookahead);

    if (next.coverUrl) void warmCoverArt(next.coverUrl);
    if (!isLocalTrack(next.id)) {
      void warmAvatars(next.artistId, next.artistList);
    }
    if (!lyricsCacheStore.has(next.id)) {
      void this.prefetchTrackLyrics(next.id, buildLyricsHint(next));
    }
    void localTrackDb.putTrack(next);
    if (runtimeRef) void runtimeRef.preloadTrack(next);
  }

  private async prefetchTrackLyrics(
    trackId: string,
    hint?: LyricSearchHint,
  ): Promise<void> {
    if (!trackId || isLocalTrack(trackId)) return;
    if (lyricsCacheStore.has(trackId)) return;

    const alreadyRunning = this.lyricsPrefetchJobs.get(trackId);
    if (alreadyRunning) return alreadyRunning;

    const job = (async () => {
      try {
        const held = await readCachedLyrics(trackId);
        if (held && !serverRecheckDue(held, Date.now())) return;

        let topChoice: LyricCandidate | null = null;
        const collectedProviders: ProviderOption[] = [];
        const abortController = new AbortController();
        const abortTimer = setTimeout(
          () => abortController.abort(),
          PREFETCH_TIMEOUT_MS,
        );
        let validatorTag: string | undefined;

        const stream = apiClient.streamLyrics(
          trackId,
          abortController.signal,
          hint,
          held ? cachedEtagFor(held) : undefined,
        );
        for await (const event of stream) {
          const eventKind = event.type;
          if (eventKind === "validator") {
            validatorTag = event.etag;
          } else if (eventKind === "unchanged") {
            clearTimeout(abortTimer);
            void markLyricsOnServer(trackId);
            return;
          } else if (eventKind === "provider" && event.status === "found") {
            const foundCandidate = event.candidate;
            collectedProviders.push(providerChoice(foundCandidate));
            const improvesBest =
              !topChoice || isBetterLyric(foundCandidate, topChoice);
            if (isCacheableLyrics(foundCandidate) && improvesBest) {
              topChoice = foundCandidate;
            }
          } else if (eventKind === "done") {
            break;
          }
        }
        clearTimeout(abortTimer);

        // Cache each provider's result, not just the winner, so manual switching is instant.
        // Direct provider requests run together alongside the server stream.
        const directTrack = {
          id: trackId,
          title: hint?.title ?? "",
          artists: hint?.artist ?? "",
          coverUrl: "",
          durationMs: hint?.durationMs ?? 0,
        } as AudioItem;
        const directResults = await this.requestProvidersDirect(
          directTrack,
          abortController.signal,
        ).catch(() => [] as LyricCandidate[]);

        const byProvider = new Map(
          collectedProviders.map((entry) => [entry.provider, entry] as const),
        );
        for (const foundCandidate of directResults) {
          if (!isCacheableLyrics(foundCandidate)) continue;
          byProvider.set(
            foundCandidate.provider,
            providerChoice(foundCandidate),
          );
          lyricsCacheStore.setProvider(trackId, foundCandidate);
          if (!topChoice || isBetterLyric(foundCandidate, topChoice)) {
            topChoice = foundCandidate;
          }
        }

        const allProviders = [...byProvider.values()];
        const hasSomething = Boolean(topChoice || allProviders[0]);
        if (allProviders.length > 0 && hasSomething) {
          const winner =
            topChoice && isCacheableLyrics(topChoice)
              ? topChoice
              : allProviders[0]!.candidate;
          void persistLyrics(trackId, winner, allProviders, validatorTag);
        }
      } catch {
      } finally {
        this.lyricsPrefetchJobs.delete(trackId);
      }
    })();

    this.lyricsPrefetchJobs.set(trackId, job);
    return job;
  }

  /** Query every provider together and return all candidates; callers choose, show and cache each one. */
  private async requestProvidersDirect(
    track: AudioItem,
    signal: AbortSignal,
  ): Promise<LyricCandidate[]> {
    const hint = buildLyricsHint(track);
    const extra = {
      synced: (h: LyricSearchHint, s?: AbortSignal) => fetchSyncedFor(h, s),
      genius: (h: LyricSearchHint, s?: AbortSignal) => fetchGeniusFor(h, s),
    } as never;
    return runLyricsProvidersTogether(hint, signal, extra).catch(
      () => [] as LyricCandidate[],
    );
  }

  /** Parallel provider fetch: show the best result as it arrives and upgrade whenever a better one lands. */
  private async requestProvidersParallel(
    track: AudioItem,
    token: number,
    signal: AbortSignal,
  ): Promise<{ best: LyricCandidate | null; instrumental: boolean }> {
    const trackId = track.id;
    let topChoice: LyricCandidate | null = null;
    let instrumentalFound = false;
    const providerMap = new Map<string, ProviderOption>();
    const isCurrent = () => token === this.lyricsEpoch && !signal.aborted;

    let persistTimeout: ReturnType<typeof setTimeout> | null = null;
    const persistCollected = () => {
      if (!isCurrent()) return;
      const providerEntries = [...providerMap.values()];
      if (topChoice) {
        void persistLyrics(trackId, topChoice, providerEntries);
      } else if (providerEntries.length > 0) {
        void persistLyrics(
          trackId,
          providerEntries[0]!.candidate,
          providerEntries,
        );
      }
    };
    const schedulePersist = () => {
      if (persistTimeout) clearTimeout(persistTimeout);
      persistTimeout = setTimeout(() => {
        persistTimeout = null;
        persistCollected();
      }, PERSIST_DEBOUNCE_MS);
    };

    const rankedProviders = () =>
      [...providerMap.values()].sort((left, right) =>
        compareLyricRank(left.candidate, right.candidate),
      );

    const accept = (pickedLyric: LyricCandidate) => {
      if (!isCurrent() || !isCacheableLyrics(pickedLyric)) return;
      providerMap.set(pickedLyric.provider, providerChoice(pickedLyric));
      lyricsCacheStore.setProvider(trackId, pickedLyric);
      schedulePersist();

      const isNewWinner = !topChoice || isBetterLyric(pickedLyric, topChoice);
      if (!isNewWinner) {
        lyricsStateStore.getState().setLyricsState({
          availableProviders: rankedProviders(),
        });
        return;
      }

      topChoice = pickedLyric;
      const parsedLyrics = parseLyricsBody(
        pickedLyric.lyrics.content,
        pickedLyric.lyrics.format,
      );
      const lyricsStoreState = lyricsStateStore.getState();
      lyricsStoreState.setLyricsState({
        lyricsLoading: false,
        lyricsError: null,
        instrumental: false,
        activeProvider: pickedLyric.provider,
        availableProviders: rankedProviders(),
        rawLyrics: pickedLyric.lyrics.content,
        rawFormat: pickedLyric.lyrics.format,
        braccatoLyrics: parsedLyrics.braccatoLyrics,
        syncedLines: parsedLyrics.syncedLines,
        plainLyrics: parsedLyrics.plainLyrics,
        lyricsQuality: pickedLyric.quality.total,
      });
      lyricsStoreState.upgradeJapaneseRomanization(trackId);
      appendLog(
        "green",
        "lyrics",
        `parallel ${pickedLyric.provider} q=${pickedLyric.quality.total} sync=${pickedLyric.syncLevel}`,
      );
    };

    const hint = buildLyricsHint(track);
    const extra = {
      synced: (h: LyricSearchHint, s?: AbortSignal) => fetchSyncedFor(h, s),
      genius: (h: LyricSearchHint, s?: AbortSignal) => fetchGeniusFor(h, s),
    } as never;

    let serverFinished = false;
    const serverTask = (async () => {
      try {
        const stream = apiClient.streamLyrics(trackId, signal, hint, undefined);
        for await (const event of stream) {
          if (!isCurrent()) break;
          if (event.type === "provider" && event.status === "found") {
            accept(event.candidate);
          } else if (event.type === "done") {
            if (event.instrumental && !topChoice) instrumentalFound = true;
            break;
          }
        }
      } catch {
        // Standalone use may have no server; the direct provider requests below still run.
      } finally {
        serverFinished = true;
      }
    })();

    const directTask = runLyricsProvidersTogether(
      hint,
      signal,
      extra,
      (pickedLyric) => accept(pickedLyric),
    ).catch(() => [] as LyricCandidate[]);

    const [directResults] = await Promise.all([directTask, serverTask]);
    void serverFinished;
    for (const pickedLyric of directResults) accept(pickedLyric);

    if (persistTimeout) {
      clearTimeout(persistTimeout);
      persistTimeout = null;
    }
    persistCollected();
    if (!topChoice) {
      return { best: null, instrumental: instrumentalFound };
    }
    appendLog("cyan", "lyrics", "parallel done");
    return { best: topChoice, instrumental: instrumentalFound };
  }

  /** Fetch lyrics from one named provider on demand for the manual provider switcher. */
  async fetchProviderLyrics(
    providerName: string,
    track?: AudioItem | null,
  ): Promise<ProviderOption | null> {
    const target = track ?? playerStoreApi.getState().currentTrack;
    if (!target) return null;

    const hint = buildLyricsHint(target);
    const signal = this.lyricsAbortController?.signal;
    let foundLyric: LyricCandidate | null = null;

    if (providerName === "Genius") {
      foundLyric = await fetchGeniusFor(hint, signal).catch(() => null);
    } else if (providerName === "Synced" || providerName === "LRCLIB") {
      const syncedResult = await fetchSyncedFor(hint, signal).catch(() => null);
      foundLyric =
        syncedResult ??
        (await fetchNamedLyricsProvider("LRCLIB", hint, signal).catch(
          () => null,
        ));
    } else {
      foundLyric = await fetchNamedLyricsProvider(
        providerName,
        hint,
        signal,
      ).catch(() => null);
    }
    if (!foundLyric) return null;

    if (isCacheableLyrics(foundLyric)) {
      lyricsCacheStore.setProvider(target.id, foundLyric);
      const remainingProviders = lyricsStateStore
        .getState()
        .availableProviders.filter(
          (entry) => entry.provider !== foundLyric.provider,
        );
      const mergedProviders = [
        ...remainingProviders,
        providerChoice(foundLyric),
      ];
      void persistLyrics(target.id, foundLyric, mergedProviders);
      lyricsStateStore
        .getState()
        .setLyricsState({ availableProviders: mergedProviders });
    }
    return providerChoice(foundLyric);
  }

  private displayLyricCandidate(
    lyricsTrackId: string,
    pickedLyric: LyricCandidate,
    availableProviders: CachedLyricItem["availableProviders"],
  ): void {
    const parsedLyrics = parseLyricsBody(
      pickedLyric.lyrics.content,
      pickedLyric.lyrics.format,
    );
    const lyricsStoreState = lyricsStateStore.getState();
    lyricsStoreState.setLyricsState({
      lyricsLoading: false,
      lyricsError: null,
      rawLyrics: pickedLyric.lyrics.content,
      rawFormat: pickedLyric.lyrics.format,
      braccatoLyrics: parsedLyrics.braccatoLyrics,
      syncedLines: parsedLyrics.syncedLines,
      plainLyrics: parsedLyrics.plainLyrics,
      lyricsQuality: pickedLyric.quality.total,
      currentLyricsTrackId: lyricsTrackId,
      activeProvider: pickedLyric.provider,
      availableProviders,
    });
    lyricsStoreState.upgradeJapaneseRomanization(lyricsTrackId);
  }

  private displayNoLyrics(
    lyricsTrackId: string,
    lyricsError: string | null,
  ): void {
    lyricsStateStore.getState().setLyricsState({
      lyricsLoading: false,
      lyricsError,
      rawLyrics: null,
      rawFormat: null,
      braccatoLyrics: [],
      syncedLines: [],
      plainLyrics: null,
      lyricsQuality: 0,
      currentLyricsTrackId: lyricsTrackId,
      activeProvider: null,
      availableProviders: [],
    });
  }

  refreshLyricsOf(refreshIds: ReadonlySet<string> | null): void {
    const track = playerStoreApi.getState().currentTrack;
    if (!track) return;
    if (refreshIds && !refreshIds.has(track.id)) return;
    this.lyricsTrackId = null;
    void this.loadLyricsForTrack(track);
  }

  private async loadLyricsForTrack(track: AudioItem | null): Promise<void> {
    const lyricsStoreState = lyricsStateStore.getState();
    if (!track) {
      this.lyricsTrackId = null;
      lyricsStoreState.reset();
      return;
    }

    const songId = track.id;
    const duplicateRequest =
      this.lyricsTrackId === songId &&
      lyricsStoreState.currentLyricsTrackId === songId;
    if (duplicateRequest) return;

    if (isLocalTrack(songId)) {
      this.lyricsTrackId = songId;
      this.lyricsEpoch += 1;
      this.lyricsAbortController?.abort();
      this.lyricsAbortController = null;
      this.displayNoLyrics(songId, null);
      return;
    }

    this.lyricsTrackId = songId;
    const token = (this.lyricsEpoch += 1);
    this.lyricsAbortController?.abort();
    const abortController = new AbortController();
    this.lyricsAbortController = abortController;

    const isStale = () =>
      token !== this.lyricsEpoch || abortController.signal.aborted;
    let cachedQuickLyric: LyricCandidate | null = null;
    const held = await readCachedLyrics(songId);
    if (isStale()) return;

    if (held) {
      cachedQuickLyric = held.candidate;
      const heldProviders = held.availableProviders;
      this.displayLyricCandidate(songId, held.candidate, heldProviders);
      const ageSeconds = Math.round((Date.now() - held.lastCheckedAt) / 1000);
      appendLog(
        "cyan",
        "lyrics",
        `held ${held.origin} copy for "${track.title}" (checked ${ageSeconds}s ago)`,
      );
      if (!serverRecheckDue(held, Date.now())) return;
    } else {
      lyricsStoreState.setLyricsState({
        lyricsLoading: true,
        lyricsError: null,
        rawLyrics: null,
        rawFormat: null,
        braccatoLyrics: [],
        syncedLines: [],
        plainLyrics: null,
        lyricsQuality: 0,
        currentLyricsTrackId: songId,
        activeProvider: null,
        availableProviders: [],
      });
    }

    const runningPrefetch = this.lyricsPrefetchJobs.get(songId);
    if (runningPrefetch) {
      try {
        await runningPrefetch;
        if (isStale()) return;
        const recheckedEntry = await readCachedLyrics(songId);
        if (recheckedEntry && !serverRecheckDue(recheckedEntry, Date.now())) {
          this.displayLyricCandidate(
            songId,
            recheckedEntry.candidate,
            recheckedEntry.availableProviders,
          );
          return;
        }
      } catch {
        // A failed prefetch is retried by the full parallel lookup below.
      }
    }

    appendLog("cyan", "lyrics", `fetching for "${track.title}"`);

    try {
      const result = await this.requestProvidersParallel(
        track,
        token,
        abortController.signal,
      );
      if (isStale()) return;
      if (!result.best) {
        this.displayNoLyrics(songId, null);
        if (result.instrumental) {
          lyricsStateStore.getState().setLyricsState({ instrumental: true });
        }
        appendLog(
          "cyan",
          "lyrics",
          "done, no lyrics found (graceful empty state)",
        );
      }
    } catch (failure) {
      if (isStale()) return;
      const failureDetail =
        failure instanceof Error ? failure.message : String(failure);
      appendLog("red", "lyrics", `parallel failed: ${failureDetail}`);
      const hasVisibleLyrics =
        lyricsStateStore.getState().braccatoLyrics.length > 0;
      if (!held && !cachedQuickLyric && !hasVisibleLyrics) {
        this.displayNoLyrics(songId, null);
      }
    } finally {
      if (token === this.lyricsEpoch) {
        lyricsStateStore.getState().setLyricsState({ lyricsLoading: false });
      }
    }
  }
}

const sharedPlayerEngine = new PlayerEngine();
export const playerEngine = sharedPlayerEngine;
