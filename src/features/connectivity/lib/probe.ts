import { DIAG_ENDPOINTS } from "./diagnostics";
import type { ConnectionProbe } from "./classify";

const PROBE_TIMEOUT_MS = 6000;
const LOCAL_HEALTH_URL = "http://localhost:3000/health";

function statusUrlsToTry(): string[] {
  const override = (
    import.meta.env.VITE_STATUS_URL as string | undefined
  )?.trim();
  return override ? [override, LOCAL_HEALTH_URL] : [LOCAL_HEALTH_URL];
}

async function probeApiFromBrowser(): Promise<ConnectionProbe["api"]> {
  try {
    const response = await fetch(`${DIAG_ENDPOINTS.api}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    if (response.ok) {
      return { ok: true, status: response.status, failure: null };
    }
    return { ok: false, status: response.status, failure: "failed" };
  } catch (error) {
    const timedOut =
      (error as { name?: string } | null)?.name === "TimeoutError";
    return { ok: false, failure: timedOut ? "timeout" : "failed" };
  }
}

export interface ProbeConnectionOptions {
  includeStatus?: boolean;
}

export async function probeConnection(
  options: ProbeConnectionOptions = {},
): Promise<ConnectionProbe> {
  const browserApi = await probeApiFromBrowser();
  const probe: ConnectionProbe = {
    deviceOnline: typeof navigator === "undefined" ? true : navigator.onLine,
    api: browserApi,
    internet: null,
    cloudflare: null,
    youtube: null,
    youtubeFailure: null,
    country: null,
    remoteStatus: null,
  };

  const probeNetwork =
    typeof window !== "undefined"
      ? window.airElectron?.probeNetwork
      : undefined;
  if (!probeNetwork) return probe;

  let native: Awaited<ReturnType<typeof probeNetwork>> | null = null;
  try {
    native = await probeNetwork({
      apiUrl: DIAG_ENDPOINTS.api,
      includeStatus: options.includeStatus,
      statusUrls: statusUrlsToTry(),
    });
  } catch {
    native = null;
  }
  if (!native) return probe;

  probe.api = native.api ?? browserApi;
  probe.internet = native.internet;
  probe.cloudflare = native.cloudflare;
  probe.youtube = native.youtube;
  probe.youtubeFailure = native.youtubeFailure ?? null;
  probe.country = native.country ?? null;
  probe.remoteStatus = native.remoteStatus ?? null;
  return probe;
}
