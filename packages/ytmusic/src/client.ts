/**
 * InnerTube transport: one POST per call to `<origin>/youtubei/v1/<endpoint>`.
 * App specifics (visitor data, OAuth header, user-agent override) are injected
 * through InnertubeClientOptions so the package stays transport-agnostic.
 */

export interface InnertubeProfile {
  clientName: string;
  clientVersion: string;
  clientIdHeader: string;
  origin: string;
  userAgent?: string;
  includeUserAgentInContext?: boolean;
  requiresJsPlayer?: boolean;
  acceptsOAuth?: boolean;
  extraContext?: Record<string, string | number>;
}

export const WEB_REMIX_PROFILE: InnertubeProfile = {
  clientName: "WEB_REMIX",
  clientVersion: "1.20260911.08.00",
  clientIdHeader: "67",
  origin: "https://music.youtube.com",
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

export const WEB_PROFILE: InnertubeProfile = {
  clientName: "WEB",
  clientVersion: "2.20260910.00.00",
  clientIdHeader: "1",
  origin: "https://www.youtube.com",
};

/** status 0 = network failure, 404 = missing entity, 502 = invalid JSON. */
export class InnertubeError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "InnertubeError";
  }
}

export interface InnertubeRequestOptions {
  profile?: InnertubeProfile;
  signal?: AbortSignal;
}

export type InnertubeRequest = (
  endpoint: string,
  body: Record<string, unknown>,
  options?: InnertubeRequestOptions,
) => Promise<unknown>;

export interface InnertubeClientOptions {
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  visitorData?: () => Promise<string>;
  onSessionRejected?: () => void;
  authorization?: (signal?: AbortSignal) => Promise<string | null>;
  onBehalfOfUser?: () => string | null;
  userAgentHeader?: string;
  timeoutMs?: number;
}

const REJECTED_STATUSES = new Set([401, 403]);
const DEFAULT_TIMEOUT_MS = 12_000;

function buildClientContext(profile: InnertubeProfile, visitorData: string): Record<string, unknown> {
  return {
    clientName: profile.clientName,
    clientVersion: profile.clientVersion,
    hl: "en",
    gl: "US",
    ...(visitorData ? { visitorData } : {}),
    ...(profile.includeUserAgentInContext && profile.userAgent ? { userAgent: profile.userAgent } : {}),
    ...profile.extraContext,
  };
}

export function userContext(onBehalfOfUser: string | null): Record<string, unknown> {
  return {
    lockedSafetyMode: false,
    ...(onBehalfOfUser ? { onBehalfOfUser } : {}),
  };
}

function buildHeaders(
  profile: InnertubeProfile,
  visitorData: string,
  authorization: string | null,
  userAgentHeader: string | undefined,
): Record<string, string> {
  return {
    ...(authorization ? { authorization } : {}),
    "content-type": "application/json",
    accept: "application/json",
    "x-youtube-client-name": profile.clientIdHeader,
    "x-youtube-client-version": profile.clientVersion,
    "x-origin": profile.origin,
    ...(visitorData ? { "x-goog-visitor-id": visitorData } : {}),
    ...(profile.userAgent && userAgentHeader ? { [userAgentHeader]: profile.userAgent } : {}),
  };
}

export function createInnertubeRequest(options: InnertubeClientOptions = {}): InnertubeRequest {
  const send = options.fetch ?? ((input: string, init: RequestInit) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return async (endpoint, body, requestOptions = {}) => {
    const profile = requestOptions.profile ?? WEB_REMIX_PROFILE;
    const { signal } = requestOptions;
    const authorization =
      profile.acceptsOAuth && options.authorization
        ? await options.authorization(signal).catch(() => null)
        : null;
    const url = `${profile.origin}/youtubei/v1/${endpoint}?prettyPrint=false`;

    const attempt = async (): Promise<Response> => {
      const visitorData = options.visitorData ? await options.visitorData().catch(() => "") : "";
      const payload = {
        ...body,
        context: {
          client: buildClientContext(profile, visitorData),
          user: userContext(authorization ? (options.onBehalfOfUser?.() ?? null) : null),
        },
      };
      try {
        return await send(url, {
          method: "POST",
          headers: buildHeaders(profile, visitorData, authorization, options.userAgentHeader),
          body: JSON.stringify(payload),
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        if (signal?.aborted) throw error;
        throw new InnertubeError("YouTube Music is unreachable.", 0);
      }
    };

    let response = await attempt();
    if (REJECTED_STATUSES.has(response.status) && options.onSessionRejected) {
      options.onSessionRejected();
      response = await attempt();
    }
    if (!response.ok) {
      throw new InnertubeError(`YouTube Music ${endpoint} failed with HTTP ${response.status}.`, response.status);
    }
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new InnertubeError(`YouTube Music ${endpoint} returned invalid JSON.`, 502);
    }
  };
}