import {
  beforeEach as freshStore,
  describe as suite,
  expect as check,
  it as scenario,
} from "vitest";
import {
  useLyricsStore as lyricsStore,
  type LyricsProviderOption as ProviderOption,
} from "./store/lyricsStore";
import {
  hasUsableLyrics as textIsUsable,
  lyricsCache as cache,
} from "./store/lyricsCache";
import { parseRawLyrics as parseText } from "./engine/lyricsParser";
import type { LyricsCandidate as Candidate } from "@/shared/contracts/lyrics";

const DRAKE_INTRO_LRCLIB_HEADER = "[00:00.00]\r\n";
const TRACK_ID = "drake-intro";
const CACHE_KEY = "drake-intro-cache";
const GENIUS_PROVIDER = "genius";
const BINIMUM_PROVIDER = "binimum";
const LRCLIB_PROVIDER = "lrclib";
const GENIUS_LINES = "Yeah\nLet me take you somewhere";
const BINIMUM_LRC = "[00:01.00] Yeah\n[00:03.00] Let me take you somewhere";
const METADATA_LRC = "[ar:Drake]\n[ti:Intro]\n[length:00:37]";
const SILENT_STAMPS_LRC = "[00:00.00] \n[00:37.00] ";

function buildQuality(total: number) {
  return {
    total,
    match: 0,
    content: 0,
    sync: 0,
    source: 0,
    reasons: [],
  };
}

function buildCandidate(
  provider: string,
  syncLevel: Candidate["syncLevel"],
  format: string,
  content: string,
  total: number,
): Candidate {
  const kind = syncLevel === "plain" ? "plain" : "line_synced";
  return {
    provider,
    contentKind: kind,
    syncLevel,
    quality: buildQuality(total),
    matchedTrack: {
      title: "Intro",
      artists: ["Drake"],
      durationMs: 37000,
    },
    lyrics: { format, content },
  } as Candidate;
}

function asOption(entry: Candidate): ProviderOption {
  return {
    provider: entry.provider,
    syncLevel: entry.syncLevel,
    quality: entry.quality.total,
    candidate: entry,
  };
}

const lrclibEmpty = buildCandidate(
  LRCLIB_PROVIDER,
  "line_level",
  "lrc",
  DRAKE_INTRO_LRCLIB_HEADER.trim(),
  70,
);
const geniusText = buildCandidate(
  GENIUS_PROVIDER,
  "plain",
  "plain",
  GENIUS_LINES,
  40,
);
const binimumSynced = buildCandidate(
  BINIMUM_PROVIDER,
  "line_level",
  "lrc",
  BINIMUM_LRC,
  60,
);

function providerNames(entries: ProviderOption[]): string[] {
  return entries.map((entry) => entry.provider);
}

function showCandidate(shown: Candidate, options: ProviderOption[]) {
  const parsed = parseText(shown.lyrics.content, shown.lyrics.format);
  const { braccatoLyrics, syncedLines, plainLyrics } = parsed;
  lyricsStore.getState().setLyricsState({
    lyricsLoading: false,
    lyricsError: null,
    rawLyrics: shown.lyrics.content,
    rawFormat: shown.lyrics.format,
    braccatoLyrics,
    syncedLines,
    plainLyrics,
    lyricsQuality: shown.quality.total,
    currentLyricsTrackId: TRACK_ID,
    activeProvider: shown.provider,
    availableProviders: options,
  });
}

const cacheKey = () => CACHE_KEY;
const snapshot = () => lyricsStore.getState();

suite("usable lyrics detection", () => {
  scenario(
    "rejects the lrclib answer for Drake - Intro that parses into no lines",
    () => {
      const parsed = parseText(lrclibEmpty.lyrics.content, "lrc");
      check(parsed.braccatoLyrics).toHaveLength(0);
      check(textIsUsable(lrclibEmpty)).toBe(false);
    },
  );

  scenario("rejects whitespace and metadata-only lrc", () => {
    const blank = buildCandidate("a", "plain", "plain", "  \r\n ", 1);
    const metadata = buildCandidate("b", "line_level", "lrc", METADATA_LRC, 1);
    const silentStamps = buildCandidate(
      "c",
      "line_level",
      "lrc",
      SILENT_STAMPS_LRC,
      1,
    );
    check(textIsUsable(blank)).toBe(false);
    check(textIsUsable(metadata)).toBe(false);
    check(textIsUsable(silentStamps)).toBe(false);
  });

  scenario("keeps real text", () => {
    check(textIsUsable(geniusText)).toBe(true);
    check(textIsUsable(binimumSynced)).toBe(true);
  });

  scenario("does not cache an unusable provider", () => {
    const key = cacheKey();
    cache.delete(key);
    cache.setProvider(key, lrclibEmpty);
    check(cache.get(key)).toBeNull();
    cache.set(key, lrclibEmpty, [asOption(lrclibEmpty), asOption(geniusText)]);
    const item = cache.get(key);
    check(item?.candidate.provider).toBe(GENIUS_PROVIDER);
    check(item?.availableProviders?.map((p) => p.provider)).toEqual([
      GENIUS_PROVIDER,
    ]);
    cache.delete(key);
  });
});

suite("provider switching with a provider that has no text", () => {
  freshStore(() => {
    snapshot().reset();
  });

  scenario(
    "never lists a provider without text and falls back to one with text",
    () => {
      showCandidate(lrclibEmpty, [asOption(lrclibEmpty), asOption(geniusText)]);
      const state = snapshot();
      check(providerNames(state.availableProviders)).toEqual([GENIUS_PROVIDER]);
      check(state.activeProvider).toBe(GENIUS_PROVIDER);
      check(state.braccatoLyrics.length).toBeGreaterThan(0);
    },
  );

  scenario(
    "switches away from the stream's first empty answer once a provider with text arrives",
    () => {
      showCandidate(lrclibEmpty, [asOption(lrclibEmpty)]);
      check(snapshot().availableProviders).toHaveLength(0);
      check(snapshot().braccatoLyrics).toHaveLength(0);

      snapshot().setLyricsState({
        availableProviders: [asOption(lrclibEmpty), asOption(geniusText)],
      });
      const state = snapshot();
      check(state.activeProvider).toBe(GENIUS_PROVIDER);
      check(state.braccatoLyrics.length).toBeGreaterThan(0);
    },
  );

  scenario(
    "refuses to select a provider without text and can always switch back",
    () => {
      showCandidate(binimumSynced, [
        asOption(binimumSynced),
        asOption(geniusText),
      ]);
      lyricsStore.setState({
        availableProviders: [
          asOption(binimumSynced),
          asOption(lrclibEmpty),
          asOption(geniusText),
        ],
      });

      snapshot().selectProvider(LRCLIB_PROVIDER);
      check(snapshot().activeProvider).toBe(BINIMUM_PROVIDER);
      check(snapshot().braccatoLyrics.length).toBeGreaterThan(0);

      snapshot().selectProvider(GENIUS_PROVIDER);
      check(snapshot().activeProvider).toBe(GENIUS_PROVIDER);
      snapshot().selectProvider(BINIMUM_PROVIDER);
      check(snapshot().activeProvider).toBe(BINIMUM_PROVIDER);
      check(snapshot().braccatoLyrics.length).toBeGreaterThan(0);
    },
  );
});

suite("fetch-on-demand provider switching", () => {
  scenario(
    "fetches and selects an unfetched provider, keeps current lyrics on miss",
    async () => {
      showCandidate(binimumSynced, [asOption(binimumSynced)]);
      const initial = snapshot();
      const geniusOpt = asOption(geniusText);
      const MISSING_PROVIDER = "missing-provider";
      await initial.selectProviderWithFetch(
        GENIUS_PROVIDER,
        async () => geniusOpt,
      );

      const afterHit = snapshot();
      check(afterHit.activeProvider).toBe(GENIUS_PROVIDER);
      check(providerNames(afterHit.availableProviders)).toContain(
        GENIUS_PROVIDER,
      );
      check(afterHit.providerFetchState[GENIUS_PROVIDER]).toBe("loaded");

      // miss: the current lyrics stay and the miss is recorded
      const plainBefore = afterHit.plainLyrics;
      await afterHit.selectProviderWithFetch(
        MISSING_PROVIDER,
        async () => null,
      );
      const afterMiss = snapshot();
      check(afterMiss.activeProvider).toBe(GENIUS_PROVIDER);
      check(afterMiss.plainLyrics).toBe(plainBefore);
      check(afterMiss.providerFetchState[MISSING_PROVIDER]).toBe("miss");
    },
  );

  scenario(
    "known provider list always offers Genius/LRCLIB/Lrcmux/NetEase/ChartLyrics/lyrics.ovh",
    async () => {
      const { KNOWN_LYRICS_PROVIDERS: knownProviders } =
        await import("./engine/lyricaLyrics");
      const labels = knownProviders.map((definition) => definition.label);
      check(labels).toContain("Genius");
      check(labels).toContain("LRCLIB");
      check(labels).toContain("Lrcmux");
      check(labels).toContain("NetEase");
      check(labels).toContain("ChartLyrics");
      check(labels).toContain("lyrics.ovh");
    },
  );
});
