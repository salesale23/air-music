import * as React from "react";
import {
  api as backendApi,
  getAuthSession,
  isLocalOnlyBaseUrl,
  toClientTrack,
  toContractTrack,
} from "@/shared/api";
import { usePlayerStore as usePlaybackStore } from "@/features/player/store/playerStore";
import { notifyLibraryChanged as broadcastLibraryChange } from "./usePlaylists";
import { createListenerSet } from "../lib/listenerSet";
import type { Track as LikedTrack } from "@/shared/types";

type LikedData = { tracks: LikedTrack[]; total: number };
type LikedView = { data: LikedData; isLoading: boolean; error: boolean };

const PAGE_SIZE = 100;
const EMPTY_LIKED_DATA: LikedData = { tracks: [], total: 0 };
const SERVER_SNAPSHOT: LikedView = {
  data: EMPTY_LIKED_DATA,
  isLoading: true,
  error: false,
};
const LOCAL_LIKES_STORAGE_KEY = "air_local_likes_v1";
const LOCAL_LIKES_CLAIMED_KEY = LOCAL_LIKES_STORAGE_KEY + ":claimed_by";
const RESOLVED_PROMISE: Promise<void> = Promise.resolve();

interface LikesStore {
  cache: LikedData;
  loaded: boolean;
  fetchedFromServer: boolean;
  loadFailed: boolean;
  request: Promise<void> | null;
  reloadQueued: boolean;
  cacheOwner: string | null | undefined;
}

const store: LikesStore = {
  cache: EMPTY_LIKED_DATA,
  loaded: false,
  fetchedFromServer: false,
  loadFailed: false,
  request: null,
  reloadQueued: false,
  cacheOwner: undefined,
};

const { emit: notifyListeners, subscribe: subscribeToLikes } =
  createListenerSet();
let view: LikedView = {
  data: store.cache,
  isLoading: true,
  error: false,
};

const pendingLikeOverrides = new Map<string, boolean>();
const requestedLikes = new Map<string, boolean>();
const inFlightLikes = new Set<string>();
type LikeWaiterRecord = {
  resolve: () => void;
  reject: (error: unknown) => void;
};
const likeWaitQueue = new Map<string, LikeWaiterRecord[]>();
const settledLikeEpoch = new Map<string, number>();
let likeEpoch = 0;

const currentOwner = () => getAuthSession()?.user?.id ?? null;

function toLikedData(tracks: LikedTrack[]): LikedData {
  return { tracks, total: tracks.length };
}

/** stand-in row for a song that was liked before its data arrived */
function placeholderTrack(id: string): LikedTrack {
  return {
    id,
    title: "",
    artists: "",
    artistId: undefined,
    coverUrl: "",
    durationMs: 0,
    playCount: 0,
  } as LikedTrack;
}

function composeView(isLoading: boolean): LikedView {
  const { cache, loadFailed } = store;
  if (pendingLikeOverrides.size === 0) {
    return { data: cache, isLoading, error: loadFailed };
  }
  const present = new Set<string>();
  const visible = cache.tracks.filter((track) => {
    if (pendingLikeOverrides.get(track.id) === false) return false;
    present.add(track.id);
    return true;
  });
  const placeholders: LikedTrack[] = [];
  pendingLikeOverrides.forEach((liked, id) => {
    if (!liked || present.has(id)) return;
    placeholders.unshift(placeholderTrack(id));
  });
  const merged = [...placeholders, ...visible];
  return { data: toLikedData(merged), isLoading, error: loadFailed };
}

function publishView(isLoading = false) {
  view = composeView(isLoading);
  notifyListeners();
}

function snapshot() {
  return view;
}

/** show the locally stored likes for an account (no server fetch) */
function showLocalLikes(owner: string | null) {
  store.cache = toLikedData(loadLocalLikes(owner));
  store.cacheOwner = owner;
  store.loaded = true;
  store.fetchedFromServer = false;
  store.loadFailed = false;
  publishView(false);
}

/** clears the optimistic likes the finished server fetchLikedData already confirms */
function pruneConfirmedOverrides(epochBaseline: number) {
  const clearable: string[] = [];
  pendingLikeOverrides.forEach((_liked, id) => {
    if (inFlightLikes.has(id)) return;
    const settledAt = settledLikeEpoch.get(id) ?? 0;
    if (settledAt > epochBaseline) return;
    clearable.push(id);
  });
  for (const id of clearable) {
    pendingLikeOverrides.delete(id);
    settledLikeEpoch.delete(id);
  }
}

async function pullLikedPages(
  owner: string | null,
  hasCached: boolean,
  epochBaseline: number,
) {
  const collected: LikedTrack[] = [];
  let pageCursor: string | undefined;
  for (;;) {
    const page = await backendApi.listLikedTracks(PAGE_SIZE, pageCursor);
    for (const { track, likedAt } of page.items) {
      collected.push({ ...toClientTrack(track), addedAt: likedAt });
    }
    pageCursor = page.nextCursor ?? undefined;
    if (currentOwner() !== owner) return;
    // a cold catalogue fills in page by page; stored likes are swapped in one go
    if (!hasCached) {
      store.cache = toLikedData([...collected]);
      store.cacheOwner = owner;
      publishView(false);
    }
    if (!pageCursor) break;
  }
  if (currentOwner() !== owner) return;
  store.cache = toLikedData(collected);
  store.cacheOwner = owner;
  saveLocalLikes(collected, owner);
  store.loaded = true;
  store.fetchedFromServer = true;
  store.loadFailed = false;
  pruneConfirmedOverrides(epochBaseline);
}

function fetchLikedData(force = false): Promise<void> {
  if (store.request) {
    if (force) store.reloadQueued = true;
    return store.request;
  }

  const owner = currentOwner();
  const localOnly = isLocalOnlyBaseUrl() || !getAuthSession()?.accessToken;
  const alreadyFresh = store.loaded && store.cacheOwner === owner && !force;

  if (localOnly) {
    if (alreadyFresh) return Promise.resolve();
    showLocalLikes(owner);
    return RESOLVED_PROMISE;
  }
  if (alreadyFresh) return Promise.resolve();

  const accountChanged = store.cacheOwner !== owner;
  if (accountChanged) {
    store.cache = toLikedData(loadLocalLikes(owner));
    store.cacheOwner = owner;
    store.fetchedFromServer = false;
  }
  // likes kept from the last successful fetchLikedData stay on screen while the server
  // copy refreshes; without them each page is shown as soon as it arrives
  const hasCached = store.cache.tracks.length > 0;
  const showLoading =
    !hasCached && (!store.loaded || store.loadFailed || accountChanged);
  store.loaded = hasCached;
  store.loadFailed = false;
  publishView(showLoading);

  const epochBaseline = likeEpoch;
  store.request = pullLikedPages(owner, hasCached, epochBaseline)
    .catch(() => {
      if (currentOwner() !== owner) return;
      if (!store.fetchedFromServer) {
        store.cache = toLikedData(loadLocalLikes(owner));
        store.cacheOwner = owner;
      }
      // an unfinished refresh is retried on the next visit; the error screen
      // (with Retry) only shows when there is nothing to display
      store.loaded = store.fetchedFromServer;
      store.loadFailed = store.cache.tracks.length === 0;
    })
    .finally(() => {
      store.request = null;
      publishView(false);
      if (!store.reloadQueued) return;
      store.reloadQueued = false;
      void fetchLikedData(true);
    });
  return store.request;
}

export const isTrackLikedNow = (trackId: string): boolean => {
  const override = pendingLikeOverrides.get(trackId);
  if (typeof override !== "undefined") return override;
  return store.cache.tracks.some((track) => track.id === trackId);
};

function resolveLikeWaiters(trackId: string, error?: unknown) {
  const pending = likeWaitQueue.get(trackId);
  if (!pending) return;
  likeWaitQueue.delete(trackId);
  const failed = error !== undefined;
  for (const waiter of pending) {
    if (failed) waiter.reject(error);
    else waiter.resolve();
  }
}

function locateKnownTrack(trackId: string): LikedTrack | undefined {
  const { currentTrack, queue } = usePlaybackStore.getState();
  if (currentTrack?.id === trackId) return currentTrack;
  return (
    queue.find((item) => item.id === trackId) ??
    store.cache.tracks.find((item) => item.id === trackId)
  );
}

async function sendLike(trackId: string, liked: boolean) {
  if (!liked) {
    await backendApi.unlikeTrack(trackId);
    return;
  }
  const known = locateKnownTrack(trackId);
  const likePayload = known ? toContractTrack(known) : undefined;
  await backendApi.likeTrack(trackId, likePayload);
}

/** stores the server-confirmed like state and mirrors it into the local likes */
function finishLikeSync(trackId: string, confirmedLiked: boolean) {
  requestedLikes.delete(trackId);
  inFlightLikes.delete(trackId);
  likeEpoch += 1;
  settledLikeEpoch.set(trackId, likeEpoch);
  pendingLikeOverrides.set(trackId, confirmedLiked);
  const owner = currentOwner();
  const known = locateKnownTrack(trackId);
  const rest = loadLocalLikes(owner).filter((track) => track.id !== trackId);
  if (confirmedLiked && known) rest.unshift(known);
  saveLocalLikes(rest, owner);
  publishView(false);
}

async function pushTrackLike(trackId: string, confirmed: boolean) {
  inFlightLikes.add(trackId);
  const localOnly = isLocalOnlyBaseUrl();
  let confirmedLiked = confirmed;

  if (localOnly) {
    const pendingLocal = requestedLikes.get(trackId);
    if (pendingLocal !== undefined) confirmedLiked = pendingLocal;
  }

  let sent = false;
  let syncFailure: unknown;
  try {
    let wanted = requestedLikes.get(trackId);
    while (wanted !== undefined && wanted !== confirmedLiked) {
      if (localOnly) {
        confirmedLiked = wanted;
        break;
      }
      sent = true;
      await sendLike(trackId, wanted);
      confirmedLiked = wanted;
      wanted = requestedLikes.get(trackId);
    }
  } catch (error) {
    syncFailure = error ?? new Error("like sync failed");
  }

  finishLikeSync(trackId, confirmedLiked);
  resolveLikeWaiters(trackId, syncFailure);
  if (sent) broadcastLibraryChange();
}

export const setTrackLiked = (
  trackId: string,
  liked: boolean,
): Promise<void> => {
  const settledPromise = new Promise<void>((resolve, reject) => {
    const queued = likeWaitQueue.get(trackId);
    const waiter = { resolve, reject };
    if (queued) queued.push(waiter);
    else likeWaitQueue.set(trackId, [waiter]);
  });
  const confirmedState = isTrackLikedNow(trackId);
  requestedLikes.set(trackId, liked);
  pendingLikeOverrides.set(trackId, liked);
  publishView(false);
  if (!inFlightLikes.has(trackId)) {
    void pushTrackLike(trackId, confirmedState);
  }
  return settledPromise;
};

export const toggleTrackLike = (
  trackId: string,
): {
  liked: boolean;
  settled: Promise<void>;
} => {
  const nextLiked = !isTrackLikedNow(trackId);
  return { liked: nextLiked, settled: setTrackLiked(trackId, nextLiked) };
};

export const reloadLikedTracks = (): Promise<void> => {
  return fetchLikedData(true);
};

/** temporarily pins a track's liked state and returns the undo function */
function applyOptimisticOverride(trackId: string, liked: boolean): () => void {
  const previous = pendingLikeOverrides.get(trackId);
  pendingLikeOverrides.set(trackId, liked);
  publishView(false);
  return () => {
    if (previous === undefined) pendingLikeOverrides.delete(trackId);
    else pendingLikeOverrides.set(trackId, previous);
    publishView(false);
  };
}

export const applyOptimisticLike = (trackId: string): (() => void) => {
  return applyOptimisticOverride(trackId, true);
};

export const applyOptimisticUnlike = (trackId: string): (() => void) => {
  return applyOptimisticOverride(trackId, false);
};

const hasWindow = typeof window !== "undefined";
if (hasWindow) {
  const refreshLiked = () => {
    void fetchLikedData(true);
  };
  window.addEventListener("library:changed", refreshLiked);
  window.addEventListener("auth:changed", refreshLiked);
}

/** re-reads the likes kept on this computer, e.g. after the userData cache restored them */
export const refreshLocalLikes = (): void => {
  if (store.request) {
    store.reloadQueued = true;
    return;
  }
  showLocalLikes(currentOwner());
};

export const loadLikedTracks = fetchLikedData;
export const subscribeLikedTracks = subscribeToLikes;

export const likedTracksSnapshot = (): {
  tracks: LikedTrack[];
  fromServer: boolean;
} => {
  return {
    tracks: view.data.tracks,
    fromServer: store.fetchedFromServer,
  };
};

function parseStoredLikes(raw: string | null): LikedTrack[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: LikedTrack[] = [];
    for (const entry of parsed) {
      if (!entry) continue;
      const id = (entry as LikedTrack).id;
      if (typeof id !== "string" || id.length === 0) continue;
      valid.push(entry as LikedTrack);
    }
    return valid;
  } catch {
    return [];
  }
}

function localLikesKey(owner: string | null): string {
  return owner
    ? LOCAL_LIKES_STORAGE_KEY + ":" + owner
    : LOCAL_LIKES_STORAGE_KEY;
}

function loadLocalLikes(owner?: string | null): LikedTrack[] {
  const resolvedOwner = owner === undefined ? null : owner;
  try {
    const key = localLikesKey(resolvedOwner);
    const saved = localStorage.getItem(key);
    if (saved !== null) return parseStoredLikes(saved);
    if (!resolvedOwner) return [];
    const claimedOwner = localStorage.getItem(LOCAL_LIKES_CLAIMED_KEY);
    if (claimedOwner && claimedOwner !== resolvedOwner) return [];
    // Likes kept before the account had its own list (or carried over from an older
    // build) live under the shared key. Claim them for this account once, so the
    // signed-in user sees them merged with anything liked since.
    const legacy = parseStoredLikes(localStorage.getItem(LOCAL_LIKES_STORAGE_KEY));
    if (legacy.length === 0) return [];
    localStorage.setItem(key, JSON.stringify(legacy));
    localStorage.setItem(LOCAL_LIKES_CLAIMED_KEY, resolvedOwner);
    return legacy;
  } catch {
    return [];
  }
}

function saveLocalLikes(tracks: LikedTrack[], owner?: string | null) {
  const resolvedOwner = owner === undefined ? null : owner;
  try {
    localStorage.setItem(localLikesKey(resolvedOwner), JSON.stringify(tracks));
  } catch {
    // storage full or blocked: the in-memory list still works
  }
}

export const useLikedTracks = (_params?: {
  limit?: number;
  offset?: number;
}) => {
  const state = React.useSyncExternalStore(
    subscribeToLikes,
    snapshot,
    () => SERVER_SNAPSHOT,
  );
  React.useEffect(() => {
    void fetchLikedData();
  }, []);
  return state;
};

export const useLikedTrackCount = () => {
  const { data: countData, isLoading } = useLikedTracks();
  return { data: countData.total, isLoading };
};
