import { buildUserContext, InnertubeError } from "../innertube/innertubeClient";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { TV_PROFILE } from "../innertube/playbackProfiles";
import { USER_AGENT_HEADER_OVERRIDE } from "../innertube/userAgentOverride";
import type { TvSession } from "./tvWorker";

const PLAYER_URL =
  "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
const CPN_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export interface TvPlayerRequest {
  videoId: string;
  session: TvSession;
  signatureTimestamp: number;
  authorization: string;
  cpn: string;
  signal?: AbortSignal;
}

export function createCpn(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let cpn = "";
  for (const byte of bytes) cpn += CPN_ALPHABET.charAt(byte & 63);
  return cpn;
}

export function tvUserAgent(): string {
  return TV_PROFILE.userAgent ?? "";
}

function clientContext(session: TvSession) {
  const userAgent = tvUserAgent();
  return {
    clientName: TV_PROFILE.clientName,
    clientVersion: session.clientVersion,
    hl: "en",
    gl: "US",
    userAgent,
    visitorData: session.visitorData,
    tvAppInfo: { livingRoomPoTokenId: session.livingRoomPoTokenId },
  };
}

function playerPayload(request: TvPlayerRequest) {
  return {
    videoId: request.videoId,
    cpn: request.cpn,
    contentCheckOk: true,
    racyCheckOk: true,
    context: {
      client: clientContext(request.session),
      user: buildUserContext(request.authorization),
    },
    playbackContext: {
      contentPlaybackContext: {
        html5Preference: "HTML5_PREF_WANTS",
        signatureTimestamp: request.signatureTimestamp,
      },
    },
  };
}

function playerHeaders(request: TvPlayerRequest): Record<string, string> {
  const { session } = request;
  return {
    "content-type": "application/json",
    authorization: request.authorization,
    "x-youtube-client-name": TV_PROFILE.clientIdHeader,
    "x-youtube-client-version": session.clientVersion,
    "x-goog-visitor-id": session.visitorData,
    [USER_AGENT_HEADER_OVERRIDE]: tvUserAgent(),
  };
}

export async function requestTvPlayer(
  request: TvPlayerRequest,
): Promise<unknown> {
  const response = await fetch(PLAYER_URL, {
    method: "POST",
    signal: request.signal,
    headers: playerHeaders(request),
    body: JSON.stringify(playerPayload(request)),
  });
  if (!response.ok) {
    const message = createTranslatorSync(getStoredLocale())(
      "playback.tv_player_http",
      { status: response.status },
    );
    throw new InnertubeError(message, response.status);
  }
  return response.json();
}
