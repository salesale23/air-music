import { untilAborted } from "@/shared/utils/abort";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { TV_PROFILE } from "../innertube/playbackProfiles";
import { USER_AGENT_HEADER_OVERRIDE } from "../innertube/userAgentOverride";

const TV_PAGE_URL = "https://www.youtube.com/tv";
const LOAD_TIMEOUT_MS = 30_000;
const BASE_SCRIPT_PATTERN = /\/s\/_\/kabuki\/_\/js\/[^'"\\]+?m=base/;
const CREDENTIALS_PATTERN =
  /clientId:"(?<clientId>[^"]+)",[^"]*?:"(?<clientSecret>[^"]+)"/;

export interface TvOauthClient {
  clientId: string;
  clientSecret: string;
}

let cachedClient: Promise<TvOauthClient> | null = null;

function translate(
  key: string,
  params?: Record<string, string | number>,
): string {
  return createTranslatorSync(getStoredLocale())(key, params);
}

async function fetchTvText(url: string, signal?: AbortSignal): Promise<string> {
  const headers: Record<string, string> = TV_PROFILE.userAgent
    ? { [USER_AGENT_HEADER_OVERRIDE]: TV_PROFILE.userAgent }
    : {};
  const response = await fetch(url, { headers, signal });
  if (!response.ok) {
    throw new Error(
      translate("playback.tv_http", { url, status: response.status }),
    );
  }
  return response.text();
}

export function parseBaseScriptUrl(tvPage: string): string | null {
  const match = BASE_SCRIPT_PATTERN.exec(tvPage);
  return match ? new URL(match[0], TV_PAGE_URL).toString() : null;
}

export function parseTvOauthClient(baseScript: string): TvOauthClient | null {
  const groups = CREDENTIALS_PATTERN.exec(baseScript)?.groups;
  if (!groups?.clientId || !groups.clientSecret) return null;
  return { clientId: groups.clientId, clientSecret: groups.clientSecret };
}

async function loadTvOauthClient(signal?: AbortSignal): Promise<TvOauthClient> {
  const page = await fetchTvText(TV_PAGE_URL, signal);
  const scriptUrl = parseBaseScriptUrl(page);
  if (!scriptUrl) throw new Error(translate("playback.tv_base_missing"));

  const client = parseTvOauthClient(await fetchTvText(scriptUrl, signal));
  if (!client) throw new Error(translate("playback.tv_oauth_missing"));
  return client;
}

export function getTvOauthClient(signal?: AbortSignal): Promise<TvOauthClient> {
  if (!cachedClient) {
    const loading = loadTvOauthClient(
      AbortSignal.timeout(LOAD_TIMEOUT_MS),
    ).catch((error: unknown) => {
      cachedClient = null;
      throw error;
    });
    cachedClient = loading;
  }
  return untilAborted(cachedClient, signal);
}
