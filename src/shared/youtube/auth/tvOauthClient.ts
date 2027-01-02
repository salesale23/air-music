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

type TvHttpBridge = NonNullable<Window["airElectron"]>["youtubeTvHttp"];

function tvHttpBridge(): TvHttpBridge | null {
  return typeof window === "undefined"
    ? null
    : (window.airElectron?.youtubeTvHttp ?? null);
}

async function fetchTvText(url: string, signal?: AbortSignal): Promise<string> {
  const headers: Record<string, string> = TV_PROFILE.userAgent
    ? { [USER_AGENT_HEADER_OVERRIDE]: TV_PROFILE.userAgent }
    : {};
  const bridge = tvHttpBridge();
  if (bridge) {
    // The WebView cannot turn the marker header into the real User-Agent, so the
    // desktop bridge fetches the page and YouTube serves the TV contents.
    const response = await untilAborted(
      bridge(url, Object.entries(headers)),
      signal,
    );
    const ok = response.status >= 200 && response.status < 300;
    if (!ok) {
      throw new Error(
        translate("playback.tv_http", { url, status: response.status }),
      );
    }
    return response.body;
  }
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
