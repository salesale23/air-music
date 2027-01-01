import { untilAborted } from "@/shared/utils/abort";
import { getTvOauthClient } from "./tvOauthClient";
import {
  pollTvDeviceToken,
  requestTvDeviceCode,
  type TvDeviceCode,
} from "./tvDeviceFlow";
import {
  refreshTvTokens,
  toAuthorizationHeader,
  YoutubeAuthError,
  type YoutubeAuthTokens,
} from "./tvTokens";

const STORAGE_KEYS = {
  session: "air_youtube_tv_session",
  pageId: "air_youtube_page_id",
} as const;
const REVOKE_URL = "https://www.youtube.com/o/oauth2/revoke";
const REFRESH_MARGIN_MS = 60_000;
const REFRESH_TIMEOUT_MS = 30_000;
/** refresh errors that mean the grant is gone for good and the session must be dropped */
const DEAD_GRANT_CODES = new Set(["invalid_grant", "unauthorized_client"]);

type MainYoutubeAuthBridge = NonNullable<
  NonNullable<Window["airElectron"]>["youtubeAuthSession"]
>;

let session: YoutubeAuthTokens | null | undefined;
let pageId: string | null | undefined;
let pendingRefresh: Promise<YoutubeAuthTokens | null> | null = null;

function mainBridge(): MainYoutubeAuthBridge | null {
  return typeof window === "undefined"
    ? null
    : (window.airElectron?.youtubeAuthSession ?? null);
}

function notifyChanged(): void {
  globalThis.dispatchEvent?.(new Event("youtube-auth:changed"));
}

function readLocalSession(): YoutubeAuthTokens | null {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEYS.session);
    return raw ? (JSON.parse(raw) as YoutubeAuthTokens) : null;
  } catch {
    return null;
  }
}

function writeLocalSession(next: YoutubeAuthTokens | null): void {
  if (next) {
    globalThis.localStorage?.setItem(
      STORAGE_KEYS.session,
      JSON.stringify(next),
    );
  } else {
    globalThis.localStorage?.removeItem(STORAGE_KEYS.session);
  }
}

function dropLocalSession(): void {
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEYS.session);
  } catch {}
}

function load(): YoutubeAuthTokens | null {
  const bridge = mainBridge();
  if (!bridge) return readLocalSession();

  try {
    return bridge.get() as YoutubeAuthTokens | null;
  } catch (err) {
    console.error("[YouTube] reading the stored session failed:", err);
    return null;
  }
}

function save(next: YoutubeAuthTokens | null): void {
  session = next;
  const bridge = mainBridge();
  if (bridge) {
    dropLocalSession();
    void bridge
      .set(next)
      .catch((err) =>
        console.error("[YouTube] saving the session failed:", err),
      );
  } else {
    try {
      writeLocalSession(next);
    } catch {
      return;
    }
  }
  notifyChanged();
}

function storePageId(next: string | null): void {
  pageId = next;
  try {
    if (next) {
      globalThis.localStorage?.setItem(STORAGE_KEYS.pageId, next);
    } else {
      globalThis.localStorage?.removeItem(STORAGE_KEYS.pageId);
    }
  } catch {
    return;
  }
}

export function getYoutubePageId(): string | null {
  if (pageId !== undefined) return pageId;
  try {
    pageId = globalThis.localStorage?.getItem(STORAGE_KEYS.pageId) ?? null;
  } catch {
    pageId = null;
  }
  return pageId;
}

export function selectYoutubePageId(next: string | null): void {
  if (next === getYoutubePageId()) return;
  storePageId(next);
  notifyChanged();
}

export function getYoutubeSessionKey(): string | null {
  const tokens = getYoutubeAuthTokens();
  if (!tokens) return null;
  return `${tokens.refreshToken}:${getYoutubePageId() ?? ""}`;
}

export function getYoutubeAuthTokens(): YoutubeAuthTokens | null {
  if (session === undefined) session = load();
  return session;
}

export function isYoutubeSignedIn(): boolean {
  return getYoutubeAuthTokens() !== null;
}

export function startYoutubeTvSignIn(
  signal?: AbortSignal,
): Promise<TvDeviceCode> {
  return getTvOauthClient(signal).then((client) =>
    requestTvDeviceCode(client, signal),
  );
}

export async function completeYoutubeTvSignIn(
  code: TvDeviceCode,
  signal?: AbortSignal,
): Promise<YoutubeAuthTokens> {
  const client = await getTvOauthClient(signal);
  const tokens = await pollTvDeviceToken(client, code, signal);
  storePageId(null);
  save(tokens);
  return tokens;
}

async function refresh(
  current: YoutubeAuthTokens,
): Promise<YoutubeAuthTokens | null> {
  const signal = AbortSignal.timeout(REFRESH_TIMEOUT_MS);
  try {
    const client = await getTvOauthClient(signal);
    const next = await refreshTvTokens(client, current.refreshToken, signal);
    save(next);
    return next;
  } catch (error) {
    const grantIsDead =
      error instanceof YoutubeAuthError && DEAD_GRANT_CODES.has(error.code);
    if (grantIsDead) save(null);
    throw error;
  }
}

export async function getYoutubeAuthorization(
  signal?: AbortSignal,
): Promise<string | null> {
  const current = getYoutubeAuthTokens();
  if (!current) return null;
  if (current.expiresAt - REFRESH_MARGIN_MS > Date.now()) {
    return toAuthorizationHeader(current);
  }

  pendingRefresh ??= refresh(current).finally(() => {
    pendingRefresh = null;
  });
  const next = await untilAborted(pendingRefresh, signal);
  return next ? toAuthorizationHeader(next) : null;
}

export const GOOGLE_OAUTH2_AUTHORIZE_URL =
  "https://accounts.google.com/o/oauth2/v2/auth";

export function buildGoogleOAuth2AuthorizeUrl(input: {
  clientId: string;
  redirectUri: string;
  scope?: string;
  state?: string;
}): string {
  const query: Record<string, string> = {
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: input.scope ?? "https://www.googleapis.com/auth/youtube",
    access_type: "offline",
    prompt: "consent",
  };
  if (input.state) query.state = input.state;
  return `${GOOGLE_OAUTH2_AUTHORIZE_URL}?${new URLSearchParams(query).toString()}`;
}

export async function signOutYoutube(): Promise<void> {
  const current = getYoutubeAuthTokens();
  storePageId(null);
  save(null);
  if (!current) return;
  const revokeUrl = `${REVOKE_URL}?token=${encodeURIComponent(current.refreshToken)}`;
  await fetch(revokeUrl, { method: "POST" }).catch(() => undefined);
}
