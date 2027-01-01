import { api, ApiError, getAuthSession } from "@/shared/api";
import type { LyricsCandidate } from "@/shared/contracts/lyrics";
import { audioCache, airDb } from "@/shared/storage";
import { isStandaloneAudioFile } from "@/shared/storage/audioFormat";
import type {
  SavedLyricsState,
  SavedTrackInput,
  SavedTrackRecord,
} from "@/shared/media/saved";
import { trackToSavedMeta } from "@/shared/media/saved";
import { downloadAudioBytes, STREAMS_REFUSED_MESSAGE } from "@/shared/youtube";
import type { Track } from "@/shared/types";
import {
  isBetterLyricsCandidate,
  needsServerCheck,
  readHeldLyrics,
} from "@/features/lyrics";
import { resolvePlaybackStream } from "@/features/player/engine/streamResolver";
import type { FailureKind, SavedAudioSource } from "./savedTrackSync";

const COVER_TIMEOUT_MS = 15_000;
const LYRICS_TIMEOUT_MS = 30_000;
const BOT_CHECK_PATTERN = /confirm you.?re not a bot|sign in to confirm/i;
const COVER_URL_PATTERN = /^https?:\/\//;
const AUDIO_PROBE_BYTES = 16;
const DEFAULT_AUDIO_MIME = "audio/webm";
const MAX_FAILURE_REASON = 160;

interface FetchedAudio {
  audio: Uint8Array;
  mimeType: string;
  source: SavedAudioSource;
}

type LyricsResult = {
  state: SavedLyricsState;
  candidate?: LyricsCandidate;
} | null;

type PlaybackStream = Awaited<ReturnType<typeof resolvePlaybackStream>>;

export class LyricsRateLimited extends Error {}

function audioLooksStorable(bytes: Uint8Array): boolean {
  return isStandaloneAudioFile(bytes.subarray(0, AUDIO_PROBE_BYTES));
}

/** Only plain, complete audio files are allowed into the device store. */
function assertStandaloneAudio(bytes: Uint8Array) {
  if (audioLooksStorable(bytes)) return;
  throw new Error("stream is not a standalone audio file");
}

async function readCachedAudio(trackId: string): Promise<FetchedAudio | null> {
  const cached = await airDb.getAudio(trackId).catch(() => null);
  const blob = cached?.blob;
  if (!cached || !blob || blob.size === 0) return null;

  const audio = new Uint8Array(await blob.arrayBuffer());
  if (!audioLooksStorable(audio)) return null;
  return {
    audio,
    mimeType: blob.type || cached.mimeType || DEFAULT_AUDIO_MIME,
    source: "cache",
  };
}

async function pullStreamBytes(
  stream: PlaybackStream,
  signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (stream.blob) {
    return new Uint8Array(await stream.blob.arrayBuffer());
  }
  if (stream.completed) {
    const blob = await stream.completed;
    return new Uint8Array(await blob.arrayBuffer());
  }
  return downloadAudioBytes(stream.url, {
    contentLength: stream.contentLength,
    signal,
  });
}

async function fetchNetworkAudio(
  track: Track,
  signal: AbortSignal,
): Promise<FetchedAudio> {
  const stream = await resolvePlaybackStream(track, signal);
  try {
    const audio = await pullStreamBytes(stream, signal);
    if (!audio) throw new Error("download came back empty");
    assertStandaloneAudio(audio);
    return {
      audio,
      mimeType: stream.mimeType || stream.blob?.type || DEFAULT_AUDIO_MIME,
      source: "network",
    };
  } finally {
    stream.release?.();
  }
}

async function fetchCover(
  coverUrl: string | undefined,
): Promise<SavedTrackInput["cover"]> {
  if (!coverUrl || !COVER_URL_PATTERN.test(coverUrl)) return undefined;
  try {
    const response = await fetch(coverUrl, {
      signal: AbortSignal.timeout(COVER_TIMEOUT_MS),
    });
    const mimeType = response.headers.get("content-type") ?? "";
    const usableImage = response.ok && mimeType.startsWith("image/");
    if (!usableImage) return undefined;
    const data = new Uint8Array(await response.arrayBuffer());
    return { data, mimeType };
  } catch {
    return undefined;
  }
}

function lyricsHint(track: Pick<Track, "title" | "artists" | "durationMs">) {
  const primaryArtist = track.artists.split(",")[0] ?? "";
  return {
    title: track.title,
    artist: primaryArtist.trim(),
    durationMs: track.durationMs,
  };
}

async function knownLyrics(trackId: string): Promise<LyricsCandidate | null> {
  const held = await readHeldLyrics(trackId);
  if (!held || needsServerCheck(held, Date.now())) return null;
  return held.candidate;
}

export async function findLyrics(
  track: Pick<Track, "id" | "title" | "artists" | "durationMs">,
): Promise<LyricsResult> {
  const known = await knownLyrics(track.id);
  if (known) return { state: "found", candidate: known };
  if (!getAuthSession()?.accessToken) return null;

  let best: LyricsCandidate | null = null;
  const currentResult = (): LyricsResult =>
    best ? { state: "found", candidate: best } : null;

  try {
    for await (const event of api.streamLyrics(
      track.id,
      AbortSignal.timeout(LYRICS_TIMEOUT_MS),
      lyricsHint(track),
    )) {
      const isFound = event.type === "provider" && event.status === "found";
      if (!isFound) continue;
      if (best === null || isBetterLyricsCandidate(event.candidate, best)) {
        best = event.candidate;
      }
    }
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      throw new LyricsRateLimited("lyrics rate limited");
    }
    return currentResult();
  }
  return currentResult() ?? { state: "missing" };
}

function lyricsFields(lyrics: LyricsResult) {
  if (lyrics?.state === "found" && lyrics.candidate) {
    return { lyricsState: "found" as const, lyrics: lyrics.candidate };
  }
  if (lyrics?.state === "missing") return { lyricsState: "missing" as const };
  return {};
}

export async function saveTrackToDevice(
  track: Track,
  signal: AbortSignal,
): Promise<{ record: SavedTrackRecord; source: SavedAudioSource } | null> {
  const bridge = window.airElectron;
  if (!bridge) return null;

  const fetched =
    (await readCachedAudio(track.id)) ??
    (await fetchNetworkAudio(track, signal));
  const [cover, lyrics] = await Promise.all([
    fetchCover(track.coverUrl),
    findLyrics(track).catch(() => null),
  ]);

  const record = await bridge.savedTracksSave({
    meta: trackToSavedMeta(track),
    audio: fetched.audio,
    mimeType: fetched.mimeType,
    ...(cover ? { cover } : {}),
    ...lyricsFields(lyrics),
  });
  if (!record) return null;
  if (fetched.source === "cache") await audioCache.deleteAudio(track.id);
  return { record, source: fetched.source };
}

export async function saveLyricsToDevice(
  record: SavedTrackRecord,
): Promise<SavedLyricsState | "later"> {
  const bridge = window.airElectron;
  if (!bridge) return "later";

  const lookup = await findLyrics({
    id: record.trackId,
    title: record.title,
    artists: record.artists,
    durationMs: record.durationMs,
  }).catch(() => null);
  if (!lookup) return "later";

  const stored = await bridge.savedTracksSetLyrics(
    record.trackId,
    lookup.state,
    lookup.candidate,
  );
  return stored ? lookup.state : "later";
}

export function classifySaveFailure(error: unknown): FailureKind {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  if (offline) return { kind: "offline" };

  const rateLimited = error instanceof ApiError && error.status === 429;
  if (rateLimited) return { kind: "rate_limited" };

  const message = error instanceof Error ? error.message : String(error);
  const blockedByMessage =
    message.startsWith(STREAMS_REFUSED_MESSAGE) ||
    BOT_CHECK_PATTERN.test(message);
  if (blockedByMessage) return { kind: "blocked" };

  const status = (error as { status?: unknown } | null)?.status;
  if (status === 429) return { kind: "rate_limited" };

  return { kind: "failed", reason: message.slice(0, MAX_FAILURE_REASON) };
}
