import { describe, expect, it } from "vitest";
import { artistsMatch } from "./artists";
import { cleanSoundCloudMetadata, parseArtistAndTitle } from "./artistTitle";
import { cleanSearchTitle, stripJunk } from "./junk";
import { toPhoneticLatin } from "./phonetic";
import { levenshtein, tokenSetRatio, tokenSortRatio } from "./similarity";
import { compareVersionTags, getVersionTags } from "./versionTags";

describe("matcher text helpers", () => {
  it("tokenSortRatio handles inverted word orders cleanly", () => {
    const rows: Array<[string, string]> = [
      ["Кино - Кукушка", "Кукушка Кино"],
      ["Pharaoh & Boulevard Depo", "Boulevard Depo, Pharaoh"],
    ];
    for (const [a, b] of rows) expect(tokenSortRatio(a, b)).toBe(100);
  });

  it("tokenSetRatio rewards subsets", () => {
    const scores: Array<[string, string, number]> = [
      ["в машине целуемся", "мы в машине с тобой целуемся", 73],
      ["abc", "xyz", 0],
    ];
    for (const [a, b, score] of scores) expect(tokenSetRatio(a, b)).toBe(score);
  });

  it("computes levenshtein distance", () => {
    const cases: Array<[string, string, number]> = [
      ["kitten", "sitting", 3],
      ["", "abc", 3],
    ];
    for (const [a, b, distance] of cases)
      expect(levenshtein(a, b)).toBe(distance);
  });

  it("transliterates cyrillic to phonetic latin", () => {
    expect(toPhoneticLatin("Пошлая Молли")).toBe(
      toPhoneticLatin("Poshlaya Molly"),
    );
  });

  it("matches artist aliases", () => {
    const cases: Array<[string, string, boolean]> = [
      ["Кино", "Виктор Цой", true],
      ["Pharaoh", "Фараон", true],
      ["Skrillex", "Kavinsky", false],
    ];
    for (const [a, b, match] of cases) expect(artistsMatch(a, b)).toBe(match);
  });

  it("detects version tags", () => {
    expect([...getVersionTags("Nightcall (Slowed + Reverb)")].sort()).toEqual([
      "reverb",
      "slowed",
    ]);
    expect(compareVersionTags(new Set(), new Set())).toEqual({
      matches: true,
      penalty: 0,
      bonus: 5,
    });
    expect(compareVersionTags(new Set(["remix"]), new Set())).toEqual({
      matches: false,
      penalty: 50,
      bonus: 0,
    });
  });

  it("strips junk and search noise", () => {
    expect(stripJunk("Track (Official Video) @handle")).toBe("Track");
    expect(cleanSearchTitle("Song (Official Music Video) [Explicit]")).toBe(
      "Song",
    );
  });

  it("parses artist and title pairs", () => {
    expect(parseArtistAndTitle("Doja Cat - Say So")).toMatchObject({
      artist: "Doja Cat",
      title: "Say So",
    });
    expect(parseArtistAndTitle("Uploader - Artist - Title")).toMatchObject({
      artist: "Artist",
      title: "Title",
    });
    expect(parseArtistAndTitle("Plain Title")).toEqual({
      title: "Plain Title",
    });
  });

  it("cleanSoundCloudMetadata strips junk while preserving artist and version tags", () => {
    const cases: Array<[string, string, string, string, string, string[]?]> = [
      [
        "Skrillex - Scary Monsters (VIP Flip) [FREE DL] (prod by Skrillex)",
        "DubstepNation",
        "Skrillex",
        "Scary Monsters (VIP Flip)",
        "Skrillex Scary Monsters (VIP Flip)",
        ["flip", "vip"],
      ],
      [
        "Doja Cat - Say So",
        "Doja Cat",
        "Doja Cat",
        "Say So",
        "Doja Cat Say So",
      ],
      [
        "Lil Peep - Star Shopping (Prod. Kryptik) [FREE DL] (Link in bio) *OG*",
        "Lil Peep",
        "",
        "Star Shopping",
        "Lil Peep Star Shopping",
      ],
    ];
    for (const [title, uploader, artist, expectedTitle, query, tags] of cases) {
      const meta = cleanSoundCloudMetadata(title, uploader);
      expect(meta.title).toBe(expectedTitle);
      expect(meta.searchQuery).toBe(query);
      if (tags) {
        expect(meta.artist).toBe(artist);
        expect(Array.from(meta.versionTags).sort()).toEqual(tags);
      }
    }
  });
});
