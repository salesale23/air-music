import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ current: null as object | null }));
vi.mock("./auth-session", () => ({ getAuthSession: () => session.current }));

import {
  heldEdgeKey,
  initEdgeKey,
  nextRefreshDelay,
  refreshEdgeKey,
} from "./edgeKey";

const KEY = "k".repeat(32);
const minute = 60_000;
const now = Date.parse("2026-11-08T12:00:00Z");

describe("edge key", () => {
  let stop: (() => void) | undefined;
  const handed: (string | null)[] = [];
  const signIn = () => {
    session.current = { accessToken: "a" };
  };
  const rotating = (minutes: number) => ({
    key: KEY,
    rotatesAt: new Date(Date.now() + minutes * minute).toISOString(),
  });

  beforeEach(() => {
    vi.useFakeTimers();
    handed.length = 0;
    (window as unknown as { airElectron: object }).airElectron = {
      setEdgeKey: (key: string | null) => handed.push(key),
    };
  });

  afterEach(() => {
    stop?.();
    stop = undefined;
    session.current = null;
    vi.useRealTimers();
  });

  it("refreshes two minutes before the rotation, within one and ten minutes", () => {
    const schedule: Array<[string, number]> = [
      ["2026-11-08T12:30:00Z", 10 * minute],
      ["2026-11-08T12:07:00Z", 5 * minute],
      ["2026-11-08T12:01:00Z", minute],
      ["soon", 10 * minute],
    ];
    for (const [rotation, delay] of schedule) {
      expect(nextRefreshDelay(rotation, now)).toBe(delay);
    }
  });

  it("asks for a key once signed in, hands it to the main process and keeps it fresh", async () => {
    signIn();
    const fetchKey = vi.fn(async () => rotating(30));
    stop = initEdgeKey(fetchKey);
    await vi.waitFor(() => expect(handed).toEqual([KEY]));
    expect(heldEdgeKey()).toBe(KEY);
    await vi.advanceTimersByTimeAsync(10 * minute);
    expect(fetchKey).toHaveBeenCalledTimes(2);
  });

  it("drops the key on sign-out and asks nothing while signed out", async () => {
    const fetchKey = vi.fn(async () => ({
      key: KEY,
      rotatesAt: new Date().toISOString(),
    }));
    stop = initEdgeKey(fetchKey);
    expect(await refreshEdgeKey()).toBe(false);
    expect(fetchKey).not.toHaveBeenCalled();
    expect(handed.at(-1)).toBeNull();
  });

  it("keeps the old key when the server has none and tries again later", async () => {
    signIn();
    let fail = false;
    const fetchKey = vi.fn(async () => {
      if (fail) throw new Error("503");
      return rotating(60);
    });
    stop = initEdgeKey(fetchKey);
    await vi.waitFor(() => expect(heldEdgeKey()).toBe(KEY));
    fail = true;
    expect(await refreshEdgeKey()).toBe(false);
    expect(heldEdgeKey()).toBe(KEY);
  });

  it("shares one request between callers", async () => {
    signIn();
    let release: (() => void) | undefined;
    const fetchKey = vi.fn(
      () =>
        new Promise<{ key: string; rotatesAt: string }>((resolve) => {
          release = () =>
            resolve({ key: KEY, rotatesAt: new Date().toISOString() });
        }),
    );
    stop = initEdgeKey(fetchKey);
    const again = refreshEdgeKey();
    release?.();
    expect(await again).toBe(true);
    expect(fetchKey).toHaveBeenCalledTimes(1);
  });
});
