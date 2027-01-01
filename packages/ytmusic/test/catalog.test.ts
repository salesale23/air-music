import {
  afterEach as teardown,
  describe as suite,
  expect as assert,
  it as spec,
  vi,
} from "vitest";

const { resetVisitor } = vi.hoisted(() => ({
  resetVisitor: vi.fn(),
}));

import {
  createInnertubeRequest as makeInnertubeRequest,
  createYouTubeMusic as makeYouTubeMusic,
} from "../src";

const QUEUE_ENDPOINT =
  "https://music.youtube.com/youtubei/v1/music/get_queue?prettyPrint=false";
const NEXT_ENDPOINT =
  "https://music.youtube.com/youtubei/v1/next?prettyPrint=false";
const ARTIST_NAME = "The Weeknd";
const ARTIST_CHANNEL = "UCweeknd";
const VISITOR_DATA = "CgtVISITOR123";
const TRACK_LENGTH = "3:20";
const RADIO_PLAYLIST = "RDAMVMaaaaaaaaaaa";
const ARTIST_BROWSE_ID = "MPADUCweeknd";
const JSON_HEADERS = { "content-type": "application/json" };

// real innertube transport under the catalog; each test replaces global fetch
const catalog = makeYouTubeMusic({
  request: makeInnertubeRequest({
    visitorData: async () => VISITOR_DATA,
    onSessionRejected: resetVisitor,
  }),
});

function pageContext(pageType: string) {
  const musicConfig = { pageType };
  const supported = { browseEndpointContextMusicConfig: musicConfig };
  return { browseEndpointContextSupportedConfigs: supported };
}

function artistNav(browseId: string) {
  return {
    browseEndpoint: {
      browseId,
      ...pageContext("MUSIC_PAGE_TYPE_ARTIST"),
    },
  };
}

function makePanel(videoId: string, title: string, selected = false) {
  const titleRun = { runs: [{ text: title }] };
  const byline = {
    runs: [
      { text: ARTIST_NAME, navigationEndpoint: artistNav(ARTIST_CHANNEL) },
      { text: " • " },
      { text: "2020" },
    ],
  };
  const renderer = {
    videoId,
    selected,
    title: titleRun,
    longBylineText: byline,
    lengthText: { runs: [{ text: TRACK_LENGTH }] },
  };
  return { playlistPanelVideoRenderer: renderer };
}

function queueEnvelope(items: unknown[]) {
  const queue = { playlistPanelRenderer: { contents: items } };
  const tab = {
    tabRenderer: {
      content: { musicQueueRenderer: { content: queue } },
    },
  };
  const tabbedRenderer = {
    watchNextTabbedResultsRenderer: { tabs: [tab] },
  };
  return {
    contents: {
      singleColumnMusicWatchNextResultsRenderer: { tabbedRenderer },
    },
  };
}

function flexColumn(text: unknown) {
  return { musicResponsiveListItemFlexColumnRenderer: { text } };
}

function makeSongRow(id: string, label: string) {
  const nameCol = flexColumn({ runs: [{ text: label }] });
  const metaRun = {
    text: ARTIST_NAME,
    navigationEndpoint: artistNav(ARTIST_CHANNEL),
  };
  const metaCol = flexColumn({
    runs: [metaRun, { text: TRACK_LENGTH }],
  });
  const row = {
    playlistItemData: { videoId: id },
    flexColumns: [nameCol, metaCol],
  };
  return { musicResponsiveListItemRenderer: row };
}

function searchResults(rows: unknown[]) {
  const shelf = { musicShelfRenderer: { contents: rows } };
  const section = { sectionListRenderer: { contents: [shelf] } };
  const tabs = [{ tabRenderer: { content: section } }];
  return { contents: { tabbedSearchResultsRenderer: { tabs } } };
}

function jsonReply(body: unknown) {
  const init = { status: 200, headers: JSON_HEADERS };
  return new Response(JSON.stringify(body), init);
}

function bodyOf(args: unknown[]): Record<string, unknown> {
  const requestInit = args[1] as RequestInit | undefined;
  return JSON.parse(String(requestInit?.body)) as Record<string, unknown>;
}

function headerBlock(runs: unknown[]) {
  return {
    header: { musicCarouselShelfBasicHeaderRenderer: { title: { runs } } },
  };
}

function artistHeader(name: string) {
  return {
    musicImmersiveHeaderRenderer: { title: { runs: [{ text: name }] } },
  };
}

function playlistHeader(text: string) {
  return {
    musicResponsiveHeaderRenderer: { title: { runs: [{ text }] } },
  };
}

const watchFetch = () => vi.spyOn(globalThis, "fetch");

teardown(() => {
  vi.restoreAllMocks();
});

suite("innertubeCatalog", () => {
  spec(
    "reads many tracks by id from music/get_queue, 50 per request, songs out of their wrapper",
    async () => {
      const spy = watchFetch().mockImplementation(async (_input, init) => {
        const parsed = JSON.parse(String(init?.body)) as {
          videoIds: string[];
        };
        const queueEntries = parsed.videoIds.map((id, i) => {
          const item = makePanel(id, `song ${id}`);
          const wrapped = { primaryRenderer: item };
          if (i === 0) {
            return { content: { playlistPanelVideoWrapperRenderer: wrapped } };
          }
          return { content: item };
        });
        return jsonReply({ queueDatas: queueEntries });
      });
      const wanted = Array.from({ length: 51 }, (_, i) => `id${i}`);

      const result = await catalog.getTracks([...wanted, "id0"]);

      assert(spy).toHaveBeenCalledTimes(2);
      assert(String(spy.mock.calls[0][0])).toBe(QUEUE_ENDPOINT);
      assert(result.map((entry) => entry.id)).toEqual(wanted);
      assert(result[0]).toMatchObject({
        title: "song id0",
        artists: [{ id: ARTIST_CHANNEL, name: ARTIST_NAME }],
        durationMs: 200_000,
      });
    },
  );

  spec("leaves out the tracks of a batch that failed", async () => {
    watchFetch().mockResolvedValue(new Response("nope", { status: 500 }));
    await assert(catalog.getTracks(["a"])).resolves.toEqual([]);
  });

  spec("builds radio from the RDAMVM queue and honours k", async () => {
    const seeds = [
      ["aaaaaaaaaaa", "One"],
      ["bbbbbbbbbbb", "Two"],
      ["ccccccccccc", "Three"],
    ];
    const spy = watchFetch().mockResolvedValue(
      jsonReply(
        queueEnvelope(seeds.map(([id, title]) => makePanel(id, title))),
      ),
    );
    const station = await catalog.getRadio("aaaaaaaaaaa", { k: 2 });

    assert(station.items.map((item) => item.title)).toEqual(["One", "Two"]);
    assert(station.items[0]).toMatchObject({
      artists: [{ id: ARTIST_CHANNEL, name: ARTIST_NAME }],
      durationMs: 200_000,
    });
    assert(bodyOf(spy.mock.calls[0])).toMatchObject({
      videoId: "aaaaaaaaaaa",
      playlistId: RADIO_PLAYLIST,
    });
    assert(String(spy.mock.calls[0][0])).toBe(NEXT_ENDPOINT);
  });

  spec("resolves track details from the selected queue row", async () => {
    watchFetch().mockResolvedValue(
      jsonReply(
        queueEnvelope([
          makePanel("xxxxxxxxxxx", "Other"),
          makePanel("aaaaaaaaaaa", "Blinding Lights", true),
        ]),
      ),
    );
    const result = await catalog.getTrack("aaaaaaaaaaa");
    assert(result).toMatchObject({
      id: "aaaaaaaaaaa",
      title: "Blinding Lights",
      releaseDate: "2020",
    });
  });

  spec(
    "ranks studio tracks that match the query first for track search",
    async () => {
      watchFetch().mockImplementation(async (_url, init) => {
        const token = (JSON.parse(String(init?.body)) as { params?: string })
          .params;
        if (token?.startsWith("EgWKAQIIA")) {
          return jsonReply(
            searchResults([
              makeSongRow("unrelated01", "Save Your Tears"),
              makeSongRow("blinding001", "Blinding Lights"),
            ]),
          );
        }
        return jsonReply(searchResults([]));
      });
      const matches = await catalog.search("weeknd blinding lights", "track");
      assert(matches.map((item) => item.id)).toEqual([
        "blinding001",
        "unrelated01",
      ]);
    },
  );

  spec("throws when every search request fails", async () => {
    watchFetch().mockResolvedValue(new Response("blocked", { status: 429 }));
    await assert(catalog.search("anything", "all")).rejects.toThrow(/HTTP 429/);
  });

  spec(
    "lists every album and single from the discography pages, not just the carousels",
    async () => {
      const discographyRef = (params: string) => ({
        browseId: ARTIST_BROWSE_ID,
        params,
        ...pageContext("MUSIC_PAGE_TYPE_ARTIST_DISCOGRAPHY"),
      });
      const releaseRow = (id: string, title: string, kind: string) => {
        const albumLink = {
          browseEndpoint: {
            browseId: id,
            ...pageContext("MUSIC_PAGE_TYPE_ALBUM"),
          },
        };
        const titleRuns = [{ text: title, navigationEndpoint: albumLink }];
        const subtitleRuns = [
          { text: kind },
          { text: " • " },
          { text: "2020" },
        ];
        const renderer = {
          title: { runs: titleRuns },
          subtitle: { runs: subtitleRuns },
        };
        return { musicTwoRowItemRenderer: renderer };
      };
      const carousel = (title: string, params: string, contents: unknown[]) => {
        const header = headerBlock([
          {
            text: title,
            navigationEndpoint: { browseEndpoint: discographyRef(params) },
          },
        ]);
        const renderer = { ...header, contents };
        return { musicCarouselShelfRenderer: renderer };
      };
      const albumList = [
        releaseRow("MPREb_a1", "After Hours", "Album"),
        releaseRow("MPREb_a2", "Starboy", "Album"),
        releaseRow("MPREb_a3", "Trilogy", "Album"),
      ];
      const singleList = [
        releaseRow("MPREb_s1", "Blinding Lights", "Single"),
        releaseRow("MPREb_s2", "My Dear Melancholy,", "EP"),
      ];
      const gridPage = (items: unknown[]) => ({
        contents: { gridRenderer: { items } },
      });
      const spy = watchFetch().mockImplementation(async (_url, init) => {
        const payload = JSON.parse(String(init?.body)) as Record<
          string,
          unknown
        >;
        const onDiscographyPage = payload.browseId === ARTIST_BROWSE_ID;
        if (onDiscographyPage && payload.params === "albums")
          return jsonReply(gridPage(albumList));
        if (onDiscographyPage) return jsonReply(gridPage(singleList));
        return jsonReply({
          ...artistHeader(ARTIST_NAME),
          contents: {
            rows: [
              makeSongRow("aaaaaaaaaaa", "One"),
              carousel("Albums", "albums", [albumList[0]]),
              carousel("Singles & EPs", "singles", [singleList[0]]),
            ],
          },
        });
      });
      const artistInfo = await catalog.getArtist(ARTIST_CHANNEL);
      assert(artistInfo.albums.map((album) => album.title)).toEqual([
        "After Hours",
        "Starboy",
        "Trilogy",
      ]);
      assert(artistInfo.singles.map((single) => single.releaseType)).toEqual([
        "single",
        "ep",
      ]);
      assert(
        spy.mock.calls.filter(
          (req) => bodyOf(req).browseId === ARTIST_BROWSE_ID,
        ),
      ).toHaveLength(2);
    },
  );

  spec("prefixes bare playlist ids with VL when browsing", async () => {
    const spy = watchFetch().mockResolvedValue(
      jsonReply({
        ...playlistHeader("Mix"),
        contents: { rows: [makeSongRow("aaaaaaaaaaa", "One")] },
      }),
    );
    const playlistInfo = await catalog.getPlaylist("PLabc");
    assert(bodyOf(spy.mock.calls[0]).browseId).toBe("VLPLabc");
    assert(playlistInfo).toMatchObject({
      id: "PLabc",
      title: "Mix",
      tracks: [{ id: "aaaaaaaaaaa" }],
    });
  });
});
