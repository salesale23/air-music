import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchSoundCloudApi } from "@/shared/media/soundcloud";
import { log } from "@/shared/utils/logger";
import { createSoundCloudCollection } from "./soundcloudCollection";
import { collectSoundCloudLikes, MAX_LIKES_PAGES } from "./soundcloudLikes";

vi.mock("@/shared/media/soundcloud", () => ({
  SOUNDCLOUD_API: "https://api-v2.soundcloud.com",
  fetchSoundCloudApi: vi.fn(),
}));

vi.mock("@/shared/utils/logger", () => ({ log: vi.fn() }));

const fetchMock = vi.mocked(fetchSoundCloudApi);
const logMock = vi.mocked(log);

function page(offset: number, next: boolean): Response {
  const next_href = next
    ? `https://api-v2.soundcloud.com/users/7/likes?offset=${offset + 1}&limit=50`
    : null;
  return new Response(
    JSON.stringify({
      collection: [{ track: { id: offset, title: `Song ${offset}` } }],
      next_href,
    }),
  );
}

function offsetOf(pathOrUrl: string): number {
  const base = "https://api-v2.soundcloud.com";
  return Number(new URL(pathOrUrl, base).searchParams.get("offset") ?? 0);
}

async function collectWith(
  respond: (offset: number) => Response | Promise<Response>,
) {
  fetchMock.mockImplementation(async (pathOrUrl) =>
    respond(offsetOf(pathOrUrl)),
  );
  const collection = createSoundCloudCollection();
  await collectSoundCloudLikes({ id: 7 }, "listener", collection);
  return collection;
}

beforeEach(() => {
  fetchMock.mockReset();
  logMock.mockReset();
});

describe("collectSoundCloudLikes", () => {
  it("stops at the page limit when the API keeps sending new pages", async () => {
    const collection = await collectWith((offset) => page(offset, true));

    expect([fetchMock.mock.calls.length, collection.rawTracks.length]).toEqual([
      MAX_LIKES_PAGES,
      MAX_LIKES_PAGES,
    ]);
    expect(logMock).toHaveBeenCalledWith(
      "yellow",
      "import",
      expect.stringContaining(`stopped at ${MAX_LIKES_PAGES} pages`),
    );
  });

  it("keeps fetched tracks and logs when a later page fails", async () => {
    const collection = await collectWith((offset) =>
      offset === 2 ? new Response("", { status: 500 }) : page(offset, true),
    );

    expect(collection.rawTracks.length).toBe(2);
    expect(logMock).toHaveBeenCalledWith(
      "yellow",
      "import",
      "soundcloud likes import is partial: page 3 failed with 500, kept 2 tracks",
    );
  });

  it("does not log when every page loads", async () => {
    const collection = await collectWith((offset) => page(offset, offset < 3));

    expect([collection.rawTracks.length, logMock.mock.calls.length]).toEqual([
      4, 0,
    ]);
  });
});
