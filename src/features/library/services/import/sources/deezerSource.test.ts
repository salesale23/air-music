import { afterEach, it, describe, expect, vi } from "vitest";
import { searchDeezerTracks as search } from "./deezerSource";

const WEEKND = "The Weeknd";
const BLINDING = "Blinding Lights";
const ALBUM = "After Hours";
const COVER = "https://img/x.jpg";
const QUERY = "The Weeknd Blinding Lights";
const API = "api.deezer.com/search?q=";
const EMPTY = "";
const BLANKS = "  ";

type FetchLike = typeof fetch;

const SUITE = "searchDeezerTracks";
const T_SEND = "sends q populated with artist + title";
const T_EMPTY = "never calls the API with an empty query";

describe(SUITE, () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it(T_SEND, async () => {
    const responder = vi.fn(async (_url: string) => ({
      ok: true,
      json: async () => ({
        data: [
          {
            id: 1,
            title: BLINDING,
            duration: 200,
            artist: { name: WEEKND },
            album: { title: ALBUM, cover_big: COVER },
          },
        ],
      }),
    })) as unknown as FetchLike;
    vi.stubGlobal("fetch", responder);
    const found = await search(WEEKND, BLINDING);
    expect(found).toHaveLength(1);
    expect(found[0].title).toBe(BLINDING);
    const called = String(
      (responder as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0],
    );
    expect(called).toContain(API);
    expect(called).toContain(encodeURIComponent(QUERY));
  });

  it(T_EMPTY, async () => {
    const spy = vi.fn(async () => ({
      ok: true,
      json: async () => ({ data: [] }),
    })) as unknown as FetchLike;
    vi.stubGlobal("fetch", spy);
    await expect(search(BLANKS, EMPTY)).resolves.toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });
});
