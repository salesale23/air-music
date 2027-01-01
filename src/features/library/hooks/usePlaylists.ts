import {
  useEffect as useEff,
  useMemo as useMemoVal,
  useState as useS,
  useSyncExternalStore as useExternalStore,
} from "react";
import {
  api as client,
  getAuthSession as readSession,
  isLocalPlaylistId as isLocalId,
  isLocalOnlyBaseUrl as localOnlyBase,
  mediaUrl as mediaURL,
  toClientTrack as toTrack,
  type ApiUserPlaylistDetails as PlaylistDetails,
  type ApiUserPlaylistItem as PlaylistItem,
} from "@/shared/api";
import type { UserPlaylist as UserList } from "@/shared/contracts";
import { statusOf as statusFrom } from "@/features/connectivity";
import {
  createTranslatorSync as makeSyncTranslator,
  getStoredLocale as storedLocale,
} from "@/languages";
import { queryCache as queryStore } from "@/shared/cache/queryCache";
import type { Track as TrackModel } from "@/shared/types";
import {
  LOCAL_LIBRARY_PLAYLIST_ID as LOCAL_LIBRARY_ID,
  LOCAL_LIBRARY_TITLE as LOCAL_LIBRARY_NAME,
} from "@/shared/data/local-tracks";
import { createListenerSet as makeListenerSet } from "../lib/listenerSet";
import { useLocalPlaylistCovers as useLocalCovers } from "@/shared/storage/localPlaylistCovers";
import { normalizeTrackArtists as normalizeArtists } from "@/shared/api/track";

export interface LibraryPlaylistSummary {
  id: string;
  title: string;
  description: string | null;
  trackCount: number;
  coverUrl: string;
  coverUrls: string[];
  customCover: boolean;
  updatedAt: string;
  createdAt: string;
  revision: number;
  isPublic: boolean;
  author?: UserList["author"];
  sourcePlaylistId?: string | null;
}

export interface LibraryPlaylistDetail {
  id: string;
  ownerId: string;
  owner: PlaylistDetails["owner"];
  author: UserList["author"];
  title: string;
  description: string | null;
  trackCount: number;
  coverUrl: string;
  coverUrls: string[];
  customCover: boolean;
  revision: number;
  isPublic: boolean;
  tracks: TrackModel[];
  durationMs?: number;
  partial?: boolean;
}

const PAGE_BUDGET = 100;
const MOSAIC_LIMIT = 4;
const STORAGE_KEY = "air_playlists_list_v1";
const STALE_AFTER = 60_000;
const INITIAL_RETRY = 5_000;
const RETRY_CEILING = 60_000;
const MISSING_STATUS = 404;
const BLANK_LIST = { playlists: [], total: 0 } satisfies Listing;
const SERVER_SNAPSHOT = {
  data: BLANK_LIST,
  error: undefined as unknown,
  isLoading: true,
};

type Listing = { playlists: LibraryPlaylistSummary[]; total: number };
type ViewState = {
  data: Listing;
  error: unknown;
  isLoading: boolean;
};

const detailKey = (id: string) => `playlist:detail:${id}`;
const etagKey = (id: string) => `playlist:etag:${id}`;

let store: Listing = BLANK_LIST;
let everLoaded = false;
let inflight: Promise<void> | null = null;
let retryHandle: ReturnType<typeof setTimeout> | null = null;
let retryWait = 0;
let restored = false;
let lastChecked = 0;
let snapshot: ViewState = {
  data: store,
  error: undefined as unknown,
  isLoading: true,
};
const { emit: emitChange, subscribe: subscribeChange } = makeListenerSet();

function gatherCovers(items: PlaylistItem[]): string[] {
  const covers: string[] = [];
  for (const item of items) {
    const url = item.track.cover ? mediaURL(item.track.cover.url) : "";
    const fresh = url && !covers.includes(url);
    if (!fresh) continue;
    covers.push(url);
    if (covers.length === MOSAIC_LIMIT) break;
  }
  return covers;
}

const sessionUserId = () => readSession()?.user?.id ?? null;

function serverAvailable(): boolean {
  const session = readSession();
  return Boolean(session?.accessToken) || localOnlyBase();
}

function readStoredList(): Listing | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { userId?: string; list?: Listing };
    return saved.list ?? null;
  } catch {
    return null;
  }
}

function saveList(): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        userId: sessionUserId() ?? "local",
        list: store,
      }),
    );
  } catch {
    // without storage the in-memory list still serves this session
  }
}

function restoreFromStorage(): void {
  if (restored || typeof window === "undefined") return;
  restored = true;
  const saved = readStoredList();
  if (!saved) return;
  store = saved;
  snapshot = { data: store, error: undefined, isLoading: false };
}

function planRetry(): void {
  if (retryHandle) return;
  retryWait =
    retryWait > 0 ? Math.min(retryWait * 2, RETRY_CEILING) : INITIAL_RETRY;
  retryHandle = setTimeout(() => {
    retryHandle = null;
    void ensurePlaylists();
  }, retryWait);
}

function toSummary(playlist: UserList): LibraryPlaylistSummary {
  const ownCover = playlist.coverUrl ? mediaURL(playlist.coverUrl) : "";
  const remotes = playlist.coverUrls
    .map((url) => mediaURL(url))
    .filter(Boolean);
  const coverUrls = ownCover ? [ownCover] : remotes;
  return {
    ...playlist,
    coverUrl: coverUrls[0] ?? "",
    coverUrls,
    customCover: ownCover !== "",
  };
}

function setSnapshot(error?: unknown, isLoading = false): void {
  snapshot = { data: store, error, isLoading };
  emitChange();
}

const getSnapshot = () => snapshot;

export function rememberCreatedPlaylist(playlist: UserList) {
  const exists = store.playlists.some((entry) => entry.id === playlist.id);
  if (exists) return;
  store = {
    playlists: [toSummary(playlist), ...store.playlists],
    total: store.total + 1,
  };
  saveList();
  setSnapshot(snapshot.error);
}

export const notifyLibraryChanged = () => {
  window.dispatchEvent(new Event("library:changed"));
};

export function evictPlaylistFromCache(id: string) {
  store = {
    playlists: store.playlists.filter((entry) => entry.id !== id),
    total: Math.max(0, store.total - 1),
  };
  queryStore.delete(detailKey(id));
  queryStore.delete(etagKey(id));
  saveList();
  setSnapshot();
}

export function applyPlaylistVisibility(id: string, isPublic: boolean) {
  const updateVisibility = (entry: LibraryPlaylistSummary) =>
    entry.id === id ? { ...entry, isPublic } : entry;
  store = {
    ...store,
    playlists: store.playlists.map(updateVisibility),
  };

  const key = detailKey(id);
  const detail = queryStore.get<LibraryPlaylistDetail>(key);
  if (detail) queryStore.set(key, { ...detail, isPublic });

  saveList();
  setSnapshot(snapshot.error);
}

async function fetchAllPlaylists(): Promise<void> {
  const response = await client.listPlaylists();
  const playlists = response.items.map(toSummary);
  store = { playlists, total: playlists.length };
  everLoaded = true;
  lastChecked = Date.now();
  retryWait = 0;
  saveList();
}

function ensurePlaylists(force = false): Promise<void> {
  if (inflight) return inflight;

  if (!serverAvailable()) {
    restoreFromStorage();
    everLoaded = true;
    setSnapshot();
    return Promise.resolve();
  }
  if (everLoaded && !force) return Promise.resolve();

  restoreFromStorage();
  if (!everLoaded && store === BLANK_LIST) setSnapshot(undefined, true);

  let failure: unknown;
  inflight = fetchAllPlaylists()
    .catch((error) => {
      failure = error;
      if (everLoaded) return;
      if (!readStoredList()) store = BLANK_LIST;
      planRetry();
    })
    .finally(() => {
      inflight = null;
      setSnapshot(failure);
    });
  return inflight;
}

if (typeof window !== "undefined") {
  const onLibraryEvent = (event: Event) => {
    if (!serverAvailable()) {
      void ensurePlaylists(true);
      return;
    }
    if (event.type === "auth:changed") {
      const saved = readStoredList();
      store = saved ?? BLANK_LIST;
      setSnapshot(undefined, !saved);
    }
    void ensurePlaylists(true);
  };

  const revalidateIfStale = () => {
    const stale = Date.now() - lastChecked >= STALE_AFTER;
    if (!everLoaded || !stale) return;
    void ensurePlaylists(true);
  };

  window.addEventListener("focus", revalidateIfStale);
  window.addEventListener("library:changed", onLibraryEvent);
  window.addEventListener("auth:changed", onLibraryEvent);
}

function toPlaylistTrack(item: PlaylistItem): TrackModel {
  const base = normalizeArtists(toTrack(item.track));
  return {
    ...base,
    playlistItemId: item.id,
    addedAt: item.addedAt,
  };
}

function applyLocalCovers(
  list: Listing,
  covers: ReadonlyMap<string, string>,
): Listing {
  const hasAny = list.playlists.some((entry) => covers.get(entry.id));
  if (covers.size === 0 || !hasAny) return list;

  return {
    ...list,
    playlists: list.playlists.map((playlist) => {
      const localCover = covers.get(playlist.id);
      if (!localCover) return playlist;
      return {
        ...playlist,
        coverUrl: localCover,
        coverUrls: [localCover],
        customCover: true,
      };
    }),
  };
}

export function usePlaylistsList() {
  restoreFromStorage();
  const state = useExternalStore(
    subscribeChange,
    getSnapshot,
    () => SERVER_SNAPSHOT,
  );
  const localCovers = useLocalCovers();

  useEff(() => {
    void ensurePlaylists();
  }, []);

  const data = useMemoVal(
    () => applyLocalCovers(state.data, localCovers),
    [state.data, localCovers],
  );
  return data === state.data ? state : { ...state, data };
}

function buildDetail({
  playlist,
  owner,
  items,
  nextCursor,
}: PlaylistDetails): LibraryPlaylistDetail {
  const ownCover = playlist.coverUrl ? mediaURL(playlist.coverUrl) : "";
  const covers = ownCover ? [ownCover] : gatherCovers(items);
  return {
    id: playlist.id,
    ownerId: playlist.ownerId,
    owner,
    author: playlist.author ?? null,
    title: playlist.title,
    description: playlist.description,
    trackCount: playlist.trackCount,
    coverUrl: covers[0] ?? "",
    coverUrls: covers,
    customCover: ownCover !== "",
    revision: playlist.revision,
    isPublic: playlist.isPublic,
    tracks: items.map(toPlaylistTrack),
    durationMs: playlist.durationMs,
    ...(nextCursor !== null ? { partial: true } : {}),
  };
}

function localLibraryInfo(): LibraryPlaylistDetail {
  const translate = makeSyncTranslator(storedLocale());
  return {
    id: LOCAL_LIBRARY_ID,
    ownerId: "",
    owner: { username: null, displayName: "Air", avatarUrl: null },
    author: null,
    title: LOCAL_LIBRARY_NAME,
    description: translate("library.local_library_description"),
    trackCount: 0,
    coverUrl: "",
    coverUrls: [],
    customCover: false,
    revision: 0,
    isPublic: true,
    tracks: [],
    durationMs: 0,
  };
}

function applyCover(
  detail: LibraryPlaylistDetail | null,
  id: string | null,
  covers: ReadonlyMap<string, string>,
): LibraryPlaylistDetail | null {
  if (!detail || !id) return detail;
  const localCover = covers.get(id);
  if (!localCover) return detail;
  return {
    ...detail,
    coverUrl: localCover,
    coverUrls: [localCover],
    customCover: true,
  };
}

export function usePlaylist(id: string | null) {
  const isLocalLibrary = id === LOCAL_LIBRARY_ID;
  const cacheKey = id ? detailKey(id) : null;
  const cachedDetail = cacheKey
    ? queryStore.get<LibraryPlaylistDetail>(cacheKey)
    : undefined;

  const [detail, setDetail] = useS<LibraryPlaylistDetail | null>(
    cachedDetail ?? null,
  );
  const [failure, setFailure] = useS<unknown>();
  const [loading, setLoading] = useS(!cachedDetail && Boolean(id));
  const localCovers = useLocalCovers();
  const shown = useMemoVal(
    () => applyCover(detail, id, localCovers),
    [detail, id, localCovers],
  );

  useEff(() => {
    if (isLocalLibrary) {
      setDetail(localLibraryInfo());
      setFailure(undefined);
      setLoading(false);
      return;
    }
    if (!id || !cacheKey) {
      setDetail(null);
      setLoading(false);
      return;
    }

    let live = true;

    if (isLocalId(id)) {
      const loadLocal = async (save: boolean) => {
        try {
          const response = await client.readUserPlaylist(id);
          if (!live) return;
          if (!response.notModified) {
            const next = buildDetail(response);
            if (save) queryStore.set(cacheKey, next);
            setDetail(next);
          }
          if (save) setFailure(undefined);
        } catch (loadError) {
          if (save && live) setFailure(loadError);
        } finally {
          if (save && live) setLoading(false);
        }
      };

      void loadLocal(true);
      const refreshLocal = () => {
        void loadLocal(false);
      };
      window.addEventListener("library:changed", refreshLocal);
      return () => {
        live = false;
        window.removeEventListener("library:changed", refreshLocal);
      };
    }

    const initial = queryStore.get<LibraryPlaylistDetail>(cacheKey);
    if (initial) {
      setDetail(initial);
      setLoading(false);
    } else {
      setDetail(null);
      setLoading(true);
    }

    const tagKey = etagKey(id);
    let complete = false;

    const fetchFirstPage = async () => {
      try {
        const response = await client.readUserPlaylist(id, {
          limit: PAGE_BUDGET,
        });
        if (!live || complete || response.notModified) return;
        setDetail(buildDetail(response));
        setLoading(false);
      } catch {
        // the complete read below owns error reporting
      }
    };

    const fetchDetail = async (background = false) => {
      const cachedNow = queryStore.get<LibraryPlaylistDetail>(cacheKey);
      if (!background && !cachedNow) setLoading(true);
      const etag = cachedNow ? queryStore.get<string>(tagKey) : undefined;

      try {
        const response = await client.readUserPlaylist(id, { etag });
        if (!live) return;
        complete = true;
        if (response.notModified) return;

        const next = buildDetail(response);
        queryStore.set(cacheKey, next);
        if (response.etag) queryStore.set(tagKey, response.etag);
        else queryStore.delete(tagKey);
        setDetail(next);
        setFailure(undefined);
      } catch (loadError) {
        if (!live) return;
        if (statusFrom(loadError) === MISSING_STATUS) {
          complete = true;
          queryStore.delete(cacheKey);
          queryStore.delete(tagKey);
          setDetail(null);
        }
        setFailure(loadError);
      } finally {
        if (live) setLoading(false);
      }
    };

    if (!initial) void fetchFirstPage();
    void fetchDetail(Boolean(initial));

    const onRefresh = () => {
      void fetchDetail(true);
    };
    window.addEventListener("library:changed", onRefresh);
    return () => {
      live = false;
      window.removeEventListener("library:changed", onRefresh);
    };
  }, [id, cacheKey, isLocalLibrary]);

  if (isLocalLibrary) {
    return {
      data: localLibraryInfo(),
      error: undefined,
      isLoading: false,
    };
  }
  return { data: shown, error: failure, isLoading: loading };
}
