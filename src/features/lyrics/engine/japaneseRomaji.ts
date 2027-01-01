/**
 * Dictionary-backed Japanese romaji via kuroshiro + kuromoji.
 *
 * Loaded lazily on the first Japanese song only: the ~18 MB dictionary is
 * fetched through the main process (offline, from the installed app) and the
 * tokenizer is built once, then reused. Callers keep showing the fast
 * kana/any-ascii fallback until conversion resolves, so lyrics never block
 * on dictionary loading. Any failure leaves the fallback in place.
 *
 * Licenses: kuroshiro MIT, kuroshiro-analyzer-kuromoji MIT, kuromoji
 * Apache-2.0 (commercial use allowed; license bundled at
 * public/kuromoji/LICENSE-2.0.txt).
 */

const CONVERT_OPTIONS = {
  to: "romaji",
  mode: "spaced",
  romajiSystem: "hepburn",
} as const;

type KuroshiroInstance = {
  init: (analyzer: unknown) => Promise<void>;
  convert: (text: string, options: typeof CONVERT_OPTIONS) => Promise<string>;
};

type AnalyzerInstance = {
  init: () => Promise<void>;
  parse: (text: string) => Promise<unknown>;
};

const DICTIONARY_FILES = [
  "base.dat.gz",
  "check.dat.gz",
  "tid.dat.gz",
  "tid_pos.dat.gz",
  "tid_map.dat.gz",
  "cc.dat.gz",
  "unk.dat.gz",
  "unk_pos.dat.gz",
  "unk_map.dat.gz",
  "unk_char.dat.gz",
  "unk_compat.dat.gz",
  "unk_invoke.dat.gz",
] as const;

let converterInit: Promise<KuroshiroInstance | null> | null = null;

async function resolveDictUrl(): Promise<string> {
  const api = typeof window !== "undefined" ? window.airElectron : undefined;
  const remotePath = await api?.kuromojiDictFile?.(DICTIONARY_FILES[0]);
  if (remotePath) {
    return `air-local-dict://dict/`;
  }
  return `${import.meta.env.BASE_URL}kuromoji/dict/`;
}

async function buildConverter(): Promise<KuroshiroInstance | null> {
  try {
    const [{ default: KuroshiroCtor }, { default: AnalyzerCtor }] =
      await Promise.all([
        import("kuroshiro"),
        import("kuroshiro-analyzer-kuromoji"),
      ]);
    const dictBase = await resolveDictUrl();
    const analyzer = new AnalyzerCtor({
      dictPath: dictBase,
    }) as unknown as AnalyzerInstance;
    const instance = new KuroshiroCtor() as unknown as KuroshiroInstance;
    await instance.init(analyzer);
    return instance;
  } catch {
    return null;
  }
}

function converterFor(): Promise<KuroshiroInstance | null> {
  if (!converterInit) converterInit = buildConverter();
  return converterInit;
}

const romajiCache = new Map<string, string>();
const CACHE_CAPACITY = 5000;

/**
 * Convert a single Japanese line with the dictionary. Resolves null when the
 * dictionary is unavailable or yields nothing usable; callers keep their
 * existing fallback text. Never rejects.
 */
export async function romanizeJapaneseLine(
  text: string,
): Promise<string | null> {
  const trimmedText = text.trim();
  if (!trimmedText) return null;
  const hit = romajiCache.get(trimmedText);
  if (hit !== undefined) return hit || null;
  const engine = await converterFor();
  if (!engine) return null;
  try {
    const converted = await engine.convert(trimmedText, CONVERT_OPTIONS);
    const normalized = converted.replace(/\s+/g, " ").trim().toLowerCase();
    const resultText =
      normalized &&
      normalized !== trimmedText &&
      /[a-z]/.test(normalized) &&
      !/[\u3040-\u30ff\u4e00-\u9fff]/.test(normalized)
        ? normalized
        : "";
    if (romajiCache.size >= CACHE_CAPACITY) romajiCache.clear();
    romajiCache.set(trimmedText, resultText);
    return resultText || null;
  } catch {
    return null;
  }
}
