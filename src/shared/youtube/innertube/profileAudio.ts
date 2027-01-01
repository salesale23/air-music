import {
  InnertubeError,
  postInnertube,
  type InnertubeProfile,
} from "./innertubeClient";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { resetClientVisitorData } from "../session/visitorSession";
import { getWebPlayer, type WebPlayer } from "./webRemixAudio";
import { assertStreamReachable } from "./streamProbe";
import {
  extractAudioFormats,
  playabilityError,
  requiresBotCheck,
  selectBestAudioFormat,
  toResolvedStream,
  type AudioFormat,
  type ResolvedAudioStream,
} from "./innertubeAudioFormats";

export interface ProfileAudioOptions {
  signal?: AbortSignal;
  preferredCodec?: "opus" | "aac";
}

function t(key: string, params?: Record<string, string | number>): string {
  return createTranslatorSync(getStoredLocale())(key, params);
}

/** clients that use the JS player must send its signature timestamp along */
function requestPayload(
  videoId: string,
  player: WebPlayer | null,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    videoId,
    contentCheckOk: true,
    racyCheckOk: true,
  };
  if (player) {
    payload.playbackContext = {
      contentPlaybackContext: {
        signatureTimestamp: player.signature_timestamp,
      },
    };
  }
  return payload;
}

async function formatUrl(
  format: AudioFormat,
  player: WebPlayer | null,
): Promise<string> {
  if (!player) return format.url;
  return player.decipher(format.url || undefined, format.signatureCipher);
}

function unusableStream(clientName: string, key: string): InnertubeError {
  return new InnertubeError(t(key, { profile: clientName }), 502);
}

/** ask the player endpoint, refreshing visitor data once if YouTube wants a bot check */
async function fetchPlayer(
  videoId: string,
  profile: InnertubeProfile,
  player: WebPlayer | null,
  signal?: AbortSignal,
): Promise<unknown> {
  const body = requestPayload(videoId, player);
  const response = await postInnertube("player", body, { profile, signal });
  if (!requiresBotCheck(response)) return response;
  resetClientVisitorData();
  return postInnertube("player", body, { profile, signal });
}

export async function resolveWithProfile(
  videoId: string,
  profile: InnertubeProfile,
  options: ProfileAudioOptions,
): Promise<ResolvedAudioStream> {
  const player = profile.requiresJsPlayer ? await getWebPlayer() : null;
  const response = await fetchPlayer(videoId, profile, player, options.signal);

  const blocked = playabilityError(response);
  if (blocked) throw new InnertubeError(blocked, 403);

  const usable = extractAudioFormats(response).filter((format) =>
    player ? true : Boolean(format.url),
  );
  const chosen = selectBestAudioFormat(usable, options.preferredCodec);
  if (!chosen) {
    throw unusableStream(profile.clientName, "playback.no_direct_formats");
  }

  const url = await formatUrl(chosen, player);
  if (!url)
    throw unusableStream(profile.clientName, "playback.url_undeciphered");

  const stream = toResolvedStream({ ...chosen, url });
  await assertStreamReachable(stream.url, stream.contentLength, options.signal);
  return stream;
}
