import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchCollection, playTrack, clearQueue } = vi.hoisted(() => ({
  fetchCollection: vi.fn(),
  playTrack: vi.fn(),
  clearQueue: vi.fn(),
}));

vi.mock("../hooks/useCollection", () => ({ fetchCollection }));
vi.mock("@/features/player", () => ({
  playerEngine: { playTrack, clearQueue },
}));

import { isSingleRelease, openRelease } from "./openRelease";

const track = (id: string) => ({ id, title: id });
const tracks = (...ids: string[]) => ids.map(track);
const page = (ids: string[], coverUrl = "") => ({
  coverUrl,
  tracks: tracks(...ids),
});
const spy = () => vi.fn();

describe("isSingleRelease", () => {
  const check = (hints: Array<Parameters<typeof isSingleRelease>[0]>) =>
    hints.map((hint) => isSingleRelease(hint));

  it("knows a single by its type or one track", () => {
    expect(check([{ releaseType: "single" }, { trackCount: 1 }])).toEqual([
      true,
      true,
    ]);
  });

  it("knows an album or ep", () => {
    expect(check([{ trackCount: 12 }, { releaseType: "ep" }])).toEqual([
      false,
      false,
    ]);
  });

  it("does not guess without a hint", () => {
    expect(isSingleRelease({})).toBeUndefined();
  });
});

describe("openRelease", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("plays a single instead of opening it", async () => {
    fetchCollection.mockResolvedValue(page(["t1"], "cover"));
    const open = spy();
    await openRelease("single1", open, { releaseType: "single" });
    expect(open).not.toHaveBeenCalled();
    expect(playTrack.mock.calls[0]).toEqual([
      track("t1"),
      [track("t1")],
      "album:single1",
      "cover",
    ]);
  });

  it("opens a release youtube calls a single when it holds several tracks", async () => {
    fetchCollection.mockResolvedValue(page(["t1", "t2", "t3"], "cover"));
    const open = spy();
    await openRelease("ep1", open, { releaseType: "single" });
    expect([open.mock.calls.length, playTrack.mock.calls.length]).toEqual([
      1, 0,
    ]);
  });

  it("opens an album without loading it", async () => {
    const open = spy();
    await openRelease("album1", open, { trackCount: 10 });
    expect([open.mock.calls.length, fetchCollection.mock.calls.length]).toEqual(
      [1, 0],
    );
  });

  it("plays an unknown release that turns out to have one track", async () => {
    fetchCollection.mockResolvedValue(page(["t1"]));
    const open = spy();
    await openRelease("unknown1", open);
    expect([open.mock.calls.length, playTrack.mock.calls.length]).toEqual([
      0, 1,
    ]);
  });

  it("opens an unknown release with several tracks", async () => {
    fetchCollection.mockResolvedValue(page(["t1", "t2"]));
    const open = spy();
    await openRelease("unknown2", open);
    expect([open.mock.calls.length, playTrack.mock.calls.length]).toEqual([
      1, 0,
    ]);
  });

  it("opens the page when the release cannot be read in time", async () => {
    vi.useFakeTimers();
    fetchCollection.mockReturnValue(new Promise(() => undefined));
    const open = spy();
    const pending = openRelease("slow1", open);
    await vi.advanceTimersByTimeAsync(400);
    await pending;
    expect(open.mock.calls.length).toBe(1);
    vi.useRealTimers();
  });
});
