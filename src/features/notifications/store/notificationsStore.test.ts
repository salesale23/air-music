import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Notification } from "@/shared/contracts";

const api = vi.hoisted(() => ({
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  markNotificationsRead: vi.fn(),
}));
vi.mock("@/shared/api", () => ({ api }));

import { useNotificationsStore } from "./notificationsStore";

const CREATED = "2026-11-26T10:00:00.000Z";
const READ = "2026-11-26T11:00:00.000Z";

function note(id: string, readAt: string | null = null): Notification {
  return {
    id,
    kind: "friend_request",
    actor: { id: `u-${id}`, username: id, displayName: id, avatarUrl: null },
    readAt,
    createdAt: CREATED,
  };
}

function page(items: Notification[], unreadCount: number) {
  return { items, nextCursor: null, unreadCount };
}

const ids = () => useNotificationsStore.getState().items.map((i) => i.id);
const store = () => useNotificationsStore.getState();
const seed = (items: Notification[], unreadCount: number) =>
  useNotificationsStore.setState({ items, unreadCount });

describe("notifications store", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.markNotificationRead.mockResolvedValue(undefined);
    api.markNotificationsRead.mockResolvedValue(undefined);
    useNotificationsStore.getState().reset();
  });

  it("keeps the unread ones of the newest page as toasts", async () => {
    api.listNotifications.mockResolvedValue(
      page([note("a"), note("b", READ), note("c")], 5),
    );
    await store().load();
    expect(ids()).toEqual(["a", "c"]);
    expect(store().unreadCount).toBe(5);
  });

  it("keeps what is on screen when the server is not reachable", async () => {
    seed([note("a")], 1);
    api.listNotifications.mockRejectedValue(new Error("offline"));
    await store().load();
    expect(ids()).toEqual(["a"]);
  });

  it("puts a pushed notification on top, once", () => {
    seed([note("a")], 1);
    store().receive(note("b"), 2);
    store().receive(note("b"), 2);
    expect(ids()).toEqual(["b", "a"]);
    expect(store().unreadCount).toBe(2);
  });

  it("reads one on the server when its toast closes", async () => {
    seed([note("a"), note("b")], 2);
    await store().close("a");
    expect(ids()).toEqual(["b"]);
    expect(store().unreadCount).toBe(1);
    expect(api.markNotificationRead).toHaveBeenCalledWith("a");
  });

  it("does not bring a closed one back, even when the server has not read it yet", async () => {
    seed([note("a"), note("b")], 2);
    api.markNotificationRead.mockRejectedValueOnce(new Error("offline"));
    await store().close("a");
    api.listNotifications.mockResolvedValue(page([note("a"), note("b")], 2));
    await store().load();
    store().receive(note("a"), 2);
    expect(ids()).toEqual(["b"]);
    expect(store().unreadCount).toBe(1);
  });

  it("brings the next page when the last toast closes and more are unread", async () => {
    seed([note("a")], 3);
    api.listNotifications.mockResolvedValue(page([note("b"), note("c")], 2));
    await store().close("a");
    await vi.waitFor(() => expect(ids()).toEqual(["b", "c"]));
  });

  it("closes all at once and reads them all on the server", async () => {
    seed([note("a"), note("b")], 40);
    await store().closeAll();
    expect(ids()).toEqual([]);
    expect(store().unreadCount).toBe(0);
    expect(api.markNotificationsRead).toHaveBeenCalledTimes(1);
  });

  it("closes only notifications belonging to the given actor", async () => {
    const other = note("b");
    seed([note("a"), { ...other, actor: { ...other.actor, id: "other" } }], 2);
    store().closeForActor("u-a");
    await vi.waitFor(() => expect(ids()).toEqual(["b"]));
    expect(store().unreadCount).toBe(1);
    expect(api.markNotificationRead).toHaveBeenCalledWith("a");
  });
});
