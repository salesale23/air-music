import { log, type LogColor } from "@/shared/utils/logger";
import type { PlaybackSource, PlaybackStream } from "./playbackStream";

function buildSourcePalette(): Record<PlaybackSource, LogColor> {
  return {
    youtube: "red",
    "youtube-tv": "magenta",
    soundcloud: "blue",
    local: "gray",
    spotify: "green",
  };
}

const SOURCE_COLORS = buildSourcePalette();

export type StreamOrigin = {
  readonly source: PlaybackSource;
  readonly standIn: boolean;
  readonly codec: string;
  readonly bitrate: number;
  readonly mimeType: string;
  readonly clientName?: string;
  readonly tvAuth: boolean;
  readonly itag?: number;
  readonly resolvedVideoId?: string;
  readonly contentLength?: number;
  readonly requestedAtMs: number;
};

const originByTrack = new Map<string, StreamOrigin>();

export function rememberStreamOrigin(
  trackKey: string,
  input: PlaybackStream,
): void {
  const origin: StreamOrigin = {
    requestedAtMs: Date.now(),
    source: input.source ?? "youtube",
    standIn: Boolean(input.standIn),
    codec: input.codec,
    bitrate: input.bitrate,
    mimeType: input.mimeType,
    clientName: input.clientName,
    tvAuth: Boolean(input.tvAuth),
    itag: input.itag,
    resolvedVideoId: input.resolvedVideoId,
    contentLength: input.contentLength,
  };
  originByTrack.set(trackKey, origin);
}

export const getStreamOrigin = (trackKey: string): StreamOrigin | null =>
  originByTrack.get(trackKey) ?? null;

type NowPlayingTrack = {
  readonly id: string;
  readonly title: string;
  readonly artists: string;
};

function describeDetails(
  origin: StreamOrigin | undefined,
  fromCache: boolean,
  latencyMs: number,
): string[] {
  const candidates: Array<string | null> = [
    origin?.standIn ? "youtube stand-in" : null,
    origin?.codec || null,
    origin?.bitrate ? `${Math.round(origin.bitrate / 1000)} kbps` : null,
    fromCache ? "from cache" : null,
  ];
  const details = candidates.filter((part): part is string => part !== null);
  details.push(`${latencyMs} ms`);
  return details;
}

/** One-line playback trace: source colour, codec/bitrate, cache hit and resolve latency. */
export function logNowPlaying(
  track: NowPlayingTrack,
  fromCache: boolean,
  latencyMs: number,
): void {
  const found = originByTrack.get(track.id);
  const color = found ? SOURCE_COLORS[found.source] : "gray";
  const label = found?.source ?? "cache";
  const segments = describeDetails(found, fromCache, latencyMs);
  log(
    color,
    label,
    `now playing "${track.title}" — ${track.artists} · ${segments.join(" · ")}`,
  );
}
