import { describe, expect, it } from "vitest";
import { mapInnertubeArtistDetails } from "../src/mappers/artist";
import {
  mapInnertubeAlbumDetails,
  mapInnertubeBrowseTracks,
} from "../src/mappers/collection";
import { getQueueItems, mapInnertubeRadioTrack } from "../src/mappers/queue";
import { mapSearchResponse } from "../src/mappers/search";
import { parsePlayCount } from "../src/mappers/plays";
import { asArray, asRecord } from "@air/shared/json";
import { fixture } from "./fixture";

const tracksOnly = (items: { type: string; plays?: number }[]) =>
  items.filter((item) => item.type === "track");

describe("play counts", () => {
  it("reads the counts youtube music writes", () => {
    const counted: Array<[string, number]> = [
      ["1.6B plays", 1_600_000_000],
      ["884M views", 884_000_000],
      ["735K views", 735_000],
      ["1,234 plays", 1234],
      ["1 play", 1],
      ["3.7 billion plays", 3_700_000_000],
      ["54 million plays", 54_000_000],
    ];
    for (const [text, expected] of counted) {
      expect(parsePlayCount(text)).toBe(expected);
    }
    for (const text of [
      "The Weeknd",
      "2020",
      "3:20",
      "1.2M monthly audience",
      "Song",
    ]) {
      expect(parsePlayCount(text)).toBeUndefined();
    }
  });

  it("puts the plays on an artist's top songs and on the full songs list", () => {
    const WEEKND = "UClYV6hHlupm_S_ObS1W-DYw";
    const artist = mapInnertubeArtistDetails(WEEKND, fixture("artist"));
    const top = artist?.tracks.slice(0, 3).map((track) => track.plays);
    expect(top).toEqual([1_600_000_000, 3_400_000_000, 4_100_000_000]);

    const songs = mapInnertubeBrowseTracks(fixture("artist-songs"), [
      { id: WEEKND, name: "The Weeknd" },
    ]);
    expect(songs[0]?.plays).toBe(1_600_000_000);
    expect(songs.every((track) => typeof track.plays === "number")).toBe(true);
    // the count is never taken for an artist or an album
    const leaked = songs.filter((track) =>
      track.artists.some((artist) => /plays|views/.test(artist.name)),
    );
    expect(leaked).toHaveLength(0);
  });

  it("puts the plays on album rows", () => {
    const album = mapInnertubeAlbumDetails(
      "MPREb_TH6Wut5eTMQ",
      fixture("album"),
    );
    expect(album?.tracks.slice(0, 2).map((track) => track.plays)).toEqual([
      54_000_000, 79_000_000,
    ]);
  });

  it("puts plays on song results and views on video results", () => {
    const songs = tracksOnly(mapSearchResponse(fixture("search-songs")));
    expect(songs.slice(0, 2).map((track) => track.plays)).toEqual([
      3_700_000_000, 124_000_000,
    ]);
    const videos = tracksOnly(mapSearchResponse(fixture("search-videos")));
    expect(videos.slice(0, 3).map((video) => video.plays)).toEqual([
      1_000_000_000, 735_000, 884_000_000,
    ]);
  });

  it("puts the views a queue row shows on radio tracks", () => {
    const rows = asArray(asRecord(fixture("get-queue"))?.queueDatas).map(
      (data) => asRecord(data)?.content,
    );
    expect(rows.map((row) => mapInnertubeRadioTrack(row)?.plays)).toEqual([
      1_000_000_000, 2_200_000_000, 884_000_000,
    ]);
    const next = getQueueItems(fixture("next")).map(mapInnertubeRadioTrack);
    expect(next[0]?.plays).toBe(1_000_000_000);
  });
});
