import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  SharedAirSnapshot,
  SharedAirTrack,
} from "@/../electron/shared-air-protocol";

const engine = vi.hoisted(() => ({
  followHost: vi.fn(),
  stopFollowingHost: vi.fn(),
  onFollowError: undefined as ((info: { trackId: string }) => void) | undefined,
}));
const showToast = vi.hoisted(() => vi.fn());
const translate = vi.hoisted(() => vi.fn((key: string) => `t:${key}`));

vi.mock("@/shared/ui", () => ({ showToast }));
vi.mock("@/languages", () => ({
  createTranslatorSync: () => translate,
  getStoredLocale: () => "en",
}));
vi.mock("@/features/player/engine/playerEngine", () => ({
  playerEngine: engine,
}));

import { followGuestSnapshot, stopFollowingGuest } from "./guestFollow";

function song(id: string, title = `Song ${id}`): SharedAirTrack {
  return {
    id,
    title,
    artists: [
      { id: "a1", name: "Artist A" },
      { id: "a2", name: "Artist B" },
    ],
    durationMs: 201_400,
    cover: {
      url: `https://covers.example/${id}.jpg`,
      width: null,
      height: null,
    },
  };
}

function snapshot(
  overrides: Partial<SharedAirSnapshot> = {},
): SharedAirSnapshot {
  return {
    hostId: "h-host",
    sessionId: "s-session",
    seq: 1,
    playing: true,
    positionMs: 0,
    current: null,
    upNext: [],
    host: { name: "Host", avatarUrl: null },
    ...overrides,
  };
}

function lastUpdate() {
  const calls = engine.followHost.mock.calls;
  return calls[calls.length - 1][0] as {
    current: { id: string; title: string; artists: string } | null;
    upNext: Array<{ id: string }>;
    positionMs: number;
    playing: boolean;
  };
}

beforeEach(() => {
  stopFollowingGuest();
  engine.followHost.mockClear();
  engine.stopFollowingHost.mockClear();
  engine.onFollowError = undefined;
  showToast.mockClear();
  translate.mockClear();
});

describe("following the host as a guest", () => {
  it("plays the host's current song and queue, moved on by the time the snapshot took to arrive", () => {
    const now = 100_000;
    vi.spyOn(Date, "now").mockReturnValue(now);
    const current = song("host-1", "Song One");
    const next = song("host-2");

    followGuestSnapshot(
      snapshot({
        current,
        upNext: [{ itemId: "i-1", track: next, addedBy: null }],
        positionMs: 5_000,
        playing: true,
      }),
      now - 700,
    );

    const update = lastUpdate();
    expect(update.positionMs).toBe(5_700);
    expect(update.playing).toBe(true);
    expect(update.current).toMatchObject({
      id: "host-1",
      title: "Song One",
      artists: "Artist A, Artist B",
      durationMs: 201_400,
      coverUrl: "https://covers.example/host-1.jpg",
    });
    expect(update.upNext).toMatchObject([
      { id: "host-2", title: "Song host-2", artists: "Artist A, Artist B" },
    ]);
    vi.restoreAllMocks();
  });

  it("assumes the default receive time when none is given", () => {
    const now = 50_000;
    vi.spyOn(Date, "now").mockReturnValue(now);
    followGuestSnapshot(
      snapshot({ current: song("host-1"), positionMs: 12_000, playing: true }),
    );
    expect(lastUpdate().positionMs).toBe(12_000);
    vi.restoreAllMocks();
  });

  it("does not move a paused song forward, and never projects backwards", () => {
    const now = 100_000;
    vi.spyOn(Date, "now").mockReturnValue(now);

    followGuestSnapshot(
      snapshot({
        current: song("host-1"),
        positionMs: 40_000,
        playing: false,
      }),
      now - 30_000,
    );
    expect(lastUpdate().positionMs).toBe(40_000);
    expect(lastUpdate().playing).toBe(false);

    // a snapshot stamped a moment in the future (clock skew) stays where it is
    followGuestSnapshot(
      snapshot({ current: song("host-1"), positionMs: 40_000, playing: true }),
      now + 500,
    );
    expect(lastUpdate().positionMs).toBe(40_000);
    vi.restoreAllMocks();
  });

  it("shows a song the host has nothing on as an empty follow update", () => {
    followGuestSnapshot(
      snapshot({ current: null, positionMs: 0, playing: false }),
    );
    expect(engine.followHost).toHaveBeenCalledTimes(1);
    expect(lastUpdate()).toMatchObject({
      current: null,
      upNext: [],
      positionMs: 0,
      playing: false,
    });
  });

  it("names the song in the toast when it fails to load here, and skips it for the rest of the session", () => {
    followGuestSnapshot(
      snapshot({ current: song("host-1", "Broken Song"), positionMs: 1_000 }),
    );
    expect(engine.onFollowError).toBeTypeOf("function");

    engine.onFollowError?.({ trackId: "host-1" });

    expect(showToast).toHaveBeenCalledExactlyOnceWith(
      "t:shared_air.follow_failed",
      "error",
      { description: "Broken Song — Artist A, Artist B" },
    );

    // the player reports the same failure again: one message is enough
    engine.onFollowError?.({ trackId: "host-1" });
    expect(showToast).toHaveBeenCalledTimes(1);

    // later snapshots of the same song are handed straight to the player, which keeps it skipped
    engine.followHost.mockClear();
    followGuestSnapshot(
      snapshot({ seq: 2, current: song("host-1"), positionMs: 3_000 }),
    );
    expect(engine.followHost).not.toHaveBeenCalled();

    // when the host moves on to another song, the guest follows it
    followGuestSnapshot(
      snapshot({ seq: 3, current: song("host-2", "Next Song"), positionMs: 0 }),
    );
    expect(engine.followHost).toHaveBeenCalledTimes(1);
    expect(lastUpdate().current?.id).toBe("host-2");

    // a failure of the new song names the new song
    engine.onFollowError?.({ trackId: "host-2" });
    expect(showToast).toHaveBeenLastCalledWith(
      "t:shared_air.follow_failed",
      "error",
      { description: "Next Song — Artist A, Artist B" },
    );
  });

  it("stops following on leave and starts fresh next time, retrying songs that failed before", () => {
    followGuestSnapshot(
      snapshot({ current: song("host-1"), positionMs: 1_000 }),
    );
    engine.onFollowError?.({ trackId: "host-1" });
    engine.followHost.mockClear();

    stopFollowingGuest();
    expect(engine.stopFollowingHost).toHaveBeenCalledTimes(1);

    // joining another session (or the same one again) starts over
    followGuestSnapshot(
      snapshot({ current: song("host-1"), positionMs: 2_000 }),
    );
    expect(engine.followHost).toHaveBeenCalledTimes(1);
    expect(lastUpdate().current?.id).toBe("host-1");

    // and a song that failed in the old session gets another chance
    engine.onFollowError?.({ trackId: "host-1" });
    expect(showToast).toHaveBeenCalledTimes(2);
  });

  it("uses the app's language for the failure message", () => {
    followGuestSnapshot(snapshot({ current: song("host-1"), positionMs: 0 }));
    engine.onFollowError?.({ trackId: "host-1" });
    expect(translate).toHaveBeenCalledWith("shared_air.follow_failed");
  });
});
