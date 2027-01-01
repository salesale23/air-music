import type * as savedMedia from "@/shared/media/saved";
import type * as appTypes from "@/shared/types";

type SavedLyricsState = savedMedia.SavedLyricsState;
type SavedTrackRecord = savedMedia.SavedTrackRecord;
type Track = appTypes.Track;

const SECOND_MS = 1_000;
const MINUTE_MS = 60 * SECOND_MS;
const HOUR_MS = 60 * MINUTE_MS;

export const DAY_MS = 24 * HOUR_MS;
export const START_DELAY_MS = 45 * SECOND_MS;
export const AIR_GAP_MS = SECOND_MS + 500;
export const NETWORK_GAP_MIN_MS = 4 * SECOND_MS;
export const NETWORK_GAP_MAX_MS = 10 * SECOND_MS;
export const NETWORK_DAILY_CAP = 15 * 10;
export const RATE_LIMIT_PAUSE_MS = 10 * MINUTE_MS;
export const BLOCKED_PAUSE_MS = 60 * MINUTE_MS;
export const RETRY_GAP_MS = 5 * SECOND_MS;
export const BUSY_POLL_MS = 2 * SECOND_MS;
const ATTEMPT_LIMIT = 5;
export const MAX_ATTEMPTS = ATTEMPT_LIMIT;
export const GIVE_UP_FOR_MS = 7 * DAY_MS;
const MIB = 1024 * 1024;
export const MIN_FREE_BYTES = 1024 * MIB;
export const LYRICS_GAP_MS = SECOND_MS + 500;

export type SavedAudioSource = "air" | "network" | "cache";

export type SyncPhase =
  | "starting"
  | "idle"
  | "saving"
  | "waiting"
  | "offline"
  | "limit"
  | "disk"
  | "disabled";

type StatusBase = { phase: SyncPhase; pending: number };
export type SyncStatus = StatusBase & { resumeAt?: number };

type FailedFailure = { kind: "failed"; reason: string };
type OfflineFailure = { kind: "offline" };
type BlockedFailure = { kind: "blocked" };
type RateLimitedFailure = { kind: "rate_limited"; retryAfterMs?: number };
type AllFailures =
  FailedFailure | OfflineFailure | BlockedFailure | RateLimitedFailure;
export type FailureKind = AllFailures;

type CountMap = Record<string, number>;
export type SavedSyncMemory = {
  networkDay: number;
  networkCount: number;
  attempts: CountMap;
  givenUp: CountMap;
};

export type StoredClaims = "all" | string[];

type NumberFn = () => number;
type SleepFn = (ms: number) => Promise<void>;
type FlagFn = () => boolean;
type AsyncVoid = () => Promise<void>;
type UsageInfo = { bytes: number; freeBytes: number | null };
type SavedResult = { record: SavedTrackRecord; source: SavedAudioSource };
type SaveOutcome = SavedResult | null;
type TrackSaver = (track: Track) => Promise<SaveOutcome>;
type LyricsSaver = (
  record: SavedTrackRecord,
) => Promise<SavedLyricsState | "later">;
type IdsTask = (trackIds: string[]) => Promise<void>;
type AccountIdFn = () => string | null;
type ClaimsReader = (accountId: string | null) => StoredClaims;
type ClaimsWriter = (accountId: string | null, trackIds: string[]) => void;
type ErrorClassifier = (error: unknown) => FailureKind;
type MemoryReader = () => SavedSyncMemory;
type MemoryWriter = (memo: SavedSyncMemory) => void;
type StatusListener = (status: SyncStatus) => void;
type RecordsListener = (
  ownedIds: SavedTrackRecord[],
  all: SavedTrackRecord[],
) => void;
type LogFn = (message: string) => void;

export type SavedTrackSyncDeps = {
  now: NumberFn;
  sleep: SleepFn;
  random: NumberFn;
  isOnline: FlagFn;
  waitForOnline: AsyncVoid;
  isPlayerBusy: FlagFn;
  currentTrackId: AccountIdFn;
  isEnabled: FlagFn;
  limitBytes: NumberFn;
  usage: () => Promise<UsageInfo>;
  saveTrack: TrackSaver;
  saveLyrics: LyricsSaver;
  remove: IdsTask;
  removeAll: AsyncVoid;
  accountId: AccountIdFn;
  readClaims: ClaimsReader;
  writeClaims: ClaimsWriter;
  classify: ErrorClassifier;
  readMemory: MemoryReader;
  writeMemory: MemoryWriter;
  onStatus: StatusListener;
  onRecords: RecordsListener;
  log: LogFn;
};

export function emptySyncMemory(): SavedSyncMemory {
  return {
    networkDay: 0,
    networkCount: 0,
    attempts: {},
    givenUp: {},
  };
}

const isSaveable = (track: Track) =>
  Boolean(track.id && track.title) && !track.id.startsWith("local:");

export function wantedForSaving(sourceTracks: Track[]): Track[] {
  const picked: Track[] = [];
  const unique = new Set<string>();
  for (const track of sourceTracks) {
    if (!isSaveable(track) || unique.has(track.id)) continue;
    unique.add(track.id);
    picked.push(track);
  }
  return picked;
}

function withoutKey(map: Record<string, number>, key: string) {
  const copy = { ...map };
  delete copy[key];
  return copy;
}

const nextDayStart = (timestamp: number) =>
  (Math.floor(timestamp / DAY_MS) + 1) * DAY_MS;

const wantedIdSet = (tracks: Track[]) =>
  new Set(wantedForSaving(tracks).map((track) => track.id));

const collectIds = (records: SavedTrackRecord[]) =>
  records.map((record) => record.trackId);

function earliestRecord(records: SavedTrackRecord[]): SavedTrackRecord {
  return records.reduce((earliest, record) =>
    record.savedAt < earliest.savedAt ? record : earliest,
  );
}

export function createSavedTrackSync(env: SavedTrackSyncDeps) {
  let stored: SavedTrackRecord[] = [];
  let workQueue: Track[] = [];
  let likedTracks: Track[] = [];
  let authoritativeMode = false;
  let startAt = env.now() + START_DELAY_MS;
  let pausedUntil = 0;
  let deferredRemovals = new Set<string>();
  let activeRun: Promise<void> | null = null;
  let wakeAgain = false;
  let memo = env.readMemory();
  let claimsOwner: string | null | undefined;
  let ownedIds = new Set<string>();
  let generation = 0;

  const reportStatus = (phase: SyncPhase, resumeAt?: number) => {
    const update: SyncStatus = { phase, pending: workQueue.length };
    if (resumeAt) update.resumeAt = resumeAt;
    env.onStatus(update);
  };

  const persistMemory = () => env.writeMemory(memo);
  const savedIds = () => new Set(collectIds(stored));
  const claimedRecords = () =>
    stored.filter((record) => ownedIds.has(record.trackId));
  const sharedRecords = () =>
    stored.filter((record) => !ownedIds.has(record.trackId));
  const publish = () => env.onRecords(claimedRecords(), stored);

  const setStored = (next: SavedTrackRecord[]) => {
    stored = next;
    publish();
  };

  const hasGivenUp = (trackId: string) => {
    const since = memo.givenUp[trackId];
    return since !== undefined && env.now() - since < GIVE_UP_FOR_MS;
  };

  const dailyNetworkCount = () => {
    const today = Math.floor(env.now() / DAY_MS);
    if (memo.networkDay === today) return memo.networkCount;
    memo = { ...memo, networkDay: today, networkCount: 0 };
    return 0;
  };

  const writeClaimList = () => {
    if (claimsOwner === undefined) return;
    env.writeClaims(claimsOwner, [...ownedIds]);
  };

  const syncClaimsFromAccount = () => {
    const owner = env.accountId();
    if (owner === claimsOwner) return;
    claimsOwner = owner;
    const savedClaims = env.readClaims(owner);
    ownedIds = new Set(
      savedClaims === "all" ? collectIds(stored) : savedClaims,
    );
    writeClaimList();
    publish();
  };

  const claimWanted = () => {
    const wanted = wantedIdSet(likedTracks);
    let dirty = false;
    for (const record of stored) {
      const canClaim =
        wanted.has(record.trackId) && !ownedIds.has(record.trackId);
      if (!canClaim) continue;
      ownedIds.add(record.trackId);
      dirty = true;
    }
    if (!dirty) return;
    writeClaimList();
    publish();
  };

  const evictOldestShared = async (): Promise<boolean> => {
    const shared = sharedRecords();
    if (shared.length === 0) return false;
    const victim = earliestRecord(shared);
    setStored(stored.filter((record) => record.trackId !== victim.trackId));
    await env.remove([victim.trackId]);
    env.log("freed space by removing a song kept from an earlier sign-in");
    return true;
  };

  const refillQueue = () => {
    const saved = savedIds();
    workQueue = wantedForSaving(likedTracks).filter(
      (track) => !saved.has(track.id) && !hasGivenUp(track.id),
    );
  };

  const pruneUnliked = async () => {
    if (!authoritativeMode || stored.length === 0) return;
    const wanted = wantedIdSet(likedTracks);
    const activeId = env.currentTrackId();
    const stale: string[] = [];
    const deferred: string[] = [];
    for (const record of claimedRecords()) {
      if (wanted.has(record.trackId)) continue;
      if (record.trackId === activeId) deferred.push(record.trackId);
      else stale.push(record.trackId);
    }
    deferredRemovals = new Set(deferred);
    if (stale.length === 0) return;

    const staleIds = new Set(stale);
    for (const trackId of stale) ownedIds.delete(trackId);
    writeClaimList();
    setStored(stored.filter((record) => !staleIds.has(record.trackId)));
    await env.remove(stale);
    env.log(
      `removed ${stale.length} songs that are no longer liked or in a saved playlist`,
    );
  };

  const fillMissingLyrics = async (): Promise<boolean> => {
    for (const record of stored) {
      if (record.lyrics) continue;
      const blocked = !env.isEnabled() || workQueue.length > 0;
      if (blocked) return false;
      if (!env.isOnline() || env.now() < startAt) return false;

      const result = await env.saveLyrics(record).catch(() => "later" as const);
      if (result === "later") return false;

      setStored(
        stored.map((row) =>
          row.trackId === record.trackId ? { ...row, lyrics: result } : row,
        ),
      );
      await env.sleep(LYRICS_GAP_MS);
    }
    return true;
  };

  const coolDownAfterSource = async (source: SavedAudioSource) => {
    if (source === "network") {
      const range = NETWORK_GAP_MAX_MS - NETWORK_GAP_MIN_MS;
      await env.sleep(NETWORK_GAP_MIN_MS + env.random() * range);
    } else if (source === "air") {
      await env.sleep(AIR_GAP_MS);
    }
  };

  const dropFromQueue = (trackId: string) => {
    workQueue = workQueue.filter((entry) => entry.id !== trackId);
  };

  const markGivenUp = (trackId: string) => {
    memo = {
      ...memo,
      givenUp: { ...memo.givenUp, [trackId]: env.now() },
    };
  };

  const onSaveFailure = async (track: Track, error: unknown): Promise<void> => {
    const problem = env.classify(error);
    if (problem.kind === "offline") return;

    if (problem.kind === "rate_limited") {
      pausedUntil = env.now() + (problem.retryAfterMs ?? RATE_LIMIT_PAUSE_MS);
      env.log("save paused, rate limited");
      return;
    }

    if (problem.kind === "blocked") {
      pausedUntil = env.now() + BLOCKED_PAUSE_MS;
      env.log("save paused, youtube asked for a bot check");
      return;
    }

    const tries = (memo.attempts[track.id] ?? 0) + 1;
    dropFromQueue(track.id);
    if (tries >= MAX_ATTEMPTS) {
      memo = {
        ...memo,
        attempts: withoutKey(memo.attempts, track.id),
      };
      markGivenUp(track.id);
      env.log(`gave up on "${track.title}": ${problem.reason}`);
    } else {
      memo = {
        ...memo,
        attempts: { ...memo.attempts, [track.id]: tries },
      };
      workQueue.push(track);
      env.log(`could not save "${track.title}": ${problem.reason}`);
      await env.sleep(RETRY_GAP_MS);
    }
    persistMemory();
  };

  const saveNext = async () => {
    const track = workQueue[0];
    const runGeneration = generation;
    reportStatus("saving");
    try {
      const savedNow = await env.saveTrack(track);
      if (runGeneration !== generation) {
        if (savedNow) await env.remove([savedNow.record.trackId]);
        return;
      }

      dropFromQueue(track.id);
      memo = {
        ...memo,
        attempts: withoutKey(memo.attempts, track.id),
      };
      if (!savedNow) {
        markGivenUp(track.id);
        persistMemory();
        return;
      }

      ownedIds.add(track.id);
      writeClaimList();
      setStored([
        ...stored.filter((record) => record.trackId !== track.id),
        savedNow.record,
      ]);
      if (savedNow.source === "network") {
        dailyNetworkCount();
        memo = { ...memo, networkCount: memo.networkCount + 1 };
      }
      persistMemory();
      env.log(`saved "${track.title}" from ${savedNow.source}`);
      await coolDownAfterSource(savedNow.source);
    } catch (error) {
      if (runGeneration !== generation) return;
      await onSaveFailure(track, error);
    }
  };

  const storageExhausted = async (): Promise<SyncPhase | null> => {
    const usageNow = await env.usage().catch(() => null);
    const limit = env.limitBytes();
    const aboveLimit = Boolean(
      usageNow && limit > 0 && usageNow.bytes >= limit,
    );
    const lowDisk =
      usageNow?.freeBytes != null && usageNow.freeBytes < MIN_FREE_BYTES;
    if (!aboveLimit && !lowDisk) return null;
    if (await evictOldestShared()) return null;
    return aboveLimit ? "limit" : "disk";
  };

  const enabledPhase = (): SyncPhase => (env.isEnabled() ? "idle" : "disabled");

  const drain = async () => {
    for (;;) {
      if (workQueue.length === 0) {
        if (!env.isEnabled()) break;
        await fillMissingLyrics();
        if (workQueue.length === 0) break;
      }

      if (!env.isEnabled()) {
        reportStatus("disabled");
        return;
      }

      const now = env.now();
      if (now < startAt) {
        reportStatus("starting", startAt);
        await env.sleep(startAt - now);
        continue;
      }
      if (!env.isOnline()) {
        reportStatus("offline");
        await env.waitForOnline();
        continue;
      }
      if (now < pausedUntil) {
        reportStatus("waiting", pausedUntil);
        await env.sleep(pausedUntil - now);
        continue;
      }
      if (dailyNetworkCount() >= NETWORK_DAILY_CAP) {
        pausedUntil = nextDayStart(now);
        continue;
      }
      if (env.isPlayerBusy()) {
        await env.sleep(BUSY_POLL_MS);
        continue;
      }

      const blockedPhase = await storageExhausted();
      if (blockedPhase) {
        reportStatus(blockedPhase);
        return;
      }
      await saveNext();
    }
    reportStatus(enabledPhase());
  };

  const drainLoop = async () => {
    try {
      do {
        wakeAgain = false;
        await drain();
      } while (wakeAgain);
    } finally {
      activeRun = null;
    }
  };

  const startDrain = (): Promise<void> => {
    wakeAgain = true;
    if (!activeRun) activeRun = drainLoop();
    return activeRun;
  };

  const purgeMatching = async (pick: () => SavedTrackRecord[]) => {
    const toRemove = collectIds(pick());
    if (toRemove.length === 0) return 0;

    const goneSet = new Set(toRemove);
    for (const trackId of toRemove) ownedIds.delete(trackId);
    writeClaimList();
    setStored(stored.filter((record) => !goneSet.has(record.trackId)));
    await env.remove(toRemove);
    return toRemove.length;
  };

  return {
    setRecords(rows: SavedTrackRecord[]) {
      stored = rows;
      claimsOwner = undefined;
      syncClaimsFromAccount();
    },
    records: () => stored,
    claimedRecords,
    sharedRecords,
    async reconcile(likedNext: Track[], authFlag: boolean) {
      syncClaimsFromAccount();
      likedTracks = likedNext;
      authoritativeMode = authFlag;
      if (authoritativeMode) claimWanted();
      await pruneUnliked();
      refillQueue();
      if (!env.isEnabled()) {
        reportStatus("disabled");
        return;
      }
      void startDrain();
    },
    async trackChanged() {
      if (deferredRemovals.size === 0) return;
      await pruneUnliked();
    },
    resume() {
      startAt = Math.min(startAt, env.now());
      refillQueue();
      return startDrain();
    },
    removeClaimed: () => purgeMatching(claimedRecords),
    removeShared: () => purgeMatching(sharedRecords),
    async signOut(retainFiles: boolean) {
      generation += 1;
      workQueue = [];
      likedTracks = [];
      authoritativeMode = false;
      deferredRemovals = new Set();
      memo = { ...memo, attempts: {}, givenUp: {} };
      persistMemory();
      if (claimsOwner !== undefined) env.writeClaims(claimsOwner, []);
      ownedIds = new Set();
      claimsOwner = undefined;
      const removed = retainFiles ? 0 : stored.length;
      if (!retainFiles) {
        stored = [];
        await env.removeAll();
      }
      syncClaimsFromAccount();
      reportStatus(enabledPhase());
      return removed;
    },
    forgetFailures() {
      memo = { ...memo, attempts: {}, givenUp: {} };
      persistMemory();
    },
    idle: () => activeRun ?? Promise.resolve(),
  };
}
