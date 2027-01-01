import { SabrStream } from "googlevideo/sabr-stream";
import { VideoPlaybackAbrRequest } from "googlevideo/protos";
import {
  base64ToU8,
  buildSabrFormat,
  EnabledTrackTypes,
} from "googlevideo/utils";
import { USER_AGENT_HEADER_OVERRIDE } from "../innertube/userAgentOverride";
import type { TvPlayerData } from "./tvPlayerResponse";
import { tvUserAgent } from "./tvPlayerRequest";

const TV_CLIENT_NAME = 7;
const TV_CLIENT_INFO = {
  hl: "en_US",
  deviceMake: "Unknown",
  deviceModel: "Unknown",
  osName: "Unknown_0",
};
const FALLBACK_MIME_TYPE = 'audio/webm; codecs="opus"';

export interface TvSabrDownload {
  url: string;
  player: TvPlayerData;
  clientVersion: string;
  poToken: string;
  videoId: string;
}

export interface TvSabrFormat {
  mimeType: string;
  bitrate: number;
  contentLength: number;
  durationMs: number;
}

export interface TvSabrStream {
  format: TvSabrFormat;
  reader: ReadableStreamDefaultReader<ArrayBufferView<ArrayBufferLike>>;
  abort: () => void;
}

/** stamp the living-room client fields onto an outgoing SABR request body */
function stampTvClientInfo(
  body: BodyInit | null | undefined,
): BodyInit | null | undefined {
  if (!(body instanceof Uint8Array)) return body;
  const decoded = VideoPlaybackAbrRequest.decode(body);
  decoded.streamerContext = {
    sabrContexts: [],
    unsentSabrContexts: [],
    ...decoded.streamerContext,
    clientInfo: { ...decoded.streamerContext?.clientInfo, ...TV_CLIENT_INFO },
  };
  return VideoPlaybackAbrRequest.encode(decoded).finish();
}

const tvFetch: typeof fetch = (input, init = {}) => {
  const headers = new Headers(init.headers);
  headers.set(USER_AGENT_HEADER_OVERRIDE, tvUserAgent());
  const body = stampTvClientInfo(init.body);
  return fetch(input, { ...init, headers, body });
};

/** copy a reader chunk into a standalone buffer the media source can keep */
export function copyChunk(
  value: ArrayBufferView<ArrayBufferLike>,
): Uint8Array<ArrayBuffer> {
  const standalone = new Uint8Array(value.byteLength);
  const view = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  standalone.set(view);
  return standalone;
}

export function startTvSabr(download: TvSabrDownload): TvSabrStream {
  const poTokenBytes = base64ToU8(download.poToken);
  const stream = new SabrStream({
    videoId: download.videoId,
    formats: download.player.formats.map((format) => buildSabrFormat(format)),
    serverAbrStreamingUrl: download.url,
    videoPlaybackUstreamerConfig: download.player.ustreamerConfig,
    clientInfo: {
      clientName: TV_CLIENT_NAME,
      clientVersion: download.clientVersion,
    },
    poToken: download.poToken,
    fetchFunction: tvFetch,
    callbacks: { onMintPoToken: () => Promise.resolve(poTokenBytes) },
  });
  const started = stream.start({
    enabledTrackTypes: EnabledTrackTypes.AUDIO_ONLY,
    audioPreferences: { container: "webm" },
    isPostLiveDvr: false,
  });
  const audio = started.selectedFormats.audioFormat;
  const format: TvSabrFormat = {
    mimeType: audio.mimeType ?? FALLBACK_MIME_TYPE,
    bitrate: audio.averageBitrate ?? audio.bitrate,
    contentLength: audio.contentLength ?? 0,
    durationMs: Number(audio.approxDurationMs) || 0,
  };
  return {
    format,
    reader: started.audioStream.getReader(),
    abort: () => {
      void stream.abort();
    },
  };
}
