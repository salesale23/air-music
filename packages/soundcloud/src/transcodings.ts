import type { SoundCloudTrackInfo, SoundCloudTranscoding } from "./track";

export type SoundCloudUnavailableReason =
  | "not_found"
  | "blocked"
  | "preview_only"
  | "not_streamable"
  | "no_playable_transcoding"
  | "encrypted";

export class SoundCloudUnavailableError extends Error {
  constructor(readonly reason: SoundCloudUnavailableReason) {
    super(`SoundCloud track unavailable (${reason})`);
    this.name = "SoundCloudUnavailableError";
  }
}

export type SoundCloudCodec = "mp3" | "aac" | "opus";

export interface TranscodingFormat {
  codec: SoundCloudCodec;
  mimeType: string;
  bitrate: number;
}

const PREVIEW_GAP_MS = 5_000;

function looksLikePreview(track: SoundCloudTrackInfo): boolean {
  if (track.policy === "SNIP") return true;
  if (track.transcodings.length > 0 && track.transcodings.every((item) => item.snipped)) return true;
  return Boolean(
    track.durationMs &&
      track.fullDurationMs &&
      track.durationMs < track.fullDurationMs - PREVIEW_GAP_MS,
  );
}

function presetBitrate(preset: string, fallback: number): number {
  const kbps = Number(/(\d+)k/i.exec(preset)?.[1]);
  return Number.isFinite(kbps) && kbps > 0 ? kbps * 1000 : fallback;
}

export function transcodingFormat(transcoding: SoundCloudTranscoding): TranscodingFormat {
  const { mimeType, preset } = transcoding;
  if (mimeType.includes("opus") || preset.startsWith("opus")) {
    return { codec: "opus", mimeType: 'audio/ogg; codecs="opus"', bitrate: presetBitrate(preset, 64_000) };
  }
  if (mimeType.includes("mp4") || mimeType.includes("aac") || preset.startsWith("aac")) {
    return { codec: "aac", mimeType: "audio/mp4", bitrate: presetBitrate(preset, 128_000) };
  }
  return { codec: "mp3", mimeType: "audio/mpeg", bitrate: presetBitrate(preset, 128_000) };
}

/** Lower plays sooner: progressive mp3, then other progressive, then hls mp3, mp4, rest. */
function preferenceRank(transcoding: SoundCloudTranscoding): number {
  const isMpeg = transcoding.mimeType.startsWith("audio/mpeg");
  if (transcoding.protocol === "progressive") return isMpeg ? 0 : 1;
  if (isMpeg) return 2;
  if (transcoding.mimeType.includes("mp4")) return 3;
  return 4;
}

function isPlayableTranscoding(transcoding: SoundCloudTranscoding): boolean {
  if (transcoding.snipped) return false;
  if (transcoding.protocol === "progressive") return true;
  return transcoding.protocol === "hls" && !transcoding.mimeType.includes("mpegurl");
}

export function playableTranscodings(track: SoundCloudTrackInfo): SoundCloudTranscoding[] {
  if (track.policy === "BLOCK") throw new SoundCloudUnavailableError("blocked");
  if (looksLikePreview(track)) throw new SoundCloudUnavailableError("preview_only");
  if (!track.streamable) throw new SoundCloudUnavailableError("not_streamable");
  const playable = track.transcodings
    .filter(isPlayableTranscoding)
    .sort((a, b) => preferenceRank(a) - preferenceRank(b));
  if (playable.length === 0) throw new SoundCloudUnavailableError("no_playable_transcoding");
  return playable;
}