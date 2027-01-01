// @vitest-environment jsdom (DOM APIs required)
import {
  describe as suite,
  it as test,
  expect as assert,
  vi,
  beforeEach as setup,
  afterEach as teardown,
} from "vitest";
import {
  createRoot as mountRoot,
  type Root as RootHandle,
} from "react-dom/client";
import { act as flush } from "react";
import * as menuModule from "./useSongMenuItems";
import { playerEngine as engineApi } from "../engine/playerEngine";
import { useHiddenStore as hiddenApi } from "../store/hiddenStore";
import { useShareStore as shareApi } from "@/features/share/store/shareStore";
import type { DropdownMenuItem as MenuEntry } from "@/shared/ui/DropdownMenu";

const { useSongMenuItems: useMenuItems } = menuModule;

const LINK_TRACK_123 = "http://localhost:3000/t/track-123";
const LINK_TRACK_456 = "http://localhost:3000/t/track-456";
const LINK_ALBUM_789 = "http://localhost:3000/al/album-789";
const COVER_TEST = "https://i.ytimg.com/test.jpg";
const COVER_TEST_2 = "https://i.ytimg.com/test2.jpg";
const COVER_ALBUM = "https://i.ytimg.com/album.jpg";
const TITLE_ARTIST_IDS =
  "keeps the artist ids on tracks it plays or queues (playlist %s)";
type SongMenuContext = menuModule.SongMenuContext;

(globalThis as unknown as Record<string, boolean>).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/features/library", () => {
  const playlistList = () => ({ data: { playlists: [] } });
  const toggleLike = () => vi.fn();
  return {
    usePlaylistsList: playlistList,
    useToggleTrackLike: toggleLike,
    useIsTrackLiked: () => Boolean(0),
    useModalStore: {
      getState: () => {
        const spy = () => vi.fn();
        return {
          openAddToPlaylist: spy(),
          openRemoveFromPlaylist: spy(),
          openAddToLibrary: spy(),
        };
      },
    },
  };
});

vi.mock("@/languages", () => {
  const dict: Record<string, string> = Object.fromEntries([
    ["common.start_radio", "Start station"],
    ["common.play_next", "Play next"],
    ["common.add_to_queue", "Add to queue"],
    ["common.like", "Like"],
    ["common.unlike", "Unlike"],
    ["common.add_to_playlist", "Add to playlist"],
    ["common.remove_from_playlist", "Remove from playlist"],
    ["common.add_to_library", "Add to library"],
    ["common.share", "Share"],
    ["common.link_copied", "Link copied"],
  ]);
  return {
    createTranslatorSync: () => (key: string) => key,
    getStoredLocale: () => "en",
    useTranslation: () => ({
      t: (key: string) => dict[key] || key,
    }),
  };
});

vi.mock("@/shared/ui", () => {
  return {
    showToast: vi.fn(),
  };
});

suite("useSongMenuItems", () => {
  let host: HTMLDivElement;
  let rootHandle: RootHandle;

  setup(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    rootHandle = mountRoot(host);
    vi.clearAllMocks();
    const clipboardStub = {
      clipboard: {
        writeText: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
      },
    };
    Object.assign(navigator, clipboardStub);
  });

  teardown(() => {
    flush(() => {
      rootHandle.unmount();
    });
    document.body.removeChild(host);
    vi.restoreAllMocks();
  });

  const renderProbe = (ctx: SongMenuContext) => {
    let captured: MenuEntry[] = [];
    const Probe = () => {
      captured = useMenuItems(ctx);
      return null;
    };
    flush(() => {
      rootHandle.render(<Probe />);
    });
    return () => captured;
  };

  test("includes share item for a standard track and copies track link to clipboard", async () => {
    const read = renderProbe({
      id: "track-123",
      title: "Tarde o temprano",
      artists: "Nsqk",
      coverUrl: COVER_TEST,
    });

    const entries = read();
    const shareEntry = entries.find((entry) => entry.id === "share");
    assert(shareEntry).toBeDefined();
    assert(shareEntry?.label).toBe("Share");

    flush(() => {
      shareEntry?.onClick?.();
    });

    assert(navigator.clipboard.writeText).toHaveBeenCalledWith(LINK_TRACK_123);
    await flush(async () => {});
    assert(shareApi.getState()).toMatchObject({
      open: true,
      item: {
        kind: "track",
        itemId: "track-123",
        title: "Tarde o temprano",
        subtitle: "Nsqk",
      },
    });
  });

  test("includes share item when inside a playlist with remove-from-playlist option", () => {
    const read = renderProbe({
      id: "track-456",
      title: "SANGRE !",
      artists: "Nsqk",
      coverUrl: COVER_TEST_2,
      playlistId: "playlist-1",
      playlistItemId: "item-1",
    });

    const entries = read();
    const keys = entries.map((entry) => entry.id);
    assert(keys).toContain("share");
    assert(keys).toContain("remove-from-playlist");
    assert(keys).toContain("add-to-playlist");

    const shareEntry = entries.find((entry) => entry.id === "share");
    flush(() => {
      shareEntry?.onClick?.();
    });

    assert(navigator.clipboard.writeText).toHaveBeenCalledWith(LINK_TRACK_456);
  });

  test("includes share item for non-track entities (e.g. album)", () => {
    const read = renderProbe({
      id: "album-789",
      title: "ROY",
      artists: "Nsqk",
      coverUrl: COVER_ALBUM,
      searchType: "album",
    });

    const entries = read();
    const keys = entries.map((entry) => entry.id);
    assert(keys).toContain("add-to-library");
    assert(keys).toContain("share");

    const shareEntry = entries.find((entry) => entry.id === "share");
    flush(() => {
      shareEntry?.onClick?.();
    });

    assert(navigator.clipboard.writeText).toHaveBeenCalledWith(LINK_ALBUM_789);
  });

  test.each([undefined, "playlist-1"])(TITLE_ARTIST_IDS, (playlistId) => {
    const artist = {
      artistId: "artist-1",
      artistList: [
        { id: "artist-1", name: "Nsqk" },
        { id: "artist-2", name: "Roy" },
      ],
    };
    const actions = {
      "start-radio": vi
        .spyOn(engineApi, "startRadioStation")
        .mockResolvedValue(void 0),
      "play-next": vi.spyOn(engineApi, "playNext").mockReturnValue(void 0),
      "add-to-queue": vi.spyOn(engineApi, "addToQueue").mockReturnValue(void 0),
    };
    const entries = renderProbe({
      id: "track-123",
      title: "Tarde o temprano",
      artists: "Nsqk, Roy",
      ...artist,
      coverUrl: "",
      playlistId,
    })();

    for (const [key, action] of Object.entries(actions)) {
      flush(() => entries.find((entry) => entry.id === key)?.onClick?.());
      assert(action).toHaveBeenCalledExactlyOnceWith(
        assert.objectContaining({ id: "track-123", ...artist }),
      );
    }
  });

  test("adds a remove-from-queue entry only for queue rows", () => {
    const removeCallback = vi.fn();
    const entry = renderProbe({
      id: "t1",
      title: "Demo",
      artists: "Me",
      coverUrl: "",
      onRemoveFromQueue: removeCallback,
    })().find((row) => row.id === "remove-from-queue");
    assert(entry?.label).toBe("common.remove_from_queue");
    assert(entry?.danger).toBe(true);
    flush(() => entry?.onClick?.());
    assert(removeCallback).toHaveBeenCalledTimes(1);

    const elsewhere = renderProbe({
      id: "t1",
      title: "Demo",
      artists: "Me",
      coverUrl: "",
    })();
    assert(elsewhere.map((item) => item.id)).not.toContain("remove-from-queue");
  });

  test("offers hiding the song and the artist separately when signed in", () => {
    hiddenApi.setState({ userId: "user-1", items: [] });
    const read = renderProbe({
      id: "track-123",
      title: "Tarde o temprano",
      artists: "Nsqk",
      coverUrl: COVER_TEST,
    });

    const keys = read().map((entry) => entry.id);
    assert(keys).toContain("hide-song");
    assert(keys).toContain("hide-artist");
    hiddenApi.setState({ userId: null, items: [] });
  });
});
