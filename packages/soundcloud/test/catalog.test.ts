import {
  afterEach,
  beforeEach,
  describe as suite,
  expect as check,
  it as scenario,
  vi,
} from "vitest";
import {
  createSoundCloud as makeClient,
  type SoundCloud as SoundCloudClient,
} from "../src";
import { isSoundCloudUrl as isScLink } from "../src/resolveUrl";

let client: SoundCloudClient;

type Handler = (url: URL) => unknown;

const AVATAR_LARGE = "https://i1.sndcdn.com/avatars-x-large.jpg";
const AVATAR_T500 = "https://i1.sndcdn.com/avatars-x-t500x500.jpg";
const RELEASE_DATE = "2024-05-01T00:00:00Z";
const NOT_FOUND = "not found";
const JSON_HEADERS = { "content-type": "application/json" };
const PUBLISHER = { explicit: true };

const USER = {
  id: 42,
  username: "label-upload",
  full_name: "Real Artist",
  avatar_url: AVATAR_LARGE,
  verified: true,
  description: "bio",
};

const artworkUrl = (id: number) =>
  `https://i1.sndcdn.com/artworks-${id}-large.jpg`;

const makeTrack = (id: number, extra: Record<string, unknown> = {}) => {
  return {
    id,
    title: `Song ${id}`,
    duration: 1000 * id,
    artwork_url: artworkUrl(id),
    user: USER,
    ...extra,
  };
};

function stubRoutes(routes: Record<string, Handler>) {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
    const href =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const url = new URL(href);
    const handler = routes[url.pathname];
    const body = handler?.(url);
    if (body === undefined) {
      return new Response(NOT_FOUND, { status: 404 });
    }
    const serialized = JSON.stringify(body);
    return new Response(serialized, {
      status: 200,
      headers: JSON_HEADERS,
    });
  });
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

beforeEach(() => {
  // a preset client id: these tests never hit soundcloud.com discovery
  client = makeClient({ clientId: "c".repeat(32) });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

suite("sc.getArtist", () => {
  const userEndpoints = {
    "/users/42": () => USER,
  };

  scenario(
    "builds an artist page from the user, top tracks, uploads and releases",
    async () => {
      stubRoutes({
        ...userEndpoints,
        "/users/42/toptracks": () => ({
          collection: [makeTrack(2), makeTrack(1)],
        }),
        "/users/42/tracks": () => ({
          collection: [makeTrack(1), makeTrack(3)],
        }),
        "/users/42/albums": () => ({
          collection: [
            {
              id: 7,
              title: "LP",
              set_type: "album",
              track_count: 9,
              release_date: RELEASE_DATE,
            },
            {
              id: 8,
              title: "Two Songs",
              set_type: "ep",
              track_count: 2,
            },
          ],
        }),
      });

      const page = await client.getArtist("sc_user_42");

      check(page).toMatchObject({
        id: "sc_user_42",
        name: "Real Artist",
        bio: "bio",
        verified: true,
      });
      check(page.cover?.url).toBe(AVATAR_T500);
      check(page.tracks.map((item) => item.id)).toEqual([
        "sc:2",
        "sc:1",
        "sc:3",
      ]);
      check(page.tracks[0].artists).toEqual([
        {
          id: "sc_user_42",
          name: "label-upload",
        },
      ]);
      check(page.albums).toEqual([
        check.objectContaining({
          id: "sc_playlist_7",
          year: 2024,
          trackCount: 9,
        }),
      ]);
      check(page.singles).toEqual([
        check.objectContaining({ id: "sc_playlist_8", releaseType: "ep" }),
      ]);
    },
  );

  scenario(
    "still opens the artist when a secondary listing fails",
    async () => {
      stubRoutes({
        ...userEndpoints,
        "/users/42/tracks": () => ({ collection: [makeTrack(5)] }),
      });
      const page = await client.getArtist("sc_user_42");
      check(page.tracks.map((item) => item.id)).toEqual(["sc:5"]);
      check(page.albums).toEqual([]);
    },
  );

  scenario("rejects ids that are not SoundCloud users", async () => {
    stubRoutes({});
    await check(client.getArtist("UCabc")).rejects.toMatchObject({
      status: 400,
    });
  });
});

suite("soundcloudCatalog sets", () => {
  scenario("hydrates stub tracks and maps a playlist", async () => {
    const fetchSpy = stubRoutes({
      "/playlists/7": () => ({
        id: 7,
        title: "Mix",
        description: "d",
        user: USER,
        track_count: 2,
        tracks: [makeTrack(1), { id: 2 }],
      }),
      "/tracks": (url) =>
        url.searchParams.get("ids") === "2" ? [makeTrack(2)] : undefined,
    });

    const list = await client.getPlaylist("sc_playlist_7");

    check(list).toMatchObject({
      type: "playlist",
      id: "sc_playlist_7",
      title: "Mix",
      author: "label-upload",
      description: "d",
      trackCount: 2,
    });
    check(list.tracks.map((item) => item.id)).toEqual(["sc:1", "sc:2"]);
    check(fetchSpy).toHaveBeenCalledTimes(2);
  });

  scenario(
    "maps the same set as an album with its uploader as artist",
    async () => {
      stubRoutes({
        "/playlists/7": () => ({
          id: 7,
          title: "LP",
          user: USER,
          tracks: [makeTrack(1)],
        }),
      });
      const album = await client.getAlbum("sc_playlist_7");
      check(album).toMatchObject({
        type: "album",
        artists: [
          {
            id: "sc_user_42",
            name: "label-upload",
          },
        ],
      });
    },
  );
});

suite("soundcloudCatalog tracks", () => {
  scenario("loads a track and its related radio", async () => {
    stubRoutes({
      "/tracks/1": () =>
        makeTrack(1, {
          description: "about",
          publisher_metadata: PUBLISHER,
        }),
      "/tracks/1/related": () => ({
        collection: [makeTrack(2), makeTrack(3)],
      }),
    });
    await check(client.getTrack("sc:1")).resolves.toMatchObject({
      id: "sc:1",
      description: "about",
      explicit: true,
    });
    await check(client.getRadio("sc:1", 1)).resolves.toEqual({
      items: [check.objectContaining({ id: "sc:2" })],
    });
  });
});

suite("resolveSoundCloudUrl", () => {
  scenario("detects SoundCloud links", () => {
    const verdicts = [
      isScLink("https://soundcloud.com/artist/sets/lp"),
      isScLink("soundcloud.com/artist"),
      isScLink("the weeknd"),
    ];
    check(verdicts).toEqual([true, true, false]);
  });

  scenario(
    "resolves users, albums, playlists and tracks into search results",
    async () => {
      const USER_PAGE = "https://soundcloud.com/label-upload";
      const LP_PAGE = "https://soundcloud.com/label-upload/sets/lp";
      const MIX_PAGE = "https://soundcloud.com/label-upload/sets/mix";
      const SONG_PAGE = "https://soundcloud.com/label-upload/song-1";
      const fixtures: Record<string, unknown> = {
        [USER_PAGE]: { kind: "user", ...USER },
        [LP_PAGE]: {
          kind: "playlist",
          id: 7,
          title: "LP",
          set_type: "album",
          user: USER,
        },
        [MIX_PAGE]: {
          kind: "playlist",
          id: 9,
          title: "Mix",
          set_type: "",
          user: USER,
        },
        [SONG_PAGE]: {
          kind: "track",
          ...makeTrack(1),
        },
      };
      stubRoutes({
        "/resolve": (url) => fixtures[url.searchParams.get("url") ?? ""],
      });

      const cases: Array<
        [string, "track" | "artist" | undefined, Record<string, unknown>]
      > = [
        [
          "https://soundcloud.com/label-upload?si=x",
          undefined,
          { type: "artist", id: "sc_user_42" },
        ],
        [
          "soundcloud.com/label-upload/sets/lp",
          undefined,
          { type: "album", id: "sc_playlist_7" },
        ],
        [
          "https://m.soundcloud.com/label-upload/sets/mix",
          undefined,
          { type: "playlist", id: "sc_playlist_9", author: "label-upload" },
        ],
        [
          "https://soundcloud.com/label-upload/song-1",
          "track",
          { type: "track", id: "sc:1" },
        ],
      ];
      for (const [input, kind, expected] of cases) {
        const resolved =
          kind === undefined
            ? client.resolveUrl(input)
            : client.resolveUrl(input, kind);
        await check(resolved).resolves.toEqual([
          check.objectContaining(expected),
        ]);
      }
      await check(
        client.resolveUrl(
          "https://soundcloud.com/label-upload/song-1",
          "artist",
        ),
      ).resolves.toEqual([]);
    },
  );
});
