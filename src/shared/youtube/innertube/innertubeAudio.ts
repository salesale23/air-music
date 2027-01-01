import { InnertubeError, type InnertubeProfile } from "./innertubeClient";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { PLAYBACK_PROFILES } from "./playbackProfiles";
import { log } from "@/shared/utils/logger";
import {
  resetWebRemixSession,
  resolveWebRemixAudioStream,
} from "./webRemixAudio";
import { resolveWithProfile } from "./profileAudio";
import { assertStreamReachable, isStreamRefused } from "./streamProbe";
import type { ResolvedAudioStream } from "./innertubeAudioFormats";

export type { ResolvedAudioStream } from "./innertubeAudioFormats";

export {
  ANDROID_VR_PROFILE,
  PLAYBACK_PROFILES,
  TV_PROFILE,
  VISIONOS_PROFILE,
} from "./playbackProfiles";

const WEB_REMIX_CLIENT_NAME = "WEB_REMIX";
const WEB_REMIX_ATTEMPTS = 2;
const WEB_REMIX_FAILURES_BEFORE_COOLDOWN = 3;
const WEB_REMIX_COOLDOWN_MS = 5 * 60 * 1000;
const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

/** the profile that worked last is moved to the front of the next attempt */
let preferredProfile: InnertubeProfile | null = null;

/** web client health: when it may run again, how many bad rounds it had, why it last failed */
const webRemixGate = { retryAt: 0, failures: 0, lastError: "" };

export function resetPlaybackProfilePreference(): void {
  preferredProfile = null;
  webRemixGate.retryAt = 0;
  webRemixGate.failures = 0;
}

function t(key: string, params?: Record<string, string | number>): string {
  return createTranslatorSync(getStoredLocale())(key, params);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function orderedProfiles(
  profiles: readonly InnertubeProfile[],
): readonly InnertubeProfile[] {
  const front = preferredProfile;
  if (!front || !profiles.includes(front)) return profiles;
  const rest = profiles.filter((candidate) => candidate !== front);
  return [front, ...rest];
}

/** after a few failed rounds the web client rests for a while */
function noteWebRemixFailure(): void {
  webRemixGate.failures += 1;
  if (webRemixGate.failures < WEB_REMIX_FAILURES_BEFORE_COOLDOWN) return;
  webRemixGate.retryAt = Date.now() + WEB_REMIX_COOLDOWN_MS;
  webRemixGate.failures = 0;
  log(
    "yellow",
    "playback",
    "WEB_REMIX keeps failing, using app profiles for 5 min",
  );
}

async function tryWebRemix(
  videoId: string,
  options: ResolveAudioOptions,
  failures: string[],
): Promise<ResolvedAudioStream | null> {
  for (let attempt = 1; attempt <= WEB_REMIX_ATTEMPTS; attempt += 1) {
    try {
      const stream = await resolveWebRemixAudioStream(videoId, options);
      await assertStreamReachable(
        stream.url,
        stream.contentLength,
        options.signal,
      );
      webRemixGate.failures = 0;
      return {
        ...stream,
        clientName: stream.clientName ?? WEB_REMIX_CLIENT_NAME,
      };
    } catch (error) {
      if (options.signal?.aborted) throw error;
      resetWebRemixSession();
      const reason = errorText(error);
      webRemixGate.lastError = reason;
      failures.push(`${WEB_REMIX_CLIENT_NAME}: ${reason}`);
      log(
        "yellow",
        "playback",
        `${WEB_REMIX_CLIENT_NAME} attempt ${attempt} failed: ${reason}`,
      );
    }
  }
  noteWebRemixFailure();
  return null;
}

export interface ResolveAudioOptions {
  signal?: AbortSignal;
  preferredCodec?: "opus" | "aac";
  profiles?: readonly InnertubeProfile[];
}

export function toVideoId(trackId: string): string | null {
  const candidate = trackId.startsWith("yt:") ? trackId.slice(3) : trackId;
  return VIDEO_ID_PATTERN.test(candidate) ? candidate : null;
}

/** start of the error message when googlevideo refused the stream of every profile */
export const STREAMS_REFUSED_MESSAGE =
  "YouTube refused every audio stream from this network";

export async function resolveDirectAudioStream(
  trackId: string,
  options: ResolveAudioOptions = {},
): Promise<ResolvedAudioStream> {
  const videoId = toVideoId(trackId);
  if (!videoId) {
    throw new InnertubeError(
      t("playback.not_youtube_track", { id: trackId }),
      400,
    );
  }

  const failures: string[] = [];
  const custom = options.profiles;
  if (!custom) {
    if (Date.now() >= webRemixGate.retryAt) {
      const stream = await tryWebRemix(videoId, options, failures);
      if (stream) return stream;
    } else {
      failures.push(`WEB_REMIX paused: ${webRemixGate.lastError}`);
    }
  }

  let tried = 0;
  let refused = 0;
  for (const profile of orderedProfiles(custom ?? PLAYBACK_PROFILES)) {
    tried += 1;
    try {
      const stream = await resolveWithProfile(videoId, profile, options);
      preferredProfile = profile;
      return { ...stream, clientName: stream.clientName ?? profile.clientName };
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (isStreamRefused(error)) refused += 1;
      failures.push(`${profile.clientName}: ${errorText(error)}`);
    }
  }

  const detail = failures.join("; ");
  if (tried > 0 && refused === tried) {
    throw new InnertubeError(`${STREAMS_REFUSED_MESSAGE} (${detail}).`, 403);
  }
  throw new InnertubeError(
    t("playback.direct_failed", { failures: detail }),
    502,
  );
}
