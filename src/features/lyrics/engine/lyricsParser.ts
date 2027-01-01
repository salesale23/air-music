import { detectParser, type Lyric, type LyricPart } from "@braccato/parsers";
import { detectAndRomanizeLines } from "./romanize";
import { useRomanizationStore } from "../store/romanizationStore";

export interface WordData {
  timeMs: number;
  endMs: number;
  text: string;
  isBackground?: boolean;
}

export interface SyncedLine {
  timeMs: number;
  durationMs?: number;
  text: string;
  romanization?: string;
  isInstrumental?: boolean;
  words?: WordData[];
}

export interface ParsedLyrics {
  braccatoLyrics: Lyric[];
  syncedLines: SyncedLine[];
  plainLyrics: string | null;
}

/** one Musixmatch richsync row: start/end in seconds, l carries the word tokens */
interface RichsyncLine {
  ts?: unknown;
  te?: unknown;
  l?: unknown;
}

/** a richsync token: c is the text, o the offset in seconds */
interface RichsyncWord {
  c?: unknown;
  o?: unknown;
}

/** a word after whitespace tokens have been folded into their neighbours */
interface RichsyncToken {
  c: string;
  o?: number;
}

/** one Musixmatch subtitle row: text plus its start time (time.total, seconds) */
interface MxmSubtitleLine {
  text?: unknown;
  time?: { total?: unknown } | null;
}

const CJK_LEFTOVER = /[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/;
const LATIN_LETTER = /[A-Za-z]/;
const TTML_ROOT = /<tt\b[^>]*>/i;
const TTML_BODY = /<body\b[^>]*>([\s\S]*)<\/body>/i;
const TTML_PARAGRAPH = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    const lower = String(entity).toLowerCase();
    if (lower.startsWith("#x")) {
      return String.fromCodePoint(parseInt(lower.slice(2), 16));
    }
    if (lower.startsWith("#")) {
      return String.fromCodePoint(parseInt(lower.slice(1), 10));
    }
    return NAMED_ENTITIES[lower] ?? match;
  });
}

/** offset in ms from a richsync token, read as relative unless it already lies past the line start */
function richsyncWordStart(offsetSeconds: number, lineStartMs: number): number {
  const offsetMs = Math.round(offsetSeconds * 1000);
  return offsetMs >= lineStartMs ? offsetMs : lineStartMs + offsetMs;
}

function isRichsyncLines(value: unknown): value is RichsyncLine[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return typeof (value[0] as RichsyncLine | null)?.ts === "number";
}

function mergeRichsyncWords(source: unknown): RichsyncToken[] {
  const tokens: (RichsyncWord | null)[] = Array.isArray(source) ? source : [];
  // Musixmatch richsync emits spaces as standalone tokens { c: " ", o: ... }.
  // Merge whitespace tokens into preceding word so words carry their natural trailing space.
  const merged: RichsyncToken[] = [];
  for (const token of tokens) {
    if (!token || typeof token.c !== "string") continue;
    if (token.c.trim().length === 0) {
      const last = merged[merged.length - 1];
      if (last) last.c += token.c;
      continue;
    }
    merged.push({
      c: token.c,
      o: typeof token.o === "number" ? token.o : undefined,
    });
  }
  return merged;
}

function toRichsyncLyric(line: RichsyncLine): Lyric {
  const startMs = Math.round(Number(line.ts) * 1000);
  const endMs = Math.round(Number(line.te) * 1000);
  const words = mergeRichsyncWords(line.l);
  const text = words.map((word) => word.c).join("");
  const parts: LyricPart[] = words.map((word, index, all): LyricPart => {
    const wordStart = richsyncWordStart(word.o ?? 0, startMs);
    const nextOffset = all[index + 1]?.o;
    const nextWordStart =
      nextOffset !== undefined ? richsyncWordStart(nextOffset, startMs) : endMs;
    return {
      startTimeMs: wordStart,
      durationMs: Math.max(0, nextWordStart - wordStart),
      words: word.c,
    };
  });

  return {
    startTimeMs: startMs,
    durationMs: Math.max(0, endMs - startMs),
    words: text,
    parts: parts.length > 0 ? parts : undefined,
  };
}

function tryParseRichsync(raw: string): Lyric[] | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[")) return null;
  try {
    const lines: unknown = JSON.parse(trimmed);
    if (!isRichsyncLines(lines)) return null;
    return lines.map(toRichsyncLyric);
  } catch {
    return null;
  }
}

function isMxmSubtitleLines(
  value: unknown,
): value is (MxmSubtitleLine | null)[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return typeof (value[0] as MxmSubtitleLine | null)?.time?.total === "number";
}

function toMxmSubtitleLyric(line: MxmSubtitleLine | null): Lyric | null {
  const text = typeof line?.text === "string" ? line.text.trim() : "";
  if (!text) return null;
  return {
    startTimeMs: Math.round(Number(line?.time?.total ?? 0) * 1000),
    durationMs: 0,
    words: text,
  };
}

function tryParseMxmSubtitles(raw: string): Lyric[] | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("[")) return null;
  try {
    const lines: unknown = JSON.parse(trimmed);
    if (!isMxmSubtitleLines(lines)) return null;
    const parsed: Lyric[] = [];
    for (const line of lines) {
      const lyric = toMxmSubtitleLyric(line);
      if (lyric) parsed.push(lyric);
    }
    return parsed;
  } catch {
    return null;
  }
}

/** plain text of each line inside an untimed TTML paragraph, tags stripped and entities decoded */
function ttmlParagraphLines(inner: string): string[] {
  const collapsed = inner
    .replace(/\s+/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeXmlEntities(collapsed)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function tryParseUntimedTtml(raw: string): Lyric[] | null {
  if (!TTML_ROOT.test(raw)) return null;
  const body = TTML_BODY.exec(raw)?.[1] ?? raw;
  const lines: Lyric[] = [];
  for (const match of body.matchAll(TTML_PARAGRAPH)) {
    for (const words of ttmlParagraphLines(match[1])) {
      lines.push({ startTimeMs: 0, durationMs: 0, words });
    }
  }
  return lines.length > 0 ? lines : null;
}

/** accepted provider romanization: Latin text for this line, not CJK leftovers and not a copy of the line */
function isUsableProviderRomanization(
  original: string,
  romaji: string,
): boolean {
  if (!romaji.trim() || CJK_LEFTOVER.test(romaji)) return false;
  if (!LATIN_LETTER.test(romaji)) return false;
  if (romaji.trim().toLowerCase() === original.trim().toLowerCase())
    return false;
  return true;
}

/** generates or validates romanization on every line in place and returns the generated values */
function applyLineRomanization(lines: Lyric[]): (string | null)[] {
  // When romanized lyrics are off, convert nothing and don't generate
  // anything (provider romanization is still validated/stripped below so
  // a stale value never leaks into the canvas or overlay).
  const enabled = useRomanizationStore.getState().romanizedLyricsEnabled;
  const generated = enabled
    ? detectAndRomanizeLines(lines.map((line) => line.words ?? ""))
    : lines.map(() => null);
  // Provider romanization is preferred ONLY when it is actually Latin
  // text for this line. Providers have shipped CJK leftovers and wrong-
  // language readings (e.g. Chinese pinyin for a Japanese line); those
  // are rejected and the locally generated romanization is used instead.
  for (const [index, line] of lines.entries()) {
    if (!enabled) line.romanization = undefined;
    const providerRomaji = line.romanization?.trim();
    if (
      providerRomaji &&
      !isUsableProviderRomanization(line.words ?? "", providerRomaji)
    ) {
      line.romanization = undefined;
    }
    if (!line.romanization?.trim() && generated[index]) {
      line.romanization = generated[index]!;
    }
  }
  return generated;
}

function toSyncedLine(
  line: Lyric,
  generated: string | null | undefined,
): SyncedLine {
  return {
    timeMs: line.startTimeMs,
    durationMs: line.durationMs,
    text: line.words,
    romanization: line.romanization?.trim() || generated || undefined,
    isInstrumental: Boolean(line.isInstrumental),
    words: line.parts?.map((part) => ({
      timeMs: part.startTimeMs,
      endMs: part.startTimeMs + part.durationMs,
      text: part.words,
      isBackground: part.isBackground,
    })),
  };
}

/** walks the known payload shapes (richsync JSON, mxm subtitles, generic parser, untimed TTML) */
function pickDetectedLyrics(
  trimmed: string,
  songDurationMs: number | undefined,
): Lyric[] {
  const detected =
    tryParseRichsync(trimmed) ??
    tryParseMxmSubtitles(trimmed) ??
    detectParser(trimmed).parse(trimmed, songDurationMs);
  if (detected && detected.length > 0) return detected;
  return tryParseUntimedTtml(trimmed) ?? [];
}

export function parseRawLyrics(
  raw: string,
  _format?: string,
  songDurationMs?: number,
): ParsedLyrics {
  if (!raw || !raw.trim()) {
    return { braccatoLyrics: [], syncedLines: [], plainLyrics: null };
  }

  const trimmed = raw.trim();

  try {
    const braccatoLyrics = pickDetectedLyrics(trimmed, songDurationMs);
    if (!braccatoLyrics || braccatoLyrics.length === 0) {
      return {
        braccatoLyrics: [],
        syncedLines: [],
        plainLyrics: trimmed || null,
      };
    }

    const generatedRomanization = applyLineRomanization(braccatoLyrics);
    const syncedLines: SyncedLine[] = braccatoLyrics.map((line, index) =>
      toSyncedLine(line, generatedRomanization[index]),
    );
    const plainLyrics = braccatoLyrics
      .map((l) => l.words)
      .join("\n")
      .trim();

    return {
      braccatoLyrics,
      syncedLines,
      plainLyrics: plainLyrics || null,
    };
  } catch {
    return {
      braccatoLyrics: [],
      syncedLines: [],
      plainLyrics: trimmed || null,
    };
  }
}

/** moves a timestamp by the offset, never below zero */
function shifted(positionMs: number, offsetMs: number): number {
  return Math.max(0, positionMs + offsetMs);
}

export function applyLyricsOffset(
  parsed: {
    braccatoLyrics: Lyric[];
    syncedLines: SyncedLine[];
  },
  offsetMs: number,
): {
  braccatoLyrics: Lyric[];
  syncedLines: SyncedLine[];
} {
  if (!offsetMs) {
    return parsed;
  }

  const braccatoLyrics: Lyric[] = parsed.braccatoLyrics.map((line) => {
    const moved: Lyric = {
      ...line,
      startTimeMs: shifted(line.startTimeMs, offsetMs),
    };
    if (line.parts) {
      moved.parts = line.parts.map((part) => ({
        ...part,
        startTimeMs: shifted(part.startTimeMs, offsetMs),
      }));
    }
    if (line.timedRomanization) {
      moved.timedRomanization = line.timedRomanization.map((part) => ({
        ...part,
        startTimeMs: shifted(part.startTimeMs, offsetMs),
      }));
    }
    return moved;
  });

  const syncedLines = parsed.syncedLines.map((line) => {
    const moved: SyncedLine = {
      ...line,
      timeMs: shifted(line.timeMs, offsetMs),
    };
    if (line.words) {
      moved.words = line.words.map((word) => ({
        ...word,
        timeMs: shifted(word.timeMs, offsetMs),
        endMs: shifted(word.endMs, offsetMs),
      }));
    }
    return moved;
  });

  return { braccatoLyrics, syncedLines };
}
