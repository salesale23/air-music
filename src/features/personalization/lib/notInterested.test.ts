import { describe, expect, it } from "vitest";
import type { NotInterestedEntry } from "./accountData";
import {
  applyNotInterested,
  filterNotInterested,
  isNotInterested,
  isNotInterestedArtist,
  isNotInterestedTrack,
} from "./notInterested";

const entry = (over: Partial<NotInterestedEntry> = {}): NotInterestedEntry => ({
  id: "yt:abc",
  title: "Bad Song",
  artist: "Bad Artist",
  at: 1,
  ...over,
});

const tracks = [
  { id: "1", title: "Bad Song", artists: "Bad Artist" },
  { id: "2", title: "Other", artists: "Bad Artist & Friend" },
  { id: "3", title: "Good Song", artists: "Nice Artist", genre: "synthpop", tags: ["80s"] },
  { id: "4", title: "Another", artists: "Nice Artist", genre: "jazz" },
];

describe("Not Interested", () => {
  it("matches the marked song and the marked artist", () => {
    const entries = [entry()];
    expect(isNotInterestedTrack(tracks[0], entries)).toBe(true);
    expect(isNotInterestedArtist(tracks[1], entries)).toBe(true);
    expect(isNotInterested(tracks[2], entries)).toBe(false);
    expect(isNotInterested(tracks[1], [])).toBe(false);
  });

  it("removes the song and the artist from recommendations", () => {
    const kept = filterNotInterested(tracks, [entry()]);
    expect(kept.map((t) => t.id)).toEqual(["3", "4"]);
  });

  it("shows less similar music without blocking the genre", () => {
    const entries = [entry({ genre: "synthpop", tags: ["80s"] })];
    const result = applyNotInterested(tracks.slice(2), entries);
    expect(result.map((t) => t.id)).toEqual(["4", "3"]);
    expect(filterNotInterested(tracks.slice(2), entries).map((t) => t.id)).toEqual(["3", "4"]);
  });

  it("only touches the recommendation view, not the source data", () => {
    const source = [...tracks];
    applyNotInterested(source, [entry()]);
    expect(source).toHaveLength(4);
  });
});
