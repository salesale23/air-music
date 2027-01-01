import { asRecord, numberValue, stringValue } from "@/shared/utils/json";
import type { TvOauthClient } from "./tvOauthClient";
import {
  requestTvToken,
  YoutubeAuthError,
  type YoutubeAuthTokens,
} from "./tvTokens";

const DEVICE_CODE_URL = "https://www.youtube.com/o/oauth2/device/code";
const TV_SCOPES =
  "http://gdata.youtube.com https://www.googleapis.com/auth/youtube-paid-content";
const DEVICE_GRANT_TYPE = "http://oauth.net/grant_type/device/1.0";
const SLOW_DOWN_STEP_MS = 5000;
const DEFAULT_CODE_LIFETIME_S = 1800;
const DEFAULT_POLL_INTERVAL_S = 5;

export interface TvDeviceCode {
  deviceCode: string;
  userCode: string;
  verificationUrl: string;
  activationUrl: string;
  expiresAt: number;
  intervalMs: number;
}

export async function requestTvDeviceCode(
  client: TvOauthClient,
  signal?: AbortSignal,
): Promise<TvDeviceCode> {
  const response = await fetch(DEVICE_CODE_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_id: client.clientId,
      scope: TV_SCOPES,
      device_id: crypto.randomUUID(),
      device_model: "ytlr::",
    }),
    signal,
  });
  const body = asRecord((await response.json().catch(() => null)) as unknown);
  console.log("[Auth:youtube] device code request ->", response.status);

  const deviceCode = stringValue(body?.device_code);
  const userCode = stringValue(body?.user_code);
  const verificationUrl = stringValue(body?.verification_url);
  const complete = Boolean(deviceCode && userCode && verificationUrl);
  if (!response.ok || !complete) {
    throw new YoutubeAuthError(stringValue(body?.error) ?? "device_code");
  }

  const lifetimeSeconds =
    numberValue(body?.expires_in) ?? DEFAULT_CODE_LIFETIME_S;
  const intervalSeconds =
    numberValue(body?.interval) ?? DEFAULT_POLL_INTERVAL_S;
  return {
    deviceCode: deviceCode as string,
    userCode: userCode as string,
    verificationUrl: verificationUrl as string,
    activationUrl: `${verificationUrl}?user_code=${encodeURIComponent(userCode as string)}`,
    expiresAt: Date.now() + lifetimeSeconds * 1000,
    intervalMs: intervalSeconds * 1000,
  };
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>;
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function pollTvDeviceToken(
  client: TvOauthClient,
  code: TvDeviceCode,
  signal?: AbortSignal,
): Promise<YoutubeAuthTokens> {
  console.log("[Auth:youtube] polling for token exchange (device flow)");
  let intervalMs = code.intervalMs;

  while (Date.now() < code.expiresAt) {
    await pause(intervalMs, signal);
    const result = await requestTvToken(
      {
        client_id: client.clientId,
        client_secret: client.clientSecret,
        code: code.deviceCode,
        grant_type: DEVICE_GRANT_TYPE,
      },
      signal,
    );
    if (result.status === "granted") {
      console.log(
        "[Auth:youtube] token exchange complete, access token received",
      );
      return result.tokens;
    }
    if (result.error === "slow_down") {
      intervalMs += SLOW_DOWN_STEP_MS;
    } else if (result.error !== "authorization_pending") {
      throw new YoutubeAuthError(result.error);
    }
  }
  throw new YoutubeAuthError("expired_token");
}
