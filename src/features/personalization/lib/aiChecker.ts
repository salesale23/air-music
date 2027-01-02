import {
  postInnertube,
  WEB_PROFILE,
  WEB_REMIX_PROFILE,
} from "@/shared/youtube/innertube/innertubeClient";
import {
  asRecord,
  recordAt,
  stringValue,
  walkRecords,
} from "@/shared/utils/json";
import { isLocalTrackId } from "@/shared/media/local";
import { isSoundCloudCatalogId } from "@/shared/media/soundcloud";
import { clientCatalog } from "@/shared/api/clientCatalog";
import type { AiCheckResult } from "./accountData";
import {
  classifyLocal,
  classifyWithMetadata,
  isEligibleReleaseYear,
  type AiTrackInfo,
} from "./aiRules";
import {
  hasSavedResult,
  setMarkedUploaderResolver,
  usePersonalizationStore,
  type AiCheckTarget,
} from "../store/personalizationStore";

/** Space between background metadata requests so playback traffic and rate limits stay safe. */
const CHECK_INTERVAL_MS = 450;
const REQUEST_TIMEOUT_MS = 10_000;
/** A single check can never hold the queue longer than this, even if the request itself hangs. */
const CHECK_TIMEOUT_MS = 15_000;
/** A failed lookup is retried later, never immediately and never marked as a clean result. */
const FAILURE_BACKOFF_MS = 60_000;
const QUEUE_LIMIT = 800;

export type AiCheckSource = Omit<AiCheckTarget, "artistList"> & {
  artistList?: { name: string }[];
};

function toTarget(source: AiCheckSource): AiCheckTarget {
  return {
    id: source.id,
    title: source.title ?? "",
    artists: source.artists ?? "",
    artistList: (source.artistList ?? []).map((artist) => artist.name).filter(Boolean),
    tags: source.tags,
    genre: source.genre,
    releaseDate: source.releaseDate,
  };
}

interface FetchedMetadata {
  channel?: string;
  description?: string;
  tags?: string[];
  genre?: string;
  releaseDate?: string;
  /** Uploader channel/account ID; absent for official releases and local files. */
  uploaderId?: string;
  uploaderName?: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Music video type of the current song, read from the first entry of the YouTube Music
 * play queue that matches the requested video. Only user uploads (UGC) have an uploader
 * channel that can be blocked; official releases (OMV, official source music, art tracks)
 * do not.
 */
function currentQueueMusicVideoType(body: unknown, videoId: string): string | undefined {
  // The queue renders under playlistPanelRenderer; fall back to the first panel found.
  let type: string | undefined;
  walkRecords(body, (record) => {
    const panel = asRecord(record.playlistPanelVideoRenderer);
    if (!panel || stringValue(panel.videoId) !== videoId) return false;
    const config = recordAt(
      panel,
      "navigationEndpoint",
      "watchEndpoint",
      "watchEndpointMusicSupportedConfigs",
      "watchEndpointMusicConfig",
    );
    type = stringValue(config?.musicVideoType);
    return true;
  });
  return type;
}

const YOUTUBE_UPLOAD_TYPE = "MUSIC_VIDEO_TYPE_UGC";

async function fetchYoutubeMetadata(videoId: string): Promise<FetchedMetadata> {
  const playerPromise = postInnertube(
    "player",
    { videoId, contentCheckOk: true, racyCheckOk: true },
    { profile: WEB_PROFILE, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  );
  // The player response no longer says whether a song is a user upload; the queue does.
  // A failed queue lookup only means the uploader is unknown, not that the song failed.
  const videoTypePromise = postInnertube(
    "next",
    { videoId },
    { profile: WEB_REMIX_PROFILE, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  )
    .then((body) => currentQueueMusicVideoType(body, videoId))
    .catch(() => undefined);
  const [body, videoType] = await Promise.all([playerPromise, videoTypePromise]);
  const root = asRecord(body);
  const details = asRecord(root?.videoDetails);
  const micro = asRecord(asRecord(root?.microformat)?.playerMicroformatRenderer);
  const channel =
    stringValue(details?.author) || stringValue(micro?.ownerChannelName) || undefined;
  const description =
    stringValue(details?.shortDescription) || stringValue(micro?.description) || undefined;
  // publishDate is YouTube's publish date (original date for music releases); uploadDate is
  // the re-upload date and is deliberately not used.
  const publishDate = stringValue(micro?.publishDate) || undefined;
  const channelId = stringValue(details?.channelId) || undefined;
  const uploader =
    videoType === YOUTUBE_UPLOAD_TYPE && channelId
      ? { uploaderId: channelId, uploaderName: channel || channelId }
      : {};
  return { channel, description, releaseDate: publishDate, ...uploader };
}

async function fetchSoundCloudMetadata(trackId: string): Promise<FetchedMetadata> {
  const details = await clientCatalog.getTrack(
    trackId,
    AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  );
  // On SoundCloud the first credited artist is the uploader's account (sc_user_<n>).
  const uploader = details.artists?.[0];
  return {
    channel: undefined,
    description: details.description,
    tags: details.tags,
    genre: details.genre,
    releaseDate: details.releaseDate,
    ...(uploader?.id
      ? { uploaderId: uploader.id, uploaderName: uploader.name || uploader.id }
      : {}),
  };
}

/** Runs one check with a hard time limit; a stalled lookup counts as a failed check. */
async function checkTrackWithinLimit(track: AiCheckTarget): Promise<AiCheckResult | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), CHECK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([checkTrack(track).catch(() => null), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** null means the metadata lookup failed: the song stays unknown and is tried again later. */
async function fetchMetadata(trackId: string): Promise<FetchedMetadata | null> {
  if (isLocalTrackId(trackId)) return {};
  try {
    if (isSoundCloudCatalogId(trackId)) return await fetchSoundCloudMetadata(trackId);
    return await fetchYoutubeMetadata(trackId);
  } catch {
    return null;
  }
}

function uploaderFields(fetched: FetchedMetadata): Pick<AiCheckResult, "uploaderId" | "uploaderName"> {
  return fetched.uploaderId
    ? { uploaderId: fetched.uploaderId, uploaderName: fetched.uploaderName ?? fetched.uploaderId }
    : {};
}

async function checkTrack(track: AiCheckTarget): Promise<AiCheckResult | null> {
  const info: AiTrackInfo = {
    id: track.id,
    title: track.title,
    artists: track.artists,
    artistList: track.artistList,
    tags: track.tags,
    genre: track.genre,
    releaseDate: track.releaseDate,
  };
  // No network needed: old release, source tag, built-in AI artist list or clear title wording.
  const local = classifyLocal(info);
  // Metadata is still looked up for every song except local files, so the uploader ID is
  // saved with the result: blocking an uploader later needs it even for clean or old songs.
  const fetched = await fetchMetadata(track.id);
  if (!fetched) {
    // The lookup failed. A local classification is still certain; songs that need the
    // metadata stay unknown and are tried again later.
    return local ? { ...local, at: Date.now() } : null;
  }
  const uploader = uploaderFields(fetched);
  if (local) return { ...local, ...uploader, at: Date.now() };

  const merged: AiTrackInfo = {
    ...info,
    tags: [...(info.tags ?? []), ...(fetched.tags ?? [])],
    genre: info.genre ?? fetched.genre,
    releaseDate: info.releaseDate ?? fetched.releaseDate,
  };
  if (fetched.releaseDate && !isEligibleReleaseYear(merged.releaseDate)) {
    return { ai: false, reason: "old-release", ...uploader, at: Date.now() };
  }
  const outcome =
    classifyLocal(merged) ??
    classifyWithMetadata(merged, {
      channel: fetched.channel,
      description: fetched.description,
    });
  return { ...outcome, ...uploader, at: Date.now() };
}

const queue: AiCheckTarget[] = [];
const queuedIds = new Set<string>();
const failedAt = new Map<string, number>();
let activeId: string | null = null;
let pumping = false;

/** Waits briefly for the account file to load so saved results count before checking. */
function waitUntilLoaded(): Promise<void> {
  if (usePersonalizationStore.getState().loaded) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const unsubscribe = usePersonalizationStore.subscribe((state) => {
      if (state.loaded) finish();
    });
    const timer = setTimeout(finish, 4000);
  });
}

async function pump(): Promise<void> {
  if (pumping) return;
  pumping = true;
  try {
    await waitUntilLoaded();
    while (queue.length > 0) {
      // AI detection off: no checks. Turning it back on checks songs as they are shown.
      if (!usePersonalizationStore.getState().aiDetection) {
        queue.length = 0;
        queuedIds.clear();
        break;
      }
      const track = queue.shift()!;
      queuedIds.delete(track.id);
      if (hasSavedResult(track)) continue;
      activeId = track.id;
      let result: AiCheckResult | null = null;
      try {
        result = await checkTrackWithinLimit(track);
      } catch {
        result = null;
      }
      activeId = null;
      if (result) {
        failedAt.delete(track.id);
        usePersonalizationStore.getState().recordAiResult(track.id, result);
      } else {
        failedAt.set(track.id, Date.now());
      }
      if (queue.length > 0) await delay(CHECK_INTERVAL_MS);
    }
  } finally {
    pumping = false;
    if (queue.length > 0) void pump();
  }
}

/**
 * Queues songs for a background metadata check. Songs that already have a saved result,
 * are being checked, or failed recently are skipped: each song is checked once.
 * With front=true (the next songs in the queue) the batch goes ahead of everything else.
 */
export function scheduleAiChecks(
  sources: readonly AiCheckSource[],
  options: { front?: boolean } = {},
): void {
  if (!usePersonalizationStore.getState().aiDetection) return;
  const now = Date.now();
  const fresh: AiCheckTarget[] = [];
  for (const source of sources) {
    const id = source?.id;
    if (!id || id === activeId || queuedIds.has(id)) continue;
    if (queuedIds.size >= QUEUE_LIMIT) break;
    const target = toTarget(source);
    if (hasSavedResult(target)) continue;
    const failed = failedAt.get(id);
    if (failed !== undefined && now - failed < FAILURE_BACKOFF_MS) continue;
    queuedIds.add(id);
    fresh.push(target);
  }
  if (fresh.length === 0) return;
  if (options.front) queue.unshift(...fresh);
  else queue.push(...fresh);
  void pump();
}

/**
 * Uploaders of songs marked as AI before their uploader was known: looked up one at a
 * time, spaced like the normal checks. A mark that was undone in the meantime is skipped.
 */
const uploaderQueue: string[] = [];
const uploaderQueued = new Set<string>();
let uploaderPumping = false;

export function resolveMarkedUploader(trackId: string): void {
  const id = trackId?.trim();
  if (!id || isLocalTrackId(id) || uploaderQueued.has(id)) return;
  uploaderQueued.add(id);
  uploaderQueue.push(id);
  void pumpUploaderQueue();
}

async function pumpUploaderQueue(): Promise<void> {
  if (uploaderPumping) return;
  uploaderPumping = true;
  try {
    await waitUntilLoaded();
    while (uploaderQueue.length > 0) {
      const id = uploaderQueue.shift()!;
      uploaderQueued.delete(id);
      const state = usePersonalizationStore.getState();
      // Undone, or the uploader became known in the meantime: nothing to do.
      if (state.aiOverrides[id] !== "ai" || state.aiResults[id]?.uploaderId) continue;
      const fetched = await fetchMetadata(id).catch(() => null);
      if (fetched?.uploaderId) {
        usePersonalizationStore
          .getState()
          .recordMarkedUploader(id, fetched.uploaderId, fetched.uploaderName ?? fetched.uploaderId);
      }
      if (uploaderQueue.length > 0) await delay(CHECK_INTERVAL_MS);
    }
  } finally {
    uploaderPumping = false;
    if (uploaderQueue.length > 0) void pumpUploaderQueue();
  }
}

/** Test hook: drops queued work and failure back-off. */
export function resetAiCheckQueue(): void {
  queue.length = 0;
  queuedIds.clear();
  failedAt.clear();
  activeId = null;
  pumping = false;
  uploaderQueue.length = 0;
  uploaderQueued.clear();
  uploaderPumping = false;
}

// The store asks the checker to look up uploaders of freshly marked songs.
setMarkedUploaderResolver(resolveMarkedUploader);
