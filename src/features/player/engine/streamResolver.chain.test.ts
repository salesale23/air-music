import { afterEach, expect, describe, vi, it } from "vitest";
import type * as contracts from "@/shared/contracts";
import type * as sharedTypes from "@/shared/types";

const mocks = vi.hoisted(() => {
  const resolveDirectAudioStream = vi.fn();
  const searchRaw = vi.fn();
  const resolveSoundCloudStream = vi.fn();
  const searchSoundCloudTracks = vi.fn();
  const fetchSpotifyTrackById = vi.fn();
  const searchSpotifyTracks = vi.fn();
  return {
    fetchSpotifyTrackById,
    resolveDirectAudioStream,
    resolveSoundCloudStream,
    searchRaw,
    searchSoundCloudTracks,
    searchSpotifyTracks,
  };
});

vi.mock("@/shared/youtube", async (loadOriginal) => {
  const original = await loadOriginal<typeof import("@/shared/youtube")>();
  const { resolveDirectAudioStream, searchRaw } = mocks;
  return { ...original, resolveDirectAudioStream, searchRaw };
});

vi.mock("@/shared/media/soundcloud", async (loadOriginal) => {
  const original =
    await loadOriginal<typeof import("@/shared/media/soundcloud")>();
  const { resolveSoundCloudStream, searchSoundCloudTracks } = mocks;
  return { ...original, resolveSoundCloudStream, searchSoundCloudTracks };
});

vi.mock("@/shared/media/spotify/spotifySearch", async (loadOriginal) => {
  const original =
    await loadOriginal<typeof import("@/shared/media/spotify/spotifySearch")>();
  const { fetchSpotifyTrackById, searchSpotifyTracks } = mocks;
  return { ...original, fetchSpotifyTrackById, searchSpotifyTracks };
});

import * as streamResolver from "./streamResolver";
import * as standIn from "./youtubeStandIn";

const {
  fetchSpotifyTrackById: fetchSpotify,
  resolveDirectAudioStream: resolveDirect,
  resolveSoundCloudStream: resolveSoundCloud,
  searchRaw: searchRawMock,
  searchSoundCloudTracks: searchSoundCloudTracksMock,
  searchSpotifyTracks: searchSpotifyTracksMock,
} = mocks;
const { resolvePlaybackStream } = streamResolver;
const { clearYoutubeStandInCache } = standIn;

const YT_STREAM_URL = "https://rr1.googlevideo.com/videoplayback?itag=251";
const YT_MIME = "audio/webm";
const YT_CODEC = "opus" as const;
const YT_EXPIRES = "2030-01-01T00:00:00.000Z";
const SC_STREAM_URL = "https://cf-media.sndcdn.com/a.mp3";
const SC_MIME = "audio/mpeg";
const SC_CODEC = "mp3";
const SPOTIFY_TRACK = "spotify:0VjIjW4GlUZAMYd2vXMi3b";
const SPOTIFY_ID = "0VjIjW4GlUZAMYd2vXMi3b";
const TITLE = "Blinding Lights";
const ARTIST = "The Weeknd";
const EMPTY = "";
const SEARCH_TYPE = "track" as const;
const WAY_OFF = "wayOffVideo";
const STANDALONE = "standalone1";
const SC_ID = "sc:55";
const YT_GOOD = "4NRXx6U8ABQ";
const UNKNOWN = "some-unknown-id";
const CLOUD_SOURCE = "soundcloud";
const UNAVAILABLE = "Track Unavailable";

const SUITE =
  "sequential chain: the track's own source first, then the other rungs as fallbacks";
const T_REJECT =
  "rejects a youtube match outside the ±2s duration tolerance and falls through";
const T_CANONICAL =
  "resolves a spotify track in full via canonical metadata when youtube has no in-tolerance match";
const T_NO_PREVIEW =
  "never fetches a preview: a spotify track with no full-length match falls through to soundcloud";
const T_ACCEPTS =
  "accepts a youtube match inside the ±2s tolerance and never reaches later rungs";
const T_THROWS = "throws Track Unavailable only after all three rungs fail";
const T_META_FIRST =
  "asks the spotify metadata rung before any raw youtube lookup for a spotify track";
const T_FALLBACK =
  "falls back to the youtube rung before soundcloud when the spotify rung cannot play";
const T_KEEPS_YT =
  "keeps YouTube Music first when a YouTube row also carries a spotify id";

const directStream = {
  bitrate: 135_000,
  codec: YT_CODEC,
  expiresAt: YT_EXPIRES,
  itag: 251,
  mimeType: YT_MIME,
  url: YT_STREAM_URL,
};

const expectedUrl = { url: directStream.url };

const cloudStream = () => ({
  bitrate: 128_000,
  codec: SC_CODEC,
  expiresAt: null,
  mimeType: SC_MIME,
  url: SC_STREAM_URL,
});

const cloudResult = {
  plays: 1,
  track: { id: SC_ID, title: TITLE },
  uploader: ARTIST,
};

const spotifyMeta = () => ({
  album: EMPTY,
  artistNames: [ARTIST],
  artists: ARTIST,
  coverUrl: EMPTY,
  durationMs: 201_000,
  spotifyId: SPOTIFY_ID,
  title: TITLE,
});

type TrackExtra = Partial<sharedTypes.Track>;

const makeTrack = (id: string, extra: TrackExtra = {}): sharedTypes.Track => {
  return {
    artists: ARTIST,
    coverUrl: EMPTY,
    durationMs: 200_000,
    id,
    playCount: 0,
    title: TITLE,
    ...extra,
  } as sharedTypes.Track;
};

const searchTrack = (
  videoId: string,
  heading: string,
  performer: string,
  length: number,
): contracts.SearchResult => ({
  artists: [{ id: `UC_${performer}`, name: performer }],
  durationMs: length,
  id: videoId,
  title: heading,
  type: SEARCH_TYPE,
});

const resetMocks = [
  resolveDirect,
  searchRawMock,
  resolveSoundCloud,
  searchSoundCloudTracksMock,
  fetchSpotify,
  searchSpotifyTracksMock,
];
const clearStandIn = clearYoutubeStandInCache;

afterEach(() => {
  vi.restoreAllMocks?.();
  for (const spy of resetMocks) spy.mockReset();
  clearStandIn();
});

describe(SUITE, () => {
  it(T_REJECT, async () => {
    searchRawMock.mockResolvedValue([
      searchTrack(WAY_OFF, TITLE, ARTIST, 260_000),
    ]);
    fetchSpotify.mockResolvedValue(null);
    searchSpotifyTracksMock.mockResolvedValue([]);
    searchSoundCloudTracksMock.mockResolvedValue([cloudResult]);
    resolveSoundCloud.mockResolvedValue(cloudStream());

    const stream = await resolvePlaybackStream(makeTrack(SPOTIFY_TRACK));

    expect(resolveDirect).not.toHaveBeenCalledWith(WAY_OFF, expect.anything());
    expect(stream).toMatchObject({ source: CLOUD_SOURCE });
  });

  it(T_CANONICAL, async () => {
    // the only YouTube candidate runs 202.5s, matching Spotify's canonical
    // 201s duration rather than the track's own 200s window
    searchRawMock.mockResolvedValue([
      searchTrack(STANDALONE, TITLE, ARTIST, 202_500),
    ]);
    fetchSpotify.mockResolvedValue(spotifyMeta());
    resolveDirect.mockResolvedValue(directStream);

    const stream = await resolvePlaybackStream(makeTrack(SPOTIFY_TRACK));

    expect(stream).toMatchObject({ standIn: true, url: directStream.url });
    const requestedId = fetchSpotify.mock.calls[0]?.[0];
    expect(requestedId).toBe(SPOTIFY_ID);
    expect(resolveDirect).toHaveBeenCalledWith(STANDALONE, expect.anything());
  });

  it(T_NO_PREVIEW, async () => {
    searchRawMock.mockResolvedValue([]);
    fetchSpotify.mockResolvedValue(spotifyMeta());
    searchSoundCloudTracksMock.mockResolvedValue([cloudResult]);
    resolveSoundCloud.mockResolvedValue(cloudStream());

    const stream = await resolvePlaybackStream(makeTrack(SPOTIFY_TRACK));

    expect(stream).toMatchObject({ source: CLOUD_SOURCE });
  });

  it(T_ACCEPTS, async () => {
    searchRawMock.mockResolvedValue([
      searchTrack(YT_GOOD, TITLE, ARTIST, 201_500),
    ]);
    resolveDirect.mockResolvedValue(directStream);

    const stream = await resolvePlaybackStream(makeTrack(UNKNOWN));

    expect(stream).toMatchObject(expectedUrl);
    expect(fetchSpotify).not.toHaveBeenCalled();
    expect(searchSpotifyTracksMock).not.toHaveBeenCalled();
    expect(resolveSoundCloud).not.toHaveBeenCalled();
  });

  it(T_THROWS, async () => {
    searchRawMock.mockResolvedValue([]);
    fetchSpotify.mockResolvedValue(null);
    searchSpotifyTracksMock.mockResolvedValue([]);
    searchSoundCloudTracksMock.mockResolvedValue([]);

    const pending = resolvePlaybackStream(makeTrack(SPOTIFY_TRACK));
    await expect(pending).rejects.toThrow(UNAVAILABLE);
  });

  it(T_META_FIRST, async () => {
    fetchSpotify.mockResolvedValue(spotifyMeta());
    searchRawMock.mockResolvedValue([
      searchTrack(STANDALONE, TITLE, ARTIST, 201_400),
    ]);
    resolveDirect.mockResolvedValue(directStream);

    const stream = await resolvePlaybackStream(makeTrack(SPOTIFY_TRACK));

    expect(stream).toMatchObject({ standIn: true, url: directStream.url });
    const requestedId = fetchSpotify.mock.calls[0]?.[0];
    expect(requestedId).toBe(SPOTIFY_ID);
    const metaOrder = fetchSpotify.mock.invocationCallOrder[0]!;
    const searchOrder = searchRawMock.mock.invocationCallOrder[0]!;
    expect(metaOrder).toBeLessThan(searchOrder);
    expect(resolveDirect).toHaveBeenCalledTimes(1);
  });

  it(T_FALLBACK, async () => {
    fetchSpotify.mockResolvedValue(null);
    searchSpotifyTracksMock.mockResolvedValue([]);
    searchRawMock.mockResolvedValue([
      searchTrack(YT_GOOD, TITLE, ARTIST, 200_400),
    ]);
    resolveDirect.mockResolvedValue(directStream);

    const stream = await resolvePlaybackStream(makeTrack(SPOTIFY_TRACK));

    expect(stream).toMatchObject(expectedUrl);
    expect(resolveDirect).toHaveBeenCalledWith(YT_GOOD, expect.anything());
    expect(resolveSoundCloud).not.toHaveBeenCalled();
    expect(searchSoundCloudTracksMock).not.toHaveBeenCalled();
  });

  it(T_KEEPS_YT, async () => {
    resolveDirect.mockResolvedValue(directStream);

    const result = await resolvePlaybackStream(
      makeTrack(YT_GOOD, { spotifyId: SPOTIFY_ID }),
    );

    expect(result).toMatchObject(expectedUrl);
    expect(resolveDirect).toHaveBeenCalledWith(YT_GOOD, expect.anything());
    expect(fetchSpotify).not.toHaveBeenCalled();
    expect(searchRawMock).not.toHaveBeenCalled();
  });
});
