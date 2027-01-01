import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const postInnertube = vi.hoisted(() =>
  vi.fn<
    (endpoint: string, body: Record<string, unknown>) => Promise<unknown>
  >(),
);

vi.mock("@/shared/youtube/innertube/innertubeClient", () => ({
  postInnertube,
}));

import { parseImportSource } from "../parseImportSource";
import {
  rememberSoundCloudClientId,
  resetSoundCloudClientIdCache,
} from "@/shared/media/soundcloud";

type Route = (url: string) => unknown;

function stubFetch(route: Route) {
  const spy = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    const payload = route(url);
    if (payload === undefined)
      return new Response("not found", { status: 404 });
    return new Response(
      typeof payload === "string" ? payload : JSON.stringify(payload),
      { status: 200 },
    );
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

function deezerTrack(id: number) {
  return {
    id,
    title: `T${id}`,
    artist: { name: "A" },
    album: { title: "Al", cover_big: "c" },
    duration: 10,
  };
}

function songRow(videoId: string, title: string) {
  const column = (text: string) => ({
    musicResponsiveListItemFlexColumnRenderer: {
      text: { runs: [{ text }] },
    },
  });
  return {
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId },
      flexColumns: [column(title), column("Artist")],
    },
  };
}

beforeEach(() => {
  postInnertube.mockReset();
  resetSoundCloudClientIdCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseImportSource with mocked network", () => {
  const deezerUrl = "https://api.deezer.com/playlist/42";

  it("imports deezer playlists with pagination", async () => {
    stubFetch((url) => {
      const pages: Record<string, unknown> = {
        "https://api.deezer.com/next": { data: [deezerTrack(2)] },
      };
      if (url === deezerUrl) {
        return {
          title: "Deezer PL",
          nb_tracks: 3,
          tracks: {
            data: [deezerTrack(1)],
            next: "https://api.deezer.com/next",
          },
        };
      }
      if (url.startsWith("https://api.deezer.com/playlist/42/tracks"))
        return { data: [deezerTrack(3)] };
      return pages[url];
    });
    const parsed = await parseImportSource("deezer.com/en/playlist/42");
    expect(parsed.source).toBe("deezer");
    expect(parsed.title).toBe("Deezer PL");
    expect(parsed.tracks.map((track) => track.sourceId)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(parsed.tracks[0]).toMatchObject({
      durationMs: 10_000,
      coverUrl: "c",
      album: "Al",
    });
    expect(parsed.canonicalTrackIds).toBeUndefined();
  });

  it("imports youtube playlists through innertube with continuation", async () => {
    postInnertube.mockImplementation(async (_endpoint, body) => {
      if (body.browseId === "VLPLx") {
        return {
          header: {
            musicResponsiveHeaderRenderer: {
              title: { runs: [{ text: "YT PL" }] },
            },
          },
          contents: [songRow("aaaaaaaaaaa", "One")],
          continuations: [{ nextContinuationData: { continuation: "tok" } }],
        };
      }
      if (body.continuation === "tok")
        return { items: [songRow("bbbbbbbbbbb", "Two")] };
      return {};
    });
    const parsed = await parseImportSource(
      "https://music.youtube.com/playlist?list=PLx",
    );
    expect(parsed.title).toBe("YT PL");
    expect(parsed.tracks.map((track) => track.title)).toEqual(["One", "Two"]);
    expect(parsed.canonicalTrackIds).toEqual(["aaaaaaaaaaa", "bbbbbbbbbbb"]);
    expect(postInnertube).toHaveBeenCalledWith(
      "browse",
      { continuation: "tok" },
      expect.anything(),
    );
  });

  it("imports soundcloud playlists from html hydration", async () => {
    rememberSoundCloudClientId("test-client-id-0000000000000000");
    const hydration = [
      {
        hydratable: "playlist",
        data: {
          title: "SC PL",
          tracks: [
            {
              id: 11,
              title: "Song",
              duration: 5000,
              user: { id: 3, username: "uploader" },
            },
            { id: 12 },
          ],
        },
      },
    ];
    stubFetch((url) => {
      if (url === "https://soundcloud.com/user/sets/pl") {
        return `<script>window.__sc_hydration = ${JSON.stringify(hydration)};</script>`;
      }
      if (url.startsWith("https://api-v2.soundcloud.com/tracks")) {
        return [
          {
            id: 12,
            title: "Stub Song",
            duration: 6000,
            user: { id: 4, username: "other" },
          },
        ];
      }
      return undefined;
    });
    const parsed = await parseImportSource(
      "https://soundcloud.com/user/sets/pl?si=1",
    );
    expect(parsed.title).toBe("SC PL");
    expect(parsed.tracks.map((track) => track.title)).toEqual([
      "Song",
      "Stub Song",
    ]);
    expect(parsed.canonicalTrackIds).toEqual(["sc:11", "sc:12"]);
  });

  it("rejects unsupported hosts", async () => {
    await expect(parseImportSource("https://example.com/x")).rejects.toThrow(
      "Unsupported import host",
    );
  });

  it("honours an aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      parseImportSource("https://www.deezer.com/playlist/1", controller.signal),
    ).rejects.toBeDefined();
  });
});
