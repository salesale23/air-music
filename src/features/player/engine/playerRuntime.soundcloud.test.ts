import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import type { Track as Song } from "@/shared/types";

const upstream = vi.hoisted(() => ({ resolveSoundCloudStream: vi.fn() }));

vi.mock("@/shared/media/soundcloud", async (load) => {
  const original = await load<typeof import("@/shared/media/soundcloud")>();
  return {
    ...original,
    resolveSoundCloudStream: upstream.resolveSoundCloudStream,
  };
});

import { airDb as db } from "@/shared/storage";
import { playerRuntime as runtime } from "./playerRuntime";

const TITLE = "Love Potions";
const ARTIST = "Artist";
const BUFFER_URL = "blob:soundcloud-buffer";
const SIGNED_URL = "https://cf-media.sndcdn.com/a.mp3?Expires=1893456600";
const SIGNED_EXPIRY = "2030-01-01T00:10:00.000Z";
const START_TIME = "2030-01-01T00:00:00.000Z";
const NEAR_EXPIRY = "2030-01-01T00:09:50.000Z";
const MPEG = "audio/mpeg";
const MP4 = "audio/mp4";
const BLOB_ONE = "blob:first";
const BLOB_TWO = "blob:second";

const scTrack = (id: string): Song => ({
  id,
  title: TITLE,
  artists: ARTIST,
  durationMs: 173_000,
  coverUrl: "",
  playCount: 0,
});

const bufferedSong = (bytes: number[]) => {
  const blob = new Blob([new Uint8Array(bytes)], { type: MP4 });
  const size = bytes.length;
  return {
    blob,
    mimeType: MP4,
    codec: "aac",
    bitrate: 160_000,
    expiresAt: null,
    contentLength: size,
  };
};

const watchFetch = () => vi.spyOn(globalThis, "fetch");
const mediaProto = () => HTMLMediaElement.prototype;

const SUITE = "PlayerRuntime with soundcloud streams";
const T_BUFFERED_PLAY =
  "plays a buffered hls blob through an object url and caches it without downloading again";
const T_PRELOAD =
  "preloads a buffered soundcloud stream straight into the audio cache";
const T_EXPIRED =
  "treats an expired signed progressive url as needing a fresh resolve";
const T_KEEP_SOURCE =
  "keeps the previous source attached while the next track resolves (system media session survives skips)";

function stubUrlApi() {
  if (!URL.createObjectURL) {
    URL.createObjectURL = () => "";
  }
  if (!URL.revokeObjectURL) {
    URL.revokeObjectURL = () => undefined;
  }
  vi.spyOn(URL, "createObjectURL").mockReturnValue(BUFFER_URL);
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
  vi.spyOn(mediaProto(), "play").mockResolvedValue();
}

beforeEach(() => {
  stubUrlApi();
});

afterEach(() => {
  vi.restoreAllMocks();
  upstream.resolveSoundCloudStream.mockReset();
});

describe(SUITE, () => {
  it(T_BUFFERED_PLAY, async () => {
    upstream.resolveSoundCloudStream.mockResolvedValue(bufferedSong([1, 2, 3]));
    const fetchWatch = watchFetch();
    const track = scTrack("sc:101");

    await runtime!.loadAndPlay(track);

    const createUrl = vi.mocked(URL.createObjectURL);
    expect(createUrl).toHaveBeenCalledWith(expect.any(Blob));
    expect(runtime!.hasLoadedSourceFor(track.id)).toBe(true);
    await vi.waitFor(async () =>
      expect((await db.getAudio(track.id))?.byteSize).toBe(3),
    );
    expect(fetchWatch).not.toHaveBeenCalled();
  });

  it(T_PRELOAD, async () => {
    upstream.resolveSoundCloudStream.mockResolvedValue(bufferedSong([4, 5]));
    const fetchWatch = watchFetch();

    await runtime!.preloadTrack(scTrack("sc:102"));

    expect((await db.getAudio("sc:102"))?.byteSize).toBe(2);
    expect(fetchWatch).not.toHaveBeenCalled();
  });

  it(T_EXPIRED, async () => {
    const clock = vi.useFakeTimers({ toFake: ["Date"] });
    clock.setSystemTime(new Date(START_TIME));
    upstream.resolveSoundCloudStream.mockResolvedValue({
      url: SIGNED_URL,
      mimeType: MPEG,
      codec: "mp3",
      bitrate: 128_000,
      expiresAt: SIGNED_EXPIRY,
    });
    const body = new Uint8Array([7]);
    watchFetch().mockResolvedValue(
      new Response(body, {
        headers: { "content-type": MPEG },
      }),
    );
    const track = scTrack("sc:103");

    await runtime!.loadAndPlay(track);
    expect(runtime!.hasLoadedSourceFor(track.id)).toBe(true);

    clock.setSystemTime(new Date(NEAR_EXPIRY));
    expect(runtime!.hasLoadedSourceFor(track.id)).toBe(false);
    vi.useRealTimers();
  });

  it(
    T_KEEP_SOURCE,
    async () => {
      const createUrl = vi.mocked(URL.createObjectURL);
      createUrl.mockReturnValueOnce(BLOB_ONE).mockReturnValueOnce(BLOB_TWO);
      const removeAttr = vi.spyOn(mediaProto(), "removeAttribute");
      upstream.resolveSoundCloudStream.mockResolvedValueOnce(bufferedSong([1]));
      await runtime!.loadAndPlay(scTrack("sc:201"));
      removeAttr.mockClear();

      let finish!: (value: unknown) => void;
      upstream.resolveSoundCloudStream.mockReturnValueOnce(
        new Promise((done) => (finish = done)),
      );
      const pending = runtime!.loadAndPlay(scTrack("sc:202"));
      await new Promise((done) => setTimeout(done, 0));

      const el = (runtime as any).audio as HTMLAudioElement;
      // mid-skip: the element is never emptied, and the old source does not count as the new track
      expect(removeAttr).not.toHaveBeenCalledWith("src");
      expect(el.getAttribute("src")).toBe(BLOB_ONE);
      expect(runtime!.hasLoadedSourceFor("sc:202")).toBe(false);

      finish(bufferedSong([2]));
      await pending;
      expect(el.getAttribute("src")).toBe(BLOB_TWO);
      expect(runtime!.hasLoadedSourceFor("sc:202")).toBe(true);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(BLOB_ONE);
      // each of the two loads waits briefly for canplay, which jsdom never fires
    },
    20_000,
  );
});
