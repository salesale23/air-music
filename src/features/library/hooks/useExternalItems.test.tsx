// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root as RootHandle } from "react-dom/client";
import { useExternalItems as useSavedItems } from "./useExternalItems";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const listCollections = vi.hoisted(() => vi.fn());

vi.mock("@/shared/api", () => ({
  api: { listSavedCollections: listCollections },
  mediaUrl: (raw: string) => raw,
  toMaxQualityAvatarUrl: (src: string) => src,
  getAuthSession: () => null,
}));

function savedRow(id: string, when: string, data: unknown) {
  return { id, snapshot: data, savedAt: when };
}

const savedArtists = {
  items: [
    savedRow("a1", "2026-10-20T10:00:00.000Z", {
      name: "SZA",
      cover: { width: null, height: null, url: "sza.jpg" },
    }),
    // legacy entry carrying only its id
    savedRow("a2", "2026-10-19T10:00:00.000Z", null),
  ],
};

let state: ReturnType<typeof useSavedItems> | null = null;

function HookProbe() {
  state = useSavedItems("artist");
  return null;
}

const SUITE = "useExternalItems";
const TITLE =
  "reports loading until saved artists arrive, then serves them instantly on the next open";

describe(SUITE, () => {
  let host: HTMLDivElement;
  let view: RootHandle;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    view = createRoot(host);
    listCollections.mockResolvedValue(savedArtists as any);
  });

  afterEach(() => {
    act(() => view.unmount());
    host.remove();
    state = null;
  });

  it(TITLE, async () => {
    await act(async () => {
      view.render(<HookProbe />);
    });
    expect(state?.isLoading).toBe(false);
    expect(state?.data.map((row) => row.title)).toEqual(["SZA", "a2"]);
    expect(state?.data.map((row) => row.imageUrl)).toEqual(["sza.jpg", ""]);

    act(() => view.unmount());
    view = createRoot(host);
    listCollections.mockReturnValue(new Promise<void>(() => undefined));

    act(() => {
      view.render(<HookProbe />);
    });
    expect(state?.isLoading).toBe(false);
    expect(state?.data.map((row) => row.title)).toEqual(["SZA", "a2"]);
  });
});
