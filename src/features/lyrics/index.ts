// lyric fetching and parsing engine
export {
  fetchLyricaLyrics,
  lyricaToCandidate,
  parseLrcmuxResult,
  parseLrclibResult,
  parseLrcText,
  timedToLrc,
  timedToWordLrc,
  fetchLyricsFromProvider,
  fetchLyricsWithFallback,
  fetchLyricsInParallel,
  KNOWN_LYRICS_PROVIDERS,
  LYRICS_PROVIDER_CHAIN,
} from "./engine/lyricaLyrics";
export type {
  LyricsProviderId,
  LyricsProviderDef,
  LyricaResult,
  TimedLine,
} from "./engine/lyricaLyrics";

export { fetchSyncedLyrics, parseLrcLibSearch } from "./engine/syncedLyrics";
export type { SyncedHit } from "./engine/syncedLyrics";

export {
  fetchGeniusLyrics,
  pickBestGeniusHit,
  parseGeniusSearch,
  extractGeniusHtmlLyrics,
  geniusPlainToLrc,
} from "./engine/geniusLyrics";
export type { GeniusHint, GeniusHit } from "./engine/geniusLyrics";

export { parseRawLyrics, applyLyricsOffset } from "./engine/lyricsParser";
export type { ParsedLyrics, WordData } from "./engine/lyricsParser";

// romanization helpers
export { romanizeJapaneseLine } from "./engine/japaneseRomaji";
export { detectLyricsScript, romanizeLine } from "./engine/romanize";

// stores and caches
export { useLyricsStore, hasSyncedLyricsSources } from "./store/lyricsStore";
export type { LyricsProviderOption } from "./store/lyricsStore";

export {
  lyricsCache,
  isLyricsCandidate,
  shouldCacheLyricsCandidate,
  isProvisionalLyricsCandidate,
  mergeLyricsProvider,
  compareLyricsCandidates,
  isBetterLyricsCandidate,
  isWordLevelSync,
  lyricsTtlMs,
} from "./store/lyricsCache";
export type { CachedLyricsItem } from "./store/lyricsCache";

export {
  readHeldLyrics,
  storeLyrics,
  needsServerCheck,
  conditionalEtag,
  markLyricsChecked,
  markLyricsStale,
  markAllLyricsStale,
  hasStoredLyrics,
  removeStoredLyrics,
} from "./store/lyricsLibrary";
export type { HeldLyrics } from "./store/lyricsLibrary";

// hooks, UI and canvas renderer
export { useLyricsAnimator } from "./hooks/useLyricsAnimator";
export type { LyricsWord, SyncedLine } from "./hooks/useLyricsAnimator";

export {
  LyricsProviderIsland,
  useOffsetControlVisible,
} from "./ui/LyricsProviderIsland";
export { LyricsNotchControls } from "./ui/LyricsNotchControls";
export { LyricsReportMenu } from "./ui/LyricsReportMenu";

export { LyricsCanvasRenderer } from "./canvas/lyricsCanvasRenderer";
export type { LyricsClock, EdgesListener } from "./canvas/lyricsCanvasRenderer";
