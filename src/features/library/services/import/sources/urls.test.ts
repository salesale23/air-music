import { describe, expect, it } from "vitest";
import { detectImportSource, ImportUrlError } from "../detectImportSource";
import { parseAppleMusicUrl } from "./appleMusic/appleMusicUrl";
import { parseSpotifyUrl } from "./spotify/spotifyUrl";

describe("detectImportSource", () => {
  it("detects every supported provider", () => {
    const cases: Array<[string, string]> = [
      ["https://www.youtube.com/playlist?list=PL123", "youtube"],
      ["https://music.youtube.com/playlist?list=PL123", "youtube"],
      ["https://youtu.be/watch?v=123", "youtube"],
      ["https://m.soundcloud.com/user/sets/playlist", "soundcloud"],
      ["soundcloud.com/angels007kapter/likes", "soundcloud"],
      ["https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M", "spotify"],
      ["https://spotify.link/abc", "spotify"],
      ["https://www.deezer.com/playlist/123456", "deezer"],
      ["https://music.apple.com/ru/playlist/хиты/pl.123", "apple_music"],
      ["https://itunes.apple.com/us/album/id123456", "apple_music"],
    ];
    for (const [url, provider] of cases) {
      expect(detectImportSource(url)).toBe(provider);
    }
  });

  it("throws for invalid or unsupported URLs", () => {
    const bad = [
      "not-a-url",
      "ftp://music.apple.com/playlist",
      "https://unknown-music-site.com/playlist",
    ];
    for (const url of bad) {
      expect(() => detectImportSource(url)).toThrow(ImportUrlError);
    }
  });
});

describe("parseAppleMusicUrl", () => {
  it("normalizes legacy iTunes album IDs for catalog requests", () => {
    const parsed = parseAppleMusicUrl(
      "https://itunes.apple.com/us/album/example/id123456",
    );
    expect([parsed.storefront, parsed.type, parsed.id]).toEqual([
      "us",
      "album",
      "123456",
    ]);
  });

  it("parses apple music URLs correctly", () => {
    const cases: Array<[string, Record<string, string>]> = [
      [
        "https://music.apple.com/us/playlist/top-100-global/pl.d25f5d1181894928af76c85c967f8f31",
        {
          storefront: "us",
          type: "playlist",
          id: "pl.d25f5d1181894928af76c85c967f8f31",
        },
      ],
      [
        "https://music.apple.com/playlist/pl.u-76oNkDvsW02Z4l",
        { storefront: "us", type: "playlist", id: "pl.u-76oNkDvsW02Z4l" },
      ],
      [
        "https://music.apple.com/ru/album/1708303764",
        { storefront: "ru", type: "album", id: "1708303764" },
      ],
    ];
    for (const [url, expected] of cases) {
      expect(parseAppleMusicUrl(url)).toEqual(expected);
    }
  });

  it("rejects unsupported apple music paths", () => {
    expect(() =>
      parseAppleMusicUrl("https://music.apple.com/us/artist/123"),
    ).toThrow();
  });
});

describe("parseSpotifyUrl", () => {
  it("parses playlist, album, track and embed URLs", () => {
    const cases: Array<[string, Record<string, string>]> = [
      [
        "https://open.spotify.com/playlist/2Vx56uBwm84LPxHPRHWYCT?si=abc",
        { type: "playlist", id: "2Vx56uBwm84LPxHPRHWYCT" },
      ],
      [
        "https://open.spotify.com/embed/album/4m2880jivSbbyEGAKfITCa",
        { type: "album", id: "4m2880jivSbbyEGAKfITCa" },
      ],
      [
        "https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT",
        { type: "track", id: "4cOdK2wGLETKBW3PvgPWqT" },
      ],
    ];
    for (const [url, expected] of cases) {
      expect(parseSpotifyUrl(url)).toEqual(expected);
    }
  });
});
