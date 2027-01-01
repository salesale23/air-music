import {
  asRecord,
  numberValue,
  recordAt,
  stringValue,
} from "@/shared/utils/json";
import { fetchSpotifySecret, fetchSpotifyServerTime } from "./spotifySecret";
import { generateTotp, spotifySecretBytes } from "./spotifyTotp";

export interface SpotifySession {
  accessToken: string;
  clientToken: string;
  expiresAt: number;
}

export const SPOTIFY_CLIENT_VERSION = "1.3.2.216.g7f3fbea1";

const TOKEN_ENDPOINT = `https://open.spotify.com/api/token`;
const CLIENT_TOKEN_ENDPOINT = "https://clienttoken.spotify.com/v1/clienttoken";
const JSON_MIME = "application/json";
const ACCEPT_HEADER = `accept`;
const CONTENT_TYPE_HEADER = "content-type";
const POST_METHOD = "POST";
const WEB_PLAYER = "web-player";
const TOKEN_REASON = "init";
const TOTP_UNAVAILABLE = "unavailable";
const MISSING_ACCESS_TOKEN = "Spotify guest token response missing accessToken";
const GRANTED_TOKEN_KEY = "granted_token";
const EMPTY_TOKEN = "";
const CLIENT_ID = "d8a5ed958d274c2e8ee717e6a4b0971d";
const DEVICE_BRAND = "Apple";
const DEVICE_MODEL = "unknown";
const DEVICE_OS = "macOS";
const DEVICE_OS_VERSION = "unknown";
const DEVICE_ID = "d9b7ebf9-813c-4c6e-8d82-841f71a0670d";
const DEVICE_TYPE = "computer";
const TOKEN_LIFETIME_FALLBACK_MS = 3500_000;
const SESSION_REFRESH_MARGIN_MS = 60_000;

// static client fingerprint expected by the guest client-token endpoint
const CLIENT_TOKEN_BODY = {
  client_data: {
    client_version: SPOTIFY_CLIENT_VERSION,
    client_id: CLIENT_ID,
    js_sdk_data: {
      device_brand: DEVICE_BRAND,
      device_model: DEVICE_MODEL,
      os: DEVICE_OS,
      os_version: DEVICE_OS_VERSION,
      device_id: DEVICE_ID,
      device_type: DEVICE_TYPE,
      platform_identifier: WEB_PLAYER,
    },
  },
};

let sessionCache: SpotifySession | null = null;

export function resetSpotifySessionCache(): void {
  sessionCache = null;
}

async function requestAccessToken(
  signal?: AbortSignal,
): Promise<{ accessToken: string; expiresAt: number }> {
  const { secret: secretString, version: secretVersion } =
    await fetchSpotifySecret(signal);
  const secretBytes = spotifySecretBytes(secretString);
  const serverTime = await fetchSpotifyServerTime(signal);
  const totpClient = await generateTotp(secretBytes, Date.now());
  const totpServer = serverTime
    ? await generateTotp(secretBytes, serverTime * 1000)
    : TOTP_UNAVAILABLE;

  const tokenParams = new URLSearchParams({
    reason: TOKEN_REASON,
    productType: WEB_PLAYER,
    totp: totpClient,
    totpServer,
    totpVer: String(secretVersion),
  });
  const reply = await fetch(`${TOKEN_ENDPOINT}?${tokenParams.toString()}`, {
    headers: { [ACCEPT_HEADER]: JSON_MIME },
    signal,
  });
  if (!reply.ok)
    throw new Error(`Failed to obtain Spotify guest token (${reply.status})`);

  const payload = asRecord((await reply.json()) as unknown);
  const accessToken = stringValue(payload?.accessToken);
  if (!accessToken) throw new Error(MISSING_ACCESS_TOKEN);
  const expiresAt =
    numberValue(payload?.accessTokenExpirationTimestampMs) ??
    Date.now() + TOKEN_LIFETIME_FALLBACK_MS;
  return { accessToken, expiresAt };
}

async function requestClientToken(signal?: AbortSignal): Promise<string> {
  const reply = await fetch(CLIENT_TOKEN_ENDPOINT, {
    method: POST_METHOD,
    headers: {
      [ACCEPT_HEADER]: JSON_MIME,
      [CONTENT_TYPE_HEADER]: JSON_MIME,
    },
    body: JSON.stringify(CLIENT_TOKEN_BODY),
    signal,
  });
  const payload: unknown = await reply.json();
  const granted = recordAt(payload, GRANTED_TOKEN_KEY)?.token;
  return stringValue(granted) ?? EMPTY_TOKEN;
}

export async function getSpotifyGuestSession(
  signal?: AbortSignal,
): Promise<SpotifySession> {
  if (
    sessionCache &&
    Date.now() < sessionCache.expiresAt - SESSION_REFRESH_MARGIN_MS
  ) {
    return sessionCache;
  }
  const { accessToken, expiresAt } = await requestAccessToken(signal);
  const clientToken = await requestClientToken(signal);
  sessionCache = { accessToken, clientToken, expiresAt };
  return sessionCache;
}
