import { Innertube, Platform } from "youtubei.js/web";
import { getClientVisitorData } from "../session/visitorSession";
import { InnertubeError } from "./innertubeClient";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import {
  selectBestAudioFormat,
  toResolvedStream,
  type AudioFormat,
  type ResolvedAudioStream,
} from "./innertubeAudioFormats";

interface WebRemixSession {
  visitorData: string;
  innertube: Innertube;
}

export type WebPlayer = NonNullable<Innertube["session"]["player"]>;

export interface WebRemixAudioOptions {
  signal?: AbortSignal;
  preferredCodec?: "opus" | "aac";
}

const WEB_REMIX_CLIENT = "YTMUSIC";

let currentSession: Promise<WebRemixSession> | null = null;
let evaluatorReady = false;

function t(key: string): string {
  return createTranslatorSync(getStoredLocale())(key);
}

/** route the library's player script through Electron's sandboxed evaluator */
function installPlayerEvaluator(): void {
  if (evaluatorReady) return;
  Platform.shim.eval = async (data, env) => {
    const evaluate = window.airElectron?.youtubePlayerEval;
    if (!evaluate) throw new InnertubeError(t("playback.yt_needs_newer"), 501);
    const args = {
      n: String(env.n ?? ""),
      sp: String(env.sp ?? ""),
      sig: String(env.sig ?? ""),
    };
    return evaluate(data.output, args);
  };
  evaluatorReady = true;
}

/** the library gets a cookie-less fetch: the web client never acts as the user */
function openSession(visitorData: string): Promise<WebRemixSession> {
  return Innertube.create({
    visitor_data: visitorData,
    user_agent: navigator.userAgent,
    generate_session_locally: true,
    retrieve_player: true,
    fetch: (input, init) => fetch(input, { ...init, credentials: "omit" }),
  }).then((innertube) => ({ visitorData, innertube }));
}

async function getSession(visitorData: string): Promise<WebRemixSession> {
  const previous = currentSession
    ? await currentSession.catch(() => null)
    : null;
  if (previous && previous.visitorData === visitorData) return previous;

  const pending = openSession(visitorData);
  currentSession = pending;
  pending.catch(() => {
    currentSession = null;
  });
  return pending;
}

export function resetWebRemixSession(): void {
  currentSession = null;
}

export async function getWebPlayer(): Promise<WebPlayer> {
  installPlayerEvaluator();
  const visitorData = await getClientVisitorData();
  const { innertube } = await getSession(visitorData);
  const player = innertube.session.player;
  if (!player) {
    throw new InnertubeError(t("playback.yt_player_unavailable"), 502);
  }
  return player;
}

async function mintContentPoToken(videoId: string): Promise<string> {
  const mint =
    typeof window === "undefined" ? undefined : window.airElectron?.mintPoToken;
  if (!mint) throw new InnertubeError(t("playback.po_needs_newer"), 501);
  return mint(videoId);
}

function ensureLive(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException("Aborted", "AbortError");
  }
}

function toAudioCandidates(
  formats: readonly {
    itag: number;
    mime_type: string;
    bitrate?: number;
    average_bitrate?: number;
    content_length?: number | string;
  }[],
): AudioFormat[] {
  return formats.map((format) => {
    const candidate: AudioFormat = {
      itag: format.itag,
      url: "",
      mimeType: format.mime_type,
      bitrate: format.bitrate || format.average_bitrate || 0,
    };
    const size = Number(format.content_length);
    if (size > 0) candidate.contentLength = size;
    return candidate;
  });
}

export async function resolveWebRemixAudioStream(
  videoId: string,
  options: WebRemixAudioOptions = {},
): Promise<ResolvedAudioStream> {
  installPlayerEvaluator();
  const [poToken, visitorData] = await Promise.all([
    mintContentPoToken(videoId),
    getClientVisitorData(),
  ]);
  const signal = options.signal;
  ensureLive(signal);
  const { innertube } = await getSession(visitorData);
  ensureLive(signal);

  const info = await innertube.getBasicInfo(videoId, {
    client: WEB_REMIX_CLIENT,
    po_token: poToken,
  });
  ensureLive(signal);

  const status = info.playability_status?.status;
  if (status !== "OK") {
    throw new InnertubeError(
      info.playability_status?.reason || `WEB_REMIX: ${status}`,
      403,
    );
  }

  const audioFormats = (info.streaming_data?.adaptive_formats ?? []).filter(
    (format) =>
      format.has_audio &&
      !format.has_video &&
      format.mime_type.startsWith("audio/"),
  );
  const candidates = toAudioCandidates(audioFormats);
  const best = selectBestAudioFormat(candidates, options.preferredCodec);
  const source = best
    ? audioFormats.find((format) => format.itag === best.itag)
    : undefined;
  if (!best || !source) {
    throw new InnertubeError(t("playback.web_no_audio"), 502);
  }

  const deciphered = await source.decipher(innertube.session.player);
  ensureLive(signal);
  const url = new URL(deciphered);
  url.searchParams.set("pot", poToken);
  return toResolvedStream({ ...best, url: url.toString() });
}
