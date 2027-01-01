import { describe, expect, it } from "vitest";
import {
  mapInnertubeSearchResult,
  mapSearchResponse,
} from "../src/mappers/search";
import { isJunkVideo, matchesQueryWell } from "../src/catalog/ranking";

const WEEKND = "UClYV6hHlupm_S_ObS1W-DYw";
const SONG_ID = "4NRXx6U8ABQ";
const DOT = " • ";

const artistEndpoint = (
  browseId: string,
  pageType = "MUSIC_PAGE_TYPE_ARTIST",
) => ({
  browseEndpoint: {
    browseId,
    browseEndpointContextSupportedConfigs: {
      browseEndpointContextMusicConfig: { pageType },
    },
  },
});

const textRuns = (...runs: unknown[]) => ({
  musicResponsiveListItemFlexColumnRenderer: { text: { runs } },
});

const songRow = {
  musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: SONG_ID },
    flexColumns: [
      textRuns({ text: "Blinding Lights" }),
      textRuns(
        { text: "The Weeknd", navigationEndpoint: artistEndpoint(WEEKND) },
        { text: DOT },
        {
          text: "After Hours",
          navigationEndpoint: artistEndpoint(
            "MPREb_x",
            "MUSIC_PAGE_TYPE_ALBUM",
          ),
        },
        { text: DOT },
        { text: "3:21" },
      ),
    ],
    thumbnail: {
      musicThumbnailRenderer: {
        thumbnail: {
          thumbnails: [
            {
              url: "https://lh3.googleusercontent.com/abc=w60-h60-l90-rj",
              width: 60,
              height: 60,
            },
          ],
        },
      },
    },
  },
};

function searchTab(contents: unknown[]) {
  return {
    contents: {
      tabbedSearchResultsRenderer: {
        tabs: [
          {
            tabRenderer: {
              content: { sectionListRenderer: { contents } },
            },
          },
        ],
      },
    },
  };
}

describe("innertube search mapper", () => {
  it("maps a music card shelf track with linked artist and duration", () => {
    const result = mapInnertubeSearchResult({
      musicCardShelfRenderer: {
        title: { runs: [{ text: "Smells Like Teen Spirit" }] },
        subtitle: {
          runs: [
            { text: "Video" },
            { text: DOT },
            {
              text: "Nirvana",
              navigationEndpoint: artistEndpoint("UCrPe3hLA51968GwxHSZ1llw"),
            },
            { text: DOT },
            { text: "4:39" },
          ],
        },
        onTap: { watchEndpoint: { videoId: "hTWKbfoikeg" } },
      },
    });
    expect(result).toMatchObject({
      type: "track",
      id: "hTWKbfoikeg",
      artists: [{ id: "UCrPe3hLA51968GwxHSZ1llw", name: "Nirvana" }],
      durationMs: 279_000,
      explicit: false,
    });
  });

  it("falls back to the plain subtitle artist when the card has no artist link", () => {
    const card = {
      musicCardShelfRenderer: {
        title: { runs: [{ text: "In the End" }] },
        subtitle: {
          runs: [
            { text: "Video" },
            { text: DOT },
            { text: "Linkin Park" },
            { text: DOT },
            { text: "3:39" },
          ],
        },
        thumbnailOverlay: {
          musicItemThumbnailOverlayRenderer: {
            content: {
              musicPlayButtonRenderer: {
                playNavigationEndpoint: {
                  watchEndpoint: { videoId: "eVTXPUF4Oz4" },
                },
              },
            },
          },
        },
      },
    };
    expect(mapInnertubeSearchResult(card)).toMatchObject({
      id: "eVTXPUF4Oz4",
      artists: [{ id: null, name: "Linkin Park" }],
      durationMs: 219_000,
    });
  });

  it("maps a song row with artist, album, duration and a 512px square cover", () => {
    expect(mapInnertubeSearchResult(songRow)).toEqual({
      type: "track",
      id: SONG_ID,
      title: "Blinding Lights",
      artists: [{ id: WEEKND, name: "The Weeknd" }],
      album: { id: "MPREb_x", title: "After Hours" },
      durationMs: 201_000,
      cover: {
        url: "https://lh3.googleusercontent.com/abc=w512-h512-l90-rj",
        width: 512,
        height: 512,
      },
      explicit: false,
    });
  });

  it("maps an artist row from a browse endpoint", () => {
    const row = {
      musicResponsiveListItemRenderer: {
        navigationEndpoint: artistEndpoint(WEEKND),
        flexColumns: [textRuns({ text: "The Weeknd" })],
      },
    };
    expect(mapInnertubeSearchResult(row)).toEqual({
      type: "artist",
      id: WEEKND,
      name: "The Weeknd",
    });
  });

  it("gives songs inside an artist card the card's artist", () => {
    const cardSong = {
      musicResponsiveListItemRenderer: {
        flexColumns: [
          textRuns({
            text: "ДИНАСТИЯ",
            navigationEndpoint: { watchEndpoint: { videoId: "abc123DEF45" } },
          }),
          textRuns({ text: "Song" }, { text: DOT }, { text: "2:31" }),
        ],
      },
    };
    const results = mapSearchResponse(
      searchTab([
        {
          musicCardShelfRenderer: {
            title: {
              runs: [
                {
                  text: "madk1d",
                  navigationEndpoint: artistEndpoint("UCmadk1d"),
                },
              ],
            },
            subtitle: { runs: [{ text: "Artist" }] },
            contents: [cardSong],
          },
        },
        { musicShelfRenderer: { contents: [songRow] } },
      ]),
    );
    const song = results.find((item) => item.id === "abc123DEF45");
    expect(song).toMatchObject({
      type: "track",
      artists: [{ id: "UCmadk1d", name: "madk1d" }],
      durationMs: 151_000,
    });
    const other = results.find((item) => item.id === SONG_ID);
    expect(other).toMatchObject({ type: "track" });
    expect(other?.type === "track" && other.artists[0]?.id).not.toBe(
      "UCmadk1d",
    );
  });

  it("reads shelves out of a full search response and dedupes", () => {
    const response = searchTab([
      { musicShelfRenderer: { contents: [songRow, songRow] } },
    ]);
    expect(mapSearchResponse(response).map((item) => item.id)).toEqual([
      SONG_ID,
    ]);
  });
});

describe("search ranking", () => {
  it("filters reaction and slowed uploads unless the query asks for them", () => {
    const checks: Array<[string, string, boolean]> = [
      ["Blinding Lights REACTION", "blinding lights", true],
      ["Blinding Lights (slowed + reverb)", "blinding lights", true],
      ["Blinding Lights (slowed + reverb)", "blinding lights slowed", false],
    ];
    for (const [title, query, junk] of checks) {
      expect(isJunkVideo(title, query)).toBe(junk);
    }
  });

  it("requires most query tokens to appear in the title or artists", () => {
    const checks: Array<[string, boolean]> = [
      ["Blinding Lights", true],
      ["Save Your Tears", false],
    ];
    for (const [title, well] of checks) {
      expect(
        matchesQueryWell("the weeknd blinding lights", title, ["The Weeknd"]),
      ).toBe(well);
    }
  });
});
