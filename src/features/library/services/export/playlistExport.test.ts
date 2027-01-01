import { describe, expect, it } from "vitest";
import {
  buildRawTrackId,
  CorruptedAirFileError,
  dedupeName,
  deriveSource,
  encryptAirText,
  numberedFileName,
  parseAirPlaylist,
  parseAnyAirPlaylist,
  parseTrackIdForSource,
  sanitizeFileSegment,
  serializeAirPlaylist,
  UnsupportedAirVersionError,
} from "./playlistExport";
import type { Track } from "@/shared/types";

const makeTrack = (overrides: Partial<Track>): Track => ({
  id: "dQw4w9WgXcQ",
  title: "Untitled",
  artists: "Artist",
  coverUrl: "",
  durationMs: 0,
  playCount: 0,
  ...overrides,
});

const sony = () => makeTrack({ id: "dQw4w9WgXcQ" });
const soundCloudTrack = (id = "sc:123") => makeTrack({ id });
const spotifyTrack = () => makeTrack({ id: "spotify:abc" });
const localTrack = () => makeTrack({ id: "local:0123456789abcdef0123" });

describe("deriveSource", () => {
  it("youtube bare id", () => {
    expect(deriveSource(sony())).toBe("youtube");
  });
  it("soundcloud sc: id", () => {
    expect(deriveSource(soundCloudTrack())).toBe("soundcloud");
  });
  it("spotify id", () => {
    expect(deriveSource(spotifyTrack())).toBe("spotify");
  });
  it("local id", () => {
    expect(deriveSource(localTrack())).toBe("local");
  });
});

describe("parseTrackIdForSource / buildRawTrackId", () => {
  it("strips sc: for export and restores on import", () => {
    const scTrack = makeTrack({ id: "sc:42" });
    expect(parseTrackIdForSource("soundcloud", scTrack)).toBe("42");
    expect(buildRawTrackId("soundcloud", "42")).toBe("sc:42");
  });
  it("youtube keeps bare id", () => {
    const video = makeTrack({ id: "dQw4w9WgXcQ" });
    expect(parseTrackIdForSource("youtube", video)).toBe("dQw4w9WgXcQ");
    expect(buildRawTrackId("youtube", "dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });
});

describe("serialize/parse round-trip", () => {
  it("preserves title, source, id, title, artist incl. RO/JP chars", () => {
    const sourceTracks = [
      makeTrack({
        id: "dQw4w9WgXcQ",
        title: "Melodie \u00een Bucure\u0219ti",
        artists: "\u0218tefan cel Mare",
      }),
      makeTrack({
        id: "sc:99",
        title: "\u3088\u3046\u3053\u305d",
        artists: "\u65e5\u672c\u8a9e",
      }),
    ];
    const serialized = serializeAirPlaylist("Mix \u00e9t\u00e9", sourceTracks);
    expect(serialized.startsWith("AIR_PLAYLIST_V1")).toBe(true);

    const parsed = parseAirPlaylist(serialized);
    expect(parsed.title).toBe("Mix \u00e9t\u00e9");
    expect(parsed.tracks).toHaveLength(2);
    expect(parsed.tracks[0]!.id).toBe("dQw4w9WgXcQ");
    expect(parsed.tracks[0]!.title).toBe("Melodie \u00een Bucure\u0219ti");
    expect(parsed.tracks[1]!.id).toBe("sc:99");
    expect(parsed.tracks[1]!.artists).toContain("\u65e5");
  });

  it("skips malformed lines and counts them", () => {
    const malformed =
      "AIR_PLAYLIST_V1\ntitle\tX\ntrack\tyoutube\tbad\n\ntrack\tyoutube\tdQw4w9WgXcQ\tSong\tArtist\n";
    const parsed = parseAirPlaylist(malformed);
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.skippedCount).toBe(1);
  });

  it("throws on non-Air text", () => {
    expect(() => parseAirPlaylist("hello world")).toThrow();
  });

  it("handles tabs/newlines inside titles via escaping", () => {
    const sourceTracks = [
      makeTrack({ title: "A\tB\nC", artists: "D\\E" }),
    ];
    const parsed = parseAirPlaylist(
      serializeAirPlaylist("T", sourceTracks),
    );
    expect(parsed.tracks[0]!.title).toBe("A\tB\nC");
    expect(parsed.tracks[0]!.artists).toBe("D\\E");
  });

  it("contains no account fields", () => {
    const serialized = serializeAirPlaylist("P", [makeTrack({})]);
    expect(serialized).not.toMatch(/user|account|owner|token|email/i);
  });
});

const sampleTracks = () => [
  makeTrack({
    id: "dQw4w9WgXcQ",
    title: "Melodie \u00een Bucure\u0219ti",
    artists: "Artist",
  }),
  makeTrack({
    id: "sc:99",
    title: "\u3088\u3046\u3053\u305d",
    artists: "\u65e5\u672c\u8a9e",
  }),
];

const flipFirstCipherCharacter = (encrypted: string) => {
  const lines = encrypted.trim().split("\n");
  const current = lines[3];
  lines[3] = (current[0] === "A" ? "B" : "A") + current.slice(1);
  return lines.join("\n");
};

describe("encrypted .air round-trip", () => {
  it("encrypts to unreadable text that decrypts back to the same playlist", async () => {
    const encrypted = await encryptAirText(
      serializeAirPlaylist("Mix", sampleTracks()),
    );
    expect(encrypted.split("\n")[0]).toBe("AIR_PLAYLIST_ENC_V1");
    expect(encrypted).not.toContain("Bucure");
    expect(encrypted).not.toContain("dQw4w9WgXcQ");

    const parsed = await parseAnyAirPlaylist(encrypted);
    expect(parsed.title).toBe("Mix");
    expect(parsed.tracks.map((entry) => entry.id)).toEqual([
      "dQw4w9WgXcQ",
      "sc:99",
    ]);
    expect(parsed.tracks[0]!.title).toContain("Bucure");
  });

  it("rejects a tampered .air instead of returning a broken playlist", async () => {
    const encrypted = await encryptAirText(
      serializeAirPlaylist("Mix", sampleTracks()),
    );
    const tampered = flipFirstCipherCharacter(encrypted);
    await expect(parseAnyAirPlaylist(tampered)).rejects.toBeInstanceOf(
      CorruptedAirFileError,
    );
  });

  it("rejects truncated/garbage bodies", async () => {
    await expect(
      parseAnyAirPlaylist("AIR_PLAYLIST_ENC_V1\n1\nonly"),
    ).rejects.toBeInstanceOf(CorruptedAirFileError);
    await expect(
      parseAnyAirPlaylist("AIR_PLAYLIST_ENC_V1\n1\n@@@\n@@@"),
    ).rejects.toBeInstanceOf(CorruptedAirFileError);
  });

  it("rejects a future format version with the unsupported error", async () => {
    const encrypted = await encryptAirText(
      serializeAirPlaylist("Mix", sampleTracks()),
    );
    const future = encrypted.replace("\n1\n", "\n99\n");
    await expect(parseAnyAirPlaylist(future)).rejects.toBeInstanceOf(
      UnsupportedAirVersionError,
    );
  });

  it("still imports legacy plain .txt exports", async () => {
    const plain = serializeAirPlaylist("Old", sampleTracks());
    const parsed = await parseAnyAirPlaylist(plain);
    expect(parsed.title).toBe("Old");
    expect(parsed.tracks).toHaveLength(2);
  });
});

describe("sanitize + numbering + dedupe", () => {
  it("strips Windows-illegal chars, keeps RO/JP", () => {
    expect(sanitizeFileSegment(`A/B: C*D? "E" <F> |G|`)).not.toMatch(/[<>:"/\\|?*]/);
    expect(sanitizeFileSegment("\u00een curs \u65e5\u672c")).toContain("\u00ee");
  });
  it("numbered file name pads and includes artist", () => {
    expect(numberedFileName(1, 12, "Song", "Singer", "mp3")).toBe("01 - Song - Singer.mp3");
    expect(numberedFileName(3, 5, "Song", "Singer", "ogg")).toBe("03 - Song - Singer.ogg");
  });
  it("dedupes duplicate names case-insensitively", () => {
    const used = new Set<string>();
    expect(dedupeName("01 - A - B.mp3", used)).toBe("01 - A - B.mp3");
    expect(dedupeName("01 - a - b.mp3", used)).toBe("01 - a - b (2).mp3");
    expect(dedupeName("01 - A - B.mp3", used)).toBe("01 - A - B (3).mp3");
  });
});
