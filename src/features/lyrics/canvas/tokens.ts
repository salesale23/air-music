import type { LyricPart } from "@braccato/parsers";
import type { LyricToken } from "./types";

// Delay between consecutive words of a line-level synced lyric.
const LINE_SYNCED_DELAY_MS = 50;
const WHITESPACE_ONLY = /^\s+$/u;
const CHUNK_PATTERN = /\s+|\S+/gu;

export interface WordGroup {
  background: boolean;
  tokens: LyricToken[];
}

export type LineItem = WordGroup | LyricToken;

function countLetters(chunks: string[]): number {
  let total = 0;
  for (const chunk of chunks) {
    if (!WHITESPACE_ONLY.test(chunk)) total += chunk.length;
  }
  return total;
}

function splitPart(part: LyricPart): LyricToken[] {
  const chunks = part.words.match(CHUNK_PATTERN) ?? [];
  const letters = countLetters(chunks);
  const isBackground = part.isBackground === true;
  const timeAt = (offset: number) =>
    part.startTimeMs + Math.round((part.durationMs * offset) / letters);
  let cursor = 0;
  return chunks.map((chunk): LyricToken => {
    if (WHITESPACE_ONLY.test(chunk)) {
      return {
        text: chunk,
        startMs: 0,
        durationMs: 0,
        background: isBackground,
        space: true,
      };
    }
    const startMs = timeAt(cursor);
    cursor += chunk.length;
    return {
      text: chunk,
      startMs,
      durationMs: timeAt(cursor) - startMs,
      background: isBackground,
      space: false,
    };
  });
}

export function lineSyncedParts(text: string, startMs: number): LyricPart[] {
  let wordOffset = 0;
  return (text.match(CHUNK_PATTERN) ?? []).map((chunk): LyricPart => {
    const part = {
      startTimeMs: startMs + wordOffset * LINE_SYNCED_DELAY_MS,
      words: chunk,
      durationMs: 0,
    };
    if (!WHITESPACE_ONLY.test(chunk)) wordOffset += 1;
    return part;
  });
}

export function tokenize(parts: LyricPart[]): LyricToken[] {
  return parts.flatMap(splitPart);
}

export function groupTokens(tokens: LyricToken[]): LineItem[] {
  const grouped: LineItem[] = [];
  let openGroup: WordGroup | null = null;
  for (const token of tokens) {
    if (token.space) {
      openGroup = null;
      grouped.push(token);
      continue;
    }
    if (openGroup !== null && openGroup.background === token.background) {
      openGroup.tokens.push(token);
      continue;
    }
    const created: WordGroup = { background: token.background, tokens: [] };
    grouped.push(created);
    created.tokens.push(token);
    openGroup = created;
  }
  return grouped;
}

export function isGroup(item: LineItem): item is WordGroup {
  return "tokens" in item;
}
