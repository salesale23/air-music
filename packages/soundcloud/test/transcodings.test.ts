import { describe, expect, it } from "vitest";
import {
  parseSoundCloudTrack,
  toSoundCloudTrackId,
  type SoundCloudTrackInfo,
} from "../src/track";
import {
  playableTranscodings,
  SoundCloudUnavailableError,
  transcodingFormat,
} from "../src/transcodings";

function format(
  preset: string,
  protocol: string,
  mime: string,
  snipped = false,
) {
  return {
    url: `https://api-v2.soundcloud.com/media/${preset}/${protocol}`,
    preset,
    snipped,
    format: { protocol, mime_type: mime },
  };
}

function track(overrides: Record<string, unknown> = {}): SoundCloudTrackInfo {
  const parsed = parseSoundCloudTrack({
    id: 1,
    policy: "ALLOW",
    duration: 173_000,
    full_duration: 173_000,
    media: {
      transcodings: [
        format("abr_sq", "hls", "audio/mpegurl"),
        format("aac_160k", "hls", 'audio/mp4; codecs="mp4a.40.2"'),
        format("opus_0_0", "hls", 'audio/ogg; codecs="opus"'),
        format("mp3_1_0", "hls", "audio/mpeg"),
        format("mp3_0_0", "ctr-encrypted-hls", "audio/mpeg"),
        format("mp3_1_0", "progressive", "audio/mpeg"),
      ],
    },
    ...overrides,
  });
  if (!parsed) throw new Error("fixture did not parse");
  return parsed;
}

function reason(run: () => unknown): string | undefined {
  try {
    run();
    return undefined;
  } catch (error) {
    return error instanceof SoundCloudUnavailableError
      ? error.reason
      : String(error);
  }
}

const whyNot = (value: SoundCloudTrackInfo) =>
  reason(() => playableTranscodings(value));

describe("playableTranscodings", () => {
  it("prefers progressive mp3, then mpeg hls, then other hls, and skips playlists and encrypted streams", () => {
    const order = playableTranscodings(track()).map(
      (item) => `${item.preset}/${item.protocol}`,
    );
    expect(order).toEqual([
      "mp3_1_0/progressive",
      "mp3_1_0/hls",
      "aac_160k/hls",
      "opus_0_0/hls",
    ]);
  });

  it("treats blocked tracks as unavailable", () => {
    expect(whyNot(track({ policy: "BLOCK" }))).toBe("blocked");
  });

  it("treats SNIP previews as unavailable instead of playing 30 seconds", () => {
    expect(whyNot(track({ policy: "SNIP" }))).toBe("preview_only");
  });

  it("treats snipped transcodings and preview durations as unavailable", () => {
    const snippedOnly = {
      transcodings: [format("mp3_1_0", "progressive", "audio/mpeg", true)],
    };
    const cases = [
      track({ media: snippedOnly }),
      track({ duration: 30_000, full_duration: 200_000 }),
    ];
    for (const value of cases) expect(whyNot(value)).toBe("preview_only");
  });

  it("drops individual snipped transcodings and reports when nothing playable is left", () => {
    const media = {
      transcodings: [
        format("abr_sq", "hls", "audio/mpegurl"),
        format("mp3_1_0", "hls", "audio/mpeg", true),
      ],
    };
    expect(whyNot(track({ media }))).toBe("no_playable_transcoding");
    expect(whyNot(track({ streamable: false }))).toBe("not_streamable");
  });
});

describe("soundcloud track helpers", () => {
  it("maps transcodings to codec, mime type and bitrate", () => {
    const [progressive, , aac, opus] = playableTranscodings(track());
    const formats: Array<[unknown, Record<string, unknown>]> = [
      [progressive, { codec: "mp3", mimeType: "audio/mpeg", bitrate: 128_000 }],
      [aac, { codec: "aac", mimeType: "audio/mp4", bitrate: 160_000 }],
    ];
    for (const [item, expected] of formats) {
      expect(transcodingFormat(item as never)).toEqual(expected);
    }
    expect(transcodingFormat(opus).codec).toBe("opus");
  });

  it("recognises every soundcloud track id shape", () => {
    const cases: Array<[string, string | null]> = [
      ["sc:1099045843", "1099045843"],
      ["soundcloud:tracks:12", "12"],
      ["2018898144", "2018898144"],
      ["dQw4w9WgXcQ", null],
      ["sc_user_5", null],
    ];
    for (const [input, expected] of cases) {
      expect(toSoundCloudTrackId(input)).toBe(expected);
    }
  });
});
