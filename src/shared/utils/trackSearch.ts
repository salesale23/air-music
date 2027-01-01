// In-page track search (playlist / album / mix / liked pages).
//
// Matching is forgiving on purpose: case-insensitive, accent-insensitive
// (NFKD + strip combining marks, so "ё"→"е", "ї"→"і", "é"→"e"), with
// typographic apostrophes and dashes folded. Every whitespace-separated word
// of the query must appear somewhere in title, artists or album, in any order,
// so "madk dyn" finds "ДИНАСТИЯ — madk1d" style rows.

export interface SearchableTrack {
  title: string;
  artists?: string;
  album?: { title?: string } | null;
}

export interface TrackMatch<T> {
  track: T;
  /** position in the unfiltered list (track numbers, playback start) */
  index: number;
}

const APOSTROPHES = /[‘’ʼ`´]/g;
const DASHES = /[‐-―−]/g;
const COMBINING_MARKS = /\p{M}/gu;

function foldChar(ch: string): string {
  return ch.normalize("NFKD").replace(COMBINING_MARKS, "").replace(APOSTROPHES, "'").replace(DASHES, "-").toLowerCase();
}

export function normalizeForSearch(text: string): string {
  let folded = "";
  for (const ch of text) folded += foldChar(ch);
  return folded;
}

export function tokenizeQuery(query: string): string[] {
  return normalizeForSearch(query).split(/\s+/).filter(Boolean);
}

/** Tracks that match every query word, in their original order. */
export function filterTracks<T extends SearchableTrack>(tracks: readonly T[], query: string): TrackMatch<T>[] {
  const labelled = tracks.map((track, index) => ({ track, index }));
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return labelled;
  return labelled.filter(({ track }) => {
    const haystack = normalizeForSearch(`${track.title} ${track.artists ?? ""} ${track.album?.title ?? ""}`);
    return tokens.every((token) => haystack.includes(token));
  });
}

interface foldedIndex {
  folded: string;
  /** folded position -> original span start/end */
  spans: Array<[number, number]>;
}

function buildFoldedIndex(text: string): foldedIndex {
  const spans: Array<[number, number]> = [];
  let folded = "";
  let offset = 0;
  for (const ch of text) {
    const replacement = foldChar(ch);
    for (let i = 0; i < replacement.length; i++) spans.push([offset, offset + ch.length]);
    folded += replacement;
    offset += ch.length;
  }
  return { folded, spans };
}

/**
 * Character ranges [start, end) in the original `text` covered by query words,
 * merged and sorted, so the UI can wrap them in <mark>.
 */
export function findHighlightRanges(text: string, query: string): Array<[number, number]> {
  const tokens = tokenizeQuery(query);
  if (!text || tokens.length === 0) return [];
  const { folded, spans } = buildFoldedIndex(text);
  const hits: Array<[number, number]> = [];
  for (const token of tokens) {
    let from = 0;
    for (;;) {
      const at = folded.indexOf(token, from);
      if (at === -1) break;
      hits.push([spans[at]![0], spans[at + token.length - 1]![1]]);
      from = at + token.length;
    }
  }
  if (hits.length === 0) return [];
  hits.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [hits[0]!];
  for (const range of hits.slice(1)) {
    const last = merged[merged.length - 1]!;
    if (range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push(range);
  }
  return merged;
}