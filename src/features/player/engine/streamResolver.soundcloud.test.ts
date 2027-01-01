import { afterEach, vi, describe, expect, it } from "vitest";
import type * as contractTypes from "@/shared/contracts";
import type * as appTypes from "@/shared/types";
import { SoundCloudUnavailableError as CloudUnavailableError } from "@/shared/media/soundcloud";
import * as streamResolver from "./streamResolver";
import { clearYoutubeStandInCache as resetStandInCache } from "./youtubeStandIn";

type SearchResult = contractTypes.SearchResult;
type Track = appTypes.Track;

const { RESOLVE_TIMEOUT_MS: TIMEOUT_MS, resolvePlaybackStream: resolveStream } =
  streamResolver;

const stubs = vi.hoisted(() => ({
  direct: vi.fn(),
  search: vi.fn(),
  cloud: vi.fn(),
}));

vi.mock("@/shared/youtube", async (loadYoutube) => {
  const original = await loadYoutube<typeof import("@/shared/youtube")>();
  return {
    ...original,
    resolveDirectAudioStream: stubs.direct,
    searchRaw: stubs.search,
  };
});

vi.mock("@/shared/media/soundcloud", async (loadOriginal) => {
  const original =
    await loadOriginal<typeof import("@/shared/media/soundcloud")>();
  return { ...original, resolveSoundCloudStream: stubs.cloud };
});

const DIRECT_URL = "https://rr1.googlevideo.com/videoplayback?itag=251";
const CLOUD_URL = "https://cf-media.sndcdn.com/a.mp3";
const EXPIRY = "2030-01-01T00:00:00.000Z";
const WEBM_MIME = "audio/webm";
const OPUS_CODEC = "opus";
const MP3_MIME = "audio/mpeg";
const MP3_CODEC = "mp3";
const EMPTY_TEXT = "";
const SEARCH_KIND = "track";
const BLINDING_LIGHTS = "Blinding Lights";
const LIVE_VERSION = "Blinding Lights (Live)";
const WEEKND = "The Weeknd";
const VIDEO_ID = "4NRXx6U8ABQ";
const LIVE_VIDEO_ID = "aaaaaaaaaa1";
const ABORTED = "aborted";

const T_SIGNED = "plays signed soundcloud urls with their expiry";
const T_BUFFERED = "passes buffered hls blobs through without an expiry";
const T_FALLBACK =
  "finds the same song on youtube when soundcloud cannot play it";
const T_REMEMBER =
  "remembers the youtube stand-in so the next resolve skips the search";
const T_UNAVAILABLE = "reports Track Unavailable when every rung fails";
const T_PENDING =
  "names the source still pending and the soundcloud error when the deadline hits";
const T_ABORTED = "does not fall back when the request was aborted";
const T_UNAVAILABLE_TEXT =
  "Track Unavailable (soundcloud rung failed: SoundCloud track unavailable (not_found); youtube rung failed: No matching YouTube track found; spotify rung failed: no spotify id)";
const T_TIMEOUT_TEXT =
  "Timed out looking for a playable stream: soundcloud rung failed: SoundCloud track unavailable (no_playable_transcoding); waiting on the youtube rung";
const SUITE = "resolvePlaybackStream for soundcloud ids";

const primaryStream = {
  url: DIRECT_URL,
  mimeType: WEBM_MIME,
  codec: OPUS_CODEC,
  bitrate: 135_000,
  itag: 251,
  expiresAt: EXPIRY,
};

const makeTrack = (
  id: string,
  title = BLINDING_LIGHTS,
  artists = WEEKND,
  durationMs = 200_000,
): Track => ({
  id,
  title,
  artists,
  durationMs,
  coverUrl: EMPTY_TEXT,
  playCount: 0,
});

const makeSearchResult = (
  id: string,
  title: string,
  performer: string,
  durationMs: number,
): SearchResult => ({
  type: SEARCH_KIND,
  id,
  title,
  artists: [{ id: `UC_${performer}`, name: performer }],
  durationMs,
});

const signedCloudStream = (expiresAt: string) => ({
  url: CLOUD_URL,
  mimeType: MP3_MIME,
  codec: MP3_CODEC,
  bitrate: 128_000,
  expiresAt,
});

afterEach(() => {
  vi.restoreAllMocks();
  stubs.direct.mockReset();
  stubs.search.mockReset();
  stubs.cloud.mockReset();
  resetStandInCache();
});

describe(SUITE, () => {
  it(T_SIGNED, async () => {
    const expiry = EXPIRY;
    stubs.cloud.mockResolvedValue(signedCloudStream(expiry));

    const result = await resolveStream(makeTrack("sc:1099045843"));

    expect(stubs.cloud).toHaveBeenCalledWith("sc:1099045843", {
      signal: undefined,
    });
    expect(result).toMatchObject({
      url: CLOUD_URL,
      expiresAtMs: Date.parse(expiry),
    });
    // a soundcloud track asks soundcloud first; youtube is only a fallback
    expect(stubs.search).not.toHaveBeenCalled();
    expect(stubs.direct).not.toHaveBeenCalled();
  });

  it(T_BUFFERED, async () => {
    const audioBlob = new Blob([new Uint8Array([0xff, 0xfb])], {
      type: MP3_MIME,
    });
    stubs.cloud.mockResolvedValue({
      blob: audioBlob,
      mimeType: MP3_MIME,
      codec: MP3_CODEC,
      bitrate: 128_000,
      expiresAt: null,
      contentLength: 2,
    });

    const result = await resolveStream(makeTrack("sc:42"));

    expect(result).toMatchObject({
      blob: audioBlob,
      expiresAtMs: null,
      contentLength: 2,
    });
    expect(result.url).toBeUndefined();
  });

  it(T_FALLBACK, async () => {
    stubs.cloud.mockRejectedValue(new CloudUnavailableError("preview_only"));
    stubs.search.mockResolvedValue([
      makeSearchResult(LIVE_VIDEO_ID, LIVE_VERSION, WEEKND, 260_000),
      makeSearchResult(VIDEO_ID, BLINDING_LIGHTS, WEEKND, 200_040),
    ]);
    stubs.direct.mockResolvedValue(primaryStream);

    const result = await resolveStream(makeTrack("sc:7"));

    expect(stubs.cloud).toHaveBeenCalledWith("sc:7", {
      signal: undefined,
    });
    expect(stubs.direct).toHaveBeenCalledWith(VIDEO_ID, {
      signal: undefined,
    });
    expect(result).toMatchObject({ url: primaryStream.url });
  });

  it(T_REMEMBER, async () => {
    stubs.cloud.mockRejectedValue(new Error("network down"));
    stubs.search.mockResolvedValue([
      makeSearchResult(VIDEO_ID, BLINDING_LIGHTS, WEEKND, 200_040),
    ]);
    stubs.direct.mockResolvedValue(primaryStream);

    await resolveStream(makeTrack("sc:8"));
    const searchCount = stubs.search.mock.calls.length;
    await resolveStream(makeTrack("sc:8"));

    expect(stubs.search).toHaveBeenCalledTimes(searchCount);
  });

  it(T_UNAVAILABLE, async () => {
    stubs.cloud.mockRejectedValue(new CloudUnavailableError("not_found"));
    stubs.search.mockResolvedValue([]);

    await expect(resolveStream(makeTrack("sc:10"))).rejects.toThrow(
      T_UNAVAILABLE_TEXT,
    );
  });

  it(T_PENDING, async () => {
    vi.useFakeTimers();
    try {
      stubs.cloud.mockRejectedValue(
        new CloudUnavailableError("no_playable_transcoding"),
      );
      // the youtube music search that follows never answers
      stubs.search.mockReturnValue(new Promise(() => {}));

      const pending = resolveStream(makeTrack("sc:12"), undefined, {
        progressive: true,
      });
      const outcome = pending.then(
        () => null,
        (error: Error) => error.message,
      );
      await vi.advanceTimersByTimeAsync(TIMEOUT_MS);

      expect(await outcome).toBe(T_TIMEOUT_TEXT);
      expect(stubs.cloud).toHaveBeenCalledWith("sc:12", {
        signal: expect.any(AbortSignal),
      });
      expect(stubs.direct).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it(T_ABORTED, async () => {
    const abortController = new AbortController();
    abortController.abort();
    stubs.cloud.mockRejectedValue(new DOMException(ABORTED, "AbortError"));

    await expect(
      resolveStream(makeTrack("sc:11"), abortController.signal),
    ).rejects.toThrow(ABORTED);
    expect(stubs.search).not.toHaveBeenCalled();
  });
});
