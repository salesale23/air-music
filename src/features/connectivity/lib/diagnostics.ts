import type { MainNetResult } from "../../../../electron/netdiag";
import { SHARE_BASE_URL } from "@/shared/utils/share";

// endpoint bases duplicated here on purpose: importing @/shared/api would
// close an import cycle (api hooks record failures into this feature).
const FALLBACK_BASE = "http://localhost:3000";

function baseFromEnv(value: string | undefined): string {
  const trimmed = value?.replace(/\/+$/, "");
  return trimmed ? trimmed : FALLBACK_BASE;
}

const API_BASE = baseFromEnv(
  import.meta.env.VITE_API_URL as string | undefined,
);
const COVERS_BASE = baseFromEnv(
  import.meta.env.VITE_COVERS_PROXY_URL as string | undefined,
);

const CHECK_TIMEOUT_MS = 8000;
const ERROR_TEXT_LIMIT = 120;

// real origins probed, reused for the dump file metadata
export const DIAG_ENDPOINTS = {
  api: API_BASE,
  covers: COVERS_BASE,
  link: SHARE_BASE_URL,
};

export type CheckStatus = "ok" | "fail" | "skip";

export type DiagCheckId =
  | "device"
  | "api"
  | "covers"
  | "link"
  | "dns"
  | "tcp"
  | "tls"
  | "control"
  | "trace"
  | "platform"
  | "main";

export interface DiagCheck {
  id: DiagCheckId;
  host?: string;
  status: CheckStatus;
  detail?: string;
  latencyMs?: number;
}

export interface DiagnosticsResult {
  checks: DiagCheck[];
  main: MainNetResult | null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function shortError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return (
    raw.replace(/^TypeError:\s*/i, "").slice(0, ERROR_TEXT_LIMIT) || "failed"
  );
}

/** fetch with a hard deadline; hands the response and elapsed ms to the caller */
async function fetchWithDeadline<T>(
  url: string,
  init: RequestInit | undefined,
  onResponse: (res: Response, elapsedMs: number) => T,
): Promise<T> {
  const abort = new AbortController();
  const deadline = setTimeout(() => abort.abort(), CHECK_TIMEOUT_MS);
  const startedAt = performance.now();
  try {
    const response = await fetch(url, { ...init, signal: abort.signal });
    return onResponse(response, Math.round(performance.now() - startedAt));
  } finally {
    clearTimeout(deadline);
  }
}

async function apiHealthCheck(): Promise<DiagCheck> {
  const failed = (err: unknown): DiagCheck => ({
    id: "api",
    status: "fail",
    detail: shortError(err),
  });
  try {
    return await fetchWithDeadline(
      `${API_BASE}/health`,
      undefined,
      (res, ms) => ({
        id: "api",
        status: res.ok ? "ok" : "fail",
        detail: `HTTP ${res.status}`,
        latencyMs: ms,
      }),
    );
  } catch (err) {
    return failed(err);
  }
}

/** opaque ping: no cors needed, resolving at all means reachable */
async function reachabilityPing(
  id: DiagCheckId,
  url: string,
): Promise<DiagCheck> {
  try {
    return await fetchWithDeadline(url, { mode: "no-cors" }, (_res, ms) => ({
      id,
      status: "ok",
      latencyMs: ms,
    }));
  } catch (err) {
    return { id, status: "fail", detail: shortError(err) };
  }
}

function deviceCheck(): DiagCheck {
  const online = typeof navigator !== "undefined" && navigator.onLine;
  return online
    ? { id: "device", status: "ok", detail: "online" }
    : { id: "device", status: "fail", detail: "os reports offline" };
}

function checksFromMain(main: MainNetResult): DiagCheck[] {
  const out: DiagCheck[] = [];

  for (const entry of main.dns) {
    const detail =
      entry.addresses?.[0] ??
      (!entry.ok && entry.error ? entry.error : undefined) ??
      (entry.resolvers?.[0] ? `via ${entry.resolvers[0]}` : undefined);
    out.push({
      id: "dns",
      host: entry.host,
      status: entry.ok ? "ok" : "fail",
      detail,
      latencyMs: entry.ms,
    });
  }

  for (const entry of main.tcp) {
    out.push({
      id: "tcp",
      host: entry.host,
      status: entry.ok ? "ok" : "fail",
      ...(!entry.ok && entry.error ? { detail: entry.error } : {}),
      latencyMs: entry.ms,
    });
  }

  for (const entry of main.tls) {
    const cert = [
      entry.subject,
      entry.authorized === false ? "untrusted" : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const protocol = entry.protocol
      ? `${entry.protocol}${cert ? ` · ${cert}` : ""}`
      : undefined;
    out.push({
      id: "tls",
      host: entry.host,
      status: entry.ok ? "ok" : "fail",
      detail: protocol ?? (!entry.ok && entry.error ? entry.error : undefined),
      latencyMs: entry.ms,
    });
  }

  for (const entry of main.controls) {
    const http = entry.status ? `HTTP ${entry.status}` : undefined;
    out.push({
      id: "control",
      host: entry.name,
      status: entry.ok ? "ok" : "fail",
      detail: entry.detail ?? http ?? entry.error,
      latencyMs: entry.ms,
    });
  }

  const trace = main.trace;
  if (trace) {
    const hopCount = trace.hops.length;
    out.push({
      id: "trace",
      host: trace.host,
      status: trace.ok
        ? "ok"
        : trace.error === "traceroute not installed"
          ? "skip"
          : "fail",
      detail: hopCount > 0 ? `${hopCount} hops` : (trace.error ?? "no hops"),
      latencyMs: trace.ms,
    });
  }

  out.push({ id: "platform", status: "skip", detail: main.platform });
  return out;
}

// runs every connectivity probe: browser state, http reachability per backend,
// then real dns + tcp from the user machine via the electron bridge.
// never throws, every probe degrades to fail/skip with a reason.
export async function runAllChecks(): Promise<DiagnosticsResult> {
  const checks: DiagCheck[] = [deviceCheck(), await apiHealthCheck()];

  const bridge =
    typeof window !== "undefined"
      ? window.airElectron?.diagnoseNetwork
      : undefined;

  if (typeof window !== "undefined" && window.airElectron?.diagnoseNetwork) {
    checks.push({ id: "covers", status: "ok" });
  } else {
    checks.push(await reachabilityPing("covers", COVERS_BASE));
  }
  checks.push(await reachabilityPing("link", `${SHARE_BASE_URL}/health`));

  let main: MainNetResult | null = null;
  try {
    if (bridge) {
      main = await bridge([API_BASE, COVERS_BASE, SHARE_BASE_URL].map(hostOf));
      checks.push(...checksFromMain(main));
    } else {
      checks.push({
        id: "main",
        status: "skip",
        detail: "desktop bridge unavailable",
      });
    }
  } catch (err) {
    checks.push({ id: "main", status: "fail", detail: shortError(err) });
  }

  return { checks, main };
}
