import { describe, expect, it } from "vitest";
import {
  artistNameOf,
  formatArtists,
  normalizeTrackArtists,
  toClientTrack,
  toContractTrack,
} from "./track";

const artistNames = (list: Array<{ name: string }> | undefined) =>
  list?.map((a) => a.name);

const stringifiesObject = (value: unknown) =>
  JSON.stringify(value).includes("[object Object]");

describe("artist display formatting (no [object Object])", () => {
  it("extracts name from objects, strings, arrays and nulls", () => {
    const fromString = artistNameOf("Drake");
    const fromObject = artistNameOf({ id: "x", name: "Drake" });
    const fromNull = artistNameOf(null);
    expect([fromString, fromObject, fromNull]).toEqual(["Drake", "Drake", ""]);

    const inputs = [
      [{ name: "A" }, { name: "B" }],
      ["A", { name: "B" }],
      "A, B",
      { name: "Solo" },
      null,
      undefined,
    ];
    expect(inputs.map((input) => formatArtists(input as never))).toEqual([
      "A, B",
      "A, B",
      "A, B",
      "Solo",
      "",
      "",
    ]);
    expect(formatArtists([{ name: "A" }])).not.toContain("[object");
  });

  it("toClientTrack never stringifies artist objects", () => {
    const t = toClientTrack({
      id: "x1",
      title: "Song",
      artists: [
        { id: null, name: "Artist One" },
        { id: "2", name: "Artist Two" },
      ],
      durationMs: 1000,
    } as never);
    expect([t.artists, t.artists.includes("[object Object]")]).toEqual([
      "Artist One, Artist Two",
      false,
    ]);

    const single = toClientTrack({
      id: "x2",
      title: "Song",
      artists: { name: "Solo Act" },
      durationMs: 1000,
    } as never);
    expect(single.artists).toBe("Solo Act");
  });

  it("toContractTrack accepts object/string/array artist shapes without [object Object]", () => {
    const track = { title: "T", coverUrl: "", durationMs: 1, playCount: 0 };
    const fromObjects = toContractTrack({
      ...track,
      id: "y1",
      artists: [{ id: null, name: "A" }, { name: "B" }],
    } as never);
    const fromString = toContractTrack({
      ...track,
      id: "y2",
      artists: "A, B",
    } as never);
    const fromSingle = toContractTrack({
      ...track,
      id: "y3",
      artists: { name: "Solo" },
    } as never);

    expect([
      artistNames(fromObjects?.artists),
      artistNames(fromString?.artists),
      artistNames(fromSingle?.artists),
    ]).toEqual([["A", "B"], ["A", "B"], ["Solo"]]);
    expect(stringifiesObject(fromObjects)).toBe(false);
  });
});

describe("normalizeTrackArtists at persistence boundaries", () => {
  it("coerces object/array artists to a clean string and cleans artistList", () => {
    const track = { title: "S", coverUrl: "", durationMs: 1, playCount: 0 };
    const a = normalizeTrackArtists({
      ...track,
      id: "1",
      artists: [{ id: null, name: "A" }, { name: "B" }],
    } as never) as never as { artists: string };
    const b = normalizeTrackArtists({
      ...track,
      id: "2",
      artists: { name: "Solo" },
      artistList: [{ id: "x", name: "Solo" }],
    } as never) as never as { artists: string };

    expect([a.artists, b.artists]).toEqual(["A, B", "Solo"]);
    expect([a, b].filter(stringifiesObject)).toEqual([]);
  });
});
