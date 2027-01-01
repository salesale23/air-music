import type { Track as LibraryTrack } from "@/shared/types";
import type { ResolvedSoundCloudStream as SoundCloudStream } from "@/shared/media/soundcloud";
import type {
  ResolvedAudioStream as InnertubeStream,
  TvAudioStream as TvBufferedStream,
  TvProgressiveAudioStream as TvProgressiveStream,
} from "@/shared/youtube";

/** Shapes the engine plays: a URL (maybe still downloading) or an in-memory blob. */
export type PlaybackSource =
  "youtube" | "youtube-tv" | "soundcloud" | "local" | "spotify";

interface StreamCore {
  standIn?: boolean;
  resolvedVideoId?: string;
  readonly mimeType: string;
  readonly codec: string;
  readonly bitrate: number;
  readonly contentLength?: number;
  readonly source?: PlaybackSource;
  readonly clientName?: string;
  readonly tvAuth?: boolean;
  readonly itag?: number;
}

export type UrlPlaybackStream = StreamCore & {
  readonly url: string;
  readonly expiresAtMs: number | null;
  readonly blob?: undefined;
  readonly completed?: Promise<Blob>;
  readonly needsFullSource?: () => boolean;
  readonly release?: () => void;
};

export type BufferedPlaybackStream = StreamCore & {
  readonly blob: Blob;
  readonly expiresAtMs: null;
  readonly url?: undefined;
  readonly completed?: undefined;
  readonly needsFullSource?: undefined;
  readonly release?: undefined;
};

export type PlaybackStream = UrlPlaybackStream | BufferedPlaybackStream;

export type PlayableTrack = Pick<
  LibraryTrack,
  | "id"
  | "title"
  | "artists"
  | "durationMs"
  | "artistList"
  | "audioVariant"
  | "spotifyId"
>;

const TV_SOURCE = "youtube-tv" as const;
const YOUTUBE_SOURCE = "youtube" as const;
const SOUNDCLOUD_SOURCE = "soundcloud" as const;
const TV_CLIENT = "TVHTML5";
const TV_AUTH = true;
const MOBILE_AUTH = false;
const NO_EXPIRY = null;

function timestampOf(value: string | null | undefined): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function optionalLength(contentLength: number | undefined): {
  contentLength?: number;
} {
  return contentLength ? { contentLength } : {};
}

export function fromTvStream(input: TvBufferedStream): PlaybackStream {
  return {
    blob: input.blob,
    source: TV_SOURCE,
    clientName: TV_CLIENT,
    tvAuth: TV_AUTH,
    mimeType: input.mimeType,
    codec: input.codec,
    bitrate: input.bitrate,
    contentLength: input.contentLength,
    expiresAtMs: NO_EXPIRY,
  };
}

export function fromTvProgressiveStream(
  input: TvProgressiveStream,
): PlaybackStream {
  const { url, mimeType, codec, bitrate, contentLength } = input;
  return {
    url,
    source: TV_SOURCE,
    clientName: TV_CLIENT,
    tvAuth: TV_AUTH,
    mimeType,
    codec,
    bitrate,
    expiresAtMs: NO_EXPIRY,
    completed: input.completed,
    needsFullSource: input.needsFullSource,
    release: input.release,
    ...optionalLength(contentLength),
  };
}

export function fromSoundCloudStream(input: SoundCloudStream): PlaybackStream {
  const format = {
    source: SOUNDCLOUD_SOURCE,
    mimeType: input.mimeType,
    codec: input.codec,
    bitrate: input.bitrate,
  };
  const { blob, url, contentLength, expiresAt } = input;
  if (blob) {
    return {
      ...format,
      blob,
      expiresAtMs: NO_EXPIRY,
      contentLength,
    };
  }
  return {
    ...format,
    url,
    expiresAtMs: timestampOf(expiresAt),
    ...optionalLength(contentLength),
  };
}

export function fromInnertubeStream(input: InnertubeStream): PlaybackStream {
  const { clientName, contentLength } = input;
  return {
    url: input.url,
    source: YOUTUBE_SOURCE,
    mimeType: input.mimeType,
    codec: input.codec,
    bitrate: input.bitrate,
    itag: input.itag,
    ...(clientName ? { clientName } : {}),
    tvAuth: MOBILE_AUTH,
    expiresAtMs: timestampOf(input.expiresAt),
    ...optionalLength(contentLength),
  };
}
