import type {
  LyricsCandidate as Candidate,
  LyricsSyncLevel as SyncLevel,
} from "@/shared/contracts/lyrics";
import type { LyricsProviderOption as ProviderOption } from "./lyricsStore";
import { parseRawLyrics as parseLyrics } from "../engine/lyricsParser";

export interface CachedLyricsItem {
  readonly trackId: string;
  readonly candidate: Candidate;
  readonly providers?: Record<string, Candidate>;
  readonly availableProviders?: ProviderOption[];
  readonly timestamp: number;
}

const CAP = 250;
const DAY = 24 * 60 * 60 * 1000;
const WORD_TTL = 7 * DAY;
const UPGRADABLE_TTL = 6 * 60 * 60 * 1000;

const SYNC_RANK: Record<SyncLevel, number> = {
  plain: 0,
  line_level: 1,
  syllable_level: 2,
  word_level: 3,
};

/** provider names (already normalised to words) with provisional plain/line output */
const PROVISIONAL: ReadonlySet<string> = new Set([
  "cadence",
  "polaris",
  "polaris mono",
]);

/** word-timed providers that lose a quality tie to the others */
const LOW_WORD_TIER: ReadonlySet<string> = new Set(["polaris mono", "binimum"]);

const ID_TAG = /^\[[a-z#]+:[^\]]*\]$/i;
const SEPARATORS = /[-_]/g;

const usableMemo = new WeakMap<Candidate, boolean>();

export const isWordLevelSync = (syncLevel: SyncLevel): boolean =>
  syncLevel === "word_level" || syncLevel === "syllable_level";

/**
 * How long a stored text of this sync level is trusted before the server is
 * asked again. Line-timed and plain texts can still be upgraded to words, so
 * they are revalidated every few hours (the server answers 304 via ETag while
 * the text is unchanged); word or syllable timing only changes when replaced
 * by hand, so it is revalidated weekly.
 */
export const lyricsTtlMs = (syncLevel: SyncLevel): number =>
  isWordLevelSync(syncLevel) ? WORD_TTL : UPGRADABLE_TTL;

export const isLyricsCandidate = (value: unknown): value is Candidate => {
  const lyrics = (value as { lyrics?: { content?: unknown } } | null)?.lyrics;
  if (typeof lyrics?.content !== "string") return false;
  return lyrics.content.length > 0;
};

function readableLine(content: string, format?: string): boolean {
  const { braccatoLyrics } = parseLyrics(content, format);
  return braccatoLyrics.some((line) => {
    const text = (line.words ?? "").trim();
    return text.length > 0 && !ID_TAG.test(text);
  });
}

export const hasUsableLyrics = (candidate?: Candidate | null): boolean => {
  const content = candidate?.lyrics?.content;
  if (typeof content !== "string" || !content.trim()) return false;
  const key = candidate as Candidate;
  const remembered = usableMemo.get(key);
  if (remembered !== undefined) return remembered;
  const usable = readableLine(content, key.lyrics.format);
  usableMemo.set(key, usable);
  return usable;
};

export const shouldCacheLyricsCandidate = (
  candidate?: Candidate | null,
): boolean => hasUsableLyrics(candidate);

/** provider name reduced to lowercase words, for the few names that compare by meaning */
function wordsOf(provider: string | undefined): string {
  return (provider || "").toLowerCase().trim().replace(SEPARATORS, " ");
}

export const isProvisionalLyricsCandidate = (
  candidate?: Candidate | null,
): boolean => {
  if (!candidate) return false;
  if (!PROVISIONAL.has(wordsOf(candidate.provider))) return false;
  return !isWordLevelSync(candidate.syncLevel);
};

function providerKey(provider: string): string {
  return provider.toLowerCase().trim();
}

export const mergeLyricsProvider = (
  providers: Record<string, Candidate>,
  candidate: Candidate,
): void => {
  if (!shouldCacheLyricsCandidate(candidate)) return;
  const key = providerKey(candidate.provider);
  const held = providers[key];
  const downgrade =
    held !== undefined &&
    isProvisionalLyricsCandidate(candidate) &&
    !isProvisionalLyricsCandidate(held);
  if (downgrade) return;
  providers[key] = candidate;
};

function tieBreak(a: Candidate, b: Candidate): number {
  if (!isWordLevelSync(a.syncLevel) || !isWordLevelSync(b.syncLevel)) return 0;
  if (LOW_WORD_TIER.has(wordsOf(a.provider))) return -1;
  if (LOW_WORD_TIER.has(wordsOf(b.provider))) return 1;
  return 0;
}

/** orders candidates by top priority, then sync depth, quality, and word provider preference */
export const compareLyricsCandidates = (a: Candidate, b: Candidate): number => {
  if (a.topPriority !== b.topPriority) return a.topPriority ? -1 : 1;
  const delta = (SYNC_RANK[b.syncLevel] ?? 0) - (SYNC_RANK[a.syncLevel] ?? 0);
  if (delta !== 0) return delta;
  if (a.quality.total !== b.quality.total) {
    return b.quality.total - a.quality.total;
  }
  return tieBreak(a, b);
};

export const isBetterLyricsCandidate = (
  next: Candidate,
  current: Candidate,
): boolean => compareLyricsCandidates(next, current) < 0;

/** a candidate wrapped as a selectable provider option */
export const providerOption = (candidate: Candidate): ProviderOption => ({
  provider: candidate.provider,
  syncLevel: candidate.syncLevel,
  quality: candidate.quality.total,
  candidate,
});

/** the usable candidates of a provider map, best first, as provider options */
function rankOptions(providers: Record<string, Candidate>): ProviderOption[] {
  const options: ProviderOption[] = [];
  for (const candidate of Object.values(providers)) {
    if (shouldCacheLyricsCandidate(candidate)) {
      options.push(providerOption(candidate));
    }
  }
  return options.sort((left, right) =>
    compareLyricsCandidates(left.candidate, right.candidate),
  );
}

function chooseBest(
  existing: Candidate | undefined,
  incoming: Candidate,
  ranked: ProviderOption[],
): Candidate {
  if (existing && shouldCacheLyricsCandidate(existing)) {
    return isBetterLyricsCandidate(incoming, existing) ? incoming : existing;
  }
  return ranked[0]?.candidate || incoming;
}

function mergeInto(
  existing: CachedLyricsItem | null,
  candidates: Candidate[],
): Record<string, Candidate> {
  const providers: Record<string, Candidate> = { ...existing?.providers };
  for (const candidate of candidates) mergeLyricsProvider(providers, candidate);
  return providers;
}

class LyricsCache {
  private entries = new Map<string, CachedLyricsItem>();

  get(trackId: string): CachedLyricsItem | null {
    const item = this.entries.get(trackId);
    if (!item) return null;
    this.entries.delete(trackId);
    this.entries.set(trackId, item);
    return item;
  }

  getProvider(trackId: string, provider: string): Candidate | null {
    const providers = this.get(trackId)?.providers;
    if (!providers) return null;
    return providers[providerKey(provider)] || null;
  }

  has(trackId: string, provider?: string): boolean {
    if (provider) return Boolean(this.getProvider(trackId, provider));
    return this.entries.has(trackId);
  }

  setProvider(trackId: string, candidate: Candidate) {
    if (!shouldCacheLyricsCandidate(candidate)) return;
    const existing = this.get(trackId);
    const providers = mergeInto(existing, [candidate]);
    const ranked = rankOptions(providers);
    this.store({
      trackId,
      candidate: chooseBest(existing?.candidate, candidate, ranked),
      providers,
      availableProviders: ranked,
      timestamp: Date.now(),
    });
  }

  set(
    trackId: string,
    candidate: Candidate,
    availableProviders?: ProviderOption[],
  ) {
    const existing = this.get(trackId);
    const incoming: Candidate[] = [candidate];
    for (const option of availableProviders ?? []) {
      if (option.candidate) incoming.push(option.candidate);
    }
    const providers = mergeInto(existing, incoming);
    const valid = rankOptions(providers);
    if (valid.length === 0) return;
    this.store({
      trackId,
      candidate: shouldCacheLyricsCandidate(candidate)
        ? candidate
        : valid[0].candidate,
      providers,
      availableProviders: valid,
      timestamp: Date.now(),
    });
  }

  private store(item: CachedLyricsItem) {
    this.entries.delete(item.trackId);
    this.entries.set(item.trackId, item);
    while (this.entries.size > CAP) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  delete(trackId: string) {
    this.entries.delete(trackId);
  }

  clear() {
    this.entries.clear();
  }

  getStats(): { count: number; bytes: number } {
    return { count: this.entries.size, bytes: 0 };
  }
}

export const lyricsCache = new LyricsCache();
