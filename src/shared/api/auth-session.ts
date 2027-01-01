import type { AuthTokens, AuthUser } from "../contracts";
import { getApiBaseUrl } from "./baseUrl";
import { buildRoute } from "./route";

export type { AuthTokens, AuthUser };

const STORAGE_KEY = "air_auth_session";
const SESSION_EVENT = "auth:changed";
const REFRESH_WINDOW_MS = 120_000;
const REFRESH_ATTEMPTS = 2;
const DEAD_REFRESH_CODES = new Set([
  "INVALID_REFRESH_TOKEN",
  "REFRESH_SESSION_EXPIRED",
]);

type MainAuthBridge = NonNullable<
  NonNullable<Window["airElectron"]>["authSession"]
>;

/** State the module keeps between its calls. */
interface SessionRuntime {
  /** The session held in memory, or null while signed out. */
  session: AuthTokens | null;
  /** True once main has been queried for its stored session. */
  mainQueried: boolean;
  /** Detaches the main-process change listener once attached. */
  detachMain: (() => void) | null;
  /** The refresh shared by every caller while it is pending. */
  pendingRefresh: Promise<AuthTokens | null> | null;
}

const runtime: SessionRuntime = {
  session: null,
  mainQueried: false,
  detachMain: null,
  pendingRefresh: null,
};

function inBrowser(): boolean {
  return typeof window !== "undefined";
}

function getMainBridge(): MainAuthBridge | null {
  if (!inBrowser()) return null;
  return window.airElectron?.authSession ?? null;
}

function readStoredSession(): AuthTokens | null {
  if (!inBrowser()) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthTokens;
  } catch {
    return null;
  }
}

function removeStoredSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function emitSessionChange(): void {
  if (inBrowser()) window.dispatchEvent(new Event(SESSION_EVENT));
}

function tokensMoved(
  before: AuthTokens | null,
  after: AuthTokens | null,
): boolean {
  return (
    before?.refreshToken !== after?.refreshToken ||
    before?.accessToken !== after?.accessToken
  );
}

/** Makes the given session the new truth, telling listeners when the tokens moved. */
function commitSession(next: AuthTokens | null): void {
  const moved = tokensMoved(runtime.session, next);
  runtime.session = next;
  if (moved) emitSessionChange();
}

function attachMainListener(bridge: MainAuthBridge): void {
  if (runtime.detachMain) return;
  runtime.detachMain = bridge.onChange((next) =>
    commitSession(next as AuthTokens | null),
  );
}

function pullFromMain(bridge: MainAuthBridge): AuthTokens | null {
  attachMainListener(bridge);
  let stored: AuthTokens | null = null;
  try {
    stored = bridge.get() as AuthTokens | null;
  } catch (err) {
    console.error("[Auth] reading the stored session failed:", err);
  }
  runtime.mainQueried = true;
  return stored;
}

export function getAuthSession(): AuthTokens | null {
  if (runtime.session) return runtime.session;
  const bridge = getMainBridge();
  if (!bridge) {
    runtime.session = readStoredSession();
  } else if (!runtime.mainQueried) {
    runtime.session = pullFromMain(bridge);
  }
  return runtime.session;
}

if (inBrowser()) {
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY || getMainBridge()) return;
    runtime.session = readStoredSession();
    emitSessionChange();
  });
}

export function setAuthSession(next: AuthTokens | null): void {
  runtime.session = next;
  const bridge = getMainBridge();
  if (bridge) {
    attachMainListener(bridge);
    runtime.mainQueried = true;
    removeStoredSession();
    void bridge
      .set(next)
      .catch((err) => console.error("[Auth] saving the session failed:", err));
  } else if (inBrowser()) {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else removeStoredSession();
  }
  emitSessionChange();
}

/**
 * Returns the timestamp in milliseconds when the access token expires,
 * or null if unknown.
 */
export function getSessionExpiryMs(s: AuthTokens | null): number | null {
  // the server sends the access token's real exp as an iso string
  const expiry = s ? new Date(s.accessTokenExpiresAt).getTime() : NaN;
  const usable = Number.isFinite(expiry) && expiry > 0;
  return usable ? expiry : null;
}

/** The refreshed token if the session got renewed, otherwise the old one when still valid. */
async function renewExpiringToken(
  expiresAtMs: number,
  previousToken: string,
): Promise<string | null> {
  const refreshed = await refreshAuthSession();
  if (refreshed?.accessToken) return refreshed.accessToken;
  // a failed refresh only matters once the token has really run out
  if (expiresAtMs > Date.now()) return previousToken;
  return null;
}

/**
 * Returns a valid access token. If a refresh is already in progress, awaits it.
 * If the current access token is about to expire (< 120s) or already expired,
 * proactively triggers a single atomic session refresh and returns the fresh access token.
 */
export async function getValidAccessToken(): Promise<string | null> {
  const shared = runtime.pendingRefresh;
  if (shared) {
    const refreshed = await shared;
    return refreshed?.accessToken ?? getAuthSession()?.accessToken ?? null;
  }

  const current = getAuthSession();
  const token = current?.accessToken;
  if (!current || !token) return null;

  const expiresAtMs = getSessionExpiryMs(current);
  if (expiresAtMs === null || expiresAtMs - Date.now() >= REFRESH_WINDOW_MS) {
    return token;
  }
  return renewExpiringToken(expiresAtMs, token);
}

function combineSessions(current: AuthTokens, next: AuthTokens): AuthTokens {
  return {
    ...current,
    ...next,
    user: next.user || current.user,
  };
}

export function refreshAuthSession(): Promise<AuthTokens | null> {
  if (runtime.pendingRefresh) return runtime.pendingRefresh;

  const current = getAuthSession();
  if (!current?.refreshToken) return Promise.resolve(null);

  const attemptRefresh = async (): Promise<AuthTokens | null> => {
    try {
      const bridge = getMainBridge();
      if (bridge) return await refreshThroughMain(bridge, current);
      return await refreshInWindow(current);
    } catch (err) {
      console.error("[Auth] refreshAuthSession request failed:", err);
      return null;
    } finally {
      runtime.pendingRefresh = null;
    }
  };

  runtime.pendingRefresh = attemptRefresh();
  return runtime.pendingRefresh;
}

async function refreshThroughMain(
  bridge: MainAuthBridge,
  current: AuthTokens,
): Promise<AuthTokens | null> {
  const result = await bridge.refresh({
    apiBaseUrl: getApiBaseUrl(),
    refreshToken: current.refreshToken,
  });
  commitSession(result.session as AuthTokens | null);
  const reason = result.reason ?? "unknown";
  if (result.outcome === "signed_out") {
    console.warn(`[Auth] signed out: refresh token rejected (${reason})`);
  } else if (result.outcome === "transient") {
    console.warn(`[Auth] refresh failed (${reason}), keeping the session`);
  }
  const renewed =
    result.outcome === "refreshed" || result.outcome === "rotated";
  return renewed ? (result.session as AuthTokens | null) : null;
}

type RejectionVerdict =
  | { settled: true; session: AuthTokens | null }
  | { settled: false; reason: string };

/** Decides what an unsuccessful refresh response means for the session. */
async function judgeRejection(
  response: Response,
  usedRefreshToken: string,
): Promise<RejectionVerdict> {
  const status = response.status;
  if (status !== 401 && status !== 403) {
    console.warn(`[Auth] refresh failed with ${status}, keeping the session`);
    return { settled: true, session: null };
  }
  const takenOver = rotatedElsewhere(usedRefreshToken);
  if (takenOver) return { settled: true, session: takenOver };
  const code = await rejectionCode(response);
  const reason = [String(status), code].filter(Boolean).join(" ");
  if (!DEAD_REFRESH_CODES.has(code)) return { settled: false, reason };
  console.warn(`[Auth] signed out: refresh token rejected (${reason})`);
  if (getAuthSession()?.refreshToken === usedRefreshToken) {
    setAuthSession(null);
  }
  return { settled: true, session: null };
}

async function refreshInWindow(
  current: AuthTokens,
): Promise<AuthTokens | null> {
  let reason = "";
  for (let attempt = 1; attempt <= REFRESH_ATTEMPTS; attempt += 1) {
    const response = await postRefresh(current.refreshToken);
    if (response.ok) {
      const next = (await response.json()) as AuthTokens;
      const merged = combineSessions(current, next);
      setAuthSession(merged);
      return merged;
    }
    const verdict = await judgeRejection(response, current.refreshToken);
    if (verdict.settled) return verdict.session;
    reason = verdict.reason;
  }
  console.warn(`[Auth] refresh rejected (${reason}), keeping the session`);
  return null;
}

function sendAuthRequest(
  route: ReturnType<typeof buildRoute>,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  return fetch(`${getApiBaseUrl()}${route.path}`, {
    credentials: "include",
    method: route.method,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: route.body,
  });
}

function postRefresh(refreshToken: string): Promise<Response> {
  const route = buildRoute("POST /v1/auth/refresh", {
    body: { refreshToken },
  });
  return sendAuthRequest(route);
}

function rotatedElsewhere(usedRefreshToken: string): AuthTokens | null {
  const stored = readStoredSession();
  const storedToken = stored?.refreshToken;
  if (!stored || !storedToken || storedToken === usedRefreshToken) return null;
  runtime.session = stored;
  emitSessionChange();
  return stored;
}

async function rejectionCode(response: Response): Promise<string> {
  try {
    const body = (await response.clone?.().json?.()) as
      Record<string, unknown> | undefined;
    const code = body?.code;
    return typeof code === "string" ? code : "";
  } catch {
    return "";
  }
}

export async function clearAuthSession(): Promise<void> {
  let current = getAuthSession();
  const expiryMs = getSessionExpiryMs(current);
  if (current && expiryMs !== null && expiryMs <= Date.now()) {
    current = (await refreshAuthSession()) ?? current;
  }
  setAuthSession(null);
  if (!current || !current.refreshToken) return;
  const logoutRoute = buildRoute("POST /v1/auth/logout", {
    body: { refreshToken: current.refreshToken },
  });
  await sendAuthRequest(logoutRoute, {
    Authorization: `Bearer ${current.accessToken}`,
  }).catch(() => undefined);
}
