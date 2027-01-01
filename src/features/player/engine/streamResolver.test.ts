import { describe, expect, it, afterEach, vi } from "vitest";
import type { SearchResult as SearchHit } from "@/shared/contracts";
import type { Track as Song } from "@/shared/types";

const stub = vi.hoisted(() => {
  const resolveDirectAudioStream = vi.fn();
  const searchRaw = vi.fn();
  const resolveSoundCloudStream = vi.fn();
  return { searchRaw, resolveDirectAudioStream, resolveSoundCloudStream };
});

vi.mock("@/shared/youtube", async (load) => {
  const original = await load<typeof import("@/shared/youtube")>();
  return {
    ...original,
    searchRaw: stub.searchRaw,
    resolveDirectAudioStream: stub.resolveDirectAudioStream,
  };
});

vi.mock("@/shared/media/soundcloud", async (load) => {
  const original = await load<typeof import("@/shared/media/soundcloud")>();
  return { ...original, resolveSoundCloudStream: stub.resolveSoundCloudStream };
});

import { resolvePlaybackStream as resolveStream } from "./streamResolver";
import { clearYoutubeStandInCache as clearStandIn } from "./youtubeStandIn";
import { clearExactSongVersions as clearVersions } from "./exactSongVersion";

const VIDEO_URL = "https://rr1.googlevideo.com/videoplayback?itag=251";
const EXPIRES = "2030-01-01T00:00:00.000Z";
const BLINDING = "Blinding Lights";
const WEEKND = "The Weeknd";
const UNAVAILABLE = "Track Unavailable";
const LOGIN_ERROR = new Error("LOGIN_REQUIRED");
const MUSIC_VIDEO = { audioVariant: "music-video" } as const;
const PREMIUM_ONLY = { audioVariant: "premium-only" } as const;

const VIDEO_STREAM = {
  bitrate: 135_000,
  itag: 251,
  expiresAt: EXPIRES,
  mimeType: "audio/webm",
  codec: "opus" as const,
  url: VIDEO_URL,
};

const track = (
  id: string,
  title = BLINDING,
  artists = WEEKND,
  durationMs = 200_000,
): Song => ({ id, title, artists, durationMs, coverUrl: "", playCount: 0 });

const makeHit = (
  id: string,
  title: string,
  artist: string,
  durationMs: number,
): SearchHit => {
  const owner = `UC_${artist}`;
  return {
    durationMs,
    artists: [{ name: artist, id: owner }],
    title,
    id,
    type: "track",
  };
};

const D_YOUTUBE = "resolvePlaybackStream for youtube ids";
const D_UNKNOWN = "resolvePlaybackStream for ids of unknown sources";
const D_ALBUM = "resolvePlaybackStream for album rows that are not the song";
const T_DIRECT = "plays youtube tracks straight from googlevideo";
const T_CANNOT =
  "falls through to Track Unavailable when youtube cannot play the track";
const T_MATCH = "plays the matching youtube track";
const T_NO_RUNG = "fails with Track Unavailable when no rung matches";
const T_EXACT = "plays the exact song version instead of the music video";
const T_ALBUM_ROW = "keeps the album row when nothing matches exactly";
const T_NEVER = "never searches for tracks that are already the song";

afterEach(() => {
  vi.restoreAllMocks();
  stub.searchRaw.mockReset();
  stub.resolveSoundCloudStream.mockReset();
  stub.resolveDirectAudioStream.mockReset();
  clearStandIn();
});

describe(D_YOUTUBE, () => {
  it(T_DIRECT, async () => {
    stub.resolveDirectAudioStream.mockResolvedValue(VIDEO_STREAM);

    const out = await resolveStream(track("dQw4w9WgXcQ"));

    expect(out).toMatchObject({
      url: VIDEO_STREAM.url,
      expiresAtMs: Date.parse(VIDEO_STREAM.expiresAt),
    });
    expect(stub.resolveSoundCloudStream).not.toHaveBeenCalled();
  });

  it(T_CANNOT, async () => {
    stub.resolveDirectAudioStream.mockRejectedValue(LOGIN_ERROR);

    await expect(resolveStream(track("dQw4w9WgXcQ"))).rejects.toThrow(
      UNAVAILABLE,
    );
  });
});

describe(D_UNKNOWN, () => {
  it(T_MATCH, async () => {
    stub.searchRaw.mockResolvedValue([
      makeHit("4NRXx6U8ABQ", BLINDING, WEEKND, 200_040),
    ]);
    stub.resolveDirectAudioStream.mockResolvedValue(VIDEO_STREAM);

    const out = await resolveStream(track("local-file-1"));

    expect(stub.resolveDirectAudioStream).toHaveBeenCalledWith("4NRXx6U8ABQ", {
      signal: undefined,
    });
    expect(out).toMatchObject({ url: VIDEO_STREAM.url });
  });

  it(T_NO_RUNG, async () => {
    stub.searchRaw.mockResolvedValue([]);

    await expect(resolveStream(track("local-file-2"))).rejects.toThrow(
      UNAVAILABLE,
    );
  });
});

describe(D_ALBUM, () => {
  afterEach(() => clearVersions());

  it(T_EXACT, async () => {
    stub.searchRaw.mockResolvedValue([
      makeHit("Fb3j_yuFh1s", BLINDING, WEEKND, 200_000),
    ]);
    stub.resolveDirectAudioStream.mockResolvedValue(VIDEO_STREAM);

    await resolveStream({ ...track("NLZRYQMLDW4"), ...MUSIC_VIDEO });

    expect(stub.resolveDirectAudioStream).toHaveBeenCalledWith("Fb3j_yuFh1s", {
      signal: undefined,
    });
  });

  it(T_ALBUM_ROW, async () => {
    stub.searchRaw.mockResolvedValue([
      makeHit("Fb3j_yuFh1s", "Blinding Lights (Remix)", WEEKND, 200_000),
    ]);
    stub.resolveDirectAudioStream.mockResolvedValue(VIDEO_STREAM);

    await resolveStream({ ...track("jvDZEoEdjzo"), ...PREMIUM_ONLY });

    expect(stub.resolveDirectAudioStream).toHaveBeenCalledWith("jvDZEoEdjzo", {
      signal: undefined,
    });
  });

  it(T_NEVER, async () => {
    stub.resolveDirectAudioStream.mockResolvedValue(VIDEO_STREAM);

    await resolveStream(track("dQw4w9WgXcQ"));

    expect(stub.searchRaw).not.toHaveBeenCalled();
  });
});
