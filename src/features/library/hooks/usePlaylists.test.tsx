/** @vitest-environment jsdom */
import React, { act as reactAct } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ReactDOMClient from "react-dom/client";
import * as playlistsHook from "./usePlaylists";
import * as sharedApi from "@/shared/api";
import * as queryCacheModule from "@/shared/cache/queryCache";

const { createRoot } = ReactDOMClient;
const {
  applyPlaylistVisibility: applyVisibility,
  usePlaylist,
  usePlaylistsList: useList,
} = playlistsHook;
const { api } = sharedApi;
const { queryCache } = queryCacheModule;

type RootHandle = ReturnType<typeof createRoot>;
type HookState = ReturnType<typeof usePlaylist>;
type ListState = ReturnType<typeof useList>;

const act = reactAct;

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: Boolean(1) });

const mockEnv = vi.hoisted(() => ({ baseUrl: "http://localhost:3000" }));

vi.mock("@/shared/api/baseUrl", () => {
  const localOnly = () => true;
  return {
    getApiBaseUrl: () => mockEnv.baseUrl,
    isLocalOnlyBaseUrl: localOnly,
  };
});

vi.mock("@/shared/api", () => {
  const readSpy = vi.fn();
  const listSpy = vi.fn();
  const emptyArtists = "";
  const localPlaylist = (value: string) => value.startsWith("localpl_");
  const identity = (value: string) => value;
  const alwaysLocal = () => true;
  return {
    api: { listPlaylists: listSpy, readUserPlaylist: readSpy },
    getAuthSession: () => ({
      accessToken: "test-token",
      user: { id: "u1" },
    }),
    isLocalPlaylistId: localPlaylist,
    isLocalOnlyBaseUrl: alwaysLocal,
    mediaUrl: identity,
    toClientTrack: (raw: any) => {
      const playCount = 0;
      const coverUrl = raw.cover?.url ?? "";
      return {
        artists: emptyArtists,
        coverUrl,
        durationMs: raw.durationMs || 0,
        id: raw.id,
        playCount,
        title: raw.title,
      };
    },
  };
});

const readUserPlaylistMock = api.readUserPlaylist as any;
const listPlaylistsMock = api.listPlaylists as any;

const CREATED_AT = "2026-01-01T00:00:00.000Z";
const UPDATED_AT = "2026-01-02T00:00:00.000Z";
const OWNER_ID = "u1";
const PLAYLIST_ID = "pl1";
const DETAIL_KEY = "playlist:detail:pl1";
const ETAG_KEY = "playlist:etag:pl1";
const ETAG_VALUE = '"pl-pl1-3"';
const NEXT_CURSOR = "next";
const ARTIST_NAME = "Artist";
const STORAGE_KEY = "air_playlists_list_v1";
const EMPTY_JSON = "{}";
const OWN_COVER = "https://covers/p/own.webp";
const MOSAIC_A = "https://img/a";
const MOSAIC_B = "https://img/b";
const LOCAL_ID = "localpl_abc";
const IMPORTED_TITLE = "Imported Mix";
const IMPORTED_COVER = "https://img/cover.jpg";
const OWN_USER = "someone-else";
const EMPTY_TITLE = "";

const SUITE_HOOK = "usePlaylist";
const SUITE_PRIVATE = "usePlaylist of a playlist that turned private";
const SUITE_LIST = "usePlaylistsList";
const SUITE_FAILED = "usePlaylistsList after a failed first load";
const SUITE_SAVED = "usePlaylistsList with a saved copy";
const T_FIRST_PAGE =
  "shows the first page while the full list is still loading, then swaps in the full list";
const T_LATE_FIRST = "ignores a first page that lands after the full list";
const T_REVISIT =
  "revisits from cache and only revalidates with the stored etag";
const T_DROPS = "drops the cached copy when the server answers not found";
const T_COUNTS = "takes track counts and covers from the list";
const T_LOCAL =
  "lists imported local playlists (localpl_) instead of filtering them out";
const T_OWN_COVER = "shows the owner's own cover instead of the track mosaic";
const T_VISIBILITY =
  "shows a visibility change in the list and the cached details at once";
const T_RETRY =
  "does not stay empty: it retries by itself and shows the playlists";
const T_SAVED = "shows the saved playlists at once, then the server's answer";
const T_OTHER_ACCOUNT = "does not show another account's saved playlists";

const basePlaylist = {
  coverUrl: null,
  coverUrls: [],
  createdAt: CREATED_AT,
  description: null,
  durationMs: 300000,
  id: PLAYLIST_ID,
  isPublic: false,
  ownerId: OWNER_ID,
  revision: 3,
  title: "Big",
  trackCount: 300,
  updatedAt: UPDATED_AT,
};

const owner = {
  avatarUrl: null,
  displayName: null,
  id: OWNER_ID,
  username: "u",
};

const makeItems = (count: number) => {
  const list: any[] = [];
  for (let index = 0; index < count; index += 1) {
    list.push({
      addedAt: CREATED_AT,
      id: `item-${index}`,
      track: {
        artists: [{ id: null, name: ARTIST_NAME }],
        cover: {
          height: null,
          url: `https://img/${index % 5}`,
          width: null,
        },
        durationMs: 1000,
        id: `t${index}`,
        title: `Song ${index}`,
      },
    });
  }
  return list;
};

// builds a read of a partial page the way readUserPlaylist answers
const read = (count: number, total: number, etag?: string) => ({
  ...(etag ? { etag } : {}),
  items: makeItems(count),
  nextCursor: count < total ? NEXT_CURSOR : null,
  notModified: false,
  owner,
  playlist: { ...basePlaylist, durationMs: total * 1000, trackCount: total },
});

const deferred = <T,>() => {
  const pending: { resolve?: (value: T) => void } = {};
  const promise = new Promise<T>((settle) => {
    pending.resolve = settle;
  });
  return { promise, resolve: pending.resolve! };
};

const flush = async () => {
  await act(async () => {
    await new Promise<void>((tick) => setTimeout(tick, 0));
  });
};

const makeHost = () => {
  const node = document.createElement("div");
  return { container: node, root: createRoot(node) };
};

const mountProbe = (root: RootHandle, probe: React.ReactElement) => {
  act(() => root.render(probe));
};

describe(SUITE_HOOK, () => {
  let host: { container: HTMLDivElement; root: RootHandle };
  let latest: HookState | undefined;

  const Probe = ({ id }: { id: string }) => {
    latest = usePlaylist(id);
    return null;
  };

  beforeEach(() => {
    host = makeHost();
    document.body.appendChild(host.container);
    vi.clearAllMocks();
    queryCache.delete(DETAIL_KEY);
    queryCache.delete(ETAG_KEY);
    latest = undefined;
  });

  afterEach(() => {
    act(() => host.root.unmount());
    document.body.removeChild(host.container);
  });

  it(T_FIRST_PAGE, async () => {
    const whole = deferred<any>();
    readUserPlaylistMock.mockImplementation(
      (_id: string, config: { limit?: number }) =>
        config.limit ? Promise.resolve(read(100, 300)) : whole.promise,
    );

    mountProbe(host.root, <Probe id={PLAYLIST_ID} />);
    await flush();

    expect(readUserPlaylistMock).toHaveBeenCalledWith(PLAYLIST_ID, {
      limit: 100,
    });
    expect(readUserPlaylistMock).toHaveBeenCalledWith(PLAYLIST_ID, {
      etag: undefined,
    });
    expect(latest?.isLoading).toBe(false);
    expect(latest?.data?.partial).toBe(true);
    expect(latest?.data?.tracks).toHaveLength(100);
    expect(latest?.data?.trackCount).toBe(300);
    expect(latest?.data?.durationMs).toBe(300000);

    await act(async () => {
      whole.resolve(read(300, 300, ETAG_VALUE));
    });

    expect(latest?.data?.partial).toBeUndefined();
    expect(latest?.data?.tracks).toHaveLength(300);
    const covers = [
      "https://img/0",
      "https://img/1",
      "https://img/2",
      "https://img/3",
    ];
    expect(latest?.data?.coverUrls).toEqual(covers);
    expect(queryCache.get(ETAG_KEY)).toBe(ETAG_VALUE);
  });

  it(T_LATE_FIRST, async () => {
    const early = deferred<any>();
    readUserPlaylistMock.mockImplementation(
      (_id: string, config: { limit?: number }) => {
        if (config.limit) return early.promise;
        return Promise.resolve(read(300, 300, ETAG_VALUE));
      },
    );

    mountProbe(host.root, <Probe id={PLAYLIST_ID} />);
    await flush();
    expect(latest?.data?.tracks).toHaveLength(300);

    await act(async () => {
      early.resolve(read(100, 300));
    });
    expect(latest?.data?.tracks).toHaveLength(300);
  });

  it(T_REVISIT, async () => {
    readUserPlaylistMock.mockResolvedValue(read(3, 3, ETAG_VALUE));
    mountProbe(host.root, <Probe id={PLAYLIST_ID} />);
    await flush();
    act(() => host.root.unmount());

    vi.clearAllMocks();
    readUserPlaylistMock.mockResolvedValue({ notModified: true });
    host.root = createRoot(host.container);
    mountProbe(host.root, <Probe id={PLAYLIST_ID} />);

    expect(latest?.isLoading).toBe(false);
    expect(latest?.data?.tracks).toHaveLength(3);
    await flush();

    expect(readUserPlaylistMock).toHaveBeenCalledTimes(1);
    expect(readUserPlaylistMock).toHaveBeenCalledWith(PLAYLIST_ID, {
      etag: ETAG_VALUE,
    });
    expect(latest?.data?.tracks).toHaveLength(3);
  });
});

describe(SUITE_PRIVATE, () => {
  it(T_DROPS, async () => {
    let latest: HookState | undefined;
    const Probe = () => {
      latest = usePlaylist(PLAYLIST_ID);
      return null;
    };
    queryCache.delete(DETAIL_KEY);
    readUserPlaylistMock.mockResolvedValue(read(3, 3, ETAG_VALUE));
    const node = document.createElement("div");
    let root = createRoot(node);
    mountProbe(root, <Probe />);
    await flush();
    expect(latest?.data?.ownerId).toBe(OWNER_ID);
    act(() => root.unmount());

    readUserPlaylistMock.mockRejectedValue({ status: 404 });
    root = createRoot(node);
    mountProbe(root, <Probe />);
    await flush();

    expect(latest?.data).toBeNull();
    expect(queryCache.get(DETAIL_KEY)).toBeUndefined();
    expect(queryCache.get(ETAG_KEY)).toBeUndefined();
    act(() => root.unmount());
  });
});

describe(SUITE_LIST, () => {
  it(T_COUNTS, async () => {
    listPlaylistsMock.mockResolvedValue({
      items: [
        {
          ...basePlaylist,
          coverUrls: [MOSAIC_A, MOSAIC_B],
          trackCount: 42,
        },
      ],
    });
    const { root } = makeHost();
    let view: ListState | undefined;
    const Probe = () => {
      view = useList();
      return null;
    };

    mountProbe(root, <Probe />);
    await flush();

    expect(view?.data.playlists[0]).toMatchObject({
      coverUrl: MOSAIC_A,
      coverUrls: [MOSAIC_A, MOSAIC_B],
      isPublic: false,
      trackCount: 42,
    });
    act(() => root.unmount());
  });

  it(T_LOCAL, async () => {
    localStorage.clear();
    vi.resetModules();
    const nextHooks = await import("./usePlaylists");
    const nextShared = await import("@/shared/api");
    const nextListMock = nextShared.api.listPlaylists as any;
    nextListMock.mockResolvedValue({
      items: [
        {
          ...basePlaylist,
          coverUrl: IMPORTED_COVER,
          coverUrls: [IMPORTED_COVER],
          id: LOCAL_ID,
          title: IMPORTED_TITLE,
        },
      ],
    });
    const { root } = makeHost();
    let view: ReturnType<typeof nextHooks.usePlaylistsList> | undefined;
    const Probe = () => {
      view = nextHooks.usePlaylistsList();
      return null;
    };

    mountProbe(root, <Probe />);
    await flush();
    expect(view?.data.playlists).toHaveLength(1);
    expect(view?.data.playlists[0]).toMatchObject({
      coverUrl: IMPORTED_COVER,
      id: LOCAL_ID,
      title: IMPORTED_TITLE,
    });
    void nextHooks;
    act(() => root.unmount());
  });

  it(T_OWN_COVER, async () => {
    localStorage.clear();
    vi.resetModules();
    const nextHooks = await import("./usePlaylists");
    const nextShared = await import("@/shared/api");
    const nextListMock = nextShared.api.listPlaylists as any;
    nextListMock.mockReset().mockResolvedValue({
      items: [
        {
          ...basePlaylist,
          coverUrl: OWN_COVER,
          coverUrls: [MOSAIC_A, MOSAIC_B],
        },
      ],
    });
    const { root } = makeHost();
    let view: ReturnType<typeof nextHooks.usePlaylistsList> | undefined;
    const Probe = () => {
      view = nextHooks.usePlaylistsList();
      return null;
    };

    mountProbe(root, <Probe />);
    await flush();

    expect(view?.data.playlists[0]).toMatchObject({
      coverUrl: OWN_COVER,
      coverUrls: [OWN_COVER],
      customCover: true,
    });
    act(() => root.unmount());
  });

  it(T_VISIBILITY, async () => {
    listPlaylistsMock.mockResolvedValue({ items: [basePlaylist] });
    queryCache.set(DETAIL_KEY, { id: PLAYLIST_ID, isPublic: false });
    const { root } = makeHost();
    let view: ListState | undefined;
    const Probe = () => {
      view = useList();
      return null;
    };

    mountProbe(root, <Probe />);
    await flush();
    act(() => applyVisibility(PLAYLIST_ID, true));

    expect(view?.data.playlists[0]?.isPublic).toBe(true);
    expect(queryCache.get<any>(DETAIL_KEY)?.isPublic).toBe(true);
    act(() => root.unmount());
    queryCache.delete(DETAIL_KEY);
  });
});

describe(SUITE_FAILED, () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it(T_RETRY, async () => {
    localStorage.clear();
    vi.resetModules();
    vi.useFakeTimers();
    const nextHooks = await import("./usePlaylists");
    const nextShared = await import("@/shared/api");
    const nextListMock = nextShared.api.listPlaylists as any;
    const retryError = new Error("edge challenge cancelled");
    nextListMock
      .mockReset()
      .mockRejectedValueOnce(retryError)
      .mockResolvedValue({ items: [basePlaylist] });
    const { root } = makeHost();
    let view: { data: { playlists: unknown[] }; error: unknown } | undefined;
    const Probe = () => {
      view = nextHooks.usePlaylistsList();
      return null;
    };

    await act(async () => {
      root.render(<Probe />);
      await vi.advanceTimersByTimeAsync(Number(0));
    });
    expect(view?.data.playlists).toHaveLength(0);
    expect(view?.error).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(Number(5_000));
    });
    expect(nextListMock).toHaveBeenCalledTimes(2);
    expect(view?.data.playlists).toHaveLength(1);
    act(() => root.unmount());
  });
});

describe(SUITE_SAVED, () => {
  it(T_SAVED, async () => {
    const savedEntry = {
      list: {
        playlists: [{ ...basePlaylist, title: "Saved" }],
        total: 1,
      },
      userId: OWNER_ID,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedEntry));
    vi.resetModules();
    const nextHooks = await import("./usePlaylists");
    const nextShared = await import("@/shared/api");
    const nextListMock = nextShared.api.listPlaylists as any;
    nextListMock.mockReset().mockResolvedValue({
      items: [{ ...basePlaylist, title: "From server" }],
    });
    const { root } = makeHost();
    const seen: string[] = [];
    const Probe = () => {
      const view = nextHooks.usePlaylistsList();
      seen.push(String(view.data.playlists[0]?.title ?? EMPTY_TITLE));
      return null;
    };

    mountProbe(root, <Probe />);
    expect(seen[0]).toBe("Saved");
    await flush();

    expect(seen.at(-1)).toBe("From server");
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? EMPTY_JSON);
    expect(stored.list.playlists[0].title).toBe("From server");
    act(() => root.unmount());
    localStorage.clear();
  });

  it(T_OTHER_ACCOUNT, async () => {
    const foreignEntry = {
      list: {
        playlists: [{ ...basePlaylist, title: "Not mine" }],
        total: 1,
      },
      userId: OWN_USER,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(foreignEntry));
    vi.resetModules();
    const nextHooks = await import("./usePlaylists");
    const nextShared = await import("@/shared/api");
    const nextListMock = nextShared.api.listPlaylists as any;
    nextListMock.mockReset().mockReturnValue(new Promise(() => undefined));
    const { root } = makeHost();
    let captured: unknown[] | undefined;
    const Probe = () => {
      const view = nextHooks.usePlaylistsList();
      captured ??= view.data.playlists;
      return null;
    };

    mountProbe(root, <Probe />);
    expect(captured).toHaveLength(0);
    act(() => root.unmount());
    localStorage.clear();
  });
});
