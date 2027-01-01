import { create as makeStore } from "zustand";
import type { FriendsApi as FriendsBackend } from "../model/api";
import type {
  FriendEntry as FriendRecord,
  RequestEntry as RequestRecord,
} from "../model/types";
import type { LoadStatus as ListStatus } from "../ui/PersonList";
import type { IncomingItem as IncomingRequest } from "../ui/RequestsPane";

/**
 * Friends, incoming requests and outgoing requests.
 *
 * Every action is optimistic: the entry leaves its list at once, the server call runs under a
 * per-person lock, and a refusal restores the entry at its old position and reports through
 * onActionFailed. A successful accept leaves an "accepted" marker pinned at the top of the
 * incoming list for a few seconds so the UI can offer undo, which removes the friendship again.
 */
export interface FriendsState {
  friends: Array<FriendRecord>;
  friendsTotal: number;
  friendsCursor: string | null;
  friendsStatus: ListStatus;
  incoming: Array<IncomingRequest>;
  incomingTotal: number;
  outgoing: Array<RequestRecord>;
  requestsStatus: ListStatus;
  load(): Promise<void>;
  loadMoreFriends(): Promise<void>;
  refreshPresence(): Promise<void>;
  accept(userId: string): Promise<void>;
  undoAccept(userId: string): Promise<void>;
  decline(userId: string): Promise<void>;
  cancel(userId: string): Promise<void>;
  remove(userId: string): Promise<void>;
  reset(): void;
}

export const ACCEPT_UNDO_WINDOW_MS = 4500;

interface StoreCallbacks {
  onActionFailed?: () => void;
  onChanged?: () => void;
}

interface ListsSnapshot {
  friends: Array<FriendRecord>;
  friendsTotal: number;
  incoming: Array<IncomingRequest>;
  incomingTotal: number;
  outgoing: Array<RequestRecord>;
}

type InitialState = ListsSnapshot &
  Pick<FriendsState, "friendsCursor" | "friendsStatus" | "requestsStatus">;

function blankState(): InitialState {
  return {
    friends: [],
    friendsTotal: 0,
    friendsCursor: null,
    friendsStatus: "loading",
    incoming: [],
    incomingTotal: 0,
    outgoing: [],
    requestsStatus: "loading",
  };
}

/** copy of the list leaving out every entry the matcher accepts */
function without<T>(list: readonly T[], drop: (entry: T) => boolean): T[] {
  return list.filter((entry) => !drop(entry));
}

export function createFriendsStore(
  api: FriendsBackend,
  hooks: StoreCallbacks = {},
) {
  const busyIds = new Set<string>();
  const undoTimers = new Map<string, ReturnType<typeof setTimeout>>();
  let pagingMore = false;

  const notifyFailure = () => hooks.onActionFailed?.();
  const notifyChange = () => hooks.onChanged?.();

  return makeStore<FriendsState>()((write, read) => {
    const snapshot = (): ListsSnapshot => {
      const current = read();
      return {
        friends: current.friends,
        friendsTotal: current.friendsTotal,
        incoming: current.incoming,
        incomingTotal: current.incomingTotal,
        outgoing: current.outgoing,
      };
    };

    /**
     * Applies one optimistic change while the person is locked. First apply() rearranges the
     * lists; a refused request restores the saved snapshot and routes the failure to its hook.
     */
    const runLocked = async (
      userId: string,
      apply: () => void,
      request: () => Promise<unknown>,
      notify = false,
    ): Promise<boolean> => {
      if (busyIds.has(userId)) return false;
      busyIds.add(userId);
      const savepoint = snapshot();
      apply();
      try {
        await request();
        if (notify) notifyChange();
        return true;
      } catch {
        write({ ...savepoint });
        notifyFailure();
        return false;
      } finally {
        busyIds.delete(userId);
      }
    };

    const cancelUndoTimer = (userId: string) => {
      const timer = undoTimers.get(userId);
      if (timer !== undefined) clearTimeout(timer);
      undoTimers.delete(userId);
    };

    /** keeps the accepted marker at the top of the list for a few seconds before it slides away */
    const startUndoWindow = (userId: string) => {
      cancelUndoTimer(userId);
      undoTimers.set(
        userId,
        setTimeout(() => {
          undoTimers.delete(userId);
          write((draft) => ({
            incoming: without(
              draft.incoming,
              (item) => item.entry.user.id === userId,
            ),
          }));
        }, ACCEPT_UNDO_WINDOW_MS),
      );
    };

    return {
      ...blankState(),

      load: async () => {
        const current = read();
        write({
          friendsStatus:
            current.friends.length > 0 ? current.friendsStatus : "loading",
          requestsStatus:
            current.incoming.length + current.outgoing.length > 0
              ? current.requestsStatus
              : "loading",
        });

        const [friendsOutcome, incomingOutcome, outgoingOutcome] =
          await Promise.allSettled([
            api.listFriends(),
            api.listRequests("incoming"),
            api.listRequests("outgoing"),
          ]);

        write(() => {
          const delta: Partial<FriendsState> = {};
          if (friendsOutcome.status === "fulfilled") {
            delta.friends = friendsOutcome.value.items;
            delta.friendsTotal = friendsOutcome.value.total;
            delta.friendsCursor = friendsOutcome.value.nextCursor;
            delta.friendsStatus = "ready";
          } else {
            delta.friendsStatus = "failed";
          }

          if (
            incomingOutcome.status === "fulfilled" &&
            outgoingOutcome.status === "fulfilled"
          ) {
            const pinned = read().incoming.filter((item) => item.accepted);
            const pinnedIds = new Set(pinned.map((item) => item.entry.user.id));
            const newItems = incomingOutcome.value.items
              .filter((entry) => !pinnedIds.has(entry.user.id))
              .map((entry): IncomingRequest => ({ entry, accepted: false }));
            delta.incoming = [...pinned, ...newItems];
            delta.incomingTotal = incomingOutcome.value.total;
            delta.outgoing = outgoingOutcome.value.items;
            delta.requestsStatus = "ready";
          } else {
            delta.requestsStatus = "failed";
          }
          return delta;
        });
      },

      loadMoreFriends: async () => {
        const resume = read().friendsCursor;
        if (!resume || pagingMore) return;
        pagingMore = true;
        try {
          const batch = await api.listFriends(resume);
          write((draft) => {
            const listed = new Set(draft.friends.map((entry) => entry.user.id));
            const extras = batch.items.filter(
              (entry) => !listed.has(entry.user.id),
            );
            return {
              friends: [...draft.friends, ...extras],
              friendsTotal: batch.total,
              friendsCursor: batch.nextCursor,
            };
          });
        } catch {
          write({ friendsCursor: resume });
        } finally {
          pagingMore = false;
        }
      },

      refreshPresence: async () => {
        const batch = await api.listFriends().catch(() => null);
        if (!batch) return;
        const presence = new Map(
          batch.items.map((entry) => [entry.user.id, Boolean(entry.online)]),
        );
        write((draft) => ({
          friends: draft.friends.map((entry) => {
            if (!presence.has(entry.user.id)) return entry;
            return { ...entry, online: presence.get(entry.user.id) };
          }),
        }));
      },

      accept: async (userId) => {
        const pending = read().incoming.find(
          (item) => item.entry.user.id === userId && !item.accepted,
        );
        if (!pending) return;

        const provisional: FriendRecord = {
          user: pending.entry.user,
          since: new Date().toISOString(),
        };

        const landed = await runLocked(
          userId,
          () => {
            const draft = read();
            write({
              incoming: without(
                draft.incoming,
                (item) => item.entry.user.id === userId,
              ),
              incomingTotal: Math.max(0, draft.incomingTotal - 1),
              friends: [
                provisional,
                ...without(draft.friends, (entry) => entry.user.id === userId),
              ],
              friendsTotal: draft.friendsTotal + 1,
            });
          },
          async () => {
            const answer = await api.accept(userId);
            write((draft) => ({
              friends: draft.friends.map((entry) =>
                entry.user.id === userId
                  ? { ...entry, since: answer.since }
                  : entry,
              ),
            }));
          },
          true,
        );
        if (!landed) return;

        write((draft) => ({
          incoming: [
            { entry: pending.entry, accepted: true },
            ...draft.incoming,
          ],
        }));
        startUndoWindow(userId);
      },

      undoAccept: async (userId) => {
        const marked = read().incoming.some(
          (item) => item.entry.user.id === userId && item.accepted,
        );
        if (!marked) return;
        cancelUndoTimer(userId);
        await runLocked(
          userId,
          () => {
            const draft = read();
            write({
              incoming: without(
                draft.incoming,
                (item) => item.entry.user.id === userId,
              ),
              friends: without(
                draft.friends,
                (entry) => entry.user.id === userId,
              ),
              friendsTotal: Math.max(0, draft.friendsTotal - 1),
            });
          },
          () => api.remove(userId),
          true,
        );
      },

      decline: async (userId) => {
        const pending = read().incoming.some(
          (item) => item.entry.user.id === userId && !item.accepted,
        );
        if (!pending) return;
        await runLocked(
          userId,
          () => {
            const draft = read();
            write({
              incoming: without(
                draft.incoming,
                (item) => item.entry.user.id === userId,
              ),
              incomingTotal: Math.max(0, draft.incomingTotal - 1),
            });
          },
          () => api.decline(userId),
          true,
        );
      },

      cancel: async (userId) => {
        if (!read().outgoing.some((entry) => entry.user.id === userId)) return;
        await runLocked(
          userId,
          () => {
            const draft = read();
            write({
              outgoing: without(
                draft.outgoing,
                (entry) => entry.user.id === userId,
              ),
            });
          },
          () => api.cancel(userId),
        );
      },

      remove: async (userId) => {
        if (!read().friends.some((entry) => entry.user.id === userId)) return;
        await runLocked(
          userId,
          () => {
            const draft = read();
            write({
              friends: without(
                draft.friends,
                (entry) => entry.user.id === userId,
              ),
              friendsTotal: Math.max(0, draft.friendsTotal - 1),
            });
          },
          () => api.remove(userId),
          true,
        );
      },

      reset: () => {
        for (const timer of undoTimers.values()) clearTimeout(timer);
        undoTimers.clear();
        write(blankState());
      },
    };
  });
}

export type FriendsStore = ReturnType<typeof createFriendsStore>;
