import { asRecord } from "@air/shared/json";

export interface SoundCloudTranscoding {
  url: string;
  preset: string;
  protocol: string;
  mimeType: string;
  snipped: boolean;
}

export interface SoundCloudTrackInfo {
  id: number;
  policy: string;
  streamable: boolean;
  durationMs?: number;
  fullDurationMs?: number;
  trackAuthorization?: string;
  transcodings: SoundCloudTranscoding[];
}

function nonEmptyText(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function positiveFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function readTranscoding(raw: unknown): SoundCloudTranscoding | null {
  const record = asRecord(raw);
  if (!record) return null;
  const url = nonEmptyText(record.url);
  const format = asRecord(record.format) ?? {};
  const protocol = nonEmptyText(format.protocol);
  if (!url || !protocol) return null;
  return {
    url,
    preset: nonEmptyText(record.preset) ?? "",
    protocol,
    mimeType: (nonEmptyText(format.mime_type) ?? "").toLowerCase(),
    snipped: record.snipped === true,
  };
}

export function parseSoundCloudTrack(raw: unknown): SoundCloudTrackInfo | null {
  const record = asRecord(raw);
  if (!record || typeof record.id !== "number") return null;
  const media = asRecord(record.media) ?? {};
  const rawTranscodings = Array.isArray(media.transcodings) ? media.transcodings : [];
  const transcodings: SoundCloudTranscoding[] = [];
  for (const item of rawTranscodings) {
    const parsed = readTranscoding(item);
    if (parsed) transcodings.push(parsed);
  }
  return {
    id: record.id,
    policy: (nonEmptyText(record.policy) ?? "ALLOW").toUpperCase(),
    streamable: record.streamable !== false,
    durationMs: positiveFiniteNumber(record.duration),
    fullDurationMs: positiveFiniteNumber(record.full_duration),
    trackAuthorization: nonEmptyText(record.track_authorization),
    transcodings,
  };
}

const TRACK_ID_PATTERN = /^(?:sc:|soundcloud:(?:tracks?:)?)?(\d+)$/;

export function toSoundCloudTrackId(trackId: string): string | null {
  return TRACK_ID_PATTERN.exec(trackId.trim())?.[1] ?? null;
}