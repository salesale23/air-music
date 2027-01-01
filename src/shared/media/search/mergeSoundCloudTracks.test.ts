import { describe, expect, it } from "vitest";
import type { SearchResult } from "@/shared/contracts";
import type { SoundCloudSearchHit } from "@/shared/media/soundcloud";
import { mergeSoundCloudTracks } from "./mergeSoundCloudTracks";

type TrackResult = Extract<SearchResult, { type: "track" }>;

function yt(
  id: string,
  title: string,
  artist: string,
  durationMs: number,
): TrackResult {
  return {
    type: "track",
    id,
    title,
    artists: [{ id: `${id}-artist`, name: artist }],
    durationMs,
  };
}

function sc(
  id: string,
  title: string,
  uploader: string,
  durationMs: number,
  extra: Partial<SoundCloudSearchHit> = {},
): SoundCloudSearchHit {
  return {
    track: yt(id, title, uploader, durationMs),
    uploader,
    plays: 0,
    ...extra,
  };
}

function order(
  query: string,
  primary: SearchResult[],
  extra: SoundCloudSearchHit[],
) {
  return mergeSoundCloudTracks(query, primary, extra).map((item) => item.id);
}

describe("mergeSoundCloudTracks", () => {
  it("hides a soundcloud upload that youtube already has", () => {
    const primary = [
      yt("yt1", "Delilah (pull me out of this)", "Fred again..", 253_000),
    ];
    const extra = [
      sc("sc:1", "Delilah (pull me out of this)", "Fred again..", 253_400),
    ];
    expect(order("fred again delilah", primary, extra)).toEqual(["yt1"]);
  });

  it("hides the soundcloud original when youtube only has an artistless reupload", () => {
    const primary = [yt("yt1", "Midnight Glass", "Music Archive", 201_000)];
    const extra = [sc("sc:1", "Midnight Glass", "nuvole", 201_800)];
    expect(order("midnight glass", primary, extra)).toEqual(["yt1"]);
  });

  it("matches a youtube reupload that names the artist in the title", () => {
    const primary = [
      yt(
        "yt1",
        "nuvole - Midnight Glass [FREE DL]",
        "Reupload Channel",
        207_000,
      ),
    ];
    const extra = [sc("sc:1", "Midnight Glass", "nuvole", 201_000)];
    expect(order("midnight glass", primary, extra)).toEqual(["yt1"]);
  });

  it("keeps soundcloud versions youtube does not have", () => {
    const primary = [
      yt("yt1", "Delilah (pull me out of this)", "Fred again..", 253_000),
    ];
    const extra = [
      sc("sc:2", "Fred again.. - Delilah (Rimon Bootleg)", "Rimon", 290_000),
    ];
    expect(order("fred again delilah", primary, extra)).toEqual([
      "yt1",
      "sc:2",
    ]);
  });

  it("keeps a same-title song by another artist with a different length", () => {
    const primary = [yt("yt1", "Midnight Glass", "Aurora Lane", 180_000)];
    const extra = [sc("sc:1", "Midnight Glass", "nuvole", 201_000)];
    expect(order("midnight glass", primary, extra)).toContain("sc:1");
  });

  it("collapses soundcloud reuploads of a track missing on youtube", () => {
    const extra = [
      sc("sc:1", "Night Drive", "kaiwa", 180_000),
      sc("sc:2", "kaiwa - Night Drive (free dl)", "reposts daily", 180_500),
    ];
    expect(order("kaiwa night drive", [], extra)).toEqual(["sc:1"]);
  });

  it("puts an exact soundcloud hit above loosely related youtube results", () => {
    const primary = [
      yt("yt1", "Night Drive", "kaiwa", 180_000),
      yt("yt2", "Late Night Drive Mix 2024", "Chill Radio", 3_600_000),
    ];
    const extra = [
      sc("sc:9", "Night Drive (Gesaffelstein Remix)", "kaiwa", 240_000),
    ];
    expect(order("kaiwa night drive", primary, extra)).toEqual([
      "yt1",
      "sc:9",
      "yt2",
    ]);
  });

  it("drops soundcloud hits unrelated to the query", () => {
    const extra = [sc("sc:3", "Something Else Entirely", "dj nobody", 200_000)];
    expect(order("kaiwa night drive", [], extra)).toEqual([]);
  });

  it("keeps non-track results in place for mixed search", () => {
    const primary: SearchResult[] = [
      { type: "artist", id: "artist1", name: "kaiwa" },
      yt("yt1", "Night Drive", "kaiwa", 180_000),
      { type: "album", id: "album1", title: "Drives", artists: [] },
    ];
    const extra = [
      sc("sc:9", "Night Drive (Gesaffelstein Remix)", "kaiwa", 240_000),
    ];
    expect(order("kaiwa night drive", primary, extra)).toEqual([
      "artist1",
      "yt1",
      "sc:9",
      "album1",
    ]);
  });

  it("prefers the artist's own upload over a reupload soundcloud ranks first", () => {
    const extra = [
      sc("sc:2408742810", "zombiqe — bye, bay!<3", "leanoman", 93_704, {
        publisherArtist: "yahisoo",
        plays: 7_533,
      }),
      sc("sc:2424339549", "bye, bay!<3", "zombiqe #delsagate", 99_786, {
        publisherArtist: "zombiqe #delsagate",
        plays: 35_109,
      }),
      sc("sc:2409425388", "bye, bay!3", "xxx", 93_762, {
        publisherArtist: "zombiqe #delsagate",
        plays: 1_560,
      }),
    ];
    expect(order("bye bay", [], extra)[0]).toBe("sc:2424339549");
  });

  it("ranks official catalog tracks ahead of matching soundcloud uploads", () => {
    const primary = [
      yt("yt1", "Enjoy the Silence", "Depeche Mode", 256_000),
      yt("yt2", "Enjoy the Silence", "Depeche Mode", 373_000),
      yt("yt3", "Enjoy the Silence", "Swift", 720_000),
      yt("yt4", "Enjoy The Silence", "Tulia", 267_000),
    ];
    const extra = [
      sc("sc:1", "enjoy the silence", "fiestaparrot", 60_000, {
        plays: 50_000,
      }),
      sc("sc:2", "enjoy the silence", "muxisium", 38_000, { plays: 25_000 }),
    ];
    const ranked = order("enjoy the silence", primary, extra);
    expect(ranked[0]).toBe("yt1");
    expect(ranked.slice(0, 4)).toContain("sc:1");
  });

  it("still ranks a soundcloud track first when the query names its uploader", () => {
    const primary = [yt("yt1", "Enjoy the Silence", "Depeche Mode", 256_000)];
    const extra = [
      sc("sc:1", "enjoy the silence", "fiestaparrot", 60_000, {
        plays: 50_000,
      }),
    ];
    expect(order("enjoy the silence fiestaparrot", primary, extra)).toEqual([
      "sc:1",
      "yt1",
    ]);
  });
});
