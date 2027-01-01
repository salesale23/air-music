import type {
  OverlayLyricLine,
  OverlayLyricWord,
  OverlayLyrics,
} from "../contracts";

/** a word or syllable as the synced-lyrics parser emits it (lyrics/engine/lyricsParser) */
interface SourceWord {
  timeMs: number;
  endMs: number;
  text: string;
  isBackground?: boolean;
}

/** the parts of a parsed synced line the overlay panel cares about */
interface SourceLine {
  timeMs: number;
  text: string;
  romanization?: string;
  isInstrumental?: boolean;
  words?: SourceWord[];
}

const ENDS_WITH_SPACE = /\s$/;
const STARTS_WITH_SPACE = /^\s/;

function isTimed(line: SourceLine): boolean {
  return Number.isFinite(line.timeMs);
}

/**
 * Turns one parser line into an overlay line. Syllable timings are kept exactly as given: the
 * spaces in the text are what separate words from syllables ("beau" "ti" "ful " "day"), and a
 * blank token counts as a space closing the word before it.
 */
function overlayWords(
  source: readonly SourceWord[] | undefined,
): OverlayLyricWord[] {
  const words: OverlayLyricWord[] = [];
  for (const word of source ?? []) {
    if (word.isBackground) continue;
    if (word.text.trim().length === 0) {
      const previous = words.length > 0 ? words[words.length - 1] : undefined;
      if (previous && !ENDS_WITH_SPACE.test(previous.text)) {
        previous.text += " ";
      }
      continue;
    }
    words.push({ t: word.timeMs, e: word.endMs, text: word.text });
  }
  return words;
}

function overlayLine(line: SourceLine): OverlayLyricLine {
  const words = overlayWords(line.words);
  const text = line.isInstrumental ? "" : line.text.trim();
  const romanization = line.isInstrumental
    ? ""
    : (line.romanization ?? "").trim();
  const out: OverlayLyricLine = { t: line.timeMs, text };
  if (romanization) out.romanization = romanization;
  if (words.length > 0) out.words = words;
  return out;
}

/**
 * The track's synced lyrics, cut down for the overlay: line starts and text, plus word timings
 * when every timed line has them. Plain (untimed) lyrics or none at all give null, so the
 * overlay only shows its lyrics tray for line- or word-level sync.
 */
export function toOverlayLyrics(
  trackId: string,
  lines: readonly SourceLine[],
): OverlayLyrics | null {
  const timed = lines.filter(isTimed);
  // untimed lyrics parse to lines that all start at 0
  if (!timed.some((line) => line.timeMs > 0)) return null;

  const out = timed.map(overlayLine);
  const withText = out.filter((line) => line.text.length > 0);
  const wordLevel =
    withText.length > 0 &&
    withText.every((line) => (line.words?.length ?? 0) > 0);
  return { trackId, wordLevel, lines: out };
}

/**
 * Which word each timed piece belongs to, by index. Pieces are often syllables, so a word only
 * ends where the text has a space, at the end of a piece or the start of the next: "beau" "ti"
 * "ful " "day" are words 0 0 0 1.
 */
export function wordGroups(pieces: readonly { text: string }[]): number[] {
  const groups: number[] = [];
  let group = 0;
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index]!;
    const previous = pieces[index - 1];
    if (
      previous &&
      (ENDS_WITH_SPACE.test(previous.text) ||
        STARTS_WITH_SPACE.test(piece.text))
    ) {
      group += 1;
    }
    groups.push(group);
  }
  return groups;
}

export interface LyricCursor {
  /** the line being sung, -1 before the first */
  line: number;
  /** the word being sung in it (word-level only), -1 before its first word */
  word: number;
}

const NOWHERE: LyricCursor = { line: -1, word: -1 };

/** where `positionMs` falls in the lyrics: the last line (and word) that has started */
export function lyricCursor(
  lyrics: OverlayLyrics | null,
  positionMs: number,
): LyricCursor {
  if (!lyrics) return NOWHERE;
  const line = indexStartedBefore(lyrics.lines, positionMs);
  if (line < 0) return NOWHERE;
  const words = lyrics.wordLevel ? lyrics.lines[line]?.words : undefined;
  return { line, word: words ? indexStartedBefore(words, positionMs) : -1 };
}

export function sameCursor(a: LyricCursor, b: LyricCursor): boolean {
  return a.line === b.line && a.word === b.word;
}

/** binary search over start times (sorted the way the parser emits them) */
function indexStartedBefore(
  items: readonly { t: number }[],
  positionMs: number,
): number {
  let low = 0;
  let high = items.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (items[mid]!.t <= positionMs) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}
