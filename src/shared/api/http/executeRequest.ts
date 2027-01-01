import {
  getAuthSession,
  getSessionExpiryMs,
  getValidAccessToken,
  refreshAuthSession,
  setAuthSession,
} from "../auth-session";
import { getApiBaseUrl } from "../baseUrl";
import { CLIENT_HEADERS } from "./clientHeaders";
import { ApiError } from "../apiError";
import { heldEdgeKey, refreshEdgeKey } from "../edgeKey";
import { runHumanCheck } from "../humanCheck";
import { DEFAULT_TIMEOUT_MS, fetchWithTimeout } from "./fetchWithTimeout";
import {
  codeFromResponse,
  errorFromResponse,
  recordFailure,
  recordFetchFailure,
  type RequestTrace,
} from "./failure";
import { isAbortError } from "@/shared/utils/abort";

export interface RequestInput {
  method: string;
  path: string;
  body?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  allowRefresh?: boolean;
  timeoutMs?: number;
  /** "include" sends the cloudflare edge cookie on auth calls */
  credentials?: RequestCredentials;
  onResponse?: (res: Response) => void;
  edgeRetry?: boolean;
}

type EdgeRefusal = "challenge" | "blocked";

const DEAD_SESSION_CODES = new Set([
  "INVALID_TOKEN",
  "UNAUTHORIZED",
  "USER_NOT_FOUND",
  "INVALID_REFRESH_TOKEN",
  "REFRESH_SESSION_EXPIRED",
]);

async function clearRejectedSession(
  res: Response,
  usedToken: string | null,
): Promise<void> {
  const code = await codeFromResponse(res);
  if (!DEAD_SESSION_CODES.has(code)) return;
  const current = getAuthSession();
  if (!current) return;
  if (usedToken && current.accessToken !== usedToken) return;
  console.warn("[Auth] signed out: the api rejected the session");
  setAuthSession(null);
}

function classifyEdgeRefusal(res: Response): EdgeRefusal | null {
  if (res.status !== 403) return null;
  const headers = res.headers;
  if (headers?.get?.("cf-mitigated") === "challenge") return "challenge";
  if (headers?.get?.("x-instance")) return null;
  return "blocked";
}

let edgeRecovery: Promise<boolean> | null = null;

function recoverEdge(refusal: EdgeRefusal): Promise<boolean> {
  if (!edgeRecovery) {
    const step =
      refusal === "challenge"
        ? runHumanCheck("login", "required").then(() => true)
        : refreshEdgeKey();
    edgeRecovery = step
      .catch(() => false)
      .finally(() => {
        edgeRecovery = null;
      });
  }
  return edgeRecovery;
}

function isAuthRoute(path: string): boolean {
  return path.startsWith("/v1/auth/");
}

function inputAborted(input: RequestInput, error: unknown): boolean {
  return isAbortError(error, input.signal);
}

async function initialToken(
  input: RequestInput,
  trace: RequestTrace,
): Promise<string | null> {
  if (input.allowRefresh === false) return null;
  const session = getAuthSession();
  const token = await getValidAccessToken();
  if (token || !session?.accessToken || isAuthRoute(input.path)) return token;
  const expiryMs = getSessionExpiryMs(session);
  if (expiryMs && expiryMs > Date.now()) return session.accessToken;
  recordFailure(trace, 0);
  throw new ApiError(0, "Network error during token refresh.", "NETWORK_ERROR");
}

async function refreshedToken(
  usedToken: string | null,
): Promise<string | null> {
  const session = getAuthSession();
  if (session?.accessToken && session.accessToken !== usedToken) {
    return session.accessToken;
  }
  if (!session?.refreshToken) return null;
  const refreshed = await refreshAuthSession();
  const next = refreshed?.accessToken ?? null;
  if (!next && getAuthSession()?.refreshToken) {
    throw new ApiError(
      0,
      "Failed to refresh auth session due to network issue",
      "NETWORK_ERROR",
    );
  }
  return next;
}

const BODY_METHODS = new Set(["POST", "PUT", "PATCH"]);

export function requestBody(
  method: string,
  body: string | null | undefined,
): string | undefined {
  if (body != null) return body;
  return BODY_METHODS.has(method.toUpperCase()) ? "{}" : undefined;
}

async function dispatch(
  input: RequestInput,
  trace: RequestTrace,
  token: string | null,
): Promise<Response> {
  const body = requestBody(input.method, input.body);
  const { Authorization: _ignored, ...extra } = input.headers ?? {};
  const edgeKey = heldEdgeKey();
  const headers: Record<string, string> = {
    ...CLIENT_HEADERS,
    ...extra,
  };
  if (edgeKey) headers["x-air-edge"] = edgeKey;
  if (body != null) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetchWithTimeout(
      getApiBaseUrl() + input.path,
      {
        method: input.method,
        body,
        signal: input.signal,
        credentials: input.credentials ?? "include",
        headers,
      },
      input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
  } catch (err) {
    if (inputAborted(input, err)) throw err;
    recordFetchFailure(trace, err);
    throw err;
  }
}

export async function executeRequest(input: RequestInput): Promise<unknown> {
  const trace: RequestTrace = {
    method: input.method,
    path: input.path,
    startTime: performance.now(),
  };
  const token = await initialToken(input, trace);
  let res = await dispatch(input, trace, token);
  let sentToken = token;
  const sessionBound = input.allowRefresh !== false && !isAuthRoute(input.path);

  if (res.status === 401 && sessionBound) {
    const next = await refreshedToken(token);
    if (next) {
      res = await dispatch(input, trace, next);
      sentToken = next;
    }
  }

  if (res.status === 401 && sessionBound) {
    await clearRejectedSession(res, sentToken);
  }

  const refusal = input.edgeRetry === false ? null : classifyEdgeRefusal(res);
  if (refusal && (await recoverEdge(refusal))) {
    return executeRequest({ ...input, edgeRetry: false });
  }

  input.onResponse?.(res);
  if (res.status === 304) return undefined;
  if (!res.ok) {
    throw await errorFromResponse(trace, res);
  }
  if (res.status === 204) return undefined;
  return res.json();
}
