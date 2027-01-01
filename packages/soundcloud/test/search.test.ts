import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createSoundCloud, type SoundCloud as CloudClient } from "../src";

let client: CloudClient;

const USER = { username: "nuvole", id: 7 };
const PUBLISHER = "Nuvole";
const SUITE = "searchSoundCloudTracks";
const TITLE_MAPS = "maps playable tracks into catalog search hits";
const TITLE_SKIPS = "skips previews, blocked and unstreamable tracks";

function makeTrack(id: number, extra: Record<string, unknown> = {}) {
  return {
    title: `Song ${id}`,
    id,
    user: USER,
    duration: 180_000,
    ...extra,
  };
}

function mockSearch(collected: unknown[]) {
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
    const target = new URL(
      input instanceof Request ? input.url : String(input),
    );
    if (target.pathname === "/search/tracks") {
      return new Response(JSON.stringify({ collection: collected }), {
        status: 200,
      });
    }
    return new Response("not found", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchSpy);
  return fetchSpy;
}

beforeEach(() => {
  // configured client id keeps soundcloud.com discovery out of these tests
  client = createSoundCloud({ clientId: "c".repeat(32) });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe(SUITE, () => {
  it(TITLE_MAPS, async () => {
    const fetchSpy = mockSearch([
      makeTrack(1, {
        policy: "ALLOW",
        playback_count: 42,
        publisher_metadata: { artist: PUBLISHER },
      }),
    ]);
    const hits = await client.search("song");
    const expectedTrack = expect.objectContaining({
      type: "track",
      id: "sc:1",
      title: "Song 1",
      artists: [{ name: "nuvole", id: "sc_user_7" }],
    });
    expect(hits).toEqual([
      {
        track: expectedTrack,
        uploader: "nuvole",
        publisherArtist: PUBLISHER,
        plays: 42,
      },
    ]);
    const request = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(request.searchParams.get("q")).toBe("song");
  });

  it(TITLE_SKIPS, async () => {
    mockSearch([
      makeTrack(1, { policy: "SNIP" }),
      makeTrack(2, { policy: "BLOCK" }),
      makeTrack(3, { streamable: false }),
      makeTrack(4, { policy: "MONETIZE" }),
    ]);
    const hits = await client.search("song");
    expect(hits.map((entry) => entry.track.id)).toEqual(["sc:4"]);
  });
});
