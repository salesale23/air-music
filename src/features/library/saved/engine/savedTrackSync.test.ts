import { describe, expect, vi, it } from "vitest";
import type * as savedMedia from "@/shared/media/saved";
import type * as sharedTypes from "@/shared/types";
import * as syncModule from "./savedTrackSync";

const {
  BLOCKED_PAUSE_MS: BLOCKED_PAUSE,
  MAX_ATTEMPTS: MAX_TRIES,
  NETWORK_GAP_MIN_MS: NETWORK_GAP,
  START_DELAY_MS: START_DELAY,
  createSavedTrackSync: createSync,
  emptySyncMemory: emptyMemory,
} = syncModule;

type FailureKind = syncModule.FailureKind;
type SavedAudioSource = syncModule.SavedAudioSource;
type SavedSyncMemory = syncModule.SavedSyncMemory;
type SavedTrackSyncDeps = syncModule.SavedTrackSyncDeps;
type StoredClaims = syncModule.StoredClaims;
type SyncStatus = syncModule.SyncStatus;
type Track = sharedTypes.Track;
type SavedTrackRecord = savedMedia.SavedTrackRecord;

const ARTIST = "artist";
const EMPTY_TEXT = "";
const PAD_CHAR = "0";
const AUDIO_MIME = "audio/webm";
const FOUND = "found";
const AIR_SOURCE = "air";
const DEFAULT_ACCOUNT = "u1";
const BOOM_FAILURE: FailureKind = { kind: "failed", reason: "boom" };

const makeTrack = (trackId: string): Track => ({
  artists: ARTIST,
  coverUrl: EMPTY_TEXT,
  durationMs: 1000,
  id: trackId,
  playCount: 0,
  title: `song ${trackId}`,
});

const makeRecord = (entryId: string): SavedTrackRecord => ({
  artists: ARTIST,
  audioFile: `${entryId}.webm`,
  byteSize: 10,
  durationMs: 1000,
  key: entryId.padEnd(20, PAD_CHAR),
  lyrics: FOUND,
  mimeType: AUDIO_MIME,
  savedAt: 1,
  title: `song ${entryId}`,
  trackId: entryId,
});

class SyncFailure extends Error {
  constructor(readonly detail: FailureKind) {
    super(detail.kind);
  }
}

const storedTitles = (list: SavedTrackRecord[]) =>
  list.map((row) => row.trackId);

const usageOf = (bytes: number) => ({ bytes, freeBytes: null });
const emptyUsage = () => ({ bytes: 0, freeBytes: null });

const makeHarness = (overrides: Partial<SavedTrackSyncDeps> = {}) => {
  let nowMs = 1_000_000;
  const sleepCalls: number[] = [];
  const statusLog: SyncStatus[] = [];
  const savedIds: string[] = [];
  const removedIds: string[][] = [];
  let memoryState: SavedSyncMemory = emptyMemory();
  let audioSource: SavedAudioSource = AIR_SOURCE;
  let upcomingFailures: FailureKind[] = [];
  let currentAccount: string | null = DEFAULT_ACCOUNT;
  let storedClaims: { accountId: string | null; trackIds: string[] } | null =
    null;
  let wipeCount = 0;
  let visibleIds: string[] = [];

  const baseDeps: SavedTrackSyncDeps = {
    now: () => nowMs,
    sleep: async (delay) => {
      sleepCalls.push(delay);
      nowMs += delay;
    },
    random: () => 0,
    isOnline: () => true,
    waitForOnline: async () => {},
    isPlayerBusy: () => false,
    currentTrackId: () => null,
    isEnabled: () => true,
    limitBytes: () => 0,
    usage: async () => emptyUsage(),
    saveTrack: async (entry) => {
      const failure = upcomingFailures.shift();
      if (failure) throw new SyncFailure(failure);
      savedIds.push(entry.id);
      return { record: makeRecord(entry.id), source: audioSource };
    },
    saveLyrics: async () => FOUND,
    remove: async (trackIds) => {
      removedIds.push(trackIds);
    },
    removeAll: async () => {
      wipeCount += 1;
    },
    accountId: () => currentAccount,
    readClaims: (ownerId): StoredClaims => {
      if (!storedClaims) return ownerId ? "all" : [];
      return storedClaims.accountId === ownerId ? storedClaims.trackIds : [];
    },
    writeClaims: (ownerId, ids) => {
      storedClaims = { accountId: ownerId, trackIds: ids };
    },
    classify: (cause) =>
      cause instanceof SyncFailure
        ? cause.detail
        : { kind: "failed", reason: String(cause) },
    readMemory: () => memoryState,
    writeMemory: (value) => {
      memoryState = value;
    },
    onStatus: (phase) => statusLog.push(phase),
    onRecords: (records) => {
      visibleIds = storedTitles(records);
    },
    log: () => {},
    ...overrides,
  };

  return {
    sync: createSync(baseDeps),
    sleeps: sleepCalls,
    statuses: statusLog,
    saved: savedIds,
    removed: removedIds,
    memory: () => memoryState,
    setSource: (value: SavedAudioSource) => {
      audioSource = value;
    },
    failWith: (...nextFailures: FailureKind[]) => {
      upcomingFailures = nextFailures;
    },
    signInAs: (value: string | null) => {
      currentAccount = value;
    },
    claims: () => storedClaims,
    setClaims: (ownerId: string | null, ids: string[]) => {
      storedClaims = { accountId: ownerId, trackIds: ids };
    },
    wipes: () => wipeCount,
    visible: () => visibleIds,
  };
};

type Harness = ReturnType<typeof makeHarness>;

const reconcileAndWait = async (
  harness: Harness,
  liked: Track[],
  authoritative = true,
) => {
  await harness.sync.reconcile(liked, authoritative);
  await harness.sync.idle();
};

const resumeAndWait = async (harness: Harness, liked: Track[]) => {
  harness.sync.resume();
  await reconcileAndWait(harness, liked);
};

const lastPhase = (harness: Harness) => harness.statuses.at(-1)?.phase;
const visibleSorted = (harness: Harness) => harness.visible().sort();

const SUITE_MAIN = "saved track sync";
const SUITE_ACCOUNTS = "downloads across sign-out and sign-in";
const T_STARTUP =
  "waits for the startup delay, then saves liked songs in order";
const T_SPACING = "spaces out youtube downloads more than air ones";
const T_BOT_CHECK = "pauses for an hour when youtube asks for a bot check";
const T_RETRY_AFTER = "honours retry-after on rate limits";
const T_GIVES_UP = "gives up on a song after repeated failures";
const T_STORAGE_LIMIT = "stops at the storage limit";
const T_UNLIKED = "removes unliked songs but keeps the one that is playing";
const T_LIST_FAILED =
  "never removes anything when the liked list failed to load";
const T_DISABLED = "does nothing while saving is turned off";
const T_WIPE = "wipes every download on sign-out when keeping is off";
const T_KEEP_FILES =
  "keeps the files but forgets whose they were when keeping is on";
const T_FORGET_FAILED =
  "forgets the account's failed songs on sign-out but keeps the daily download budget";
const T_REUSE =
  "reuses kept files by track id for the next account and downloads only what is missing";
const T_SAME_ACCOUNT =
  "does not wipe downloads that are still liked when the same account signs back in";
const T_ONLY_THIS_ACCOUNT =
  "only removes songs this account unliked, never songs kept from other accounts";
const T_OTHER_CLAIMS = "ignores claims stored for a different account";
const T_FIRST_RUN =
  "claims every existing download for the signed-in account on first run";
const T_FREE_SPACE =
  "frees space by removing the oldest kept song before stopping at the limit";
const T_LATE_DOWNLOAD = "drops a download that finishes after sign-out";

describe(SUITE_MAIN, () => {
  it(T_STARTUP, async () => {
    const harness = makeHarness();
    await reconcileAndWait(harness, [makeTrack("a"), makeTrack("b")]);

    expect(harness.sleeps[0]).toBe(START_DELAY);
    expect(harness.saved).toEqual(["a", "b"]);
    expect(harness.statuses.at(-1)).toMatchObject({
      phase: "idle",
      pending: 0,
    });
  });

  it(T_SPACING, async () => {
    const harness = makeHarness();
    harness.setSource("network");
    await harness.sync.resume();
    await reconcileAndWait(harness, [makeTrack("a")]);

    expect(harness.sleeps).toContain(NETWORK_GAP);
    expect(harness.memory().networkCount).toBe(1);
  });

  it(T_BOT_CHECK, async () => {
    const harness = makeHarness();
    harness.failWith({ kind: "blocked" });
    await resumeAndWait(harness, [makeTrack("a")]);

    expect(harness.sleeps).toContain(BLOCKED_PAUSE);
    expect(harness.saved).toEqual(["a"]);
  });

  it(T_RETRY_AFTER, async () => {
    const harness = makeHarness();
    harness.failWith({ kind: "rate_limited", retryAfterMs: 30_000 });
    await resumeAndWait(harness, [makeTrack("a")]);

    expect(harness.sleeps).toContain(30_000);
    expect(harness.saved).toEqual(["a"]);
  });

  it(T_GIVES_UP, async () => {
    let attempts = 0;
    const harness = makeHarness({
      saveTrack: async (entry) => {
        if (entry.id === "a") {
          attempts += 1;
          throw new SyncFailure(BOOM_FAILURE);
        }
        return { record: makeRecord(entry.id), source: AIR_SOURCE };
      },
    });
    await resumeAndWait(harness, [makeTrack("a"), makeTrack("b")]);

    expect(attempts).toBe(MAX_TRIES);
    expect(storedTitles(harness.sync.records())).toEqual(["b"]);
    expect(harness.memory().givenUp.a).toBeDefined();
  });

  it(T_STORAGE_LIMIT, async () => {
    const harness = makeHarness({
      limitBytes: () => 100,
      usage: async () => usageOf(150),
    });
    await resumeAndWait(harness, [makeTrack("a")]);

    expect(harness.saved).toEqual([]);
    expect(lastPhase(harness)).toBe("limit");
  });

  it(T_UNLIKED, async () => {
    let playingId: string | null = "b";
    const harness = makeHarness({ currentTrackId: () => playingId });
    harness.sync.setRecords([
      makeRecord("a"),
      makeRecord("b"),
      makeRecord("c"),
    ]);
    await harness.sync.reconcile([makeTrack("c")], true);

    expect(harness.removed).toEqual([["a"]]);
    playingId = null;
    await harness.sync.trackChanged();
    expect(harness.removed).toEqual([["a"], ["b"]]);
  });

  it(T_LIST_FAILED, async () => {
    const harness = makeHarness();
    harness.sync.setRecords([makeRecord("a")]);
    await harness.sync.reconcile([], false);

    expect(harness.removed).toEqual([]);
  });

  it(T_DISABLED, async () => {
    const harness = makeHarness({ isEnabled: () => false });
    const saveSpy = vi.fn();
    await reconcileAndWait(harness, [makeTrack("a")]);

    expect(saveSpy).not.toHaveBeenCalled();
    expect(harness.saved).toEqual([]);
    expect(lastPhase(harness)).toBe("disabled");
  });
});

describe(SUITE_ACCOUNTS, () => {
  it(T_WIPE, async () => {
    const harness = makeHarness();
    const both = [makeTrack("a"), makeTrack("b")];
    harness.sync.setRecords([makeRecord("a"), makeRecord("b")]);
    await harness.sync.reconcile(both, true);

    const removedCount = await harness.sync.signOut(false);
    harness.signInAs(null);

    expect(removedCount).toBe(2);
    expect(harness.wipes()).toBe(1);
    expect(harness.sync.records()).toEqual([]);
    expect(harness.visible()).toEqual([]);
    expect(harness.claims()?.trackIds).toEqual([]);
  });

  it(T_KEEP_FILES, async () => {
    const harness = makeHarness();
    harness.sync.setRecords([makeRecord("a"), makeRecord("b")]);
    await harness.sync.reconcile([makeTrack("a"), makeTrack("b")], true);

    const removedCount = await harness.sync.signOut(true);
    harness.signInAs(null);
    await harness.sync.reconcile([], false);

    expect(removedCount).toBe(0);
    expect(harness.wipes()).toBe(0);
    expect(harness.removed).toEqual([]);
    expect(storedTitles(harness.sync.records())).toEqual(["a", "b"]);
    expect(harness.visible()).toEqual([]);
    expect(harness.claims()).toEqual({ accountId: null, trackIds: [] });
  });

  it(T_FORGET_FAILED, async () => {
    const harness = makeHarness({
      readMemory: () => ({
        attempts: { a: 2 },
        givenUp: { b: 1 },
        networkDay: 7,
        networkCount: 40,
      }),
    });
    await harness.sync.signOut(true);

    expect(harness.memory()).toEqual({
      attempts: {},
      givenUp: {},
      networkDay: 7,
      networkCount: 40,
    });
  });

  it(T_REUSE, async () => {
    const harness = makeHarness();
    harness.setClaims(null, []);
    harness.signInAs("u2");
    harness.sync.setRecords([makeRecord("a"), makeRecord("b")]);
    expect(harness.visible()).toEqual([]);

    await resumeAndWait(harness, [makeTrack("b"), makeTrack("c")]);

    expect(harness.saved).toEqual(["c"]);
    expect(harness.removed).toEqual([]);
    expect(visibleSorted(harness)).toEqual(["b", "c"]);
    expect(storedTitles(harness.sync.sharedRecords())).toEqual(["a"]);
    expect(harness.claims()).toEqual({ accountId: "u2", trackIds: ["b", "c"] });
  });

  it(T_SAME_ACCOUNT, async () => {
    const harness = makeHarness();
    const pair = [makeTrack("a"), makeTrack("b")];
    harness.sync.setRecords([makeRecord("a"), makeRecord("b")]);
    await harness.sync.reconcile(pair, true);
    await harness.sync.signOut(true);
    harness.signInAs(null);
    await harness.sync.reconcile([], false);

    harness.signInAs("u1");
    await harness.sync.reconcile([], false);
    harness.sync.resume();
    await reconcileAndWait(harness, [...pair, makeTrack("d")]);

    expect(harness.removed).toEqual([]);
    expect(harness.saved).toEqual(["d"]);
    expect(visibleSorted(harness)).toEqual(["a", "b", "d"]);
  });

  it(T_ONLY_THIS_ACCOUNT, async () => {
    const harness = makeHarness();
    harness.setClaims("u2", ["b"]);
    harness.signInAs("u2");
    harness.sync.setRecords([makeRecord("a"), makeRecord("b")]);
    await harness.sync.reconcile([makeTrack("c")], true);

    expect(harness.removed).toEqual([["b"]]);
    expect(storedTitles(harness.sync.records())).toEqual(["a"]);
  });

  it(T_OTHER_CLAIMS, async () => {
    const harness = makeHarness();
    harness.setClaims("u1", ["a", "b"]);
    harness.signInAs("u2");
    harness.sync.setRecords([makeRecord("a"), makeRecord("b")]);

    expect(harness.visible()).toEqual([]);
    await harness.sync.reconcile([], true);
    expect(harness.removed).toEqual([]);
  });

  it(T_FIRST_RUN, () => {
    const harness = makeHarness();
    harness.sync.setRecords([makeRecord("a"), makeRecord("b")]);

    expect(harness.visible()).toEqual(["a", "b"]);
    expect(harness.claims()).toEqual({ accountId: "u1", trackIds: ["a", "b"] });
  });

  it(T_FREE_SPACE, async () => {
    let bytes = 150;
    const harness = makeHarness({
      limitBytes: () => 100,
      usage: async () => usageOf(bytes),
      remove: async (ids) => {
        harness.removed.push(ids);
        bytes -= 100;
      },
    });
    harness.setClaims("u1", []);
    harness.sync.setRecords([
      { ...makeRecord("old"), savedAt: 1 },
      { ...makeRecord("new"), savedAt: 2 },
    ]);
    await resumeAndWait(harness, [makeTrack("x")]);

    expect(harness.removed).toEqual([["old"]]);
    expect(harness.saved).toEqual(["x"]);
  });

  it(T_LATE_DOWNLOAD, async () => {
    let release: (() => void) | null = null;
    const harness = makeHarness({
      saveTrack: async (entry) => {
        await new Promise<void>((done) => {
          release = done;
        });
        return { record: makeRecord(entry.id), source: AIR_SOURCE };
      },
    });
    harness.sync.resume();
    const reconciling = harness.sync.reconcile([makeTrack("a")], true);
    await reconciling;
    await vi.waitFor(() => expect(release).not.toBeNull());
    await harness.sync.signOut(true);
    release!();
    await harness.sync.idle();

    expect(harness.removed).toEqual([["a"]]);
    expect(harness.sync.records()).toEqual([]);
    expect(harness.visible()).toEqual([]);
  });
});
