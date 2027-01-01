import { it, expect, describe } from "vitest";
import type * as contracts from "@/shared/contracts";
import * as listening from "./listeningModules";

const { listeningModules: mapModules } = listening;

const TRACK_ID = "abcdefghijk";
const SONG = "Glimpse of Us";
const ARTIST_ID = "a1";
const JOJI = "Joji";
const GUEST = "Guest";
const JOINED = "Joji, Guest";
const COVER_SMALL = "https://lh3.googleusercontent.com/cover=w120-h120-l90-rj";
const COVER_LARGE = "https://lh3.googleusercontent.com/cover=w256-h256-l90-rj";
const PLAYED_AT = "2026-11-13T10:00:00.000Z";
const BLANK = "";
const MONTH = "month";
const READY = "ready";
const EMPTY_STATE = "empty";
const TOP_TRACKS = "top_tracks";
const TOP_ARTISTS = "top_artists";
const RECENT_TRACKS = "recent_tracks";
const PINNED = "pinned_playlists";
const KIND_TOP_TRACKS = "top-tracks";
const KIND_TOP_ARTISTS = "top-artists";
const KIND_RECENT = "recent";
const SUITE = "listening modules from the profile api";
const T_MAPS = "maps the four listening modules and skips the rest";

const PLACE = { x: 0, y: 0, w: 2, h: 1 };

const track = {
  id: TRACK_ID,
  title: SONG,
  artists: [
    { id: ARTIST_ID, name: JOJI },
    { id: null, name: GUEST },
  ],
  durationMs: 233_000,
  cover: {
    url: COVER_SMALL,
    width: 120,
    height: 120,
  },
};

const bareTrack = { ...track, cover: undefined };

describe(SUITE, () => {
  it(T_MAPS, () => {
    const list: contracts.ProfileModule[] = [
      {
        ...PLACE,
        id: TOP_TRACKS,
        type: TOP_TRACKS,
        state: READY,
        data: {
          range: MONTH,
          listenedMs: 90_000,
          items: [{ track, plays: 4 }],
        },
      },
      {
        ...PLACE,
        id: TOP_ARTISTS,
        type: TOP_ARTISTS,
        state: READY,
        data: {
          range: MONTH,
          items: [
            { artist: { id: ARTIST_ID, name: JOJI }, plays: 4, cover: null },
          ],
        },
      },
      {
        ...PLACE,
        id: RECENT_TRACKS,
        type: RECENT_TRACKS,
        state: READY,
        data: {
          items: [
            {
              track: bareTrack,
              playedAt: PLAYED_AT,
            },
          ],
        },
      },
      {
        ...PLACE,
        id: PINNED,
        type: PINNED,
        state: EMPTY_STATE,
      },
    ];

    const result = mapModules(list);
    const playableTrack = expect.objectContaining({
      id: TRACK_ID,
      artistList: [
        { id: ARTIST_ID, name: JOJI },
        { id: BLANK, name: GUEST },
      ],
    });
    expect(result).toEqual([
      {
        kind: KIND_TOP_TRACKS,
        listenedMs: 90_000,
        tracks: [
          {
            title: SONG,
            artist: JOINED,
            coverUrl: COVER_LARGE,
            playable: playableTrack,
          },
        ],
      },
      {
        kind: KIND_TOP_ARTISTS,
        artists: [{ id: ARTIST_ID, name: JOJI, imageUrl: undefined }],
      },
      {
        kind: KIND_RECENT,
        tracks: [
          {
            title: SONG,
            artist: JOINED,
            coverUrl: undefined,
            playable: expect.objectContaining({ id: TRACK_ID }),
            playedAt: Date.parse(PLAYED_AT),
          },
        ],
      },
    ]);
  });
});
