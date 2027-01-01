import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/shared/youtube", () => ({ postInnertube: post }));
vi.mock("@air/ytmusic", () => {
  const mapInnertubeTrack = (t: { id: string }) => t;
  const mapInnertubeBrowseTracks = (body: unknown) =>
    (body as { __tracks?: unknown[] })?.__tracks ?? [];
  return { mapInnertubeBrowseTracks, mapInnertubeTrack };
});

import {
  fetchGlobalChartTracks as fetchChart,
  GLOBAL_CHARTS_COUNTRY as CHARTS_COUNTRY,
} from "./trendingBrowse";

const ARTIST = { id: "UC1", name: "Artist" };
const COVER = "https://i.ytimg.com/vi/x/hq.jpg";
const GLOBAL = { selectedValues: ["ZZ"] };
const CHARTS_ID = "FEmusic_charts";

const shelfOf = (id: string) => {
  const endpoint = { browseEndpoint: { browseId: id } };
  return {
    musicTwoRowItemRenderer: { navigationEndpoint: endpoint },
  };
};

const videoTrack = (id: string) => ({
  durationMs: 200_000,
  cover: { url: COVER },
  artists: [ARTIST],
  title: "Song " + id,
  id,
});

const SUITE = "fetchGlobalChartTracks";
const T_CHARTS =
  "requests Global (ZZ) charts, then reads the first shelf playlist";
const T_EMPTY = "returns empty (no SoundCloud fallback) when charts fail";

describe(SUITE, () => {
  beforeEach(() => post.mockReset());

  it(T_CHARTS, async () => {
    post
      .mockResolvedValueOnce({
        contents: [shelfOf("VLglobal1"), shelfOf("VLglobal2")],
      })
      .mockResolvedValueOnce({
        __tracks: [videoTrack("a"), videoTrack("b")],
      });
    const found = await fetchChart(undefined, 20);
    expect(CHARTS_COUNTRY).toBe("ZZ");
    expect(post.mock.calls[0][1]).toMatchObject({
      browseId: CHARTS_ID,
      formData: GLOBAL,
    });
    const second = post.mock.calls[1][1];
    expect(second).toMatchObject({ browseId: "VLglobal1" });
    expect(found.map((t) => t.id)).toEqual(["a", "b"]);
    expect(found[0].sources).toEqual(["YT"]);
  });

  it(T_EMPTY, async () => {
    post.mockRejectedValueOnce(new Error("offline"));
    await expect(fetchChart()).resolves.toEqual([]);
  });
});
