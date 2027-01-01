import { useEffect, useRef, useCallback } from "react";

export interface LyricsWord {
  timeMs: number;
  endMs: number;
  text: string;
}

export interface SyncedLine {
  timeMs: number;
  text: string;
  words?: LyricsWord[];
}

/** timing of one word inside a line, used for the fill animation */
interface WordTiming {
  timeMs: number;
  endMs: number;
}

/** word spans and their timings, grouped by line index */
interface WordRegistry {
  spans: Map<number, HTMLElement[]>;
  data: Map<number, WordTiming[]>;
}

/** everything the render loop needs, kept fresh through effects */
interface LatestInputs {
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  syncedLines: SyncedLine[];
  isActuallySynced: boolean;
  onActiveLineChange: (indices: number[]) => void;
}

/** a playback position together with the clock reading it was taken at */
interface Anchor {
  pos: number;
  time: number;
}

const OVERLAY_LINE = /^\s*<[^>]+>/;

/** instrumental or effect lines are wrapped in angle brackets and never take over as the main line */
function isOverlayLine(text: string): boolean {
  return OVERLAY_LINE.test(text);
}

/** how far a word is filled, from 0 to 100 */
function wordFillAt(estimatedMs: number, word: WordTiming): number {
  if (word.endMs <= word.timeMs) {
    return estimatedMs >= word.timeMs ? 100 : 0;
  }
  if (estimatedMs >= word.endMs) return 100;
  if (estimatedMs < word.timeMs) return 0;
  const pct = ((estimatedMs - word.timeMs) / (word.endMs - word.timeMs)) * 100;
  return Math.max(0, Math.min(100, Number.isNaN(pct) ? 0 : pct));
}

/** the gradient that paints a word up to the given fill */
function wordFillBackground(progress: number): string {
  const pct = `${progress.toFixed(1)}%`;
  return `linear-gradient(to right, var(--color-text-primary) ${pct}, var(--color-text-tertiary) ${pct})`;
}

/** the visible line indices at the estimated position: the latest main line plus any overlay lines after it */
function activeIndicesAt(
  lines: SyncedLine[],
  estimatedMs: number,
  isSynced: boolean,
): number[] {
  let mainIndex = -1;
  if (isSynced && lines.length > 0) {
    for (let i = 0; i < lines.length; i++) {
      if (estimatedMs < lines[i].timeMs) break;
      if (!isOverlayLine(lines[i].text)) mainIndex = i;
    }
  }
  if (mainIndex < 0) return [];
  const indices = [mainIndex];
  for (let i = mainIndex + 1; i < lines.length; i++) {
    if (!isOverlayLine(lines[i].text)) break;
    if (estimatedMs >= lines[i].timeMs) indices.push(i);
  }
  return indices;
}

function sameIndices(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** repaints the word gradients of every active line */
function paintWords(
  registry: WordRegistry,
  indices: number[],
  estimatedMs: number,
): void {
  for (const idx of indices) {
    const spans = registry.spans.get(idx);
    const words = registry.data.get(idx);
    if (!spans || !words || spans.length !== words.length) continue;
    for (let wi = 0; wi < words.length; wi++) {
      const span = spans[wi];
      if (!span) continue;
      const bg = wordFillBackground(wordFillAt(estimatedMs, words[wi]));
      if (span.style.backgroundImage !== bg) {
        span.style.backgroundImage = bg;
      }
    }
  }
}

export function useLyricsAnimator({
  syncedLines,
  isActuallySynced,
  isPlaying,
  positionMs,
  durationMs,
  onActiveLineChange,
}: {
  syncedLines: SyncedLine[];
  isActuallySynced: boolean;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  onActiveLineChange: (indices: number[]) => void;
}) {
  const latestRef = useRef<LatestInputs>({
    isPlaying,
    positionMs,
    durationMs,
    syncedLines,
    isActuallySynced,
    onActiveLineChange,
  });
  const anchorRef = useRef<Anchor>({
    pos: positionMs,
    time: performance.now(),
  });
  const activeLineIndicesRef = useRef<number[]>([]);
  const wordsRef = useRef<WordRegistry>({ spans: new Map(), data: new Map() });

  // Re-anchors the clock whenever playback starts so extrapolation begins from the reported position.
  useEffect(() => {
    const latest = latestRef.current;
    const wasPlaying = latest.isPlaying;
    latest.isPlaying = isPlaying;
    if (!isPlaying || !wasPlaying) {
      anchorRef.current = { pos: latest.positionMs, time: performance.now() };
    }
  }, [isPlaying]);

  // While paused the anchor follows the reported position exactly; during playback it only
  // snaps when the extrapolated clock drifts more than 150ms away from it.
  useEffect(() => {
    const latest = latestRef.current;
    latest.positionMs = positionMs;
    if (!latest.isPlaying) {
      anchorRef.current = { pos: positionMs, time: performance.now() };
      return;
    }
    const now = performance.now();
    const anchor = anchorRef.current;
    const extrapolated = anchor.pos + (now - anchor.time);
    if (Math.abs(extrapolated - positionMs) > 150) {
      anchorRef.current = { pos: positionMs, time: now };
    }
  }, [positionMs]);

  useEffect(() => {
    latestRef.current.durationMs = durationMs;
  }, [durationMs]);

  useEffect(() => {
    latestRef.current.syncedLines = syncedLines;
  }, [syncedLines]);

  useEffect(() => {
    latestRef.current.isActuallySynced = isActuallySynced;
  }, [isActuallySynced]);

  useEffect(() => {
    latestRef.current.onActiveLineChange = onActiveLineChange;
  }, [onActiveLineChange]);

  const setWordSpans = useCallback(
    (lineIndex: number, spans: HTMLElement[]) => {
      wordsRef.current.spans.set(lineIndex, spans);
    },
    [],
  );

  const setWordData = useCallback((lineIndex: number, words: WordTiming[]) => {
    wordsRef.current.data.set(lineIndex, words);
  }, []);

  const clearWordSpans = useCallback((lineIndex: number) => {
    wordsRef.current.spans.delete(lineIndex);
    wordsRef.current.data.delete(lineIndex);
  }, []);

  const registerWordSpan = useCallback(
    (
      lineIndex: number,
      wordIndex: number,
      totalWords: number,
      el: HTMLElement | null,
    ) => {
      if (!el) return;
      const spans = wordsRef.current.spans;
      let lineSpans = spans.get(lineIndex);
      if (!lineSpans || lineSpans.length !== totalWords) {
        lineSpans = Array.from<HTMLElement>({ length: totalWords });
        spans.set(lineIndex, lineSpans);
      }
      lineSpans[wordIndex] = el;
    },
    [],
  );

  useEffect(() => {
    let rafId: number;

    const tick = () => {
      const latest = latestRef.current;
      const now = performance.now();
      const anchor = anchorRef.current;
      const estimated = latest.isPlaying
        ? Math.min(
            latest.durationMs || Infinity,
            Math.max(0, anchor.pos + (now - anchor.time)),
          )
        : anchor.pos;

      const nextIndices = activeIndicesAt(
        latest.syncedLines,
        estimated,
        latest.isActuallySynced,
      );
      if (!sameIndices(nextIndices, activeLineIndicesRef.current)) {
        activeLineIndicesRef.current = nextIndices;
        latest.onActiveLineChange(nextIndices);
      }

      paintWords(wordsRef.current, nextIndices, estimated);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return { setWordSpans, setWordData, clearWordSpans, registerWordSpan };
}
