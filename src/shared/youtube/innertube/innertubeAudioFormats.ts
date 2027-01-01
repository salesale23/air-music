import { asArray, asRecord } from "@/shared/utils/json";

export interface AudioFormat {
  itag: number;
  url: string;
  mimeType: string;
  bitrate: number;
  contentLength?: number;
  signatureCipher?: string;
}

export interface ResolvedAudioStream {
  url: string;
  mimeType: string;
  codec: "opus" | "aac";
  bitrate: number;
  itag: number;
  expiresAt: string | null;
  contentLength?: number;
  clientName?: string;
}

const PREFERRED_ITAGS = [251, 140, 250, 249, 139];
const AAC_FIRST_ITAGS = [140, 139, 251, 250, 249];
const FALLBACK_MIME_TYPE = "audio/webm";
const FALLBACK_BITRATE = 160_000;

function toAudioFormat(raw: unknown): AudioFormat | null {
  const format = asRecord(raw);
  if (!format) return null;

  const { itag, mimeType } = format;
  if (typeof itag !== "number" || typeof mimeType !== "string") return null;
  if (!mimeType.startsWith("audio/")) return null;

  const url = typeof format.url === "string" ? format.url : "";
  const signatureCipher =
    typeof format.signatureCipher === "string" && format.signatureCipher
      ? format.signatureCipher
      : undefined;
  if (!url && !signatureCipher) return null;

  const bitrate =
    typeof format.bitrate === "number"
      ? format.bitrate
      : Number(format.averageBitrate) || 0;
  const audio: AudioFormat = { itag, url, mimeType, bitrate };

  const contentLength = Number(format.contentLength);
  if (Number.isFinite(contentLength) && contentLength > 0) {
    audio.contentLength = contentLength;
  }
  if (signatureCipher) audio.signatureCipher = signatureCipher;
  return audio;
}

export function extractAudioFormats(playerResponse: unknown): AudioFormat[] {
  const streamingData = asRecord(asRecord(playerResponse)?.streamingData);
  const formats: AudioFormat[] = [];
  for (const raw of asArray(streamingData?.adaptiveFormats)) {
    const audio = toAudioFormat(raw);
    if (audio) formats.push(audio);
  }
  return formats;
}

export function selectBestAudioFormat(
  formats: AudioFormat[],
  preferredCodec?: "opus" | "aac",
): AudioFormat | null {
  if (formats.length === 0) return null;

  const order = preferredCodec === "aac" ? AAC_FIRST_ITAGS : PREFERRED_ITAGS;
  for (const itag of order) {
    const match = formats.find((format) => format.itag === itag);
    if (match) return match;
  }

  // nothing familiar: fall back to the highest bitrate on offer
  let best: AudioFormat | null = null;
  for (const format of formats) {
    if (best === null || format.bitrate > best.bitrate) best = format;
  }
  return best;
}

function expiryFromUrl(url: string): string | null {
  let expire: number;
  try {
    expire = Number(new URL(url).searchParams.get("expire"));
  } catch {
    return null;
  }
  if (!Number.isFinite(expire) || expire <= 0) return null;
  return new Date(expire * 1000).toISOString();
}

export function toResolvedStream(format: AudioFormat): ResolvedAudioStream {
  const isOpus =
    format.mimeType.includes("opus") || format.mimeType.includes("webm");
  const stream: ResolvedAudioStream = {
    url: format.url,
    mimeType: format.mimeType.split(";")[0]?.trim() || FALLBACK_MIME_TYPE,
    codec: isOpus ? "opus" : "aac",
    bitrate: format.bitrate || FALLBACK_BITRATE,
    itag: format.itag,
    expiresAt: expiryFromUrl(format.url),
  };
  if (format.contentLength) stream.contentLength = format.contentLength;
  return stream;
}

export function requiresBotCheck(playerResponse: unknown): boolean {
  const status = asRecord(asRecord(playerResponse)?.playabilityStatus);
  return status?.status === "LOGIN_REQUIRED";
}

export function playabilityError(playerResponse: unknown): string | null {
  const status = asRecord(asRecord(playerResponse)?.playabilityStatus);
  if (!status || status.status === "OK") return null;
  return typeof status.reason === "string" && status.reason
    ? status.reason
    : `Playability status ${String(status.status)}`;
}
