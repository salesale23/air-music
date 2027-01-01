import type { Lyric } from "@braccato/parsers";
import { lineSyncedParts, tokenize } from "./tokens";
import type { LineAlign, LyricLineModel, LyricsModel } from "./types";

// Base shifts applied to timed lines per sync style.
const RICHSYNC_SHIFT_MS = 150;
const LINE_SYNC_SHIFT_MS = 115;

// Script ranges used to pick the first strong direction of a line.
const RTL =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}\p{Script=Mandaic}\p{Script=Hanifi_Rohingya}\p{Script=Samaritan}\p{Script=Yezidi}\p{Script=Mende_Kikakui}\p{Script=Old_Hungarian}]/u;
const LTR =
  /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Apple's agent markers that shift line alignment away from the default.
const END_AGENTS: ReadonlySet<string> = new Set(["v2", "v3"]);
const CENTER_AGENT = "v1000";
const ALIGN_END = "end";
const ALIGN_CENTER = "center";
const ALIGN_START = "start";
const BLANK_WORDS = "";

function alignFor(agent: string | undefined): LineAlign {
  if (agent !== undefined && END_AGENTS.has(agent)) return ALIGN_END;
  if (agent === CENTER_AGENT) return ALIGN_CENTER;
  return ALIGN_START;
}

function isRtl(text: string): boolean {
  for (const character of text) {
    if (RTL.test(character)) return true;
    if (LTR.test(character)) return false;
  }
  return false;
}

function lineHasTimedParts(line: Lyric): boolean {
  if (line.isInstrumental) return false;
  return line.parts?.some((part) => part.durationMs !== 0) === true;
}

function hasTimedParts(lyrics: Lyric[]): boolean {
  return lyrics.some(lineHasTimedParts);
}

function subtitleOf(line: Lyric, romanizationEnabled: boolean): string | null {
  const translated = line.translation?.text ?? null;
  if (translated?.trim()) return translated.trim();
  if (!romanizationEnabled) return null;
  const romanized = line.romanization ?? null;
  if (!romanized || !romanized.trim()) return null;
  return romanized.trim();
}

function hasTiming(lyrics: Lyric[]): boolean {
  return lyrics.some((line) => line.startTimeMs !== 0 || line.durationMs !== 0);
}

function buildLine(
  line: Lyric,
  index: number,
  lyrics: Lyric[],
  romanizationEnabled: boolean,
): LyricLineModel {
  const words = line.words ?? BLANK_WORDS;
  const parts = line.parts?.length
    ? line.parts
    : lineSyncedParts(words, line.startTimeMs);
  return {
    startMs: line.startTimeMs,
    durationMs: line.durationMs,
    endMs: line.startTimeMs + line.durationMs,
    nextStartMs: lyrics[index + 1]?.startTimeMs ?? Number.POSITIVE_INFINITY,
    align: alignFor(line.agent),
    rtl: isRtl(words),
    instrumental: Boolean(line.isInstrumental),
    tokens: line.isInstrumental ? [] : tokenize(parts),
    subtitle: subtitleOf(line, romanizationEnabled),
  };
}

export function buildLines(
  lyrics: Lyric[],
  romanizationEnabled = true,
): LyricsModel {
  const lines = lyrics.map((line, index): LyricLineModel =>
    buildLine(line, index, lyrics, romanizationEnabled),
  );
  const shiftMs = hasTimedParts(lyrics)
    ? RICHSYNC_SHIFT_MS
    : LINE_SYNC_SHIFT_MS;
  return { lines, shiftMs, timed: hasTiming(lyrics) };
}
