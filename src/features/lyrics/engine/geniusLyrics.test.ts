import * as genius from "./geniusLyrics";
import { it, expect, describe } from "vitest";

const {
  parseGeniusSearch: parseHits,
  pickBestGeniusHit: pickBest,
  extractGeniusHtmlLyrics: extractHtml,
  geniusPlainToLrc: plainToLrc,
} = genius;

const SLIPKNOT = "Slipknot";
const DEKMA = "dekma";
const DUALITY = "Duality";
const LIVE = "Duality (Live)";
const SONG = "song";
const SLIP_PATH = "/Slipknot-duality-lyrics";
const SLIP_URL = "https://genius.com/Slipknot-duality-lyrics";
const DEK_PATH = "/Dekma-x-lyrics";
const DEK_URL = "https://genius.com/Dekma-x-lyrics";
const UNRELATED = "Unrelated";
const NOBODY = "Nobody";
const FINGERS = "I push my fingers";
const ONLY = "It's the only thing";
const PLAIN = "line one\nline two";
const LRC_ONE = "[00:00.00]line one";
const LRC_TWO = "[00:04.00]line two";
const HTML =
  '<div data-lyrics-container="true" class="x"><a href="#1">[Verse 1]<br>I push my fingers into my eyes</a></div><div data-lyrics-container="true"><p>It&#39;s the only thing</p></div>';

const searchJson = {
  response: {
    sections: [
      {
        type: SONG,
        hits: [
          {
            type: SONG,
            result: {
              id: 186578,
              title: DUALITY,
              artist_names: SLIPKNOT,
              path: SLIP_PATH,
              url: SLIP_URL,
              primary_artist: { name: SLIPKNOT },
            },
          },
          {
            type: SONG,
            result: {
              id: 1,
              title: LIVE,
              artist_names: DEKMA,
              path: DEK_PATH,
              url: DEK_URL,
              primary_artist: { name: DEKMA },
            },
          },
        ],
      },
    ],
  },
};

const SUITE = "geniusLyrics";
const T_PARSE = "parses search hits and picks artist+title match";
const T_WEAK = "rejects weak matches";
const T_EXTRACT = "extracts lyrics HTML containers";
const T_LRC = "builds evenly spaced LRC from plain text";

describe(SUITE, () => {
  it(T_PARSE, () => {
    const found = parseHits(searchJson);
    expect(found).toHaveLength(2);
    const top = pickBest(found, { title: DUALITY, artist: SLIPKNOT });
    expect(top?.id).toBe(186578);
  });

  it(T_WEAK, () => {
    const found = parseHits(searchJson);
    expect(pickBest(found, { title: UNRELATED, artist: NOBODY })).toBeNull();
  });

  it(T_EXTRACT, () => {
    const text = extractHtml(HTML);
    expect(text).toContain(FINGERS);
    expect(text).toContain(ONLY);
  });

  it(T_LRC, () => {
    const lrc = plainToLrc(PLAIN, 8000);
    expect(lrc).toContain(LRC_ONE);
    expect(lrc).toContain(LRC_TWO);
  });
});
