import { create as makeStore } from "zustand";
import { getAuthSession as authSession } from "@/shared/api";
import type { Track as PlayerTrack } from "@/shared/types";

interface StatsTrackEntryShape {
  trackId: string;
  title: string;
  artists: string;
  coverUrl: string;
  durationMs: number;
  countedPlays: number;
  playedMs: number;
  lastPlayedAt: number;
}

export type StatsTrackEntry = StatsTrackEntryShape;

interface AccountStatsShape {
  totalPlayedMs: number;
  appOpens: number;
  tracks: Record<string, StatsTrackEntryShape>;
  lastOpenAt: number;
}

export type AccountStats = AccountStatsShape;

interface StatsSnapshotShape {
  totalPlayedMs: number;
  appOpens: number;
  topSongs: Array<StatsTrackEntryShape>;
  topReplayed: Array<StatsTrackEntryShape & { replays: number }>;
  hasData: boolean;
}

export type StatsSnapshot = StatsSnapshotShape;

interface StatsState {
  accountKey: string;
  data: AccountStats;
  countedTrackIds: Array<string>;
  countedPlayMs: PlayMsMap;
  started: boolean;
  recordAppOpen: () => void;
  switchAccount: (owner: string) => void;
  recordPlayedMs: (
    track: PlayerTrack,
    deltaMs: number,
    options?: { completed?: boolean },
  ) => void;
  resetCurrentPlay: (entryId: string) => void;
}

type PlayMsMap = Record<string, number>;

interface ListeningProfileEntry {
  trackId?: string;
  title?: string;
  artists?: string;
  coverUrl?: string;
  durationMs?: number;
  plays?: number;
  completionSum?: number;
  lastPlayedAt?: number;
}

const LOCAL_ACCOUNT = "local";
const STATS_KEY_PREFIX = "air_stats_v1:";
const LISTENING_PROFILE_KEY = "air:listening-profile:v1";
const SHORT_TRACK_LIMIT_MS = 60000;
const DEFAULT_COUNT_MS = 30000;
const TOP_SONGS_LIMIT = 10;
const TOP_REPLAYED_LIMIT = 5;

function statsKeyFor(ownerKey: string): string {
  const key = STATS_KEY_PREFIX + ownerKey;
  return key;
}

function blankStats(): AccountStats {
  return {
    totalPlayedMs: 0,
    appOpens: 0,
    tracks: {},
    lastOpenAt: 0,
  };
}

function activeAccountKey(): string {
  try {
    return authSession()?.user?.id ?? LOCAL_ACCOUNT;
  } catch {
    return LOCAL_ACCOUNT;
  }
}

function normalizeStored(raw: Partial<AccountStats>): AccountStats {
  const total =
    typeof raw.totalPlayedMs === "number" && raw.totalPlayedMs > 0
      ? raw.totalPlayedMs
      : 0;
  const opens =
    typeof raw.appOpens === "number" && raw.appOpens > 0
      ? Math.floor(raw.appOpens)
      : 0;
  return {
    totalPlayedMs: total,
    appOpens: opens,
    tracks: raw.tracks && typeof raw.tracks === "object" ? raw.tracks : {},
    lastOpenAt: typeof raw.lastOpenAt === "number" ? raw.lastOpenAt : 0,
  };
}

function loadData(ownerKey: string): AccountStats {
  try {
    const raw = localStorage.getItem(statsKeyFor(ownerKey));
    return raw
      ? normalizeStored(JSON.parse(raw) as Partial<AccountStats>)
      : blankStats();
  } catch {
    return blankStats();
  }
}

function readStoredRaw(ownerKey: string): string | null {
  try {
    return localStorage.getItem(statsKeyFor(ownerKey));
  } catch {
    return null;
  }
}

function statsForAccount(ownerKey: string): AccountStats {
  const stored = readStoredRaw(ownerKey);
  return stored !== null
    ? loadData(ownerKey)
    : seedFromListeningProfile(ownerKey);
}

function persist(ownerKey: string, payload: AccountStats): void {
  try {
    localStorage.setItem(statsKeyFor(ownerKey), JSON.stringify(payload));
  } catch {
    /* quota or blocked storage: keep stats for this session only */
  }
}

function convertProfileEntry(
  profile: ListeningProfileEntry,
): StatsTrackEntryShape | null {
  const trackId = profile.trackId;
  if (!trackId || !profile.title) return null;
  const plays =
    typeof profile.plays === "number" && profile.plays > 0
      ? Math.floor(profile.plays)
      : 0;
  if (plays === 0) return null;
  const trackMs =
    typeof profile.durationMs === "number" && profile.durationMs > 0
      ? profile.durationMs
      : 0;
  const completionSum =
    typeof profile.completionSum === "number" && profile.completionSum > 0
      ? profile.completionSum
      : 0;
  const playedMs =
    trackMs > 0 ? Math.round(trackMs * Math.min(plays, completionSum)) : 0;
  return {
    trackId,
    title: profile.title,
    artists: profile.artists ?? "",
    coverUrl: profile.coverUrl ?? "",
    durationMs: trackMs,
    countedPlays: plays,
    playedMs,
    lastPlayedAt:
      typeof profile.lastPlayedAt === "number" ? profile.lastPlayedAt : 0,
  };
}

function seedFromListeningProfile(ownerKey: string): AccountStats {
  const seeded = blankStats();
  try {
    const raw = localStorage.getItem(LISTENING_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        entries?: Record<string, ListeningProfileEntry>;
      };
      for (const profile of Object.values(parsed.entries ?? {})) {
        const converted = convertProfileEntry(profile);
        if (!converted) continue;
        seeded.tracks[converted.trackId] = converted;
        seeded.totalPlayedMs += converted.playedMs;
      }
    }
  } catch {
    /* unreadable legacy history: start from zero */
  }
  if (Object.keys(seeded.tracks).length > 0) persist(ownerKey, seeded);
  return seeded;
}

function countThresholdMs(track: PlayerTrack): number {
  const rounded = track.durationMs > 0 ? Math.round(track.durationMs) : 0;
  const shortTrack = rounded > 0 && rounded < SHORT_TRACK_LIMIT_MS;
  return shortTrack ? Math.ceil(rounded / 2) : DEFAULT_COUNT_MS;
}

const clearedPlayTracking = () => ({
  countedTrackIds: [] as string[],
  countedPlayMs: {} as Record<string, number>,
});

const byCountThenTime = (a: StatsTrackEntryShape, b: StatsTrackEntryShape) =>
  b.countedPlays - a.countedPlays ||
  b.playedMs - a.playedMs ||
  b.lastPlayedAt - a.lastPlayedAt;

const byReplaysThenCount = (
  a: StatsTrackEntryShape & { replays: number },
  b: StatsTrackEntryShape & { replays: number },
) =>
  b.replays - a.replays ||
  b.countedPlays - a.countedPlays ||
  b.lastPlayedAt - a.lastPlayedAt;

export function countedPlayThresholdMs(track: PlayerTrack): number {
  return countThresholdMs(track);
}

export function shouldCountPlay(
  track: PlayerTrack,
  playedMsForTrack: number,
): boolean {
  return playedMsForTrack >= countThresholdMs(track);
}

export function buildSnapshot(stats: AccountStats): StatsSnapshot {
  const entries = Object.values(stats.tracks);
  const played = entries.filter((item) => item.countedPlays > 0);
  const topSongs = played.sort(byCountThenTime).slice(0, TOP_SONGS_LIMIT);
  const replayed = entries.map((item) => ({
    ...item,
    replays: Math.max(0, item.countedPlays - 1),
  }));
  const topReplayed = replayed
    .filter((item) => item.replays > 0)
    .sort(byReplaysThenCount)
    .slice(0, TOP_REPLAYED_LIMIT);
  const hasData =
    stats.totalPlayedMs > 0 || stats.appOpens > 0 || entries.length > 0;
  return {
    totalPlayedMs: Math.max(0, Math.round(stats.totalPlayedMs)),
    appOpens: Math.max(0, Math.floor(stats.appOpens)),
    topSongs,
    topReplayed,
    hasData,
  };
}

const useStatsStore = makeStore<StatsState>()((set, get) => ({
  accountKey: LOCAL_ACCOUNT,
  data: blankStats(),
  countedTrackIds: [],
  countedPlayMs: {},
  started: false,

  recordAppOpen() {
    const ownerKey = activeAccountKey();
    const state = get();
    const continuing = state.accountKey === ownerKey && state.started;
    const latest = continuing ? state.data : statsForAccount(ownerKey);
    const updated: AccountStats = {
      ...latest,
      appOpens: latest.appOpens + 1,
      lastOpenAt: Date.now(),
    };
    persist(ownerKey, updated);
    set({
      accountKey: ownerKey,
      data: updated,
      started: true,
      countedTrackIds: continuing ? state.countedTrackIds : [],
      countedPlayMs: continuing ? state.countedPlayMs : {},
    });
  },

  switchAccount(owner: string) {
    if (get().accountKey === owner) return;
    const seeded =
      owner !== LOCAL_ACCOUNT ? statsForAccount(owner) : loadData(owner);
    set({ accountKey: owner, data: seeded, ...clearedPlayTracking() });
  },

  recordPlayedMs(
    track: PlayerTrack,
    deltaMs: number,
    options?: { completed?: boolean },
  ) {
    if (!track.id || !track.title || !(deltaMs > 0)) {
      return;
    }
    const ownerKey = activeAccountKey();
    if (get().accountKey !== ownerKey) {
      set({
        accountKey: ownerKey,
        data: statsForAccount(ownerKey),
        ...clearedPlayTracking(),
      });
    }
    const current = get();
    const prior = current.data.tracks[track.id];
    const elapsedThisPlay = (current.countedPlayMs[track.id] ?? 0) + deltaMs;
    const alreadyCounted = current.countedTrackIds.includes(track.id);
    const thresholdMet =
      options?.completed === true || elapsedThisPlay >= countThresholdMs(track);
    const countsNow = !alreadyCounted && thresholdMet;
    const roundedDelta = Math.round(deltaMs);
    const record: StatsTrackEntryShape = {
      trackId: track.id,
      title: track.title,
      artists: track.artists ?? "",
      coverUrl: String(track.coverUrl ?? ""),
      durationMs:
        track.durationMs > 0
          ? Math.round(track.durationMs)
          : (prior?.durationMs ?? 0),
      countedPlays: (prior?.countedPlays ?? 0) + (countsNow ? 1 : 0),
      playedMs: (prior?.playedMs ?? 0) + roundedDelta,
      lastPlayedAt: Date.now(),
    };
    const updatedData: AccountStats = {
      ...current.data,
      totalPlayedMs: current.data.totalPlayedMs + roundedDelta,
      tracks: { ...current.data.tracks, [track.id]: record },
    };
    persist(ownerKey, updatedData);
    set({
      accountKey: ownerKey,
      data: updatedData,
      countedTrackIds: countsNow
        ? [...current.countedTrackIds, track.id]
        : current.countedTrackIds,
      countedPlayMs: { ...current.countedPlayMs, [track.id]: elapsedThisPlay },
    });
  },

  resetCurrentPlay(entryId: string) {
    const state = get();
    if (
      !state.countedPlayMs[entryId] &&
      !state.countedTrackIds.includes(entryId)
    )
      return;
    set({
      countedTrackIds: state.countedTrackIds.filter((id) => id !== entryId),
      countedPlayMs: Object.fromEntries(
        Object.entries(state.countedPlayMs).filter(([id]) => id !== entryId),
      ),
    });
  },
}));

export const initStats = (): void => {
  const stats = useStatsStore.getState();
  if (stats.started) return;
  stats.recordAppOpen();
};

export function recordPlayedMs(
  track: PlayerTrack,
  deltaMs: number,
  completed = false,
): void {
  const stats = useStatsStore.getState();
  stats.recordPlayedMs(track, deltaMs, { completed });
}

export const resetStatsPlay = (entryId: string): void => {
  const stats = useStatsStore.getState();
  stats.resetCurrentPlay(entryId);
};

export const syncStatsAccount = (): void => {
  const stats = useStatsStore.getState();
  stats.switchAccount(activeAccountKey());
};

export const getStatsSnapshot = (): StatsSnapshotShape => {
  const snapshotState = useStatsStore.getState();
  const ownerKey = activeAccountKey();
  if (snapshotState.accountKey === ownerKey) {
    return buildSnapshot(snapshotState.data);
  }
  const seeded = statsForAccount(ownerKey);
  useStatsStore.setState({
    accountKey: ownerKey,
    data: seeded,
    ...clearedPlayTracking(),
  });
  const result = buildSnapshot(seeded);
  return result;
};

export const useStatsSnapshot = (): StatsSnapshotShape => {
  const statsData = useStatsStore((state) => state.data);
  const ownerKey = useStatsStore((state) => state.accountKey);
  void ownerKey;
  return buildSnapshot(statsData);
};

export { useStatsStore };
