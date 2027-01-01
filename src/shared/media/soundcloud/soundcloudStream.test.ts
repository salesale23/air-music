import {
  afterEach as cleanup,
  beforeEach as prepare,
  describe as suite,
  expect as assert,
  it as test,
  vi as mock,
} from "vitest";
import {
  rememberSoundCloudClientId as rememberClient,
  resetSoundCloudClientIdCache as resetClientCache,
  resolveSoundCloudStream as resolveStream,
} from ".";

type RouteHandler = (url: URL) => Response | undefined;
type TranscodingData = {
  preset: string;
  protocol: string;
  mime: string;
};

const OLD_CLIENT_ID = "s".repeat(32);
const FRESH_ID = "f".padEnd(32, "f");
const TRACK_MEDIA = "https://api-v2.soundcloud.com/media/soundcloud:tracks:7";
const MEDIA_LINKS = {
  signedMp3:
    "https://cf-media.sndcdn.com/abc.mp3?Expires=1893456000&Signature=x",
};
const STREAM_EXPIRY = "2030-01-01T00:00:00.000Z";
const MIME_MP3 = "audio/mpeg";
const PRESET_AAC = "aac_160k";
const PROTOCOL_STREAM = "progressive";
const PROTOCOL_SEGMENTS = "hls";
const JSON_HEADERS = { "content-type": "application/json" };
const NOT_FOUND_TEXT = "not found";
const UNAUTHORIZED_STATUS = { status: 401 };
const SERVER_ERROR_STATUS = { status: 500 };
const TRACK_AUTH = { track_authorization: "auth-token" } as const;
const HOMEPAGE_SCRIPT =
  '<script src="https://a-v2.sndcdn.com/assets/app.js"></script>';
const PLAYBACK_PLAYLIST =
  "https://playback.media-streaming.soundcloud.cloud/x/playlist.m3u8?expires=1";
const HLS_PLAYLIST_URL = "https://cf-hls-media.sndcdn.com/playlist/a.m3u8";
const SHORT_PLAYLIST =
  "#EXTM3U\n#EXTINF:10,\nhttps://cf-hls-media.sndcdn.com/media/0/a.mp3";
const MP3_FRAME_HEAD = new Uint8Array([0xff, 0xfb, 0x90]);
const AAC_MP4_MIME = 'audio/mp4; codecs="mp4a.40.2"';

const jsonReply = (payload: unknown, statusCode = 200): Response =>
  new Response(JSON.stringify(payload), {
    status: statusCode,
    headers: JSON_HEADERS,
  });

const makeTrackBody = (
  transcodings: TranscodingData[],
  overrides: Record<string, unknown> = {},
) => {
  const mediaList = transcodings.map(({ preset, protocol, mime }) => ({
    url: `${TRACK_MEDIA}/${preset}/${protocol}`,
    preset,
    format: { protocol, mime_type: mime },
  }));
  return {
    id: 7,
    policy: "ALLOW",
    ...TRACK_AUTH,
    media: { transcodings: mediaList },
    ...overrides,
  };
};

const PROGRESSIVE_MP3: TranscodingData = {
  preset: "mp3_1_0",
  protocol: PROTOCOL_STREAM,
  mime: MIME_MP3,
};

function stubFetchRoutes(routes: RouteHandler[]) {
  const networkSpy = mock.fn(async (input: RequestInfo | URL) => {
    const href =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const target = new URL(href);
    for (const entry of routes) {
      const response = entry(target);
      if (response) {
        return response;
      }
    }
    return new Response(NOT_FOUND_TEXT, { status: 404 });
  });
  mock.stubGlobal("fetch", networkSpy);
  return networkSpy;
}

prepare(() => {
  resetClientCache();
  rememberClient(OLD_CLIENT_ID);
});

cleanup(() => {
  mock.unstubAllGlobals();
  resetClientCache();
});

const homepageRoute: RouteHandler = (req) =>
  req.hostname === "soundcloud.com" ? new Response(HOMEPAGE_SCRIPT) : undefined;
const appScriptRoute: RouteHandler = (req) =>
  req.hostname === "a-v2.sndcdn.com"
    ? new Response(`x={client_id:"${FRESH_ID}"}`, { status: 200 })
    : undefined;

const trackRoute =
  (
    routePath: string,
    transcodings: TranscodingData[],
    extra?: Record<string, unknown>,
  ): RouteHandler =>
  (req) =>
    req.pathname === routePath
      ? jsonReply(makeTrackBody(transcodings, extra))
      : undefined;

suite("resolveSoundCloudStream", () => {
  test("rediscovers the client_id once after a 401 and plays the progressive mp3", async () => {
    const networkSpy = stubFetchRoutes([
      homepageRoute,
      appScriptRoute,
      (req) =>
        req.searchParams.get("client_id") === OLD_CLIENT_ID
          ? new Response("", UNAUTHORIZED_STATUS)
          : undefined,
      trackRoute("/tracks/7", [
        {
          preset: PRESET_AAC,
          protocol: PROTOCOL_SEGMENTS,
          mime: "audio/mp4",
        },
        PROGRESSIVE_MP3,
      ]),
      (req) =>
        req.pathname.endsWith("/progressive") &&
        req.searchParams.get("track_authorization") === "auth-token"
          ? jsonReply({ url: MEDIA_LINKS.signedMp3 })
          : undefined,
    ]);

    const stream = await resolveStream("sc:7");

    assert(stream).toEqual({
      url: MEDIA_LINKS.signedMp3,
      mimeType: MIME_MP3,
      codec: "mp3",
      bitrate: 128_000,
      expiresAt: STREAM_EXPIRY,
    });
    const lookups = networkSpy.mock.calls
      .map(([input]) => String(input))
      .filter((link) => link.includes("/tracks/7"));
    assert(lookups).toHaveLength(2);
    assert(lookups[1]).toContain(`client_id=${FRESH_ID}`);
  });

  test("joins the hls init segment and media segments in order into one blob", async () => {
    rememberClient(FRESH_ID);
    const playlist = [
      "#EXTM3U",
      '#EXT-X-MAP:URI="init.mp4"',
      "#EXTINF:10,",
      "seg0.m4s",
      "#EXTINF:10,",
      "seg1.m4s",
      "#EXTINF:3,",
      "seg2.m4s",
      "#EXT-X-ENDLIST",
    ].join("\n");
    const chunks: Record<string, number[]> = {
      "init.mp4": [1, 2],
      "seg0.m4s": [3],
      "seg1.m4s": [4, 5],
      "seg2.m4s": [6],
    };
    stubFetchRoutes([
      trackRoute("/tracks/7", [
        {
          preset: PRESET_AAC,
          protocol: PROTOCOL_SEGMENTS,
          mime: AAC_MP4_MIME,
        },
      ]),
      (req) =>
        req.pathname.endsWith("/hls")
          ? jsonReply({ url: PLAYBACK_PLAYLIST })
          : undefined,
      (req) =>
        req.pathname.endsWith("playlist.m3u8")
          ? new Response(playlist)
          : undefined,
      (req) => {
        const name = req.pathname.split("/").pop() ?? "";
        return chunks[name]
          ? new Response(new Uint8Array(chunks[name]))
          : undefined;
      },
    ]);

    const stream = await resolveStream("sc:7");

    assert(stream).toMatchObject({
      codec: "aac",
      mimeType: "audio/mp4",
      bitrate: 160_000,
      expiresAt: null,
      contentLength: 6,
    });
    if (!stream.blob) {
      throw new Error("expected a buffered stream");
    }
    assert([...new Uint8Array(await stream.blob.arrayBuffer())]).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });

  test("moves on to hls when the progressive url cannot be signed", async () => {
    rememberClient(FRESH_ID);
    stubFetchRoutes([
      trackRoute("/tracks/7", [
        { preset: "mp3_1_0", protocol: PROTOCOL_SEGMENTS, mime: MIME_MP3 },
        PROGRESSIVE_MP3,
      ]),
      (req) =>
        req.pathname.endsWith("/progressive")
          ? new Response("", SERVER_ERROR_STATUS)
          : undefined,
      (req) =>
        req.pathname.endsWith("/hls")
          ? jsonReply({ url: HLS_PLAYLIST_URL })
          : undefined,
      (req) =>
        req.pathname.endsWith("a.m3u8")
          ? new Response(SHORT_PLAYLIST)
          : undefined,
      (req) =>
        req.pathname.endsWith("a.mp3")
          ? new Response(MP3_FRAME_HEAD)
          : undefined,
    ]);

    await assert(resolveStream("sc:7")).resolves.toMatchObject({
      codec: "mp3",
      mimeType: MIME_MP3,
      contentLength: 3,
    });
  });

  test("reports removed and preview-only tracks as unavailable", async () => {
    rememberClient(FRESH_ID);
    stubFetchRoutes([
      (req) =>
        req.pathname === "/tracks/8"
          ? jsonReply(makeTrackBody([PROGRESSIVE_MP3], { policy: "SNIP" }))
          : undefined,
    ]);

    await assert(resolveStream("sc:7")).rejects.toMatchObject({
      reason: "not_found",
    });
    await assert(resolveStream("sc:8")).rejects.toMatchObject({
      reason: "preview_only",
    });
  });
});
