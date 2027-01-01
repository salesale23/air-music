import { expect, describe, it } from "vitest";
import {
  fallbackArtistsFromRuns as artistsFromRuns,
  mapInnertubeTrack as parseTrackRow,
} from "../src/mappers/track";

const dot = { text: " • " };
const DURATION_MS = 93_000;

const runOf = (value: string) => ({ text: value });

const columnOf = (runs: any[]) => ({
  musicResponsiveListItemFlexColumnRenderer: { text: { runs } },
});

const videoRun = () => ({
  text: "YOU",
  navigationEndpoint: { watchEndpoint: { videoId: "abc123" } },
});

function searchRow(...columns: any[]) {
  return {
    musicResponsiveListItemRenderer: { flexColumns: columns },
  };
}

const SUITE_FALLBACK = "fallbackArtistsFromRuns";
const SUITE_TRACK = "mapInnertubeTrack";
const T_SKIP_LABEL =
  "skips the result type label and uses the artist that follows it";
const T_SPLIT_UNLINKED = "splits several unlinked artists";
const T_KEEP_ID =
  "keeps the real id of a linked artist next to an unlinked one";
const T_PLAIN_COLUMN = "reads a plain artist column without a label";
const T_NO_LABEL = "never turns a duration or a lone label into an artist";
const T_SONG_LABEL =
  "does not show the Song label as the artist of a search row";

function linkedRun(label: string, channelId: string) {
  const musicConfig = { pageType: "MUSIC_PAGE_TYPE_ARTIST" };
  const supported = { browseEndpointContextMusicConfig: musicConfig };
  return {
    text: label,
    navigationEndpoint: {
      browseEndpoint: {
        browseId: channelId,
        browseEndpointContextSupportedConfigs: supported,
      },
    },
  };
}

describe(SUITE_FALLBACK, () => {
  it(T_SKIP_LABEL, () => {
    const songRuns = [
      runOf("Song"),
      dot,
      runOf("ROLDOZZZER"),
      dot,
      runOf("100 лет"),
      dot,
      runOf("2:43"),
    ];
    expect(artistsFromRuns(songRuns)).toEqual([
      { name: "ROLDOZZZER", id: null },
    ]);
  });

  it(T_SPLIT_UNLINKED, () => {
    const multiRuns = [
      runOf("Song"),
      dot,
      runOf("VILLIAN, madk1d & Aarne"),
      dot,
      runOf("2:07"),
    ];
    const names = artistsFromRuns(multiRuns).map((entry) => entry.name);
    expect(names).toEqual(["VILLIAN", "madk1d", "Aarne"]);
  });

  it(T_KEEP_ID, () => {
    const mixedRuns = [
      runOf("Song"),
      dot,
      linkedRun("VILLIAN", "UC123"),
      runOf(" & "),
      runOf("Aarne"),
      dot,
      runOf("2:07"),
    ];
    expect(artistsFromRuns(mixedRuns)).toEqual([
      { name: "VILLIAN", id: "UC123" },
      { name: "Aarne", id: null },
    ]);
  });

  it(T_PLAIN_COLUMN, () => {
    expect(artistsFromRuns([runOf("2hollis")])).toEqual([
      { name: "2hollis", id: null },
    ]);
  });

  it(T_NO_LABEL, () => {
    const loneLabel = artistsFromRuns([runOf("Song"), dot, runOf("2:43")])[0]!;
    expect(loneLabel.name).toBe("Unknown Artist");
  });
});

describe(SUITE_TRACK, () => {
  it(T_SONG_LABEL, () => {
    const row = searchRow(
      columnOf([videoRun()]),
      columnOf([runOf("Song"), dot, runOf("ROLDOZZZER"), dot, runOf("1:33")]),
    );
    const track = parseTrackRow(row);
    expect(track?.artists).toEqual([{ name: "ROLDOZZZER", id: null }]);
    expect(track?.durationMs).toBe(DURATION_MS);
  });
});
