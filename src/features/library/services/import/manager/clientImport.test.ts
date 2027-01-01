import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchResult } from "@/shared/contracts";

const mocks = vi.hoisted(() => ({
  parseImportSource: vi.fn(),
  searchRaw: vi.fn(),
}));

vi.mock("../parseImportSource", () => ({
  parseImportSource: mocks.parseImportSource,
}));
vi.mock("@/shared/api/baseUrl", () => ({
  getApiBaseUrl: () => "https://api.test",
  isLocalOnlyBaseUrl: () => false,
}));
vi.mock("@/shared/youtube", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/shared/youtube")>();
  return { ...actual, searchRaw: mocks.searchRaw };
});

import { api, ApiError } from "@/shared/api";
import { runClientImport, cleanImportedTrack } from "./clientImportManager";
import type { ClientImportedTrack } from "../importTypes";
import { finalizeImportedPlaylist } from "./finalizeImport";

const catalogTrack = (
  id: string,
  title: string,
  artist: string,
  durationMs: number,
): SearchResult => ({
  type: "track",
  id,
  title,
  artists: [{ id: `UC_${artist}`, name: artist }],
  durationMs,
});

const spotifyPlaylist = {
  source: "spotify" as const,
  sourceUrl: "https://open.spotify.com/playlist/abc",
  title: "Road trip",
  tracks: [
    {
      sourceId: "sp1",
      title: "Blinding Lights",
      artists: ["The Weeknd"],
      durationMs: 200_040,
    },
    {
      sourceId: "sp2",
      title: "Some Obscure Demo",
      artists: ["Nobody Known"],
      durationMs: 61_000,
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
  mocks.parseImportSource.mockReset();
  mocks.searchRaw.mockReset();
});

describe("runClientImport", () => {
  it("auto-approves confident matches and lists the rest as not found", async () => {
    mocks.parseImportSource.mockResolvedValue(spotifyPlaylist);
    mocks.searchRaw.mockImplementation(async (query: string) => {
      const wantsBlinding = query.toLowerCase().includes("blinding");
      if (!wantsBlinding) return [];
      return [
        catalogTrack("4NRXx6U8ABQ", "Blinding Lights", "The Weeknd", 200_000),
      ];
    });
    const processedCounts: number[] = [];
    const onProgress = (update: {
      result: { imported: number; skipped: number };
    }) => {
      processedCounts.push(update.result.imported + update.result.skipped);
    };

    const outcome = await runClientImport(spotifyPlaylist.sourceUrl, {
      onProgress,
    });

    expect(outcome.approvedTracks.map((track) => track.id)).toEqual([
      "4NRXx6U8ABQ",
    ]);
    expect(outcome.result).toEqual({ total: 2, imported: 1, skipped: 1 });
    expect(outcome.reviewItems).toHaveLength(1);
    expect(outcome.reviewItems[0]).toMatchObject({
      reason: "no_catalog_candidates",
      position: 1,
      sourceTrack: { sourceId: "sp2" },
    });
    expect(outcome.reviewItems[0].proposedTrack).toBeUndefined();
    expect(processedCounts[processedCounts.length - 1]).toBe(2);
  });

  it("sends ambiguous matches with a candidate to review", async () => {
    mocks.parseImportSource.mockResolvedValue({
      ...spotifyPlaylist,
      tracks: [spotifyPlaylist.tracks[0]],
    });
    mocks.searchRaw.mockResolvedValue([
      catalogTrack(
        "liveversion",
        "Blinding Lights (Live at SNL)",
        "The Weeknd",
        260_000,
      ),
    ]);

    const outcome = await runClientImport(spotifyPlaylist.sourceUrl);

    expect(outcome.approvedTracks).toEqual([]);
    expect(outcome.reviewItems).toHaveLength(1);
    expect(outcome.reviewItems[0]).toMatchObject({
      status: "pending",
      proposedTrack: { id: "liveversion" },
      position: 0,
    });
  });

  it("uses youtube ids directly without searching", async () => {
    mocks.parseImportSource.mockResolvedValue({
      source: "youtube",
      sourceUrl: "https://music.youtube.com/playlist?list=PL1",
      title: "Mine",
      canonicalTrackIds: ["dQw4w9WgXcQ"],
      tracks: [
        {
          sourceId: "dQw4w9WgXcQ",
          title: "Never Gonna Give You Up",
          artists: ["Rick Astley"],
          durationMs: 213_000,
        },
      ],
    });

    const outcome = await runClientImport(
      "https://music.youtube.com/playlist?list=PL1",
    );

    expect(mocks.searchRaw).not.toHaveBeenCalled();
    expect(outcome.approvedTracks[0]).toMatchObject({
      id: "dQw4w9WgXcQ",
      cover: { url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" },
    });
  });
});

describe("finalizeImportedPlaylist", () => {
  const matchedTrack = {
    id: "dQw4w9WgXcQ",
    title: "Never Gonna Give You Up",
    artists: [{ id: "UC1", name: "Rick Astley" }],
    durationMs: 213_000,
  };
  const savedPlaylist = { id: "pl_1", title: "Mine" } as Awaited<
    ReturnType<typeof api.createPlaylist>
  >;

  const bulkResponse = (overLimit: number) => ({
    added: 1,
    duplicates: 0,
    rejected: 0,
    overLimit,
    playlist: { ...savedPlaylist, trackCount: 1 },
  });

  it("saves all matched tracks in one bulk request, deduplicated", async () => {
    vi.spyOn(api, "createPlaylist").mockResolvedValue(savedPlaylist);
    const bulkAdd = vi
      .spyOn(api, "addPlaylistTracks")
      .mockResolvedValue(bulkResponse(0));

    await expect(
      finalizeImportedPlaylist("Mine", undefined, [
        matchedTrack,
        matchedTrack,
      ]),
    ).resolves.toEqual({ playlistId: "pl_1", saved: 1, overLimit: 0 });
    expect(bulkAdd).toHaveBeenCalledWith("pl_1", [matchedTrack.id]);
  });

  it("reports the tracks the playlist limit left out", async () => {
    vi.spyOn(api, "createPlaylist").mockResolvedValue(savedPlaylist);
    vi.spyOn(api, "addPlaylistTracks").mockResolvedValue(bulkResponse(2));
    const extraTracks = [
      { ...matchedTrack, id: "aaaaaaaaaaa" },
      { ...matchedTrack, id: "bbbbbbbbbbb" },
    ];

    await expect(
      finalizeImportedPlaylist("Mine", undefined, [
        matchedTrack,
        ...extraTracks,
      ]),
    ).resolves.toEqual({ playlistId: "pl_1", saved: 1, overLimit: 2 });
  });

  it("surfaces a failed bulk request instead of adding tracks one by one", async () => {
    vi.spyOn(api, "createPlaylist").mockResolvedValue(savedPlaylist);
    vi.spyOn(api, "addPlaylistTracks").mockRejectedValue(
      new ApiError(404, "Not Found"),
    );
    const singleAdd = vi.spyOn(api, "addPlaylistTrack");

    await expect(
      finalizeImportedPlaylist("Mine", undefined, [matchedTrack]),
    ).rejects.toBeInstanceOf(ApiError);
    expect(singleAdd).not.toHaveBeenCalled();
  });
});

describe("cleanImportedTrack", () => {
  const imported = (value: Record<string, unknown>) =>
    value as unknown as ClientImportedTrack;

  it("extracts names from object-shaped artists", () => {
    const cleaned = cleanImportedTrack(
      imported({
        sourceId: "x1",
        title: "Song",
        artists: [{ id: "a", name: "Real Artist" }],
        durationMs: 1000,
      }),
    );
    expect(cleaned.artists).toEqual(["Real Artist"]);

    const nested = cleanImportedTrack(
      imported({
        sourceId: "x2",
        title: "Song",
        artists: [{ artist: { name: "Nested Artist" } }],
        durationMs: 1000,
      }),
    );
    expect(nested.artists).toEqual(["Nested Artist"]);
    expect(JSON.stringify(cleaned)).not.toContain("[object Object]");
  });
});
