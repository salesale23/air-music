// @vitest-environment jsdom
import { act } from "react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root as RootHandle } from "react-dom/client";
import { useArtist as useArtistData } from "./useArtist";
import { queryCache as cache } from "@/shared/cache/queryCache";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const getArtist = vi.hoisted(() => vi.fn());

vi.mock("@/shared/api", () => ({
  api: { getArtist },
  mediaUrl: (raw: string) => raw,
  toMaxQualityAvatarUrl: (src: string) => src,
  toClientTrack: (track: { id: string; title?: string }) => ({ ...track }),
}));

const ARTIST_TITLE = "Boards of Canada";
const SUITE = "useArtist";
const TITLE = "opens an artist seen before from memory on the first render";

const artistFixture = {
  name: ARTIST_TITLE,
  verified: true,
  bio: "",
  cover: { url: "boc.jpg" },
  tracks: [],
  albums: [],
  singles: [],
};

let firstState: ReturnType<typeof useArtistData> | null = null;
let lastState: ReturnType<typeof useArtistData> | null = null;

function ArtistProbe({ id }: { id: string }) {
  const value = useArtistData(id);
  firstState ??= value;
  lastState = value;
  return null;
}

describe(SUITE, () => {
  let host: HTMLDivElement;
  let view: RootHandle;

  beforeEach(() => {
    cache.clear();
    firstState = null;
    lastState = null;
    host = document.createElement("div");
    document.body.appendChild(host);
    view = createRoot(host);
    getArtist.mockReset();
    getArtist.mockResolvedValue(artistFixture as any);
  });

  afterEach(() => {
    act(() => view.unmount());
    host.remove();
  });

  it(TITLE, async () => {
    await act(async () => {
      view.render(<ArtistProbe id="boc" />);
    });
    expect(lastState?.data?.title).toBe(ARTIST_TITLE);
    expect(getArtist).toHaveBeenCalledTimes(1);

    act(() => view.unmount());
    view = createRoot(host);
    firstState = null;
    getArtist.mockReturnValue(new Promise<void>(() => undefined));

    act(() => {
      view.render(<ArtistProbe id="boc" />);
    });
    expect(firstState).toMatchObject({
      loading: false,
      data: { title: ARTIST_TITLE },
    });
    expect(getArtist).toHaveBeenCalledTimes(1);
  });
});
