import { it, expect, describe } from "vitest";
import { parsePlaylistAuthor as parseAuthor } from "./playlistAuthor";

const BULLET = "•";
const AUTO = "Auto playlist";
const HEART = "whiteheartemoji";
const COUNT_23 = "23 songs";
const SEVENTEEN = "17 SEVENTEEN";
const COUNT_2 = "2 songs";
const YEAR = "2026";
const LABEL = "Playlist";
const COUNT_5 = "5 songs";
const SUITE = "parsePlaylistAuthor";
const T_LABEL = "skips the playlist label and the song count";
const T_ALBUM = "skips counts and years on album bylines";
const T_NONE = "returns nothing when only labels are present";

const byline = (...parts: string[]) => ({
  bylines: [
    {
      lineRenderer: {
        items: parts.map((label) => ({
          lineItemRenderer: { text: { simpleText: label } },
        })),
      },
    },
  ],
});

describe(SUITE, () => {
  it(T_LABEL, () => {
    const input = byline(AUTO, BULLET, HEART, BULLET, COUNT_23);
    expect(parseAuthor(input)).toBe(HEART);
  });

  it(T_ALBUM, () => {
    const input = byline(SEVENTEEN, BULLET, COUNT_2, BULLET, YEAR);
    expect(parseAuthor(input)).toBe(SEVENTEEN);
  });

  it(T_NONE, () => {
    expect(parseAuthor(byline(LABEL, BULLET, COUNT_5))).toBeUndefined();
  });
});
