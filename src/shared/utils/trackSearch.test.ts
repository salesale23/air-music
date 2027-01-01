import { describe, expect, it } from "vitest";
import {
  filterTracks,
  findHighlightRanges,
  normalizeForSearch,
} from "./trackSearch";

const tracks = [
  { title: "ДИНАСТИЯ", artists: "VILLIAN, madk1d" },
  { title: "ты в моих мыслях навсегда", artists: "урал гайсин, снялцепи" },
  { title: "Дві весни", artists: "Jerry Heil, Sviatoslav Vakarchuk" },
  { title: "Пьяный", artists: "Катрин Штоль", album: { title: "Ёлки" } },
  { title: "Café del Mar", artists: "Energy 52" },
  { title: "Don’t Stop", artists: "Someone" },
];

const titles = (q: string) => filterTracks(tracks, q).map((m) => m.track.title);

describe("normalizeForSearch", () => {
  it("folds case, accents and Cyrillic diacritics", () => {
    const pairs: Array<[string, string]> = [
      ["ЁЛКИ", "елки"],
      ["Їжак", "іжак"],
      ["Café", "cafe"],
    ];
    for (const [input, folded] of pairs) {
      expect(normalizeForSearch(input)).toBe(folded);
    }
  });
});

describe("filterTracks", () => {
  it("returns everything with the original index for an empty query", () => {
    const all = filterTracks(tracks, "   ");
    expect([all.length, all[3].index]).toEqual([tracks.length, 3]);
  });

  it("matches title or artists, case-insensitively", () => {
    expect([titles("династия"), titles("JERRY")]).toEqual([
      ["ДИНАСТИЯ"],
      ["Дві весни"],
    ]);
  });

  it("needs every word, in any order and across fields", () => {
    expect([
      titles("madk dyn"),
      titles("madk1d дин"),
      titles("весни heil"),
    ]).toEqual([[], ["ДИНАСТИЯ"], ["Дві весни"]]);
  });

  it("ignores accents and ё/е, and searches the album", () => {
    expect([titles("cafe"), titles("елки")]).toEqual([
      ["Café del Mar"],
      ["Пьяный"],
    ]);
  });

  it("folds typographic apostrophes", () => {
    expect(titles("don't")).toEqual(["Don’t Stop"]);
  });

  it("keeps the playlist order and original indices", () => {
    const indices = filterTracks(tracks, "a").map((m) => m.index);
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
  });
});

describe("findHighlightRanges", () => {
  it("maps matches back onto the original text", () => {
    const cases: Array<[string, string, number[][]]> = [
      ["ДИНАСТИЯ", "нас", [[2, 5]]],
      ["Café del Mar", "cafe", [[0, 4]]],
    ];
    for (const [text, query, expected] of cases) {
      expect(findHighlightRanges(text, query)).toEqual(expected);
    }
  });

  it("merges overlapping words and finds repeats", () => {
    expect(findHighlightRanges("la la land", "la lan")).toEqual([
      [0, 2],
      [3, 5],
      [6, 9],
    ]);
  });

  it("returns nothing for no match or empty query", () => {
    expect([
      findHighlightRanges("abc", "zz"),
      findHighlightRanges("abc", " "),
    ]).toEqual([[], []]);
  });
});
