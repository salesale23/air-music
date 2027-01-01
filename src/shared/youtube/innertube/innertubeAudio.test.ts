import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resetVisitor: vi.fn(),
  remix: { resolve: vi.fn(), reset: vi.fn() },
  player: { signature_timestamp: 20_300, decipher: vi.fn() },
}));

vi.mock("./webRemixAudio", () => ({
  resolveWebRemixAudioStream: mocks.remix.resolve,
  resetWebRemixSession: mocks.remix.reset,
  getWebPlayer: async () => mocks.player,
}));

vi.mock("../session/visitorSession", () => ({
  getClientVisitorData: async () => "CgtVISITOR123",
  resetClientVisitorData: mocks.resetVisitor,
}));

import {
  resetPlaybackProfilePreference,
  resolveDirectAudioStream,
  STREAMS_REFUSED_MESSAGE,
  toVideoId,
} from "./innertubeAudio";
import {
  selectBestAudioFormat,
  type AudioFormat,
} from "./innertubeAudioFormats";

const EXPIRY = Math.floor(Date.UTC(2030, 0, 1) / 1000);
const VIDEO_ID = "dQw4w9WgXcQ";
const WEBM_OPUS = 'audio/webm; codecs="opus"';
const MP4_AAC = 'audio/mp4; codecs="mp4a.40.2"';
const QUEUE_EMPTY = "no player response queued";
const REMIX_DOWN = "WEB_REMIX unavailable in tests";
const BOT_PROMPT = "Sign in to confirm you're not a bot";
const CIPHERED_URL =
  "https://rr1.googlevideo.com/videoplayback?itag=251&s=abc" as const;
const PLAYER_ENDPOINT =
  "https://www.youtube.com/youtubei/v1/player?prettyPrint=false" as const;
const REMIX_PLAY_URL =
  "https://rr1.googlevideo.com/videoplayback?itag=251&c=WEB_REMIX&pot=token" as const;
const REMIX_PLAIN_URL =
  "https://rr1.googlevideo.com/videoplayback?itag=251&c=WEB_REMIX" as const;
const JSON_HEADERS = { "content-type": "application/json" };
const VIDEO_ONLY = { itag: 18, url: "https://x", mimeType: "video/mp4" };

const opusFormat: AudioFormat = {
  itag: 251,
  url: `https://rr1.googlevideo.com/videoplayback?itag=251&expire=${EXPIRY}`,
  mimeType: WEBM_OPUS,
  bitrate: 135_000,
};
const aacFormat: AudioFormat = {
  itag: 140,
  url: "https://rr1.googlevideo.com/videoplayback?itag=140",
  mimeType: MP4_AAC,
  bitrate: 130_000,
};
const lowFormat: AudioFormat = {
  itag: 249,
  url: "https://rr1.googlevideo.com/videoplayback?itag=249",
  mimeType: WEBM_OPUS,
  bitrate: 50_000,
};

function playerResponse(formats: unknown[], status = "OK") {
  return new Response(
    JSON.stringify({
      playabilityStatus: {
        status,
        reason: status === "OK" ? undefined : "Sign in to confirm",
      },
      streamingData: { adaptiveFormats: formats },
    }),
    { status: 200, headers: JSON_HEADERS },
  );
}

type FetchInput = Parameters<typeof fetch>[0];

function isProbe(target: FetchInput): boolean {
  return String(target).includes("googlevideo.com/");
}

function mockPlayerApi(
  responses: Response[],
  probeStatus: (url: string) => number = () => 206,
) {
  const queue = [...responses];
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input: FetchInput) => {
      if (isProbe(input))
        return new Response(null, { status: probeStatus(String(input)) });
      const next = queue.length > 1 ? queue.shift() : queue[0];
      if (!next) throw new Error(QUEUE_EMPTY);
      return next.clone();
    });
}

function apiCalls(spy: ReturnType<typeof mockPlayerApi>) {
  return spy.mock.calls.filter(([input]) => !isProbe(input));
}

beforeEach(() => {
  mocks.remix.resolve.mockRejectedValue(new Error(REMIX_DOWN));
  mocks.player.decipher.mockImplementation(
    async (url?: string, cipherParam?: string) =>
      url
        ? `${url}&n=deciphered`
        : `https://rr1.googlevideo.com/videoplayback?itag=251&${cipherParam}`,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  mocks.resetVisitor.mockClear();
  mocks.remix.resolve.mockReset();
  mocks.remix.reset.mockClear();
  resetPlaybackProfilePreference();
});

describe("audio format selection", () => {
  it("prefers opus 251, then aac 140", () => {
    const picked = [
      selectBestAudioFormat([lowFormat, aacFormat, opusFormat])?.itag,
      selectBestAudioFormat([lowFormat, aacFormat])?.itag,
      selectBestAudioFormat([aacFormat, opusFormat], "aac")?.itag,
    ];
    expect(picked).toEqual([251, 140, 140]);
  });

  it("returns null when there are no direct audio formats", () => {
    const empty: AudioFormat[] = [];
    expect(selectBestAudioFormat(empty)).toBeNull();
  });
});

describe("resolveDirectAudioStream", () => {
  it("resolves opus through the TV profile with a deciphered url and the player signature timestamp", async () => {
    const spy = mockPlayerApi([
      playerResponse([
        { ...aacFormat },
        { itag: 251, signatureCipher: "s=abc", mimeType: opusFormat.mimeType },
        VIDEO_ONLY,
      ]),
    ]);
    const resolved = await resolveDirectAudioStream(VIDEO_ID);

    expect(resolved).toMatchObject({
      itag: 251,
      codec: "opus",
      mimeType: "audio/webm",
    });
    expect(resolved.url).toBe(CIPHERED_URL);
    expect(mocks.player.decipher).toHaveBeenCalledWith(undefined, "s=abc");

    const [requestUrl, init] = apiCalls(spy)[0];
    expect(requestUrl).toBe(PLAYER_ENDPOINT);
    const sentHeaders = (init?.headers ?? {}) as Record<string, string>;
    expect(sentHeaders["x-youtube-client-name"]).toBe("7");
    expect(sentHeaders["x-goog-visitor-id"]).toBe("CgtVISITOR123");
    expect(sentHeaders["x-air-user-agent"]).toContain("Cobalt");
    const payload = JSON.parse(String(init?.body));
    expect(payload.videoId).toBe(VIDEO_ID);
    expect(
      payload.playbackContext.contentPlaybackContext.signatureTimestamp,
    ).toBe(20_300);
    expect(payload.context.client).toMatchObject({
      clientName: "TVHTML5",
      visitorData: "CgtVISITOR123",
    });
  });

  it("refreshes visitorData and retries once when youtube asks for a bot check", async () => {
    const spy = mockPlayerApi([
      playerResponse([], "LOGIN_REQUIRED"),
      playerResponse([opusFormat]),
    ]);
    const resolved = await resolveDirectAudioStream(VIDEO_ID);

    expect(mocks.resetVisitor).toHaveBeenCalledTimes(1);
    expect(resolved).toMatchObject({
      itag: 251,
      url: `${opusFormat.url}&n=deciphered`,
    });
    expect(apiCalls(spy)).toHaveLength(2);
  });

  it("falls back to VISIONOS without deciphering when TV is not playable", async () => {
    const spy = mockPlayerApi([
      playerResponse([], "UNPLAYABLE"),
      playerResponse([aacFormat]),
    ]);
    const resolved = await resolveDirectAudioStream("yt:dQw4w9WgXcQ");

    expect(resolved).toMatchObject({
      itag: 140,
      codec: "aac",
      mimeType: "audio/mp4",
      url: aacFormat.url,
    });
    const payload = JSON.parse(String(apiCalls(spy)[1][1]?.body));
    expect(payload.context.client).toMatchObject({
      clientName: "VISIONOS",
      clientVersion: "1.02",
      osVersion: "26.5.23O471",
    });
    expect(payload.playbackContext).toBeUndefined();
  });

  it("falls back to VISIONOS when googlevideo rejects the TV stream url, and starts with it next time", async () => {
    const spy = mockPlayerApi(
      [playerResponse([opusFormat]), playerResponse([aacFormat])],
      (target) => (target.includes("n=deciphered") ? 403 : 206),
    );

    const resolved = await resolveDirectAudioStream(VIDEO_ID);
    expect(resolved.itag).toBe(140);

    spy.mockClear();
    await resolveDirectAudioStream(VIDEO_ID);
    const payload = JSON.parse(String(apiCalls(spy)[0][1]?.body));
    expect(payload.context.client.clientName).toBe("VISIONOS");
  });

  it("reports every profile failure when nothing is playable", async () => {
    mockPlayerApi([playerResponse([], "UNPLAYABLE")]);
    const refusal = expect(resolveDirectAudioStream(VIDEO_ID)).rejects;
    await refusal.toThrow(/TVHTML5.*VISIONOS.*ANDROID_VR/);
    const second = resolveDirectAudioStream(VIDEO_ID);
    await expect(second).rejects.not.toThrow(
      new RegExp(`^${STREAMS_REFUSED_MESSAGE}`),
    );
  });

  it("says the network is refused when googlevideo rejects the stream of every profile", async () => {
    mockPlayerApi([playerResponse([opusFormat, aacFormat])], () => 403);
    const attempt = resolveDirectAudioStream(VIDEO_ID);
    await expect(attempt).rejects.toThrow(
      new RegExp(`^${STREAMS_REFUSED_MESSAGE}`),
    );
  });

  it("says the network is refused when googlevideo cannot be reached for any profile", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input: FetchInput) => {
        if (isProbe(input)) throw new TypeError("Failed to fetch");
        return playerResponse([opusFormat, aacFormat]);
      },
    );
    const attempt = resolveDirectAudioStream(VIDEO_ID);
    await expect(attempt).rejects.toThrow(
      new RegExp(`^${STREAMS_REFUSED_MESSAGE}.*unreachable: Failed to fetch`),
    );
  });

  it("plays the WEB_REMIX stream with its po token when googlevideo accepts it past the first megabyte", async () => {
    mocks.remix.resolve.mockResolvedValue({
      url: REMIX_PLAY_URL,
      mimeType: "audio/webm",
      codec: "opus",
      bitrate: 140_000,
      itag: 251,
      expiresAt: null,
      contentLength: 3_000_000,
    });
    const spy = mockPlayerApi([playerResponse([opusFormat])]);

    const resolved = await resolveDirectAudioStream(VIDEO_ID);

    expect(resolved.url).toBe(REMIX_PLAY_URL);
    expect(apiCalls(spy)).toHaveLength(0);
    const probeUrl = new URL(String(spy.mock.calls[0][0]));
    const probeRange = probeUrl.searchParams.get("range");
    expect(Number(probeRange?.split("-")[0])).toBeGreaterThan(1_048_576);
  });

  it("retries WEB_REMIX with a fresh token, falls back to the app profiles, and only pauses it after repeated failures", async () => {
    mocks.remix.resolve.mockRejectedValue(new Error(BOT_PROMPT));
    mockPlayerApi([playerResponse([opusFormat])]);

    const first = await resolveDirectAudioStream(VIDEO_ID);
    expect(first).toMatchObject({ itag: 251 });
    expect(mocks.remix.resolve).toHaveBeenCalledTimes(2);
    expect(mocks.remix.reset).toHaveBeenCalledTimes(2);

    await resolveDirectAudioStream(VIDEO_ID);
    await resolveDirectAudioStream(VIDEO_ID);
    expect(mocks.remix.resolve).toHaveBeenCalledTimes(6);

    await resolveDirectAudioStream(VIDEO_ID);
    expect(mocks.remix.resolve).toHaveBeenCalledTimes(6);
  });

  it("falls back when googlevideo rejects the WEB_REMIX stream", async () => {
    mocks.remix.resolve.mockResolvedValue({
      url: REMIX_PLAIN_URL,
      mimeType: "audio/webm",
      codec: "opus",
      bitrate: 140_000,
      itag: 251,
      expiresAt: null,
      contentLength: 3_000_000,
    });
    mockPlayerApi([playerResponse([aacFormat])], (target) =>
      target.includes("c=WEB_REMIX") ? 403 : 206,
    );

    const resolved = await resolveDirectAudioStream(VIDEO_ID);
    expect(resolved).toMatchObject({ itag: 140 });
  });

  it("rejects non-youtube ids without any network call", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const soundcloudId = "sc:12345";
    expect(toVideoId(soundcloudId)).toBeNull();
    const attempt = resolveDirectAudioStream(soundcloudId);
    await expect(attempt).rejects.toThrow(/not a YouTube video/);
    expect(spy).not.toHaveBeenCalled();
  });
});
