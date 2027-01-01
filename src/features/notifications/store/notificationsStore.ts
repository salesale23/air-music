import { create } from "zustand";
import { api } from "@/shared/api";
import type { Notification } from "@/shared/contracts";

/**
 * Unread notifications waiting to be shown. Each one becomes a persistent
 * toast; closing the toast marks it read on the server. Dismissals are
 * remembered locally for the rest of the session so a slow server cannot
 * resurrect a card the user just closed (they reappear on a later start
 * if the server never recorded the read).
 */
export interface NotificationsState {
  items: Notification[];
  unreadCount: number;
  load: () => Promise<void>;
  receive: (notification: Notification, unreadCount: number) => void;
  close: (id: string) => Promise<void>;
  closeForActor: (actorId: string) => Promise<void>;
  closeAll: () => Promise<void>;
  reset: () => void;
}

const PAGE_SIZE = 30;
const blank = (): Pick<NotificationsState, "items" | "unreadCount"> => ({
  items: [],
  unreadCount: 0,
});

/** Ids dismissed this session, keyed in dismissal order. */
const dismissed = new Map<string, true>();

function upsert(list: Notification[], incoming: Notification): Notification[] {
  const byId = new Map(list.map((entry) => [entry.id, entry]));
  byId.set(incoming.id, incoming);
  return [...byId.values()];
}

export const useNotificationsStore = create<NotificationsState>()((set, get) => ({
  ...blank(),

  load: async () => {
    let page: Awaited<ReturnType<typeof api.listNotifications>>;
    try {
      page = await api.listNotifications({ limit: PAGE_SIZE });
    } catch {
      return; // offline: keep whatever is on screen
    }
    const fresh = page.items.filter(
      (entry) => entry.readAt === null && !dismissed.has(entry.id),
    );
    const alreadyGone = page.items.filter(
      (entry) => entry.readAt === null && dismissed.has(entry.id),
    ).length;
    set({
      items: fresh,
      unreadCount: Math.max(fresh.length, page.unreadCount - alreadyGone),
    });
  },

  receive: (notification, unreadCount) => {
    if (dismissed.has(notification.id)) return;
    set((state) => {
      const items = upsert(state.items, notification);
      // The pushed entry is the newest; move it to the front explicitly.
      const ordered = [notification, ...items.filter((e) => e.id !== notification.id)];
      return {
        items: ordered,
        unreadCount: Math.max(unreadCount, ordered.length),
      };
    });
  },

  close: async (id) => {
    const { items, unreadCount } = get();
    if (!items.some((entry) => entry.id === id)) return;
    dismissed.set(id, true);
    const remaining = items.filter((entry) => entry.id !== id);
    const left = Math.max(remaining.length, unreadCount - 1);
    set({ items: remaining, unreadCount: left });
    try {
      await api.markNotificationRead(id);
    } catch {
      // still unread server-side; it returns on a future start, not this one
    }
    if (remaining.length === 0 && left > 0) void get().load();
  },

  closeForActor: async (actorId) => {
    const targets = get().items.filter((entry) => entry.actor.id === actorId);
    await Promise.all(targets.map((entry) => get().close(entry.id)));
  },

  closeAll: async () => {
    const { items } = get();
    if (items.length === 0) return;
    for (const entry of items) dismissed.set(entry.id, true);
    set(blank());
    try {
      await api.markNotificationsRead();
    } catch {
      // same recovery as a single close: next start shows them again
    }
  },

  reset: () => {
    dismissed.clear();
    set(blank());
  },
}));