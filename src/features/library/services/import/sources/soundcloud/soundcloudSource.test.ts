import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  rememberSoundCloudClientId,
  resetSoundCloudClientIdCache,
} from "@/shared/media/soundcloud";
import { importSoundCloud } from "./soundcloudSource";

const STALE_ID = "stale000000000000000000000000000";
const FRESH_ID = "fresh000000000000000000000000000";
const HOME_HTML =
  '<script src="https://a-v2.sndcdn.com/assets/app.js"></script>';
const LIKES = "https://soundcloud.com/listener/likes";
const LIKES_PATH = "/users/7/likes";

function likesPage(trackId: number, nextHref?: string) {
  return {
    collection: [
      {
        track: {
          id: trackId,
          title: `Song ${trackId}`,
          user: { username: "u" },
        },
      },
    ],
    next_href: nextHref,
  };
}

function respond(url: URL): unknown {
  if (url.origin === "https://soundcloud.com") return HOME_HTML;
  if (url.hostname === "a-v2.sndcdn.com") return `client_id:"${FRESH_ID}"`;
  if (url.searchParams.get("client_id") !== FRESH_ID) return 401;
  if (url.pathname === "/resolve") {
    return { kind: "user", id: 7, username: "listener" };
  }
  if (url.pathname === LIKES_PATH && !url.searchParams.has("offset")) {
    return likesPage(
      1,
      "https://api-v2.soundcloud.com/users/7/likes?offset=abc&limit=50",
    );
  }
  if (url.pathname === LIKES_PATH) return likesPage(2);
  return 404;
}

const asResponse = (body: unknown) => {
  if (typeof body === "number") return new Response("", { status: body });
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status: 200,
  });
};

beforeEach(() => {
  resetSoundCloudClientIdCache();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) =>
      asResponse(respond(new URL(input.toString()))),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const overrideLikes = (
  build: (
    url: URL,
  ) => { collection: unknown[]; next_href?: string | null } | null,
) =>
  vi.mocked(fetch).mockImplementation(async (input) => {
    const url = new URL(input.toString());
    const body =
      url.pathname === LIKES_PATH ? (build(url) ?? respond(url)) : respond(url);
    return new Response(JSON.stringify(body));
  });

describe("importSoundCloud", () => {
  it("stops if the API sends an already visited likes page", async () => {
    rememberSoundCloudClientId(FRESH_ID);
    const fetchMock = overrideLikes(() =>
      likesPage(1, "https://api-v2.soundcloud.com/users/7/likes?limit=50"),
    );
    const playlist = await importSoundCloud(LIKES);
    expect(playlist.tracks.map((track) => track.title)).toEqual(["Song 1"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("imports likes beyond twenty pages until there is no next page", async () => {
    rememberSoundCloudClientId(FRESH_ID);
    const fetchMock = overrideLikes((url) => {
      const page = Number(url.searchParams.get("offset") ?? 0);
      const collection = Array.from(
        { length: page === 32 ? 5 : 50 },
        (_, i) => ({
          track: {
            id: page * 50 + i + 1,
            title: `Song ${page * 50 + i + 1}`,
            user: { username: "u" },
          },
        }),
      );
      return {
        collection,
        next_href:
          page < 32
            ? `https://api-v2.soundcloud.com/users/7/likes?offset=${page + 1}&limit=50`
            : null,
      };
    });
    const playlist = await importSoundCloud(LIKES);
    expect(playlist.tracks).toHaveLength(1605);
    expect(playlist.tracks[0].title).toBe("Song 1");
    expect(playlist.tracks[1604].title).toBe("Song 1605");
    expect(fetchMock).toHaveBeenCalledTimes(34);
  });

  it("resolves likes through the shared api client and refreshes a rejected client id", async () => {
    rememberSoundCloudClientId(STALE_ID);
    const playlist = await importSoundCloud(LIKES);
    expect(playlist.title).toBe("listener — Likes");
    expect(playlist.tracks.map((track) => track.title)).toEqual([
      "Song 1",
      "Song 2",
    ]);
  });
});
