/** @vitest-environment jsdom */
import React, { act } from "react";
import {
  describe as suite,
  it as scenario,
  expect as check,
  vi,
  beforeEach,
  afterEach,
} from "vitest";
import { createRoot as makeRoot, type Root } from "react-dom/client";
import { usePlaylistVisibility as useVisibility } from "./usePlaylistVisibility";
import {
  applyPlaylistVisibility as applyVisibility,
  notifyLibraryChanged as notifyChanged,
} from "./usePlaylists";
import { api, ApiError as RequestError } from "@/shared/api";
import { showToast as toast } from "@/shared/ui";

import { buildShareUrl as makeShareLink } from "@/shared/utils/share";
import { useShareStore as shareStore } from "@/features/share/store/shareStore";

const scope = globalThis as any;
scope.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/shared/api", () => {
  class MockApiError extends Error {
    readonly status: number;
    readonly code?: string;
    readonly requestId?: string;
    constructor(
      status: number,
      message: string,
      code?: string,
      requestId?: string,
    ) {
      super(message);
      this.status = status;
      this.code = code;
      this.requestId = requestId;
    }
  }
  return { ApiError: MockApiError, api: { setPlaylistVisibility: vi.fn() } };
});

vi.mock("./usePlaylists", () => {
  const applyFn = vi.fn();
  const notifyFn = vi.fn();
  return {
    applyPlaylistVisibility: applyFn,
    notifyLibraryChanged: notifyFn,
  };
});

vi.mock("@/shared/ui", () => ({
  showToast: vi.fn(),
}));

vi.mock("@/languages", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const PLAYLIST_ID = "7a1f0e7e-3b7c-4c55-9a43-1f1c4ab8e0de";
const SHARE_LINK = makeShareLink("playlist", PLAYLIST_ID);

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const visibilityApi = api as unknown as {
  setPlaylistVisibility: ReturnType<typeof vi.fn>;
};
const toastSpy = toast as unknown as ReturnType<typeof vi.fn>;
const applySpy = applyVisibility as unknown as ReturnType<typeof vi.fn>;

suite("usePlaylistVisibility", () => {
  let host: HTMLDivElement;
  let root: Root;
  let hook: ReturnType<typeof useVisibility>;
  const clipboardWrite = vi.fn().mockResolvedValue(undefined);

  function Probe() {
    hook = useVisibility();
    return null;
  }

  const toastCalls = () => toastSpy.mock.calls;
  const applyCalls = () => applySpy.mock.calls;

  beforeEach(() => {
    vi.clearAllMocks();
    shareStore.setState({ open: false, item: null });
    Object.assign(navigator, {
      clipboard: { writeText: clipboardWrite },
    });
    host = document.createElement("div");
    root = makeRoot(host);
    act(() => root.render(<Probe />));
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  scenario(
    "copies the link of a public playlist and opens the share modal",
    async () => {
      hook.sharePlaylist(PLAYLIST_ID, true, "Mine");
      await flush();
      check(clipboardWrite).toHaveBeenCalledWith(SHARE_LINK);
      check(shareStore.getState()).toMatchObject({
        open: true,
        item: { kind: "playlist", itemId: PLAYLIST_ID, title: "Mine" },
      });
    },
  );

  scenario(
    "copies nothing for a private playlist and offers to make it public",
    async () => {
      visibilityApi.setPlaylistVisibility.mockResolvedValue({ isPublic: true });
      hook.sharePlaylist(PLAYLIST_ID, false, "Mine");
      check(clipboardWrite).not.toHaveBeenCalled();
      const [message, variant, opts] = toastCalls()[0];
      check(message).toBe("playlist.share_private");
      check(variant).toBe("info");
      check(opts.action.label).toBe("playlist.make_public");

      act(() => opts.action.onClick());
      await flush();
      check(api.setPlaylistVisibility).toHaveBeenCalledWith(PLAYLIST_ID, true);
      check(clipboardWrite).toHaveBeenCalledWith(SHARE_LINK);
      check(shareStore.getState().open).toBe(true);
      check(toastCalls().map((call: unknown[]) => call[0])).toEqual([
        "playlist.share_private",
      ]);
    },
  );

  scenario(
    "shows the change at once and keeps what the server answers",
    async () => {
      visibilityApi.setPlaylistVisibility.mockResolvedValue({ isPublic: true });
      let ok: boolean | undefined;
      await act(async () => {
        ok = await hook.changeVisibility(PLAYLIST_ID, true);
      });
      check(ok).toBe(true);
      check(applyCalls()).toEqual([
        [PLAYLIST_ID, true],
        [PLAYLIST_ID, true],
      ]);
      check(notifyChanged).toHaveBeenCalled();
      check(toast).toHaveBeenCalledWith("playlist.made_public", "checkmark");
    },
  );

  scenario(
    "puts the visibility back and says so when the server refuses",
    async () => {
      visibilityApi.setPlaylistVisibility.mockRejectedValue(
        new RequestError(
          404,
          "Playlist was not found.",
          "PLAYLIST_NOT_FOUND",
          "r1",
        ),
      );
      let ok: boolean | undefined;
      await act(async () => {
        ok = await hook.changeVisibility(PLAYLIST_ID, false);
      });
      check(ok).toBe(false);
      check(applyCalls()).toEqual([
        [PLAYLIST_ID, false],
        [PLAYLIST_ID, true],
      ]);
      check(notifyChanged).not.toHaveBeenCalled();
      check(toast).toHaveBeenCalledWith("playlist.visibility_failed", "error");
    },
  );
});
