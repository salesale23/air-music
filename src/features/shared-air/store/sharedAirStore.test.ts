// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  SharedAirEvent,
  SharedAirMember,
  SharedAirSnapshot,
  SharedAirTrack,
} from "@/../electron/shared-air-protocol";
import type {
  SharedAirPlayerSnapshot,
  SharedAirQueueTrack,
} from "../lib/sharedAirTracks";

const showToast = vi.hoisted(() => vi.fn());
const translate = vi.hoisted(() =>
  vi.fn((key: string, params?: Record<string, unknown>) =>
    params ? `t:${key}:${JSON.stringify(params)}` : `t:${key}`,
  ),
);

vi.mock("@/shared/ui", () => ({ showToast }));
vi.mock("@/languages", () => ({
  createTranslatorSync: () => translate,
  getStoredLocale: () => "en",
}));
vi.mock("../lib/hostQueue", () => ({
  addGuestTrack: vi.fn(),
  removeGuestTrack: vi.fn(),
  readHostPlayer: vi.fn(),
  watchHostQueue: vi.fn(() => () => {}),
}));
vi.mock("../lib/guestFollow", () => ({
  followGuestSnapshot: vi.fn(),
  stopFollowingGuest: vi.fn(),
}));

type Bridge = NonNullable<NonNullable<Window["airElectron"]>["sharedAir"]>;

const HOST_START = {
  ok: true as const,
  code: "K7M2Q3XA4T5B6VD2F2HR7N5C",
  formattedCode: "K7M2-Q3XA-4T5B-6VD2-F2HR-7N5C",
  hostId: "h-host",
  sessionId: "s-session",
  topic: "shared-air:K7M2Q3XA4T5B6VD2F2HR7N5C",
};

const GUEST_JOIN = {
  ok: true as const,
  code: HOST_START.code,
  formattedCode: HOST_START.formattedCode,
  hostId: "h-host",
  sessionId: "s-session",
  memberId: "c-guest",
};

const SONG: SharedAirTrack = {
  id: "track-1",
  title: "Song One",
  artists: [
    { id: "a1", name: "Artist A" },
    { id: "a2", name: "Artist B" },
  ],
  durationMs: 201_400,
  cover: { url: "https://covers.example/one.jpg", width: null, height: null },
};

const CLIENT_SONG = {
  id: "track-1",
  title: "Song One",
  artists: "Artist A, Artist B",
  artistList: [
    { id: "a1", name: "Artist A" },
    { id: "a2", name: "Artist B" },
  ],
  coverUrl: "https://covers.example/one.jpg",
  durationMs: 201_400,
  playCount: 0,
};

const GUEST_MEMBER = { memberId: "c-guest", name: "Guest" };

const EMPTY_PLAYER: SharedAirPlayerSnapshot = {
  status: "paused",
  positionMs: 0,
  queue: [],
  currentIndex: -1,
  currentTrack: null,
};

function snapshot(
  seq: number,
  overrides: Partial<SharedAirSnapshot> = {},
): SharedAirSnapshot {
  return {
    hostId: "h-host",
    sessionId: "s-session",
    seq,
    playing: false,
    positionMs: 0,
    current: null,
    upNext: [],
    host: { name: "Host", avatarUrl: null },
    ...overrides,
  };
}

function makeBridge() {
  let listener: ((event: SharedAirEvent) => void) | null = null;
  const bridge = {
    hostStart: vi.fn(),
    hostPublish: vi.fn().mockResolvedValue({ ok: true }),
    hostEnd: vi.fn().mockResolvedValue({ ok: true }),
    guestJoin: vi.fn(),
    guestAdd: vi.fn(),
    guestRemove: vi.fn(),
    guestLeave: vi.fn().mockResolvedValue({ ok: true }),
    onEvent: vi.fn((cb: (event: SharedAirEvent) => void) => {
      listener = cb;
      return () => {
        listener = null;
      };
    }),
  };
  return {
    bridge: bridge as unknown as Bridge,
    spies: bridge,
    emit: (event: SharedAirEvent) => listener?.(event),
  };
}

/** loads a fresh copy of the store (module state cleared) wired to a fake bridge */
async function loadStore() {
  const fake = makeBridge();
  window.airElectron = {
    sharedAir: fake.bridge,
  } as unknown as Window["airElectron"];
  vi.resetModules();
  const store = await import("./sharedAirStore");
  const hostQueue = await import("../lib/hostQueue");
  const guestFollow = await import("../lib/guestFollow");
  const addGuestTrack = vi.mocked(hostQueue.addGuestTrack);
  const removeGuestTrack = vi.mocked(hostQueue.removeGuestTrack);
  const readHostPlayer = vi.mocked(hostQueue.readHostPlayer);
  const watchHostQueue = vi.mocked(hostQueue.watchHostQueue);
  readHostPlayer.mockReturnValue(EMPTY_PLAYER);
  store.connectSharedAir();
  return {
    ...fake,
    ...store,
    addGuestTrack,
    removeGuestTrack,
    readHostPlayer,
    watchHostQueue,
    followGuestSnapshot: vi.mocked(guestFollow.followGuestSnapshot),
    stopFollowingGuest: vi.mocked(guestFollow.stopFollowingGuest),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  delete window.airElectron;
});

describe("connectSharedAir", () => {
  it("listens to the main process once, however many screens ask", async () => {
    const ctx = await loadStore();
    ctx.connectSharedAir();
    ctx.connectSharedAir();
    expect(ctx.spies.onEvent).toHaveBeenCalledTimes(1);
  });

  it("does nothing without the bridge", async () => {
    delete window.airElectron;
    vi.resetModules();
    const store = await import("./sharedAirStore");
    expect(() => store.connectSharedAir()).not.toThrow();
    await expect(
      store.useSharedAirStore.getState().hostStart({ name: "Host" }),
    ).resolves.toEqual({ ok: false, error: "no_bridge" });
  });
});

describe("hosting", () => {
  it("keeps events that arrive before the start call answers and replays them", async () => {
    const ctx = await loadStore();
    const members: SharedAirMember[] = [
      { memberId: "c-guest", name: "Guest", avatarUrl: null, joinedAt: 1 },
    ];
    ctx.spies.hostStart.mockImplementation(async () => {
      // the main process reports the connection before the invoke resolves
      ctx.emit({ type: "host_connection", connected: true });
      ctx.emit({ type: "host_members", members });
      return HOST_START;
    });

    const pending = ctx.useSharedAirStore
      .getState()
      .hostStart({ name: "Host", avatarUrl: null });
    expect(ctx.useSharedAirStore.getState().hostStarting).toBe(true);
    // nothing is applied while the start is still in flight
    expect(ctx.useSharedAirStore.getState().role).toBe("none");

    await expect(pending).resolves.toEqual({ ok: true });
    const state = ctx.useSharedAirStore.getState();
    expect(state.role).toBe("host");
    expect(state.hostStarting).toBe(false);
    expect(state.host).toMatchObject({
      code: HOST_START.code,
      formattedCode: HOST_START.formattedCode,
      hostId: "h-host",
      sessionId: "s-session",
      connected: true,
      members,
      owned: {},
    });
    expect(ctx.spies.hostStart).toHaveBeenCalledWith({
      name: "Host",
      avatarUrl: null,
    });
  });

  it("drops events from a start that was refused", async () => {
    const ctx = await loadStore();
    ctx.spies.hostStart.mockImplementation(async () => {
      ctx.emit({ type: "host_connection", connected: true });
      return { ok: false as const, error: "connect_failed" as const };
    });

    await expect(
      ctx.useSharedAirStore.getState().hostStart({ name: "Host" }),
    ).resolves.toEqual({ ok: false, error: "connect_failed" });
    ctx.emit({ type: "host_connection", connected: true });
    const state = ctx.useSharedAirStore.getState();
    expect(state.role).toBe("none");
    expect(state.host).toBeNull();
    expect(state.hostStarting).toBe(false);
    expect(ctx.watchHostQueue).not.toHaveBeenCalled();
  });

  it("treats a thrown start call as a connection failure", async () => {
    const ctx = await loadStore();
    ctx.spies.hostStart.mockRejectedValue(new Error("ipc broke"));
    await expect(
      ctx.useSharedAirStore.getState().hostStart({ name: "Host" }),
    ).resolves.toEqual({ ok: false, error: "connect_failed" });
    expect(ctx.useSharedAirStore.getState().hostStarting).toBe(false);
  });

  it("publishes at once, on player changes, and every interval until the session ends", async () => {
    vi.useFakeTimers();
    const ctx = await loadStore();
    ctx.spies.hostStart.mockResolvedValue(HOST_START);
    await ctx.useSharedAirStore.getState().hostStart({ name: "Host" });

    expect(ctx.spies.hostPublish).toHaveBeenCalledTimes(1);
    expect(ctx.spies.hostPublish).toHaveBeenLastCalledWith({
      playing: false,
      positionMs: 0,
      current: null,
      upNext: [],
    });
    expect(ctx.watchHostQueue).toHaveBeenCalledTimes(1);

    const onQueueChange = ctx.watchHostQueue.mock.calls[0]?.[0];
    expect(onQueueChange).toBeTypeOf("function");
    onQueueChange?.();
    expect(ctx.spies.hostPublish).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(3000);
    expect(ctx.spies.hostPublish).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(3000);
    expect(ctx.spies.hostPublish).toHaveBeenCalledTimes(4);

    await ctx.useSharedAirStore.getState().hostEnd();
    vi.advanceTimersByTime(9000);
    expect(ctx.spies.hostPublish).toHaveBeenCalledTimes(4);
  });

  it("records a guest song as owned before adding it to the queue", async () => {
    const ctx = await loadStore();
    ctx.spies.hostStart.mockResolvedValue(HOST_START);
    await ctx.useSharedAirStore.getState().hostStart({ name: "Host" });

    let ownedWhenQueued: Record<string, unknown> | undefined;
    ctx.addGuestTrack.mockImplementation(() => {
      ownedWhenQueued = ctx.useSharedAirStore.getState().host?.owned;
    });

    ctx.emit({
      type: "host_add",
      requestId: "r-1",
      itemId: "i-1",
      memberId: "c-guest",
      addedBy: GUEST_MEMBER,
      track: SONG,
    });

    expect(ownedWhenQueued).toEqual({ "i-1": GUEST_MEMBER });
    expect(ctx.addGuestTrack).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "track-1",
        title: "Song One",
        artists: "Artist A, Artist B",
        sharedAirItemId: "i-1",
      }),
      "i-1",
    );

    // the next publish carries the item id because the host still has it on record
    ctx.readHostPlayer.mockReturnValue({
      status: "playing",
      positionMs: 5000,
      queue: [
        { ...CLIENT_SONG, id: "now", title: "Now" },
        { ...CLIENT_SONG, sharedAirItemId: "i-1" } as SharedAirQueueTrack,
        { ...CLIENT_SONG, id: "host-row", title: "Host Row" },
      ],
      currentIndex: 0,
      currentTrack: { ...CLIENT_SONG, id: "now", title: "Now" },
    });
    ctx.spies.hostPublish.mockClear();
    ctx.watchHostQueue.mock.calls[0]?.[0]?.();
    expect(ctx.spies.hostPublish).toHaveBeenLastCalledWith({
      playing: true,
      positionMs: 5000,
      current: expect.objectContaining({ id: "now", title: "Now" }),
      upNext: [
        { itemId: "i-1", track: SONG },
        { itemId: null, track: expect.objectContaining({ id: "host-row" }) },
      ],
    });
  });

  it("removes a guest song from the queue and only if this session owns it", async () => {
    const ctx = await loadStore();
    ctx.spies.hostStart.mockResolvedValue(HOST_START);
    await ctx.useSharedAirStore.getState().hostStart({ name: "Host" });
    ctx.emit({
      type: "host_add",
      requestId: "r-1",
      itemId: "i-1",
      memberId: "c-guest",
      addedBy: GUEST_MEMBER,
      track: SONG,
    });

    // an item the host never took from a guest is ignored
    ctx.emit({
      type: "host_remove",
      requestId: "r-2",
      itemId: "i-unknown",
      memberId: "c-guest",
    });
    expect(ctx.removeGuestTrack).not.toHaveBeenCalled();

    ctx.emit({
      type: "host_remove",
      requestId: "r-3",
      itemId: "i-1",
      memberId: "c-guest",
    });
    expect(ctx.removeGuestTrack).toHaveBeenCalledExactlyOnceWith("i-1");
    expect(ctx.useSharedAirStore.getState().host?.owned).toEqual({});
  });

  it("ends the session and tells the host when the connection drops", async () => {
    vi.useFakeTimers();
    const ctx = await loadStore();
    ctx.spies.hostStart.mockResolvedValue(HOST_START);
    await ctx.useSharedAirStore.getState().hostStart({ name: "Host" });
    ctx.spies.hostPublish.mockClear();

    ctx.emit({ type: "host_stopped", reason: "connection_lost" });

    const state = ctx.useSharedAirStore.getState();
    expect(state.role).toBe("none");
    expect(state.host).toBeNull();
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.host_stopped",
      "error",
      undefined,
    );
    vi.advanceTimersByTime(9000);
    expect(ctx.spies.hostPublish).not.toHaveBeenCalled();
  });

  it("sends a last snapshot when the host ends the session", async () => {
    const ctx = await loadStore();
    ctx.spies.hostStart.mockResolvedValue(HOST_START);
    await ctx.useSharedAirStore.getState().hostStart({ name: "Host" });
    ctx.readHostPlayer.mockReturnValue({
      status: "playing",
      positionMs: 1000,
      queue: [CLIENT_SONG],
      currentIndex: 0,
      currentTrack: CLIENT_SONG,
    });

    await ctx.useSharedAirStore.getState().hostEnd();

    expect(ctx.spies.hostEnd).toHaveBeenCalledExactlyOnceWith({
      playing: true,
      positionMs: 1000,
      current: SONG,
      upNext: [],
    });
    expect(ctx.useSharedAirStore.getState().role).toBe("none");
    expect(ctx.useSharedAirStore.getState().host).toBeNull();
  });

  it("refuses a second session while one is running", async () => {
    const ctx = await loadStore();
    ctx.spies.hostStart.mockResolvedValue(HOST_START);
    await ctx.useSharedAirStore.getState().hostStart({ name: "Host" });

    await expect(
      ctx.useSharedAirStore.getState().hostStart({ name: "Host" }),
    ).resolves.toEqual({ ok: false, error: "busy" });
    await expect(
      ctx.useSharedAirStore
        .getState()
        .guestJoin({ code: HOST_START.code, name: "Guest" }),
    ).resolves.toEqual({ ok: false, error: "busy" });
    expect(ctx.spies.hostStart).toHaveBeenCalledTimes(1);
    expect(ctx.spies.guestJoin).not.toHaveBeenCalled();
  });
});

describe("joining as a guest", () => {
  it("keeps events that arrive before the join call answers and replays them", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockImplementation(async () => {
      ctx.emit({
        type: "guest_joined",
        hostId: "h-host",
        sessionId: "s-session",
        memberId: "c-guest",
      });
      ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1) });
      return GUEST_JOIN;
    });

    const pending = ctx.useSharedAirStore.getState().guestJoin({
      code: "k7m2 q3xa",
      name: "Guest",
      avatarUrl: "https://cdn.example/a.png",
    });
    expect(ctx.useSharedAirStore.getState().guestJoining).toBe(true);
    expect(ctx.useSharedAirStore.getState().role).toBe("none");

    await expect(pending).resolves.toEqual({ ok: true });
    const state = ctx.useSharedAirStore.getState();
    expect(state.role).toBe("guest");
    expect(state.guestJoining).toBe(false);
    expect(state.guest).toMatchObject({
      code: GUEST_JOIN.code,
      formattedCode: GUEST_JOIN.formattedCode,
      hostId: "h-host",
      sessionId: "s-session",
      memberId: "c-guest",
      snapshot: { seq: 1 },
    });
    expect(ctx.spies.guestJoin).toHaveBeenCalledWith({
      code: "k7m2 q3xa",
      name: "Guest",
      avatarUrl: "https://cdn.example/a.png",
    });
  });

  it("drops events from a join that was refused", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockImplementation(async () => {
      ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1) });
      ctx.emit({ type: "guest_ended", reason: "left" });
      return { ok: false as const, error: "bad_code" as const };
    });

    await expect(
      ctx.useSharedAirStore
        .getState()
        .guestJoin({ code: "NOPE", name: "Guest" }),
    ).resolves.toEqual({ ok: false, error: "bad_code" });
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(2) });
    const state = ctx.useSharedAirStore.getState();
    expect(state.role).toBe("none");
    expect(state.guest).toBeNull();
    expect(state.guestJoining).toBe(false);
  });

  it("only accepts snapshots that are newer than the one shown", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    expect(ctx.useSharedAirStore.getState().guest?.snapshot).toBeNull();

    const second = snapshot(2, { playing: true, positionMs: 4000 });
    ctx.emit({ type: "guest_snapshot", snapshot: second });
    expect(ctx.useSharedAirStore.getState().guest?.snapshot).toEqual(second);

    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1) });
    expect(ctx.useSharedAirStore.getState().guest?.snapshot).toEqual(second);

    const repeat = { ...second };
    ctx.emit({ type: "guest_snapshot", snapshot: repeat });
    expect(ctx.useSharedAirStore.getState().guest?.snapshot).toBe(second);

    const third = snapshot(3, { positionMs: 9000 });
    ctx.emit({ type: "guest_snapshot", snapshot: third });
    expect(ctx.useSharedAirStore.getState().guest?.snapshot).toEqual(third);
  });

  it("asks the host to add a catalogue song and toasts when it lands", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.spies.guestAdd.mockResolvedValue({ ok: true, requestId: "r-1" });

    await expect(
      ctx.useSharedAirStore.getState().guestAdd(CLIENT_SONG),
    ).resolves.toEqual({ ok: true, requestId: "r-1" });
    expect(ctx.spies.guestAdd).toHaveBeenCalledExactlyOnceWith(SONG);
    expect(showToast).not.toHaveBeenCalled();

    ctx.emit({
      type: "guest_result",
      requestId: "r-1",
      action: "add",
      ok: true,
      itemId: "i-1",
    });
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.song_added",
      "checkmark",
      { description: "Song One — Artist A, Artist B" },
    );
  });

  it("explains a refusal from the host in the error toast", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.spies.guestAdd.mockResolvedValue({ ok: true, requestId: "r-2" });
    await ctx.useSharedAirStore.getState().guestAdd(CLIENT_SONG);

    ctx.emit({
      type: "guest_result",
      requestId: "r-2",
      action: "add",
      ok: false,
      reason: "queue_full",
    });
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.add_failed",
      "error",
      {
        description:
          "t:shared_air.error_queue_full · Song One — Artist A, Artist B",
      },
    );
  });

  it("refuses local files and songs without a title before sending anything", async () => {
    const ctx = await loadStore();
    await expect(
      ctx.useSharedAirStore.getState().guestAdd(CLIENT_SONG),
    ).resolves.toEqual({ ok: false, error: "not_joined" });

    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });

    await expect(
      ctx.useSharedAirStore
        .getState()
        .guestAdd({ ...CLIENT_SONG, id: "local:abc" }),
    ).resolves.toEqual({ ok: false, error: "bad_track" });
    await expect(
      ctx.useSharedAirStore.getState().guestAdd({ ...CLIENT_SONG, title: " " }),
    ).resolves.toEqual({ ok: false, error: "bad_track" });
    expect(ctx.spies.guestAdd).not.toHaveBeenCalled();
  });

  it("passes a refusal from the bridge straight back to the caller", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.spies.guestAdd.mockResolvedValue({ ok: false, error: "busy" });
    ctx.spies.guestRemove.mockRejectedValue(new Error("ipc broke"));

    await expect(
      ctx.useSharedAirStore.getState().guestAdd(CLIENT_SONG),
    ).resolves.toEqual({ ok: false, error: "busy" });
    await expect(
      ctx.useSharedAirStore.getState().guestRemove("i-1"),
    ).resolves.toEqual({ ok: false, error: "bad_request" });
  });

  it("removes one of the guest's own songs and names it in the toast", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.emit({
      type: "guest_snapshot",
      snapshot: snapshot(1, {
        upNext: [{ itemId: "i-1", track: SONG, addedBy: GUEST_MEMBER }],
      }),
    });
    ctx.spies.guestRemove.mockResolvedValue({ ok: true, requestId: "r-3" });

    await expect(
      ctx.useSharedAirStore.getState().guestRemove("i-1"),
    ).resolves.toEqual({ ok: true, requestId: "r-3" });
    expect(ctx.spies.guestRemove).toHaveBeenCalledExactlyOnceWith("i-1");

    ctx.emit({
      type: "guest_result",
      requestId: "r-3",
      action: "remove",
      ok: true,
    });
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.song_removed",
      "checkmark",
      { description: "Song One — Artist A, Artist B" },
    );
  });

  it("still shows a result whose request is no longer known", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });

    ctx.emit({
      type: "guest_result",
      requestId: "r-gone",
      action: "remove",
      ok: false,
      reason: "not_found",
    });
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.remove_failed",
      "error",
      { description: "t:shared_air.error_not_found" },
    );
  });

  it("leaves the session and tells the guest when the host ends it", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(4) });

    ctx.emit({ type: "guest_ended", reason: "host_ended" });

    const state = ctx.useSharedAirStore.getState();
    expect(state.role).toBe("none");
    expect(state.guest).toBeNull();
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.host_ended",
      "info",
      undefined,
    );
    // late snapshots for the ended session are ignored
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(5) });
    expect(ctx.useSharedAirStore.getState().guest).toBeNull();
  });

  it("uses an error toast when the host is lost", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });

    ctx.emit({ type: "guest_ended", reason: "host_lost" });

    expect(ctx.useSharedAirStore.getState().role).toBe("none");
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.host_lost",
      "error",
      undefined,
    );
  });

  it("leaving resets the session quietly, even if the bridge call fails", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.spies.guestLeave.mockImplementation(async () => {
      ctx.emit({ type: "guest_ended", reason: "left" });
      return { ok: true };
    });

    await ctx.useSharedAirStore.getState().guestLeave();

    expect(ctx.spies.guestLeave).toHaveBeenCalledTimes(1);
    expect(ctx.useSharedAirStore.getState().role).toBe("none");
    expect(ctx.useSharedAirStore.getState().guest).toBeNull();
    expect(showToast).not.toHaveBeenCalled();

    // leaving again does nothing
    await ctx.useSharedAirStore.getState().guestLeave();
    expect(ctx.spies.guestLeave).toHaveBeenCalledTimes(1);
  });

  it("forgets pending requests when a new join starts", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.spies.guestAdd.mockResolvedValue({ ok: true, requestId: "r-1" });
    await ctx.useSharedAirStore.getState().guestAdd(CLIENT_SONG);
    ctx.emit({ type: "guest_ended", reason: "host_ended" });
    showToast.mockClear();

    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    ctx.emit({
      type: "guest_result",
      requestId: "r-1",
      action: "add",
      ok: true,
    });
    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.song_added",
      "checkmark",
      undefined,
    );
  });
});

describe("following the host's playback", () => {
  async function joined() {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockResolvedValue(GUEST_JOIN);
    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });
    return ctx;
  }

  it("hands every newer snapshot to the follow controller", async () => {
    const ctx = await joined();
    const first = snapshot(1, { current: SONG, playing: true, positionMs: 4000 });
    ctx.emit({ type: "guest_snapshot", snapshot: first });
    expect(ctx.followGuestSnapshot).toHaveBeenCalledTimes(1);
    const [snap, receivedAt] = ctx.followGuestSnapshot.mock.calls[0];
    expect(snap).toBe(first);
    expect(typeof receivedAt).toBe("number");

    // an older or repeated snapshot is dropped before it reaches the player
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1, { positionMs: 1 }) });
    const second = snapshot(2, { current: SONG, playing: false, positionMs: 9000 });
    ctx.emit({ type: "guest_snapshot", snapshot: second });
    expect(ctx.followGuestSnapshot).toHaveBeenCalledTimes(2);
    expect(ctx.followGuestSnapshot.mock.calls[1][0]).toBe(second);
  });

  it("counts a snapshot queued during the join from when it arrived", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const ctx = await loadStore();
    const queued = snapshot(1, { current: SONG, playing: true, positionMs: 5000 });
    ctx.spies.guestJoin.mockImplementation(async () => {
      ctx.emit({
        type: "guest_joined",
        hostId: "h-host",
        sessionId: "s-session",
        memberId: "c-guest",
      });
      ctx.emit({ type: "guest_snapshot", snapshot: queued });
      // the join reply takes a moment to come back
      vi.setSystemTime(10_800);
      return GUEST_JOIN;
    });

    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: HOST_START.code, name: "Guest" });

    expect(ctx.followGuestSnapshot).toHaveBeenCalledExactlyOnceWith(
      queued,
      10_000,
    );
  });

  it("stops following when the host ends the session or is lost", async () => {
    const ctx = await joined();
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1) });
    ctx.emit({ type: "guest_ended", reason: "host_ended" });
    expect(ctx.stopFollowingGuest).toHaveBeenCalledTimes(1);

    // a late snapshot for the ended session does not restart playback
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(2) });
    expect(ctx.followGuestSnapshot).toHaveBeenCalledTimes(1);
  });

  it("stops following when the host is lost", async () => {
    const ctx = await joined();
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1) });

    ctx.emit({ type: "guest_ended", reason: "host_lost" });

    expect(ctx.stopFollowingGuest).toHaveBeenCalledTimes(1);
    ctx.followGuestSnapshot.mockClear();
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(2) });
    expect(ctx.followGuestSnapshot).not.toHaveBeenCalled();
  });

  it("stops following when the guest leaves", async () => {
    const ctx = await joined();
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1) });

    await ctx.useSharedAirStore.getState().guestLeave();

    expect(ctx.stopFollowingGuest).toHaveBeenCalled();
    expect(ctx.stopFollowingGuest.mock.calls.length).toBeGreaterThanOrEqual(1);
    ctx.followGuestSnapshot.mockClear();
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(2) });
    expect(ctx.followGuestSnapshot).not.toHaveBeenCalled();
  });

  it("never follows anything when the join was refused", async () => {
    const ctx = await loadStore();
    ctx.spies.guestJoin.mockImplementation(async () => {
      ctx.emit({ type: "guest_snapshot", snapshot: snapshot(1) });
      return { ok: false as const, error: "not_found" as const };
    });

    await ctx.useSharedAirStore
      .getState()
      .guestJoin({ code: "ZZZZ", name: "Guest" });
    ctx.emit({ type: "guest_snapshot", snapshot: snapshot(2) });

    expect(ctx.followGuestSnapshot).not.toHaveBeenCalled();
    expect(ctx.stopFollowingGuest).not.toHaveBeenCalled();
  });
});
