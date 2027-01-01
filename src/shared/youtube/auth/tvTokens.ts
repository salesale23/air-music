import { asRecord, numberValue, stringValue } from "@/shared/utils/json";
import type { TvOauthClient } from "./tvOauthClient";

const TOKEN_URL = "https://www.youtube.com/o/oauth2/token";
const DEFAULT_TOKEN_TYPE = "Bearer";
const DEFAULT_LIFETIME_SECONDS = 3600;

export interface YoutubeAuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresAt: number;
  scope?: string;
}

export type TvTokenResult =
  | { status: "granted"; tokens: YoutubeAuthTokens }
  | { status: "failed"; error: string };

export class YoutubeAuthError extends Error {
  constructor(public readonly code: string) {
    super(`YouTube sign-in failed: ${code}.`);
    this.name = "YoutubeAuthError";
  }
}

function parseTokenResponse(
  body: unknown,
  fallbackRefreshToken?: string,
): TvTokenResult {
  const payload = asRecord(body);

  const error = stringValue(payload?.error);
  if (error) return { status: "failed", error };

  const accessToken = stringValue(payload?.access_token);
  const refreshToken =
    stringValue(payload?.refresh_token) ?? fallbackRefreshToken;
  if (!accessToken || !refreshToken) {
    return { status: "failed", error: "invalid_response" };
  }

  const expiresInSeconds =
    numberValue(payload?.expires_in) ?? DEFAULT_LIFETIME_SECONDS;
  const scope = stringValue(payload?.scope);
  const tokens: YoutubeAuthTokens = {
    accessToken,
    refreshToken,
    tokenType: stringValue(payload?.token_type) ?? DEFAULT_TOKEN_TYPE,
    expiresAt: Date.now() + expiresInSeconds * 1000,
    ...(scope ? { scope } : {}),
  };
  return { status: "granted", tokens };
}

export async function requestTvToken(
  grant: Record<string, string>,
  signal?: AbortSignal,
  fallbackRefreshToken?: string,
): Promise<TvTokenResult> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(grant),
    signal,
  });
  const body: unknown = await response.json().catch(() => null);
  console.log(
    "[Auth:youtube] token endpoint ->",
    response.status,
    grant.grant_type ?? "grant",
  );

  const result = parseTokenResponse(body, fallbackRefreshToken);
  if (result.status === "granted" && !response.ok) {
    return { status: "failed", error: `http_${response.status}` };
  }
  return result;
}

export async function refreshTvTokens(
  client: TvOauthClient,
  refreshToken: string,
  signal?: AbortSignal,
): Promise<YoutubeAuthTokens> {
  const result = await requestTvToken(
    {
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    },
    signal,
    refreshToken,
  );
  if (result.status === "failed") throw new YoutubeAuthError(result.error);
  return result.tokens;
}

export function toAuthorizationHeader(tokens: YoutubeAuthTokens): string {
  return `${tokens.tokenType} ${tokens.accessToken}`;
}
