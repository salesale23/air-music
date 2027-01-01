import { it, expect, describe } from "vitest";
import * as daily from "./useDailyMixes";
import type * as shared from "@/shared/types";

const { getDailyMixArtists: pickArtists } = daily;

const RAE = "Rae Sremmurd";
const NO_TYPE = "No Type";
const FOR_NIGHT = "For The Night";
const POP = "Pop Smoke";
const LIL = "Lil Baby";
const DABABY = "DaBaby";
const POP_LIST = "Pop Smoke, Lil Baby, DaBaby";
const HOPE = "Hope";
const XXX = "XXXTENTACION";
const DRAKE = "Drake";
const DRAKE_LOWER = "drake, 21 Savage";
const SAVAGE = "21 Savage";
const TRACK_1 = "Track 1";
const TRACK_2 = "Track 2";
const ID_1 = "1";
const ID_2 = "2";
const ID_3 = "3";
const A1 = "a1";
const A2 = "a2";
const A3 = "a3";
const BLANK = "";
const SUITE = "getDailyMixArtists";
const T_EXTRACT = "extracts 3-4 artists from cluster artists and tracks";
const T_DEDUPE =
  "deduplicates case-insensitively and handles missing cluster artists";

type Song = shared.Track;

describe(SUITE, () => {
  it(T_EXTRACT, () => {
    const clusters = [RAE];
    const list: Song[] = [
      {
        title: NO_TYPE,
        id: ID_1,
        artists: RAE,
        playCount: 10,
        durationMs: 200000,
        coverUrl: BLANK,
      },
      {
        id: ID_2,
        title: FOR_NIGHT,
        artists: POP_LIST,
        artistList: [
          { id: A1, name: POP },
          { id: A2, name: LIL },
          { id: A3, name: DABABY },
        ],
        coverUrl: BLANK,
        durationMs: 190000,
        playCount: 5,
      },
      {
        id: ID_3,
        title: HOPE,
        artists: XXX,
        coverUrl: BLANK,
        durationMs: 110000,
        playCount: 20,
      },
    ];

    const out = pickArtists(clusters, list, 4);
    expect(out).toEqual([RAE, POP, LIL, DABABY]);
  });

  it(T_DEDUPE, () => {
    const list: Song[] = [
      {
        id: ID_1,
        title: TRACK_1,
        artists: DRAKE,
        coverUrl: BLANK,
        durationMs: 200000,
        playCount: 10,
      },
      {
        id: ID_2,
        title: TRACK_2,
        artists: DRAKE_LOWER,
        coverUrl: BLANK,
        durationMs: 200000,
        playCount: 10,
      },
    ];

    const out = pickArtists([], list, 4);
    expect(out).toEqual([DRAKE, SAVAGE]);
  });
});
