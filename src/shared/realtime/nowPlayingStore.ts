import { create as makeStore } from "zustand";
import type { RealtimeClient as SocketClient } from "./realtimeClient";
import { RealtimeError as SocketError } from "./realtimeClient";
import type { NowPlaying as PlaybackState } from "./protocol";

type EpochMs = number;
type ListenerStatus = "loading" | "ready" | "private" | "failed";

type ListenerEntry = {
  status: ListenerStatus;
  online: boolean;
  nowPlaying: PlaybackState | null;
  /** local time the snapshot arrived: progress of a playing track counts on from here */
  receivedAt: EpochMs;
};

/**
 * Snapshot of what a single profile displays at this moment.
 * \`private\`: the owner hides their activity (or the profile) from this viewer.
 */
export type WatchedListener = ListenerEntry;

type WatchedMap = Record<string, ListenerEntry>;

export type NowPlayingStoreState = {
  listeners: WatchedMap;
};

// a watch the server never answered (timeout, a full watch list) is retried on this schedule
const RETRY_BACKOFF_MS = [2_000, 5_000, 15_000, 30_000];

type BlankFields = Omit<ListenerEntry, "receivedAt" | "status">;

const BLANK_FIELDS: BlankFields = {
  online: false,
  nowPlaying: null,
};

type BackoffSlot = {
  attempt: number;
  timer: ReturnType<typeof setTimeout> | null;
};

const isPrivateRefusal = (error: unknown): boolean =>
  error instanceof SocketError && error.code === "profile_private";

const isClosedSocket = (error: unknown): boolean =>
  error instanceof SocketError && error.code === "closed";

/**
 * Profiles watched by this desktop over the socket. Opening a profile twice still watches it once;
 * only the last viewer closing it sends \`np.unwatch\`. Every watch is re-asked after a reconnect; a
 * watch that failed gets re-asked with backoff, and while the socket is down each watch goes back
 * to \`loading\` (anything the server said before may be stale): none of them read as offline.
 */
export const createNowPlayingStore = (socket: SocketClient) => {
  const store = makeStore<NowPlayingStoreState>()(() => ({ listeners: {} }));
  /** how many components currently watch each profile */
  const watchers = new Map<string, number>();
  const backoffs = new Map<string, BackoffSlot>();

  const setEntry = (
    userId: string,
    next: Omit<ListenerEntry, "receivedAt">,
  ) => {
    const stamped = { ...next, receivedAt: Date.now() };
    store.setState((state) => ({
      listeners: { ...state.listeners, [userId]: stamped },
    }));
  };

  const clearBackoff = (userId: string) => {
    const slot = backoffs.get(userId);
    if (slot?.timer) clearTimeout(slot.timer);
    backoffs.delete(userId);
  };

  const scheduleRetry = (userId: string) => {
    const slot = backoffs.get(userId) ?? { attempt: 0, timer: null };
    if (slot.timer) clearTimeout(slot.timer);
    const lastIndex = RETRY_BACKOFF_MS.length - 1;
    const wait = RETRY_BACKOFF_MS[Math.min(slot.attempt, lastIndex)];
    slot.attempt += 1;
    slot.timer = setTimeout(() => {
      slot.timer = null;
      // once the socket opens again it re-asks on its own
      if (watchers.has(userId) && socket.state === "open") {
        void requestWatch(userId);
      }
    }, wait);
    backoffs.set(userId, slot);
  };

  const requestWatch = async (userId: string): Promise<void> => {
    try {
      const reply = await socket.request("np.watch", { userId });
      if (!watchers.has(userId)) return;
      clearBackoff(userId);
      setEntry(userId, {
        status: "ready",
        online: reply.online,
        nowPlaying: reply.nowPlaying,
      });
    } catch (error) {
      if (!watchers.has(userId)) return;
      if (isPrivateRefusal(error)) {
        clearBackoff(userId);
        setEntry(userId, { status: "private", ...BLANK_FIELDS });
        return;
      }
      setEntry(userId, { status: "failed", ...BLANK_FIELDS });
      // the socket dropped while the request was in flight: reopening re-asks on its own
      if (!isClosedSocket(error)) scheduleRetry(userId);
    }
  };

  socket.on("np.changed", ({ userId, online, nowPlaying }) => {
    if (!watchers.has(userId)) return;
    setEntry(userId, { status: "ready", online, nowPlaying });
  });

  socket.on("np.revoked", (event) => {
    if (!watchers.has(event.userId)) return;
    setEntry(event.userId, {
      status: "private",
      online: false,
      nowPlaying: null,
    });
  });

  // a fresh handshake means the server dropped every watch: ask for all of them again
  socket.onOpen(() => {
    for (const userId of watchers.keys()) {
      clearBackoff(userId);
      void requestWatch(userId);
    }
  });

  // socket gone: whatever is shown may be stale, so show loading until it answers again
  socket.onState((state) => {
    if (state === "open") return;
    for (const userId of watchers.keys()) {
      const entry = store.getState().listeners[userId];
      if (entry?.status !== "loading") {
        setEntry(userId, { status: "loading", ...BLANK_FIELDS });
      }
    }
  });

  const watch = (userId: string): (() => void) => {
    const current = watchers.get(userId) ?? 0;
    watchers.set(userId, current + 1);
    if (current === 0) {
      setEntry(userId, { status: "loading", ...BLANK_FIELDS });
      if (socket.state === "open") void requestWatch(userId);
    }
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      const left = (watchers.get(userId) ?? 1) - 1;
      if (left > 0) {
        watchers.set(userId, left);
        return;
      }
      watchers.delete(userId);
      clearBackoff(userId);
      store.setState((state) => {
        const remaining = { ...state.listeners };
        delete remaining[userId];
        return { listeners: remaining };
      });
      if (socket.state === "open") {
        socket.request("np.unwatch", { userId }).catch(() => {
          // the connection drop already clears every watch on the server side
        });
      }
    };
  };

  return { store, watch };
};
