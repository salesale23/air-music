import { pinyin } from "pinyin-pro";
import { romanizeKoreanLine } from "./koreanRomaji";
import { toRomaji } from "wanakana";
import anyAscii from "any-ascii";

export type LyricsScript =
  | "ja"
  | "ko"
  | "zh"
  | "cyrillic"
  | "greek"
  | "arabic"
  | "hebrew"
  | "thai"
  | "devanagari"
  | "latin"
  | "other";

type CountedScript = Exclude<LyricsScript, "ja" | "ko" | "latin">;

const ZERO_COUNTS: Record<LyricsScript, number> = {
  ja: 0,
  ko: 0,
  zh: 0,
  cyrillic: 0,
  greek: 0,
  arabic: 0,
  hebrew: 0,
  thai: 0,
  devanagari: 0,
  latin: 0,
  other: 0,
};

interface ScriptSpan {
  readonly from: number;
  readonly to: number;
  readonly script: LyricsScript;
}

/** unicode blocks that settle a character's script before any letter fallback */
const SCRIPT_SPANS: readonly ScriptSpan[] = [
  { from: 0x3040, to: 0x30ff, script: "ja" },
  { from: 0xac00, to: 0xd7ff, script: "ko" },
  { from: 0x4e00, to: 0x9fff, script: "zh" },
  { from: 0x0400, to: 0x04ff, script: "cyrillic" },
  { from: 0x0370, to: 0x03ff, script: "greek" },
  { from: 0x0590, to: 0x05ff, script: "hebrew" },
  { from: 0x0600, to: 0x06ff, script: "arabic" },
  { from: 0x0900, to: 0x097f, script: "devanagari" },
  { from: 0x0e00, to: 0x0e7f, script: "thai" },
];

/** contenders for the winning count, in tie-break order */
const COUNT_ORDER: readonly CountedScript[] = [
  "zh",
  "cyrillic",
  "greek",
  "arabic",
  "hebrew",
  "thai",
  "devanagari",
  "other",
];

const LATIN_LETTER = /[A-Za-z]/;
const ANY_LETTER = /\p{L}/u;
const NON_ASCII = /[^\p{ASCII}]/u;
const NON_LATIN_RUN = /[^\p{ASCII}]+/gu;
const KANA = /[\u3040-\u30ff]/;
const KANJI = /[\u4e00-\u9fff]/;
const HANGUL = /[\uac00-\ud7af]/;
const KANA_OR_KANJI = /[\u3040-\u30ff\u4e00-\u9fff]/;
const UPPER_RUN = /[A-Z]+/g;
const KANJI_GLOBAL = /[\u4e00-\u9fff]/g;
const WHITESPACE_RUN = /\s+/g;

const CACHE_LIMIT = 5000;
const CACHE_VERSION = `#v2`;
const romanCache = new Map<string, string>();

/** transliterators for scripts that use a dedicated converter */
const DEDICATED_TRANSLITERATORS: Partial<
  Record<LyricsScript, (text: string) => string>
> = {
  zh: (text) => cleanup(pinyin(text, { toneType: "symbol" })),
  ko: (text) => cleanup(romanizeKoreanLine(text)),
};

function cleanup(text: string): string {
  return text.replace(WHITESPACE_RUN, " ").trim();
}

function lowercaseLatin(text: string): string {
  return text.replace(UPPER_RUN, (block) => block.toLowerCase());
}

function scriptOf(char: string): LyricsScript {
  const code = char.codePointAt(0) ?? 0;
  for (const span of SCRIPT_SPANS) {
    if (code >= span.from && code <= span.to) return span.script;
  }
  if (LATIN_LETTER.test(char)) return "latin";
  return ANY_LETTER.test(char) ? "other" : "latin";
}

function countScripts(texts: readonly string[]): Record<LyricsScript, number> {
  const totals: Record<LyricsScript, number> = { ...ZERO_COUNTS };
  for (const text of texts) {
    for (const char of text) {
      totals[scriptOf(char)] += 1;
    }
  }
  return totals;
}

export function detectLyricsScript(texts: readonly string[]): LyricsScript {
  const totals = countScripts(texts);
  // any kana at all marks the song Japanese, even kanji-heavy ones
  if (totals.ja > 0) return "ja";
  if (totals.ko > 0) return "ko";
  let winner: LyricsScript = "latin";
  let leading = 0;
  for (const candidate of COUNT_ORDER) {
    if (totals[candidate] > leading) {
      leading = totals[candidate];
      winner = candidate;
    }
  }
  return winner;
}

function countLetterKinds(text: string): { latin: number; nonLatin: number } {
  let latin = 0;
  let nonLatin = 0;
  for (const char of text) {
    const script = scriptOf(char);
    if (script === "latin") {
      latin += 1;
    } else if (script !== "other" || ANY_LETTER.test(char)) {
      nonLatin += 1;
    }
  }
  return { latin, nonLatin };
}

function mostlyNonLatinLetters(text: string): boolean {
  const { latin, nonLatin } = countLetterKinds(text);
  return nonLatin >= 2 && nonLatin > latin;
}

function romanizeJapanese(text: string): string {
  // kana goes through wanakana; kanji runs wait for the dictionary upgrade
  return cleanup(toRomaji(text.replace(KANJI_GLOBAL, " ")));
}

function romanizeSchematic(text: string): string {
  return cleanup(anyAscii(text));
}

function transliterate(text: string, script: LyricsScript): string {
  if (script === "ja") return romanizeJapanese(text);
  if (script === "latin") return "";
  const dedicated = DEDICATED_TRANSLITERATORS[script];
  return dedicated ? dedicated(text) : romanizeSchematic(text);
}

function cacheKey(script: LyricsScript, trimmed: string): string {
  return `${script}:${trimmed}${CACHE_VERSION}`;
}

/** lowercase romanization that still reads as Latin text, or nothing usable */
function usableRomanization(normalized: string, source: string): string {
  if (!normalized || normalized === source) return "";
  if (!LATIN_LETTER.test(normalized)) return "";
  return KANA_OR_KANJI.test(normalized) ? "" : normalized;
}

function storeRomanization(key: string, value: string): void {
  if (romanCache.size >= CACHE_LIMIT) romanCache.clear();
  romanCache.set(key, value);
}

export function romanizeLine(
  text: string,
  script: LyricsScript,
): string | null {
  const trimmed = text.trim();
  if (!trimmed || script === "latin") return null;
  if (hasLatinLetters(trimmed) && !mostlyNonLatinLetters(trimmed)) return null;
  if (!mostlyNonLatinLetters(trimmed)) return null;

  const key = cacheKey(script, trimmed);
  const hit = romanCache.get(key);
  if (hit !== undefined) return hit || null;

  const converted = lowercaseLatin(transliterate(trimmed, script).trim());
  const value = usableRomanization(converted, trimmed);
  storeRomanization(key, value);
  return value || null;
}

function hasLatinLetters(text: string): boolean {
  return LATIN_LETTER.test(text);
}

/** script to try first for one line of a song whose overall script is already known */
function pickLineScript(text: string, songScript: LyricsScript): LyricsScript {
  if (HANGUL.test(text)) return "ko";
  if (KANA.test(text)) return "ja";
  if (KANJI.test(text)) return songScript === "ja" ? "ja" : "zh";
  const own = detectLyricsScript([text]);
  return own === "latin" ? songScript : own;
}

function romanizeMixedLine(text: string, script: LyricsScript): string | null {
  if (script === "latin") return null;
  let replaced = false;
  const mixed = text.replace(NON_LATIN_RUN, (run) => {
    const converted = romanizeLine(run, script);
    if (converted) replaced = true;
    return converted ?? run;
  });
  if (!replaced) return null;
  const cleaned = cleanup(mixed);
  return cleaned && cleaned !== text.trim() ? lowercaseLatin(cleaned) : null;
}

function romanizeSongLine(
  text: string,
  songScript: LyricsScript,
): string | null {
  const script = pickLineScript(text, songScript);
  const whole = romanizeLine(text, script);
  if (whole) return whole;
  if (script !== "ja") {
    // latin-heavy lines may still carry Japanese runs worth converting
    const japaneseRuns = romanizeMixedLine(text, "ja");
    if (japaneseRuns) return japaneseRuns;
  }
  return romanizeMixedLine(text, script === "latin" ? songScript : script);
}

export function detectAndRomanizeLines(
  texts: readonly string[],
): (string | null)[] {
  if (!texts.some((text) => NON_ASCII.test(text))) {
    return texts.map(() => null);
  }
  const songScript = detectLyricsScript(texts);
  return texts.map((text) => romanizeSongLine(text, songScript));
}

export function lineScript(text: string): LyricsScript {
  return detectLyricsScript([text]);
}
