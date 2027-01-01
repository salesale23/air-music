import { beforeEach, describe, expect, it, vi } from "vitest";
import { postInnertube } from "../innertube/innertubeClient";
import { log } from "@/shared/utils/logger";
import { browseTvTiles } from "./tvBrowse";

vi.mock("../innertube/innertubeClient", () => ({ postInnertube: vi.fn() }));
vi.mock("@/shared/utils/logger", () => ({ log: vi.fn() }));

const postMock = vi.mocked(postInnertube);
const logMock = vi.mocked(log);
const PAGE_SIZE = 15;

function tile(index: number) {
  return {
    tileRenderer: {
      contentType: "TILE_CONTENT_TYPE_VIDEO",
      contentId: `video${index}`,
      metadata: {
        tileMetadataRenderer: { title: { simpleText: `Song ${index}` } },
      },
    },
  };
}

function servePlaylist(total: number) {
  postMock.mockImplementation(async (_endpoint, body) => {
    const start = Number(body.continuation ?? 0);
    const end = Math.min(start + PAGE_SIZE, total);
    return {
      contents: Array.from({ length: end - start }, (_, i) => tile(start + i)),
      continuations:
        end < total
          ? [{ nextContinuationData: { continuation: `${end}` } }]
          : undefined,
    };
  });
}

async function browse(maxPages: number) {
  const { tiles } = await browseTvTiles("VLLM", "video", maxPages);
  return { tiles, calls: postMock.mock.calls.length };
}

beforeEach(() => {
  postMock.mockReset();
  logMock.mockReset();
});

describe("browseTvTiles", () => {
  it("loads every page of a playlist longer than fifty pages", async () => {
    servePlaylist(1677);
    const { tiles, calls } = await browse(500);
    expect([
      tiles.length,
      tiles.at(-1)?.id,
      calls,
      logMock.mock.calls.length,
    ]).toEqual([1677, "video1676", 112, 0]);
  });

  it("parses every page it fetches and logs when it hits the limit", async () => {
    servePlaylist(1677);
    const { tiles, calls } = await browse(50);
    expect([calls, tiles.length]).toEqual([50, 750]);
    expect(logMock).toHaveBeenCalledWith(
      "yellow",
      "youtube",
      "tv browse VLLM stopped at 50 pages with 750 items",
    );
  });

  it("stops when a page brings no new items", async () => {
    postMock.mockResolvedValue({
      contents: [tile(0)],
      continuations: [{ nextContinuationData: { continuation: "same" } }],
    });
    const { tiles, calls } = await browse(500);
    expect([tiles.length, calls]).toEqual([1, 2]);
  });
});
