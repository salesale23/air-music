import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import type { FriendsApi as Api } from "../model/api";
import type {
  FriendEntry as Friend,
  RequestEntry as Request,
} from "../model/types";
import { createFriendsStore as createStore } from "./friendsStore";

const DEFAULT_SINCE = "2026-01-01T00:00:00Z";
const REQUESTED_AT = "2026-11-20T00:00:00Z";
const ACCEPTED_AT = "2026-11-21T10:00:00Z";

const personOf = (id: string) => ({ displayName: id, username: id, id });

const makeFriend = (id: string, since = DEFAULT_SINCE): Friend => ({
  since,
  user: personOf(id),
});

const makeRequest = (id: string): Request => ({
  createdAt: REQUESTED_AT,
  user: personOf(id),
});

const friendsPage = () => ({
  total: 2,
  nextCursor: null,
  items: [makeFriend("a"), makeFriend("b")],
});

const requestsPage = (direction: string) => {
  const incoming = direction === "incoming";
  return {
    total: incoming ? 2 : 1,
    nextCursor: null,
    items: incoming ? [makeRequest("x"), makeRequest("y")] : [makeRequest("z")],
  };
};

function stubApi(overrides: Partial<Api> = {}): Api {
  return {
    listFriends: vi.fn(async () => friendsPage()),
    listRequests: vi.fn(async (direction: string) => requestsPage(direction)),
    accept: vi.fn(async () => ({ since: ACCEPTED_AT })),
    decline: vi.fn(() => Promise.resolve(undefined)),
    cancel: vi.fn(() => Promise.resolve(undefined)),
    remove: vi.fn(() => Promise.resolve(undefined)),
    ...overrides,
  };
}

async function bootStore(api: Api, hooks = {}) {
  const client = createStore(api, hooks);
  await client.getState().load();
  return client;
}

const idsOf = (entries: { user: { id: string } }[]) =>
  entries.map((entry) => entry.user.id);

const timesCalled = (spy: unknown, count: number) =>
  expect((spy as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(
    count,
  );

const SUITE = "friends store";
const T_LOAD = "loads friends and both request lists";
const T_FAILED_LOAD = "marks a failed load without wiping what was shown";
const T_ACCEPT = "accepts at once and drops the request immediately";
const T_ACCEPT_ROLLBACK =
  "rolls an accept back and tells the user when it fails";
const T_DECLINE_ROLLBACK =
  "declines, cancels and removes instantly and puts them back on failure";
const T_DECLINE_OK = "applies a successful decline, cancel and remove";
const T_SECOND_PRESS =
  "ignores a second press while the first is still running";
const T_NEXT_PAGE = "loads the next page of friends without repeating anyone";

describe(SUITE, () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it(T_LOAD, async () => {
    const client = await bootStore(stubApi());
    const view = client.getState();
    expect(idsOf(view.friends)).toEqual(["a", "b"]);
    expect(view.friendsTotal).toBe(2);
    expect(view.incoming.map((row) => row.entry.user.id)).toEqual(["x", "y"]);
    expect(view.incomingTotal).toBe(2);
    expect(idsOf(view.outgoing)).toEqual(["z"]);
    expect(view.friendsStatus).toBe("ready");
    expect(view.requestsStatus).toBe("ready");
  });

  it(T_FAILED_LOAD, async () => {
    const api = stubApi();
    const client = await bootStore(api);
    api.listFriends = vi.fn(() => Promise.reject(new Error("down")));
    await client.getState().load();
    expect(client.getState().friendsStatus).toBe("failed");
    expect(idsOf(client.getState().friends)).toEqual(["a", "b"]);
  });

  it(T_ACCEPT, async () => {
    const onChanged = vi.fn();
    const api = stubApi();
    const client = await bootStore(api, { onChanged });
    const pending = client.getState().accept("x");
    const mid = client.getState();
    expect(mid.incoming.map((row) => row.entry.user.id)).toEqual(["y"]);
    expect(idsOf(mid.friends)[0]).toBe("x");
    expect(mid.friendsTotal).toBe(3);
    expect(mid.incomingTotal).toBe(1);
    await pending;
    expect(client.getState().friends[0]?.since).toBe(ACCEPTED_AT);
    timesCalled(onChanged, 1);
  });

  it(T_ACCEPT_ROLLBACK, async () => {
    const onFailure = vi.fn();
    const client = await bootStore(
      stubApi({
        accept: vi.fn(async () => {
          throw new Error("no");
        }),
      }),
      { onActionFailed: onFailure },
    );
    await client.getState().accept("x");
    const view = client.getState();
    expect(view.incoming[0]).toMatchObject({
      accepted: false,
      entry: { user: { id: "x" } },
    });
    expect(idsOf(view.friends)).toEqual(["a", "b"]);
    expect(view.friendsTotal).toBe(2);
    expect(view.incomingTotal).toBe(2);
    timesCalled(onFailure, 1);
  });

  it(T_DECLINE_ROLLBACK, async () => {
    const onFailure = vi.fn();
    const refuse = vi.fn(() => Promise.reject(new Error("no")));
    const client = await bootStore(
      stubApi({ remove: refuse, cancel: refuse, decline: refuse }),
      { onActionFailed: onFailure },
    );
    await client.getState().decline("y");
    await client.getState().cancel("z");
    await client.getState().remove("a");
    const view = client.getState();
    expect(view.incoming.map((row) => row.entry.user.id)).toEqual(["x", "y"]);
    expect(idsOf(view.outgoing)).toEqual(["z"]);
    expect(idsOf(view.friends)).toEqual(["a", "b"]);
    expect(view.friendsTotal).toBe(2);
    timesCalled(onFailure, 3);
  });

  it(T_DECLINE_OK, async () => {
    const client = await bootStore(stubApi());
    await client.getState().decline("x");
    await client.getState().cancel("z");
    await client.getState().remove("b");
    const view = client.getState();
    expect(view.incoming.map((row) => row.entry.user.id)).toEqual(["y"]);
    expect(view.incomingTotal).toBe(1);
    expect(view.outgoing).toEqual([]);
    expect(idsOf(view.friends)).toEqual(["a"]);
    expect(view.friendsTotal).toBe(1);
  });

  it(T_SECOND_PRESS, async () => {
    const api = stubApi();
    const client = await bootStore(api);
    await Promise.all([
      client.getState().accept("x"),
      client.getState().accept("x"),
    ]);
    timesCalled(api.accept, 1);
  });

  it(T_NEXT_PAGE, async () => {
    const pageFor = (cursor?: string) =>
      cursor
        ? {
            items: [makeFriend("b"), makeFriend("c")],
            nextCursor: null,
            total: 3,
          }
        : {
            items: [makeFriend("a"), makeFriend("b")],
            nextCursor: "next",
            total: 3,
          };
    const api = stubApi({
      listFriends: vi.fn(async (cursor?: string) => pageFor(cursor)),
    });
    const client = await bootStore(api);
    await client.getState().loadMoreFriends();
    expect(idsOf(client.getState().friends)).toEqual(["a", "b", "c"]);
    expect(client.getState().friendsCursor).toBeNull();
    await client.getState().loadMoreFriends();
    timesCalled(api.listFriends, 2);
  });
});
