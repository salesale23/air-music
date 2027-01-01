import type { SoundCloudApi, SoundCloudRequestOptions } from "./api";
import {
  parseSoundCloudTrack,
  toSoundCloudTrackId,
  type SoundCloudTrackInfo,
  type SoundCloudTranscoding,
} from "./track";
import {
  playableTranscodings,
  SoundCloudUnavailableError,
  transcodingFormat,
  type SoundCloudCodec,
} from "./transcodings";
import { signedUrlExpiry } from "./signedUrlExpiry";

interface SoundCloudStreamFormat {
  mimeType: string;
  codec: SoundCloudCodec;
  bitrate: number;
}

export interface SoundCloudUrlStream extends SoundCloudStreamFormat {
  url: string;
  expiresAt: string | null;
  contentLength?: number;
  blob?: undefined;
}

export interface SoundCloudBufferedStream extends SoundCloudStreamFormat {
  blob: Blob;
  expiresAt: null;
  contentLength: number;
  url?: undefined;
}

/** Downloads a whole hls (aac/opus) stream; injected because segment fetching runs on app workers. */
export type HlsDownloader = (
  playlistUrl: string,
  options: { signal?: AbortSignal },
) => Promise<Uint8Array<ArrayBuffer>>;

export interface SoundCloudStreamOptions extends SoundCloudRequestOptions {
  downloadHls?: HlsDownloader;
}

export type ResolvedSoundCloudStream = SoundCloudUrlStream | SoundCloudBufferedStream;

const UNSIGNED_TTL_MS = 4 * 60_000;

async function fetchTrackInfo(
  api: SoundCloudApi,
  soundCloudId: string,
  options: SoundCloudRequestOptions,
): Promise<SoundCloudTrackInfo> {
  const response = await api.request(`/tracks/${soundCloudId}`, {}, options);
  if (response.status === 404 || response.status === 410) throw new SoundCloudUnavailableError("not_found");
  if (response.status === 403) throw new SoundCloudUnavailableError("blocked");
  if (!response.ok) throw new Error(`SoundCloud track lookup returned HTTP ${response.status}`);
  const track = parseSoundCloudTrack(await response.json());
  if (!track) throw new SoundCloudUnavailableError("not_found");
  return track;
}

async function mediaUrlFor(
  api: SoundCloudApi,
  track: SoundCloudTrackInfo,
  transcoding: SoundCloudTranscoding,
  options: SoundCloudRequestOptions,
): Promise<string> {
  const params: Record<string, string> = track.trackAuthorization
    ? { track_authorization: track.trackAuthorization }
    : {};
  const response = await api.request(transcoding.url, params, options);
  if (!response.ok) throw new Error(`SoundCloud stream url returned HTTP ${response.status}`);
  const body: unknown = await response.json();
  const url = typeof body === "object" && body !== null && "url" in body ? body.url : undefined;
  if (typeof url !== "string" || !url) throw new Error("SoundCloud stream url response has no url");
  return url;
}

function expiryFor(url: string): string {
  const signed = signedUrlExpiry(url);
  const now = Date.now();
  const expiryMs = signed && signed.getTime() > now ? signed.getTime() : now + UNSIGNED_TTL_MS;
  return new Date(expiryMs).toISOString();
}

async function openTranscoding(
  api: SoundCloudApi,
  track: SoundCloudTrackInfo,
  transcoding: SoundCloudTranscoding,
  options: SoundCloudStreamOptions,
): Promise<ResolvedSoundCloudStream> {
  const format = transcodingFormat(transcoding);
  if (transcoding.protocol === "progressive") {
    const mediaUrl = await mediaUrlFor(api, track, transcoding, options);
    return { ...format, url: mediaUrl, expiresAt: expiryFor(mediaUrl) };
  }
  if (!options.downloadHls) throw new SoundCloudUnavailableError("no_playable_transcoding");
  const mediaUrl = await mediaUrlFor(api, track, transcoding, options);
  const bytes = await options.downloadHls(mediaUrl, { signal: options.signal });
  return { ...format, blob: new Blob([bytes], { type: format.mimeType }), expiresAt: null, contentLength: bytes.byteLength };
}

/** First transcoding that opens: progressive mp3 (signed url) first, else a downloaded hls blob. */
export async function resolveSoundCloudStream(
  api: SoundCloudApi,
  trackId: string,
  options: SoundCloudStreamOptions = {},
): Promise<ResolvedSoundCloudStream> {
  const soundCloudId = toSoundCloudTrackId(trackId);
  if (!soundCloudId) throw new SoundCloudUnavailableError("not_found");
  const track = await fetchTrackInfo(api, soundCloudId, options);
  let lastFailure: unknown = new SoundCloudUnavailableError("no_playable_transcoding");
  for (const transcoding of playableTranscodings(track)) {
    try {
      return await openTranscoding(api, track, transcoding, options);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      lastFailure = error;
    }
  }
  throw lastFailure;
}