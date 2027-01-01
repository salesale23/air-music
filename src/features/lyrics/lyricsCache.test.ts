import {
  describe as suite,
  it as check,
  expect as assert,
  beforeEach as resetEach,
  beforeAll as setupAll,
} from "vitest";
import {
  lyricsCache as cache,
  shouldCacheLyricsCandidate as shouldCache,
  isProvisionalLyricsCandidate as isProvisional,
  lyricsTtlMs as ttlFor,
  type LyricsProviderOption as ProviderOption,
} from "./index";
import type { LyricsCandidate as Candidate } from "@/shared/contracts/lyrics";

type Level = "plain" | "line_level" | "word_level" | "syllable_level";
type Kind = "word_synced" | "line_synced" | "plain";

const BASE_CONTENT = "[00:01.00] test lyrics";
const WORD_SYNC_LEVELS: ReadonlySet<Level> = new Set([
  "word_level",
  "syllable_level",
]);
const LINE_SYNC_LEVELS: ReadonlySet<Level> = new Set(["line_level"]);

function kindOf(level: Level): Kind {
  if (WORD_SYNC_LEVELS.has(level)) return "word_synced";
  if (LINE_SYNC_LEVELS.has(level)) return "line_synced";
  return "plain";
}

/** build a candidate with a fixed score breakdown and a configurable total */
function buildCandidate(
  provider: string,
  syncLevel: Level,
  qualityTotal = 80,
  content = BASE_CONTENT,
): Candidate {
  return {
    provider,
    contentKind: kindOf(syncLevel),
    syncLevel,
    quality: {
      total: qualityTotal,
      match: 20,
      content: 30,
      sync: 30,
      source: 0,
      reasons: [],
    },
    lyrics: {
      format: "lrc",
      content,
    },
  };
}

/** in-memory stand-in for the browser storage object */
function makeStorageStub() {
  const pairs = new Map<string, string>();
  return {
    pairs,
    api: {
      getItem: (key: string) => pairs.get(key) ?? null,
      setItem: (key: string, value: string) => pairs.set(key, value),
      removeItem: (key: string) => pairs.delete(key),
      clear: () => pairs.clear(),
      key: (index: number) => Array.from(pairs.keys())[index] ?? null,
      get length() {
        return pairs.size;
      },
    },
  };
}

suite("lyricsCache advanced caching logic", () => {
  const store = makeStorageStub();
  const storageApi = store.api;

  setupAll(() => {
    const propDef = {
      value: storageApi,
      writable: true,
      configurable: true,
    };
    Object.defineProperty(globalThis, "localStorage", propDef);
    if (typeof globalThis.window !== "undefined") {
      Object.defineProperty(window, "localStorage", propDef);
    }
  });

  resetEach(() => {
    store.pairs.clear();
    cache.clear();
  });

  suite("provider word-level validation (shouldCacheLyricsCandidate)", () => {
    check(
      "allows word_level and syllable_level for cadence, polaris, polaris mono",
      () => {
        const permitted: Array<[string, Level]> = [
          ["cadence", "word_level"],
          ["Cadence", "syllable_level"],
          ["polaris", "word_level"],
          ["Polaris Mono", "word_level"],
          ["polaris_mono", "syllable_level"],
        ];
        for (const [provider, level] of permitted) {
          assert(shouldCache(buildCandidate(provider, level))).toBe(true);
        }
      },
    );

    check(
      "keeps plain and line_level from cadence, polaris, polaris mono so they work offline",
      () => {
        const fallbacks = [
          buildCandidate("cadence", "line_level"),
          buildCandidate("cadence", "plain"),
          buildCandidate("Polaris", "line_level"),
          buildCandidate("polaris mono", "line_level"),
          buildCandidate("polaris-mono", "plain"),
        ];
        for (const cand of fallbacks) {
          assert(shouldCache(cand)).toBe(true);
          assert(isProvisional(cand)).toBe(true);
        }
        const wordCandidate = buildCandidate("cadence", "word_level");
        const otherCandidate = buildCandidate("lrclib", "line_level");
        assert(isProvisional(wordCandidate)).toBe(false);
        assert(isProvisional(otherCandidate)).toBe(false);
      },
    );

    check(
      "allows any sync level for other providers (e.g. lrclib, kugou, musixmatch, netease)",
      () => {
        const samples = [
          buildCandidate("lrclib", "line_level"),
          buildCandidate("lrclib", "plain"),
          buildCandidate("kugou", "line_level"),
          buildCandidate("musixmatch", "plain"),
        ];
        for (const cand of samples) {
          assert(shouldCache(cand)).toBe(true);
        }
      },
    );

    check("rejects empty/invalid candidates", () => {
      assert(shouldCache(null)).toBe(false);
      assert(shouldCache(undefined)).toBe(false);
      const empty: Candidate = {
        ...buildCandidate("lrclib", "line_level"),
        lyrics: { content: "", format: "lrc" },
      };
      assert(shouldCache(empty)).toBe(false);
    });
  });

  suite("per-provider caching", () => {
    check("caches multiple providers individually for the same track", () => {
      const lrclibEntry = buildCandidate(
        "lrclib",
        "line_level",
        70,
        "[00:01.00] lrclib line",
      );
      const kugouEntry = buildCandidate(
        "kugou",
        "word_level",
        90,
        "[00:01.00] kugou word",
      );

      cache.setProvider("track_1", lrclibEntry);
      assert(cache.has("track_1")).toBe(true);
      assert(cache.has("track_1", "lrclib")).toBe(true);
      assert(cache.has("track_1", "kugou")).toBe(false);

      cache.setProvider("track_1", kugouEntry);
      assert(cache.has("track_1", "lrclib")).toBe(true);
      assert(cache.has("track_1", "kugou")).toBe(true);

      const storedLrclib = cache.getProvider("track_1", "lrclib");
      const storedKugou = cache.getProvider("track_1", "kugou");
      assert(storedLrclib?.lyrics.content).toBe("[00:01.00] lrclib line");
      assert(storedKugou?.lyrics.content).toBe("[00:01.00] kugou word");

      const record = cache.get("track_1");
      assert(record).not.toBeNull();
      // kugou carries word timing, so it wins as the best entry
      assert(record?.candidate.provider).toBe("kugou");
      assert(record?.availableProviders?.length).toBe(2);
    });

    check(
      "caches provisional lyrics and upgrades them when word-level arrives",
      () => {
        const polarisLine = buildCandidate("Polaris Mono", "line_level", 85);
        cache.setProvider("track_2", polarisLine);
        assert(cache.has("track_2", "Polaris Mono")).toBe(true);
        assert(cache.get("track_2")?.candidate.syncLevel).toBe("line_level");

        const polarisWord = buildCandidate("Polaris Mono", "word_level", 95);
        cache.setProvider("track_2", polarisWord);
        assert(cache.get("track_2")?.candidate.syncLevel).toBe("word_level");

        // a later downgraded answer must not replace the stored word-level text
        cache.setProvider("track_2", polarisLine);
        const kept = cache.getProvider("track_2", "Polaris Mono");
        assert(kept?.syncLevel).toBe("word_level");
      },
    );

    check(
      "preserves individual provider options when set() with availableProviders is called",
      () => {
        const lrclib = buildCandidate("lrclib", "line_level", 65);
        const cadenceWordCand = buildCandidate("cadence", "word_level", 92);
        const cadenceLineCand = buildCandidate("cadence", "line_level", 60);

        const options: ProviderOption[] = [
          {
            provider: "lrclib",
            syncLevel: "line_level",
            quality: 65,
            candidate: lrclib,
          },
          {
            provider: "cadence",
            syncLevel: "word_level",
            quality: 92,
            candidate: cadenceWordCand,
          },
          {
            provider: "cadence_line",
            syncLevel: "line_level",
            quality: 60,
            candidate: cadenceLineCand,
          },
        ];
        cache.set("track_3", lrclib, options);

        assert(cache.has("track_3", "lrclib")).toBe(true);
        assert(cache.has("track_3", "cadence")).toBe(true);
        assert(cache.getProvider("track_3", "cadence")?.syncLevel).toBe(
          "word_level",
        );
      },
    );
  });
});

suite("lyricsTtlMs", () => {
  const ONE_HOUR = 60 * 60 * 1000;

  check(
    "asks the server again every 6 hours for lines and plain text, which can still be upgraded",
    () => {
      assert(ttlFor("plain")).toBe(6 * ONE_HOUR);
      assert(ttlFor("line_level")).toBe(6 * ONE_HOUR);
    },
  );

  check(
    "asks again after a week for a text timed by words or syllables",
    () => {
      assert(ttlFor("word_level")).toBe(7 * 24 * ONE_HOUR);
      assert(ttlFor("syllable_level")).toBe(7 * 24 * ONE_HOUR);
    },
  );
});
