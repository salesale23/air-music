
import { describe, it, expect } from "vitest";
import { parseSpotifySearch, spotifyHitToTrack, mergeSpotifyTracks, isSpotifyTrackId } from "./spotifySearch";

const sample = {
  tracks: {
    items: [
      {
        id: "0VjIjW4GlUZAMYd2vXMi3b",
        name: "Blinding Lights",
        duration_ms: 200040,
        preview_url: "https://p.scdn.co/mp3-preview/abc",
        artists: [{ name: "The Weeknd" }],
        album: { name: "After Hours", images: [{ url: "https://i.scdn.co/image/xyz", width: 640, height: 640 }] },
      },
      {
        id: "bad",
        name: "",
        duration_ms: 0,
        artists: [],
        album: {},
      },
    ],
  },
};

describe("spotifySearch", () => {
  it("parses hits, dropping malformed items", () => {
    const hits = parseSpotifySearch(sample);
    expect(hits).toHaveLength(1);
    expect("previewUrl" in hits[0]).toBe(false);
    expect(hits[0].coverUrl).toContain("i.scdn.co");
  });

  it("maps to a spotify: track with SP source", () => {
    const track = spotifyHitToTrack(parseSpotifySearch(sample)[0]);
    expect(track.id).toBe("spotify:0VjIjW4GlUZAMYd2vXMi3b");
    expect((track as { sources?: string[] }).sources).toEqual(["SP"]);
    expect(isSpotifyTrackId(track.id)).toBe(true);
  });

  it("merges new spotify-only tracks into results", () => {
    const merged = mergeSpotifyTracks("Blinding Lights", [{ type: "artist", id: "a1", name: "x", cover: undefined } as never], parseSpotifySearch(sample));
    expect(merged.some((i) => i.id.startsWith("spotify:"))).toBe(true);
  });

  it("prefers the spotify version over a soundcloud upload of the same recording", () => {
    const scTrack = {
      type: "track",
      id: "sc:1",
      title: "Blinding Lights",
      artists: [{ id: null, name: "The Weeknd" }],
      durationMs: 200040,
    } as never;
    const merged = mergeSpotifyTracks("Blinding Lights", [scTrack], parseSpotifySearch(sample));
    expect(merged.map((i) => i.id)).toEqual(["spotify:0VjIjW4GlUZAMYd2vXMi3b"]);
  });

  it("keeps a YouTube Music twin and attaches the SP source and id", () => {
    const ytTrack = {
      type: "track",
      id: "yt1",
      title: "Blinding Lights",
      artists: [{ id: "a1", name: "The Weeknd" }],
      durationMs: 200040,
    } as never;
    const merged = mergeSpotifyTracks("Blinding Lights", [ytTrack], parseSpotifySearch(sample));
    expect(merged.map((i) => i.id)).toEqual(["yt1"]);
    const twin = merged[0] as { sources?: string[]; spotifyId?: string };
    expect(twin.sources).toEqual(["YT", "SP"]);
    expect(twin.spotifyId).toBe("0VjIjW4GlUZAMYd2vXMi3b");
  });

  it("mixes spotify-only tracks in by relevance and drops unrelated hits", () => {
    const primary = [
      {
        type: "track",
        id: "yt2",
        title: "Completely Different Song",
        artists: [{ id: "a2", name: "Someone Else" }],
        durationMs: 180000,
      },
    ];
    const hits = [
      { spotifyId: "s1", title: "Blinding Lights", artists: "The Weeknd", artistNames: ["The Weeknd"], album: "", coverUrl: "", durationMs: 200040 },
      { spotifyId: "s2", title: "Unrelated Tune", artists: "Nobody", artistNames: ["Nobody"], album: "", coverUrl: "", durationMs: 120000 },
    ];
    const merged = mergeSpotifyTracks("blinding lights", primary as never, hits);
    expect(merged.map((i) => i.id)).toEqual(["spotify:s1", "yt2"]);
  });
});
