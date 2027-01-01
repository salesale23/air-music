import type { LyricsCandidate } from "@/shared/contracts/lyrics";
import { isSavedTrack, readSavedLyrics } from "@/shared/media/saved";
import { airDb } from "@/shared/storage/airDb";
import {
  isLyricsCandidate,
  isProvisionalLyricsCandidate,
  lyricsCache,
  lyricsTtlMs,
  providerOption,
  shouldCacheLyricsCandidate,
} from "./lyricsCache";
import type { LyricsProviderOption } from "./lyricsStore";

export type HeldOrigin = "cache" | "device";

export interface HeldLyrics {
  trackId: string;
  candidate: LyricsCandidate;
  availableProviders: LyricsProviderOption[];
  etag?: string;
  lastCheckedAt: number;
  userLocked: boolean;
  stale: boolean;
  origin: HeldOrigin;
}

export function needsServerCheck(held: HeldLyrics, now: number): boolean {
  if (held.userLocked) return false;
  if (held.stale || held.origin === "device") return true;
  if (isProvisionalLyricsCandidate(held.candidate)) return true;
  return now - held.lastCheckedAt >= lyricsTtlMs(held.candidate.syncLevel);
}

export function conditionalEtag(held: HeldLyrics): string | undefined {
  const reusable = held.origin === "cache" && !held.stale;
  return reusable ? held.etag : undefined;
}

function providerListFor(record: {
  candidate: LyricsCandidate;
  availableProviders?: LyricsProviderOption[];
}): LyricsProviderOption[] {
  const listed = record.availableProviders;
  return listed?.length ? listed : [providerOption(record.candidate)];
}

function heldFromCacheRecord(
  trackId: string,
  record: NonNullable<Awaited<ReturnType<typeof airDb.getLyrics>>>,
): HeldLyrics {
  const held: HeldLyrics = {
    trackId,
    candidate: record.candidate,
    availableProviders: providerListFor(record),
    lastCheckedAt: record.lastCheckedAt || 0,
    userLocked: Boolean(record.userLocked),
    stale: Boolean(record.stale),
    origin: "cache",
  };
  if (record.etag) held.etag = record.etag;
  return held;
}

function heldFromDevice(trackId: string, saved: LyricsCandidate): HeldLyrics {
  return {
    trackId,
    candidate: saved,
    availableProviders: [providerOption(saved)],
    lastCheckedAt: 0,
    userLocked: false,
    stale: false,
    origin: "device",
  };
}

export async function readHeldLyrics(
  trackId: string,
): Promise<HeldLyrics | null> {
  const record = await airDb.getLyrics(trackId).catch(() => null);
  if (record?.candidate) return heldFromCacheRecord(trackId, record);
  const saved = await readSavedLyrics(trackId, isLyricsCandidate);
  if (!saved) return null;
  return heldFromDevice(trackId, saved);
}

function mirrorToSavedTrack(trackId: string, candidate: LyricsCandidate): void {
  const bridge = typeof window === "undefined" ? undefined : window.airElectron;
  if (!bridge || !isSavedTrack(trackId)) return;
  void bridge
    .savedTracksSetLyrics(trackId, "found", candidate)
    .catch(() => false);
}

export async function storeLyrics(
  trackId: string,
  candidate: LyricsCandidate,
  providers: LyricsProviderOption[],
  etag?: string,
): Promise<void> {
  if (!shouldCacheLyricsCandidate(candidate)) return;
  const now = Date.now();
  lyricsCache.delete(trackId);
  lyricsCache.set(trackId, candidate, providers);
  const record = {
    trackId,
    syncLevel: candidate.syncLevel,
    quality: candidate.quality.total,
    activeProvider: candidate.provider,
    availableProviders: providers,
    rawLyrics: candidate.lyrics.content,
    rawFormat: candidate.lyrics.format,
    candidate,
    ...(etag ? { etag } : {}),
    lastCheckedAt: now,
    updatedAt: now,
  };
  await airDb.putLyrics(record).catch(() => undefined);
  mirrorToSavedTrack(trackId, candidate);
}

export async function markLyricsChecked(trackId: string): Promise<void> {
  await airDb.updateLyricsChecked(trackId).catch(() => undefined);
}

export async function markLyricsStale(trackIds: string[]): Promise<void> {
  trackIds.forEach((trackId) => lyricsCache.delete(trackId));
  await airDb.markLyricsStale(trackIds);
}

export async function markAllLyricsStale(): Promise<void> {
  lyricsCache.clear();
  await airDb.markAllLyricsStale();
}

export async function hasStoredLyrics(trackId: string): Promise<boolean> {
  const record = await airDb.getLyrics(trackId).catch(() => null);
  return Boolean(record);
}

export async function removeStoredLyrics(trackId: string): Promise<void> {
  lyricsCache.delete(trackId);
  await airDb.deleteLyrics(trackId);
}
